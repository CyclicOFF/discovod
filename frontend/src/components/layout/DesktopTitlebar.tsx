import { useEffect, useState } from 'react';
import { Copy, Minus, Square, X } from 'lucide-react';
import { isTauri } from '../../lib/desktop';
import { computeUnreadBadgeCount } from '../../lib/unreadBadge';
import { useAppStore } from '../../store/useAppStore';

export function DesktopTitlebar() {
  const {
    activeServerId,
    activeChannelId,
    activeDmId,
    servers,
    dms,
    users,
    currentUser,
    messagesByChannel,
    readStates
  } = useAppStore();
  const [maximized, setMaximized] = useState(false);

  const unreadCount = computeUnreadBadgeCount({
    messagesByChannel,
    activeChannelId,
    readStates,
    dms,
    currentUser
  });

  const tauri = isTauri();

  useEffect(() => {
    if (!tauri) return;
    let unlisten: (() => void) | null = null;
    let mounted = true;

    import('@tauri-apps/api/window')
      .then(async ({ getCurrentWindow }) => {
        const win = getCurrentWindow();
        if (!mounted) return;
        setMaximized(await win.isMaximized());
        unlisten = await win.onResized(async () => {
          if (mounted) {
            setMaximized(await win.isMaximized());
          }
        });
      })
      .catch(() => {});

    return () => {
      mounted = false;
      unlisten?.();
    };
  }, [tauri]);

  if (!tauri) return null;

  let contextLabel = 'Дисковод';
  if (activeServerId === 'home') {
    if (activeDmId) {
      const dm = dms.find((d) => d.id === activeDmId);
      if (dm?.type === 'group') {
        contextLabel = dm.name || 'Групповой чат';
      } else if (dm) {
        const otherId = dm.memberIds.find((id) => id !== currentUser?.id);
        const other = users.find((u) => u.id === otherId) || dm.members?.find((m) => m.id !== currentUser?.id);
        contextLabel = other?.displayName || 'Личные сообщения';
      }
    } else {
      contextLabel = 'Пользователи';
    }
  } else if (activeServerId) {
    const server = servers.find((s) => s.id === activeServerId);
    const channel = server?.channels.find((c) => c.id === activeChannelId);
    if (server && channel) {
      contextLabel = `${server.name} — #${channel.name}`;
    } else if (server) {
      contextLabel = server.name;
    }
  }

  const handleMinimize = async () => {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    await getCurrentWindow().minimize();
  };

  const handleToggleMaximize = async () => {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    const win = getCurrentWindow();
    await win.toggleMaximize();
    setMaximized(await win.isMaximized());
  };

  const handleCloseToTray = async () => {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    await getCurrentWindow().close();
  };

  return (
    <div
      data-tauri-drag-region
      className="h-8 bg-[#141519] border-b border-white/[0.05] select-none flex items-center justify-between flex-shrink-0 z-[300]"
    >
      <div data-tauri-drag-region className="flex items-center gap-2 px-3 min-w-0">
        <div className="w-4 h-4 rounded-[4px] bg-discord-blue flex items-center justify-center text-[10px] font-extrabold text-white flex-shrink-0 pointer-events-none">
          Д
        </div>
        <span data-tauri-drag-region className="text-xs font-semibold text-gray-300 truncate pointer-events-none">
          Дисковод
        </span>
        {unreadCount > 0 && (
          <span className="px-1.5 py-0.5 rounded-full bg-[#f23f43] text-[10px] font-bold text-white leading-none tabular-nums pointer-events-none">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </div>

      <div data-tauri-drag-region className="text-xs text-discord-gray-400 truncate px-4 pointer-events-none">
        {contextLabel}
      </div>

      <div className="flex items-center h-full flex-shrink-0">
        <button
          type="button"
          onClick={handleMinimize}
          title="Свернуть"
          className="h-full w-11 flex items-center justify-center text-gray-300 hover:bg-white/[0.08] hover:text-white transition-colors cursor-pointer"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={handleToggleMaximize}
          title={maximized ? 'Восстановить' : 'Развернуть'}
          className="h-full w-11 flex items-center justify-center text-gray-300 hover:bg-white/[0.08] hover:text-white transition-colors cursor-pointer"
        >
          {maximized ? <Copy className="w-3 h-3" /> : <Square className="w-3 h-3" />}
        </button>
        <button
          type="button"
          onClick={handleCloseToTray}
          title="Свернуть в трей"
          className="h-full w-11 flex items-center justify-center text-gray-300 hover:bg-[#da373c] hover:text-white transition-colors cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
