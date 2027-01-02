import { useAppStore } from '../store/useAppStore';
import type { Message, UserActivity, VoiceParticipant, WatchTogetherState } from '../store/useAppStore';
import type {
  DmChannel,
  FavoriteGif,
  MessageAttachment,
  MessageForwardedFrom,
  ServerFull,
  ServerSound,
  UserPublic,
  UserStatus
} from './api';
import { resolveAssetUrl } from './api';
import { flashDesktopWindow } from './desktop';
import { playNotificationSound, showDesktopNotification, startRingtone, stopRingtone } from './sound';

export interface WebRtcSignalPayload {
  type: 'offer' | 'answer' | 'ice' | 'stream-watch' | 'stream-unwatch';
  sdp?: any;
  candidate?: any;
  streamKinds?: Record<string, 'camera' | 'screen'>;
}

export type ServerEvent =
  | {
      type: 'INIT_STATE';
      payload: {
        messagesByChannel: Record<string, Message[]>;
        users: UserPublic[];
        servers: ServerFull[];
        dms: DmChannel[];
        readStates: Record<string, number>;
        voiceStates: Record<string, VoiceParticipant[]>;
        activities?: Record<string, UserActivity>;
        bookmarkedIds?: string[];
        favoriteGifs?: FavoriteGif[];
        watchTogether?: Record<string, WatchTogetherState>;
      };
    }
  | { type: 'VOICE_STATES_SYNC'; payload: { voiceStates: Record<string, VoiceParticipant[]> } }
  | { type: 'WEBRTC_SIGNAL'; payload: { fromUserId: string; channelId: string; signal: WebRtcSignalPayload } }
  | { type: 'USER_UPDATE'; payload: { user: UserPublic } }
  | { type: 'DM_UPDATE'; payload: { dm: DmChannel } }
  | { type: 'DM_DELETE'; payload: { dmId: string } }
  | { type: 'SERVER_UPDATE'; payload: { server: ServerFull } }
  | { type: 'SERVER_DELETE'; payload: { serverId: string } }
  | { type: 'MESSAGE_CREATE'; payload: { channelId: string; message: Message } }
  | { type: 'MESSAGE_UPDATE'; payload: { channelId: string; message: Message } }
  | { type: 'MESSAGE_DELETE'; payload: { channelId: string; messageId: string } }
  | { type: 'MESSAGES_PURGED'; payload: { channelId: string; messageIds: string[] } }
  | { type: 'ERROR'; payload: { message: string } }
  | { type: 'TYPING_START'; payload: { channelId: string; userId: string; displayName: string } }
  | { type: 'PRESENCE_UPDATE'; payload: { userId: string; status: UserStatus } }
  | { type: 'ACTIVITY_UPDATE'; payload: { userId: string; activity: UserActivity | null } }
  | {
      type: 'CALL_INCOMING';
      payload: {
        dmId: string;
        fromUserId: string;
        fromName: string;
        fromAvatarUrl: string | null;
        withVideo: boolean;
        dmName: string | null;
        isGroup: boolean;
      };
    }
  | { type: 'CALL_DECLINED'; payload: { dmId: string; userId: string } }
  | {
      type: 'SOUNDBOARD_PLAYED';
      payload: {
        channelId: string;
        serverId: string;
        sound: ServerSound;
        playedBy: string;
        playedByName: string;
      };
    }
  | {
      type: 'SLOWMODE_REJECT';
      payload: {
        channelId: string;
        retryAfterSec: number;
      };
    }
  | {
      type: 'RELATIONSHIP_UPDATE';
      payload: {
        userId: string;
        relationship: { userId: string; status: 'friend' | 'pending_in' | 'pending_out' | 'blocked'; createdAt: number } | null;
      };
    }
  | {
      type: 'VOICE_MOD_ENFORCE';
      payload: {
        action: 'mute' | 'unmute' | 'deafen' | 'undeafen' | 'disconnect' | 'move';
        targetChannelId?: string;
        byName: string;
      };
    }
  | {
      type: 'VOICE_REACTION';
      payload: {
        channelId: string;
        userId: string;
        emoji: string;
        ts: number;
      };
    }
  | {
      type: 'WATCH_TOGETHER_SYNC';
      payload: {
        channelId: string;
        state: WatchTogetherState | null;
      };
    };

