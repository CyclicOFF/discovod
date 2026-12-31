import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, AtSign, Bell, Bookmark, CheckCheck, Hash, MessageSquare } from 'lucide-react';
import { api } from '../../lib/api';
import type { BookmarkedMessage } from '../../lib/api';
import { cn, formatMessageTimestamp } from '../../lib/utils';
import { useAppStore } from '../../store/useAppStore';

export function MobileNotificationsView() {
  const {
    servers,
    dms,
    users,
    currentUser,
    messagesByChannel,
    readStates,
    mutedChannels,
    setActiveServer,
    setActiveChannel,
    setActiveDm,
    setMobileTab,
    setMobileNavOpen,
    markChannelAsRead
  } = useAppStore();

  const [tab, setTab] = useState<'unread' | 'mentions' | 'bookmarks'>('unread');
  const [bookmarks, setBookmarks] = useState<BookmarkedMessage[]>([]);
  const [loadingBookmarks, setLoadingBookmarks] = useState(false);

  useEffect(() => {
    if (tab !== 'bookmarks') return;
    setLoadingBookmarks(true);
    api
      .getBookmarks()
      .then((res) => setBookmarks(res.bookmarks || []))
      .catch(() => {})
      .finally(() => setLoadingBookmarks(false));
  }, [tab]);

  const stats = useMemo(() => {
    const unread: Array<{ channelId: string; label: string; count: number; serverId?: string; isDm?: boolean }> = [];
    const mentions: Array<{
      id: string;
      channelId: string;
      label: string;
      author: string;
      content: string;
      timestamp: string;
      serverId?: string;
    }> = [];

    const myId = currentUser?.id;
    const uname = currentUser?.username?.toLowerCase();
    const userRegex = uname
      ? new RegExp(`@${uname.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![a-zA-Z0-9_.-])`, 'i')
      : null;

    const lookup = new Map<string, { label: string; serverId?: string; isDm?: boolean }>();
    for (const s of servers) {
      for (const ch of s.channels) {
        lookup.set(ch.id, { label: `${s.name} • #${ch.name}`, serverId: s.id });
      }
    }
    for (const d of dms) {
      const otherId = d.memberIds.find((id) => id !== myId);
      const other = users.find((u) => u.id === otherId) || d.members?.find((m) => m.id === otherId);
      lookup.set(d.id, {
        label: d.type === 'group' ? d.name || 'Группа' : other?.displayName || 'Личные сообщения',
        isDm: true
      });
    }

    for (const [channelId, msgs] of Object.entries(messagesByChannel)) {
      const meta = lookup.get(channelId);
      if (!meta) continue;
      const lastRead = readStates[channelId] || 0;
      let count = 0;

      for (const m of msgs) {
        if (m.type === 'divider' || m.authorId === myId) continue;
        if (!mutedChannels[channelId] && (m.createdAt || 0) > lastRead) {
          count++;
        }
        const isMention =
          (m.content && (/@(everyone|here)\b/i.test(m.content) || Boolean(userRegex?.test(m.content)))) ||
          (meta.isDm && (m.createdAt || 0) > lastRead);
        if (isMention) {
          mentions.push({
            id: m.id,
            channelId,
            label: meta.label,
            author: m.author?.name || 'Участник',
            content: m.content || 'Вложение',
            timestamp: formatMessageTimestamp(m.createdAt, m.timestamp),
            serverId: meta.serverId
          });
        }
      }

      if (count > 0) {
        unread.push({ channelId, label: meta.label, count, serverId: meta.serverId, isDm: meta.isDm });
      }
    }

    return { unread, mentions: mentions.slice(-40).reverse() };
  }, [servers, dms, users, currentUser?.id, currentUser?.username, messagesByChannel, readStates, mutedChannels]);

  const openTarget = (channelId: string, serverId?: string, isDm?: boolean) => {
    if (isDm || !serverId) {
      setActiveDm(channelId);
    } else {
      setActiveServer(serverId);
      setActiveChannel(channelId);
    }
    setMobileTab('home');
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-[var(--bg-primary)] overflow-hidden">
      <div className="pt-safe bg-[var(--bg-secondary)] flex-shrink-0">
      <div className="h-12 px-4 flex items-center justify-between border-b border-white/[0.06]">
        <div className="flex items-center gap-2 font-bold text-white">
          <button
            type="button"
            onClick={() => {
              setMobileTab('home');
              setMobileNavOpen(true);
            }}
            aria-label="Назад"
            className="p-1.5 -ml-1.5 rounded-full text-gray-200 active:bg-white/10 cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <Bell className="w-5 h-5 text-discord-blue" />
          <span>Уведомления</span>
        </div>
        {tab === 'unread' && stats.unread.length > 0 && (
          <button
            type="button"
            onClick={() => stats.unread.forEach((u) => markChannelAsRead(u.channelId))}
            className="flex items-center gap-1 text-xs text-[#00a8fc] font-medium cursor-pointer"
          >
            <CheckCheck className="w-4 h-4" />
            Прочитать все
          </button>
        )}
      </div>
      </div>

      <div className="px-3 py-2 flex items-center gap-1.5 border-b border-white/[0.06] bg-[var(--bg-secondary)] flex-shrink-0">
        {(
          [
            { id: 'unread', label: `Непрочитанные (${stats.unread.length})`, icon: MessageSquare },
            { id: 'mentions', label: `Упоминания (${stats.mentions.length})`, icon: AtSign },
            { id: 'bookmarks', label: 'Закладки', icon: Bookmark }
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={cn(
                'flex-1 flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap',
                tab === item.id ? 'bg-discord-blue text-white' : 'bg-[#1e1f22] text-discord-gray-400'
              )}
            >
              <Icon className="w-3.5 h-3.5 flex-shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </div>

      <div className="flex-1 overflow-y-auto p-3 pb-safe flex flex-col gap-2">
        {tab === 'unread' ? (
          stats.unread.length === 0 ? (
            <div className="text-center text-sm text-discord-gray-400 py-14">Всё прочитано!</div>
          ) : (
            stats.unread.map((item) => (
              <button
                key={item.channelId}
                type="button"
                onClick={() => openTarget(item.channelId, item.serverId, item.isDm)}
                className="w-full p-3.5 rounded-xl bg-[#232428] border border-white/[0.06] flex items-center justify-between gap-3 text-left active:bg-[#2e3038] cursor-pointer"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Hash className="w-4 h-4 text-discord-gray-400 flex-shrink-0" />
                  <span className="text-sm font-medium text-white truncate">{item.label}</span>
                </span>
                <span className="px-2 py-0.5 rounded-full bg-[#f23f43] text-xs font-bold text-white flex-shrink-0">
                  {item.count}
                </span>
              </button>
            ))
          )
        ) : tab === 'mentions' ? (
          stats.mentions.length === 0 ? (
            <div className="text-center text-sm text-discord-gray-400 py-14">Упоминаний пока нет.</div>
          ) : (
            stats.mentions.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => openTarget(m.channelId, m.serverId, !m.serverId)}
                className="w-full p-3.5 rounded-xl bg-[#232428] border border-white/[0.06] text-left active:bg-[#2e3038] cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-[11px] font-semibold text-[#99a5ff] truncate">{m.label}</span>
                  <span className="text-[10px] text-discord-gray-400 flex-shrink-0">{m.timestamp}</span>
                </div>
                <div className="text-xs font-semibold text-white mb-0.5">{m.author}</div>
                <div className="text-sm text-gray-200 line-clamp-2 break-words">{m.content}</div>
              </button>
            ))
          )
        ) : loadingBookmarks ? (
          <div className="text-center text-sm text-discord-gray-400 py-14">Загрузка...</div>
        ) : bookmarks.length === 0 ? (
          <div className="text-center text-sm text-discord-gray-400 py-14">Сохранённых сообщений пока нет.</div>
        ) : (
          bookmarks.map((bm) => (
            <button
              key={bm.message.id}
              type="button"
              onClick={() => openTarget(bm.channelId, bm.serverId || undefined, bm.isDm)}
              className="w-full p-3.5 rounded-xl bg-[#232428] border border-white/[0.06] text-left active:bg-[#2e3038] cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-[11px] font-semibold text-[#99a5ff] truncate">
                  {bm.isDm ? 'Личные сообщения' : `${bm.serverName || 'Сервер'} • #${bm.channelName}`}
                </span>
                <span className="text-[10px] text-discord-gray-400 flex-shrink-0">
                  {formatMessageTimestamp(bm.message.createdAt, bm.message.timestamp)}
                </span>
              </div>
              <div className="text-xs font-semibold text-white mb-0.5">{bm.message.author?.name}</div>
              <div className="text-sm text-gray-200 line-clamp-2 break-words">{bm.message.content || 'Вложение'}</div>
            </button>
          ))
        )}
      </div>
    </div>
  );
}
