import { useEffect, useState } from 'react';
import { Music } from 'lucide-react';
import { socketClient } from '../../lib/socket';
import { cn } from '../../lib/utils';
import { useAppStore } from '../../store/useAppStore';

export function SoundboardPopover({
  size = 'md',
  align = 'up'
}: {
  size?: 'sm' | 'md';
  align?: 'up' | 'down';
}) {
  const { activeVoiceChannelId, servers, setServerSettings } = useAppStore();
  const [open, setOpen] = useState(false);

  const server = activeVoiceChannelId
    ? servers.find((s) => s.channels.some((c) => c.id === activeVoiceChannelId))
    : undefined;

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [open]);

  if (!server) return null;
  const sounds = server.sounds || [];

  return (
    <div className="relative flex-shrink-0">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        title="Саундборд"
        className={cn(
          'flex items-center justify-center cursor-pointer transition-all active:scale-95',
          size === 'sm'
            ? 'p-1.5 rounded-md text-discord-gray-300 hover:bg-white/[0.08] hover:text-white'
            : 'w-12 h-12 rounded-full bg-[#222328] hover:bg-[#353740] text-gray-200',
          open && (size === 'sm' ? 'bg-discord-blue/30 text-white' : 'bg-discord-blue text-white')
        )}
      >
        <Music className={size === 'sm' ? 'w-4 h-4' : 'w-5 h-5'} />
      </button>

      {open && (
        <div
          onClick={(e) => e.stopPropagation()}
          className={cn(
            'absolute right-0 w-[260px] max-w-[calc(100vw-24px)] bg-[#15161a] border border-white/[0.08] rounded-xl shadow-[0_16px_48px_rgba(0,0,0,0.75)] p-3 z-[260] animate-popout-in',
            align === 'up' ? 'bottom-full mb-2' : 'top-full mt-2'
          )}
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold uppercase text-discord-gray-400">Саундборд</span>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setServerSettings({ serverId: server.id, tab: 'soundboard' });
              }}
              className="text-[11px] text-discord-blue hover:underline cursor-pointer"
            >
              Настроить
            </button>
          </div>

          {sounds.length === 0 ? (
            <div className="text-xs text-discord-gray-400 text-center py-4">
              Звуков пока нет. Загрузите их в настройках сервера!
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-1.5 max-h-[220px] overflow-y-auto scrollbar-thin">
              {sounds.map((sn) => (
                <button
                  key={sn.id}
                  type="button"
                  onClick={() => {
                    socketClient.playSoundboard(server.id, sn.id);
                    setOpen(false);
                  }}
                  className="px-2.5 py-2 rounded-lg bg-[#222328] hover:bg-discord-blue/80 text-left flex items-center gap-1.5 cursor-pointer transition-colors active:scale-95 min-w-0"
                  title={sn.name}
                >
                  <span className="text-base leading-none flex-shrink-0">{sn.emoji || '🔊'}</span>
                  <span className="text-xs font-medium text-gray-100 truncate">{sn.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