type VoiceSyncHandler = (voiceStates: Record<string, VoiceParticipant[]>) => void;
type SignalHandler = (fromUserId: string, channelId: string, signal: WebRtcSignalPayload) => void;

class SocketClient {
  private ws: WebSocket | null = null;
  private baseUrl: string;
  private token: string | null = null;
  private shouldReconnect = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private voiceSyncHandler: VoiceSyncHandler | null = null;
  private signalHandler: SignalHandler | null = null;
  private visibilityListenersAttached = false;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  private isPageActive(): boolean {
    if (typeof document === 'undefined') return true;
    if (document.visibilityState !== 'visible') return false;
    return typeof document.hasFocus === 'function' ? document.hasFocus() : true;
  }

  private attachVisibilityListeners() {
    if (this.visibilityListenersAttached || typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }
    this.visibilityListenersAttached = true;
    const sync = () => this.sendVisibility(this.isPageActive());
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('focus', sync);
    window.addEventListener('blur', sync);
  }

  setVoiceHandlers(onSync: VoiceSyncHandler, onSignal: SignalHandler) {
    this.voiceSyncHandler = onSync;
    this.signalHandler = onSignal;
  }

  connect(token: string) {
    if (!token) return;

    const sameActive =
      this.token === token &&
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING);

    if (sameActive) return;

    if (this.ws) {
      this.disconnect();
    }

    this.token = token;
    this.shouldReconnect = true;

    const url = `${this.baseUrl}?token=${encodeURIComponent(token)}`;
    console.log('[WebSocket] Подключение к Discovod Backend...');

    try {
      this.ws = new WebSocket(url);
    } catch (err) {
      console.warn('[WebSocket] Ошибка инициализации:', err);
      this.scheduleReconnect();
      return;
    }

    this.ws.onopen = () => {
      console.log('⚡ [WebSocket] Успешно подключено к Discovod Backend!');
      useAppStore.getState().setIsConnected(true);
      this.attachVisibilityListeners();
      this.sendVisibility(this.isPageActive());
      if (this.reconnectTimer) {
        clearTimeout(this.reconnectTimer);
        this.reconnectTimer = null;
      }
    };

