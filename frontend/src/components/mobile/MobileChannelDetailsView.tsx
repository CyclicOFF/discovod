import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Bell,
  BellOff,
  Check,
  ChevronRight,
  FileText,
  Gamepad2,
  Hash,
  Lock,
  MessageSquare,
  Pin,
  Search,
  Settings,
  Trash2,
  UserPlus,
  Volume2,
  X
} from 'lucide-react';
import { api, resolveAssetUrl } from '../../lib/api';
import type { ServerRole, UserPublic } from '../../lib/api';
import { cn, formatMessageTimestamp } from '../../lib/utils';
import { hasServerPermission, useAppStore } from '../../store/useAppStore';
import type { Message } from '../../store/useAppStore';
import { StatusBadge } from '../common/StatusBadge';
import { StyledDisplayName } from '../common/StyledDisplayName';

interface MobileChannelDetailsViewProps {
  onClose: () => void;
}

type DetailsTab = 'members' | 'media' | 'pins' | 'threads';

export function MobileChannelDetailsView({ onClose }: MobileChannelDetailsViewProps) {
  const {
    activeServerId,
    activeChannelId,
    servers,
    users,
    currentUser,
    userActivities,
    messagesByChannel,
    mutedChannels,
    toggleMuteChannel,
    setProfileModalUserId,
    upsertServer
  } = useAppStore();

  const [tab, setTab] = useState<DetailsTab>('members');
  const [inviteCopied, setInviteCopied] = useState(false);
  const [pins, setPins] = useState<Message[]>([]);
  const [pinsLoading, setPinsLoading] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editTopic, setEditTopic] = useState('');
  const [editSlowmode, setEditSlowmode] = useState(0);
  const [editLimit, setEditLimit] = useState(0);
  const [editBusy, setEditBusy] = useState(false);
  const [editErr, setEditErr] = useState<string | null>(null);

  const server = servers.find((s) => s.id === activeServerId);
  const channel = server?.channels.find((c) => c.id === activeChannelId);
  const canManageChannels = Boolean(
    server && hasServerPermission(server, currentUser?.id, 'MANAGE_CHANNELS')
  );
  const isMuted = Boolean(channel && mutedChannels[channel.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (editOpen) setEditOpen(false);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editOpen, onClose]);

  useEffect(() => {
    if (tab !== 'pins' || !channel) return;
    let cancelled = false;
    setPinsLoading(true);
    api
      .getPinnedMessages(channel.id)
      .then((res) => {
        if (!cancelled) setPins(res.messages || []);
      })
      .catch(() => {
        if (!cancelled) setPins([]);
      })
      .finally(() => {
        if (!cancelled) setPinsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tab, channel]);

  const usersById = useMemo(() => {
    const map = new Map<string, UserPublic>();
    for (const u of users) map.set(u.id, u);
    if (currentUser && !map.has(currentUser.id)) map.set(currentUser.id, currentUser);
    return map;
  }, [users, currentUser]);

  const memberGroups = useMemo(() => {
    if (!server) return [];
    const sortedRoles = [...server.roles].sort((a, b) => b.position - a.position);
    type Entry = { user: UserPublic; color: string; highestHoistRole: ServerRole | null; nickname?: string | null };
    const entries: Entry[] = [];
    for (const m of server.members) {
      const u = usersById.get(m.userId);
      if (!u) continue;
      const roleSet = new Set(m.roleIds);
      const memberRoles = sortedRoles.filter((r) => roleSet.has(r.id));
      entries.push({
        user: u,
        color: memberRoles[0]?.color || '#e3e5e8',
        highestHoistRole: memberRoles.find((r) => r.hoist) || null,
        nickname: m.nickname || null
      });
    }

    const groups: Array<{ title: string; entries: Entry[] }> = [];
    const placed = new Set<string>();
    for (const role of sortedRoles) {
      if (!role.hoist) continue;
      const list = entries.filter(
        (e) =>
          e.user.status !== 'offline' &&
          e.user.status !== 'invisible' &&
          !placed.has(e.user.id) &&
          e.highestHoistRole?.id === role.id
      );
      if (list.length > 0) {
        for (const e of list) placed.add(e.user.id);
        groups.push({ title: role.name, entries: list });
      }
    }
    const onlineRest = entries.filter(
      (e) => e.user.status !== 'offline' && e.user.status !== 'invisible' && !placed.has(e.user.id)
    );
    if (onlineRest.length > 0) groups.push({ title: 'В сети', entries: onlineRest });
    const offline = entries.filter((e) => e.user.status === 'offline' || e.user.status === 'invisible');
    if (offline.length > 0) groups.push({ title: 'Не в сети', entries: offline });
    return groups;
  }, [server, usersById]);

  const channelMessages = channel ? messagesByChannel[channel.id] || [] : [];

  const { mediaItems, fileItems } = useMemo(() => {
    const media: Array<{ id: string; url: string; name: string; mime: string }> = [];
    const files: Array<{ id: string; url: string; name: string; size: number }> = [];
    for (const m of channelMessages) {
      if (m.type === 'divider') continue;
      for (const att of m.attachments || []) {
        const url = resolveAssetUrl(att.url) || att.url;
        if (att.mimeType?.startsWith('image/') || att.mimeType?.startsWith('video/')) {
          media.push({ id: att.id, url, name: att.name, mime: att.mimeType });
        } else {
          files.push({ id: att.id, url, name: att.name, size: att.size });
        }
      }
    }
    return { mediaItems: media.reverse(), fileItems: files.reverse() };
  }, [channelMessages]);

  const threadItems = useMemo(() => {
    const list: Array<{ msg: Message; count: number }> = [];
    for (const m of channelMessages) {
      if (m.type === 'divider') continue;
      const t = messagesByChannel[`thread:${m.id}`] || [];
      if (t.length > 0) list.push({ msg: m, count: t.length });
    }
    return list.reverse();
  }, [channelMessages, messagesByChannel]);

  if (!server || !channel) return null;

  const handleCopyInvite = async () => {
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

  return createPortal(
    <div className="fixed inset-0 z-[220] bg-[#16171d] flex flex-col md:hidden animate-drawer-right select-none">
      {/* Header */}
      <div className="pt-safe bg-[#16171d] flex-shrink-0">
        <div className="h-12 px-3 flex items-center justify-between">
          <button
            type="button"
            onClick={onClose}
            aria-label="Назад"
            className="p-2 -ml-1 rounded-full text-gray-200 active:bg-white/10 cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Поиск"
              onClick={onClose}
              className="p-2 rounded-full text-gray-200 active:bg-white/10 cursor-pointer"
            >
              <Search className="w-5 h-5" />
            </button>
            <button
              type="button"
              aria-label="Уведомления канала"
              onClick={() => toggleMuteChannel(channel.id)}
              className="p-2 rounded-full text-gray-200 active:bg-white/10 cursor-pointer"
            >
              {isMuted ? <BellOff className="w-5 h-5 text-red-400" /> : <Bell className="w-5 h-5" />}
            </button>
            {canManageChannels && (
              <button
                type="button"
                aria-label="Настройки канала"
                onClick={() => {
                  setEditErr(null);
                  setEditName(channel.name);
                  setEditTopic(channel.topic || '');
                  setEditSlowmode(channel.slowmodeSeconds || 0);
                  setEditLimit(channel.userLimit || 0);
                  setEditOpen(true);
                }}
                className="p-2 rounded-full text-gray-200 active:bg-white/10 cursor-pointer"
              >
                <Settings className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>

        {/* Channel identity */}
        <div className="px-4 pt-1 pb-3 flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#25262d] flex items-center justify-center text-gray-200 flex-shrink-0">
            {channel.type === 'voice' ? (
              <Volume2 className="w-6 h-6" />
            ) : channel.isPrivate ? (
              <Lock className="w-5 h-5" />
            ) : (
              <Hash className="w-6 h-6" />
            )}
          </div>
          <div className="min-w-0">
            <div className="text-[18px] font-bold text-white truncate leading-tight">{channel.name}</div>
            <div className="text-xs text-discord-gray-400 truncate mt-0.5">
              {channel.topic || (channel.type === 'voice' ? 'Голосовой канал' : 'Текстовый канал')}
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex items-center px-3 border-b border-white/[0.08] overflow-x-auto scrollbar-none gap-1">
          {(
            [
              { id: 'members', label: 'Участники' },
              { id: 'media', label: 'Медиаконтент' },
              { id: 'pins', label: 'Закреплённые' },
              { id: 'threads', label: 'Ветки' }
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={cn(
                'px-3 py-2.5 text-[13px] font-semibold whitespace-nowrap border-b-2 transition-colors cursor-pointer flex-shrink-0',
                tab === t.id
                  ? 'border-discord-blue text-white'
                  : 'border-transparent text-discord-gray-400'
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto px-4 py-4 pb-safe flex flex-col gap-4">
        {tab === 'members' && (
          <>
            <button
              type="button"
              onClick={handleCopyInvite}
              className="w-full rounded-2xl bg-[#23242b] active:bg-[#2b2d36] px-4 py-3.5 flex items-center justify-between text-white cursor-pointer"
            >
              <span className="flex items-center gap-3 font-semibold text-[15px]">
                {inviteCopied ? (
                  <Check className="w-5 h-5 text-emerald-400" />
                ) : (
                  <UserPlus className="w-5 h-5 text-gray-200" />
                )}
                {inviteCopied ? 'Ссылка скопирована' : 'Пригласить участников'}
              </span>
              <ChevronRight className="w-4 h-4 text-discord-gray-400" />
            </button>

            {memberGroups.map((group) => (
              <div key={group.title} className="flex flex-col gap-1.5">
                <div className="text-[12px] font-semibold text-discord-gray-400 px-1">
                  {group.title} — {group.entries.length}
                </div>
                <div className="rounded-2xl bg-[#23242b] overflow-hidden divide-y divide-white/[0.05]">
                  {group.entries.map((entry) => {
                    const u = entry.user;
                    const avatarSrc = resolveAssetUrl(u.avatarUrl);
                    const isOffline = u.status === 'offline' || u.status === 'invisible';
                    const act = userActivities[u.id];
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => setProfileModalUserId(u.id, 'about')}
                        className={cn(
                          'w-full flex items-center gap-3 px-3.5 py-2.5 text-left active:bg-white/[0.05] cursor-pointer',
                          isOffline && 'opacity-55'
                        )}
                      >
                        <div className="w-9 h-9 rounded-full bg-discord-blue relative flex-shrink-0 flex items-center justify-center text-white text-sm font-bold">
                          {avatarSrc ? (
                            <img src={avatarSrc} alt={u.displayName} className="w-full h-full object-cover rounded-full" />
                          ) : (
                            u.displayName.charAt(0).toUpperCase()
                          )}
                          <StatusBadge
                            status={u.status}
                            size={14}
                            cutoutColor="#23242b"
                            className="absolute -bottom-0.5 -right-0.5"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-[15px] font-semibold truncate leading-tight">
                            <StyledDisplayName
                              name={entry.nickname || u.displayName}
                              effect={isOffline ? null : u.nameEffect}
                              primaryColor={u.nameColorPrimary}
                              secondaryColor={u.nameColorSecondary}
                              fallbackColor={isOffline ? '#949ba4' : entry.color}
                            />
                          </div>
                          {!isOffline && act ? (
                            <div className="text-xs text-emerald-400 flex items-center gap-1 truncate mt-0.5">
                              <Gamepad2 className="w-3.5 h-3.5 flex-shrink-0" />
                              <span className="truncate">{act.name}</span>
                            </div>
                          ) : u.customStatus ? (
                            <div className="text-xs text-discord-gray-300 truncate mt-0.5">
                              {u.customStatus}
                            </div>
                          ) : null}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </>
        )}

        {tab === 'media' && (
          <div className="flex flex-col gap-4">
            {mediaItems.length === 0 && fileItems.length === 0 ? (
              <div className="text-sm text-discord-gray-400 text-center py-12">
                В этом канале пока нет медиа или файлов.
              </div>
            ) : (
              <>
                {mediaItems.length > 0 && (
                  <div className="grid grid-cols-3 gap-1.5">
                    {mediaItems.map((it) => (
                      <a
                        key={it.id}
                        href={it.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="aspect-square rounded-xl overflow-hidden bg-[#23242b]"
                      >
                        {it.mime.startsWith('video/') ? (
                          <video src={it.url} className="w-full h-full object-cover" />
                        ) : (
                          <img src={it.url} alt={it.name} className="w-full h-full object-cover" />
                        )}
                      </a>
                    ))}
                  </div>
                )}
                {fileItems.length > 0 && (
                  <div className="rounded-2xl bg-[#23242b] overflow-hidden divide-y divide-white/[0.05]">
                    {fileItems.map((f) => (
                      <a
                        key={f.id}
                        href={f.url}
                        download={f.name}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-3 px-4 py-3 text-left active:bg-white/[0.05]"
                      >
                        <FileText className="w-5 h-5 text-discord-blue flex-shrink-0" />
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-medium text-[#00a8fc] truncate">{f.name}</div>
                          <div className="text-[11px] text-discord-gray-400">{Math.max(1, Math.round(f.size / 1024))} КБ</div>
                        </div>
                      </a>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {tab === 'pins' && (
          <div className="flex flex-col gap-2.5">
            {pinsLoading ? (
              <div className="text-sm text-discord-gray-400 text-center py-12">Загрузка...</div>
            ) : pins.length === 0 ? (
              <div className="text-sm text-discord-gray-400 text-center py-12">
                В этом канале пока нет закреплённых сообщений.
              </div>
            ) : (
              pins.map((pm) => (
                <div key={pm.id} className="rounded-2xl bg-[#23242b] p-3.5 border border-white/[0.05]">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="font-semibold text-white text-sm flex items-center gap-1.5">
                      <Pin className="w-3.5 h-3.5 text-[#f0b232]" />
                      {pm.author?.name}
                    </span>
                    <span className="text-[11px] text-discord-gray-400">
                      {formatMessageTimestamp(pm.createdAt, pm.timestamp)}
                    </span>
                  </div>
                  <div className="text-sm text-gray-200 whitespace-pre-wrap break-words">{pm.content}</div>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'threads' && (
          <div className="flex flex-col gap-2.5">
            {threadItems.length === 0 ? (
              <div className="text-sm text-discord-gray-400 text-center py-12">
                В этом канале пока нет активных веток.
              </div>
            ) : (
              threadItems.map(({ msg, count }) => (
                <button
                  key={msg.id}
                  type="button"
                  onClick={onClose}
                  className="rounded-2xl bg-[#23242b] p-3.5 text-left border border-white/[0.05] active:bg-[#2b2d36] cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-sm font-semibold text-white truncate flex items-center gap-1.5">
                      <MessageSquare className="w-4 h-4 text-discord-blue flex-shrink-0" />
                      {msg.author?.name}
                    </span>
                    <span className="text-xs text-[#7aa2f7] font-medium flex-shrink-0">{count} ответов</span>
                  </div>
                  <div className="text-xs text-discord-gray-300 line-clamp-2 break-words">
                    {msg.content || 'Вложение'}
                  </div>
                </button>
              ))
            )}
          </div>
        )}
      </div>

      {/* Inline Edit Channel Modal */}
      {editOpen && (
        <div
          onClick={() => setEditOpen(false)}
          className="fixed inset-0 z-[330] bg-black/75 flex items-center justify-center p-4 animate-backdrop-in"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              if (!editName.trim() || editBusy) return;
              setEditBusy(true);
              setEditErr(null);
              try {
                const res = await api.updateChannel(server.id, channel.id, {
                  name: editName.trim(),
                  topic: editTopic.trim(),
                  slowmodeSeconds: channel.type === 'text' ? editSlowmode : 0,
                  userLimit: channel.type === 'voice' ? editLimit : 0
                });
                upsertServer(res.server);
                setEditOpen(false);
              } catch (err: any) {
                setEditErr(err?.message || 'Ошибка сохранения');
              } finally {
                setEditBusy(false);
              }
            }}
            className="w-full max-w-[360px] bg-[#1a1a1e] border border-white/[0.08] rounded-2xl p-5 shadow-2xl animate-modal-in flex flex-col gap-3.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">Настройки канала</h3>
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                className="w-8 h-8 rounded-full bg-white/10 text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {editErr && (
              <div className="text-xs text-red-300 bg-red-500/15 border border-red-500/35 rounded-lg px-3 py-2">
                {editErr}
              </div>
            )}
            <div>
              <label className="block text-[11px] font-bold uppercase text-discord-gray-400 mb-1">Название</label>
              <input
                type="text"
                required
                maxLength={40}
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[#111216] border border-white/[0.06] text-[16px] text-white outline-none focus:border-discord-blue"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase text-discord-gray-400 mb-1">Тема</label>
              <input
                type="text"
                maxLength={200}
                value={editTopic}
                onChange={(e) => setEditTopic(e.target.value)}
                placeholder="О чём этот канал..."
                className="w-full h-10 px-3 rounded-lg bg-[#111216] border border-white/[0.06] text-[16px] text-white outline-none focus:border-discord-blue"
              />
            </div>
            {channel.type === 'voice' ? (
              <div>
                <label className="block text-[11px] font-bold uppercase text-discord-gray-400 mb-1">Лимит участников</label>
                <input
                  type="number"
                  min={0}
                  max={99}
                  value={editLimit}
                  onChange={(e) => setEditLimit(Math.max(0, Math.min(99, Number(e.target.value) || 0)))}
                  className="w-full h-10 px-3 rounded-lg bg-[#111216] border border-white/[0.06] text-[16px] text-white outline-none focus:border-discord-blue"
                />
              </div>
            ) : (
              <div>
                <label className="block text-[11px] font-bold uppercase text-discord-gray-400 mb-1">Медленный режим</label>
                <select
                  value={editSlowmode}
                  onChange={(e) => setEditSlowmode(Number(e.target.value))}
                  className="w-full h-10 px-3 rounded-lg bg-[#111216] border border-white/[0.06] text-[16px] text-white outline-none focus:border-discord-blue"
                >
                  <option value={0}>Выключен</option>
                  <option value={5}>5 секунд</option>
                  <option value={10}>10 секунд</option>
                  <option value={30}>30 секунд</option>
                  <option value={60}>1 минута</option>
                  <option value={300}>5 минут</option>
                </select>
              </div>
            )}
            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={async () => {
                  if (!window.confirm(`Удалить канал «${channel.name}»?`)) return;
                  try {
                    const res = await api.deleteChannel(server.id, channel.id);
                    upsertServer(res.server);
                    setEditOpen(false);
                    onClose();
                  } catch (err: any) {
                    setEditErr(err?.message || 'Ошибка удаления');
                  }
                }}
                className="px-3 py-2 rounded-lg bg-red-500/15 text-red-400 text-xs font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Удалить
              </button>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setEditOpen(false)} className="px-3 py-2 rounded-lg text-sm text-gray-300 cursor-pointer">
                  Отмена
                </button>
                <button type="submit" disabled={editBusy || !editName.trim()} className="px-4 py-2 rounded-lg bg-discord-blue text-sm font-semibold text-white disabled:opacity-50 cursor-pointer">
                  {editBusy ? '...' : 'Сохранить'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>,
    document.body
  );
}
