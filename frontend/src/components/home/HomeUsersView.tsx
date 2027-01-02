import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Ban,
  Check,
  Copy,
  Gamepad2,
  MessageCircle,
  MoreVertical,
  Music,
  PhoneCall,
  Search,
  User as UserIcon,
  UserPlus,
  Users,
  Volume2,
  X
} from 'lucide-react';
import { api, resolveAssetUrl } from '../../lib/api';
import type { UserPublic } from '../../lib/api';
import { cn } from '../../lib/utils';
import { voiceManager } from '../../lib/webrtc';
import { useAppStore } from '../../store/useAppStore';
import { STATUS_LABELS, StatusBadge } from '../common/StatusBadge';
import { StyledDisplayName } from '../common/StyledDisplayName';

export function HomeUsersView() {
  const {
    users,
    currentUser,
    servers,
    voiceStates,
    userActivities,
    upsertDm,
    setActiveDm,
    setActiveServer,
    setUserPopout,
    setProfileModalUserId,
    setMobileNavOpen,
    relationships,
    setRelationship
  } = useAppStore();

  const [filter, setFilter] = useState<'online' | 'all' | 'pending' | 'blocked' | 'add'>('online');
  const [search, setSearch] = useState('');
  const [addUsername, setAddUsername] = useState('');
  const [addStatus, setAddStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [addBusy, setAddBusy] = useState(false);
  const [actionMenu, setActionMenu] = useState<{
    x: number;
    y: number;
    user: UserPublic;
    rect: DOMRect;
  } | null>(null);

  useEffect(() => {
    if (!actionMenu) return;
    const close = () => setActionMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('click', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [actionMenu]);

  const usersById = new Map<string, UserPublic>();
  for (const u of users) usersById.set(u.id, u);
  if (currentUser) usersById.set(currentUser.id, currentUser);

  const voiceUserIds = new Set<string>();
  for (const participants of Object.values(voiceStates)) {
    for (const vp of participants) {
      voiceUserIds.add(vp.userId);
    }
  }

  const others = users.filter((u) => u.id !== currentUser?.id);
  const pendingInCount = others.filter((u) => relationships[u.id]?.status === 'pending_in').length;
  const filtered = others
    .filter((u) => {
      const rel = relationships[u.id]?.status;
      if (filter === 'online') return rel === 'friend' && u.status !== 'offline' && u.status !== 'invisible';
      if (filter === 'all') return rel === 'friend';
      if (filter === 'pending') return rel === 'pending_in' || rel === 'pending_out';
      if (filter === 'blocked') return rel === 'blocked';
      return false;
    })
    .filter((u) => {
      const q = search.trim().toLowerCase();
      if (!q) return true;
      return u.displayName.toLowerCase().includes(q) || u.username.toLowerCase().includes(q);
    });

  const handleSendFriendRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = addUsername.trim().replace(/^@/, '');
    if (!clean) return;
    setAddBusy(true);
    setAddStatus(null);
    try {
      const res = await api.sendFriendRequest({ username: clean });
      if (res.relationship) {
        setRelationship(res.relationship.userId, res.relationship);
      }
      setAddUsername('');
      setAddStatus({
        type: 'ok',
        text: res.autoAccepted
          ? `Вы и @${clean} теперь друзья!`
          : `Запрос в друзья отправлен пользователю @${clean}.`
      });
    } catch (err) {
      setAddStatus({
        type: 'err',
        text: err instanceof Error ? err.message : 'Не удалось отправить запрос.'
      });
    } finally {
      setAddBusy(false);
    }
  };

  // Build active server voice room cards for the "Активные контакты" panel
  const activeVoiceCards: Array<{
    serverId: string;
    serverName: string;
    serverIcon: string | null;
    channelId: string;
    channelName: string;
    participants: UserPublic[];
  }> = [];
  const voiceActivityUserIds = new Set<string>();

  for (const server of servers) {
    for (const ch of server.channels) {
      if (ch.type !== 'voice') continue;
      const vps = voiceStates[ch.id] || [];
      if (vps.length === 0) continue;
      const participants = vps
        .map((vp) => usersById.get(vp.userId))
        .filter((u): u is UserPublic => Boolean(u));
      if (participants.length === 0) continue;
      for (const p of participants) voiceActivityUserIds.add(p.id);
      activeVoiceCards.push({
        serverId: server.id,
        serverName: server.name,
        serverIcon: server.iconUrl,
        channelId: ch.id,
        channelName: ch.name,
        participants
      });
    }
  }

  const gameActivityUsers = others.filter(
    (u) =>
      u.status !== 'offline' &&
      u.status !== 'invisible' &&
      !voiceActivityUserIds.has(u.id) &&
      Boolean(userActivities[u.id]?.name)
  );

  const statusActivityUsers = others.filter(
    (u) =>
      u.status !== 'offline' &&
      u.status !== 'invisible' &&
      !voiceActivityUserIds.has(u.id) &&
      !userActivities[u.id]?.name &&
      Boolean(u.customStatus?.trim())
  );

  const handleMessageUser = async (user: UserPublic) => {
    try {
      const { dm } = await api.openDirectDm(user.id);
      upsertDm(dm);
      setActiveDm(dm.id);
    } catch (err) {
      console.error('Failed to open DM:', err);
    }
  };

  const handleCallUser = async (user: UserPublic) => {
    try {
      const { dm } = await api.openDirectDm(user.id);
      upsertDm(dm);
      setActiveDm(dm.id);
      voiceManager.joinChannel(dm.id);
    } catch (err) {
      console.error('Failed to start DM call:', err);
    }
  };

  const openActionMenu = (
    e: React.MouseEvent<HTMLElement>,
    user: UserPublic,
    rowRect?: DOMRect
  ) => {
    e.stopPropagation();
    const btnRect = rowRect || e.currentTarget.getBoundingClientRect();
    const menuW = 200;
    const menuH = 172;
    const x = Math.max(12, Math.min(e.clientX, window.innerWidth - menuW - 12));
    const y = Math.max(12, Math.min(e.clientY, window.innerHeight - menuH - 12));
    setActionMenu({ x, y, user, rect: btnRect });
  };

  return (
    <div className="flex-1 flex flex-col bg-discord-gray-600 min-w-0">
      {/* Header */}
      <div className="pt-safe md:pt-0 bg-[var(--bg-primary)] border-b border-white/[0.06] flex-shrink-0">
      <div className="h-12 flex items-center px-3 md:px-4 gap-2 md:gap-3">
        <button
          type="button"
          onClick={() => setMobileNavOpen(true)}
          aria-label="Назад к списку чатов"
          className="md:hidden text-gray-200 hover:text-white active:bg-white/10 rounded-full cursor-pointer flex-shrink-0 p-1.5"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>

        <div className="hidden sm:flex items-center gap-2 font-bold text-white pr-3 border-r border-white/[0.08] flex-shrink-0">
          <Users className="w-5 h-5 text-discord-gray-400" />
          <span>Друзья</span>
        </div>

        <div className="flex items-center gap-1.5 md:gap-2 min-w-0 flex-1 overflow-x-auto scrollbar-none">
          {(
            [
              { id: 'online', label: 'В сети' },
              { id: 'all', label: 'Все' },
              { id: 'pending', label: 'Ожидание', badge: pendingInCount },
              { id: 'blocked', label: 'Заблокированные' }
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setFilter(t.id)}
              className={cn(
                'px-2.5 py-1 rounded text-sm font-medium cursor-pointer transition-colors whitespace-nowrap flex-shrink-0 flex items-center gap-1.5',
                filter === t.id
                  ? 'bg-[var(--bg-modifier-selected)] text-white'
                  : 'text-discord-gray-400 hover:bg-white/[0.06] hover:text-gray-200'
              )}
            >
              <span>{t.label}</span>
              {'badge' in t && t.badge > 0 && (
                <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#f23f43] text-[10px] font-bold text-white flex items-center justify-center">
                  {t.badge}
                </span>
              )}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setFilter('add');
              setAddStatus(null);
            }}
            className={cn(
              'ml-auto md:ml-1 px-3 py-1 rounded text-sm font-semibold cursor-pointer transition-colors whitespace-nowrap flex-shrink-0',
              filter === 'add'
                ? 'bg-emerald-600/25 text-emerald-400 border border-emerald-500/40'
                : 'bg-emerald-600 hover:bg-emerald-500 text-white'
            )}
          >
            Добавить в друзья
          </button>
        </div>
      </div>
      </div>

      {/* 2-Column Body */}
      <div className="flex-1 flex min-h-0">
        {/* Left: Users list */}
        <div className="flex-1 flex flex-col min-w-0 overflow-y-auto px-4 md:px-6 py-4 pb-safe scrollbar-thin">
          {/* Search bar */}
          <div className="relative mb-5">
            <Search className="w-4 h-4 text-discord-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Поиск"
              className="w-full h-9 pl-9 pr-9 rounded-[6px] bg-[#1e1f22] text-[16px] md:text-sm text-gray-200 placeholder-discord-gray-400 outline-none border border-white/[0.04] focus:border-discord-blue/70 transition-colors"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                title="Очистить"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-discord-gray-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {filter === 'add' ? (
            <div className="max-w-lg py-2">
              <h2 className="text-lg font-bold text-white mb-1">Добавить в друзья</h2>
              <p className="text-sm text-discord-gray-400 mb-4">
                Вы можете добавить друга по его имени пользователя (@username).
              </p>
              <form
                onSubmit={handleSendFriendRequest}
                className="flex items-center gap-2 p-1.5 pl-3.5 rounded-xl bg-[#1e1f22] border border-white/[0.08] focus-within:border-discord-blue"
              >
                <input
                  type="text"
                  value={addUsername}
                  onChange={(e) => setAddUsername(e.target.value)}
                  placeholder="Введите имя пользователя..."
                  className="flex-1 bg-transparent text-[16px] md:text-sm text-white placeholder-discord-gray-400 outline-none min-w-0"
                />
                <button
                  type="submit"
                  disabled={addBusy || !addUsername.trim()}
                  className="px-4 py-2 rounded-lg bg-discord-blue hover:bg-discord-blue-hover disabled:opacity-50 text-xs font-semibold text-white cursor-pointer flex-shrink-0"
                >
                  {addBusy ? '...' : 'Отправить запрос'}
                </button>
              </form>
              {addStatus && (
                <div
                  className={cn(
                    'mt-3 px-3 py-2 rounded-lg text-sm border',
                    addStatus.type === 'ok'
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                      : 'bg-red-500/15 border-red-500/40 text-red-300'
                  )}
                >
                  {addStatus.text}
                </div>
              )}

              <div className="mt-8">
                <div className="text-xs font-bold uppercase text-discord-gray-400 mb-3">
                  Все пользователи в Дисководе
                </div>
                <div className="flex flex-col gap-1.5">
                  {others.slice(0, 20).map((u) => {
                    const rel = relationships[u.id]?.status;
                    return (
                      <div
                        key={u.id}
                        className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-[#232428]/70 border border-white/[0.05]"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-white truncate">{u.displayName}</div>
                          <div className="text-xs text-discord-gray-400 truncate">@{u.username}</div>
                        </div>
                        {rel === 'friend' ? (
                          <span className="text-xs text-emerald-400 font-medium">В друзьях</span>
                        ) : rel === 'pending_out' ? (
                          <span className="text-xs text-discord-gray-400">Запрос отправлен</span>
                        ) : rel === 'pending_in' ? (
                          <button
                            type="button"
                            onClick={() => api.acceptFriendRequest(u.id).then((r) => r.relationship && setRelationship(u.id, r.relationship)).catch(() => {})}
                            className="px-2.5 py-1 rounded bg-emerald-600 text-xs font-semibold text-white cursor-pointer"
                          >
                            Принять
                          </button>
                        ) : rel === 'blocked' ? (
                          <span className="text-xs text-red-400">Заблокирован</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => api.sendFriendRequest({ userId: u.id }).then((r) => r.relationship && setRelationship(u.id, r.relationship)).catch(() => {})}
                            className="px-2.5 py-1 rounded bg-discord-blue text-xs font-semibold text-white flex items-center gap-1 cursor-pointer"
                          >
                            <UserPlus className="w-3.5 h-3.5" />
                            Добавить
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
          <>
          <div className="text-xs font-bold uppercase text-discord-gray-400 mb-3 tracking-wide">
            {filter === 'online'
              ? 'В сети'
              : filter === 'all'
                ? 'Все друзья'
                : filter === 'pending'
                  ? 'Ожидающие запросы'
                  : 'Заблокированные'}{' '}
            — {filtered.length}
          </div>

          {filtered.length === 0 ? (
            <div className="text-sm text-discord-gray-400 py-12 text-center">
              {filter === 'online'
                ? 'Сейчас никого из друзей нет в сети.'
                : filter === 'all'
                  ? 'Список друзей пуст — нажмите «Добавить в друзья».'
                  : filter === 'pending'
                    ? 'Нет входящих или исходящих заявок.'
                    : 'Нет заблокированных пользователей.'}
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06] border-t border-white/[0.06]">
              {filtered.map((user) => {
                const avatarSrc = resolveAssetUrl(user.avatarUrl);
                const isOnline = user.status !== 'offline' && user.status !== 'invisible';
                const inVoice = voiceUserIds.has(user.id);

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
                    onContextMenu={(e) => {
                      e.preventDefault();
                      openActionMenu(e, user, e.currentTarget.getBoundingClientRect());
                    }}
                    className="flex items-center justify-between py-2.5 px-2.5 -mx-2.5 hover:bg-white/[0.05] rounded-lg cursor-pointer transition-colors group"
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
                          cutoutColor="var(--bg-primary)"
                          className="absolute -bottom-0.5 -right-0.5"
                        />
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-white text-[15px] truncate">
                            {isOnline ? (
                              <StyledDisplayName
                                name={user.displayName}
                                effect={user.nameEffect}
                                primaryColor={user.nameColorPrimary}
                                secondaryColor={user.nameColorSecondary}
                              />
                            ) : (
                              user.displayName
                            )}
                          </span>
                          <span className="text-xs text-discord-gray-400 opacity-0 group-hover:opacity-100 transition-opacity truncate">
                            {user.username}
                          </span>
                        </div>

                        {inVoice ? (
                          <div className="text-xs text-emerald-400 flex items-center gap-1 truncate">
                            <Volume2 className="w-3.5 h-3.5 flex-shrink-0" />
                            <span>В голосовом чате</span>
                          </div>
                        ) : isOnline && userActivities[user.id]?.name ? (
                          <div
                            className={cn(
                              'text-xs flex items-center gap-1 truncate',
                              userActivities[user.id]?.type === 'listening'
                                ? 'text-emerald-300'
                                : 'text-indigo-300'
                            )}
                          >
                            {userActivities[user.id]?.type === 'listening' ? (
                              <Music className="w-3.5 h-3.5 flex-shrink-0" />
                            ) : (
                              <Gamepad2 className="w-3.5 h-3.5 flex-shrink-0" />
                            )}
                            <span className="truncate">
                              {userActivities[user.id]?.type === 'listening' ? 'Слушает ' : 'Играет в '}
                              {userActivities[user.id].name}
                            </span>
                          </div>
                        ) : (
                          <div className="text-xs text-discord-gray-400 truncate">
                            {user.customStatus || STATUS_LABELS[user.status] || 'Не в сети'}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-shrink-0 ml-2">
                      {filter === 'pending' ? (
                        <>
                          {relationships[user.id]?.status === 'pending_in' && (
                            <button
                              type="button"
                              title="Принять заявку"
                              onClick={(e) => {
                                e.stopPropagation();
                                api.acceptFriendRequest(user.id).then((r) => r.relationship && setRelationship(user.id, r.relationship)).catch(() => {});
                              }}
                              className="w-9 h-9 rounded-full bg-[#1e1f22] hover:bg-emerald-600 text-emerald-400 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                            >
                              <Check className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            title={relationships[user.id]?.status === 'pending_in' ? 'Отклонить' : 'Отменить'}
                            onClick={(e) => {
                              e.stopPropagation();
                              api.removeRelationship(user.id).then(() => setRelationship(user.id, null)).catch(() => {});
                            }}
                            className="w-9 h-9 rounded-full bg-[#1e1f22] hover:bg-red-600 text-red-400 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </>
                      ) : filter === 'blocked' ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            api.unblockUser(user.id).then(() => setRelationship(user.id, null)).catch(() => {});
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[#1e1f22] hover:bg-white/10 text-xs font-semibold text-gray-200 cursor-pointer flex items-center gap-1"
                        >
                          <Ban className="w-3.5 h-3.5 text-red-400" />
                          Разблокировать
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleMessageUser(user);
                            }}
                            title="Сообщение"
                            className="w-9 h-9 rounded-full bg-[var(--bg-secondary)] group-hover:bg-[var(--bg-tertiary)] text-gray-300 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                          >
                            <MessageCircle className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              const row = e.currentTarget.closest('.group')?.getBoundingClientRect();
                              openActionMenu(e, user, row);
                            }}
                            title="Ещё"
                            className="w-9 h-9 rounded-full bg-[var(--bg-secondary)] group-hover:bg-[var(--bg-tertiary)] text-gray-300 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                          >
                            <MoreVertical className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          </>
          )}
        </div>

        {/* Right: Active Now ("Активные контакты") */}
        <aside className="hidden xl:flex w-[340px] flex-shrink-0 border-l border-[var(--border-subtle)] flex-col p-4 overflow-y-auto scrollbar-thin">
          <h3 className="text-[19px] font-bold text-white mb-4">Активные контакты</h3>

          {activeVoiceCards.length === 0 && gameActivityUsers.length === 0 && statusActivityUsers.length === 0 ? (
            <div className="rounded-xl bg-[var(--bg-secondary)]/60 border border-[var(--border-subtle)] p-5 text-center">
              <div className="text-sm font-semibold text-white mb-1">Здесь пока тихо...</div>
              <p className="text-xs text-discord-gray-400 leading-relaxed">
                Когда кто-то зайдёт в голосовой канал или обновит свой статус, активность появится здесь.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {activeVoiceCards.map((card) => {
                const lead = card.participants[0];
                const leadAvatar = resolveAssetUrl(lead.avatarUrl);
                const serverIconSrc = resolveAssetUrl(card.serverIcon);
                const titleNames =
                  card.participants.length === 1
                    ? lead.displayName
                    : card.participants.length === 2
                      ? `${card.participants[0].displayName}, ${card.participants[1].displayName}`
                      : `${card.participants[0].displayName}, ${card.participants[1].displayName} и ещё ${card.participants.length - 2}`;

                return (
                  <div
                    key={card.channelId}
                    className="rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] p-3.5 flex flex-col gap-3"
                  >
                    <div
                      onClick={(e) => {
                        e.stopPropagation();
                        setUserPopout({
                          rect: e.currentTarget.getBoundingClientRect(),
                          member: lead,
                          position: 'left',
                          isSelf: lead.id === currentUser?.id
                        });
                      }}
                      className="flex items-center gap-2.5 cursor-pointer group"
                    >
                      <div className="w-8 h-8 rounded-full bg-discord-blue relative flex-shrink-0 flex items-center justify-center text-white text-xs font-bold">
                        {leadAvatar ? (
                          <img src={leadAvatar} alt={lead.displayName} className="w-full h-full object-cover rounded-full" />
                        ) : (
                          lead.displayName.charAt(0).toUpperCase()
                        )}
                        <StatusBadge
                          status={lead.status}
                          size={13}
                          cutoutColor="var(--bg-secondary)"
                          className="absolute -bottom-0.5 -right-0.5"
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-white truncate group-hover:underline">
                          {titleNames}
                        </div>
                        <div className="text-xs text-discord-gray-400 truncate">В голосовом канале</div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setActiveServer(card.serverId);
                        voiceManager.joinChannel(card.channelId);
                      }}
                      title="Присоединиться к голосовому каналу"
                      className="w-full rounded-lg bg-[var(--bg-tertiary)] hover:bg-black/40 border border-white/[0.04] px-3 py-2.5 flex items-center justify-between gap-2.5 text-left cursor-pointer transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-7 h-7 rounded-lg bg-discord-blue flex-shrink-0 overflow-hidden flex items-center justify-center text-white text-xs font-bold">
                          {serverIconSrc ? (
                            <img src={serverIconSrc} alt={card.serverName} className="w-full h-full object-cover" />
                          ) : (
                            card.serverName.charAt(0).toUpperCase()
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-[13px] font-semibold text-white truncate leading-tight">
                            {card.serverName}
                          </div>
                          <div className="text-xs text-discord-gray-400 flex items-center gap-1 truncate leading-tight mt-0.5">
                            <Volume2 className="w-3 h-3 flex-shrink-0" />
                            <span className="truncate">{card.channelName}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center -space-x-1.5 flex-shrink-0">
                        {card.participants.slice(0, 3).map((p) => {
                          const pAvatar = resolveAssetUrl(p.avatarUrl);
                          return (
                            <div
                              key={p.id}
                              className="w-6 h-6 rounded-full bg-discord-blue border-2 border-[var(--bg-tertiary)] overflow-hidden flex items-center justify-center text-[10px] font-bold text-white"
                            >
                              {pAvatar ? (
                                <img src={pAvatar} alt={p.displayName} className="w-full h-full object-cover" />
                              ) : (
                                p.displayName.charAt(0).toUpperCase()
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </button>
                  </div>
                );
              })}

              {gameActivityUsers.map((u) => {
                const uAvatar = resolveAssetUrl(u.avatarUrl);
                const act = userActivities[u.id];
                const mins = Math.max(1, Math.floor((Date.now() - act.startedAt) / 60000));
                return (
                  <div
                    key={`game-${u.id}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setUserPopout({
                        rect: e.currentTarget.getBoundingClientRect(),
                        member: u,
                        position: 'left',
                        isSelf: false
                      });
                    }}
                    className="rounded-xl bg-[var(--bg-secondary)] hover:bg-[var(--bg-secondary-alt)] border border-[var(--border-subtle)] p-3.5 flex items-center gap-3 cursor-pointer transition-colors"
                  >
                    <div className="w-9 h-9 rounded-full bg-discord-blue relative flex-shrink-0 flex items-center justify-center text-white text-sm font-bold">
                      {uAvatar ? (
                        <img src={uAvatar} alt={u.displayName} className="w-full h-full object-cover rounded-full" />
                      ) : (
                        u.displayName.charAt(0).toUpperCase()
                      )}
                      <StatusBadge
                        status={u.status}
                        size={14}
                        cutoutColor="var(--bg-secondary)"
                        className="absolute -bottom-0.5 -right-0.5"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-white truncate">
                        <StyledDisplayName
                          name={u.displayName}
                          effect={u.nameEffect}
                          primaryColor={u.nameColorPrimary}
                          secondaryColor={u.nameColorSecondary}
                        />
                      </div>
                      <div className="text-xs text-indigo-300 flex items-center gap-1 truncate mt-0.5">
                        <Gamepad2 className="w-3.5 h-3.5 flex-shrink-0" />
                        <span className="truncate">{act.name} — {mins} мин.</span>
                      </div>
                    </div>
                  </div>
                );
              })}

              {statusActivityUsers.map((u) => {
                const uAvatar = resolveAssetUrl(u.avatarUrl);
                return (
                  <div
                    key={u.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      setUserPopout({
                        rect: e.currentTarget.getBoundingClientRect(),
                        member: u,
                        position: 'left',
                        isSelf: false
                      });
                    }}
                    className="rounded-xl bg-[var(--bg-secondary)] hover:bg-[var(--bg-secondary-alt)] border border-[var(--border-subtle)] p-3.5 flex items-center gap-3 cursor-pointer transition-colors"
                  >
                    <div className="w-9 h-9 rounded-full bg-discord-blue relative flex-shrink-0 flex items-center justify-center text-white text-sm font-bold">
                      {uAvatar ? (
                        <img src={uAvatar} alt={u.displayName} className="w-full h-full object-cover rounded-full" />
                      ) : (
                        u.displayName.charAt(0).toUpperCase()
                      )}
                      <StatusBadge
                        status={u.status}
                        size={14}
                        cutoutColor="var(--bg-secondary)"
                        className="absolute -bottom-0.5 -right-0.5"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-white truncate">
                        <StyledDisplayName
                          name={u.displayName}
                          effect={u.nameEffect}
                          primaryColor={u.nameColorPrimary}
                          secondaryColor={u.nameColorSecondary}
                        />
                      </div>
                      <div className="text-xs text-discord-gray-300 truncate mt-0.5">{u.customStatus}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </aside>
      </div>

      {actionMenu &&
        createPortal(
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ left: actionMenu.x, top: actionMenu.y }}
            className="fixed z-[280] w-[200px] bg-[var(--bg-floating)] rounded-md shadow-[0_12px_36px_rgba(0,0,0,0.65)] border border-[var(--border-subtle)] p-1.5 flex flex-col gap-0.5 text-sm animate-popout-in"
          >
            <button
              type="button"
              onClick={() => {
                setUserPopout({ rect: actionMenu.rect, member: actionMenu.user, position: 'right' });
                setActionMenu(null);
              }}
              className="flex items-center gap-2 px-2 py-1.5 rounded text-gray-200 hover:bg-discord-blue hover:text-white text-left cursor-pointer"
            >
              <UserIcon className="w-4 h-4" />
              Профиль
            </button>
            <button
              type="button"
              onClick={() => {
                setProfileModalUserId(actionMenu.user.id, 'about');
                setActionMenu(null);
              }}
              className="flex items-center gap-2 px-2 py-1.5 rounded text-gray-200 hover:bg-discord-blue hover:text-white text-left cursor-pointer"
            >
              <Users className="w-4 h-4" />
              Полный профиль
            </button>
            <button
              type="button"
              onClick={() => {
                handleCallUser(actionMenu.user);
                setActionMenu(null);
              }}
              className="flex items-center gap-2 px-2 py-1.5 rounded text-gray-200 hover:bg-emerald-600 hover:text-white text-left cursor-pointer"
            >
              <PhoneCall className="w-4 h-4" />
              Позвонить
            </button>
            <div className="my-0.5 border-b border-[var(--border-subtle)]" />
            {relationships[actionMenu.user.id]?.status === 'friend' && (
              <button
                type="button"
                onClick={() => {
                  const uid = actionMenu.user.id;
                  api.removeRelationship(uid).then(() => setRelationship(uid, null)).catch(() => {});
                  setActionMenu(null);
                }}
                className="flex items-center gap-2 px-2 py-1.5 rounded text-red-400 hover:bg-red-500/20 text-left cursor-pointer"
              >
                <X className="w-4 h-4" />
                Удалить из друзей
              </button>
            )}
            {relationships[actionMenu.user.id]?.status === 'blocked' ? (
              <button
                type="button"
                onClick={() => {
                  const uid = actionMenu.user.id;
                  api.unblockUser(uid).then(() => setRelationship(uid, null)).catch(() => {});
                  setActionMenu(null);
                }}
                className="flex items-center gap-2 px-2 py-1.5 rounded text-emerald-400 hover:bg-emerald-500/20 text-left cursor-pointer"
              >
                <Check className="w-4 h-4" />
                Разблокировать
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  const uid = actionMenu.user.id;
                  api.blockUser(uid).then((r) => setRelationship(uid, r.relationship)).catch(() => {});
                  setActionMenu(null);
                }}
                className="flex items-center gap-2 px-2 py-1.5 rounded text-red-400 hover:bg-red-500/20 text-left cursor-pointer"
              >
                <Ban className="w-4 h-4" />
                Заблокировать
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(actionMenu.user.id).catch(() => {});
                setActionMenu(null);
              }}
              className="flex items-center gap-2 px-2 py-1.5 rounded text-gray-200 hover:bg-discord-blue hover:text-white text-left cursor-pointer"
            >
              <Copy className="w-4 h-4" />
              Копировать ID
            </button>
          </div>,
          document.body
        )}
    </div>
  );
}