    this.ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data) as ServerEvent;
        this.handleServerEvent(data);
      } catch (err) {
        console.error('[WebSocket] Ошибка парсинга сообщения:', err);
      }
    };

    this.ws.onclose = (event) => {
      useAppStore.getState().setIsConnected(false);
      this.ws = null;

      if (event.code === 4001) {
        console.warn('[WebSocket] Сессия недействительна, выполняем выход.');
        this.shouldReconnect = false;
        this.token = null;
        useAppStore.getState().logout();
        return;
      }

      if (this.shouldReconnect && this.token) {
        console.log('[WebSocket] Соединение закрыто. Переподключение через 3 секунды...');
        this.scheduleReconnect();
      }
    };

    this.ws.onerror = (error) => {
      console.warn('[WebSocket] Ошибка сети:', error);
      this.ws?.close();
    };
  }

  disconnect() {
    this.shouldReconnect = false;
    this.token = null;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      const socket = this.ws;
      this.ws = null;
      socket.onclose = null;
      socket.close();
    }
    useAppStore.getState().setIsConnected(false);
  }

  private scheduleReconnect() {
    if (this.reconnectTimer || !this.shouldReconnect || !this.token) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.shouldReconnect && this.token) {
        this.connect(this.token);
      }
    }, 3000);
  }

  private handleServerEvent(event: ServerEvent) {
    const store = useAppStore.getState();

    switch (event.type) {
      case 'INIT_STATE':
        if (event.payload.users) {
          store.setUsers(event.payload.users);
        }
        if (event.payload.servers) {
          store.setServers(event.payload.servers);
        }
        if (event.payload.dms) {
          store.setDms(event.payload.dms);
        }
        if (event.payload.readStates) {
          store.setReadStates(event.payload.readStates);
        }
        if (event.payload.voiceStates) {
          store.setVoiceStates(event.payload.voiceStates);
          this.voiceSyncHandler?.(event.payload.voiceStates);
        }
        if (event.payload.activities) {
          store.setUserActivities(event.payload.activities);
        }
        if (event.payload.messagesByChannel) {
          store.setInitialMessages(event.payload.messagesByChannel);
        }
        if (event.payload.bookmarkedIds) {
          store.setBookmarkedIds(event.payload.bookmarkedIds);
        }
        if (event.payload.favoriteGifs) {
          store.setFavoriteGifs(event.payload.favoriteGifs);
        }
        if (event.payload.watchTogether) {
          store.setWatchTogetherStates(event.payload.watchTogether);
        }
        break;

      case 'VOICE_STATES_SYNC':
        store.setVoiceStates(event.payload.voiceStates);
        this.voiceSyncHandler?.(event.payload.voiceStates);
        break;

      case 'WEBRTC_SIGNAL':
        this.signalHandler?.(event.payload.fromUserId, event.payload.channelId, event.payload.signal);
        break;

      case 'CALL_INCOMING': {
        const call = event.payload;
        if (store.activeVoiceChannelId !== call.dmId && store.currentUser?.status !== 'dnd') {
          store.setIncomingCall(call);
          startRingtone();
          flashDesktopWindow();
        }
        break;
      }

      case 'ACTIVITY_UPDATE':
        store.setUserActivity(event.payload.userId, event.payload.activity);
        break;

      case 'CALL_DECLINED': {
        if (store.incomingCall?.dmId === event.payload.dmId) {
          store.setIncomingCall(null);
          stopRingtone();
        }
        break;
      }

      case 'SOUNDBOARD_PLAYED': {
        const { sound, playedByName } = event.payload;
        const vol = (store.audioSettings.soundboardVolume ?? 70) / 100;
        const ts = Date.now();
        store.setSoundboardToast({
          soundName: sound.name,
          emoji: sound.emoji || '🔊',
          playedByName,
          ts
        });
        setTimeout(() => {
          const cur = useAppStore.getState().soundboardToast;
          if (cur && cur.ts === ts) {
            useAppStore.getState().setSoundboardToast(null);
          }
        }, 2800);

        if (!store.isDeafened && vol > 0) {
          const src = resolveAssetUrl(sound.audioUrl);
          if (src) {
            try {
              const audio = new Audio(src);
              audio.volume = Math.max(0, Math.min(1, vol));
              audio.play().catch(() => {});
            } catch {
              // ignore autoplay restrictions
            }
          }
        }
        break;
      }

      case 'USER_UPDATE':
        store.upsertUser(event.payload.user);
        break;

      case 'DM_UPDATE':
        store.upsertDm(event.payload.dm);
        break;

      case 'DM_DELETE':
        store.removeDm(event.payload.dmId);
        break;

      case 'SERVER_UPDATE':
        store.upsertServer(event.payload.server);
        break;

      case 'SERVER_DELETE':
        store.removeServer(event.payload.serverId);
        break;

      case 'MESSAGE_CREATE': {
        const { channelId, message } = event.payload;
        store.addMessageFromServer(channelId, message);

        const isOther = message.authorId !== store.currentUser?.id;
        const isCurrentVisible = channelId === store.activeChannelId && !document.hidden;

        if (isCurrentVisible) {
          store.markChannelAsRead(channelId);
        } else if (isOther && store.currentUser?.status !== 'dnd' && !store.isDeafened) {
          const parentServer = store.servers.find((s) => s.channels.some((c) => c.id === channelId));
          const isMuted = Boolean(
            store.mutedChannels[channelId] || (parentServer && store.mutedServers[parentServer.id])
          );
          if (!isMuted) {
            playNotificationSound();
            const ch = parentServer?.channels.find((c) => c.id === channelId);
            const dm = store.dms.find((d) => d.id === channelId);
            const authorLabel = message.author?.name || 'Новое сообщение';
            const title = ch
              ? `${authorLabel} (#${ch.name})`
              : dm
                ? `${authorLabel} (Личные сообщения)`
                : authorLabel;
            const body = message.content || 'Отправил(а) вложение';
            showDesktopNotification(title, body, () => {
              const s = useAppStore.getState();
              if (dm) {
                s.setActiveDm(dm.id);
              } else if (parentServer) {
                s.setActiveServer(parentServer.id);
                s.setActiveChannel(channelId);
              }
            });
            const uname = store.currentUser?.username?.toLowerCase();
            const txt = (message.content || '').toLowerCase();
            if (dm || txt.includes('@everyone') || (uname && txt.includes(`@${uname}`))) {
              flashDesktopWindow();
            }
          }
        }
        break;
      }

      case 'MESSAGE_UPDATE':
        store.updateMessageFromServer(event.payload.channelId, event.payload.message);
        break;

      case 'MESSAGE_DELETE':
        store.deleteMessage(event.payload.channelId, event.payload.messageId);
        break;

      case 'MESSAGES_PURGED':
        store.deleteMessagesBulk(event.payload.channelId, event.payload.messageIds);
        break;

      case 'ERROR':
        store.showSystemToast(event.payload.message, 'error');
        break;

      case 'TYPING_START':
        if (event.payload.userId !== store.currentUser?.id) {
          store.addTypingUser(event.payload.channelId, event.payload.userId, event.payload.displayName);
        }
        break;

      case 'PRESENCE_UPDATE':
        store.updateUserPresence(event.payload.userId, event.payload.status);
        break;

      case 'SLOWMODE_REJECT':
        store.rejectSlowmode(event.payload.channelId, event.payload.retryAfterSec);
        break;

      case 'RELATIONSHIP_UPDATE':
        store.setRelationship(event.payload.userId, event.payload.relationship);
        break;

      case 'VOICE_REACTION':
        store.setVoiceReaction(event.payload.userId, event.payload.emoji, event.payload.ts);
        break;

      case 'WATCH_TOGETHER_SYNC':
        store.setWatchTogetherState(event.payload.channelId, event.payload.state);
        break;

      case 'VOICE_MOD_ENFORCE': {
        const { action, targetChannelId } = event.payload;
        import('./webrtc').then(({ voiceManager }) => {
          const s = useAppStore.getState();
          if (action === 'disconnect') {
            voiceManager.leaveChannel();
          } else if (action === 'move' && targetChannelId) {
            voiceManager.joinChannel(targetChannelId);
          } else if (action === 'mute') {
            if (!s.isMuted) s.toggleMute();
            setTimeout(() => voiceManager.syncMuteDeafen(), 0);
          } else if (action === 'deafen') {
            if (!s.isDeafened) s.toggleDeafen();
            setTimeout(() => voiceManager.syncMuteDeafen(), 0);
          } else if (action === 'unmute' || action === 'undeafen') {
            setTimeout(() => voiceManager.syncMuteDeafen(), 0);
          }
        });
        break;
      }

      default:
        console.warn('[WebSocket] Неизвестный тип события:', event);
    }
  }

  sendMessage(
    channelId: string,
    content: string,
    replyToId?: string | null,
    attachments?: MessageAttachment[],
    poll?: { question: string; options: string[]; allowMultiple?: boolean } | null,
    forwardedFrom?: MessageForwardedFrom | null
  ) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({
        action: 'SEND_MESSAGE',
        payload: {
          channelId,
          content,
          replyToId: replyToId || null,
          attachments: attachments || [],
          poll: poll || null,
          forwardedFrom: forwardedFrom || null
        }
      }));
    }
  }

  votePoll(channelId: string, messageId: string, optionId: string) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({
        action: 'POLL_VOTE',
        payload: { channelId, messageId, optionId }
      }));
    }
  }

  editMessage(channelId: string, messageId: string, content: string) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({
        action: 'EDIT_MESSAGE',
        payload: { channelId, messageId, content }
      }));
    }
  }

  pinMessage(channelId: string, messageId: string, pinned: boolean) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({
        action: 'PIN_MESSAGE',
        payload: { channelId, messageId, pinned }
      }));
    }
  }

  toggleReaction(channelId: string, messageId: string, emoji: string) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({
        action: 'REACTION_TOGGLE',
        payload: { channelId, messageId, emoji }
      }));
    }
  }

  sendTyping(channelId: string) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({
        action: 'TYPING_START',
        payload: { channelId }
      }));
    }
  }

  deleteMessage(channelId: string, messageId: string) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({
        action: 'DELETE_MESSAGE',
        payload: { channelId, messageId }
      }));
    }
  }

  setStatus(status: 'online' | 'idle' | 'dnd' | 'invisible') {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({
        action: 'SET_STATUS',
        payload: { status }
      }));
    }
  }

  joinVoice(channelId: string) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ action: 'VOICE_JOIN', payload: { channelId } }));
    }
  }

  leaveVoice() {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ action: 'VOICE_LEAVE', payload: {} }));
    }
  }

  updateVoiceState(state: { muted: boolean; deafened: boolean; camera?: boolean; screen?: boolean }) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ action: 'VOICE_STATE_UPDATE', payload: state }));
    }
  }

  sendWebRtcSignal(targetUserId: string, channelId: string, signal: WebRtcSignalPayload) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({
        action: 'WEBRTC_SIGNAL',
        payload: { targetUserId, channelId, signal }
      }));
    }
  }

  ringCall(dmId: string, withVideo = false) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({
        action: 'CALL_RING',
        payload: { dmId, withVideo }
      }));
    }
  }

  declineCall(dmId: string) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({
        action: 'CALL_DECLINE',
        payload: { dmId }
      }));
    }
  }

  playSoundboard(serverId: string, soundId: string) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({
        action: 'SOUNDBOARD_PLAY',
        payload: { serverId, soundId }
      }));
    }
  }

  setActivity(activity: UserActivity | null) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({
        action: 'SET_ACTIVITY',
        payload: { activity }
      }));
    }
  }

  sendVisibility(visible: boolean) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({
        action: 'CLIENT_VISIBILITY',
        payload: { visible }
      }));
    }
  }

  sendVoiceModAction(payload: {
    serverId: string;
    targetUserId: string;
    kind: 'mute' | 'unmute' | 'deafen' | 'undeafen' | 'disconnect' | 'move';
    targetChannelId?: string;
  }) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({
        action: 'VOICE_MOD_ACTION',
        payload
      }));
    }
  }

  sendVoiceReaction(channelId: string, emoji: string) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({
        action: 'VOICE_REACTION',
        payload: { channelId, emoji }
      }));
    }
  }

  sendStageAction(
    channelId: string,
    type: 'raise_hand' | 'lower_hand' | 'invite_speaker' | 'move_to_audience',
    targetUserId?: string
  ) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({
        action: 'STAGE_ACTION',
        payload: { channelId, type, targetUserId }
      }));
    }
  }

  sendWatchTogether(
    channelId: string,
    payload: { type: 'start' | 'play' | 'pause' | 'seek' | 'stop'; videoId?: string; title?: string; positionSec?: number }
  ) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({
        action: 'WATCH_TOGETHER_UPDATE',
        payload: { channelId, ...payload }
      }));
    }
  }

  sendBotCommand(channelId: string, botId: string, commandName: string, args?: string) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({
        action: 'BOT_COMMAND',
        payload: { channelId, botId, commandName, args }
      }));
    }
  }
}

const DEFAULT_WS_URL =
  import.meta.env.VITE_WS_URL ||
  (import.meta.env.VITE_API_ORIGIN
    ? `${import.meta.env.VITE_API_ORIGIN.replace(/^http/, 'ws').replace(/\/+$/, '')}/ws`
    : import.meta.env.DEV
      ? 'ws://127.0.0.1:8080/ws'
      : `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}/ws`);

export const socketClient = new SocketClient(DEFAULT_WS_URL);
