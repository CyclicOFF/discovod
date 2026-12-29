import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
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
  Video,
  VideoOff,
  Volume2,
  X
} from 'lucide-react';
import { api, resolveAssetUrl } from '../../lib/api';
import { socketClient } from '../../lib/socket';
import { cn } from '../../lib/utils';
import { voiceManager } from '../../lib/webrtc';
import { hasServerPermission, useAppStore } from '../../store/useAppStore';
import { MessageItem } from '../chat/MessageItem';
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
    if (ref.current && ref.current.srcObject !== stream) {
      ref.current.srcObject = stream;
      ref.current.play().catch(() => {});
    }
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

export function VoiceRoomView({ channelId, channelName }: { channelId: string; channelName: string }) {
  const {
    voiceStates,
    activeVoiceChannelId,
    voiceChatChannelId,
    setVoiceChatChannelId,
    watchedStreamUserId,
    speakingUserIds,
    users,
    servers,
    activeServerId,
    currentUser,
    isMuted,
    isDeafened,
    isCameraOn,
    isScreenSharing,
    mediaVersion,
    toggleMute,
    toggleDeafen,
    userVolumes,
    messagesByChannel,
    readStates,
    typingByChannel,
    addMessage,
    deleteMessage
  } = useAppStore();

  const [focusedUserId, setFocusedUserId] = useState<string | null>(null);
  const [shareMenuOpen, setShareMenuOpen] = useState(false);
  const [shareRes, setShareRes] = useState<'720p' | '1080p' | 'source'>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('discovod_share_prefs') || '{}');
      return saved.res === '720p' || saved.res === 'source' ? saved.res : '1080p';
    } catch {
      return '1080p';
    }
  });
  const [shareFps, setShareFps] = useState<15 | 30 | 60>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('discovod_share_prefs') || '{}');
      return saved.fps === 15 || saved.fps === 60 ? saved.fps : 30;
    } catch {
      return 30;
    }
  });
  const [shareAudio, setShareAudio] = useState<boolean>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('discovod_share_prefs') || '{}');
      return saved.audio !== false;
    } catch {
      return true;
    }
  });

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

  const renderTile = (p: (typeof participants)[number], compact = false) => {
    const user = users.find((u) => u.id === p.userId) || (currentUser?.id === p.userId ? currentUser : undefined);
    const name = user?.displayName || 'Участник';
    const avatarSrc = resolveAssetUrl(user?.avatarUrl);
    const isSpeaking = Boolean(speakingUserIds[p.userId]);
    const isSelf = p.userId === currentUser?.id;
    const bgColor = user?.bannerColor || '#2b2d31';

    const screenStream = mediaVersion >= 0 ? voiceManager.getScreenStreamForUser(p.userId) : null;
    const cameraStream = mediaVersion >= 0 ? voiceManager.getCameraStreamForUser(p.userId) : null;
    const isWatchingThis = !isSelf && Boolean(p.screen) && watchedStreamUserId === p.userId;
    const activeStream = (isSelf && screenStream) || (isWatchingThis && screenStream) ? screenStream : cameraStream;

    return (
      <div
        key={p.userId}
        onClick={() => setFocusedUserId((prev) => (prev === p.userId ? null : p.userId))}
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
          isSpeaking ? 'border-green-500' : 'border-[#2b2d31]'
        )}
        style={{ backgroundColor: bgColor }}
      >
        {activeStream ? (
          <StreamVideo
            stream={activeStream}
            muted={isSelf}
            className={(isSelf && screenStream) || isWatchingThis ? 'object-contain' : 'object-cover'}
          />
        ) : (
          <>
            <div className="absolute inset-0 bg-black/45" />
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

        {/* Watch Stream overlay for remote screen sharer when not currently watched */}
        {!isSelf && p.screen && !isWatchingThis && (
          <div className="absolute inset-0 z-10 bg-black/45 flex flex-col items-center justify-center gap-2 p-2">
            {isConnectedHere && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  voiceManager.watchStream(p.userId);
                  setFocusedUserId(p.userId);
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

        {/* Connecting placeholder while waiting for WebRTC screen track */}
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

        {/* Hover action buttons */}
        <div className="absolute bottom-2 right-2 z-20 flex items-center gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
          {!isSelf && isWatchingThis && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-black/75 text-white text-[11px]"
              title="Громкость участника / стрима"
            >
              <Volume2 className="w-3.5 h-3.5 text-discord-gray-300 flex-shrink-0" />
              <input
                type="range"
                min={0}
                max={200}
                value={userVolumes[p.userId] ?? 100}
                onChange={(e) => voiceManager.updatePeerVolume(p.userId, Number(e.target.value))}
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
                voiceManager.stopWatchingStream();
                if (focusedUserId === p.userId) setFocusedUserId(null);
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

        <div className="absolute bottom-2 left-2 z-20 px-2 py-0.5 rounded bg-black/65 text-white text-xs font-medium flex items-center gap-1.5 max-w-[70%]">
          <span className="truncate">{name}</span>
          {p.muted && <MicOff className="w-3 h-3 text-red-400 flex-shrink-0" />}
          {p.deafened && <Headphones className="w-3 h-3 text-red-400 flex-shrink-0" />}
        </div>
      </div>
    );
  };

  return (
    <div className="flex-1 flex min-w-0 bg-[#111214] relative overflow-hidden" onClick={() => setShareMenuOpen(false)}>
      {/* Main Voice Stage */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Header */}
        <div className="h-12 border-b border-[#1e1f22] flex items-center justify-between px-4 flex-shrink-0 gap-2">
          <div className="flex items-center gap-2 text-white font-bold min-w-0">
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
            <div className="w-full max-w-5xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {participants.map((p) => renderTile(p, false))}
            </div>
          )}
        </div>

        {/* Bottom Controls */}
        {isConnectedHere && (
          <div className="h-20 flex items-center justify-center gap-3 border-t border-[#1e1f22] bg-[#18191c] flex-shrink-0 relative">
            <button
              type="button"
              onClick={() => voiceManager.toggleCamera()}
              title={isCameraOn ? 'Выключить камеру' : 'Включить камеру'}
              className={cn(
                'w-12 h-12 rounded-full flex items-center justify-center transition-colors cursor-pointer',
                isCameraOn ? 'bg-white text-black' : 'bg-[#2b2d31] hover:bg-[#3f4147] text-white'
              )}
            >
              {isCameraOn ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
            </button>

            <div className="relative" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={() => {
                  if (isScreenSharing) {
                    voiceManager.stopScreenShare();
                  } else {
                    setShareMenuOpen((v) => !v);
                  }
                }}
                title={isScreenSharing ? 'Остановить трансляцию' : 'Демонстрация экрана'}
                className={cn(
                  'w-12 h-12 rounded-full flex items-center justify-center transition-colors cursor-pointer',
                  isScreenSharing ? 'bg-green-600 hover:bg-green-700 text-white' : 'bg-[#2b2d31] hover:bg-[#3f4147] text-white'
                )}
              >
                {isScreenSharing ? <MonitorOff className="w-5 h-5" /> : <MonitorUp className="w-5 h-5" />}
              </button>

              {shareMenuOpen && !isScreenSharing && (
                <div className="absolute bottom-16 left-1/2 -translate-x-1/2 w-[275px] bg-[#2b2d31] border border-white/[0.08] rounded-xl shadow-2xl p-4 z-50 animate-popout-in">
                  <div className="text-xs font-bold uppercase text-discord-gray-400 mb-2.5">
                    Разрешение
                  </div>
                  <div className="flex gap-1.5 mb-3">
                    {([
                      { id: '720p', label: '720p' },
                      { id: '1080p', label: '1080p' },
                      { id: 'source', label: 'Макс' }
                    ] as const).map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setShareRes(r.id)}
                        className={cn(
                          'flex-1 py-1.5 rounded text-xs font-medium cursor-pointer transition-colors',
                          shareRes === r.id ? 'bg-discord-blue text-white' : 'bg-[#1e1f22] text-gray-300 hover:text-white'
                        )}
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>
                  <div className="text-xs font-bold uppercase text-discord-gray-400 mb-2">
                    Частота кадров
                  </div>
                  <div className="flex gap-1.5 mb-3.5">
                    {([15, 30, 60] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setShareFps(f)}
                        className={cn(
                          'flex-1 py-1.5 rounded text-xs font-medium cursor-pointer transition-colors',
                          shareFps === f ? 'bg-discord-blue text-white' : 'bg-[#1e1f22] text-gray-300 hover:text-white'
                        )}
                      >
                        {f} FPS
                      </button>
                    ))}
                  </div>
                  <label className="flex items-center justify-between text-xs text-gray-200 mb-4 cursor-pointer select-none bg-[#1e1f22] px-3 py-2 rounded">
                    <span>Передавать звук</span>
                    <input
                      type="checkbox"
                      checked={shareAudio}
                      onChange={(e) => setShareAudio(e.target.checked)}
                      className="accent-discord-blue w-4 h-4 cursor-pointer"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      try {
                        localStorage.setItem(
                          'discovod_share_prefs',
                          JSON.stringify({ res: shareRes, fps: shareFps, audio: shareAudio })
                        );
                      } catch {
                        // ignore
                      }
                      setShareMenuOpen(false);
                      voiceManager.startScreenShare({ resolution: shareRes, fps: shareFps, audio: shareAudio });
                    }}
                    className="w-full py-2 rounded bg-green-600 hover:bg-green-700 text-white text-sm font-medium cursor-pointer transition-colors"
                  >
                    Начать трансляцию
                  </button>
                </div>
              )}
            </div>

            <SoundboardPopover size="md" align="up" />

            <button
              type="button"
              onClick={() => {
                toggleMute();
                setTimeout(() => voiceManager.syncMuteDeafen(), 0);
              }}
              title={isMuted ? 'Включить микрофон' : 'Выключить микрофон'}
              className={cn(
                'w-12 h-12 rounded-full flex items-center justify-center transition-colors cursor-pointer',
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
                'w-12 h-12 rounded-full flex items-center justify-center transition-colors cursor-pointer',
                isDeafened ? 'bg-white text-black' : 'bg-[#2b2d31] hover:bg-[#3f4147] text-white'
              )}
            >
              <Headphones className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => voiceManager.leaveChannel()}
              title="Отключиться"
              className="w-12 h-12 rounded-full bg-red-500 hover:bg-red-600 text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <PhoneOff className="w-5 h-5" />
            </button>
          </div>
        )}
      </div>

      {/* Side Text Chat Panel */}
      {isChatOpen && (
        <div className="w-[340px] max-w-[92vw] border-l border-white/[0.06] bg-discord-gray-600 flex flex-col flex-shrink-0 md:static absolute inset-y-0 right-0 z-40 shadow-2xl md:shadow-none">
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
              messages.map((msg) => (
                <MessageItem
                  key={msg.id}
                  message={msg}
                  repliedMessage={msg.replyToId ? messagesById.get(msg.replyToId) : undefined}
                  isEditing={editingMessageId === msg.id}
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
