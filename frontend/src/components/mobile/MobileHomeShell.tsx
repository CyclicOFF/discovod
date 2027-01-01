import { useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  Check,
  ChevronDown,
  ChevronRight,
  Gamepad2,
  Hash,
  Headphones,
  Lock,
  MessageCircle,
  Mic,
  MicOff,
  PhoneOff,
  Plus,
  Search,
  Settings,
  Trash2,
  UserPlus,
  Users,
  Volume2,
  X
} from 'lucide-react';
import { api, resolveAssetUrl } from '../../lib/api';
import type { DmChannel, ServerChannel } from '../../lib/api';
import { cn } from '../../lib/utils';
import { voiceManager } from '../../lib/webrtc';
import { hasServerPermission, useAppStore } from '../../store/useAppStore';
import type { Message } from '../../store/useAppStore';
import { STATUS_LABELS, StatusBadge } from '../common/StatusBadge';
import { StyledDisplayName } from '../common/StyledDisplayName';
import { MobileServerSheet } from './MobileServerSheet';

function formatRelativeShort(ts?: number): string {
  if (!ts) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'сейчас';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} м.`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} ч.`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return `${diffDays} д.`;
  const diffMonths = Math.floor(diffDays / 30);
  return `${diffMonths} мес.`;
}

function getLastMessagePreview(msgs: Message[], currentUserId?: string): { text: string; ts?: number } {
  for (let i = msgs.length - 1; i >= 0; i--) {
    const m = msgs[i];
    if (m.type === 'divider') continue;
    if (m.callInfo) {
      const label =
        m.callInfo.status === 'active'
          ? 'Идёт звонок'
          : m.callInfo.status === 'missed'
            ? 'Пропущенный звонок'
            : 'Звонок завершён';
      return { text: label, ts: m.createdAt };
    }
    const prefix = m.authorId && currentUserId && m.authorId === currentUserId ? 'Вы: ' : m.author?.name ? `${m.author.name}: ` : '';
    const body = m.content?.trim() || (m.attachments?.length ? 'Вложение' : m.poll ? 'Опрос' : 'Сообщение');
    return { text: `${prefix}${body}`, ts: m.createdAt };
  }
  return { text: 'Нет сообщений', ts: undefined };
}

