import { useState } from 'react';
import { Menu, MessageCircle, Search, Users } from 'lucide-react';
import { api, resolveAssetUrl } from '../../lib/api';
import type { UserPublic } from '../../lib/api';
import { cn } from '../../lib/utils';
import { useAppStore } from '../../store/useAppStore';
import { STATUS_LABELS, StatusBadge } from '../common/StatusBadge';

export function HomeUsersView() {
  const { users, currentUser, upsertDm, setActiveDm, setUserPopout, setMobileNavOpen } = useAppStore();
  const [filter, setFilter] = useState<'online' | 'all'>('online');
  const [search, setSearch] = useState('');

  const others = users.filter((u) => u.id !== currentUser?.id);
  const filtered = others
    .filter((u) => (filter === 'online' ? u.status !== 'offline' && u.status !== 'invisible' : true))
    .filter((u) => {
      const q = search.trim().toLowerCase();
      if (!q) return true;
      return u.displayName.toLowerCase().includes(q) || u.username.toLowerCase().includes(q);
    });

  const handleMessageUser = async (user: UserPublic) => {
    try {
      const { dm } = await api.openDirectDm(user.id);
      upsertDm(dm);
      setActiveDm(dm.id);
    } catch (err) {
      console.error('Failed to open DM:', err);
    }
  };

  return (
    <div className="flex-1 flex flex-col bg-discord-gray-600 min-w-0">
      {/* Header */}
      <div className="h-12 border-b border-white/[0.06] flex items-center px-3 md:px-4 gap-3 flex-shrink-0">
        <button
          type="button"
          onClick={() => setMobileNavOpen(true)}
          aria-label="Открыть меню"
          className="md:hidden text-discord-gray-300 hover:text-white cursor-pointer flex-shrink-0 p-1"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="flex items-center gap-2 font-bold text-white pr-3 border-r border-white/[0.08] flex-shrink-0">
          <Users className="w-5 h-5 text-discord-gray-400" />
          <span className="hidden sm:inline">Пользователи</span>
        </div>
        <button
          type="button"
          onClick={() => setFilter('online')}
          className={cn(
            'px-2.5 py-1 rounded text-sm font-medium cursor-pointer transition-colors',
            filter === 'online' ? 'bg-discord-gray-500/60 text-white' : 'text-discord-gray-400 hover:bg-discord-gray-500/30 hover:text-gray-200'
          )}
        >
          В сети
        </button>
        <button
          type="button"
          onClick={() => setFilter('all')}
          className={cn(
            'px-2.5 py-1 rounded text-sm font-medium cursor-pointer transition-colors',
            filter === 'all' ? 'bg-discord-gray-500/60 text-white' : 'text-discord-gray-400 hover:bg-discord-gray-500/30 hover:text-gray-200'
          )}
        >
          Все
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-6 scrollbar-thin">
        <div className="max-w-3xl">
          <div className="relative mb-5">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Поиск пользователей..."
              className="w-full h-9 pl-3 pr-9 rounded bg-[#1e1f22] text-sm text-gray-200 placeholder-discord-gray-400 outline-none focus:ring-2 focus:ring-discord-blue/50"
            />
            <Search className="w-4 h-4 text-discord-gray-400 absolute right-3 top-2.5" />
          </div>

          <div className="text-xs font-bold uppercase text-discord-gray-400 mb-3">
            {filter === 'online' ? 'В сети' : 'Все пользователи'} — {filtered.length}
          </div>

          {filtered.length === 0 ? (
            <div className="text-sm text-discord-gray-400 py-8 text-center">
              Пользователи не найдены.
            </div>
          ) : (
            <div className="divide-y divide-discord-gray-500/30 border-t border-discord-gray-500/30">
              {filtered.map((user) => {
                const avatarSrc = resolveAssetUrl(user.avatarUrl);
                return (
                  <div
                    key={user.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      setUserPopout({
                        rect: e.currentTarget.getBoundingClientRect(),
                        member: user,
                        position: 'right',
                        isSelf: false
                      });
                    }}
                    className="flex items-center justify-between py-3 px-2 hover:bg-discord-gray-500/30 rounded-md cursor-pointer transition-colors group"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-full bg-discord-blue relative flex-shrink-0 flex items-center justify-center text-white font-bold text-sm">
                        {avatarSrc ? (
                          <img src={avatarSrc} alt={user.displayName} className="w-full h-full object-cover rounded-full" />
                        ) : (
                          user.displayName.charAt(0).toUpperCase()
                        )}
                        <StatusBadge
                          status={user.status}
                          size={15}
                          cutoutColor="#313338"
                          className="absolute -bottom-0.5 -right-0.5"
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-white text-sm truncate">{user.displayName}</span>
                          <span className="text-xs text-discord-gray-400">@{user.username}</span>
                        </div>
                        <div className="text-xs text-discord-gray-400 truncate">
                          {user.customStatus || STATUS_LABELS[user.status] || 'Не в сети'}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleMessageUser(user);
                      }}
                      title="Написать сообщение"
                      className="w-9 h-9 rounded-full bg-[#2b2d31] hover:bg-[#1e1f22] text-gray-300 hover:text-white flex items-center justify-center cursor-pointer transition-colors flex-shrink-0"
                    >
                      <MessageCircle className="w-4 h-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
