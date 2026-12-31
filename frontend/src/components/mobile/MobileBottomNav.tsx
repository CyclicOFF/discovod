import { useMemo } from 'react';
import { Bell, Home } from 'lucide-react';
import { resolveAssetUrl } from '../../lib/api';
import { cn } from '../../lib/utils';
import { useAppStore } from '../../store/useAppStore';
import { StatusBadge } from '../common/StatusBadge';

export function MobileBottomNav() {
  const {
    mobileTab,
    setMobileTab,
    currentUser,
    servers,
    dms,
    messagesByChannel,
    readStates,
    mutedChannels
  } = useAppStore();

  const unreadTotal = useMemo(() => {
    let total = 0;
    const myId = currentUser?.id;
    const channelIds = new Set<string>();
    for (const s of servers) {
      for (const ch of s.channels) {
        if (ch.type === 'text') channelIds.add(ch.id);
      }
    }
    for (const d of dms) {
      channelIds.add(d.id);
    }
    for (const chId of channelIds) {
      if (mutedChannels[chId]) continue;
      const msgs = messagesByChannel[chId];
      if (!msgs || msgs.length === 0) continue;
      const lastRead = readStates[chId] || 0;
      for (const m of msgs) {
        if (m.type !== 'divider' && m.authorId !== myId && (m.createdAt || 0) > lastRead) {
          total++;
        }
      }
    }
    return total;
  }, [servers, dms, messagesByChannel, readStates, mutedChannels, currentUser?.id]);

  const avatarSrc = resolveAssetUrl(currentUser?.avatarUrl);

  return (
    <nav className="md:hidden bg-[#18191d] border-t border-white/[0.08] flex items-stretch justify-around pb-safe flex-shrink-0 z-[120]">
      <button
        type="button"
        onClick={() => setMobileTab('home')}
        className={cn(
          'flex-1 flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium cursor-pointer transition-colors relative',
          mobileTab === 'home' ? 'text-white' : 'text-discord-gray-400'
        )}
      >
        <div className="relative">
          <Home className={cn('w-5 h-5', mobileTab === 'home' && 'text-discord-blue')} />
          {unreadTotal > 0 && (
            <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#f23f43] text-[10px] font-bold text-white flex items-center justify-center leading-none">
              {unreadTotal > 99 ? '99+' : unreadTotal}
            </span>
          )}
        </div>
        <span>Главная</span>
      </button>

      <button
        type="button"
        onClick={() => setMobileTab('notifications')}
        className={cn(
          'flex-1 flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium cursor-pointer transition-colors',
          mobileTab === 'notifications' ? 'text-white' : 'text-discord-gray-400'
        )}
      >
        <Bell className={cn('w-5 h-5', mobileTab === 'notifications' && 'text-discord-blue')} />
        <span>Уведомления</span>
      </button>

      <button
        type="button"
        onClick={() => setMobileTab('you')}
        className={cn(
          'flex-1 flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium cursor-pointer transition-colors',
          mobileTab === 'you' ? 'text-white' : 'text-discord-gray-400'
        )}
      >
        <div className="relative">
          <div
            className={cn(
              'w-6 h-6 rounded-full bg-discord-blue flex items-center justify-center text-[11px] font-bold text-white overflow-hidden',
              mobileTab === 'you' && 'ring-2 ring-discord-blue ring-offset-1 ring-offset-[#18191d]'
            )}
          >
            {avatarSrc ? (
              <img src={avatarSrc} alt={currentUser?.displayName || 'Вы'} className="w-full h-full object-cover" />
            ) : (
              (currentUser?.displayName || 'Я').charAt(0).toUpperCase()
            )}
          </div>
          <StatusBadge
            status={currentUser?.status || 'online'}
            size={10}
            cutoutColor="#18191d"
            className="absolute -bottom-0.5 -right-0.5"
          />
        </div>
        <span>Вы</span>
      </button>
    </nav>
  );
}