export function MobileHomeShell() {
  const {
    servers,
    dms,
    users,
    currentUser,
    activeServerId,
    activeChannelId,
    activeDmId,
    setActiveServer,
    setActiveChannel,
    setActiveDm,
    setMobileNavOpen,
    setMobileTab,
    setQuickSwitcherOpen,
    setCreateServerOpen,
    messagesByChannel,
    readStates,
    mutedChannels,
    voiceStates,
    userActivities,
    activeVoiceChannelId,
    isMuted,
    isDeafened,
    toggleMute,
    toggleDeafen,
    serverFolders,
    toggleServerFolder,
    relationships
  } = useAppStore();

  const pendingInCount = useMemo(
    () => Object.values(relationships).filter((r) => r.status === 'pending_in').length,
    [relationships]
  );

  const [collapsedCats, setCollapsedCats] = useState<Record<string, boolean>>({});
  const [inviteCopied, setInviteCopied] = useState(false);
  const [createChOpen, setCreateChOpen] = useState(false);
  const [newChName, setNewChName] = useState('');
  const [newChType, setNewChType] = useState<'text' | 'voice'>('text');
  const [newChLimit, setNewChLimit] = useState(0);
  const [chBusy, setChBusy] = useState(false);
  const [editCh, setEditCh] = useState<ServerChannel | null>(null);
  const [editChName, setEditChName] = useState('');
  const [editChTopic, setEditChTopic] = useState('');
  const [editChSlowmode, setEditChSlowmode] = useState(0);
  const [editChLimit, setEditChLimit] = useState(0);
  const [chErr, setChErr] = useState<string | null>(null);
  const [serverSheetOpen, setServerSheetOpen] = useState(false);
  const [createCatOpen, setCreateCatOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [nickModalOpen, setNickModalOpen] = useState(false);
  const [nickInput, setNickInput] = useState('');

  const usersById = useMemo(() => {
    const map = new Map(users.map((u) => [u.id, u]));
    if (currentUser) map.set(currentUser.id, currentUser);
    return map;
  }, [users, currentUser]);

  const activeVoiceUserIds = useMemo(() => {
    const map = new Map<string, string>();
    for (const [chId, list] of Object.entries(voiceStates)) {
      for (const p of list) {
        map.set(p.userId, chId);
      }
    }
    return map;
  }, [voiceStates]);

  const unreadTotal = useMemo(() => {
    let total = 0;
    const myId = currentUser?.id;
    for (const s of servers) {
      for (const ch of s.channels) {
        if (ch.type !== 'text' || mutedChannels[ch.id]) continue;
        const lastRead = readStates[ch.id] || 0;
        for (const m of messagesByChannel[ch.id] || []) {
          if (m.type !== 'divider' && m.authorId !== myId && (m.createdAt || 0) > lastRead) total++;
        }
      }
    }
    for (const d of dms) {
      if (mutedChannels[d.id]) continue;
      const lastRead = readStates[d.id] || 0;
      for (const m of messagesByChannel[d.id] || []) {
        if (m.type !== 'divider' && m.authorId !== myId && (m.createdAt || 0) > lastRead) total++;
      }
    }
    return total;
  }, [servers, dms, messagesByChannel, readStates, mutedChannels, currentUser?.id]);

  const dmUnreadCount = useMemo(() => {
    let total = 0;
    const myId = currentUser?.id;
    for (const d of dms) {
      if (mutedChannels[d.id]) continue;
      const lastRead = readStates[d.id] || 0;
      for (const m of messagesByChannel[d.id] || []) {
        if (m.type !== 'divider' && m.authorId !== myId && (m.createdAt || 0) > lastRead) total++;
      }
    }
    return total;
  }, [dms, messagesByChannel, readStates, mutedChannels, currentUser?.id]);

  const activeServer = activeServerId !== 'home' ? servers.find((s) => s.id === activeServerId) : undefined;
  const canManageChannels = Boolean(
    activeServer && hasServerPermission(activeServer, currentUser?.id, 'MANAGE_CHANNELS')
  );

  const getDmOtherMember = (dm: DmChannel) => {
    const otherId = dm.memberIds.find((id) => id !== currentUser?.id);
    if (!otherId) return undefined;
    const fromUsers = usersById.get(otherId);
    if (fromUsers) return fromUsers;
    const fromMembers = dm.members?.find((m) => m.id === otherId);
    if (!fromMembers) return undefined;
    return {
      ...fromMembers,
      status: 'offline' as const,
      nameEffect: null,
      nameColorPrimary: null,
      nameColorSecondary: null
    };
  };

  const getDmTitle = (dm: DmChannel) => {
    if (dm.type === 'group') {
      if (dm.name) return dm.name;
      const names = dm.memberIds
        .filter((id) => id !== currentUser?.id)
        .map((id) => usersById.get(id)?.displayName || dm.members?.find((m) => m.id === id)?.displayName)
        .filter(Boolean);
      return names.length > 0 ? names.join(', ') : 'Групповой чат';
    }
    return getDmOtherMember(dm)?.displayName || 'Личный чат';
  };

  const sortedDms = useMemo(() => {
    return [...dms].sort((a, b) => {
      const msgsA = messagesByChannel[a.id] || [];
      const msgsB = messagesByChannel[b.id] || [];
      const lastA = msgsA.length > 0 ? msgsA[msgsA.length - 1]?.createdAt || 0 : 0;
      const lastB = msgsB.length > 0 ? msgsB[msgsB.length - 1]?.createdAt || 0 : 0;
      return lastB - lastA;
    });
  }, [dms, messagesByChannel]);

  const activeContacts = useMemo(() => {
    return users.filter(
      (u) =>
        u.id !== currentUser?.id &&
        u.status !== 'offline' &&
        u.status !== 'invisible' &&
        (activeVoiceUserIds.has(u.id) || Boolean(userActivities[u.id]))
    );
  }, [users, currentUser?.id, activeVoiceUserIds, userActivities]);

  const handleCopyInvite = async () => {
    if (!activeServer) return;
    try {
      const res = await api.createServerInvite(activeServer.id, {});
      const url = `${window.location.origin}/?invite=${res.invite.code}`;
      await navigator.clipboard.writeText(url);
      setInviteCopied(true);
      setTimeout(() => setInviteCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const activeVoiceChannelName = useMemo(() => {
    if (!activeVoiceChannelId) return '';
    for (const s of servers) {
      const ch = s.channels.find((c) => c.id === activeVoiceChannelId);
      if (ch) return ch.name;
    }
    const dm = dms.find((d) => d.id === activeVoiceChannelId);
    if (dm) return getDmTitle(dm);
    return 'Голосовой канал';
  }, [activeVoiceChannelId, servers, dms]);

  const serverOnlineCount = useMemo(() => {
    if (!activeServer) return 0;
    return activeServer.members.filter((m) => {
      const u = usersById.get(m.userId);
      return u && u.status !== 'offline' && u.status !== 'invisible';
    }).length;
  }, [activeServer, usersById]);

  const selfAvatar = resolveAssetUrl(currentUser?.avatarUrl);

  return (
    <div className="flex h-full min-h-full w-full mobile-theme-canvas pt-safe relative overflow-hidden">
      {/* Left Server Rail (Discord iOS style) */}
      <div className="w-[68px] flex-shrink-0 flex flex-col items-center pt-2 pb-28 overflow-y-auto scrollbar-none gap-2">
        {/* Home / Messages Button */}
        <div className="relative flex items-center justify-center w-full flex-shrink-0">
          <div
            className={cn(
              'absolute left-0 w-1 rounded-r-full bg-white transition-all',
              activeServerId === 'home' ? 'h-9 opacity-100' : dmUnreadCount > 0 ? 'h-2 opacity-100' : 'h-0 opacity-0'
            )}
          />
          <button
            type="button"
            aria-label="Сообщения"
            onClick={() => setActiveServer('home')}
            className={cn(
              'w-12 h-12 rounded-[16px] flex items-center justify-center transition-colors cursor-pointer relative flex-shrink-0',
              activeServerId === 'home'
                ? 'bg-discord-blue text-white'
                : 'bg-[var(--bg-primary)] text-gray-200'
            )}
          >
            <MessageCircle className="w-6 h-6" />
            {dmUnreadCount > 0 && activeServerId !== 'home' && (
              <span className="absolute -bottom-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#f23f43] border-2 border-[var(--bg-tertiary)] text-[10px] font-bold text-white flex items-center justify-center">
                {dmUnreadCount > 99 ? '99+' : dmUnreadCount}
              </span>
            )}
          </button>
        </div>

        <div className="w-8 h-[2px] rounded-full bg-white/10 my-0.5 flex-shrink-0" />

        {/* Server Folders + Ungrouped Icons */}
        {(() => {
          const serversById = new Map(servers.map((s) => [s.id, s]));
          const folderedIds = new Set(serverFolders.flatMap((f) => f.serverIds));
          const ungrouped = servers.filter((s) => !folderedIds.has(s.id));

          const renderMobileServerIcon = (srv: (typeof servers)[number]) => {
            const isSelected = activeServerId === srv.id;
            const iconSrc = resolveAssetUrl(srv.iconUrl);
            let srvMentions = 0;
            let srvUnread = false;
            const uname = currentUser?.username?.toLowerCase();
            const mentionRe = uname
              ? new RegExp(`@${uname.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![a-zA-Z0-9_.-])`, 'i')
              : null;
            for (const ch of srv.channels) {
              if (ch.type !== 'text' || mutedChannels[ch.id]) continue;
              const lastRead = readStates[ch.id] || 0;
              for (const m of messagesByChannel[ch.id] || []) {
                if (m.type === 'divider' || m.authorId === currentUser?.id) continue;
                if ((m.createdAt || 0) > lastRead) {
                  srvUnread = true;
                  if (m.content && (/@(everyone|here)\b/i.test(m.content) || mentionRe?.test(m.content))) {
                    srvMentions++;
                  }
                }
              }
            }

            return (
              <div key={srv.id} className="relative flex items-center justify-center w-full flex-shrink-0">
                <div
                  className={cn(
                    'absolute left-0 w-1 rounded-r-full bg-white transition-all',
                    isSelected ? 'h-9 opacity-100' : srvUnread ? 'h-2 opacity-100' : 'h-0 opacity-0'
                  )}
                />
                <button
                  type="button"
                  aria-label={srv.name}
                  onClick={() => setActiveServer(srv.id)}
                  className={cn(
                    'w-12 h-12 rounded-[16px] flex items-center justify-center overflow-hidden text-lg font-semibold cursor-pointer relative',
                    isSelected ? 'bg-discord-blue text-white' : 'bg-[var(--bg-primary)] text-gray-100'
                  )}
                >
                  {iconSrc ? (
                    <img src={iconSrc} alt={srv.name} className="w-full h-full object-cover" />
                  ) : (
                    srv.name.charAt(0).toUpperCase()
                  )}
                </button>
                {srvMentions > 0 && (
                  <span className="absolute -bottom-0.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#f23f43] border-2 border-[var(--bg-tertiary)] text-[10px] font-bold text-white flex items-center justify-center pointer-events-none">
                    {srvMentions > 99 ? '99+' : srvMentions}
                  </span>
                )}
              </div>
            );
          };

          return (
            <>
              {serverFolders.map((folder) => {
                const fServers = folder.serverIds
                  .map((id) => serversById.get(id))
                  .filter((s): s is (typeof servers)[number] => Boolean(s));
                if (fServers.length === 0) return null;
                if (folder.collapsed) {
                  return (
                    <button
                      key={folder.id}
                      type="button"
                      onClick={() => toggleServerFolder(folder.id)}
                      style={{ backgroundColor: `${folder.color}33` }}
                      className="w-12 h-12 rounded-[16px] p-1.5 grid grid-cols-2 gap-1 cursor-pointer border border-white/[0.08] flex-shrink-0"
                    >
                      {fServers.slice(0, 4).map((s) => {
                        const icon = resolveAssetUrl(s.iconUrl);
                        return (
                          <div
                            key={s.id}
                            className="w-full h-full rounded-[4px] bg-[var(--bg-primary)] overflow-hidden flex items-center justify-center text-[9px] font-bold text-white"
                          >
                            {icon ? <img src={icon} alt={s.name} className="w-full h-full object-cover" /> : s.name.charAt(0).toUpperCase()}
                          </div>
                        );
                      })}
                    </button>
                  );
                }
                return (
                  <div
                    key={folder.id}
                    style={{ backgroundColor: `${folder.color}22` }}
                    className="w-14 rounded-[18px] py-1.5 flex flex-col items-center gap-1.5 border border-white/[0.06] flex-shrink-0"
                  >
                    <button
                      type="button"
                      onClick={() => toggleServerFolder(folder.id)}
                      style={{ color: folder.color }}
                      className="text-[10px] font-bold px-1 truncate max-w-full cursor-pointer"
                    >
                      {folder.name}
                    </button>
                    {fServers.map(renderMobileServerIcon)}
                  </div>
                );
              })}
              {ungrouped.map(renderMobileServerIcon)}
            </>
          );
        })()}

        {/* Add Server */}
        <button
          type="button"
          aria-label="Добавить сервер"
          onClick={() => setCreateServerOpen(true)}
          className="w-12 h-12 rounded-[16px] bg-[var(--bg-primary)] text-emerald-400 flex items-center justify-center cursor-pointer flex-shrink-0 mt-0.5"
        >
          <Plus className="w-6 h-6" />
        </button>
      </div>

      {/* Main Rounded Card (Messages or Server Channels) */}
      <div className="flex-1 min-w-0 bg-[var(--bg-secondary)] rounded-tl-[22px] border-t border-l border-white/[0.06] flex flex-col overflow-hidden">
        {activeServerId === 'home' ? (
          <>
            {/* Messages Header (Discord iOS screenshot 2) */}
            <div className="px-4 pt-4 pb-2.5 flex-shrink-0">
              <h1 className="text-[22px] font-extrabold text-white tracking-tight">Сообщения</h1>
            </div>

            {/* Search + Add Friends + New DM */}
            <div className="px-3.5 pb-3 flex items-center gap-2 flex-shrink-0">
              <button
                type="button"
                aria-label="Поиск"
                onClick={() => setQuickSwitcherOpen(true)}
                className="w-9 h-9 rounded-full bg-white/[0.08] text-gray-200 flex items-center justify-center cursor-pointer flex-shrink-0 active:bg-white/[0.15]"
              >
                <Search className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveDm(null);
                  setMobileNavOpen(false);
                }}
                className="flex-1 h-9 rounded-full bg-white/[0.08] text-gray-100 text-[13px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer active:bg-white/[0.15] min-w-0"
              >
                <UserPlus className="w-4 h-4 flex-shrink-0" />
                <span className="truncate">Друзья</span>
                {pendingInCount > 0 && (
                  <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#f23f43] text-[10px] font-bold text-white flex items-center justify-center flex-shrink-0">
                    {pendingInCount > 99 ? '99+' : pendingInCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                aria-label="Новый чат"
                onClick={() => setQuickSwitcherOpen(true)}
                className="w-9 h-9 rounded-full bg-discord-blue text-white flex items-center justify-center cursor-pointer flex-shrink-0 active:opacity-90"
              >
                <Plus className="w-5 h-5" />
              </button>
            </div>

            {/* Active Contacts Horizontal Strip */}
            {activeContacts.length > 0 && (
              <div className="px-3.5 pb-3 flex items-stretch gap-2.5 overflow-x-auto scrollbar-none flex-shrink-0">
                {activeContacts.slice(0, 10).map((u) => {
                  const uAvatar = resolveAssetUrl(u.avatarUrl);
                  const act = userActivities[u.id];
                  const inVoice = activeVoiceUserIds.has(u.id);
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={async () => {
                        try {
                          const res = await api.openDirectDm(u.id);
                          useAppStore.getState().upsertDm(res.dm);
                          setActiveDm(res.dm.id);
                          setMobileNavOpen(false);
                        } catch {
                          // ignore
                        }
                      }}
                      className="min-w-[168px] max-w-[190px] p-2.5 rounded-2xl bg-white/[0.06] border border-white/[0.06] flex items-center gap-2.5 text-left cursor-pointer active:bg-white/[0.1] flex-shrink-0"
                    >
                      <div className="w-10 h-10 rounded-full bg-discord-blue relative flex-shrink-0 flex items-center justify-center text-white font-bold overflow-visible">
                        {uAvatar ? (
                          <img src={uAvatar} alt={u.displayName} className="w-full h-full object-cover rounded-full" />
                        ) : (
                          u.displayName.charAt(0).toUpperCase()
                        )}
                        <StatusBadge
                          status={u.status}
                          size={14}
                          cutoutColor="#2e3038"
                          className="absolute -bottom-0.5 -right-0.5"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-[13px] font-bold text-white truncate">{u.displayName}</div>
                        <div className="text-[11px] text-emerald-400 flex items-center gap-1 truncate">
                          {inVoice ? (
                            <>
                              <Volume2 className="w-3 h-3 flex-shrink-0" />
                              <span className="truncate">В голосовом</span>
                            </>
                          ) : act ? (
                            <>
                              <Gamepad2 className="w-3 h-3 text-indigo-300 flex-shrink-0" />
                              <span className="truncate text-indigo-300">{act.name}</span>
                            </>
                          ) : null}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {/* DM List */}
            <div className="flex-1 overflow-y-auto px-2.5 pb-28 scrollbar-thin">
              {sortedDms.length === 0 ? (
                <div className="px-4 py-10 text-center text-sm text-discord-gray-400">
                  Пока нет диалогов. Нажмите «Пользователи», чтобы начать переписку.
                </div>
              ) : (
                sortedDms.map((dm) => {
                  const other = getDmOtherMember(dm);
                  const avatarSrc = other ? resolveAssetUrl(other.avatarUrl) : undefined;
                  const title = getDmTitle(dm);
                  const isCurrent = activeDmId === dm.id;
                  const msgs = messagesByChannel[dm.id] || [];
                  const preview = getLastMessagePreview(msgs, currentUser?.id);
                  const lastRead = readStates[dm.id] || 0;
                  const isMutedCh = Boolean(mutedChannels[dm.id]);
                  const hasUnread =
                    !isMutedCh &&
                    msgs.some((m) => m.type !== 'divider' && (m.createdAt || 0) > lastRead && m.authorId !== currentUser?.id);

                  return (
                    <button
                      key={dm.id}
                      type="button"
                      onClick={() => {
                        setActiveDm(dm.id);
                        setMobileNavOpen(false);
                      }}
                      className={cn(
                        'w-full flex items-center gap-3 px-2.5 py-2.5 rounded-2xl text-left cursor-pointer transition-colors mb-0.5',
                        isCurrent ? 'bg-white/[0.09]' : 'active:bg-white/[0.06]'
                      )}
                    >
                      <div className="w-11 h-11 rounded-full bg-discord-blue relative flex-shrink-0 flex items-center justify-center text-white text-sm font-bold">
                        {dm.type === 'group' ? (
                          <Users className="w-5 h-5" />
                        ) : avatarSrc ? (
                          <img src={avatarSrc} alt={title} className="w-full h-full object-cover rounded-full" />
                        ) : (
                          title.charAt(0).toUpperCase()
                        )}
                        {dm.type === 'direct' && other && (
                          <StatusBadge
                            status={other.status}
                            size={15}
                            cutoutColor="var(--bg-secondary)"
                            className="absolute -bottom-0.5 -right-0.5"
                          />
                        )}
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <div className={cn('text-[15px] truncate', hasUnread ? 'font-bold text-white' : 'font-semibold text-gray-100')}>
                            {dm.type === 'direct' && other && other.status !== 'offline' && other.status !== 'invisible' ? (
                              <StyledDisplayName
                                name={title}
                                effect={other.nameEffect}
                                primaryColor={other.nameColorPrimary}
                                secondaryColor={other.nameColorSecondary}
                              />
                            ) : (
                              title
                            )}
                          </div>
                          <div className="flex items-center gap-1 flex-shrink-0 text-[11px] text-discord-gray-400">
                            {isMutedCh && <BellOff className="w-3 h-3" />}
                            <span>{formatRelativeShort(preview.ts)}</span>
                          </div>
                        </div>
                        <div
                          className={cn(
                            'text-[13px] truncate mt-0.5',
                            hasUnread ? 'text-gray-200 font-medium' : 'text-discord-gray-400'
                          )}
                        >
                          {preview.text}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </>
        ) : activeServer ? (
          <>
            {/* Server Header (Discord iOS screenshot 3) */}
            <div className="px-4 pt-4 pb-2 flex items-start justify-between gap-2 flex-shrink-0">
              <button
                type="button"
                onClick={() => setServerSheetOpen(true)}
                className="text-left min-w-0 cursor-pointer"
              >
                <div className="flex items-center gap-1 text-[20px] font-extrabold text-white tracking-tight">
                  <span className="truncate">{activeServer.name}</span>
                  <ChevronRight className="w-4 h-4 text-discord-gray-400 flex-shrink-0 mt-0.5" />
                </div>
                <div className="text-[12px] text-discord-gray-400 mt-0.5">
                  {activeServer.members.length} участн. • В сети: {serverOnlineCount}
                </div>
              </button>
            </div>

            {/* Search + Invite */}
            <div className="px-3.5 pb-3 flex items-center gap-2 flex-shrink-0">
              <button
                type="button"
                onClick={() => setQuickSwitcherOpen(true)}
                className="flex-1 h-9 rounded-full bg-white/[0.08] text-discord-gray-300 text-[13px] font-semibold flex items-center justify-center gap-2 cursor-pointer active:bg-white/[0.15]"
              >
                <Search className="w-4 h-4" />
                <span>Поиск</span>
              </button>
              <button
                type="button"
                aria-label="Пригласить на сервер"
                onClick={handleCopyInvite}
                className="w-9 h-9 rounded-full bg-white/[0.08] text-gray-100 flex items-center justify-center cursor-pointer active:bg-white/[0.15] flex-shrink-0"
              >
                {inviteCopied ? <Check className="w-4 h-4 text-emerald-400" /> : <UserPlus className="w-4 h-4" />}
              </button>
            </div>

            {/* Categories & Channels */}
            <div className="flex-1 overflow-y-auto px-2 pb-28 scrollbar-thin">
              {(() => {
                const cats = [...(activeServer.categories || [])].sort((a, b) => a.position - b.position);
                const uncategorized = activeServer.channels.filter((c) => !c.categoryId);

                const renderChannel = (ch: (typeof activeServer.channels)[number]) => {
                  const isActive = activeChannelId === ch.id;
                  const lastRead = readStates[ch.id] || 0;
                  const isMutedCh = Boolean(mutedChannels[ch.id]);
                  const msgs = messagesByChannel[ch.id] || [];
                  const hasUnread =
                    ch.type === 'text' &&
                    !isMutedCh &&
                    !isActive &&
                    msgs.some((m) => m.type !== 'divider' && (m.createdAt || 0) > lastRead && m.authorId !== currentUser?.id);
                  const vpList = ch.type === 'voice' ? voiceStates[ch.id] || [] : [];

                  return (
                    <div key={ch.id} className="mb-0.5">
                      <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveChannel(ch.id);
                          setMobileNavOpen(false);
                        }}
                        className={cn(
                          'flex-1 min-w-0 flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left text-[15px] cursor-pointer transition-colors',
                          isActive
                            ? 'bg-white/[0.11] text-white font-semibold'
                            : hasUnread
                              ? 'text-white font-semibold active:bg-white/[0.06]'
                              : isMutedCh
                                ? 'text-discord-gray-400/60 active:bg-white/[0.06]'
                                : 'text-discord-gray-300 active:bg-white/[0.06]'
                        )}
                      >
                        {ch.type === 'voice' ? (
                          <Volume2 className={cn('w-5 h-5 flex-shrink-0', vpList.length > 0 ? 'text-emerald-400' : 'text-discord-gray-400')} />
                        ) : ch.isPrivate ? (
                          <Lock className="w-5 h-5 text-discord-gray-400 flex-shrink-0" />
                        ) : (
                          <Hash className="w-5 h-5 text-discord-gray-400 flex-shrink-0" />
                        )}
                        <span className="truncate flex-1">{ch.name}</span>
                        {ch.type === 'voice' && (ch.userLimit || 0) > 0 && (
                          <span
                            className={cn(
                              'text-[10px] font-semibold px-1.5 py-0.5 rounded bg-black/30 tabular-nums flex-shrink-0',
                              vpList.length >= (ch.userLimit || 0) ? 'text-red-400' : 'text-discord-gray-300'
                            )}
                          >
                            {vpList.length} / {ch.userLimit}
                          </span>
                        )}
                        {hasUnread && <span className="w-2 h-2 rounded-full bg-white flex-shrink-0" />}
                      </button>
                      {canManageChannels && (
                        <button
                          type="button"
                          aria-label={`Настроить ${ch.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setChErr(null);
                            setEditCh(ch);
                            setEditChName(ch.name);
                            setEditChTopic(ch.topic || '');
                            setEditChSlowmode(ch.slowmodeSeconds || 0);
                            setEditChLimit(ch.userLimit || 0);
                          }}
                          className="p-2 rounded-lg text-discord-gray-400 active:text-white active:bg-white/[0.08] cursor-pointer flex-shrink-0"
                        >
                          <Settings className="w-4 h-4" />
                        </button>
                      )}
                      </div>

                      {ch.type === 'voice' && vpList.length > 0 && (
                        <div className="pl-10 pr-2 py-1 flex flex-col gap-1.5">
                          {vpList.map((vp) => {
                            const u = usersById.get(vp.userId);
                            const uAvatar = resolveAssetUrl(u?.avatarUrl);
                            return (
                              <div key={vp.userId} className="flex items-center gap-2 text-[13px] text-gray-200">
                                <div className="w-6 h-6 rounded-full bg-discord-blue flex items-center justify-center text-[10px] font-bold text-white overflow-hidden flex-shrink-0">
                                  {uAvatar ? (
                                    <img src={uAvatar} alt={u?.displayName || ''} className="w-full h-full object-cover" />
                                  ) : (
                                    (u?.displayName || 'У').charAt(0).toUpperCase()
                                  )}
                                </div>
                                <span className="truncate flex-1">{u?.displayName || 'Участник'}</span>
                                {vp.muted && <MicOff className="w-3.5 h-3.5 text-red-400 flex-shrink-0" />}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                };

                return (
                  <>
                    {uncategorized.map(renderChannel)}
                    {cats.map((cat) => {
                      const catChannels = activeServer.channels.filter((c) => c.categoryId === cat.id);
                      if (catChannels.length === 0) return null;
                      const isCollapsed = Boolean(collapsedCats[cat.id]);
                      return (
                        <div key={cat.id} className="mt-3">
                          <button
                            type="button"
                            onClick={() => setCollapsedCats((prev) => ({ ...prev, [cat.id]: !prev[cat.id] }))}
                            className="w-full flex items-center gap-1 px-2 py-1 text-[12px] font-bold text-discord-gray-400 uppercase tracking-wide cursor-pointer"
                          >
                            {isCollapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                            <span className="truncate">{cat.name}</span>
                          </button>
                          {!isCollapsed && catChannels.map(renderChannel)}
                        </div>
                      );
                    })}
                  </>
                );
              })()}
            </div>
          </>
        ) : null}
      </div>

      {/* Floating Bottom User Dock (Discord iOS screenshots 2 & 3) */}
      {currentUser && (
        <div className="absolute left-2.5 right-2.5 bottom-[max(16px,env(safe-area-inset-bottom))] z-30">
          <div className="rounded-2xl bg-[#18191e]/95 backdrop-blur-xl border border-white/[0.1] shadow-[0_12px_36px_rgba(0,0,0,0.7)] px-3.5 py-2.5 flex flex-col gap-2">
            {activeVoiceChannelId && (
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => {
                    const ownerSrv = servers.find((s) => s.channels.some((c) => c.id === activeVoiceChannelId));
                    if (ownerSrv) {
                      setActiveServer(ownerSrv.id);
                      setActiveChannel(activeVoiceChannelId);
                    } else {
                      setActiveDm(activeVoiceChannelId);
                    }
                    setMobileNavOpen(false);
                  }}
                  className="flex items-center gap-1.5 text-xs font-semibold text-emerald-400 truncate cursor-pointer"
                >
                  <Volume2 className="w-4 h-4 flex-shrink-0" />
                  <span className="truncate">{activeVoiceChannelName}</span>
                </button>
                <div className="flex items-center gap-1.5 flex-shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      toggleMute();
                      setTimeout(() => voiceManager.syncMuteDeafen(), 0);
                    }}
                    className={cn(
                      'w-8 h-8 rounded-full flex items-center justify-center cursor-pointer',
                      isMuted ? 'bg-white text-black' : 'bg-white/10 text-white'
                    )}
                  >
                    {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      toggleDeafen();
                      setTimeout(() => voiceManager.syncMuteDeafen(), 0);
                    }}
                    className={cn(
                      'w-8 h-8 rounded-full flex items-center justify-center cursor-pointer',
                      isDeafened ? 'bg-white text-black' : 'bg-white/10 text-white'
                    )}
                  >
                    <Headphones className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => voiceManager.leaveChannel()}
                    className="w-8 h-8 rounded-full bg-red-500 text-white flex items-center justify-center cursor-pointer"
                  >
                    <PhoneOff className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setMobileTab('you')}
                className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
              >
                <div className="w-9 h-9 rounded-full bg-discord-blue relative flex-shrink-0 flex items-center justify-center text-white text-sm font-bold">
                  {selfAvatar ? (
                    <img src={selfAvatar} alt={currentUser.displayName} className="w-full h-full object-cover rounded-full" />
                  ) : (
                    currentUser.displayName.charAt(0).toUpperCase()
                  )}
                  <StatusBadge
                    status={currentUser.status}
                    size={13}
                    cutoutColor="#18191e"
                    className="absolute -bottom-0.5 -right-0.5"
                  />
                </div>
                <div className="min-w-0">
                  <div className="text-[14px] font-bold text-white truncate flex items-center gap-1">
                    <StyledDisplayName
                      name={currentUser.displayName}
                      effect={currentUser.nameEffect}
                      primaryColor={currentUser.nameColorPrimary}
                      secondaryColor={currentUser.nameColorSecondary}
                    />
                    <ChevronDown className="w-3.5 h-3.5 text-discord-gray-400 flex-shrink-0" />
                  </div>
                  <div className="text-[11px] text-discord-gray-400 truncate">
                    {currentUser.customStatus || STATUS_LABELS[currentUser.status]}
                  </div>
                </div>
              </button>

              <button
                type="button"
                aria-label="Уведомления"
                onClick={() => setMobileTab('notifications')}
                className="w-10 h-10 rounded-xl bg-white/[0.08] text-gray-100 flex items-center justify-center relative cursor-pointer active:bg-white/[0.15] flex-shrink-0"
              >
                <Bell className="w-5 h-5" />
                {unreadTotal > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#f23f43] text-[10px] font-bold text-white flex items-center justify-center">
                    {unreadTotal > 99 ? '99+' : unreadTotal}
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Create Channel Modal */}
      {createChOpen && activeServer && (
        <div
          onClick={() => setCreateChOpen(false)}
          className="fixed inset-0 z-[320] bg-black/75 flex items-center justify-center p-4 animate-backdrop-in"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newChName.trim() || chBusy) return;
              setChBusy(true);
              setChErr(null);
              try {
                const res = await api.createChannel(activeServer.id, {
                  name: newChName.trim(),
                  type: newChType,
                  categoryId: null,
                  userLimit: newChType === 'voice' ? newChLimit : 0
                });
                useAppStore.getState().upsertServer(res.server);
                setActiveChannel(res.channelId);
                setCreateChOpen(false);
                setMobileNavOpen(false);
              } catch (err: any) {
                setChErr(err?.message || 'Не удалось создать канал');
              } finally {
                setChBusy(false);
              }
            }}
            className="w-full max-w-[360px] bg-[#1a1a1e] border border-white/[0.08] rounded-2xl p-5 shadow-2xl animate-modal-in flex flex-col gap-3.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">Создать канал</h3>
              <button
                type="button"
                onClick={() => setCreateChOpen(false)}
                className="w-8 h-8 rounded-full bg-white/10 text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {chErr && <div className="text-xs text-red-300 bg-red-500/15 border border-red-500/35 rounded-lg px-3 py-2">{chErr}</div>}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setNewChType('text')}
                className={cn(
                  'flex-1 py-2 rounded-lg text-sm font-semibold flex items-center justify-center gap-1.5 border cursor-pointer',
                  newChType === 'text' ? 'bg-discord-blue/25 border-discord-blue text-white' : 'bg-[#111216] border-white/[0.06] text-discord-gray-300'
                )}
              >
                <Hash className="w-4 h-4" />
                Текст
              </button>
              <button
                type="button"
                onClick={() => setNewChType('voice')}
                className={cn(
                  'flex-1 py-2 rounded-lg text-sm font-semibold flex items-center justify-center gap-1.5 border cursor-pointer',
                  newChType === 'voice' ? 'bg-discord-blue/25 border-discord-blue text-white' : 'bg-[#111216] border-white/[0.06] text-discord-gray-300'
                )}
              >
                <Volume2 className="w-4 h-4" />
                Голос
              </button>
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase text-discord-gray-400 mb-1">Название</label>
              <input
                type="text"
                required
                maxLength={40}
                value={newChName}
                onChange={(e) => setNewChName(e.target.value)}
                placeholder="новый-канал"
                className="w-full h-10 px-3 rounded-lg bg-[#111216] border border-white/[0.06] text-[16px] text-white outline-none focus:border-discord-blue"
              />
            </div>
            {newChType === 'voice' && (
              <div>
                <label className="block text-[11px] font-bold uppercase text-discord-gray-400 mb-1">Лимит участников (0 = без лимита)</label>
                <input
                  type="number"
                  min={0}
                  max={99}
                  value={newChLimit}
                  onChange={(e) => setNewChLimit(Math.max(0, Math.min(99, Number(e.target.value) || 0)))}
                  className="w-full h-10 px-3 rounded-lg bg-[#111216] border border-white/[0.06] text-[16px] text-white outline-none focus:border-discord-blue"
                />
              </div>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setCreateChOpen(false)} className="px-3.5 py-2 rounded-lg text-sm text-gray-300 cursor-pointer">
                Отмена
              </button>
              <button type="submit" disabled={chBusy || !newChName.trim()} className="px-4 py-2 rounded-lg bg-discord-blue text-sm font-semibold text-white disabled:opacity-50 cursor-pointer">
                {chBusy ? '...' : 'Создать'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Mobile Edit Channel Modal */}
      {editCh && activeServer && (
        <div
          onClick={() => setEditCh(null)}
          className="fixed inset-0 z-[320] bg-black/75 flex items-center justify-center p-4 animate-backdrop-in"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              if (!editChName.trim() || chBusy) return;
              setChBusy(true);
              setChErr(null);
              try {
                const res = await api.updateChannel(activeServer.id, editCh.id, {
                  name: editChName.trim(),
                  topic: editChTopic.trim(),
                  slowmodeSeconds: editCh.type === 'text' ? editChSlowmode : 0,
                  userLimit: editCh.type === 'voice' ? editChLimit : 0
                });
                useAppStore.getState().upsertServer(res.server);
                setEditCh(null);
              } catch (err: any) {
                setChErr(err?.message || 'Ошибка сохранения');
              } finally {
                setChBusy(false);
              }
            }}
            className="w-full max-w-[360px] bg-[#1a1a1e] border border-white/[0.08] rounded-2xl p-5 shadow-2xl animate-modal-in flex flex-col gap-3.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">Настройки канала</h3>
              <button
                type="button"
                onClick={() => setEditCh(null)}
                className="w-8 h-8 rounded-full bg-white/10 text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {chErr && <div className="text-xs text-red-300 bg-red-500/15 border border-red-500/35 rounded-lg px-3 py-2">{chErr}</div>}
            <div>
              <label className="block text-[11px] font-bold uppercase text-discord-gray-400 mb-1">Название</label>
              <input
                type="text"
                required
                maxLength={40}
                value={editChName}
                onChange={(e) => setEditChName(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[#111216] border border-white/[0.06] text-[16px] text-white outline-none focus:border-discord-blue"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase text-discord-gray-400 mb-1">Тема</label>
              <input
                type="text"
                maxLength={200}
                value={editChTopic}
                onChange={(e) => setEditChTopic(e.target.value)}
                placeholder="О чём этот канал..."
                className="w-full h-10 px-3 rounded-lg bg-[#111216] border border-white/[0.06] text-[16px] text-white outline-none focus:border-discord-blue"
              />
            </div>
            {editCh.type === 'voice' ? (
              <div>
                <label className="block text-[11px] font-bold uppercase text-discord-gray-400 mb-1">Лимит участников (0 = без лимита)</label>
                <input
                  type="number"
                  min={0}
                  max={99}
                  value={editChLimit}
                  onChange={(e) => setEditChLimit(Math.max(0, Math.min(99, Number(e.target.value) || 0)))}
                  className="w-full h-10 px-3 rounded-lg bg-[#111216] border border-white/[0.06] text-[16px] text-white outline-none focus:border-discord-blue"
                />
              </div>
            ) : (
              <div>
                <label className="block text-[11px] font-bold uppercase text-discord-gray-400 mb-1">Медленный режим</label>
                <select
                  value={editChSlowmode}
                  onChange={(e) => setEditChSlowmode(Number(e.target.value))}
                  className="w-full h-10 px-3 rounded-lg bg-[#111216] border border-white/[0.06] text-[16px] text-white outline-none focus:border-discord-blue"
                >
                  <option value={0}>Выключен</option>
                  <option value={5}>5 секунд</option>
                  <option value={10}>10 секунд</option>
                  <option value={30}>30 секунд</option>
                  <option value={60}>1 минута</option>
                  <option value={300}>5 минут</option>
                </select>
              </div>
            )}
            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={async () => {
                  if (!window.confirm(`Удалить канал «${editCh.name}»?`)) return;
                  try {
                    const res = await api.deleteChannel(activeServer.id, editCh.id);
                    useAppStore.getState().upsertServer(res.server);
                    setEditCh(null);
                  } catch (err: any) {
                    setChErr(err?.message || 'Ошибка удаления');
                  }
                }}
                className="px-3 py-2 rounded-lg bg-red-500/15 text-red-400 text-xs font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Удалить
              </button>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setEditCh(null)} className="px-3 py-2 rounded-lg text-sm text-gray-300 cursor-pointer">
                  Отмена
                </button>
                <button type="submit" disabled={chBusy || !editChName.trim()} className="px-4 py-2 rounded-lg bg-discord-blue text-sm font-semibold text-white disabled:opacity-50 cursor-pointer">
                  {chBusy ? '...' : 'Сохранить'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Discord iOS Server Action Bottom Sheet */}
      <MobileServerSheet
        server={serverSheetOpen && activeServer ? activeServer : null}
        onClose={() => setServerSheetOpen(false)}
        onCreateChannel={() => {
          setChErr(null);
          setNewChName('');
          setNewChType('text');
          setNewChLimit(0);
          setCreateChOpen(true);
        }}
        onCreateCategory={() => {
          setChErr(null);
          setNewCatName('');
          setCreateCatOpen(true);
        }}
        onEditNickname={() => {
          const me = activeServer?.members.find((m) => m.userId === currentUser?.id);
          setNickInput(me?.nickname || '');
          setNickModalOpen(true);
        }}
      />

      {/* Mobile Create Category Modal */}
      {createCatOpen && activeServer && (
        <div
          onClick={() => setCreateCatOpen(false)}
          className="fixed inset-0 z-[320] bg-black/75 flex items-center justify-center p-4 animate-backdrop-in"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newCatName.trim() || chBusy) return;
              setChBusy(true);
              setChErr(null);
              try {
                const res = await api.createCategory(activeServer.id, newCatName.trim());
                useAppStore.getState().upsertServer(res.server);
                setCreateCatOpen(false);
              } catch (err: any) {
                setChErr(err?.message || 'Ошибка создания категории');
              } finally {
                setChBusy(false);
              }
            }}
            className="w-full max-w-[360px] bg-[#1a1a1e] border border-white/[0.08] rounded-2xl p-5 shadow-2xl animate-modal-in flex flex-col gap-3.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">Создать категорию</h3>
              <button
                type="button"
                onClick={() => setCreateCatOpen(false)}
                className="w-8 h-8 rounded-full bg-white/10 text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {chErr && <div className="text-xs text-red-300 bg-red-500/15 border border-red-500/35 rounded-lg px-3 py-2">{chErr}</div>}
            <input
              type="text"
              required
              maxLength={40}
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              placeholder="Игры"
              className="w-full h-10 px-3 rounded-lg bg-[#111216] border border-white/[0.06] text-[16px] text-white outline-none focus:border-discord-blue"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCreateCatOpen(false)} className="px-3.5 py-2 rounded-lg text-sm text-gray-300 cursor-pointer">
                Отмена
              </button>
              <button type="submit" disabled={chBusy || !newCatName.trim()} className="px-4 py-2 rounded-lg bg-discord-blue text-sm font-semibold text-white disabled:opacity-50 cursor-pointer">
                {chBusy ? '...' : 'Создать'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Mobile Server Nickname Modal */}
      {nickModalOpen && activeServer && (
        <div
          onClick={() => setNickModalOpen(false)}
          className="fixed inset-0 z-[320] bg-black/75 flex items-center justify-center p-4 animate-backdrop-in"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              setChBusy(true);
              try {
                const res = await api.setMyServerNickname(activeServer.id, nickInput.trim() || null);
                useAppStore.getState().upsertServer(res.server);
                setNickModalOpen(false);
              } catch {
                // ignore
              } finally {
                setChBusy(false);
              }
            }}
            className="w-full max-w-[360px] bg-[#1a1a1e] border border-white/[0.08] rounded-2xl p-5 shadow-2xl animate-modal-in flex flex-col gap-3.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">Личный профиль сервера</h3>
              <button
                type="button"
                onClick={() => setNickModalOpen(false)}
                className="w-8 h-8 rounded-full bg-white/10 text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-discord-gray-400">
              Ник на сервере «{activeServer.name}». Оставьте пустым, чтобы сбросить.
            </p>
            <input
              type="text"
              maxLength={32}
              value={nickInput}
              onChange={(e) => setNickInput(e.target.value)}
              placeholder={currentUser?.displayName || 'Ваш ник'}
              className="w-full h-10 px-3 rounded-lg bg-[#111216] border border-white/[0.06] text-[16px] text-white outline-none focus:border-discord-blue"
            />
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setNickInput('')}
                className="text-xs text-discord-gray-400 cursor-pointer"
              >
                Сбросить
              </button>
              <div className="flex gap-2">
                <button type="button" onClick={() => setNickModalOpen(false)} className="px-3.5 py-2 rounded-lg text-sm text-gray-300 cursor-pointer">
                  Отмена
                </button>
                <button type="submit" disabled={chBusy} className="px-4 py-2 rounded-lg bg-discord-blue text-sm font-semibold text-white disabled:opacity-50 cursor-pointer">
                  {chBusy ? '...' : 'Сохранить'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
