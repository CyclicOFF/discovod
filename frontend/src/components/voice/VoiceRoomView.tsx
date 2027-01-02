import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  Headphones,
  Loader2,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  MonitorOff,
  MonitorUp,
  Paperclip,
  PhoneOff,
  Radio,
  Send,
  Smile,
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
import { MessageItem } from '../chat/MessageItem';
import { ScreenShareModal } from '../modals/ScreenShareModal';
import { SoundboardPopover } from './SoundboardPopover';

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
  participant: { userId: string; muted: boolean; deafened: boolean; camera?: boolean; screen?: boolean };
  compact?: boolean;
  isConnectedHere: boolean;
  isFocused: boolean;
  onToggleFocus: () => void;
  onWatchStream: () => void;
  onStopWatchStream: () => void;
}

function VoiceParticipantTile({
  participant: p,
  compact = false,
  isConnectedHere,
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

  // Side text chat state
  const [chatInput, setChatInput] = useState('');
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const lastTypingRef = useRef(0);

  const isChatOpen = voiceChatChannelId === channelId;
  const participants = voiceStates[channelId] || [];
  const isConnectedHere = activeVoiceChannelId === channelId;
  const focusedParticipant = focusedUserId ? participants.find((p) => p.userId === focusedUserId) : undefined;
  const streamers = participants.filter((p) => p.screen);

  const activeServer = servers.find((s) => s.id === activeServerId);
  const canModerate = hasServerPermission(activeServer, currentUser?.id, 'MANAGE_MESSAGES');
  const messages = messagesByChannel[channelId] || [];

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
    addMessage(channelId, text);
    socketClient.sendMessage(channelId, text);
    setChatInput('');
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
            <Volume2 className="w-5 h-5 text-discord-gray-400 flex-shrink-0" />
            <span className="truncate">{channelName}</span>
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
        <div className="flex-1 overflow-y-auto p-4 flex flex-col items-center justify-center min-h-0">
          {participants.length === 0 ? (
            <div className="text-center">
              <div className="w-16 h-16 rounded-full bg-[#1e1f22] flex items-center justify-center mx-auto mb-4">
                <Volume2 className="w-8 h-8 text-discord-gray-400" />
              </div>
              <h3 className="text-xl font-bold text-white mb-2">В канале пока никого нет</h3>
              <p className="text-sm text-discord-gray-400 mb-5">
                Нажмите кнопку ниже, чтобы войти в голосовую комнату.
              </p>
              <button
                type="button"
                onClick={() => voiceManager.joinChannel(channelId)}
                className="px-5 py-2.5 rounded-md bg-green-600 hover:bg-green-700 text-white font-medium cursor-pointer"
              >
                Подключиться к голосу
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
          <div className="h-12 border-b border-white/[0.06] px-4 flex items-center justify-between flex-shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <MessageSquare className="w-4 h-4 text-discord-gray-400 flex-shrink-0" />
              <span className="font-bold text-sm text-white truncate">{channelName}</span>
            </div>
            <button
              type="button"
              onClick={() => setVoiceChatChannelId(null)}
              title="Закрыть чат"
              className="p-1 rounded text-discord-gray-400 hover:text-white hover:bg-white/[0.06] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto py-3">
            {messages.length === 0 ? (
              <div className="px-4 py-10 text-center text-sm text-discord-gray-400">
                Чат голосового канала пока пуст. Напишите первое сообщение!
              </div>
            ) : (
              messages.map((msg, idx) => (
                <MessageItem
                  key={msg.id}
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
                  onReply={() => {}}
                  onTogglePin={(m) => socketClient.pinMessage(channelId, m.id, !m.pinned)}
                  onToggleReaction={(id, emoji) => socketClient.toggleReaction(channelId, id, emoji)}
                  onVotePoll={(id, optionId) => socketClient.votePoll(channelId, id, optionId)}
                  onDelete={(id) => {
                    deleteMessage(channelId, id);
                    socketClient.deleteMessage(channelId, id);
                  }}
                  onJumpToMessage={() => {}}
                />
              ))
            )}
            <div ref={chatEndRef} />
          </div>

          {typingText && (
            <div className="px-4 pb-1 text-[11px] text-discord-gray-400 truncate">{typingText}</div>
          )}

          <form onSubmit={handleSendChat} className="p-3 border-t border-white/[0.06]">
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
