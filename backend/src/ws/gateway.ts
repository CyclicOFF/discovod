import crypto from 'node:crypto';
import type http from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import {
  db,
  filterServerForUser,
  getAllMessagesGrouped,
  getDmChannel,
  getDmsForUser,
  getMessageById,
  getServerAutoModConfig,
  getServerFull,
  addAuditLog,
  getServersForUser,
  getUserBookmarkedIds,
  getUserFavoriteGifs,
  getUserReadStates,
  isBlockedEitherWay,
  isMemberTimedOut,
  markChannelRead,
  parseBotCommands,
  removeMessage,
  saveMessage,
  setMessagePinned,
  toggleMessageReaction,
  togglePollVote,
  updateMessageCallInfo,
  updateMessageContent,
  updateMessageEmbeds,
  validateAndTouchSession
} from '../db/index.js';
import type {
  ClientAction,
  Message,
  MessageAttachment,
  MessageForwardedFrom,
  MessagePoll,
  RelationshipRecord,
  ServerEvent,
  UserActivity,
  UserRow,
  UserStatus,
  VoiceParticipant,
  WatchTogetherState
} from '../types.js';
import { extractClientIp, parseDeviceLabel, toPublicUser, verifyToken } from '../utils/auth.js';
import { fetchEmbedsForText } from '../utils/embeds.js';
import { sendPushToUsers } from '../utils/push.js';
import { hasChannelPermission, hasPermission } from '../utils/permissions.js';

interface ClientMetadata {
  userId: string;
  sessionId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  isAdmin: boolean;
  status: UserStatus;
  isAlive: boolean;
  isVisible: boolean;
}

export interface GatewayController {
  wss: WebSocketServer;
  isUserConnected: (userId: string) => boolean;
  isUserActivelyViewing: (userId: string) => boolean;
  getEffectiveStatus: (user: UserRow) => UserStatus;
  broadcastUserUpdate: (user: UserRow) => void;
  broadcastPresence: (userId: string, status: UserStatus) => void;
  broadcastServerUpdate: (serverId: string) => void;
  broadcastServerDelete: (serverId: string, userIds: string[]) => void;
  broadcastDmUpdate: (dmId: string) => void;
  broadcastDmDelete: (dmId: string, userIds: string[]) => void;
  broadcastMessageCreate: (channelId: string, message: Message) => void;
  broadcastMessagesPurged: (channelId: string, messageIds: string[]) => void;
  disconnectSessions: (userId: string, sessionIds: string[]) => void;
  kickFromServerVoice: (serverId: string, userId: string) => void;
  broadcastRelationshipUpdate: (recipientUserId: string, otherUserId: string, relationship: RelationshipRecord | null) => void;
}

