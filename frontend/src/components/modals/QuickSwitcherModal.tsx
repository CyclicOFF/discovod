import { useEffect, useMemo, useRef, useState } from 'react';
import { Hash, Lock, MessageCircle, Search, Server, Volume2 } from 'lucide-react';
import { api, resolveAssetUrl } from '../../lib/api';
import { cn } from '../../lib/utils';
import { voiceManager } from '../../lib/webrtc';
import { useAppStore } from '../../store/useAppStore';

interface SwitcherItem {
  key: string;
  kind: 'channel' | 'voice' | 'server' | 'dm' | 'user';
  label: string;
  sublabel: string;
  isPrivate?: boolean;
  avatarUrl?: string | null;
  searchText: string;
  onSelect: () => Promise<void> | void;
}

export function QuickSwitcherModal() {
  const {
    isQuickSwitcherOpen,
    setQuickSwitcherOpen,
    servers,
    dms,
    users,
    currentUser,
    setActiveServer,
    setActiveChannel,
    setActiveDm,
    upsertDm
  } = useAppStore();

  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isQuickSwitcherOpen) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [isQuickSwitcherOpen]);

  const items = useMemo<SwitcherItem[]>(() => {
    if (!isQuickSwitcherOpen) return [];
    const list: SwitcherItem[] = [];

    // Servers
    for (const srv of servers) {
      list.push({
        key: `srv:${srv.id}`,
        kind: 'server',
        label: srv.name,
        sublabel: 'Сервер',
        avatarUrl: srv.iconUrl,
        searchText: srv.name.toLowerCase(),
        onSelect: () => setActiveServer(srv.id)
      });

      // Channels
      for (const ch of srv.channels) {
        list.push({
          key: `ch:${ch.id}`,
          kind: ch.type === 'voice' ? 'voice' : 'channel',
          label: ch.name,
          sublabel: srv.name,
          isPrivate: ch.isPrivate,
          searchText: `${ch.name} ${srv.name}`.toLowerCase(),
          onSelect: () => {
            setActiveServer(srv.id);
            setActiveChannel(ch.id);
            if (ch.type === 'voice') {
              voiceManager.joinChannel(ch.id);
            }
          }
        });
      }
    }

    // DMs
    for (const dm of dms) {
      const otherId = dm.type === 'direct' ? dm.memberIds.find((id) => id !== currentUser?.id) : undefined;
      const otherUser = otherId ? users.find((u) => u.id === otherId) : undefined;
      const otherFallback = otherId ? dm.members?.find((m) => m.id === otherId) : undefined;
      const label =
        dm.type === 'group'
          ? dm.name ||
            dm.memberIds
              .filter((id) => id !== currentUser?.id)
              .map((id) => users.find((u) => u.id === id)?.displayName || dm.members?.find((m) => m.id === id)?.displayName)
              .filter(Boolean)
              .join(', ') ||
            'Групповой чат'
          : otherUser?.displayName || otherFallback?.displayName || 'Личный чат';

      list.push({
        key: `dm:${dm.id}`,
        kind: 'dm',
        label,
        sublabel: dm.type === 'group' ? 'Групповой чат' : 'Личные сообщения',
        avatarUrl: otherUser?.avatarUrl ?? otherFallback?.avatarUrl,
        searchText: `${label} ${otherUser?.username || ''}`.toLowerCase(),
        onSelect: () => setActiveDm(dm.id)
      });
    }

    // Users (open DM)
    for (const u of users) {
      if (u.id === currentUser?.id) continue;
      list.push({
        key: `usr:${u.id}`,
        kind: 'user',
        label: u.displayName,
        sublabel: `@${u.username} — написать в ЛС`,
        avatarUrl: u.avatarUrl,
        searchText: `${u.displayName} ${u.username}`.toLowerCase(),
        onSelect: async () => {
          try {
            const { dm } = await api.openDirectDm(u.id);
            upsertDm(dm);
            setActiveDm(dm.id);
          } catch (err) {
            console.error('Quick switcher DM error:', err);
          }
        }
      });
    }

    return list;
  }, [isQuickSwitcherOpen, servers, dms, users, currentUser, setActiveServer, setActiveChannel, setActiveDm, upsertDm]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 14);
    return items.filter((item) => item.searchText.includes(q)).slice(0, 18);
  }, [items, query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  if (!isQuickSwitcherOpen) return null;

  const choose = async (item: SwitcherItem | undefined) => {
    if (!item) return;
    setQuickSwitcherOpen(false);
    await item.onSelect();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      setQuickSwitcherOpen(false);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(filtered[selectedIndex]);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[290] flex items-start justify-center pt-[14vh] px-4 bg-black/70 backdrop-blur-[2px] animate-backdrop-in"
      onClick={() => setQuickSwitcherOpen(false)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
        className="w-full max-w-[540px] bg-[#1a1b1f] rounded-xl shadow-[0_24px_64px_rgba(0,0,0,0.75)] border border-white/[0.08] overflow-hidden animate-modal-in"
      >
        <div className="flex items-center gap-2.5 px-4 py-3.5 border-b border-white/[0.06]">
          <Search className="w-5 h-5 text-discord-gray-400 flex-shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Куда перейдём? Поиск по серверам, каналам и людям..."
            className="flex-1 bg-transparent text-[15px] text-gray-100 placeholder-discord-gray-400 outline-none"
          />
          <kbd className="px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/[0.08] text-[10px] font-semibold text-discord-gray-300">
            ESC
          </kbd>
        </div>

        <div className="max-h-[340px] overflow-y-auto p-2 scrollbar-thin">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-sm text-discord-gray-400">
              Ничего не найдено по запросу «{query}»
            </div>
          ) : (
            filtered.map((item, idx) => {
              const avatarSrc = resolveAssetUrl(item.avatarUrl);
              return (
                <button
                  key={item.key}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => choose(item)}
                  className={cn(
                    'w-full flex items-center gap-3 px-3 py-2 rounded-lg text-left transition-colors cursor-pointer min-w-0',
                    idx === selectedIndex
                      ? 'bg-discord-blue/90 text-white'
                      : 'text-discord-gray-300 hover:bg-white/[0.06]'
                  )}
                >
                  <div className="w-7 h-7 rounded-md bg-white/[0.06] flex items-center justify-center flex-shrink-0 overflow-hidden">
                    {avatarSrc && (item.kind === 'server' || item.kind === 'dm' || item.kind === 'user') ? (
                      <img src={avatarSrc} alt={item.label} className="w-full h-full object-cover" />
                    ) : item.kind === 'channel' ? (
                      item.isPrivate ? <Lock className="w-4 h-4" /> : <Hash className="w-4 h-4" />
                    ) : item.kind === 'voice' ? (
                      <Volume2 className="w-4 h-4" />
                    ) : item.kind === 'server' ? (
                      <Server className="w-4 h-4" />
                    ) : (
                      <MessageCircle className="w-4 h-4" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium truncate">{item.label}</div>
                  </div>
                  <span
                    className={cn(
                      'text-xs truncate max-w-[180px] flex-shrink-0',
                      idx === selectedIndex ? 'text-white/80' : 'text-discord-gray-400'
                    )}
                  >
                    {item.sublabel}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 bg-[#15161a] border-t border-white/[0.06] flex items-center justify-between text-[11px] text-discord-gray-400">
          <span>↑↓ для выбора • Enter для перехода</span>
          <span>Ctrl+K</span>
        </div>
      </div>
    </div>
  );
}
