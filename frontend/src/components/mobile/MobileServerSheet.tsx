import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Bell,
  BellOff,
  Check,
  ChevronRight,
  Hash,
  MessagesSquare,
  Radio,
  Settings,
  UserPlus,
  Volume2
} from 'lucide-react';
import { api, resolveAssetUrl } from '../../lib/api';
import type { ServerFull } from '../../lib/api';
import { cn } from '../../lib/utils';
import { hasServerPermission, isChannelMutedNow, useAppStore } from '../../store/useAppStore';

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
    removeServer,
    setActiveChannel,
    setMobileNavOpen,
    mutedChannels,
    channelMutedUntil,
    channelNotifLevel,
    toggleMuteChannel,
    muteChannelFor,
    voiceStates
  } = useAppStore();

  const [dragY, setDragY] = useState(0);
  const [closing, setClosing] = useState(false);
  const [subView, setSubView] = useState<'main' | 'browse' | 'notifications'>('main');
  const [inviteCopied, setInviteCopied] = useState(false);
  const [markedRead, setMarkedRead] = useState(false);
  const touchStartYRef = useRef<number | null>(null);
  const touchStartTimeRef = useRef(0);

  useEffect(() => {
    if (!server) return;
    setDragY(0);
    setClosing(false);
    setSubView('main');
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
          {subView === 'browse' ? (
            <div className="flex flex-col gap-3 pt-1">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setSubView('main')}
                  className="p-1.5 -ml-1.5 rounded-full text-gray-200 hover:text-white active:bg-white/10 cursor-pointer"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <div className="min-w-0">
                  <h2 className="text-lg font-extrabold text-white leading-tight">Просмотр каналов</h2>
                  <p className="text-xs text-discord-gray-400 truncate">{server.name} • {server.channels.length} каналов</p>
                </div>
              </div>

              {[
                { id: null as string | null, name: 'Без категории' },
                ...server.categories.slice().sort((a, b) => a.position - b.position)
              ].map((cat) => {
                const list = server.channels
                  .filter((c) => (c.categoryId || null) === cat.id)
                  .sort((a, b) => a.position - b.position);
                if (list.length === 0) return null;
                return (
                  <div key={cat.id || 'uncat'} className="flex flex-col gap-1">
                    <div className="px-1 text-[11px] font-bold uppercase tracking-wider text-discord-gray-400">
                      {cat.name}
                    </div>
                    <div className="rounded-2xl bg-[#25262d] overflow-hidden divide-y divide-white/[0.06]">
                      {list.map((ch) => {
                        const vcCount = (voiceStates[ch.id] || []).length;
                        const mutedCh = isChannelMutedNow(ch.id, { mutedChannels, channelMutedUntil, channelNotifLevel });
                        return (
                          <button
                            key={ch.id}
                            type="button"
                            onClick={() => {
                              setActiveChannel(ch.id);
                              setMobileNavOpen(false);
                              onClose();
                            }}
                            className="w-full px-3.5 py-3 flex items-center gap-2.5 text-left active:bg-white/[0.06] cursor-pointer"
                          >
                            {ch.type === 'forum' ? (
                              <MessagesSquare className="w-4 h-4 text-discord-gray-400 flex-shrink-0" />
                            ) : ch.isStage ? (
                              <Radio className="w-4 h-4 text-green-400 flex-shrink-0" />
                            ) : ch.type === 'voice' ? (
                              <Volume2 className="w-4 h-4 text-discord-gray-400 flex-shrink-0" />
                            ) : (
                              <Hash className="w-4 h-4 text-discord-gray-400 flex-shrink-0" />
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="text-sm font-medium text-gray-100 truncate">{ch.name}</div>
                              {ch.topic && (
                                <div className="text-[11px] text-discord-gray-400 truncate">{ch.topic}</div>
                              )}
                            </div>
                            {vcCount > 0 && (
                              <span className="text-[11px] font-semibold text-emerald-400 flex-shrink-0">
                                {vcCount} в голосе
                              </span>
                            )}
                            {mutedCh && <BellOff className="w-3.5 h-3.5 text-discord-gray-400 flex-shrink-0" />}
                            <ChevronRight className="w-4 h-4 text-discord-gray-400 flex-shrink-0" />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : subView === 'notifications' ? (
            <div className="flex flex-col gap-3.5 pt-1">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setSubView('main')}
                  className="p-1.5 -ml-1.5 rounded-full text-gray-200 hover:text-white active:bg-white/10 cursor-pointer"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <div className="min-w-0">
                  <h2 className="text-lg font-extrabold text-white leading-tight">Уведомления</h2>
                  <p className="text-xs text-discord-gray-400 truncate">{server.name}</p>
                </div>
              </div>

              <div className="rounded-2xl bg-[#25262d] overflow-hidden divide-y divide-white/[0.06]">
                <button
                  type="button"
                  onClick={() => toggleMuteServer(server.id)}
                  className="w-full px-4 py-3.5 flex items-center justify-between text-left active:bg-white/[0.06] cursor-pointer"
                >
                  <div className="flex items-center gap-2.5">
                    {isMuted ? (
                      <BellOff className="w-4.5 h-4.5 text-red-400" />
                    ) : (
                      <Bell className="w-4.5 h-4.5 text-emerald-400" />
                    )}
                    <span className="text-[15px] font-medium text-gray-100">
                      {isMuted ? 'Сервер без звука' : 'Уведомления сервера включены'}
                    </span>
                  </div>
                  <span
                    className={cn(
                      'text-xs font-semibold px-2.5 py-1 rounded-full',
                      isMuted ? 'bg-red-500/20 text-red-300' : 'bg-emerald-500/20 text-emerald-300'
                    )}
                  >
                    {isMuted ? 'Вкл.' : 'Выкл.'}
                  </span>
                </button>
              </div>

              <div>
                <div className="px-1 text-[11px] font-bold uppercase tracking-wider text-discord-gray-400 mb-1.5">
                  Каналы (нажмите, чтобы заглушить)
                </div>
                <div className="rounded-2xl bg-[#25262d] overflow-hidden divide-y divide-white/[0.06]">
                  {server.channels
                    .slice()
                    .sort((a, b) => a.position - b.position)
                    .map((ch) => {
                      const chMuted = isChannelMutedNow(ch.id, { mutedChannels, channelMutedUntil, channelNotifLevel });
                      return (
                        <div key={ch.id} className="px-3.5 py-2.5 flex items-center gap-2.5">
                          <span className="text-sm text-gray-100 truncate flex-1">#{ch.name}</span>
                          {!chMuted && (
                            <button
                              type="button"
                              onClick={() => muteChannelFor(ch.id, 60 * 60 * 1000)}
                              className="text-[11px] px-2 py-1 rounded-lg bg-[#1c1d22] text-discord-gray-300 active:bg-white/10 cursor-pointer flex-shrink-0"
                            >
                              На 1 ч
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => toggleMuteChannel(ch.id)}
                            className={cn(
                              'p-1.5 rounded-lg cursor-pointer flex-shrink-0',
                              chMuted
                                ? 'bg-red-500/20 text-red-300'
                                : 'bg-[#1c1d22] text-emerald-300'
                            )}
                          >
                            {chMuted ? <BellOff className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
                          </button>
                        </div>
                      );
                    })}
                </div>
              </div>
            </div>
          ) : (
          <>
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
              onClick={() => setSubView('notifications')}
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

          {/* Card 1: Mark as read & Browse channels */}
          <div className="rounded-2xl bg-[#25262d] overflow-hidden divide-y divide-white/[0.06]">
            <button
              type="button"
              onClick={handleMarkAllRead}
              className="w-full px-4 py-3.5 text-left text-[15px] font-medium text-gray-100 active:bg-white/[0.06] cursor-pointer flex items-center justify-between"
            >
              <span>{markedRead ? 'Помечено как прочитанное' : 'Пометить как прочитанное'}</span>
              {markedRead && <Check className="w-4 h-4 text-emerald-400" />}
            </button>
            <button
              type="button"
              onClick={() => setSubView('browse')}
              className="w-full px-4 py-3.5 text-left text-[15px] font-medium text-gray-100 active:bg-white/[0.06] cursor-pointer flex items-center justify-between"
            >
              <span>Просмотр каналов</span>
              <ChevronRight className="w-4 h-4 text-discord-gray-400" />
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
          </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
