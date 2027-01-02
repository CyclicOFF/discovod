import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowDownToLine,
  Eye,
  EyeOff,
  Hand,
  Headphones,
  Loader2,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  MonitorOff,
  MonitorUp,
  Paperclip,
  Pause,
  PhoneOff,
  Pin,
  Play,
  Radio,
  RotateCcw,
  Send,
  Smile,
  Tv,
  UserPlus,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  X
} from 'lucide-react';
import { api, resolveAssetUrl } from '../../lib/api';
import { useAvatarTileColor } from '../../lib/avatarColor';
import { socketClient } from '../../lib/socket';
import { cn, shouldStartMessageGroup } from '../../lib/utils';
import { voiceManager } from '../../lib/webrtc';
import { hasServerPermission, useAppStore } from '../../store/useAppStore';
import type { Message } from '../../store/useAppStore';
import { MessageItem } from '../chat/MessageItem';
import { ScreenShareModal } from '../modals/ScreenShareModal';
import { SoundboardPopover } from './SoundboardPopover';

function extractYoutubeId(raw: string): string | null {
  const s = raw.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(s)) return s;
  try {
    const url = new URL(s.startsWith('http') ? s : `https://${s}`);
    const host = url.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtu.be') {
      const id = url.pathname.slice(1).split('/')[0];
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (host.endsWith('youtube.com')) {
      const v = url.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const parts = url.pathname.split('/').filter(Boolean);
      const markerIdx = parts.findIndex((p) => p === 'embed' || p === 'shorts' || p === 'live' || p === 'v');
      if (markerIdx >= 0 && parts[markerIdx + 1] && /^[a-zA-Z0-9_-]{11}$/.test(parts[markerIdx + 1])) {
        return parts[markerIdx + 1];
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function StreamVideo({
  stream,
  muted = false,
  className = ''
}: {
  stream: MediaStream;
  muted?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }
    el.play().catch(() => {});
    const vTrack = stream.getVideoTracks()[0];
    if (!vTrack) return;
    const handleUnmute = () => {
      el.play().catch(() => {});
    };
    vTrack.addEventListener('unmute', handleUnmute);
    return () => {
      vTrack.removeEventListener('unmute', handleUnmute);
    };
  }, [stream]);

  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted={muted}
      className={cn('w-full h-full object-contain bg-black', className)}
    />
  );
}

interface VoiceParticipantTileProps {
  participant: { userId: string; muted: boolean; deafened: boolean; camera?: boolean; screen?: boolean; stageSpeaker?: boolean; handRaised?: boolean };
  compact?: boolean;
  isConnectedHere: boolean;
  isFocused: boolean;
  canDemoteSpeaker?: boolean;
  onDemoteSpeaker?: () => void;
  onToggleFocus: () => void;
  onWatchStream: () => void;
  onStopWatchStream: () => void;
}

