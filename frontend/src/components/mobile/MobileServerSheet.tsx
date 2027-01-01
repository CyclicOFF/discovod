import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bell, BellOff, Check, Settings, UserPlus } from 'lucide-react';
import { api, resolveAssetUrl } from '../../lib/api';
import type { ServerFull } from '../../lib/api';
import { cn } from '../../lib/utils';
import { hasServerPermission, useAppStore } from '../../store/useAppStore';

interface MobileServerSheetProps {
  server: ServerFull | null;
  onClose: () => void;
  onCreateChannel: () => void;
  onCreateCategory: () => void;
  onEditNickname: () => void;
}

export function MobileServerSheet({
  server,
  onClose,
  onCreateChannel,
  onCreateCategory,
  onEditNickname
}: MobileServerSheetProps) {
  const {
    users,
    currentUser,
    mutedServers,
    toggleMuteServer,
    setServerSettings,
    markChannelAsRead,
    removeServer
  } = useAppStore();

  const [dragY, setDragY] = useState(0);
  const [closing, setClosing] = useState(false);
  const [inviteCopied, setInviteCopied] = useState(false);
  const [markedRead, setMarkedRead] = useState(false);
  const touchStartYRef = useRef<number | null>(null);
  const touchStartTimeRef = useRef(0);

  useEffect(() => {
    if (!server) return;
    setDragY(0);
    setClosing(false);
    setInviteCopied(false);
    setMarkedRead(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [server, onClose]);

  if (!server) return null;

  const dismissAnimated = () => {
    setClosing(true);
    setTimeout(() => {
      setClosing(false);
      setDragY(0);
      onClose();
    }, 180);
  };

  const isOwner = server.ownerId === currentUser?.id;
  const canManageChannels = hasServerPermission(server, currentUser?.id, 'MANAGE_CHANNELS');
  const canManageServer =
    hasServerPermission(server, currentUser?.id, 'MANAGE_SERVER') ||
    hasServerPermission(server, currentUser?.id, 'MANAGE_ROLES') ||
    canManageChannels ||
    hasServerPermission(server, currentUser?.id, 'KICK_MEMBERS') ||
    hasServerPermission(server, currentUser?.id, 'BAN_MEMBERS');
  const isMuted = Boolean(mutedServers[server.id]);
  const iconSrc = resolveAssetUrl(server.iconUrl);

  const onlineCount = server.members.filter((m) => {
    const u = users.find((x) => x.id === m.userId) || (currentUser?.id === m.userId ? currentUser : undefined);
    return u && u.status !== 'offline' && u.status !== 'invisible';
  }).length;

  const handleInvite = async () => {
    try {
      const res = await api.createServerInvite(server.id, {});
      const url = `${window.location.origin}/?invite=${res.invite.code}`;
      await navigator.clipboard.writeText(url);
      setInviteCopied(true);
      setTimeout(() => setInviteCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleMarkAllRead = () => {
    for (const ch of server.channels) {
      if (ch.type !== 'text') continue;
      markChannelAsRead(ch.id);
      api.markChannelRead(ch.id).catch(() => {});
    }
    setMarkedRead(true);
    setTimeout(() => dismissAnimated(), 350);
  };

  const handleLeave = async () => {
    if (!window.confirm(`Покинуть сервер «${server.name}»?`)) return;
    try {
      await api.leaveServer(server.id);
      removeServer(server.id);
      onClose();
    } catch {
      // ignore
    }
  };

  const backdropAlpha = closing ? 0 : Math.max(0.1, 0.65 * (1 - dragY / 380));

  return createPortal(
    <div
      onClick={dismissAnimated}
      style={{
        backgroundColor: `rgba(0, 0, 0, ${backdropAlpha})`,
        transition: dragY > 0 ? 'none' : 'background-color 180ms ease-out'
      }}
      className="fixed inset-0 z-[310] flex flex-col justify-end animate-backdrop-in md:hidden"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        onTouchStart={(e) => {
          const target = e.target as HTMLElement | null;
          if (target?.closest('[data-sheet-scroll]')) {
            const scroller = target.closest('[data-sheet-scroll]') as HTMLElement;
            if (scroller.scrollTop > 0) return;
          }
          const t = e.touches[0];
          if (!t) return;
          touchStartYRef.current = t.clientY;
          touchStartTimeRef.current = Date.now();
        }}
        onTouchMove={(e) => {
          const startY = touchStartYRef.current;
          const t = e.touches[0];
          if (startY === null || !t) return;
          const dy = t.clientY - startY;
          if (dy > 0) setDragY(dy);
        }}
        onTouchEnd={() => {
          const startY = touchStartYRef.current;
          touchStartYRef.current = null;
          if (startY === null) return;
          const dt = Math.max(1, Date.now() - touchStartTimeRef.current);
          const velocity = dragY / dt;
          if (dragY > 90 || velocity > 0.45) {
            dismissAnimated();
          } else {
            setDragY(0);
          }
        }}
        onTouchCancel={() => {
          touchStartYRef.current = null;
          setDragY(0);
        }}
        style={{
          transform: closing ? 'translate3d(0, 100%, 0)' : `translate3d(0, ${dragY}px, 0)`,
          transition: dragY > 0 && !closing ? 'none' : 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1)'
        }}
        className={cn(
          'bg-[#1c1d22] rounded-t-[24px] border-t border-white/[0.08] max-h-[86vh] flex flex-col shadow-2xl select-none',
          dragY === 0 && !closing && 'animate-sheet-up'
        )}
      >
        <div className="w-10 h-1 rounded-full bg-white/25 mx-auto mt-2.5 mb-2 flex-shrink-0" />

        <div data-sheet-scroll className="overflow-y-auto px-4 pb-8 pb-safe flex flex-col gap-3.5">
          {/* Server Identity Header */}
          <div className="pt-1 pb-1">
            <div className="w-14 h-14 rounded-[18px] bg-discord-blue overflow-hidden flex items-center justify-center text-2xl font-bold text-white shadow-md mb-3">
              {iconSrc ? (
                <img src={iconSrc} alt={server.name} className="w-full h-full object-cover" />
              ) : (
                server.name.charAt(0).toUpperCase()
              )}
            </div>
            <h2 className="text-[22px] font-extrabold text-white leading-tight truncate">{server.name}</h2>
            <div className="flex items-center gap-3 mt-1.5 text-[13px] text-discord-gray-300">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#23a559]" />
                {onlineCount} в сети
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#80848e]" />
                {server.members.length} участн.
              </span>
            </div>
          </div>

          {/* Quick Actions Row */}
          <div className={cn('grid gap-3 py-1', canManageServer ? 'grid-cols-3' : 'grid-cols-2')}>
            <button
              type="button"
              onClick={handleInvite}
              className="flex flex-col items-center gap-1.5 cursor-pointer group"
            >
              <div className="w-12 h-12 rounded-2xl bg-[#2b2d34] group-active:scale-95 transition-transform flex items-center justify-center text-gray-100">
                {inviteCopied ? <Check className="w-5 h-5 text-emerald-400" /> : <UserPlus className="w-5 h-5" />}
              </div>
              <span className="text-xs font-medium text-discord-gray-300">
                {inviteCopied ? 'Скопировано' : 'Пригласить'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => toggleMuteServer(server.id)}
              className="flex flex-col items-center gap-1.5 cursor-pointer group"
            >
              <div className="w-12 h-12 rounded-2xl bg-[#2b2d34] group-active:scale-95 transition-transform flex items-center justify-center text-gray-100">
                {isMuted ? <BellOff className="w-5 h-5 text-red-400" /> : <Bell className="w-5 h-5" />}
              </div>
              <span className="text-xs font-medium text-discord-gray-300">
                {isMuted ? 'Без звука' : 'Уведомления'}
              </span>
            </button>

            {canManageServer && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  setServerSettings({ serverId: server.id, tab: 'overview' });
                }}
                className="flex flex-col items-center gap-1.5 cursor-pointer group"
              >
                <div className="w-12 h-12 rounded-2xl bg-[#2b2d34] group-active:scale-95 transition-transform flex items-center justify-center text-gray-100">
                  <Settings className="w-5 h-5" />
                </div>
                <span className="text-xs font-medium text-discord-gray-300">Настройки</span>
              </button>
            )}
          </div>

          {/* Card 1: Mark as read */}
          <div className="rounded-2xl bg-[#25262d] overflow-hidden divide-y divide-white/[0.06]">
            <button
              type="button"
              onClick={handleMarkAllRead}
              className="w-full px-4 py-3.5 text-left text-[15px] font-medium text-gray-100 active:bg-white/[0.06] cursor-pointer flex items-center justify-between"
            >
              <span>{markedRead ? 'Помечено как прочитанное' : 'Пометить как прочитанное'}</span>
              {markedRead && <Check className="w-4 h-4 text-emerald-400" />}
            </button>
          </div>

          {/* Card 2: Create Channel / Category */}
          {canManageChannels && (
            <div className="rounded-2xl bg-[#25262d] overflow-hidden divide-y divide-white/[0.06]">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onCreateChannel();
                }}
                className="w-full px-4 py-3.5 text-left text-[15px] font-medium text-gray-100 active:bg-white/[0.06] cursor-pointer"
              >
                Создать канал
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onCreateCategory();
                }}
                className="w-full px-4 py-3.5 text-left text-[15px] font-medium text-gray-100 active:bg-white/[0.06] cursor-pointer"
              >
                Создать категорию
              </button>
            </div>
          )}

          {/* Card 3: Server Nickname & Leave */}
          <div className="rounded-2xl bg-[#25262d] overflow-hidden divide-y divide-white/[0.06]">
            <button
              type="button"
              onClick={() => {
                onClose();
                onEditNickname();
              }}
              className="w-full px-4 py-3.5 text-left text-[15px] font-medium text-gray-100 active:bg-white/[0.06] cursor-pointer"
            >
              Редактировать личный профиль сервера
            </button>
            {!isOwner && (
              <button
                type="button"
                onClick={handleLeave}
                className="w-full px-4 py-3.5 text-left text-[15px] font-medium text-red-400 active:bg-red-500/10 cursor-pointer"
              >
                Покинуть сервер
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
