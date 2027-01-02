import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Headphones, Mic, MicOff, PhoneOff, SlidersHorizontal, Video, VideoOff, Volume2, X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { voiceManager } from '../../lib/webrtc';
import { useAppStore } from '../../store/useAppStore';

export function MobileVoiceBar() {
  const {
    activeVoiceChannelId,
    activeChannelId,
    mobileNavOpen,
    mobileTab,
    voiceStates,
    servers,
    dms,
    users,
    currentUser,
    isMuted,
    isDeafened,
    isCameraOn,
    toggleMute,
    toggleDeafen,
    setActiveServer,
    setActiveChannel,
    setActiveDm,
    setMobileTab,
    setMobileNavOpen
  } = useAppStore();
  const [sheetOpen, setSheetOpen] = useState(false);

  if (!activeVoiceChannelId) return null;

  const isViewingVoice =
    mobileTab === 'home' && !mobileNavOpen && activeChannelId === activeVoiceChannelId;
  if (isViewingVoice) return null;

  const server = servers.find((s) => s.channels.some((c) => c.id === activeVoiceChannelId));
  const channel = server?.channels.find((c) => c.id === activeVoiceChannelId);
  const dm = !server ? dms.find((d) => d.id === activeVoiceChannelId) : undefined;
  const participants = voiceStates[activeVoiceChannelId] || [];

  let label = 'Голосовой канал';
  if (channel) {
    label = channel.name;
  } else if (dm) {
    const otherId = dm.memberIds.find((id) => id !== currentUser?.id);
    const other =
      users.find((u) => u.id === otherId) || dm.members?.find((m) => m.id !== currentUser?.id);
    label = dm.name || other?.displayName || 'Звонок';
  }

  const handleReturn = () => {
    setMobileTab('home');
    setMobileNavOpen(false);
    if (server) {
      setActiveServer(server.id);
      setActiveChannel(activeVoiceChannelId);
    } else if (dm) {
      setActiveDm(dm.id);
    }
  };

  return (
    <div
      onClick={handleReturn}
      className="fixed top-[calc(env(safe-area-inset-top)+58px)] left-3 right-3 z-[210] md:hidden bg-[#123023]/95 backdrop-blur-md border border-emerald-500/40 rounded-2xl shadow-[0_10px_28px_rgba(0,0,0,0.5)] px-3 py-2 flex items-center gap-2.5 cursor-pointer active:scale-[0.985] transition-transform animate-popout-in"
    >
      <div className="w-8 h-8 rounded-full bg-emerald-500/20 flex items-center justify-center flex-shrink-0 relative">
        <Volume2 className="w-4 h-4 text-emerald-400" />
        <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse border-2 border-[#123023]" />
      </div>

      <div className="min-w-0 flex-1">
        <div className="text-xs font-bold text-emerald-300 truncate">{label}</div>
        <div className="text-[10px] text-emerald-100/75 truncate">
          В эфире{participants.length > 0 ? ` • ${participants.length} уч.` : ''} • Нажмите, чтобы вернуться
        </div>
      </div>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setSheetOpen(true);
        }}
        aria-label="Управление голосом"
        className="w-8 h-8 rounded-full bg-white/10 text-white hover:bg-white/20 flex items-center justify-center flex-shrink-0 cursor-pointer transition-colors"
      >
        <SlidersHorizontal className="w-3.5 h-3.5" />
      </button>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          toggleMute();
          setTimeout(() => voiceManager.syncMuteDeafen(), 0);
        }}
        aria-label={isMuted ? 'Включить микрофон' : 'Выключить микрофон'}
        className={cn(
          'w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 cursor-pointer transition-colors',
          isMuted ? 'bg-red-500/25 text-red-300' : 'bg-white/10 text-white hover:bg-white/20'
        )}
      >
        {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
      </button>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          voiceManager.leaveChannel();
        }}
        aria-label="Отключиться"
        className="w-8 h-8 rounded-full bg-red-500 hover:bg-red-600 text-white flex items-center justify-center flex-shrink-0 cursor-pointer active:scale-95 transition-all"
      >
        <PhoneOff className="w-4 h-4" />
      </button>

      {sheetOpen &&
        createPortal(
          <div
            onClick={() => setSheetOpen(false)}
            className="fixed inset-0 z-[340] bg-black/65 flex flex-col justify-end md:hidden animate-backdrop-in"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-[#1c1d22] rounded-t-[24px] border-t border-white/[0.08] px-5 pt-3 pb-8 pb-safe flex flex-col gap-4 animate-sheet-up"
            >
              <div className="w-10 h-1 rounded-full bg-white/25 mx-auto" />
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-base font-extrabold text-white truncate">{label}</div>
                  <div className="text-xs text-emerald-300">
                    В эфире • {participants.length} участн.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSheetOpen(false)}
                  className="p-1.5 rounded-full bg-white/10 text-gray-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-4 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    toggleMute();
                    setTimeout(() => voiceManager.syncMuteDeafen(), 0);
                  }}
                  className="flex flex-col items-center gap-1.5 cursor-pointer"
                >
                  <div className={cn('w-12 h-12 rounded-full flex items-center justify-center', isMuted ? 'bg-white text-black' : 'bg-[#2b2d34] text-white')}>
                    {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                  </div>
                  <span className="text-[11px] text-discord-gray-300">{isMuted ? 'Микро выкл' : 'Микро'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    toggleDeafen();
                    setTimeout(() => voiceManager.syncMuteDeafen(), 0);
                  }}
                  className="flex flex-col items-center gap-1.5 cursor-pointer"
                >
                  <div className={cn('w-12 h-12 rounded-full flex items-center justify-center', isDeafened ? 'bg-white text-black' : 'bg-[#2b2d34] text-white')}>
                    <Headphones className="w-5 h-5" />
                  </div>
                  <span className="text-[11px] text-discord-gray-300">{isDeafened ? 'Звук выкл' : 'Звук'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => voiceManager.toggleCamera()}
                  className="flex flex-col items-center gap-1.5 cursor-pointer"
                >
                  <div className={cn('w-12 h-12 rounded-full flex items-center justify-center', isCameraOn ? 'bg-white text-black' : 'bg-[#2b2d34] text-white')}>
                    {isCameraOn ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
                  </div>
                  <span className="text-[11px] text-discord-gray-300">{isCameraOn ? 'Кам. вкл' : 'Камера'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSheetOpen(false);
                    voiceManager.leaveChannel();
                  }}
                  className="flex flex-col items-center gap-1.5 cursor-pointer"
                >
                  <div className="w-12 h-12 rounded-full bg-red-500 text-white flex items-center justify-center">
                    <PhoneOff className="w-5 h-5" />
                  </div>
                  <span className="text-[11px] text-red-300">Выйти</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSheetOpen(false);
                  handleReturn();
                }}
                className="w-full py-3 rounded-xl bg-emerald-600 text-white text-sm font-bold cursor-pointer active:scale-[0.99] transition-transform"
              >
                Перейти в комнату
              </button>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