function VoiceParticipantTile({
  participant: p,
  compact = false,
  isConnectedHere,
  canDemoteSpeaker = false,
  onDemoteSpeaker,
  onToggleFocus,
  onWatchStream,
  onStopWatchStream
}: VoiceParticipantTileProps) {
  const {
    users,
    currentUser,
    speakingUserIds,
    watchedStreamUserId,
    mediaVersion,
    userVolumes,
    localMutedUserIds,
    streamVolumes,
    voiceReactions
  } = useAppStore();
  const [volMenuOpen, setVolMenuOpen] = useState(false);
  const [landscapeOverlay, setLandscapeOverlay] = useState(false);
  const activeReaction = voiceReactions[p.userId];
  const peerVolume = userVolumes[p.userId] ?? 100;
  const isLocallyMuted = Boolean(localMutedUserIds[p.userId]);

  const user = users.find((u) => u.id === p.userId) || (currentUser?.id === p.userId ? currentUser : undefined);
  const name = user?.displayName || 'Участник';
  const avatarSrc = resolveAssetUrl(user?.avatarUrl);
  const isSpeaking = Boolean(speakingUserIds[p.userId]);
  const isSelf = p.userId === currentUser?.id;
  const tileBgColor = useAvatarTileColor(avatarSrc || null, p.userId, user?.bannerColor);

  const screenStream = mediaVersion >= 0 ? voiceManager.getScreenStreamForUser(p.userId) : null;
  const cameraStream = mediaVersion >= 0 ? voiceManager.getCameraStreamForUser(p.userId) : null;
  const isWatchingThis = !isSelf && Boolean(p.screen) && watchedStreamUserId === p.userId;
  const activeStream = (isSelf && screenStream) || (isWatchingThis && screenStream) ? screenStream : cameraStream;

  return (
    <div
      onClick={onToggleFocus}
      onContextMenu={(e) => {
        if (isSelf) return;
        e.preventDefault();
        e.stopPropagation();
        setVolMenuOpen((v) => !v);
      }}
      onDoubleClick={(e) => {
        if (!activeStream) return;
        e.stopPropagation();
        const el = e.currentTarget;
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        } else {
          el.requestFullscreen?.().catch(() => {});
        }
      }}
      className={cn(
        'rounded-xl relative flex flex-col items-center justify-center overflow-hidden border-2 transition-colors shadow-lg cursor-pointer select-none group',
        compact ? 'w-44 aspect-video flex-shrink-0' : 'aspect-video',
        isSpeaking ? 'border-green-500' : 'border-white/[0.06]'
      )}
      style={{ backgroundColor: tileBgColor }}
    >
      {activeStream ? (
        <StreamVideo
          stream={activeStream}
          muted={isSelf}
          className={(isSelf && screenStream) || isWatchingThis ? 'object-contain' : 'object-cover'}
        />
      ) : (
        <>
          <div className="absolute inset-0 bg-gradient-to-b from-black/10 via-transparent to-black/35" />
          <div
            className={cn(
              'relative z-10 rounded-full bg-discord-blue flex items-center justify-center font-bold text-white overflow-hidden shadow-md transition-shadow',
              compact ? 'w-11 h-11 text-lg' : 'w-20 h-20 text-3xl',
              isSpeaking && 'ring-4 ring-green-500/80'
            )}
          >
            {avatarSrc ? (
              <img src={avatarSrc} alt={name} className="w-full h-full object-cover" />
            ) : (
              name.charAt(0).toUpperCase()
            )}
          </div>
        </>
      )}

      {!isSelf && p.screen && !isWatchingThis && (
        <div className="absolute inset-0 z-10 bg-black/45 flex flex-col items-center justify-center gap-2 p-2">
          {isConnectedHere && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onWatchStream();
              }}
              className={cn(
                'flex items-center gap-1.5 rounded-md bg-discord-blue hover:bg-[#4752C4] text-white font-medium shadow-lg transition-colors cursor-pointer',
                compact ? 'px-2.5 py-1 text-[11px]' : 'px-4 py-2 text-xs'
              )}
            >
              <Eye className="w-3.5 h-3.5" />
              Смотреть стрим
            </button>
          )}
        </div>
      )}

      {isWatchingThis && !screenStream && (
        <div className="absolute inset-0 z-10 bg-black/60 flex items-center justify-center text-xs text-gray-200 gap-2">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Подключение к стриму...</span>
        </div>
      )}

      {p.screen && (
        <span className="absolute top-2 right-2 z-20 px-1.5 py-0.5 rounded bg-red-600 text-[10px] font-bold uppercase text-white shadow">
          LIVE
        </span>
      )}

      {activeReaction && (
        <div
          key={activeReaction.ts}
          className="absolute top-2 left-2 z-30 w-11 h-11 rounded-full bg-black/75 border border-white/20 flex items-center justify-center text-2xl shadow-xl animate-reaction-float pointer-events-none"
        >
          {activeReaction.emoji}
        </div>
      )}

      <div className={cn('absolute bottom-2 right-2 z-20 flex items-center gap-1.5 transition-opacity', volMenuOpen || isLocallyMuted ? 'opacity-100' : 'opacity-100 md:opacity-0 md:group-hover:opacity-100')}>
        {canDemoteSpeaker && !isSelf && onDemoteSpeaker && (
          <button
            type="button"
            title="Перевести в слушатели"
            onClick={(e) => {
              e.stopPropagation();
              onDemoteSpeaker();
            }}
            className="flex items-center gap-1 px-2 py-1 rounded-md bg-black/75 hover:bg-amber-600/90 text-white text-[11px] font-medium cursor-pointer transition-colors"
          >
            <ArrowDownToLine className="w-3.5 h-3.5" />
            {!compact && <span>В слушатели</span>}
          </button>
        )}
        {!isSelf && (
          <button
            type="button"
            title={isLocallyMuted ? 'Включить звук участника' : 'Громкость участника (ПКМ)'}
            onClick={(e) => {
              e.stopPropagation();
              setVolMenuOpen((v) => !v);
            }}
            className={cn(
              'p-1.5 rounded-md bg-black/70 hover:bg-black/90 text-white cursor-pointer transition-colors',
              isLocallyMuted && 'text-red-400 bg-red-950/75'
            )}
          >
            {isLocallyMuted || peerVolume === 0 ? (
              <VolumeX className="w-3.5 h-3.5" />
            ) : (
              <Volume2 className="w-3.5 h-3.5" />
            )}
          </button>
        )}
        {!isSelf && isWatchingThis && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-black/75 text-white text-[11px]"
            title="Громкость стрима"
          >
            <Volume2 className="w-3.5 h-3.5 text-discord-gray-300 flex-shrink-0" />
            <input
              type="range"
              min={0}
              max={100}
              value={streamVolumes[p.userId] ?? 100}
              onChange={(e) => voiceManager.updateStreamVolume(p.userId, Number(e.target.value))}
              className="w-16 accent-discord-blue cursor-pointer"
            />
          </div>
        )}
        {isWatchingThis && (
          <button
            type="button"
            title="Прекратить просмотр"
            onClick={(e) => {
              e.stopPropagation();
              onStopWatchStream();
            }}
            className="flex items-center gap-1 px-2 py-1 rounded-md bg-black/75 hover:bg-red-600/90 text-white text-[11px] font-medium cursor-pointer"
          >
            <EyeOff className="w-3.5 h-3.5" />
            {!compact && <span>Прекратить просмотр</span>}
          </button>
        )}
        {activeStream && (
          <button
            type="button"
            title="Во весь экран"
            onClick={(e) => {
              e.stopPropagation();
              const isTouch = window.matchMedia?.('(max-width: 767px)').matches;
              if (isTouch) {
                setLandscapeOverlay(true);
                try {
                  (screen.orientation as any)?.lock?.('landscape')?.catch?.(() => {});
                } catch {
                  // ignore
                }
                return;
              }
              const container = e.currentTarget.parentElement?.parentElement;
              if (!container) return;
              if (document.fullscreenElement) {
                document.exitFullscreen().catch(() => {});
              } else {
                container.requestFullscreen?.().catch(() => {});
              }
            }}
            className="p-1.5 rounded-md bg-black/65 hover:bg-black/85 text-white cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {landscapeOverlay && activeStream && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="fixed inset-0 z-[400] bg-black flex items-center justify-center"
        >
          <StreamVideo stream={activeStream} muted={isSelf} className="w-full h-full object-contain" />
          <div className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-black/65 text-white text-xs font-semibold">
            {name}
          </div>
          <button
            type="button"
            aria-label="Закрыть полный экран"
            onClick={() => {
              setLandscapeOverlay(false);
              try {
                (screen.orientation as any)?.unlock?.();
              } catch {
                // ignore
              }
            }}
            className="absolute top-3 right-3 w-10 h-10 rounded-full bg-black/70 hover:bg-black text-white flex items-center justify-center border border-white/15 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      )}

      {!isSelf && volMenuOpen && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute bottom-11 right-2 z-40 w-56 rounded-xl bg-[#18191e]/95 backdrop-blur-md border border-white/[0.1] shadow-[0_12px_36px_rgba(0,0,0,0.75)] p-3 flex flex-col gap-2.5 animate-popout-in"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-white truncate">{name}</span>
            <button
              type="button"
              onClick={() => setVolMenuOpen(false)}
              className="text-discord-gray-400 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div>
            <div className="flex items-center justify-between text-[11px] mb-1">
              <span className="text-discord-gray-400 font-semibold uppercase tracking-wide">Громкость</span>
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-white tabular-nums">{isLocallyMuted ? '0%' : `${peerVolume}%`}</span>
                {peerVolume !== 100 && (
                  <button
                    type="button"
                    onClick={() => voiceManager.updatePeerVolume(p.userId, 100)}
                    className="text-[10px] text-[#00a8fc] hover:underline cursor-pointer"
                  >
                    100%
                  </button>
                )}
              </div>
            </div>
            <input
              type="range"
              min={0}
              max={200}
              value={peerVolume}
              onChange={(e) => voiceManager.updatePeerVolume(p.userId, Number(e.target.value))}
              className="w-full accent-discord-blue cursor-pointer"
            />
          </div>
          <button
            type="button"
            onClick={() => voiceManager.toggleLocalMute(p.userId)}
            className={cn(
              'w-full py-1.5 px-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors',
              isLocallyMuted
                ? 'bg-red-500/25 border border-red-500/40 text-red-200 hover:bg-red-500/35'
                : 'bg-[#2b2d31] hover:bg-[#383a40] text-gray-200 border border-white/[0.06]'
            )}
          >
            {isLocallyMuted ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span>{isLocallyMuted ? 'Включить для себя' : 'Заглушить для себя'}</span>
          </button>
        </div>
      )}

      <div className="absolute bottom-2 left-2 z-20 px-2 py-0.5 rounded bg-black/65 text-white text-xs font-medium flex items-center gap-1.5 max-w-[70%]">
        <span className="truncate">{name}</span>
        {!isSelf && isLocallyMuted && (
          <VolumeX className="w-3 h-3 flex-shrink-0 text-red-400" />
        )}
        {p.muted && (
          <MicOff
            className={cn('w-3 h-3 flex-shrink-0', (p as any).serverMuted ? 'text-red-500' : 'text-red-400')}
          />
        )}
        {p.deafened && (
          <Headphones
            className={cn('w-3 h-3 flex-shrink-0', (p as any).serverDeafened ? 'text-red-500' : 'text-red-400')}
          />
        )}
      </div>
    </div>
  );
}

export function VoiceRoomView({ channelId, channelName }: { channelId: string; channelName: string }) {
  const {
    voiceStates,
    watchTogetherByChannel,
    activeVoiceChannelId,
    voiceChatChannelId,
    setVoiceChatChannelId,
    watchedStreamUserId,
    users,
    servers,
    activeServerId,
    currentUser,
    isMuted,
    isDeafened,
    isCameraOn,
    isScreenSharing,
    toggleMute,
    toggleDeafen,
    messagesByChannel,
    readStates,
    typingByChannel,
    addMessage,
    deleteMessage,
    setMobileNavOpen
  } = useAppStore();

  const [focusedUserId, setFocusedUserId] = useState<string | null>(null);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [reactionOpen, setReactionOpen] = useState(false);
  const [watchMenuOpen, setWatchMenuOpen] = useState(false);
  const [watchUrlInput, setWatchUrlInput] = useState('');
  const [watchError, setWatchError] = useState<string | null>(null);

  // Side text chat state
  const [chatInput, setChatInput] = useState('');
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [replyToMessage, setReplyToMessage] = useState<Message | null>(null);
  const [showPinnedChat, setShowPinnedChat] = useState(false);
  const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const chatScrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const lastTypingRef = useRef(0);

  const isChatOpen = voiceChatChannelId === channelId;
  const participants = voiceStates[channelId] || [];
  const isConnectedHere = activeVoiceChannelId === channelId;
  const focusedParticipant = focusedUserId ? participants.find((p) => p.userId === focusedUserId) : undefined;
  const streamers = participants.filter((p) => p.screen);
  const watchTogether = watchTogetherByChannel[channelId] || null;

  const activeServer = servers.find((s) => s.id === activeServerId);
  const activeChannel = activeServer?.channels.find((c) => c.id === channelId);
  const isStageChannel = Boolean(activeChannel?.isStage);
  const canManageStage =
    Boolean(currentUser?.isAdmin) ||
    hasServerPermission(activeServer, currentUser?.id, 'MANAGE_CHANNELS') ||
    hasServerPermission(activeServer, currentUser?.id, 'ADMINISTRATOR');
  const myParticipant = participants.find((p) => p.userId === currentUser?.id);
  const isStageAudience = isStageChannel && isConnectedHere && myParticipant?.stageSpeaker === false;
  const stageSpeakers = isStageChannel
    ? participants.filter((p) => p.stageSpeaker !== false)
    : participants;
  const stageAudience = isStageChannel
    ? participants.filter((p) => p.stageSpeaker === false)
    : [];

  const canModerate = hasServerPermission(activeServer, currentUser?.id, 'MANAGE_MESSAGES');
  const messages = messagesByChannel[channelId] || [];
  const pinnedMessages = useMemo(() => messages.filter((m) => m.pinned), [messages]);

  const watchStartSec = useMemo(() => {
    if (!watchTogether) return 0;
    const elapsed = watchTogether.playing ? Math.max(0, (Date.now() - watchTogether.updatedAt) / 1000) : 0;
    return Math.max(0, Math.floor(watchTogether.positionSec + elapsed));
  }, [watchTogether?.videoId, watchTogether?.playing, watchTogether?.positionSec, watchTogether?.updatedAt]);

  useEffect(() => {
    if (isStageAudience && !isMuted) {
      toggleMute();
    }
    if (isStageChannel && isConnectedHere) {
      setTimeout(() => voiceManager.syncMuteDeafen(), 0);
    }
  }, [isStageAudience, isStageChannel, isConnectedHere]);

  const messagesById = useMemo(() => {
    const map = new Map<string, (typeof messages)[number]>();
    for (const m of messages) map.set(m.id, m);
    return map;
  }, [messages]);

  const hasUnreadChat = useMemo(() => {
    if (isChatOpen) return false;
    const lastRead = readStates[channelId] || 0;
    return messages.some(
      (m) => m.type !== 'divider' && (m.createdAt || 0) > lastRead && m.authorId !== currentUser?.id
    );
  }, [isChatOpen, messages, readStates, channelId, currentUser?.id]);

  useEffect(() => {
    if (isChatOpen) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [isChatOpen, messages.length]);

  const typingList = typingByChannel[channelId] || [];
  const typingText =
    typingList.length === 1
      ? `${typingList[0].displayName} печатает...`
      : typingList.length > 1
        ? 'Несколько человек печатают...'
        : '';

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text) return;
    const replyId = replyToMessage?.id ?? null;
    addMessage(channelId, text, replyId);
    socketClient.sendMessage(channelId, text, replyId);
    setChatInput('');
    setReplyToMessage(null);
  };

  const handleStartWatchTogether = (e: React.FormEvent) => {
    e.preventDefault();
    const videoId = extractYoutubeId(watchUrlInput);
    if (!videoId) {
      setWatchError('Вставьте корректную ссылку на YouTube');
      return;
    }
    setWatchError(null);
    socketClient.sendWatchTogether(channelId, { type: 'start', videoId, positionSec: 0 });
    setWatchUrlInput('');
    setWatchMenuOpen(false);
  };

  const handleJumpToMessage = (messageId: string) => {
    setShowPinnedChat(false);
    const el = chatScrollRef.current?.querySelector(`[data-message-id="${messageId}"]`) as HTMLElement | null;
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setHighlightedMessageId(messageId);
      setTimeout(() => setHighlightedMessageId((prev) => (prev === messageId ? null : prev)), 1800);
    }
  };

  const handleChatFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      const res = await api.uploadAttachments(channelId, [file]);
      addMessage(channelId, '', null, res.attachments);
      socketClient.sendMessage(channelId, '', null, res.attachments);
    } catch (err) {
      console.error('Failed to upload file in voice chat:', err);
    } finally {
      setUploading(false);
    }
  };

  const renderTile = (p: (typeof participants)[number], compact = false) => (
    <VoiceParticipantTile
      key={p.userId}
      participant={p}
      compact={compact}
      isConnectedHere={isConnectedHere}
      isFocused={focusedUserId === p.userId}
      canDemoteSpeaker={isStageChannel && canManageStage && p.stageSpeaker !== false}
      onDemoteSpeaker={() => socketClient.sendStageAction(channelId, 'move_to_audience', p.userId)}
      onToggleFocus={() => setFocusedUserId((prev) => (prev === p.userId ? null : p.userId))}
      onWatchStream={() => {
        voiceManager.watchStream(p.userId);
        setFocusedUserId(p.userId);
      }}
      onStopWatchStream={() => {
        voiceManager.stopWatchingStream();
        if (focusedUserId === p.userId) setFocusedUserId(null);
      }}
    />
  );

  return (
    <div className="flex-1 flex min-w-0 bg-[#111214] relative overflow-hidden">
      {/* Main Voice Stage */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Header */}
        <div className="pt-safe md:pt-0 border-b border-[#1e1f22] flex-shrink-0">
        <div className="h-12 flex items-center justify-between px-4 gap-2">
          <div className="flex items-center gap-2 text-white font-bold min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Назад к каналам"
              className="md:hidden p-1.5 -ml-1.5 rounded-full text-gray-200 hover:text-white active:bg-white/10 cursor-pointer flex-shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            {isStageChannel ? (
              <Radio className="w-5 h-5 text-green-400 flex-shrink-0" />
            ) : (
              <Volume2 className="w-5 h-5 text-discord-gray-400 flex-shrink-0" />
            )}
            <span className="truncate">{channelName}</span>
            {isStageChannel && (
              <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-green-500/20 text-green-300 flex-shrink-0">
                Трибуна
              </span>
            )}
            <span className="text-xs font-normal text-discord-gray-400 ml-1 flex-shrink-0">
              {participants.length} участн.
            </span>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            {watchedStreamUserId && (
              <button
                type="button"
                onClick={() => {
                  voiceManager.stopWatchingStream();
                  if (focusedUserId === watchedStreamUserId) setFocusedUserId(null);
                }}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-red-500/20 hover:bg-red-500/30 border border-red-500/40 text-xs text-red-200 cursor-pointer"
              >
                <EyeOff className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Прекратить просмотр</span>
              </button>
            )}
            {focusedParticipant && (
              <button
                type="button"
                onClick={() => setFocusedUserId(null)}
                className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#2b2d31] hover:bg-[#3f4147] text-xs text-gray-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Сетка
              </button>
            )}
            <button
              type="button"
              onClick={() => setVoiceChatChannelId(isChatOpen ? null : channelId)}
              title={isChatOpen ? 'Скрыть чат' : 'Открыть чат'}
              className={cn(
                'relative flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer',
                isChatOpen
                  ? 'bg-discord-blue text-white'
                  : 'bg-[#2b2d31] hover:bg-[#3f4147] text-gray-200'
              )}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{isChatOpen ? 'Скрыть чат' : 'Открыть чат'}</span>
              {hasUnreadChat && (
                <span className="w-2 h-2 rounded-full bg-red-500 flex-shrink-0" />
              )}
            </button>
            {!isConnectedHere && (
              <button
                type="button"
                onClick={() => voiceManager.joinChannel(channelId)}
                className="px-4 py-1.5 rounded bg-green-600 hover:bg-green-700 text-white text-sm font-medium cursor-pointer"
              >
                Подключиться
              </button>
            )}
          </div>
        </div>
        </div>

        {/* Multi-Stream Switcher Bar */}
        {isConnectedHere && streamers.length > 0 && (
          <div className="px-4 py-2 border-b border-[#1e1f22] bg-[#16171b] flex items-center gap-2 overflow-x-auto flex-shrink-0">
            <span className="text-[11px] font-bold uppercase text-discord-gray-400 flex items-center gap-1 flex-shrink-0">
              <Radio className="w-3.5 h-3.5 text-red-400" />
              Активные стримы:
            </span>
            {streamers.map((s) => {
              const u = users.find((x) => x.id === s.userId) || (currentUser?.id === s.userId ? currentUser : undefined);
              const isSelf = s.userId === currentUser?.id;
              const isSelected = isSelf ? focusedUserId === s.userId : watchedStreamUserId === s.userId;
              return (
                <button
                  key={s.userId}
                  type="button"
                  onClick={() => {
                    if (isSelf) {
                      setFocusedUserId(s.userId);
                    } else {
                      voiceManager.watchStream(s.userId);
                      setFocusedUserId(s.userId);
                    }
                  }}
                  className={cn(
                    'flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors cursor-pointer flex-shrink-0',
                    isSelected
                      ? 'bg-discord-blue/25 border-discord-blue text-white'
                      : 'bg-[#2b2d31] border-white/[0.06] text-gray-300 hover:bg-[#35373c]'
                  )}
                >
                  <span className="px-1 py-0.2 rounded bg-red-600 text-[9px] font-bold uppercase text-white">LIVE</span>
                  <span className="truncate max-w-[140px]">{u?.displayName || 'Участник'}{isSelf ? ' (Вы)' : ''}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Main area */}
        <div className="flex-1 overflow-y-auto p-4 flex flex-col items-center justify-center min-h-0 gap-4">
          {/* Watch Together YouTube Player */}
          {watchTogether && (
            <div className="w-full max-w-4xl bg-[#18191e] border border-white/[0.08] rounded-xl overflow-hidden shadow-2xl flex-shrink-0">
              <div className="px-3 py-2 border-b border-white/[0.06] flex items-center justify-between gap-2 bg-[#14151a]">
                <div className="flex items-center gap-2 min-w-0">
                  <Tv className="w-4 h-4 text-red-400 flex-shrink-0" />
                  <span className="text-xs font-semibold text-white truncate">
                    Смотрим вместе • запустил {watchTogether.hostName}
                  </span>
                  <span className={cn('text-[10px] px-1.5 py-0.5 rounded font-semibold uppercase flex-shrink-0', watchTogether.playing ? 'bg-green-500/20 text-green-300' : 'bg-amber-500/20 text-amber-300')}>
                    {watchTogether.playing ? 'Эфир' : 'Пауза'}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 flex-shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      socketClient.sendWatchTogether(channelId, {
                        type: watchTogether.playing ? 'pause' : 'play',
                        positionSec: watchStartSec
                      })
                    }
                    className="flex items-center gap-1 px-2 py-1 rounded bg-[#2b2d31] hover:bg-[#3f4147] text-[11px] text-white cursor-pointer"
                  >
                    {watchTogether.playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    <span className="hidden sm:inline">{watchTogether.playing ? 'Пауза' : 'Продолжить'}</span>
                  </button>
                  <button
                    type="button"
                    title="С начала"
                    onClick={() => socketClient.sendWatchTogether(channelId, { type: 'seek', positionSec: 0 })}
                    className="p-1 rounded bg-[#2b2d31] hover:bg-[#3f4147] text-gray-200 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Закрыть для всех"
                    onClick={() => socketClient.sendWatchTogether(channelId, { type: 'stop' })}
                    className="p-1 rounded bg-red-500/20 hover:bg-red-500/35 text-red-300 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div className="w-full aspect-video bg-black">
                <iframe
                  key={`${watchTogether.videoId}-${watchTogether.playing ? 'p' : 's'}-${watchTogether.updatedAt}`}
                  src={`https://www.youtube.com/embed/${watchTogether.videoId}?autoplay=${watchTogether.playing ? 1 : 0}&start=${watchStartSec}&rel=0`}
                  title="Watch Together YouTube"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                  allowFullScreen
                  className="w-full h-full border-0"
                />
              </div>
            </div>
          )}

          {participants.length === 0 ? (
            <div className="text-center">
              <div className="w-16 h-16 rounded-full bg-[#1e1f22] flex items-center justify-center mx-auto mb-4">
                {isStageChannel ? (
                  <Radio className="w-8 h-8 text-green-400" />
                ) : (
                  <Volume2 className="w-8 h-8 text-discord-gray-400" />
                )}
              </div>
              <h3 className="text-xl font-bold text-white mb-2">
                {isStageChannel ? 'Трибуна готова к эфиру' : 'В канале пока никого нет'}
              </h3>
              <p className="text-sm text-discord-gray-400 mb-5">
                {isStageChannel
                  ? 'Организаторы выходят на сцену, а слушатели могут поднимать руку для выступления.'
                  : 'Нажмите кнопку ниже, чтобы войти в голосовую комнату.'}
              </p>
              <button
                type="button"
                onClick={() => voiceManager.joinChannel(channelId)}
                className="px-5 py-2.5 rounded-md bg-green-600 hover:bg-green-700 text-white font-medium cursor-pointer"
              >
                {isStageChannel ? 'Войти на трибуну' : 'Подключиться к голосу'}
              </button>
            </div>
          ) : focusedParticipant ? (
            <div className="w-full h-full flex flex-col gap-3 min-h-0">
              <div className="flex-1 min-h-0 flex items-center justify-center">
                <div className="w-full h-full max-w-6xl">
                  {renderTile(focusedParticipant, false)}
                </div>
              </div>
              {participants.length > 1 && (
                <div className="flex items-center justify-center gap-3 overflow-x-auto pb-1 flex-shrink-0">
                  {participants
                    .filter((p) => p.userId !== focusedParticipant.userId)
                    .map((p) => renderTile(p, true))}
                </div>
              )}
            </div>
          ) : isStageChannel ? (
            <div className="w-full max-w-5xl flex flex-col gap-6">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-discord-gray-400 mb-2.5 flex items-center gap-1.5">
                  <Radio className="w-3.5 h-3.5 text-green-400" />
                  Сцена (Спикеры) — {stageSpeakers.length}
                </div>
                {stageSpeakers.length === 0 ? (
                  <div className="px-4 py-6 rounded-xl bg-[#18191c] border border-white/[0.06] text-sm text-discord-gray-400 text-center">
                    На сцене пока никого нет. Модератор может пригласить слушателя выступить.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                    {stageSpeakers.map((p) => renderTile(p, false))}
                  </div>
                )}
              </div>

              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-discord-gray-400 mb-2.5">
                  Слушатели — {stageAudience.length}
                </div>
                {stageAudience.length === 0 ? (
                  <div className="text-xs text-discord-gray-400">Слушателей пока нет.</div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                    {stageAudience.map((p) => {
                      const u = users.find((x) => x.id === p.userId) || (currentUser?.id === p.userId ? currentUser : undefined);
                      const av = resolveAssetUrl(u?.avatarUrl);
                      const nm = u?.displayName || 'Участник';
                      return (
                        <div
                          key={p.userId}
                          className={cn(
                            'rounded-xl bg-[#1a1b20] border p-2.5 flex items-center gap-2.5 min-w-0',
                            p.handRaised ? 'border-amber-400/60 bg-amber-500/10' : 'border-white/[0.06]'
                          )}
                        >
                          <div className="relative w-9 h-9 rounded-full bg-discord-blue flex items-center justify-center text-white font-bold text-sm overflow-hidden flex-shrink-0">
                            {av ? <img src={av} alt={nm} className="w-full h-full object-cover" /> : nm.charAt(0).toUpperCase()}
                            {p.handRaised && (
                              <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-amber-500 text-white flex items-center justify-center shadow">
                                <Hand className="w-2.5 h-2.5" />
                              </span>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-semibold text-gray-100 truncate">{nm}</div>
                            {p.handRaised && (
                              <div className="text-[10px] text-amber-300 font-medium">Поднял(а) руку</div>
                            )}
                          </div>
                          {canManageStage && (
                            <button
                              type="button"
                              title="Пригласить на сцену"
                              onClick={() => socketClient.sendStageAction(channelId, 'invite_speaker', p.userId)}
                              className="p-1.5 rounded-lg bg-green-600/25 hover:bg-green-600 text-green-200 hover:text-white transition-colors cursor-pointer flex-shrink-0"
                            >
                              <UserPlus className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="w-full max-w-5xl grid grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-4">
              {participants.map((p) => renderTile(p, false))}
            </div>
          )}
        </div>

        {/* Bottom Controls */}
        {isConnectedHere && (
          <div className="min-h-20 py-2 pb-safe flex items-center justify-center gap-2.5 sm:gap-3 border-t border-[#1e1f22] bg-[#18191c] flex-shrink-0 relative">
            <button
              type="button"
              onClick={() => voiceManager.toggleCamera()}
              title={isCameraOn ? 'Выключить камеру' : 'Включить камеру'}
              className={cn(
                'w-12 h-12 rounded-full flex items-center justify-center transition-all duration-150 active:scale-90 cursor-pointer',
                isCameraOn ? 'bg-white text-black' : 'bg-[#2b2d31] hover:bg-[#3f4147] text-white'
              )}
            >
              {isCameraOn ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
            </button>

            <button
              type="button"
              onClick={() => {
                if (isScreenSharing) {
                  voiceManager.stopScreenShare();
                } else {
                  setShareModalOpen(true);
                }
              }}
              title={isScreenSharing ? 'Остановить трансляцию' : 'Демонстрация экрана'}
              className={cn(
                'w-12 h-12 rounded-full flex items-center justify-center transition-all duration-150 active:scale-90 cursor-pointer',
                isScreenSharing ? 'bg-green-600 hover:bg-green-700 text-white' : 'bg-[#2b2d31] hover:bg-[#3f4147] text-white'
              )}
            >
              {isScreenSharing ? <MonitorOff className="w-5 h-5" /> : <MonitorUp className="w-5 h-5" />}
            </button>

            <ScreenShareModal
              isOpen={shareModalOpen && !isScreenSharing}
              channelName={channelName}
              onClose={() => setShareModalOpen(false)}
            />

            <SoundboardPopover size="md" align="up" />

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setWatchMenuOpen((v) => !v);
                  setWatchError(null);
                }}
                title="Смотреть вместе (YouTube)"
                className={cn(
                  'w-12 h-12 rounded-full flex items-center justify-center transition-colors cursor-pointer',
                  watchTogether || watchMenuOpen ? 'bg-red-600 text-white' : 'bg-[#2b2d31] hover:bg-[#3f4147] text-white'
                )}
              >
                <Tv className="w-5 h-5" />
              </button>
              {watchMenuOpen && (
                <form
                  onSubmit={handleStartWatchTogether}
                  className="absolute bottom-14 left-1/2 -translate-x-1/2 z-50 w-72 bg-[#18191e] border border-white/[0.1] rounded-xl shadow-2xl p-3 flex flex-col gap-2 animate-popout-in"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-white flex items-center gap-1.5">
                      <Tv className="w-3.5 h-3.5 text-red-400" />
                      Смотреть вместе (YouTube)
                    </span>
                    <button
                      type="button"
                      onClick={() => setWatchMenuOpen(false)}
                      className="text-discord-gray-400 hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <input
                    type="text"
                    autoFocus
                    value={watchUrlInput}
                    onChange={(e) => setWatchUrlInput(e.target.value)}
                    placeholder="https://youtube.com/watch?v=..."
                    className="w-full h-9 px-2.5 rounded-lg bg-[#111216] border border-white/[0.08] text-xs text-white placeholder-[#6d6f78] outline-none focus:border-discord-blue"
                  />
                  {watchError && <div className="text-[11px] text-red-400">{watchError}</div>}
                  <button
                    type="submit"
                    className="w-full py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    Запустить для всех
                  </button>
                </form>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => setReactionOpen((v) => !v)}
                title="Реакция в голосе"
                className={cn(
                  'w-12 h-12 rounded-full flex items-center justify-center transition-colors cursor-pointer',
                  reactionOpen ? 'bg-discord-blue text-white' : 'bg-[#2b2d31] hover:bg-[#3f4147] text-white'
                )}
              >
                <Smile className="w-5 h-5" />
              </button>
              {reactionOpen && (
                <div className="absolute bottom-14 left-1/2 -translate-x-1/2 z-50 bg-[#18191e] border border-white/[0.1] rounded-full shadow-2xl px-2 py-1.5 flex items-center gap-1 animate-popout-in">
                  {['👍', '❤️', '😂', '🔥', '👏', '😮', '🎉', '💀'].map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => {
                        socketClient.sendVoiceReaction(channelId, em);
                        setReactionOpen(false);
                      }}
                      className="w-9 h-9 rounded-full hover:bg-white/10 active:scale-90 flex items-center justify-center text-xl cursor-pointer transition-transform"
                    >
                      {em}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {isStageAudience ? (
              <button
                type="button"
                onClick={() =>
                  socketClient.sendStageAction(
                    channelId,
                    myParticipant?.handRaised ? 'lower_hand' : 'raise_hand'
                  )
                }
                title={myParticipant?.handRaised ? 'Опустить руку' : 'Поднять руку'}
                className={cn(
                  'w-12 h-12 rounded-full flex items-center justify-center transition-all duration-150 active:scale-90 cursor-pointer',
                  myParticipant?.handRaised
                    ? 'bg-amber-500 text-white shadow-lg'
                    : 'bg-[#2b2d31] hover:bg-[#3f4147] text-white'
                )}
              >
                <Hand className="w-5 h-5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  toggleMute();
                  setTimeout(() => voiceManager.syncMuteDeafen(), 0);
                }}
                title={isMuted ? 'Включить микрофон' : 'Выключить микрофон'}
                className={cn(
                  'w-12 h-12 rounded-full flex items-center justify-center transition-all duration-150 active:scale-90 cursor-pointer',
                  isMuted ? 'bg-white text-black' : 'bg-[#2b2d31] hover:bg-[#3f4147] text-white'
                )}
              >
                {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                toggleDeafen();
                setTimeout(() => voiceManager.syncMuteDeafen(), 0);
              }}
              title={isDeafened ? 'Включить звук' : 'Выключить звук'}
              className={cn(
                'w-12 h-12 rounded-full flex items-center justify-center transition-all duration-150 active:scale-90 cursor-pointer',
                isDeafened ? 'bg-white text-black' : 'bg-[#2b2d31] hover:bg-[#3f4147] text-white'
              )}
            >
              <Headphones className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => voiceManager.leaveChannel()}
              title="Отключиться"
              className="w-12 h-12 rounded-full bg-red-500 hover:bg-red-600 text-white flex items-center justify-center transition-all duration-150 active:scale-90 cursor-pointer"
            >
              <PhoneOff className="w-5 h-5" />
            </button>
          </div>
        )}
      </div>

      {/* Side Text Chat Panel */}
      {isChatOpen && (
        <div className="w-full md:w-[340px] border-l border-white/[0.06] bg-discord-gray-600 flex flex-col flex-shrink-0 md:static absolute inset-0 md:inset-y-0 md:left-auto md:right-0 z-40 shadow-2xl md:shadow-none pb-safe">
          <div className="h-12 border-b border-white/[0.06] px-4 flex items-center justify-between flex-shrink-0 relative">
            <div className="flex items-center gap-2 min-w-0">
              <MessageSquare className="w-4 h-4 text-discord-gray-400 flex-shrink-0" />
              <span className="font-bold text-sm text-white truncate">{channelName}</span>
            </div>
            <div className="flex items-center gap-1 flex-shrink-0">
              <button
                type="button"
                onClick={() => setShowPinnedChat((v) => !v)}
                title="Закреплённые сообщения"
                className={cn(
                  'relative p-1 rounded transition-colors cursor-pointer',
                  showPinnedChat ? 'bg-white/10 text-white' : 'text-discord-gray-400 hover:text-white hover:bg-white/[0.06]'
                )}
              >
                <Pin className="w-4 h-4" />
                {pinnedMessages.length > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[14px] h-[14px] px-0.5 rounded-full bg-discord-blue text-[9px] font-bold text-white flex items-center justify-center">
                    {pinnedMessages.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setVoiceChatChannelId(null)}
                title="Закрыть чат"
                className="p-1 rounded text-discord-gray-400 hover:text-white hover:bg-white/[0.06] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {showPinnedChat && (
              <div className="absolute top-12 right-2 left-2 z-50 max-h-72 overflow-y-auto bg-[#18191e] border border-white/[0.1] rounded-xl shadow-2xl p-2 flex flex-col gap-1.5">
                <div className="px-2 py-1 text-[11px] font-bold uppercase text-discord-gray-400">
                  Закреплённые сообщения ({pinnedMessages.length})
                </div>
                {pinnedMessages.length === 0 ? (
                  <div className="px-2 py-3 text-xs text-discord-gray-400 text-center">
                    Нет закреплённых сообщений
                  </div>
                ) : (
                  pinnedMessages.map((pm) => (
                    <button
                      key={pm.id}
                      type="button"
                      onClick={() => handleJumpToMessage(pm.id)}
                      className="text-left px-2.5 py-2 rounded-lg bg-[#23242a] hover:bg-[#2d2f36] cursor-pointer transition-colors"
                    >
                      <div className="text-[11px] font-semibold text-white truncate">{pm.author?.name || 'Участник'}</div>
                      <div className="text-xs text-discord-gray-300 line-clamp-2">{pm.content || 'Вложение'}</div>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          <div ref={chatScrollRef} className="flex-1 overflow-y-auto py-3">
            {messages.length === 0 ? (
              <div className="px-4 py-10 text-center text-sm text-discord-gray-400">
                Чат голосового канала пока пуст. Напишите первое сообщение!
              </div>
            ) : (
              messages.map((msg, idx) => (
                <div
                  key={msg.id}
                  data-message-id={msg.id}
                  className={cn(
                    'transition-colors duration-500',
                    highlightedMessageId === msg.id && 'bg-discord-blue/25'
                  )}
                >
                  <MessageItem
                    message={msg}
                    repliedMessage={msg.replyToId ? messagesById.get(msg.replyToId) : undefined}
                    isEditing={editingMessageId === msg.id}
                    isGroupStart={shouldStartMessageGroup(msg, idx > 0 ? messages[idx - 1] : undefined)}
                    canModerate={canModerate}
                    onStartEdit={(id) => setEditingMessageId(id)}
                    onCancelEdit={() => setEditingMessageId(null)}
                    onSaveEdit={(id, content) => {
                      socketClient.editMessage(channelId, id, content);
                      setEditingMessageId(null);
                    }}
                    onReply={(m) => setReplyToMessage(m)}
                    onTogglePin={(m) => socketClient.pinMessage(channelId, m.id, !m.pinned)}
                    onToggleReaction={(id, emoji) => socketClient.toggleReaction(channelId, id, emoji)}
                    onVotePoll={(id, optionId) => socketClient.votePoll(channelId, id, optionId)}
                    onDelete={(id) => {
                      deleteMessage(channelId, id);
                      socketClient.deleteMessage(channelId, id);
                    }}
                    onJumpToMessage={handleJumpToMessage}
                  />
                </div>
              ))
            )}
            <div ref={chatEndRef} />
          </div>

          {typingText && (
            <div className="px-4 pb-1 text-[11px] text-discord-gray-400 truncate">{typingText}</div>
          )}

          {replyToMessage && (
            <div className="mx-3 mt-1 px-2.5 py-1.5 rounded-t-lg bg-[#232428] border border-b-0 border-white/[0.06] flex items-center justify-between gap-2 text-xs">
              <span className="text-discord-gray-300 truncate">
                Ответ пользователю <strong className="text-white">{replyToMessage.author?.name || 'Участник'}</strong>
              </span>
              <button
                type="button"
                onClick={() => setReplyToMessage(null)}
                className="text-discord-gray-400 hover:text-white cursor-pointer flex-shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <form onSubmit={handleSendChat} className={cn('p-3 border-t border-white/[0.06]', replyToMessage && 'pt-0 border-t-0')}>
            <input ref={fileInputRef} type="file" onChange={handleChatFile} className="hidden" />
            <div className="flex items-center gap-2 bg-[#383a40] rounded-lg px-2.5 py-2">
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                title="Прикрепить файл"
                className="text-discord-gray-400 hover:text-white cursor-pointer flex-shrink-0"
              >
                {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Paperclip className="w-4 h-4" />}
              </button>
              <input
                type="text"
                value={chatInput}
                onChange={(e) => {
                  setChatInput(e.target.value);
                  const now = Date.now();
                  if (e.target.value.trim() && now - lastTypingRef.current > 2500) {
                    lastTypingRef.current = now;
                    socketClient.sendTyping(channelId);
                  }
                }}
                placeholder={`Написать в ${channelName}`}
                className="flex-1 bg-transparent text-sm text-gray-100 placeholder-[#6d6f78] outline-none min-w-0"
              />
              <button
                type="submit"
                disabled={!chatInput.trim()}
                className="text-discord-blue hover:text-white disabled:opacity-40 cursor-pointer flex-shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
