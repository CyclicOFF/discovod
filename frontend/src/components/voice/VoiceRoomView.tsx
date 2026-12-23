import { useEffect, useRef, useState } from 'react';
import {
  Headphones,
  Maximize2,
  Mic,
  MicOff,
  MonitorOff,
  MonitorUp,
  PhoneOff,
  Video,
  VideoOff,
  Volume2,
  X
} from 'lucide-react';
import { resolveAssetUrl } from '../../lib/api';
import { cn } from '../../lib/utils';
import { voiceManager } from '../../lib/webrtc';
import { useAppStore } from '../../store/useAppStore';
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
    speakingUserIds,
    users,
    currentUser,
    isMuted,
    isDeafened,
    isCameraOn,
    isScreenSharing,
    mediaVersion,
    toggleMute,
    toggleDeafen
  } = useAppStore();

  const [focusedUserId, setFocusedUserId] = useState<string | null>(null);
  const [shareMenuOpen, setShareMenuOpen] = useState(false);
  const [shareRes, setShareRes] = useState<'720p' | '1080p'>('1080p');
  const [shareFps, setShareFps] = useState<30 | 60>(30);

  const participants = voiceStates[channelId] || [];
  const isConnectedHere = activeVoiceChannelId === channelId;
  const focusedParticipant = focusedUserId ? participants.find((p) => p.userId === focusedUserId) : undefined;

  const renderTile = (p: (typeof participants)[number], compact = false) => {
    const user = users.find((u) => u.id === p.userId) || (currentUser?.id === p.userId ? currentUser : undefined);
    const name = user?.displayName || 'Участник';
    const avatarSrc = resolveAssetUrl(user?.avatarUrl);
    const isSpeaking = Boolean(speakingUserIds[p.userId]);
    const isSelf = p.userId === currentUser?.id;
    const bgColor = user?.bannerColor || '#2b2d31';
    // Read mediaVersion to re-render when tracks attach/detach
    const stream = mediaVersion >= 0 ? voiceManager.getVideoStreamForUser(p.userId) : null;

    return (
      <div
        key={p.userId}
        onClick={() => setFocusedUserId((prev) => (prev === p.userId ? null : p.userId))}
        onDoubleClick={(e) => {
          if (!stream) return;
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
        {stream ? (
          <StreamVideo stream={stream} muted={isSelf} className={p.screen ? 'object-contain' : 'object-cover'} />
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

        {p.screen && (
          <span className="absolute top-2 right-2 z-20 px-1.5 py-0.5 rounded bg-red-600 text-[10px] font-bold uppercase text-white shadow">
            LIVE
          </span>
        )}

        {stream && (
          <button
            type="button"
            title="Во весь экран"
            onClick={(e) => {
              e.stopPropagation();
              const container = e.currentTarget.parentElement;
              if (!container) return;
              if (document.fullscreenElement) {
                document.exitFullscreen().catch(() => {});
              } else {
                container.requestFullscreen?.().catch(() => {});
              }
            }}
            className="absolute bottom-2 right-2 z-20 p-1.5 rounded-md bg-black/65 hover:bg-black/85 text-white opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        )}

        <div className="absolute bottom-2 left-2 z-20 px-2 py-0.5 rounded bg-black/65 text-white text-xs font-medium flex items-center gap-1.5 max-w-[90%]">
          <span className="truncate">{name}</span>
          {p.muted && <MicOff className="w-3 h-3 text-red-400 flex-shrink-0" />}
          {p.deafened && <Headphones className="w-3 h-3 text-red-400 flex-shrink-0" />}
        </div>
      </div>
    );
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-[#111214] relative" onClick={() => setShareMenuOpen(false)}>
      {/* Header */}
      <div className="h-12 border-b border-[#1e1f22] flex items-center justify-between px-4 flex-shrink-0">
        <div className="flex items-center gap-2 text-white font-bold">
          <Volume2 className="w-5 h-5 text-discord-gray-400" />
          <span>{channelName}</span>
          <span className="text-xs font-normal text-discord-gray-400 ml-2">
            {participants.length} участн.
          </span>
        </div>
        <div className="flex items-center gap-2">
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
              <div className="absolute bottom-16 left-1/2 -translate-x-1/2 w-[250px] bg-[#2b2d31] border border-[#1e1f22] rounded-lg shadow-2xl p-4 z-50">
                <div className="text-xs font-bold uppercase text-discord-gray-400 mb-3">
                  Качество трансляции
                </div>
                <div className="flex gap-2 mb-3">
                  {(['720p', '1080p'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setShareRes(r)}
                      className={cn(
                        'flex-1 py-1.5 rounded text-xs font-medium cursor-pointer',
                        shareRes === r ? 'bg-discord-blue text-white' : 'bg-[#1e1f22] text-gray-300'
                      )}
                    >
                      {r}
                    </button>
                  ))}
                </div>
                <div className="flex gap-2 mb-4">
                  {([30, 60] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setShareFps(f)}
                      className={cn(
                        'flex-1 py-1.5 rounded text-xs font-medium cursor-pointer',
                        shareFps === f ? 'bg-discord-blue text-white' : 'bg-[#1e1f22] text-gray-300'
                      )}
                    >
                      {f} FPS
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShareMenuOpen(false);
                    voiceManager.startScreenShare({ resolution: shareRes, fps: shareFps });
                  }}
                  className="w-full py-2 rounded bg-green-600 hover:bg-green-700 text-white text-sm font-medium cursor-pointer"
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
  );
}