export function attachWebSocketGateway(server: http.Server): GatewayController {
  const wss = new WebSocketServer({ server, path: '/ws' });
  const clientMap = new Map<WebSocket, ClientMetadata>();
  const voiceByChannel = new Map<string, Map<string, VoiceParticipant>>();
  const userVoiceChannel = new Map<string, string>();
  const userActivities = new Map<string, UserActivity>();
  const soundboardCooldown = new Map<string, number>();
  const watchTogetherByChannel = new Map<string, WatchTogetherState>();
  const activeDmCalls = new Map<
    string,
    { messageId: string; callerId: string; callerName: string; startedAt: number; everAnswered: boolean }
  >();

  function serializeVoiceStates(): Record<string, VoiceParticipant[]> {
    const out: Record<string, VoiceParticipant[]> = {};
    for (const [chId, map] of voiceByChannel.entries()) {
      if (map.size > 0) out[chId] = Array.from(map.values());
    }
    return out;
  }

  function finalizeDmCall(dmId: string) {
    const call = activeDmCalls.get(dmId);
    if (!call) return;
    activeDmCalls.delete(dmId);
    const updated = updateMessageCallInfo(call.messageId, {
      status: call.everAnswered ? 'ended' : 'missed',
      startedAt: call.startedAt,
      endedAt: Date.now(),
      callerId: call.callerId,
      callerName: call.callerName
    });
    if (updated) {
      broadcast({
        type: 'MESSAGE_UPDATE',
        payload: { channelId: dmId, message: updated }
      });
    }
  }

  function removeFromVoice(userId: string): boolean {
    const prevChannel = userVoiceChannel.get(userId);
    if (!prevChannel) return false;
    const chMap = voiceByChannel.get(prevChannel);
    if (chMap) {
      chMap.delete(userId);
      if (chMap.size === 0) {
        voiceByChannel.delete(prevChannel);
        if (watchTogetherByChannel.delete(prevChannel)) {
          broadcast({
            type: 'WATCH_TOGETHER_SYNC',
            payload: { channelId: prevChannel, state: null }
          });
        }
        if (activeDmCalls.has(prevChannel)) {
          finalizeDmCall(prevChannel);
        }
      }
    }
    userVoiceChannel.delete(userId);
    return true;
  }

  function broadcastVoiceStates() {
    broadcast({
      type: 'VOICE_STATES_SYNC',
      payload: { voiceStates: serializeVoiceStates() }
    });
  }

  function isUserConnected(userId: string): boolean {
    for (const meta of clientMap.values()) {
      if (meta.userId === userId) return true;
    }
    return false;
  }

  function isUserActivelyViewing(userId: string): boolean {
    for (const [ws, meta] of clientMap.entries()) {
      if (meta.userId === userId && ws.readyState === WebSocket.OPEN && meta.isVisible) {
        return true;
      }
    }
    return false;
  }

  function getEffectiveStatus(user: UserRow): UserStatus {
    if (!isUserConnected(user.id) || user.status === 'invisible') {
      return 'offline';
    }
    return user.status;
  }

  function broadcast(event: ServerEvent, except?: WebSocket) {
    const data = JSON.stringify(event);
    for (const client of wss.clients) {
      if (client !== except && client.readyState === WebSocket.OPEN) {
        client.send(data);
      }
    }
  }

  function broadcastToUsers(event: ServerEvent, userIds: Set<string>) {
    const data = JSON.stringify(event);
    for (const [client, meta] of clientMap.entries()) {
      if (client.readyState === WebSocket.OPEN && userIds.has(meta.userId)) {
        client.send(data);
      }
    }
  }

  function broadcastPresence(userId: string, status: UserStatus, except?: WebSocket) {
    broadcast(
      {
        type: 'PRESENCE_UPDATE',
        payload: { userId, status }
      },
      except
    );
  }

  function broadcastUserUpdate(user: UserRow) {
    const effectiveStatus = getEffectiveStatus(user);
    for (const meta of clientMap.values()) {
      if (meta.userId === user.id) {
        meta.displayName = user.display_name;
        meta.avatarUrl = user.avatar_url;
        meta.isAdmin = Boolean(user.is_admin);
        meta.status = effectiveStatus;
      }
    }
    broadcast({
      type: 'USER_UPDATE',
      payload: {
        user: {
          ...toPublicUser(user),
          status: effectiveStatus
        }
      }
    });
  }

  function broadcastServerUpdate(serverId: string) {
    const full = getServerFull(serverId);
    if (!full) return;
    const memberIds = new Set(full.members.map((m) => m.userId));
    for (const [client, meta] of clientMap.entries()) {
      if (client.readyState === WebSocket.OPEN && memberIds.has(meta.userId)) {
        const filtered = filterServerForUser(full, meta.userId);
        client.send(
          JSON.stringify({
            type: 'SERVER_UPDATE',
            payload: { server: filtered }
          })
        );
      }
    }
  }

  function broadcastServerDelete(serverId: string, userIds: string[]) {
    if (userIds.length === 0) return;
    broadcastToUsers(
      {
        type: 'SERVER_DELETE',
        payload: { serverId }
      },
      new Set(userIds)
    );
  }

  function broadcastDmUpdate(dmId: string) {
    const dm = getDmChannel(dmId);
    if (!dm) return;
    broadcastToUsers(
      {
        type: 'DM_UPDATE',
        payload: { dm }
      },
      new Set(dm.memberIds)
    );
  }

  function broadcastDmDelete(dmId: string, userIds: string[]) {
    if (userIds.length === 0) return;
    broadcastToUsers(
      {
        type: 'DM_DELETE',
        payload: { dmId }
      },
      new Set(userIds)
    );
  }

  function broadcastMessageCreate(channelId: string, message: Message) {
    broadcast({
      type: 'MESSAGE_CREATE',
      payload: { channelId, message }
    });
  }

  function kickFromServerVoice(serverId: string, userId: string) {
    const chId = userVoiceChannel.get(userId);
    if (!chId) return;
    const ch = db.prepare('SELECT server_id FROM channels WHERE id = ?').get(chId) as
      | { server_id: string }
      | undefined;
    if (ch?.server_id === serverId && removeFromVoice(userId)) {
      broadcastVoiceStates();
    }
  }

  function disconnectSessions(userId: string, sessionIds: string[]) {
    if (sessionIds.length === 0) return;
    const targetSet = new Set(sessionIds);
    for (const [client, meta] of clientMap.entries()) {
      if (meta.userId === userId && targetSet.has(meta.sessionId)) {
        client.close(4001, 'Session revoked');
      }
    }
  }

  wss.on('connection', (ws: WebSocket, req) => {
    let token: string | null = null;
    try {
      const reqUrl = new URL(req.url || '/ws', 'http://localhost');
      token = reqUrl.searchParams.get('token');
    } catch {
      token = null;
    }

    if (!token) {
      ws.close(4001, 'Unauthorized');
      return;
    }

    const payload = verifyToken(token);
    if (!payload) {
      ws.close(4001, 'Unauthorized');
      return;
    }

    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.userId) as unknown as UserRow | undefined;
    if (!user) {
      ws.close(4001, 'Unauthorized');
      return;
    }

    const userAgent = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '';
    const deviceLabel = parseDeviceLabel(userAgent);
    const ipAddress = extractClientIp(req.headers, req.socket.remoteAddress);
    const effectiveSessionId = validateAndTouchSession(
      user.id,
      payload.sessionId,
      token,
      userAgent,
      deviceLabel,
      ipAddress
    );

    if (!effectiveSessionId) {
      ws.close(4001, 'Session revoked');
      return;
    }

    const metadata: ClientMetadata = {
      userId: user.id,
      sessionId: effectiveSessionId,
      username: user.username,
      displayName: user.display_name,
      avatarUrl: user.avatar_url,
      isAdmin: Boolean(user.is_admin),
      status: user.status === 'invisible' ? 'offline' : user.status,
      isAlive: true,
      isVisible: true
    };
    clientMap.set(ws, metadata);

    console.log(`[WS] Client connected: ${metadata.username} (${metadata.userId})`);

    const initialMessages = getAllMessagesGrouped();
    const allUsers = (db.prepare('SELECT * FROM users ORDER BY created_at ASC').all() as unknown as UserRow[]).map(
      (row) => ({
        ...toPublicUser(row),
        status: getEffectiveStatus(row)
      })
    );
    const userServers = getServersForUser(user.id);
    const userDms = getDmsForUser(user.id);
    const readStates = getUserReadStates(user.id);
    const bookmarkedIds = getUserBookmarkedIds(user.id);
    const favoriteGifs = getUserFavoriteGifs(user.id);

    const initEvent: ServerEvent = {
      type: 'INIT_STATE',
      payload: {
        messagesByChannel: initialMessages,
        users: allUsers,
        servers: userServers,
        dms: userDms,
        readStates,
        voiceStates: serializeVoiceStates(),
        activities: Object.fromEntries(userActivities.entries()),
        bookmarkedIds,
        favoriteGifs,
        watchTogether: Object.fromEntries(watchTogetherByChannel.entries())
      }
    };
    ws.send(JSON.stringify(initEvent));

    broadcastPresence(metadata.userId, metadata.status, ws);

    ws.on('pong', () => {
      metadata.isAlive = true;
    });

    ws.on('message', (raw) => {
      try {
        const data = JSON.parse(raw.toString()) as ClientAction;
        handleClientAction(ws, metadata, data);
      } catch (err) {
        console.error('[WS] Error processing message:', err);
      }
    });

    ws.on('close', () => {
      console.log(`[WS] Client disconnected: ${metadata.username}`);
      clientMap.delete(ws);

      if (!isUserConnected(metadata.userId)) {
        broadcastPresence(metadata.userId, 'offline');
        if (userActivities.delete(metadata.userId)) {
          broadcast({
            type: 'ACTIVITY_UPDATE',
            payload: { userId: metadata.userId, activity: null }
          });
        }
        if (removeFromVoice(metadata.userId)) {
          broadcastVoiceStates();
        }
      }
    });

    ws.on('error', (err) => {
      console.error(`[WS] Client error (${metadata.username}):`, err);
    });
  });

  function canModerateChannel(channelId: string, client: ClientMetadata): boolean {
    if (client.isAdmin) return true;
    const channelRow = db.prepare('SELECT server_id FROM channels WHERE id = ?').get(channelId) as
      | { server_id: string }
      | undefined;
    return channelRow ? hasPermission(channelRow.server_id, client.userId, 'MANAGE_MESSAGES') : false;
  }

  function handleClientAction(ws: WebSocket, client: ClientMetadata, action: ClientAction) {
    switch (action.action) {
      case 'SEND_MESSAGE': {
        const { channelId, content, replyToId, attachments, poll, forwardedFrom } = action.payload ?? {};
        if (typeof channelId === 'string') {
          const chRow = db.prepare('SELECT server_id FROM channels WHERE id = ?').get(channelId) as
            | { server_id: string }
            | undefined;
          if (chRow && isMemberTimedOut(chRow.server_id, client.userId)) {
            return;
          }
          if (chRow && !hasChannelPermission(chRow.server_id, channelId, client.userId, 'SEND_MESSAGES')) {
            return;
          }
          if (!chRow) {
            const dmCheck = getDmChannel(channelId);
            if (dmCheck && dmCheck.type === 'direct') {
              const otherId = dmCheck.memberIds.find((id) => id !== client.userId);
              if (otherId && isBlockedEitherWay(client.userId, otherId)) {
                return;
              }
            }
          }
        }
        const cleanContent = typeof content === 'string' ? content.trim() : '';
        const cleanAttachments: MessageAttachment[] = Array.isArray(attachments)
          ? attachments
              .filter((a): a is MessageAttachment => {
                if (!a || typeof a.url !== 'string' || typeof a.name !== 'string') return false;
                if (a.url.startsWith('/uploads/')) return true;
                return a.mimeType === 'image/gif' && /^https:\/\/[^\s]+$/i.test(a.url);
              })
              .slice(0, 5)
          : [];

        let cleanForwardedFrom: MessageForwardedFrom | null = null;
        if (forwardedFrom && typeof forwardedFrom.authorName === 'string') {
          const fwdAttachments = Array.isArray(forwardedFrom.attachments)
            ? forwardedFrom.attachments
                .filter(
                  (a): a is MessageAttachment =>
                    Boolean(
                      a &&
                        typeof a.url === 'string' &&
                        (a.url.startsWith('/uploads/') || (a.mimeType === 'image/gif' && /^https:\/\/[^\s]+$/i.test(a.url))) &&
                        typeof a.name === 'string'
                    )
                )
                .slice(0, 5)
            : [];
          cleanForwardedFrom = {
            authorName: forwardedFrom.authorName.trim().slice(0, 64) || 'Пользователь',
            authorAvatar: typeof forwardedFrom.authorAvatar === 'string' ? forwardedFrom.authorAvatar : null,
            channelName: typeof forwardedFrom.channelName === 'string' ? forwardedFrom.channelName.slice(0, 64) : null,
            originalTimestamp:
              typeof forwardedFrom.originalTimestamp === 'string' ? forwardedFrom.originalTimestamp.slice(0, 64) : null,
            content: typeof forwardedFrom.content === 'string' ? forwardedFrom.content.slice(0, 4000) : '',
            attachments: fwdAttachments
          };
        }

        let cleanPoll: MessagePoll | null = null;
        if (poll && typeof poll.question === 'string' && Array.isArray(poll.options)) {
          const q = poll.question.trim().slice(0, 200);
          const opts = poll.options
            .filter((o): o is string => typeof o === 'string' && o.trim().length > 0)
            .map((o) => o.trim().slice(0, 80))
            .slice(0, 6);
          if (q && opts.length >= 2) {
            cleanPoll = {
              question: q,
              allowMultiple: Boolean(poll.allowMultiple),
              options: opts.map((text) => ({
                id: crypto.randomUUID().slice(0, 8),
                text,
                voterIds: []
              }))
            };
          }
        }

        if (!channelId || (!cleanContent && cleanAttachments.length === 0 && !cleanPoll && !cleanForwardedFrom)) return;

        const nowDate = new Date();
        const nowTs = nowDate.getTime();

        // Enforce channel slowmode & AutoMod for non-moderators
        const chSlow = db.prepare('SELECT server_id, name, slowmode_seconds FROM channels WHERE id = ?').get(channelId) as
          | { server_id: string; name: string; slowmode_seconds: number }
          | undefined;
        if (chSlow && cleanContent) {
          const isMod =
            hasPermission(chSlow.server_id, client.userId, 'MANAGE_MESSAGES') ||
            hasPermission(chSlow.server_id, client.userId, 'ADMINISTRATOR');
          if (!isMod) {
            const am = getServerAutoModConfig(chSlow.server_id);
            if (am.enabled) {
              const lowerText = cleanContent.toLowerCase();
              let violation: string | null = null;
              const hitWord = am.bannedWords.find((w) => w && lowerText.includes(w.toLowerCase()));
              if (hitWord) {
                violation = `запрещённое слово «${hitWord}»`;
              } else if (am.blockLinks && /https?:\/\/[^\s]+/i.test(cleanContent)) {
                violation = 'внешние ссылки запрещены на этом сервере';
              } else if (am.maxMentions > 0) {
                const mentionsCount = (cleanContent.match(/@[a-zA-Z0-9а-яА-ЯёЁ_.-]+/g) || []).length;
                if (mentionsCount > am.maxMentions) {
                  violation = `превышен лимит @упоминаний (${mentionsCount}/${am.maxMentions})`;
                }
              }
              if (violation) {
                if (am.action === 'timeout') {
                  const until = nowTs + 5 * 60_000;
                  db.prepare('UPDATE server_members SET timeout_until = ? WHERE server_id = ? AND user_id = ?').run(
                    until,
                    chSlow.server_id,
                    client.userId
                  );
                  broadcastServerUpdate(chSlow.server_id);
                }
                addAuditLog(chSlow.server_id, client.userId, 'AUTOMOD_BLOCK', `#${chSlow.name}`, violation);
                ws.send(
                  JSON.stringify({
                    type: 'ERROR',
                    payload: {
                      message: `AutoMod: сообщение заблокировано (${violation})${am.action === 'timeout' ? ' • тайм-аут 5 мин.' : ''}`
                    }
                  })
                );
                return;
              }
            }
          }
        }
        if (chSlow && Number(chSlow.slowmode_seconds) > 0) {
          const bypass =
            hasPermission(chSlow.server_id, client.userId, 'MANAGE_MESSAGES') ||
            hasPermission(chSlow.server_id, client.userId, 'MANAGE_CHANNELS');
          if (!bypass) {
            const lastRow = db
              .prepare('SELECT MAX(created_at) as last_ts FROM messages WHERE channel_id = ? AND author_id = ?')
              .get(channelId, client.userId) as { last_ts: number | null } | undefined;
            const lastTs = lastRow?.last_ts ? Number(lastRow.last_ts) : 0;
            const waitMs = Number(chSlow.slowmode_seconds) * 1000;
            if (lastTs && nowTs - lastTs < waitMs) {
              const retryAfterSec = Math.max(1, Math.ceil((waitMs - (nowTs - lastTs)) / 1000));
              ws.send(
                JSON.stringify({
                  type: 'SLOWMODE_REJECT',
                  payload: { channelId, retryAfterSec }
                })
              );
              return;
            }
          }
        }

        const timeString = `Сегодня, в ${nowDate.getHours().toString().padStart(2, '0')}:${nowDate.getMinutes().toString().padStart(2, '0')}`;

        const freshUser = db.prepare('SELECT display_name, avatar_url FROM users WHERE id = ?').get(client.userId) as
          | { display_name: string; avatar_url: string | null }
          | undefined;

        const authorName = freshUser?.display_name || client.displayName;
        const avatarUrl = freshUser?.avatar_url || undefined;

        const newMsg: Message = {
          id: `${nowTs}-${Math.random().toString(36).substring(2, 6)}`,
          channelId,
          authorId: client.userId,
          content: cleanContent,
          author: {
            id: client.userId,
            name: authorName,
            color: '#4ade80',
            avatarUrl
          },
          timestamp: timeString,
          createdAt: nowTs,
          isGroupStart: true,
          editedAt: null,
          replyToId: replyToId || null,
          pinned: false,
          reactions: [],
          attachments: cleanAttachments,
          embeds: [],
          poll: cleanPoll,
          forwardedFrom: cleanForwardedFrom
        };

        saveMessage(newMsg);
        markChannelRead(client.userId, channelId, nowTs);
        console.log(`[WS] Message saved in "${channelId}" from "${authorName}": ${newMsg.content || `[${cleanAttachments.length} files]`}`);

        broadcast({
          type: 'MESSAGE_CREATE',
          payload: {
            channelId,
            message: newMsg
          }
        });

        // Dispatch Web Push notifications for DMs, replies, and mentions
        try {
          const previewBody = cleanContent || (cleanAttachments.length > 0 ? 'Отправлено вложение' : 'Новое сообщение');
          const dmChannel = getDmChannel(channelId);
          if (dmChannel) {
            const targetIds = dmChannel.memberIds.filter(
              (id) => id !== client.userId && !isUserActivelyViewing(id)
            );
            if (targetIds.length > 0) {
              void sendPushToUsers(targetIds, {
                title: authorName,
                body: previewBody,
                dmId: channelId,
                tag: `dm-${channelId}`
              }).catch(() => {});
            }
          } else {
            const chMeta = db
              .prepare('SELECT name, server_id FROM channels WHERE id = ?')
              .get(channelId) as { name: string; server_id: string } | undefined;
            if (chMeta) {
              const targetSet = new Set<string>();
              if (replyToId) {
                const replied = getMessageById(replyToId);
                if (replied?.author_id && replied.author_id !== client.userId) {
                  targetSet.add(replied.author_id);
                }
              }
              const mentionAll = /(?:^|\s)@(everyone|here)(?![a-zA-Z0-9_.-])/i.test(cleanContent);
              if (mentionAll) {
                const members = db
                  .prepare('SELECT user_id FROM server_members WHERE server_id = ?')
                  .all(chMeta.server_id) as Array<{ user_id: string }>;
                for (const m of members) {
                  if (m.user_id !== client.userId) targetSet.add(m.user_id);
                }
              } else if (cleanContent.includes('@')) {
                const memberUsers = db
                  .prepare(
                    `SELECT u.id, u.username
                     FROM server_members sm
                     JOIN users u ON u.id = sm.user_id
                     WHERE sm.server_id = ?`
                  )
                  .all(chMeta.server_id) as Array<{ id: string; username: string }>;
                const lower = cleanContent.toLowerCase();
                for (const mu of memberUsers) {
                  if (mu.id === client.userId) continue;
                  if (lower.includes(`@${mu.username.toLowerCase()}`)) {
                    targetSet.add(mu.id);
                  }
                }
              }
              const pushTargets = Array.from(targetSet).filter((id) => !isUserActivelyViewing(id));
              if (pushTargets.length > 0) {
                void sendPushToUsers(pushTargets, {
                  title: `${authorName} в #${chMeta.name}`,
                  body: previewBody,
                  channelId,
                  tag: `ch-${channelId}`
                }).catch(() => {});
              }
            }
          }
        } catch {
          // ignore push errors
        }

        // Asynchronously fetch OpenGraph embeds if message has links
        if (cleanContent && /https?:\/\//i.test(cleanContent)) {
          const msgId = newMsg.id;
          fetchEmbedsForText(cleanContent)
            .then((embeds) => {
              if (embeds.length === 0) return;
              const updated = updateMessageEmbeds(msgId, embeds);
              if (!updated) return;
              broadcast({
                type: 'MESSAGE_UPDATE',
                payload: {
                  channelId,
                  message: updated
                }
              });
            })
            .catch(() => {});
        }
        break;
      }

      case 'EDIT_MESSAGE': {
        const { channelId, messageId, content } = action.payload ?? {};
        if (!channelId || !messageId || typeof content !== 'string' || !content.trim()) return;

        const existing = getMessageById(messageId);
        if (!existing) return;

        if (existing.author_id !== client.userId) {
          console.warn(`[WS] Unauthorized edit attempt by ${client.username} on message ${messageId}`);
          return;
        }

        const updated = updateMessageContent(messageId, content.trim());
        if (!updated) return;

        broadcast({
          type: 'MESSAGE_UPDATE',
          payload: {
            channelId,
            message: updated
          }
        });
        break;
      }

      case 'PIN_MESSAGE': {
        const { channelId, messageId, pinned } = action.payload ?? {};
        if (!channelId || !messageId) return;

        const existing = getMessageById(messageId);
        if (!existing) return;

        const allowed = existing.author_id === client.userId || canModerateChannel(channelId, client);
        if (!allowed) {
          console.warn(`[WS] Unauthorized pin attempt by ${client.username} on message ${messageId}`);
          return;
        }

        const updated = setMessagePinned(messageId, Boolean(pinned));
        if (!updated) return;

        broadcast({
          type: 'MESSAGE_UPDATE',
          payload: {
            channelId,
            message: updated
          }
        });

        if (Boolean(pinned) && !existing.pinned) {
          const nowDate = new Date();
          const nowTs = nowDate.getTime();
          const timeString = `Сегодня, в ${nowDate.getHours().toString().padStart(2, '0')}:${nowDate.getMinutes().toString().padStart(2, '0')}`;
          const sysMsg: Message = {
            id: `sys-${nowTs}-${Math.random().toString(36).slice(2, 6)}`,
            channelId,
            authorId: client.userId,
            author: {
              id: client.userId,
              name: client.displayName,
              avatarUrl: client.avatarUrl || undefined
            },
            content: '',
            timestamp: timeString,
            createdAt: nowTs,
            isGroupStart: true,
            systemInfo: {
              type: 'message_pin',
              actorName: client.displayName,
              targetMessageId: messageId
            }
          };
          saveMessage(sysMsg);
          broadcastMessageCreate(channelId, sysMsg);
        }
        break;
      }

      case 'REACTION_TOGGLE': {
        const { channelId, messageId, emoji } = action.payload ?? {};
        if (!channelId || !messageId || typeof emoji !== 'string' || !emoji.trim()) return;
        const chRow = db.prepare('SELECT server_id, user_limit FROM channels WHERE id = ?').get(channelId) as
          | { server_id: string; user_limit: number | null }
          | undefined;
        if (chRow && isMemberTimedOut(chRow.server_id, client.userId)) {
          return;
        }
        if (chRow && !hasChannelPermission(chRow.server_id, channelId, client.userId, 'CONNECT_VOICE')) {
          return;
        }
        if (chRow && chRow.user_limit && chRow.user_limit > 0) {
          const existingMap = voiceByChannel.get(channelId);
          const alreadyIn = Boolean(existingMap?.has(client.userId));
          const isManager =
            hasPermission(chRow.server_id, client.userId, 'MANAGE_CHANNELS') ||
            hasPermission(chRow.server_id, client.userId, 'ADMINISTRATOR');
          if (!alreadyIn && !isManager && existingMap && existingMap.size >= chRow.user_limit) {
            return;
          }
        }

        const existing = getMessageById(messageId);
        if (!existing) return;

        const updated = toggleMessageReaction(messageId, client.userId, emoji.trim().slice(0, 16));
        if (!updated) return;

        broadcast({
          type: 'MESSAGE_UPDATE',
          payload: {
            channelId,
            message: updated
          }
        });
        break;
      }

      case 'TYPING_START': {
        const { channelId } = action.payload ?? {};
        if (!channelId) return;

        broadcast(
          {
            type: 'TYPING_START',
            payload: {
              channelId,
              userId: client.userId,
              displayName: client.displayName
            }
          },
          ws
        );
        break;
      }

      case 'DELETE_MESSAGE': {
        const { channelId, messageId } = action.payload ?? {};
        if (!channelId || !messageId) return;

        const existing = getMessageById(messageId);
        if (!existing) return;

        const canDelete =
          !existing.author_id ||
          existing.author_id === client.userId ||
          canModerateChannel(channelId, client);

        if (!canDelete) {
          console.warn(`[WS] Unauthorized delete attempt by ${client.username} on message ${messageId}`);
          return;
        }

        removeMessage(messageId);
        console.log(`[WS] Message deleted: ${messageId} in channel ${channelId}`);

        broadcast({
          type: 'MESSAGE_DELETE',
          payload: {
            channelId,
            messageId
          }
        });
        break;
      }

      case 'SET_STATUS': {
        const nextStatus = action.payload?.status;
        if (!nextStatus || !['online', 'idle', 'dnd', 'invisible'].includes(nextStatus)) return;
        const effectiveStatus: UserStatus = nextStatus === 'invisible' ? 'offline' : nextStatus;
        db.prepare('UPDATE users SET status = ? WHERE id = ?').run(nextStatus, client.userId);
        for (const meta of clientMap.values()) {
          if (meta.userId === client.userId) {
            meta.status = effectiveStatus;
          }
        }
        broadcastPresence(client.userId, effectiveStatus);
        break;
      }

      case 'VOICE_JOIN': {
        const channelId = action.payload?.channelId;
        if (!channelId || typeof channelId !== 'string') return;
        const chRow = db.prepare('SELECT server_id, user_limit, is_stage FROM channels WHERE id = ?').get(channelId) as
          | { server_id: string; user_limit: number | null; is_stage: number | null }
          | undefined;
        if (chRow && isMemberTimedOut(chRow.server_id, client.userId)) {
          return;
        }
        if (chRow && !hasChannelPermission(chRow.server_id, channelId, client.userId, 'CONNECT_VOICE')) {
          return;
        }
        const isStage = Boolean(chRow?.is_stage);
        const canSpeakOnStage =
          !isStage ||
          client.isAdmin ||
          (chRow
            ? hasPermission(chRow.server_id, client.userId, 'MANAGE_CHANNELS') ||
              hasPermission(chRow.server_id, client.userId, 'ADMINISTRATOR')
            : true);
        if (chRow && chRow.user_limit && chRow.user_limit > 0) {
          const existingMap = voiceByChannel.get(channelId);
          const alreadyIn = Boolean(existingMap?.has(client.userId));
          const isManager =
            hasPermission(chRow.server_id, client.userId, 'MANAGE_CHANNELS') ||
            hasPermission(chRow.server_id, client.userId, 'ADMINISTRATOR');
          if (!alreadyIn && !isManager && existingMap && existingMap.size >= chRow.user_limit) {
            return;
          }
        }
        removeFromVoice(client.userId);
        let chMap = voiceByChannel.get(channelId);
        if (!chMap) {
          chMap = new Map<string, VoiceParticipant>();
          voiceByChannel.set(channelId, chMap);
        }
        chMap.set(client.userId, {
          userId: client.userId,
          channelId,
          muted: isStage && !canSpeakOnStage ? true : false,
          deafened: false,
          camera: false,
          screen: false,
          ...(isStage ? { stageSpeaker: canSpeakOnStage, handRaised: false } : {})
        });
        userVoiceChannel.set(client.userId, channelId);
        const existingCall = activeDmCalls.get(channelId);
        if (existingCall && client.userId !== existingCall.callerId) {
          existingCall.everAnswered = true;
        }
        broadcastVoiceStates();
        break;
      }

      case 'VOICE_LEAVE': {
        if (removeFromVoice(client.userId)) {
          broadcastVoiceStates();
        }
        break;
      }

      case 'VOICE_STATE_UPDATE': {
        const chId = userVoiceChannel.get(client.userId);
        if (!chId) return;
        const participant = voiceByChannel.get(chId)?.get(client.userId);
        if (!participant) return;
        if (typeof action.payload?.muted === 'boolean') {
          participant.muted =
            participant.serverMuted || participant.stageSpeaker === false ? true : action.payload.muted;
        }
        if (typeof action.payload?.deafened === 'boolean') {
          participant.deafened = participant.serverDeafened ? true : action.payload.deafened;
        }
        if (typeof action.payload?.camera === 'boolean') participant.camera = action.payload.camera;
        if (typeof action.payload?.screen === 'boolean') participant.screen = action.payload.screen;
        broadcastVoiceStates();
        break;
      }

      case 'VOICE_MOD_ACTION': {
        const { serverId, targetUserId, kind, targetChannelId } = action.payload ?? {};
        if (!serverId || !targetUserId || !kind) return;
        const srv = db.prepare('SELECT owner_id FROM servers WHERE id = ?').get(serverId) as
          | { owner_id: string }
          | undefined;
        if (!srv) return;
        const canMod =
          srv.owner_id === client.userId ||
          client.isAdmin ||
          hasPermission(serverId, client.userId, 'ADMINISTRATOR') ||
          hasPermission(serverId, client.userId, 'KICK_MEMBERS') ||
          hasPermission(serverId, client.userId, 'MANAGE_CHANNELS');
        if (!canMod) return;

        // Role hierarchy check (owner outranks everyone)
        if (srv.owner_id !== client.userId && targetUserId !== client.userId) {
          if (srv.owner_id === targetUserId) return;
          const getMaxPos = (uid: string) => {
            const r = db
              .prepare(
                `SELECT MAX(sr.position) as max_pos
                 FROM server_member_roles smr
                 JOIN server_roles sr ON sr.id = smr.role_id
                 WHERE smr.server_id = ? AND smr.user_id = ?`
              )
              .get(serverId, uid) as { max_pos: number | null } | undefined;
            return typeof r?.max_pos === 'number' ? r.max_pos : -1;
          };
          if (getMaxPos(client.userId) <= getMaxPos(targetUserId)) return;
        }

        const currentChId = userVoiceChannel.get(targetUserId);
        if (!currentChId) return;
        const currentChRow = db.prepare('SELECT server_id FROM channels WHERE id = ?').get(currentChId) as
          | { server_id: string }
          | undefined;
        if (currentChRow?.server_id !== serverId) return;

        const targetParticipant = voiceByChannel.get(currentChId)?.get(targetUserId);
        if (!targetParticipant) return;

        if (kind === 'mute') {
          targetParticipant.serverMuted = true;
          targetParticipant.muted = true;
          broadcastVoiceStates();
          broadcastToUsers(
            { type: 'VOICE_MOD_ENFORCE', payload: { action: 'mute', byName: client.displayName } },
            new Set([targetUserId])
          );
        } else if (kind === 'unmute') {
          targetParticipant.serverMuted = false;
          broadcastVoiceStates();
          broadcastToUsers(
            { type: 'VOICE_MOD_ENFORCE', payload: { action: 'unmute', byName: client.displayName } },
            new Set([targetUserId])
          );
        } else if (kind === 'deafen') {
          targetParticipant.serverDeafened = true;
          targetParticipant.deafened = true;
          broadcastVoiceStates();
          broadcastToUsers(
            { type: 'VOICE_MOD_ENFORCE', payload: { action: 'deafen', byName: client.displayName } },
            new Set([targetUserId])
          );
        } else if (kind === 'undeafen') {
          targetParticipant.serverDeafened = false;
          broadcastVoiceStates();
          broadcastToUsers(
            { type: 'VOICE_MOD_ENFORCE', payload: { action: 'undeafen', byName: client.displayName } },
            new Set([targetUserId])
          );
        } else if (kind === 'disconnect') {
          removeFromVoice(targetUserId);
          broadcastVoiceStates();
          broadcastToUsers(
            { type: 'VOICE_MOD_ENFORCE', payload: { action: 'disconnect', byName: client.displayName } },
            new Set([targetUserId])
          );
        } else if (kind === 'move' && targetChannelId && targetChannelId !== currentChId) {
          const destRow = db
            .prepare('SELECT id FROM channels WHERE id = ? AND server_id = ? AND type = ?')
            .get(targetChannelId, serverId, 'voice') as { id: string } | undefined;
          if (!destRow) return;
          voiceByChannel.get(currentChId)?.delete(targetUserId);
          if (voiceByChannel.get(currentChId)?.size === 0) voiceByChannel.delete(currentChId);
          let destMap = voiceByChannel.get(targetChannelId);
          if (!destMap) {
            destMap = new Map();
            voiceByChannel.set(targetChannelId, destMap);
          }
          targetParticipant.channelId = targetChannelId;
          destMap.set(targetUserId, targetParticipant);
          userVoiceChannel.set(targetUserId, targetChannelId);
          broadcastVoiceStates();
          broadcastToUsers(
            {
              type: 'VOICE_MOD_ENFORCE',
              payload: { action: 'move', targetChannelId, byName: client.displayName }
            },
            new Set([targetUserId])
          );
        }
        break;
      }

      case 'VOICE_REACTION': {
        const { channelId, emoji } = action.payload ?? {};
        if (!channelId || typeof emoji !== 'string') return;
        const cleanEmoji = emoji.trim();
        if (!cleanEmoji || cleanEmoji.length > 16) return;
        if (userVoiceChannel.get(client.userId) !== channelId) return;
        const chMap = voiceByChannel.get(channelId);
        if (!chMap || chMap.size === 0) return;
        broadcastToUsers(
          {
            type: 'VOICE_REACTION',
            payload: { channelId, userId: client.userId, emoji: cleanEmoji, ts: Date.now() }
          },
          new Set(chMap.keys())
        );
        break;
      }

      case 'STAGE_ACTION': {
        const { channelId, type, targetUserId } = action.payload ?? {};
        if (!channelId || !type) return;
        const chRow = db.prepare('SELECT server_id, is_stage FROM channels WHERE id = ?').get(channelId) as
          | { server_id: string; is_stage: number | null }
          | undefined;
        if (!chRow || !chRow.is_stage) return;
        const chMap = voiceByChannel.get(channelId);
        if (!chMap) return;

        if (type === 'raise_hand' || type === 'lower_hand') {
          const self = chMap.get(client.userId);
          if (!self || self.stageSpeaker) return;
          self.handRaised = type === 'raise_hand';
          broadcastVoiceStates();
          return;
        }

        if (type === 'invite_speaker' || type === 'move_to_audience') {
          const canManage =
            client.isAdmin ||
            hasPermission(chRow.server_id, client.userId, 'MANAGE_CHANNELS') ||
            hasPermission(chRow.server_id, client.userId, 'ADMINISTRATOR') ||
            hasPermission(chRow.server_id, client.userId, 'KICK_MEMBERS');
          if (!canManage || !targetUserId) return;
          const target = chMap.get(targetUserId);
          if (!target) return;
          if (type === 'invite_speaker') {
            target.stageSpeaker = true;
            target.handRaised = false;
            target.muted = false;
            broadcastToUsers(
              {
                type: 'VOICE_MOD_ENFORCE',
                payload: { action: 'unmute', byName: client.displayName }
              },
              new Set([targetUserId])
            );
          } else {
            target.stageSpeaker = false;
            target.handRaised = false;
            target.muted = true;
            broadcastToUsers(
              {
                type: 'VOICE_MOD_ENFORCE',
                payload: { action: 'mute', byName: client.displayName }
              },
              new Set([targetUserId])
            );
          }
          broadcastVoiceStates();
        }
        break;
      }

      case 'WATCH_TOGETHER_UPDATE': {
        const { channelId, type, videoId, title, positionSec } = action.payload ?? {};
        if (!channelId || typeof channelId !== 'string' || !type) return;

        if (type === 'stop') {
          watchTogetherByChannel.delete(channelId);
          broadcast({
            type: 'WATCH_TOGETHER_SYNC',
            payload: { channelId, state: null }
          });
          return;
        }

        if (type === 'start') {
          if (typeof videoId !== 'string' || !/^[a-zA-Z0-9_-]{11}$/.test(videoId.trim())) return;
          const nextState: WatchTogetherState = {
            channelId,
            videoId: videoId.trim(),
            title: typeof title === 'string' ? title.trim().slice(0, 120) : undefined,
            playing: true,
            positionSec:
              typeof positionSec === 'number' && Number.isFinite(positionSec) && positionSec >= 0
                ? positionSec
                : 0,
            updatedAt: Date.now(),
            hostUserId: client.userId,
            hostName: client.displayName
          };
          watchTogetherByChannel.set(channelId, nextState);
          broadcast({
            type: 'WATCH_TOGETHER_SYNC',
            payload: { channelId, state: nextState }
          });
          return;
        }

        const existing = watchTogetherByChannel.get(channelId);
        if (!existing) return;
        const now = Date.now();
        const elapsed = existing.playing ? Math.max(0, (now - existing.updatedAt) / 1000) : 0;
        const currentPos =
          typeof positionSec === 'number' && Number.isFinite(positionSec) && positionSec >= 0
            ? positionSec
            : existing.positionSec + elapsed;
        const updated: WatchTogetherState = {
          ...existing,
          playing: type === 'play' ? true : type === 'pause' ? false : existing.playing,
          positionSec: currentPos,
          updatedAt: now
        };
        watchTogetherByChannel.set(channelId, updated);
        broadcast({
          type: 'WATCH_TOGETHER_SYNC',
          payload: { channelId, state: updated }
        });
        break;
      }

      case 'BOT_COMMAND': {
        const { channelId, botId, commandName, args } = action.payload ?? {};
        if (!channelId || !botId || !commandName) return;
        const botRow = db
          .prepare(
            `SELECT b.id, b.server_id, b.bot_user_id, b.commands_json, u.display_name, u.avatar_url
             FROM server_bots b
             JOIN users u ON u.id = b.bot_user_id
             WHERE b.id = ?`
          )
          .get(botId) as
          | {
              id: string;
              server_id: string;
              bot_user_id: string;
              commands_json: string;
              display_name: string;
              avatar_url: string | null;
            }
          | undefined;
        if (!botRow) return;
        const ch = db
          .prepare('SELECT id FROM channels WHERE id = ? AND server_id = ?')
          .get(channelId, botRow.server_id);
        if (!ch) return;
        const cmds = parseBotCommands(botRow.commands_json);
        const cmd = cmds.find((c) => c.name === String(commandName).toLowerCase());
        if (!cmd) return;
        const cleanArgs = typeof args === 'string' ? args.trim().slice(0, 300) : '';
        const text = (cmd.replyTemplate || `Команда /${cmd.name} выполнена!`)
          .replace(/\{user\}/g, client.displayName)
          .replace(/\{args\}/g, cleanArgs);
        const nowDate = new Date();
        const nowTs = nowDate.getTime();
        const timeString = `Сегодня, в ${nowDate.getHours().toString().padStart(2, '0')}:${nowDate.getMinutes().toString().padStart(2, '0')}`;
        const msg: Message = {
          id: `bot-${nowTs}-${crypto.randomUUID().slice(0, 8)}`,
          channelId,
          authorId: botRow.bot_user_id,
          author: {
            id: botRow.bot_user_id,
            name: botRow.display_name,
            avatarUrl: botRow.avatar_url || undefined,
            color: '#818cf8'
          },
          content: text,
          timestamp: timeString,
          createdAt: nowTs,
          isGroupStart: true
        };
        saveMessage(msg);
        broadcast({
          type: 'MESSAGE_CREATE',
          payload: { channelId, message: msg }
        });
        break;
      }

      case 'WEBRTC_SIGNAL': {
        const { targetUserId, channelId, signal } = action.payload ?? {};
        if (!targetUserId || !channelId || !signal) return;
        broadcastToUsers(
          {
            type: 'WEBRTC_SIGNAL',
            payload: {
              fromUserId: client.userId,
              channelId,
              signal
            }
          },
          new Set([targetUserId])
        );
        break;
      }

      case 'POLL_VOTE': {
        const { channelId, messageId, optionId } = action.payload ?? {};
        if (!channelId || !messageId || !optionId) return;
        const updated = togglePollVote(messageId, client.userId, optionId);
        if (!updated) return;
        broadcast({
          type: 'MESSAGE_UPDATE',
          payload: {
            channelId,
            message: updated
          }
        });
        break;
      }

      case 'CALL_RING': {
        const { dmId, withVideo } = action.payload ?? {};
        if (!dmId || typeof dmId !== 'string') return;
        const dm = getDmChannel(dmId);
        if (!dm || !dm.memberIds.includes(client.userId)) return;
        if (dm.type === 'direct') {
          const otherId = dm.memberIds.find((id) => id !== client.userId);
          if (otherId && isBlockedEitherWay(client.userId, otherId)) return;
        }

        const targets = new Set(dm.memberIds.filter((id) => id !== client.userId));
        if (targets.size === 0) return;

        if (!activeDmCalls.has(dmId)) {
          const nowDate = new Date();
          const nowTs = nowDate.getTime();
          const dd = nowDate.getDate().toString().padStart(2, '0');
          const mm = (nowDate.getMonth() + 1).toString().padStart(2, '0');
          const yyyy = nowDate.getFullYear();
          const hh = nowDate.getHours().toString().padStart(2, '0');
          const min = nowDate.getMinutes().toString().padStart(2, '0');
          const msgId = `call-${nowTs}-${Math.random().toString(36).slice(2, 6)}`;
          const callMsg: Message = {
            id: msgId,
            channelId: dmId,
            authorId: client.userId,
            content: '',
            author: {
              id: client.userId,
              name: client.displayName,
              color: '#4ade80',
              avatarUrl: client.avatarUrl || undefined
            },
            timestamp: `${dd}.${mm}.${yyyy} ${hh}:${min}`,
            createdAt: nowTs,
            isGroupStart: true,
            editedAt: null,
            replyToId: null,
            pinned: false,
            reactions: [],
            attachments: [],
            embeds: [],
            callInfo: {
              status: 'active',
              startedAt: nowTs,
              endedAt: null,
              callerId: client.userId,
              callerName: client.displayName
            }
          };
          saveMessage(callMsg);
          activeDmCalls.set(dmId, {
            messageId: msgId,
            callerId: client.userId,
            callerName: client.displayName,
            startedAt: nowTs,
            everAnswered: false
          });
          broadcast({
            type: 'MESSAGE_CREATE',
            payload: { channelId: dmId, message: callMsg }
          });
        }

        broadcastToUsers(
          {
            type: 'CALL_INCOMING',
            payload: {
              dmId,
              fromUserId: client.userId,
              fromName: client.displayName,
              fromAvatarUrl: client.avatarUrl,
              withVideo: Boolean(withVideo),
              dmName: dm.name,
              isGroup: dm.type === 'group'
            }
          },
          targets
        );

        const callPushTargets = Array.from(targets).filter((id) => !isUserActivelyViewing(id));
        if (callPushTargets.length > 0) {
          void sendPushToUsers(callPushTargets, {
            title: 'Входящий звонок',
            body: `${client.displayName} ${withVideo ? 'приглашает в видеозвонок' : 'звонит вам'}`,
            dmId,
            tag: `call-${dmId}`
          }).catch(() => {});
        }
        break;
      }

      case 'CALL_DECLINE': {
        const { dmId } = action.payload ?? {};
        if (!dmId || typeof dmId !== 'string') return;
        const dm = getDmChannel(dmId);
        if (!dm || !dm.memberIds.includes(client.userId)) return;
        if (dm.type === 'direct') {
          const otherId = dm.memberIds.find((id) => id !== client.userId);
          if (otherId && isBlockedEitherWay(client.userId, otherId)) return;
        }

        const targets = new Set(dm.memberIds.filter((id) => id !== client.userId));
        if (targets.size === 0) return;

        broadcastToUsers(
          {
            type: 'CALL_DECLINED',
            payload: {
              dmId,
              userId: client.userId
            }
          },
          targets
        );
        break;
      }

      case 'SOUNDBOARD_PLAY': {
        const { serverId, soundId } = action.payload ?? {};
        if (!serverId || !soundId) return;
        const chId = userVoiceChannel.get(client.userId);
        if (!chId) return;
        const chMap = voiceByChannel.get(chId);
        if (!chMap || chMap.size === 0) return;

        const now = Date.now();
        const last = soundboardCooldown.get(client.userId) || 0;
        if (now - last < 3000) return;
        soundboardCooldown.set(client.userId, now);

        const row = db
          .prepare('SELECT * FROM server_sounds WHERE id = ? AND server_id = ?')
          .get(soundId, serverId) as
          | {
              id: string;
              server_id: string;
              name: string;
              emoji: string;
              audio_url: string;
              uploaded_by: string | null;
              created_at: number;
            }
          | undefined;
        if (!row) return;

        const targets = new Set(chMap.keys());
        broadcastToUsers(
          {
            type: 'SOUNDBOARD_PLAYED',
            payload: {
              channelId: chId,
              serverId,
              sound: {
                id: row.id,
                serverId: row.server_id,
                name: row.name,
                emoji: row.emoji,
                audioUrl: row.audio_url,
                uploadedBy: row.uploaded_by,
                createdAt: Number(row.created_at)
              },
              playedBy: client.userId,
              playedByName: client.displayName
            }
          },
          targets
        );
        break;
      }

      case 'SET_ACTIVITY': {
        const raw = action.payload?.activity;
        if (!raw || typeof raw.name !== 'string' || !raw.name.trim()) {
          userActivities.delete(client.userId);
          broadcast({
            type: 'ACTIVITY_UPDATE',
            payload: { userId: client.userId, activity: null }
          });
        } else {
          const actType: 'playing' | 'listening' =
            raw.type === 'listening' ? 'listening' : 'playing';
          const nextActivity: UserActivity = {
            name: raw.name.trim().slice(0, 64),
            type: actType,
            startedAt:
              typeof raw.startedAt === 'number' && Number.isFinite(raw.startedAt)
                ? raw.startedAt
                : Date.now()
          };
          userActivities.set(client.userId, nextActivity);
          broadcast({
            type: 'ACTIVITY_UPDATE',
            payload: { userId: client.userId, activity: nextActivity }
          });
        }
        break;
      }

      case 'CLIENT_VISIBILITY': {
        client.isVisible = Boolean(action.payload?.visible);
        break;
      }

      default:
        console.warn('[WS] Unhandled action:', action);
    }
  }

  const pingInterval = setInterval(() => {
    for (const [ws, meta] of clientMap.entries()) {
      if (!meta.isAlive) {
        console.log(`[WS] Client timed out: ${meta.username}`);
        ws.terminate();
        clientMap.delete(ws);
        continue;
      }
      meta.isAlive = false;
      ws.ping();
    }
  }, 30000);

  wss.on('close', () => {
    clearInterval(pingInterval);
  });

  function broadcastRelationshipUpdate(
    recipientUserId: string,
    otherUserId: string,
    relationship: RelationshipRecord | null
  ) {
    broadcastToUsers(
      {
        type: 'RELATIONSHIP_UPDATE',
        payload: { userId: otherUserId, relationship }
      },
      new Set([recipientUserId])
    );
  }

  function broadcastMessagesPurged(channelId: string, messageIds: string[]) {
    if (messageIds.length === 0) return;
    broadcast({
      type: 'MESSAGES_PURGED',
      payload: { channelId, messageIds }
    });
  }

  return {
    wss,
    isUserConnected,
    isUserActivelyViewing,
    getEffectiveStatus,
    broadcastUserUpdate,
    broadcastPresence,
    broadcastServerUpdate,
    broadcastServerDelete,
    broadcastDmUpdate,
    broadcastDmDelete,
    broadcastMessageCreate,
    broadcastMessagesPurged,
    disconnectSessions,
    kickFromServerVoice,
    broadcastRelationshipUpdate
  };
}
