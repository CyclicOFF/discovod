import { useEffect, useState } from 'react';
import { MonitorUp, Volume2, VolumeX, X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { voiceManager } from '../../lib/webrtc';

interface ScreenShareModalProps {
  isOpen: boolean;
  channelName: string;
  onClose: () => void;
}

export function ScreenShareModal({ isOpen, channelName, onClose }: ScreenShareModalProps) {
  const [resolution, setResolution] = useState<'720p' | '1080p' | 'source'>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('discovod_share_prefs') || '{}');
      return saved.res === '720p' || saved.res === 'source' ? saved.res : '1080p';
    } catch {
      return '1080p';
    }
  });
  const [fps, setFps] = useState<15 | 30 | 60>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('discovod_share_prefs') || '{}');
      return saved.fps === 15 || saved.fps === 60 ? saved.fps : 30;
    } catch {
      return 30;
    }
  });
  const [audio, setAudio] = useState<boolean>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('discovod_share_prefs') || '{}');
      return saved.audio !== false;
    } catch {
      return true;
    }
  });

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleStart = async () => {
    try {
      localStorage.setItem('discovod_share_prefs', JSON.stringify({ res: resolution, fps, audio }));
    } catch {
      // ignore
    }
    onClose();
    await voiceManager.startScreenShare({ resolution, fps, audio });
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[280] bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-4 animate-backdrop-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[440px] bg-[#2b2d31] border border-white/[0.08] rounded-xl shadow-[0_24px_64px_rgba(0,0,0,0.75)] overflow-hidden animate-modal-in"
      >
        <div className="px-5 py-4 border-b border-[#1e1f22] flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-discord-blue/20 text-discord-blue flex items-center justify-center flex-shrink-0">
              <MonitorUp className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-white leading-tight">Демонстрация экрана</h3>
              <p className="text-xs text-discord-gray-400 truncate">{channelName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-discord-gray-400 hover:text-white hover:bg-white/[0.06] cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 flex flex-col gap-4">
          <div className="bg-[#1e1f22] rounded-lg p-3.5 border border-white/[0.05]">
            <div className="text-[11px] font-bold uppercase tracking-wider text-discord-gray-400 mb-2.5">
              Качество трансляции
            </div>
            <div className="grid grid-cols-3 gap-2">
              {([
                { id: '720p', label: '720p' },
                { id: '1080p', label: '1080p' },
                { id: 'source', label: 'Источник' }
              ] as const).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setResolution(item.id)}
                  className={cn(
                    'py-2 rounded-md text-xs font-semibold cursor-pointer transition-colors border',
                    resolution === item.id
                      ? 'bg-discord-blue border-discord-blue text-white'
                      : 'bg-[#2b2d31] border-white/[0.06] text-gray-300 hover:text-white hover:bg-[#35373c]'
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="text-[11px] font-bold uppercase tracking-wider text-discord-gray-400 mt-4 mb-2.5">
              Частота кадров
            </div>
            <div className="grid grid-cols-3 gap-2">
              {([15, 30, 60] as const).map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setFps(val)}
                  className={cn(
                    'py-2 rounded-md text-xs font-semibold cursor-pointer transition-colors border',
                    fps === val
                      ? 'bg-discord-blue border-discord-blue text-white'
                      : 'bg-[#2b2d31] border-white/[0.06] text-gray-300 hover:text-white hover:bg-[#35373c]'
                  )}
                >
                  {val} FPS
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center justify-between bg-[#1e1f22] rounded-lg px-3.5 py-3 border border-white/[0.05] cursor-pointer select-none">
            <span className="flex items-center gap-2.5 text-sm text-gray-200 font-medium">
              {audio ? (
                <Volume2 className="w-4 h-4 text-emerald-400" />
              ) : (
                <VolumeX className="w-4 h-4 text-discord-gray-400" />
              )}
              <span>Передавать звук системы</span>
            </span>
            <input
              type="checkbox"
              checked={audio}
              onChange={(e) => setAudio(e.target.checked)}
              className="accent-discord-blue w-4 h-4 cursor-pointer"
            />
          </label>

          <p className="text-[11px] text-discord-gray-400 leading-relaxed">
            После нажатия откроется системное окно выбора экрана или приложения.
          </p>
        </div>

        <div className="px-5 py-3.5 bg-[#232428] border-t border-[#1e1f22] flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-md text-sm font-medium text-gray-300 hover:text-white hover:bg-white/[0.06] cursor-pointer transition-colors"
          >
            Отмена
          </button>
          <button
            type="button"
            onClick={handleStart}
            className="px-4 py-2 rounded-md bg-discord-blue hover:bg-[#4752C4] text-white text-sm font-semibold cursor-pointer transition-colors"
          >
            Выбрать экран и начать стрим
          </button>
        </div>
      </div>
    </div>
  );
}
