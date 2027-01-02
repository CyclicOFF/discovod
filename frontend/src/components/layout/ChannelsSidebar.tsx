import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bell,
  BellOff,
  Calendar,
  ChevronDown,
  Copy,
  FolderPlus,
  Gamepad2,
  Hash,
  Headphones,
  Lock,
  LogOut,
  MessageSquare,
  MessagesSquare,
  Mic,
  MicOff,
  Music,
  Pencil,
  PhoneCall,
  PhoneOff,
  Plus,
  Radio,
  Settings,
  Signal,
  Trash2,
  User as UserIcon,
  UserPlus,
  Users,
  Video,
  Volume2,
  X
} from 'lucide-react';
import { api, resolveAssetUrl } from '../../lib/api';
import { socketClient } from '../../lib/socket';
import type { ChannelPermissionKey, ChannelPermissionOverride, DmChannel, ServerChannel, UserPublic } from '../../lib/api';
import { voiceManager } from '../../lib/webrtc';
import { cn } from '../../lib/utils';
import {
  hasChannelPermissionClient,
  hasServerPermission,
  isChannelMutedNow,
  useAppStore
} from '../../store/useAppStore';
import { STATUS_LABELS, StatusBadge } from '../common/StatusBadge';
import { StyledDisplayName } from '../common/StyledDisplayName';
import { SoundboardPopover } from '../voice/SoundboardPopover';
import { ServerEventsModal } from '../modals/ServerEventsModal';

export function ChannelsSidebar() {
  const {
    activeChannelId,
    setActiveChannel,
    setVoiceChatChannelId,
    activeServerId,
    servers,
    dms,
    users,
    activeDmId,
    setActiveDm,
    upsertDm,
    currentUser,
    upsertServer,
    removeServer,
    setServerSettings,
    setUserPopout,
    setProfileModalUserId,
    setQuickSwitcherOpen,
    voiceStates,
    userActivities,
    speakingUserIds,
    userVolumes,
    messagesByChannel: _messagesByChannel,
    readStates: _readStates,
    mutedChannels,
    channelNotifLevel,
    channelMutedUntil,
    toggleMuteChannel,
    setChannelNotifLevel,
    muteChannelFor,
    markChannelAsRead,
    mutedServers,
    toggleMuteServer,
    channelsSidebarWidth,
    setChannelsSidebarWidth
  } = useAppStore();

  const startResizeSidebar = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = channelsSidebarWidth;
    const onMove = (ev: MouseEvent) => {
      setChannelsSidebarWidth(startW + (ev.clientX - startX));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      document.body.style.cursor = '';
    };
    document.body.style.cursor = 'col-resize';
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const [voiceCtx, setVoiceCtx] = useState<{ x: number; y: number; userId: string } | null>(null);
  const [channelCtx, setChannelCtx] = useState<{ x: number; y: number; channel: ServerChannel } | null>(null);
  const [categoryCtx, setCategoryCtx] = useState<{ x: number; y: number; categoryId: string; name: string } | null>(null);
  const [dmCtx, setDmCtx] = useState<{
    x: number;
    y: number;
    dm: DmChannel;
    otherUser: { id?: string; displayName: string; avatarUrl: string | null; status: string; customStatus?: string };
    rect: DOMRect;
  } | null>(null);

  useEffect(() => {
    if (!voiceCtx && !dmCtx && !channelCtx && !categoryCtx) return;
    const close = () => {
      setVoiceCtx(null);
      setDmCtx(null);
      setChannelCtx(null);
      setCategoryCtx(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('click', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [voiceCtx, dmCtx, channelCtx, categoryCtx]);

  const [menuOpen, setMenuOpen] = useState(false);
  const [collapsedCats, setCollapsedCats] = useState<Record<string, boolean>>({});
  const [createChannelModal, setCreateChannelModal] = useState<{ categoryId: string | null } | null>(null);
  const [newChannelName, setNewChannelName] = useState('');
  const [newChannelType, setNewChannelType] = useState<'text' | 'voice' | 'forum' | 'stage'>('text');
  const [eventsModalOpen, setEventsModalOpen] = useState(false);
  const [newChannelUserLimit, setNewChannelUserLimit] = useState(0);
  const [createCategoryOpen, setCreateCategoryOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [createGroupOpen, setCreateGroupOpen] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupMemberIds, setGroupMemberIds] = useState<string[]>([]);
  const [modalError, setModalError] = useState<string | null>(null);
  const [nicknameModalOpen, setNicknameModalOpen] = useState(false);
  const [nicknameInput, setNicknameInput] = useState('');

  // Edit channel modal (name, topic, privacy, allowed roles, slowmode)
  const [editingChannel, setEditingChannel] = useState<ServerChannel | null>(null);
  const [editChName, setEditChName] = useState('');
  const [editChTopic, setEditChTopic] = useState('');
  const [editChPrivate, setEditChPrivate] = useState(false);
  const [editChRoleIds, setEditChRoleIds] = useState<string[]>([]);
  const [editChOverrides, setEditChOverrides] = useState<ChannelPermissionOverride[]>([]);
  const [selectedOverrideRoleId, setSelectedOverrideRoleId] = useState<string>('');
  const [editChSlowmode, setEditChSlowmode] = useState(0);
  const [editChUserLimit, setEditChUserLimit] = useState(0);
  const [savingChannel, setSavingChannel] = useState(false);

  // Drag & Drop state for channels and categories
  const [dragChannelId, setDragChannelId] = useState<string | null>(null);
  const [dragCategoryId, setDragCategoryId] = useState<string | null>(null);
  const [dragOverTarget, setDragOverTarget] = useState<string | null>(null);

  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('click', handleClick);
    return () => window.removeEventListener('click', handleClick);
  }, [menuOpen]);

  const isHome = activeServerId === 'home';

  if (isHome) {
    const usersById = new Map<string, UserPublic>();
    for (const u of users) usersById.set(u.id, u);
    const otherUsers = users.filter((u) => u.id !== currentUser?.id);

    const handleCreateGroup = async (e: React.FormEvent) => {
      e.preventDefault();
      if (groupMemberIds.length === 0) return;
      setModalError(null);
      try {
        const { dm } = await api.createGroupDm(groupName.trim() || null, groupMemberIds);
        upsertDm(dm);
        setActiveDm(dm.id);
        setGroupName('');
        setGroupMemberIds([]);
        setCreateGroupOpen(false);
      } catch (err: any) {
        setModalError(err?.message || 'Ошибка создания группы');
      }
    };

    const voiceUserIds = new Set<string>();
    for (const participants of Object.values(voiceStates)) {
      for (const vp of participants) {
        voiceUserIds.add(vp.userId);
      }
    }

    const getDmOtherMember = (dm: DmChannel) => {
      if (dm.type !== 'direct') return undefined;
      const otherId = dm.memberIds.find((id) => id !== currentUser?.id);
      const fromUsers = otherId ? usersById.get(otherId) : undefined;
      if (fromUsers) {
        return {
          id: fromUsers.id,
          displayName: fromUsers.displayName,
          avatarUrl: fromUsers.avatarUrl,
          status: fromUsers.status,
          customStatus: fromUsers.customStatus,
          nameEffect: fromUsers.nameEffect,
          nameColorPrimary: fromUsers.nameColorPrimary,
          nameColorSecondary: fromUsers.nameColorSecondary
        };
      }
      const fromDm = dm.members?.find((m) => m.id !== currentUser?.id);
      if (fromDm) {
        return {
          id: fromDm.id,
          displayName: fromDm.displayName,
          avatarUrl: fromDm.avatarUrl,
          status: 'offline' as const,
          customStatus: '',
          nameEffect: null,
          nameColorPrimary: null,
          nameColorSecondary: null
        };
      }
      return undefined;
    };

    const getDmTitle = (dm: DmChannel) => {
      if (dm.type === 'group') {
        if (dm.name) return dm.name;
        const names = dm.memberIds
          .filter((id) => id !== currentUser?.id)
          .map((id) => usersById.get(id)?.displayName || dm.members?.find((m) => m.id === id)?.displayName)
          .filter(Boolean);
        return names.length > 0 ? names.join(', ') : 'Групповой чат';
      }
      return getDmOtherMember(dm)?.displayName || 'Личный чат';
    };

    return (
      <div className="w-[240px] bg-discord-gray-700 border-r border-white/[0.04] flex flex-col flex-shrink-0">
        <div className="h-12 border-b border-white/[0.06] flex items-center px-2.5 flex-shrink-0">
          <button
            type="button"
            onClick={() => setQuickSwitcherOpen(true)}
            className="w-full h-7 px-2.5 rounded-[4px] bg-[var(--bg-tertiary)] hover:bg-black/40 text-left text-[13px] text-[var(--text-muted)] hover:text-gray-200 transition-colors cursor-pointer truncate"
          >
            Найти или начать беседу
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2 scrollbar-thin">
          <button
            type="button"
            onClick={() => setActiveDm(null)}
            className={cn(
              'w-full flex items-center gap-3 px-2.5 py-2 rounded-md text-[15px] font-medium cursor-pointer transition-colors mb-2',
              !activeDmId
                ? 'bg-[var(--bg-modifier-selected)] text-white'
                : 'text-discord-gray-400 hover:bg-white/[0.06] hover:text-gray-200'
            )}
          >
            <Users className="w-5 h-5" />
            <span>Пользователи</span>
          </button>

          <div className="flex items-center justify-between px-2 pt-2 pb-1">
            <span className="text-[11px] font-bold uppercase text-discord-gray-400 tracking-wider">
              Личные сообщения
            </span>
            <button
              type="button"
              onClick={() => {
                setModalError(null);
                setCreateGroupOpen(true);
              }}
              title="Создать групповой чат"
              className="text-discord-gray-400 hover:text-white cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          {dms.length === 0 ? (
            <div className="px-2 py-3 text-xs text-discord-gray-400">
              Пока нет открытых диалогов.
            </div>
          ) : (
            dms.map((dm) => {
              const other = getDmOtherMember(dm);
              const avatarSrc = other ? resolveAssetUrl(other.avatarUrl) : undefined;
              const isCurrent = activeDmId === dm.id;
              const msgs = _messagesByChannel[dm.id] || [];
              const lastRead = _readStates[dm.id] || 0;
              const hasUnread =
                !isCurrent &&
                msgs.some((m) => (m.createdAt || 0) > lastRead && (!m.authorId || m.authorId !== currentUser?.id));
              const title = getDmTitle(dm);
              const isOtherInVoice = Boolean(dm.type === 'direct' && other?.id && voiceUserIds.has(other.id));
              const otherActivity = dm.type === 'direct' && other?.id ? userActivities[other.id] : undefined;
              const isOtherOnline = Boolean(other && other.status !== 'offline' && other.status !== 'invisible');

              return (
                <div
                  key={dm.id}
                  onClick={() => setActiveDm(dm.id)}
                  onContextMenu={(e) => {
                    if (dm.type !== 'direct' || !other) return;
                    e.preventDefault();
                    e.stopPropagation();
                    const rect = e.currentTarget.getBoundingClientRect();
                    setDmCtx({
                      x: Math.min(e.clientX, window.innerWidth - 210),
                      y: Math.min(e.clientY, window.innerHeight - 180),
                      dm,
                      otherUser: other,
                      rect
                    });
                  }}
                  className={cn(
                    'flex items-center gap-2.5 px-2 py-1.5 rounded-md cursor-pointer mb-0.5 transition-all duration-150 group relative min-w-0',
                    isCurrent
                      ? 'bg-discord-gray-500/75 text-white'
                      : hasUnread
                        ? 'text-white font-semibold hover:bg-white/[0.06]'
                        : 'text-discord-gray-400 hover:bg-white/[0.06] hover:text-gray-200'
                  )}
                >
                  {hasUnread && !isCurrent && (
                    <span className="absolute -left-2 top-1/2 -translate-y-1/2 w-1 h-2 bg-white rounded-r" />
                  )}
                  <div className="w-8 h-8 rounded-full bg-discord-blue relative flex-shrink-0 flex items-center justify-center text-white text-xs font-bold">
                    {dm.type === 'group' ? (
                      <Users className="w-4 h-4" />
                    ) : avatarSrc ? (
                      <img src={avatarSrc} alt={title} className="w-full h-full object-cover rounded-full" />
                    ) : (
                      title.charAt(0).toUpperCase()
                    )}
                    {dm.type === 'direct' && other && (
                      <StatusBadge
                        status={other.status}
                        size={14}
                        cutoutColor={isCurrent ? '#2e3038' : '#1a1b1f'}
                        className="absolute -bottom-0.5 -right-0.5"
                      />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm truncate leading-tight">
                      {dm.type === 'direct' && isOtherOnline ? (
                        <StyledDisplayName
                          name={title}
                          effect={other?.nameEffect}
                          primaryColor={other?.nameColorPrimary}
                          secondaryColor={other?.nameColorSecondary}
                        />
                      ) : (
                        title
                      )}
                    </div>
                    {dm.type === 'group' ? (
                      <div className="text-[11px] text-discord-gray-400 truncate leading-tight">
                        {dm.memberIds.length} участн.
                      </div>
                    ) : isOtherInVoice ? (
                      <div className="text-[11px] text-emerald-400 flex items-center gap-1 truncate leading-tight">
                        <Volume2 className="w-3 h-3 flex-shrink-0" />
                        <span className="truncate">В голосовом чате</span>
                      </div>
                    ) : isOtherOnline && otherActivity ? (
                      <div
                        className={cn(
                          'text-[11px] flex items-center gap-1 truncate leading-tight',
                          otherActivity.type === 'listening' ? 'text-emerald-300' : 'text-indigo-300'
                        )}
                      >
                        {otherActivity.type === 'listening' ? (
                          <Music className="w-3 h-3 flex-shrink-0" />
                        ) : (
                          <Gamepad2 className="w-3 h-3 flex-shrink-0" />
                        )}
                        <span className="truncate">
                          {otherActivity.type === 'listening' ? 'Слушает ' : 'Играет в '}
                          {otherActivity.name}
                        </span>
                      </div>
                    ) : other?.customStatus ? (
                      <div className="text-[11px] text-discord-gray-400 truncate leading-tight">
                        {other.customStatus}
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {dmCtx &&
          createPortal(
            <div
              onClick={(e) => e.stopPropagation()}
              style={{ left: dmCtx.x, top: dmCtx.y }}
              className="fixed z-[280] w-[200px] bg-[var(--bg-floating)] rounded-md shadow-[0_12px_36px_rgba(0,0,0,0.65)] border border-[var(--border-subtle)] p-1.5 flex flex-col gap-0.5 text-sm animate-popout-in"
            >
              <button
                type="button"
                onClick={() => {
                  setUserPopout({ rect: dmCtx.rect, member: dmCtx.otherUser, position: 'right' });
                  setDmCtx(null);
                }}
                className="flex items-center gap-2 px-2 py-1.5 rounded text-gray-200 hover:bg-discord-blue hover:text-white text-left cursor-pointer"
              >
                <UserIcon className="w-4 h-4" />
                Профиль
              </button>
              <button
                type="button"
                onClick={() => {
                  if (dmCtx.otherUser.id) {
                    setProfileModalUserId(dmCtx.otherUser.id, 'about');
                  }
                  setDmCtx(null);
                }}
                className="flex items-center gap-2 px-2 py-1.5 rounded text-gray-200 hover:bg-discord-blue hover:text-white text-left cursor-pointer"
              >
                <Users className="w-4 h-4" />
                Полный профиль
              </button>
              <button
                type="button"
                onClick={() => {
                  voiceManager.joinChannel(dmCtx.dm.id);
                  setDmCtx(null);
                }}
                className="flex items-center gap-2 px-2 py-1.5 rounded text-gray-200 hover:bg-emerald-600 hover:text-white text-left cursor-pointer"
              >
                <PhoneCall className="w-4 h-4" />
                Позвонить
              </button>
              <button
                type="button"
                onClick={() => {
                  toggleMuteChannel(dmCtx.dm.id);
                  setDmCtx(null);
                }}
                className="flex items-center gap-2 px-2 py-1.5 rounded text-gray-200 hover:bg-discord-blue hover:text-white text-left cursor-pointer"
              >
                {mutedChannels[dmCtx.dm.id] ? (
                  <Bell className="w-4 h-4 text-emerald-400" />
                ) : (
                  <BellOff className="w-4 h-4" />
                )}
                {mutedChannels[dmCtx.dm.id] ? 'Включить уведомления' : 'Отключить уведомления'}
              </button>
              <div className="my-0.5 border-b border-[var(--border-subtle)]" />
              <button
                type="button"
                onClick={() => {
                  if (dmCtx.otherUser.id) {
                    navigator.clipboard.writeText(dmCtx.otherUser.id).catch(() => {});
                  }
                  setDmCtx(null);
                }}
                className="flex items-center gap-2 px-2 py-1.5 rounded text-gray-200 hover:bg-discord-blue hover:text-white text-left cursor-pointer"
              >
                <Copy className="w-4 h-4" />
                Копировать ID
              </button>
            </div>,
            document.body
          )}

        {/* Create Group DM Modal */}
        {createGroupOpen && (
          <div
            className="fixed inset-0 z-[180] flex items-center justify-center bg-black/70 backdrop-blur-[2px] p-4 animate-backdrop-in"
            onClick={() => setCreateGroupOpen(false)}
          >
            <form
              onSubmit={handleCreateGroup}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[420px] bg-[#222328] rounded-xl p-6 shadow-[0_20px_60px_rgba(0,0,0,0.65)] border border-white/[0.08] animate-modal-in"
            >
              <h3 className="text-lg font-bold text-white mb-4">Создать групповой чат</h3>
              {modalError && (
                <div className="mb-3 px-3 py-2 rounded bg-red-500/15 border border-red-500/40 text-red-300 text-sm">
                  {modalError}
                </div>
              )}
              <div className="mb-4">
                <label className="block text-xs font-bold uppercase text-discord-gray-400 mb-1.5">
                  Название (необязательно)
                </label>
                <input
                  type="text"
                  maxLength={50}
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  placeholder="Посиделки"
                  className="w-full h-9 px-3 rounded bg-[#1e1f22] text-gray-100 text-sm outline-none"
                />
              </div>
              <div className="mb-4">
                <div className="text-xs font-bold uppercase text-discord-gray-400 mb-2">
                  Участники
                </div>
                <div className="max-h-[180px] overflow-y-auto scrollbar-thin flex flex-col gap-1 bg-[#1e1f22] rounded p-2">
                  {otherUsers.length === 0 ? (
                    <div className="text-xs text-discord-gray-400 p-2">Других пользователей пока нет.</div>
                  ) : (
                    otherUsers.map((u) => {
                      const checked = groupMemberIds.includes(u.id);
                      return (
                        <label
                          key={u.id}
                          className="flex items-center gap-2.5 px-2 py-1.5 rounded hover:bg-[#2b2d31] cursor-pointer text-sm text-gray-200"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setGroupMemberIds((prev) =>
                                checked ? prev.filter((id) => id !== u.id) : [...prev, u.id]
                              )
                            }
                            className="accent-discord-blue"
                          />
                          <span className="truncate">{u.displayName}</span>
                          <span className="text-xs text-discord-gray-400">@{u.username}</span>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCreateGroupOpen(false)}
                  className="px-4 py-2 text-sm text-gray-300 hover:underline cursor-pointer"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  disabled={groupMemberIds.length === 0}
                  className="px-4 py-2 rounded bg-discord-blue hover:bg-[#4752C4] disabled:opacity-50 text-white text-sm font-medium cursor-pointer"
                >
                  Создать
                </button>
              </div>
            </form>
          </div>
        )}

        <UserPanel />
      </div>
    );
  }

  const server = servers.find((s) => s.id === activeServerId);

  if (!server) {
    return (
      <div className="w-[240px] bg-discord-gray-700 flex flex-col flex-shrink-0 rounded-tl-lg">
        <div className="h-12 border-b border-discord-gray-900/50 flex items-center px-4 font-bold shadow-sm text-discord-gray-400">
          Нет сервера
        </div>
        <div className="flex-1 p-4 text-sm text-discord-gray-400">
          Создайте сервер или присоединитесь по приглашению через «+» слева.
        </div>
        <UserPanel />
      </div>
    );
  }

  const isOwner = server.ownerId === currentUser?.id;
  const canManageChannels = hasServerPermission(server, currentUser?.id, 'MANAGE_CHANNELS');
  const canManageServer = hasServerPermission(server, currentUser?.id, 'MANAGE_SERVER');
  const canManageRoles = hasServerPermission(server, currentUser?.id, 'MANAGE_ROLES');
  const canInvite = hasServerPermission(server, currentUser?.id, 'CREATE_INVITE') || canManageServer;
  const canOpenSettings =
    canManageServer ||
    canManageRoles ||
    hasServerPermission(server, currentUser?.id, 'KICK_MEMBERS') ||
    hasServerPermission(server, currentUser?.id, 'BAN_MEMBERS') ||
    canInvite;

  const uncategorizedChannels = server.channels.filter((ch) => !ch.categoryId);

  const toggleCategory = (catId: string) => {
    setCollapsedCats((prev) => ({ ...prev, [catId]: !prev[catId] }));
  };

  const handleCreateChannelSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createChannelModal || !newChannelName.trim()) return;
    setModalError(null);
    try {
      const res = await api.createChannel(server.id, {
        name: newChannelName.trim(),
        type: newChannelType === 'stage' ? 'voice' : newChannelType,
        isStage: newChannelType === 'stage',
        categoryId: createChannelModal.categoryId,
        userLimit: newChannelType === 'voice' || newChannelType === 'stage' ? newChannelUserLimit : 0
      });
      upsertServer(res.server);
      setActiveChannel(res.channelId);
      setNewChannelName('');
      setNewChannelType('text');
      setNewChannelUserLimit(0);
      setCreateChannelModal(null);
    } catch (err: any) {
      setModalError(err?.message || 'Ошибка создания канала');
    }
  };

  const handleCreateCategorySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCategoryName.trim()) return;
    setModalError(null);
    try {
      const res = await api.createCategory(server.id, newCategoryName.trim());
      upsertServer(res.server);
      setNewCategoryName('');
      setCreateCategoryOpen(false);
    } catch (err: any) {
      setModalError(err?.message || 'Ошибка создания категории');
    }
  };

  const handleDeleteChannel = async (e: React.MouseEvent, channelId: string) => {
    e.stopPropagation();
    try {
      const res = await api.deleteChannel(server.id, channelId);
      upsertServer(res.server);
    } catch (err) {
      console.error('Failed to delete channel:', err);
    }
  };

  const handleDeleteCategory = async (e: React.MouseEvent, categoryId: string) => {
    e.stopPropagation();
    try {
      const res = await api.deleteCategory(server.id, categoryId);
      upsertServer(res.server);
    } catch (err) {
      console.error('Failed to delete category:', err);
    }
  };

  const handleLeaveServer = async () => {
    setMenuOpen(false);
    try {
      await api.leaveServer(server.id);
      removeServer(server.id);
    } catch (err) {
      console.error('Failed to leave server:', err);
    }
  };

  const openEditChannel = (e: React.MouseEvent, ch: ServerChannel) => {
    e.stopPropagation();
    setModalError(null);
    setEditingChannel(ch);
    setEditChName(ch.name);
    setEditChTopic(ch.topic || '');
    setEditChPrivate(Boolean(ch.isPrivate));
    setEditChRoleIds(ch.allowedRoleIds ? [...ch.allowedRoleIds] : []);
    setEditChOverrides(
      Array.isArray(ch.permissionOverrides)
        ? ch.permissionOverrides.map((o) => ({
            ...o,
            allow: [...(o.allow || [])],
            deny: [...(o.deny || [])]
          }))
        : []
    );
    setSelectedOverrideRoleId(server.roles[0]?.id || '');
    setEditChSlowmode(ch.slowmodeSeconds || 0);
    setEditChUserLimit(ch.userLimit || 0);
  };

  const handleSaveChannelEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingChannel || !editChName.trim() || savingChannel) return;
    setModalError(null);
    setSavingChannel(true);
    try {
      const res = await api.updateChannel(server.id, editingChannel.id, {
        name: editChName.trim(),
        topic: editChTopic.trim(),
        isPrivate: editChPrivate,
        allowedRoleIds: editChRoleIds,
        permissionOverrides: editChOverrides.filter((o) => o.allow.length > 0 || o.deny.length > 0),
        slowmodeSeconds: editChSlowmode,
        userLimit: editingChannel.type === 'voice' ? editChUserLimit : 0
      });
      upsertServer(res.server);
      setEditingChannel(null);
    } catch (err: any) {
      setModalError(err?.message || 'Ошибка сохранения настроек канала');
    } finally {
      setSavingChannel(false);
    }
  };

  const setRoleOverrideState = (roleId: string, perm: ChannelPermissionKey, state: 'allow' | 'inherit' | 'deny') => {
    setEditChOverrides((prev) => {
      const copy = prev.map((o) => ({ ...o, allow: [...o.allow], deny: [...o.deny] }));
      let entry = copy.find((o) => o.targetType === 'role' && o.targetId === roleId);
      if (!entry) {
        entry = { targetType: 'role', targetId: roleId, allow: [], deny: [] };
        copy.push(entry);
      }
      entry.allow = entry.allow.filter((p) => p !== perm);
      entry.deny = entry.deny.filter((p) => p !== perm);
      if (state === 'allow') entry.allow.push(perm);
      else if (state === 'deny') entry.deny.push(perm);
      return copy.filter((o) => o.allow.length > 0 || o.deny.length > 0);
    });
  };

  const getRoleOverrideState = (roleId: string, perm: ChannelPermissionKey): 'allow' | 'inherit' | 'deny' => {
    const entry = editChOverrides.find((o) => o.targetType === 'role' && o.targetId === roleId);
    if (entry?.allow.includes(perm)) return 'allow';
    if (entry?.deny.includes(perm)) return 'deny';
    return 'inherit';
  };

  const handleDuplicateChannel = async (ch: ServerChannel) => {
    try {
      const createRes = await api.createChannel(server.id, {
        name: `${ch.name}-копия`.slice(0, 40),
        type: ch.type,
        categoryId: ch.categoryId
      });
      const existingIds = new Set(server.channels.map((x) => x.id));
      const newCh = createRes.server.channels.find((x) => !existingIds.has(x.id));
      if (newCh) {
        const updRes = await api.updateChannel(server.id, newCh.id, {
          topic: ch.topic || '',
          isPrivate: Boolean(ch.isPrivate),
          allowedRoleIds: ch.allowedRoleIds || [],
          permissionOverrides: ch.permissionOverrides || [],
          slowmodeSeconds: ch.slowmodeSeconds || 0,
          userLimit: ch.userLimit || 0
        });
        upsertServer(updRes.server);
      } else {
        upsertServer(createRes.server);
      }
    } catch (err) {
      console.error('Failed to duplicate channel:', err);
    }
  };

  const handleDropOnCategoryOrder = async (targetCatId: string) => {
    setDragOverTarget(null);
    if (!canManageChannels || !dragCategoryId || dragCategoryId === targetCatId) {
      setDragCategoryId(null);
      return;
    }
    const sorted = [...server.categories].sort((a, b) => a.position - b.position);
    const fromIdx = sorted.findIndex((c) => c.id === dragCategoryId);
    const toIdx = sorted.findIndex((c) => c.id === targetCatId);
    setDragCategoryId(null);
    if (fromIdx === -1 || toIdx === -1) return;
    const [moved] = sorted.splice(fromIdx, 1);
    sorted.splice(toIdx, 0, moved);
    const categoryOrders = sorted.map((c, idx) => ({ id: c.id, position: idx }));
    try {
      const res = await api.reorderChannels(server.id, { categoryOrders });
      upsertServer(res.server);
    } catch (err) {
      console.error('Failed to reorder categories:', err);
    }
  };

  const handleDropOnChannel = async (targetChannel: ServerChannel) => {
    setDragOverTarget(null);
    if (!canManageChannels || !dragChannelId || dragChannelId === targetChannel.id) {
      setDragChannelId(null);
      return;
    }
    const dragged = server.channels.find((c) => c.id === dragChannelId);
    setDragChannelId(null);
    if (!dragged) return;

    const targetCatId = targetChannel.categoryId ?? null;
    const siblingList = server.channels
      .filter((c) => (c.categoryId ?? null) === targetCatId && c.id !== dragged.id)
      .sort((a, b) => a.position - b.position);
    const targetIdx = siblingList.findIndex((c) => c.id === targetChannel.id);
    if (targetIdx === -1) return;
    siblingList.splice(targetIdx, 0, dragged);

    const channelOrders = siblingList.map((c, idx) => ({
      id: c.id,
      categoryId: targetCatId,
      position: idx
    }));

    try {
      const res = await api.reorderChannels(server.id, { channelOrders });
      upsertServer(res.server);
    } catch (err) {
      console.error('Failed to reorder channels:', err);
    }
  };

  const handleDropOnCategory = async (categoryId: string) => {
    setDragOverTarget(null);
    if (!canManageChannels || !dragChannelId) {
      setDragChannelId(null);
      return;
    }
    const dragged = server.channels.find((c) => c.id === dragChannelId);
    setDragChannelId(null);
    if (!dragged || dragged.categoryId === categoryId) return;

    const existingInCat = server.channels
      .filter((c) => c.categoryId === categoryId)
      .sort((a, b) => a.position - b.position);
    const channelOrders = [
      ...existingInCat.map((c, idx) => ({ id: c.id, categoryId, position: idx })),
      { id: dragged.id, categoryId, position: existingInCat.length }
    ];

    try {
      const res = await api.reorderChannels(server.id, { channelOrders });
      upsertServer(res.server);
    } catch (err) {
      console.error('Failed to move channel to category:', err);
    }
  };

  const renderChannel = (ch: ServerChannel) => {
    if (!canManageChannels && !hasChannelPermissionClient(server, ch, currentUser?.id, 'VIEW_CHANNEL')) {
      return null;
    }
    const msgs = ch.type === 'text' ? (useAppStore.getState().messagesByChannel[ch.id] || []) : [];
    const lastRead = useAppStore.getState().readStates[ch.id] || 0;
    const isCurrent = activeChannelId === ch.id;
    const isMutedCh = isChannelMutedNow(ch.id, { mutedChannels, channelMutedUntil, channelNotifLevel });
    let hasUnread = false;
    let mentions = 0;
    if (!isCurrent && ch.type === 'text') {
      const userRegex = currentUser?.username
        ? new RegExp(`@${currentUser.username.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![a-zA-Z0-9_.-])`, 'i')
        : null;
      for (const m of msgs) {
        if (m.type === 'divider') continue;
        if ((m.createdAt || 0) <= lastRead) continue;
        if (m.authorId && currentUser?.id && m.authorId === currentUser.id) continue;
        hasUnread = true;
        const text = m.content || '';
        if (text.toLowerCase().includes('@everyone') || (userRegex && userRegex.test(text))) {
          mentions++;
        }
      }
    }
    return (
      <div
        key={ch.id}
        draggable={canManageChannels}
        onDragStart={(e) => {
          if (!canManageChannels) return;
          setDragChannelId(ch.id);
          e.dataTransfer.effectAllowed = 'move';
        }}
        onDragEnd={() => {
          setDragChannelId(null);
          setDragOverTarget(null);
        }}
        onDragOver={(e) => {
          if (!canManageChannels || !dragChannelId || dragChannelId === ch.id) return;
          e.preventDefault();
          setDragOverTarget(`ch:${ch.id}`);
        }}
        onDragLeave={() => {
          if (dragOverTarget === `ch:${ch.id}`) setDragOverTarget(null);
        }}
        onDrop={(e) => {
          e.preventDefault();
          handleDropOnChannel(ch);
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setCategoryCtx(null);
          setVoiceCtx(null);
          setChannelCtx({ x: e.clientX, y: e.clientY, channel: ch });
        }}
        className={cn(
          dragOverTarget === `ch:${ch.id}` && 'border-t-2 border-discord-blue'
        )}
      >
        <ChannelItem
          name={ch.name}
          type={ch.type}
          isStage={Boolean(ch.isStage)}
          isPrivate={Boolean(ch.isPrivate)}
          isMuted={isMutedCh}
          isActive={isCurrent}
          hasUnread={hasUnread && !isMutedCh}
          mentions={mentions}
          voiceCount={ch.type === 'voice' ? (voiceStates[ch.id] || []).length : 0}
          userLimit={ch.type === 'voice' ? (ch.userLimit || 0) : 0}
          canManage={canManageChannels}
          onClick={() => {
            setActiveChannel(ch.id);
            if (ch.type === 'voice') {
              voiceManager.joinChannel(ch.id);
            }
          }}
          onOpenChat={
            ch.type === 'voice'
              ? (e) => {
                  e.stopPropagation();
                  setActiveChannel(ch.id);
                  setVoiceChatChannelId(ch.id);
                }
              : undefined
          }
          onEdit={(e) => openEditChannel(e, ch)}
          onDelete={(e) => handleDeleteChannel(e, ch.id)}
        />
        {ch.type === 'voice' && (voiceStates[ch.id] || []).length > 0 && (
          <div className="pl-7 pr-1 mb-1 flex flex-col gap-0.5">
            {(voiceStates[ch.id] || []).map((vp) => {
              const u = users.find((x) => x.id === vp.userId) || (currentUser?.id === vp.userId ? currentUser : undefined);
              if (!u) return null;
              const isSpeaking = Boolean(speakingUserIds[vp.userId]);
              const avatarSrc = resolveAssetUrl(u.avatarUrl);
              return (
                <div
                  key={vp.userId}
                  onContextMenu={(e) => {
                    if (vp.userId === currentUser?.id) return;
                    e.preventDefault();
                    e.stopPropagation();
                    setVoiceCtx({ x: e.clientX, y: e.clientY, userId: vp.userId });
                  }}
                  className="flex items-center gap-2 px-1.5 py-1 rounded hover:bg-discord-gray-600/40 cursor-pointer"
                >
                  <div
                    className={cn(
                      'w-6 h-6 rounded-full bg-discord-blue flex items-center justify-center text-[10px] font-bold text-white overflow-hidden flex-shrink-0 transition-shadow',
                      isSpeaking && 'ring-2 ring-green-500'
                    )}
                  >
                    {avatarSrc ? <img src={avatarSrc} alt={u.displayName} className="w-full h-full object-cover" /> : u.displayName.charAt(0).toUpperCase()}
                  </div>
                  <span className={cn('text-xs truncate flex-1', isSpeaking ? 'text-white font-medium' : 'text-discord-gray-300')}>
                    {u.displayName}
                  </span>
                  {vp.screen && (
                    <span className="px-1.5 py-0.5 rounded bg-red-600 text-[9px] font-bold uppercase text-white leading-none flex-shrink-0 tracking-wide">
                      В ЭФИРЕ
                    </span>
                  )}
                  {vp.camera && !vp.screen && <Video className="w-3 h-3 text-gray-300 flex-shrink-0" />}
                  {vp.muted && (
                    <span title={vp.serverMuted ? 'Микрофон отключён сервером' : 'Микрофон выключен'}>
                      <MicOff className={cn('w-3.5 h-3.5 flex-shrink-0', vp.serverMuted ? 'text-red-500' : 'text-red-400')} />
                    </span>
                  )}
                  {vp.deafened && (
                    <span title={vp.serverDeafened ? 'Звук отключён сервером' : 'Звук выключен'}>
                      <Headphones className={cn('w-3.5 h-3.5 flex-shrink-0', vp.serverDeafened ? 'text-red-500' : 'text-red-400')} />
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      style={{ '--channels-sidebar-w': `${channelsSidebarWidth}px` } as React.CSSProperties}
      className="w-[240px] md:w-[var(--channels-sidebar-w)] bg-[var(--bg-secondary)] flex flex-col flex-shrink-0 relative"
    >
      <div
        onMouseDown={startResizeSidebar}
        title="Потяните, чтобы изменить ширину списка каналов"
        className="hidden md:block absolute top-0 right-0 bottom-0 w-1.5 cursor-col-resize hover:bg-discord-blue/50 active:bg-discord-blue transition-colors z-30"
      />
      {/* Server Header */}
      <div className="relative" ref={menuRef}>
        {(() => {
          const bannerSrc = resolveAssetUrl(server.bannerUrl);
          if (bannerSrc) {
            return (
              <div
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuOpen((v) => !v);
                }}
                className="h-[116px] relative cursor-pointer group overflow-hidden border-b border-white/[0.06] select-none"
              >
                <img
                  src={bannerSrc}
                  alt={server.name}
                  className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                />
                <div className="absolute inset-0 bg-gradient-to-b from-black/65 via-black/25 to-black/75" />
                <div className="absolute top-0 left-0 right-0 h-12 flex items-center justify-between px-4 font-semibold text-[15px] text-white drop-shadow">
                  <span className="truncate min-w-0">{server.name}</span>
                  {menuOpen ? (
                    <X className="w-4 h-4 text-gray-200 flex-shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-gray-200 flex-shrink-0" />
                  )}
                </div>
              </div>
            );
          }
          return (
            <div
              onClick={(e) => {
                e.stopPropagation();
                setMenuOpen((v) => !v);
              }}
              className="h-12 shadow-[var(--header-shadow)] flex items-center justify-between px-4 font-semibold text-[15px] text-[var(--text-header)] cursor-pointer hover:bg-[var(--bg-modifier-hover)] transition-colors select-none"
            >
              <span className="truncate min-w-0">{server.name}</span>
              {menuOpen ? (
                <X className="w-4 h-4 text-discord-gray-300 flex-shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 text-discord-gray-300 flex-shrink-0" />
              )}
            </div>
          );
        })()}

        {menuOpen && (
          <div className="absolute top-[52px] left-2 right-2 z-50 bg-[var(--bg-floating)] rounded-md shadow-[0_12px_32px_rgba(0,0,0,0.6)] border border-[var(--border-subtle)] p-1.5 flex flex-col gap-0.5 text-sm animate-popout-in">
            {canInvite && (
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setServerSettings({ serverId: server.id, tab: 'invites' });
                }}
                className="flex items-center justify-between px-2.5 py-1.5 rounded text-[#99a5ff] hover:bg-discord-blue hover:text-white transition-colors cursor-pointer"
              >
                <span>Пригласить людей</span>
                <UserPlus className="w-4 h-4" />
              </button>
            )}
            {canOpenSettings && (
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setServerSettings({ serverId: server.id, tab: 'overview' });
                }}
                className="flex items-center justify-between px-2.5 py-1.5 rounded text-gray-300 hover:bg-discord-blue hover:text-white transition-colors cursor-pointer"
              >
                <span>Настройки сервера</span>
                <Settings className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                const me = server.members.find((m) => m.userId === currentUser?.id);
                setNicknameInput(me?.nickname || '');
                setMenuOpen(false);
                setNicknameModalOpen(true);
              }}
              className="flex items-center justify-between px-2.5 py-1.5 rounded text-gray-300 hover:bg-discord-blue hover:text-white transition-colors cursor-pointer"
            >
              <span>Изменить ник на сервере</span>
              <Pencil className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                toggleMuteServer(server.id);
                setMenuOpen(false);
              }}
              className="flex items-center justify-between px-2.5 py-1.5 rounded text-gray-300 hover:bg-discord-blue hover:text-white transition-colors cursor-pointer"
            >
              <span>{mutedServers[server.id] ? 'Включить уведомления' : 'Отключить уведомления'}</span>
              {mutedServers[server.id] ? <Bell className="w-4 h-4" /> : <BellOff className="w-4 h-4" />}
            </button>
            {canManageChannels && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    setModalError(null);
                    setCreateChannelModal({ categoryId: null });
                  }}
                  className="flex items-center justify-between px-2.5 py-1.5 rounded text-gray-300 hover:bg-discord-blue hover:text-white transition-colors cursor-pointer"
                >
                  <span>Создать канал</span>
                  <Plus className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    setModalError(null);
                    setCreateCategoryOpen(true);
                  }}
                  className="flex items-center justify-between px-2.5 py-1.5 rounded text-gray-300 hover:bg-discord-blue hover:text-white transition-colors cursor-pointer"
                >
                  <span>Создать категорию</span>
                  <FolderPlus className="w-4 h-4" />
                </button>
              </>
            )}
            {!isOwner && (
              <>
                <div className="my-1 border-b border-[#2b2d31]" />
                <button
                  type="button"
                  onClick={handleLeaveServer}
                  className="flex items-center justify-between px-2.5 py-1.5 rounded text-red-400 hover:bg-red-500 hover:text-white transition-colors cursor-pointer"
                >
                  <span>Покинуть сервер</span>
                  <LogOut className="w-4 h-4" />
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {/* Channels List */}
      <div className="flex-1 overflow-y-auto p-2 scrollbar-thin">
        <button
          type="button"
          onClick={() => setEventsModalOpen(true)}
          className="w-full mb-2 px-2.5 py-1.5 rounded-md flex items-center justify-between text-sm text-[var(--text-muted)] hover:bg-[var(--bg-modifier-hover)] hover:text-white cursor-pointer transition-colors"
        >
          <span className="flex items-center gap-2 min-w-0">
            <Calendar className="w-4 h-4 flex-shrink-0 text-discord-gray-400" />
            <span className="truncate font-medium">Мероприятия</span>
          </span>
          {(server.events || []).length > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-discord-blue/30 text-[#c9cdfb] text-[10px] font-bold leading-none tabular-nums">
              {(server.events || []).length}
            </span>
          )}
        </button>
        {uncategorizedChannels.map(renderChannel)}

        {server.categories.map((cat) => {
          const catChannels = server.channels.filter((ch) => ch.categoryId === cat.id);
          const isCollapsed = Boolean(collapsedCats[cat.id]);
          return (
            <div
              key={cat.id}
              draggable={canManageChannels}
              onDragStart={(e) => {
                if (!canManageChannels || dragChannelId) return;
                setDragCategoryId(cat.id);
                e.dataTransfer.effectAllowed = 'move';
              }}
              onDragEnd={() => {
                setDragCategoryId(null);
                setDragOverTarget(null);
              }}
              className={cn(
                'mt-3 rounded',
                dragOverTarget === `cat:${cat.id}` && 'bg-discord-blue/15 ring-1 ring-discord-blue/50',
                dragOverTarget === `catOrder:${cat.id}` && 'border-t-2 border-discord-blue'
              )}
              onDragOver={(e) => {
                if (!canManageChannels) return;
                if (dragCategoryId && dragCategoryId !== cat.id) {
                  e.preventDefault();
                  setDragOverTarget(`catOrder:${cat.id}`);
                  return;
                }
                if (dragChannelId) {
                  e.preventDefault();
                  setDragOverTarget(`cat:${cat.id}`);
                }
              }}
              onDragLeave={() => {
                if (dragOverTarget === `cat:${cat.id}` || dragOverTarget === `catOrder:${cat.id}`) {
                  setDragOverTarget(null);
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragCategoryId) {
                  handleDropOnCategoryOrder(cat.id);
                } else {
                  handleDropOnCategory(cat.id);
                }
              }}
            >
              <div
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setChannelCtx(null);
                  setVoiceCtx(null);
                  setCategoryCtx({ x: e.clientX, y: e.clientY, categoryId: cat.id, name: cat.name });
                }}
                className="flex items-center justify-between px-1 mb-1 group"
              >
                <button
                  type="button"
                  onClick={() => toggleCategory(cat.id)}
                  className="flex items-center gap-0.5 text-[11px] font-bold text-discord-gray-400 hover:text-gray-200 uppercase tracking-wider truncate cursor-pointer flex-1 text-left"
                >
                  <ChevronDown
                    className={cn(
                      'w-3 h-3 flex-shrink-0 transition-transform duration-150',
                      isCollapsed && '-rotate-90'
                    )}
                  />
                  <span className="truncate">{cat.name}</span>
                </button>
                {canManageChannels && (
                  <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setModalError(null);
                        setCreateChannelModal({ categoryId: cat.id });
                      }}
                      title="Создать канал в категории"
                      className="p-0.5 text-discord-gray-400 hover:text-white cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => handleDeleteCategory(e, cat.id)}
                      title="Удалить категорию"
                      className="p-0.5 text-discord-gray-400 hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </div>

              {!isCollapsed && catChannels.map(renderChannel)}
            </div>
          );
        })}
      </div>

      {/* Inline Create Channel Modal */}
      {createChannelModal && (
        <div
          className="fixed inset-0 z-[180] flex items-center justify-center bg-black/70 backdrop-blur-[2px] p-4 animate-backdrop-in"
          onClick={() => setCreateChannelModal(null)}
        >
          <form
            onSubmit={handleCreateChannelSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[420px] bg-[#222328] rounded-xl p-6 shadow-[0_20px_60px_rgba(0,0,0,0.65)] border border-white/[0.08] animate-modal-in"
          >
            <h3 className="text-lg font-bold text-white mb-4">Создать канал</h3>
            {modalError && (
              <div className="mb-3 px-3 py-2 rounded bg-red-500/15 border border-red-500/40 text-red-300 text-sm">
                {modalError}
              </div>
            )}
            <div className="mb-4">
              <div className="text-xs font-bold uppercase text-discord-gray-400 mb-2">Тип канала</div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setNewChannelType('text')}
                  className={cn(
                    'flex items-center gap-2 px-3 py-2 rounded border text-sm font-medium cursor-pointer',
                    newChannelType === 'text'
                      ? 'bg-[#3f4147] border-discord-blue text-white'
                      : 'bg-[#2b2d31] border-transparent text-discord-gray-300'
                  )}
                >
                  <Hash className="w-4 h-4 flex-shrink-0" />
                  Текстовый
                </button>
                <button
                  type="button"
                  onClick={() => setNewChannelType('voice')}
                  className={cn(
                    'flex items-center gap-2 px-3 py-2 rounded border text-sm font-medium cursor-pointer',
                    newChannelType === 'voice'
                      ? 'bg-[#3f4147] border-discord-blue text-white'
                      : 'bg-[#2b2d31] border-transparent text-discord-gray-300'
                  )}
                >
                  <Volume2 className="w-4 h-4 flex-shrink-0" />
                  Голосовой
                </button>
                <button
                  type="button"
                  onClick={() => setNewChannelType('stage')}
                  className={cn(
                    'flex items-center gap-2 px-3 py-2 rounded border text-sm font-medium cursor-pointer',
                    newChannelType === 'stage'
                      ? 'bg-[#3f4147] border-discord-blue text-white'
                      : 'bg-[#2b2d31] border-transparent text-discord-gray-300'
                  )}
                >
                  <Radio className="w-4 h-4 flex-shrink-0" />
                  Трибуна
                </button>
                <button
                  type="button"
                  onClick={() => setNewChannelType('forum')}
                  className={cn(
                    'flex items-center gap-2 px-3 py-2 rounded border text-sm font-medium cursor-pointer',
                    newChannelType === 'forum'
                      ? 'bg-[#3f4147] border-discord-blue text-white'
                      : 'bg-[#2b2d31] border-transparent text-discord-gray-300'
                  )}
                >
                  <MessagesSquare className="w-4 h-4 flex-shrink-0" />
                  Форум
                </button>
              </div>
              {newChannelType === 'stage' && (
                <p className="mt-2 text-[11px] text-discord-gray-400">
                  Спикеры выступают на сцене, а слушатели заходят с выключенным микрофоном и могут поднимать руку.
                </p>
              )}
            </div>
            <div className="mb-5">
              <label className="block text-xs font-bold uppercase text-discord-gray-400 mb-2">
                Название канала
              </label>
              <input
                type="text"
                required
                autoFocus
                maxLength={40}
                value={newChannelName}
                onChange={(e) => setNewChannelName(e.target.value)}
                placeholder="новый-канал"
                className="w-full h-10 px-3 rounded bg-[#1e1f22] text-gray-100 outline-none focus:ring-2 focus:ring-discord-blue/60"
              />
            </div>
            {(newChannelType === 'voice' || newChannelType === 'stage') && (
              <div className="mb-5">
                <label className="block text-xs font-bold uppercase text-discord-gray-400 mb-2">
                  Лимит участников (0 = без лимита)
                </label>
                <input
                  type="number"
                  min={0}
                  max={99}
                  value={newChannelUserLimit}
                  onChange={(e) => setNewChannelUserLimit(Math.max(0, Math.min(99, Number(e.target.value) || 0)))}
                  className="w-full h-10 px-3 rounded bg-[#1e1f22] text-gray-100 outline-none focus:ring-2 focus:ring-discord-blue/60"
                />
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreateChannelModal(null)}
                className="px-4 py-2 text-sm text-gray-300 hover:underline cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded bg-discord-blue hover:bg-[#4752C4] text-white text-sm font-medium cursor-pointer"
              >
                Создать
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Inline Create Category Modal */}
      {createCategoryOpen && (
        <div
          className="fixed inset-0 z-[180] flex items-center justify-center bg-black/70 backdrop-blur-[2px] p-4 animate-backdrop-in"
          onClick={() => setCreateCategoryOpen(false)}
        >
          <form
            onSubmit={handleCreateCategorySubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[420px] bg-[#222328] rounded-xl p-6 shadow-[0_20px_60px_rgba(0,0,0,0.65)] border border-white/[0.08] animate-modal-in"
          >
            <h3 className="text-lg font-bold text-white mb-4">Создать категорию</h3>
            {modalError && (
              <div className="mb-3 px-3 py-2 rounded bg-red-500/15 border border-red-500/40 text-red-300 text-sm">
                {modalError}
              </div>
            )}
            <div className="mb-5">
              <label className="block text-xs font-bold uppercase text-discord-gray-400 mb-2">
                Название категории
              </label>
              <input
                type="text"
                required
                autoFocus
                maxLength={40}
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                placeholder="Игры"
                className="w-full h-10 px-3 rounded bg-[#1e1f22] text-gray-100 outline-none focus:ring-2 focus:ring-discord-blue/60"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreateCategoryOpen(false)}
                className="px-4 py-2 text-sm text-gray-300 hover:underline cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded bg-discord-blue hover:bg-[#4752C4] text-white text-sm font-medium cursor-pointer"
              >
                Создать
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Inline Edit Channel Modal */}
      {editingChannel && (
        <div
          className="fixed inset-0 z-[180] flex items-center justify-center bg-black/70 backdrop-blur-[2px] p-4 animate-backdrop-in"
          onClick={() => setEditingChannel(null)}
        >
          <form
            onSubmit={handleSaveChannelEdit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[460px] bg-[#222328] rounded-xl p-6 shadow-[0_20px_60px_rgba(0,0,0,0.65)] border border-white/[0.08] animate-modal-in"
          >
            <h3 className="text-lg font-bold text-white mb-4">Настройки канала</h3>
            {modalError && (
              <div className="mb-3 px-3 py-2 rounded bg-red-500/15 border border-red-500/40 text-red-300 text-sm">
                {modalError}
              </div>
            )}
            <div className="mb-4">
              <label className="block text-xs font-bold uppercase text-discord-gray-400 mb-1.5">
                Название канала
              </label>
              <input
                type="text"
                required
                maxLength={40}
                value={editChName}
                onChange={(e) => setEditChName(e.target.value)}
                className="w-full h-10 px-3 rounded bg-[#121317] border border-white/[0.06] text-gray-100 outline-none focus:ring-2 focus:ring-discord-blue/60"
              />
            </div>

            <div className="mb-4">
              <label className="block text-xs font-bold uppercase text-discord-gray-400 mb-1.5">
                Тема канала
              </label>
              <textarea
                rows={2}
                maxLength={200}
                value={editChTopic}
                onChange={(e) => setEditChTopic(e.target.value)}
                placeholder="О чём этот канал..."
                className="w-full px-3 py-2 rounded bg-[#121317] border border-white/[0.06] text-sm text-gray-100 outline-none focus:ring-2 focus:ring-discord-blue/60 resize-none"
              />
            </div>

            {editingChannel.type === 'voice' ? (
              <div className="mb-4">
                <label className="block text-xs font-bold uppercase text-discord-gray-400 mb-1.5">
                  Лимит участников (0 = без лимита)
                </label>
                <input
                  type="number"
                  min={0}
                  max={99}
                  value={editChUserLimit}
                  onChange={(e) => setEditChUserLimit(Math.max(0, Math.min(99, Number(e.target.value) || 0)))}
                  className="w-full h-10 px-3 rounded bg-[#121317] border border-white/[0.06] text-sm text-gray-100 outline-none focus:ring-2 focus:ring-discord-blue/60"
                />
              </div>
            ) : (
              <div className="mb-4">
                <label className="block text-xs font-bold uppercase text-discord-gray-400 mb-1.5">
                  Медленный режим (Slowmode)
                </label>
                <select
                  value={editChSlowmode}
                  onChange={(e) => setEditChSlowmode(Number(e.target.value))}
                  className="w-full h-10 px-3 rounded bg-[#121317] border border-white/[0.06] text-sm text-gray-100 outline-none focus:ring-2 focus:ring-discord-blue/60"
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

            <div className="mb-4 p-3 rounded-lg bg-[#1a1b1f] border border-white/[0.06]">
              <label className="flex items-center justify-between cursor-pointer gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-white flex items-center gap-1.5">
                    <Lock className="w-4 h-4 text-discord-gray-300" />
                    Приватный канал
                  </div>
                  <div className="text-xs text-discord-gray-400 mt-0.5">
                    Видят только владелец, администраторы и выбранные роли
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={editChPrivate}
                  onChange={(e) => setEditChPrivate(e.target.checked)}
                  className="w-4 h-4 accent-discord-blue cursor-pointer flex-shrink-0"
                />
              </label>

              {editChPrivate && (
                <div className="mt-3 pt-3 border-t border-white/[0.06] flex flex-col gap-1.5 max-h-[160px] overflow-y-auto scrollbar-thin">
                  {server.roles.length === 0 ? (
                    <div className="text-xs text-discord-gray-400">
                      На сервере пока нет ролей — канал будет виден только владельцу.
                    </div>
                  ) : (
                    server.roles.map((r) => {
                      const checked = editChRoleIds.includes(r.id);
                      return (
                        <label
                          key={r.id}
                          className="flex items-center gap-2 px-2 py-1 rounded hover:bg-white/[0.05] cursor-pointer text-sm"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setEditChRoleIds((prev) =>
                                prev.includes(r.id) ? prev.filter((id) => id !== r.id) : [...prev, r.id]
                              )
                            }
                            className="accent-discord-blue cursor-pointer"
                          />
                          <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: r.color }} />
                          <span className="text-gray-200 truncate">{r.name}</span>
                        </label>
                      );
                    })
                  )}
                </div>
              )}
            </div>

            {/* Channel Permission Overrides Matrix */}
            <div className="mb-4 p-3 rounded-lg bg-[#1a1b1f] border border-white/[0.06]">
              <div className="text-sm font-semibold text-white mb-1">Права ролей в канале</div>
              <div className="text-xs text-discord-gray-400 mb-2.5">
                Переопределяет базовый доступ: ✕ Запретить / • Наследовать / ✓ Разрешить
              </div>
              {server.roles.length === 0 ? (
                <div className="text-xs text-discord-gray-400">Создайте роль в настройках сервера, чтобы настроить права.</div>
              ) : (
                <>
                  <select
                    value={selectedOverrideRoleId || server.roles[0]?.id || ''}
                    onChange={(e) => setSelectedOverrideRoleId(e.target.value)}
                    className="w-full h-9 px-2.5 mb-2.5 rounded bg-[#121317] border border-white/[0.06] text-xs text-gray-100 outline-none"
                  >
                    {server.roles.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                  {(() => {
                    const roleId = selectedOverrideRoleId || server.roles[0]?.id;
                    if (!roleId) return null;
                    const permList: Array<{ key: ChannelPermissionKey; label: string }> =
                      editingChannel.type === 'voice'
                        ? [
                            { key: 'VIEW_CHANNEL', label: 'Просматривать канал' },
                            { key: 'CONNECT_VOICE', label: 'Подключаться к голосу' }
                          ]
                        : [
                            { key: 'VIEW_CHANNEL', label: 'Просматривать канал' },
                            { key: 'SEND_MESSAGES', label: 'Отправлять сообщения' },
                            { key: 'ATTACH_FILES', label: 'Прикреплять файлы' }
                          ];
                    return (
                      <div className="flex flex-col gap-2">
                        {permList.map((perm) => {
                          const st = getRoleOverrideState(roleId, perm.key);
                          return (
                            <div key={perm.key} className="flex items-center justify-between gap-2 text-xs">
                              <span className="text-gray-200 truncate">{perm.label}</span>
                              <div className="flex items-center rounded overflow-hidden border border-white/[0.08] flex-shrink-0">
                                {(['deny', 'inherit', 'allow'] as const).map((mode) => (
                                  <button
                                    key={mode}
                                    type="button"
                                    onClick={() => setRoleOverrideState(roleId, perm.key, mode)}
                                    className={cn(
                                      'w-7 h-6 flex items-center justify-center font-bold cursor-pointer transition-colors',
                                      st === mode
                                        ? mode === 'deny'
                                          ? 'bg-red-600 text-white'
                                          : mode === 'allow'
                                            ? 'bg-emerald-600 text-white'
                                            : 'bg-[#3f4147] text-white'
                                        : 'bg-[#121317] text-discord-gray-400 hover:text-white'
                                    )}
                                  >
                                    {mode === 'deny' ? '✕' : mode === 'allow' ? '✓' : '/'}
                                  </button>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </>
              )}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingChannel(null)}
                className="px-4 py-2 text-sm text-gray-300 hover:underline cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="submit"
                disabled={savingChannel}
                className="px-4 py-2 rounded bg-discord-blue hover:bg-discord-blue-hover text-white text-sm font-medium cursor-pointer disabled:opacity-60"
              >
                {savingChannel ? 'Сохранение...' : 'Сохранить'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Channel right-click context menu */}
      {channelCtx && (() => {
        const ch = channelCtx.channel;
        const mutedNow = isChannelMutedNow(ch.id, { mutedChannels, channelMutedUntil, channelNotifLevel });
        const level = channelNotifLevel[ch.id] || 'all';
        return createPortal(
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              left: Math.min(channelCtx.x, window.innerWidth - 245),
              top: Math.min(channelCtx.y, window.innerHeight - 340)
            }}
            className="fixed z-[320] w-[235px] bg-[#18191e] border border-white/[0.08] rounded-xl shadow-[0_16px_48px_rgba(0,0,0,0.75)] p-1.5 flex flex-col gap-0.5 text-sm animate-popout-in"
          >
            {ch.type === 'text' && (
              <button
                type="button"
                onClick={() => {
                  markChannelAsRead(ch.id);
                  setChannelCtx(null);
                }}
                className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-gray-200 hover:bg-discord-blue hover:text-white cursor-pointer"
              >
                <span>Пометить прочитанным</span>
              </button>
            )}
            <div className="px-2.5 pt-1.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-discord-gray-400">
              Уведомления
            </div>
            <div className="grid grid-cols-3 gap-1 px-1.5 pb-1">
              {([
                { id: 'all', label: 'Все' },
                { id: 'mentions', label: 'Только @' },
                { id: 'none', label: 'Нет' }
              ] as const).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setChannelNotifLevel(ch.id, opt.id);
                    setChannelCtx(null);
                  }}
                  className={cn(
                    'py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors',
                    level === opt.id ? 'bg-discord-blue text-white' : 'bg-[#25272e] text-gray-300 hover:text-white'
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {mutedNow ? (
              <button
                type="button"
                onClick={() => {
                  muteChannelFor(ch.id, 0);
                  setChannelCtx(null);
                }}
                className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-emerald-300 hover:bg-emerald-600 hover:text-white cursor-pointer"
              >
                <span>Включить уведомления</span>
                <Bell className="w-3.5 h-3.5" />
              </button>
            ) : (
              <div className="px-1.5 pb-1">
                <div className="px-1 pb-1 text-[10px] font-bold uppercase tracking-wider text-discord-gray-400">
                  Заглушить на
                </div>
                <div className="flex flex-wrap gap-1">
                  {([
                    { label: '15м', ms: 15 * 60_000 },
                    { label: '1ч', ms: 60 * 60_000 },
                    { label: '8ч', ms: 8 * 60 * 60_000 },
                    { label: '24ч', ms: 24 * 60 * 60_000 },
                    { label: 'Навсегда', ms: 'forever' as const }
                  ]).map((t) => (
                    <button
                      key={t.label}
                      type="button"
                      onClick={() => {
                        muteChannelFor(ch.id, t.ms);
                        setChannelCtx(null);
                      }}
                      className="px-2 py-1 rounded-md bg-[#25272e] hover:bg-discord-blue text-[11px] text-gray-200 hover:text-white cursor-pointer transition-colors"
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="my-1 border-b border-white/[0.06]" />
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(`${window.location.origin}/#channel=${ch.id}`).catch(() => {});
                setChannelCtx(null);
              }}
              className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-gray-200 hover:bg-discord-blue hover:text-white cursor-pointer"
            >
              <span>Копировать ссылку</span>
              <Copy className="w-3.5 h-3.5" />
            </button>
            {canManageChannels && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setChannelCtx(null);
                    handleDuplicateChannel(ch);
                  }}
                  className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-gray-200 hover:bg-discord-blue hover:text-white cursor-pointer"
                >
                  <span>Дублировать канал</span>
                  <Plus className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    setChannelCtx(null);
                    openEditChannel(e, ch);
                  }}
                  className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-gray-200 hover:bg-discord-blue hover:text-white cursor-pointer"
                >
                  <span>Настроить канал</span>
                  <Settings className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    setChannelCtx(null);
                    handleDeleteChannel(e, ch.id);
                  }}
                  className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-red-400 hover:bg-red-600 hover:text-white cursor-pointer"
                >
                  <span>Удалить канал</span>
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>,
          document.body
        );
      })()}

      {/* Category right-click context menu */}
      {categoryCtx &&
        createPortal(
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              left: Math.min(categoryCtx.x, window.innerWidth - 220),
              top: Math.min(categoryCtx.y, window.innerHeight - 200)
            }}
            className="fixed z-[320] w-[210px] bg-[#18191e] border border-white/[0.08] rounded-xl shadow-[0_16px_48px_rgba(0,0,0,0.75)] p-1.5 flex flex-col gap-0.5 text-sm animate-popout-in"
          >
            <button
              type="button"
              onClick={() => {
                const all: Record<string, boolean> = {};
                for (const c of server.categories) all[c.id] = true;
                setCollapsedCats(all);
                setCategoryCtx(null);
              }}
              className="px-2.5 py-1.5 rounded-lg text-left text-gray-200 hover:bg-discord-blue hover:text-white cursor-pointer"
            >
              Свернуть все категории
            </button>
            <button
              type="button"
              onClick={() => {
                setCollapsedCats({});
                setCategoryCtx(null);
              }}
              className="px-2.5 py-1.5 rounded-lg text-left text-gray-200 hover:bg-discord-blue hover:text-white cursor-pointer"
            >
              Развернуть все категории
            </button>
            {canManageChannels && (
              <>
                <div className="my-1 border-b border-white/[0.06]" />
                <button
                  type="button"
                  onClick={() => {
                    setModalError(null);
                    setCreateChannelModal({ categoryId: categoryCtx.categoryId });
                    setCategoryCtx(null);
                  }}
                  className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-gray-200 hover:bg-discord-blue hover:text-white cursor-pointer"
                >
                  <span>Создать канал</span>
                  <Plus className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    const id = categoryCtx.categoryId;
                    setCategoryCtx(null);
                    handleDeleteCategory(e, id);
                  }}
                  className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-red-400 hover:bg-red-600 hover:text-white cursor-pointer"
                >
                  <span>Удалить категорию</span>
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>,
          document.body
        )}

      <ServerEventsModal
        server={server}
        isOpen={eventsModalOpen}
        onClose={() => setEventsModalOpen(false)}
      />

      {/* Voice user volume & moderation context menu */}
      {voiceCtx && (() => {
        const canVoiceMod =
          server.ownerId === currentUser?.id ||
          Boolean(currentUser?.isAdmin) ||
          hasServerPermission(server, currentUser?.id, 'ADMINISTRATOR') ||
          hasServerPermission(server, currentUser?.id, 'KICK_MEMBERS') ||
          hasServerPermission(server, currentUser?.id, 'MANAGE_CHANNELS');
        const getMaxRolePos = (uid: string) => {
          const m = server.members.find((x) => x.userId === uid);
          if (!m || m.roleIds.length === 0) return -1;
          let maxPos = -1;
          for (const rid of m.roleIds) {
            const r = server.roles.find((x) => x.id === rid);
            if (r && r.position > maxPos) maxPos = r.position;
          }
          return maxPos;
        };
        const outranks =
          server.ownerId === currentUser?.id ||
          (server.ownerId !== voiceCtx.userId && getMaxRolePos(currentUser?.id || '') > getMaxRolePos(voiceCtx.userId));
        const showMod = canVoiceMod && outranks;
        const targetEntry = Object.entries(voiceStates).find(([, list]) =>
          list.some((p) => p.userId === voiceCtx.userId)
        );
        const targetChId = targetEntry?.[0];
        const targetVp = targetEntry?.[1].find((p) => p.userId === voiceCtx.userId);
        const otherVoiceChannels = server.channels.filter((c) => c.type === 'voice' && c.id !== targetChId);

        return createPortal(
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              left: Math.max(8, Math.min(voiceCtx.x, window.innerWidth - 236)),
              top: Math.max(8, Math.min(voiceCtx.y, window.innerHeight - (showMod ? 300 : 108)))
            }}
            className="fixed z-[280] w-[228px] bg-[#0e0f12] rounded-lg shadow-[0_12px_32px_rgba(0,0,0,0.65)] border border-white/[0.08] p-2.5 animate-popout-in flex flex-col gap-1.5"
          >
            <div className="px-1">
              <div className="text-[11px] font-bold uppercase text-discord-gray-400 mb-1.5 flex justify-between">
                <span>Громкость</span>
                <span className="text-white">{userVolumes[voiceCtx.userId] ?? 100}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={200}
                value={userVolumes[voiceCtx.userId] ?? 100}
                onChange={(e) => voiceManager.updatePeerVolume(voiceCtx.userId, Number(e.target.value))}
                className="w-full accent-discord-blue cursor-pointer"
              />
            </div>

            {showMod && targetVp && (
              <>
                <div className="my-0.5 border-b border-white/[0.08]" />
                <button
                  type="button"
                  onClick={() => {
                    socketClient.sendVoiceModAction({
                      serverId: server.id,
                      targetUserId: voiceCtx.userId,
                      kind: targetVp.serverMuted ? 'unmute' : 'mute'
                    });
                    setVoiceCtx(null);
                  }}
                  className="flex items-center gap-2 px-2 py-1.5 rounded text-xs text-gray-200 hover:bg-discord-blue hover:text-white text-left cursor-pointer"
                >
                  <MicOff className="w-3.5 h-3.5" />
                  {targetVp.serverMuted ? 'Снять серверный мут' : 'Замутить микрофон (сервер)'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    socketClient.sendVoiceModAction({
                      serverId: server.id,
                      targetUserId: voiceCtx.userId,
                      kind: targetVp.serverDeafened ? 'undeafen' : 'deafen'
                    });
                    setVoiceCtx(null);
                  }}
                  className="flex items-center gap-2 px-2 py-1.5 rounded text-xs text-gray-200 hover:bg-discord-blue hover:text-white text-left cursor-pointer"
                >
                  <Headphones className="w-3.5 h-3.5" />
                  {targetVp.serverDeafened ? 'Включить звук (сервер)' : 'Отключить звук (сервер)'}
                </button>
                {otherVoiceChannels.length > 0 && (
                  <div className="pt-0.5">
                    <div className="px-2 py-0.5 text-[10px] font-bold uppercase text-discord-gray-400">
                      Переместить в...
                    </div>
                    {otherVoiceChannels.slice(0, 5).map((dest) => (
                      <button
                        key={dest.id}
                        type="button"
                        onClick={() => {
                          socketClient.sendVoiceModAction({
                            serverId: server.id,
                            targetUserId: voiceCtx.userId,
                            kind: 'move',
                            targetChannelId: dest.id
                          });
                          setVoiceCtx(null);
                        }}
                        className="w-full flex items-center gap-2 px-2 py-1.5 rounded text-xs text-gray-200 hover:bg-white/10 text-left cursor-pointer"
                      >
                        <Volume2 className="w-3.5 h-3.5 text-discord-gray-400 flex-shrink-0" />
                        <span className="truncate">{dest.name}</span>
                      </button>
                    ))}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => {
                    socketClient.sendVoiceModAction({
                      serverId: server.id,
                      targetUserId: voiceCtx.userId,
                      kind: 'disconnect'
                    });
                    setVoiceCtx(null);
                  }}
                  className="flex items-center gap-2 px-2 py-1.5 rounded text-xs text-red-400 hover:bg-red-500/20 text-left cursor-pointer"
                >
                  <PhoneOff className="w-3.5 h-3.5" />
                  Отключить от канала
                </button>
              </>
            )}
          </div>,
          document.body
        );
      })()}

      <UserPanel />

      {nicknameModalOpen &&
        createPortal(
          <div
            onClick={() => setNicknameModalOpen(false)}
            className="fixed inset-0 z-[270] flex items-center justify-center bg-black/70 backdrop-blur-[2px] p-4 animate-backdrop-in"
          >
            <form
              onClick={(e) => e.stopPropagation()}
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  const res = await api.setMyServerNickname(server.id, nicknameInput.trim() || null);
                  upsertServer(res.server);
                  setNicknameModalOpen(false);
                } catch (err) {
                  console.error('Failed to update server nickname:', err);
                }
              }}
              className="w-full max-w-[380px] bg-[#222328] rounded-xl p-5 border border-white/[0.08] shadow-2xl animate-modal-in"
            >
              <h3 className="text-base font-bold text-white mb-1">Ник на сервере</h3>
              <p className="text-xs text-discord-gray-400 mb-4">
                Этот ник будет виден только участникам «{server.name}».
              </p>
              <input
                type="text"
                maxLength={32}
                value={nicknameInput}
                onChange={(e) => setNicknameInput(e.target.value)}
                placeholder={currentUser?.displayName || 'Ваш ник'}
                className="w-full h-9 px-3 rounded bg-[#1e1f22] text-sm text-gray-100 outline-none border border-white/[0.06] focus:border-discord-blue mb-4"
              />
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setNicknameInput('')}
                  className="text-xs text-discord-gray-400 hover:text-white hover:underline cursor-pointer"
                >
                  Сбросить
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setNicknameModalOpen(false)}
                    className="px-3 py-1.5 text-sm text-gray-300 hover:text-white cursor-pointer"
                  >
                    Отмена
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 rounded bg-discord-blue hover:bg-discord-blue-hover text-white text-sm font-medium cursor-pointer"
                  >
                    Сохранить
                  </button>
                </div>
              </div>
            </form>
          </div>,
          document.body
        )}
    </div>
  );
}

function ChannelItem({
  name,
  type,
  isStage,
  isPrivate,
  isMuted,
  isActive,
  hasUnread,
  mentions = 0,
  voiceCount = 0,
  userLimit = 0,
  canManage,
  onClick,
  onOpenChat,
  onEdit,
  onDelete
}: {
  name: string;
  type: 'text' | 'voice' | 'forum';
  isStage?: boolean;
  isPrivate?: boolean;
  isMuted?: boolean;
  isActive: boolean;
  hasUnread?: boolean;
  mentions?: number;
  voiceCount?: number;
  userLimit?: number;
  canManage: boolean;
  onClick: () => void;
  onOpenChat?: (e: React.MouseEvent) => void;
  onEdit: (e: React.MouseEvent) => void;
  onDelete: (e: React.MouseEvent) => void;
}) {
  return (
    <div
      onClick={onClick}
      className={cn(
        'relative mx-2 px-2 py-[6px] rounded-[4px] cursor-pointer flex items-center gap-1.5 mb-0.5 group transition-colors min-w-0',
        isActive
          ? 'bg-[var(--bg-modifier-selected)] text-white'
          : hasUnread
            ? 'text-white font-semibold hover:bg-[var(--bg-modifier-hover)]'
            : isMuted
              ? 'text-[var(--text-faint)] hover:bg-[var(--bg-modifier-hover)] hover:text-[var(--text-normal)]'
              : 'text-[var(--text-muted)] hover:bg-[var(--bg-modifier-hover)] hover:text-[var(--text-normal)]'
      )}
    >
      {hasUnread && !isActive && (
        <span className="absolute -left-2 top-1/2 -translate-y-1/2 w-1 h-2 bg-white rounded-r" />
      )}
      {isPrivate ? (
        <Lock className={cn('w-4 h-4 flex-shrink-0', hasUnread && !isActive ? 'text-gray-200' : 'text-discord-gray-400')} />
      ) : type === 'forum' ? (
        <MessagesSquare className={cn('w-4 h-4 flex-shrink-0', hasUnread && !isActive ? 'text-gray-200' : 'text-discord-gray-400')} />
      ) : type === 'text' ? (
        <Hash className={cn('w-5 h-5 flex-shrink-0', hasUnread && !isActive ? 'text-gray-200' : 'text-discord-gray-400')} />
      ) : isStage ? (
        <Radio className={cn('w-5 h-5 flex-shrink-0', voiceCount > 0 ? 'text-green-400' : 'text-discord-gray-400')} />
      ) : (
        <Volume2 className="w-5 h-5 text-discord-gray-400 flex-shrink-0" />
      )}
      <span className="font-medium truncate flex-1 min-w-0">{name}</span>
      {isStage && voiceCount > 0 && (
        <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-green-500/20 text-green-300 flex-shrink-0">
          ТРИБУНА
        </span>
      )}
      {type === 'voice' && userLimit > 0 && (
        <span
          className={cn(
            'text-[10px] font-semibold px-1.5 py-0.5 rounded bg-black/30 tabular-nums flex-shrink-0',
            voiceCount >= userLimit ? 'text-red-400' : 'text-discord-gray-300'
          )}
        >
          {voiceCount} / {userLimit}
        </span>
      )}
      {isMuted && !mentions && (
        <BellOff className="w-3.5 h-3.5 text-discord-gray-400/70 flex-shrink-0 group-hover:hidden" />
      )}
      {mentions > 0 && (
        <span className="min-w-[16px] h-[16px] px-1 rounded-full bg-[#f23f43] text-[10px] font-bold text-white flex items-center justify-center flex-shrink-0 tabular-nums">
          {mentions}
        </span>
      )}
      {type === 'voice' && onOpenChat && (
        <button
          type="button"
          onClick={onOpenChat}
          title="Открыть чат"
          className="hidden group-hover:flex p-0.5 text-discord-gray-400 hover:text-white transition-colors cursor-pointer flex-shrink-0"
        >
          <MessageSquare className="w-3.5 h-3.5" />
        </button>
      )}
      {canManage && (
        <div className="hidden group-hover:flex items-center gap-0.5 flex-shrink-0">
          <button
            type="button"
            onClick={onEdit}
            title="Настройки канала"
            className="p-0.5 text-discord-gray-400 hover:text-white transition-colors cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onDelete}
            title="Удалить канал"
            className="p-0.5 text-discord-gray-400 hover:text-red-400 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

function UserPanel() {
  const {
    setSettingsOpen,
    isMuted,
    isDeafened,
    toggleMute,
    toggleDeafen,
    setUserPopout,
    isConnected,
    currentUser,
    activeVoiceChannelId,
    voicePingMs,
    servers,
    dms,
    users,
    setActiveServer,
    setActiveChannel,
    setActiveDm
  } = useAppStore();
  const [diagOpen, setDiagOpen] = useState(false);
  const [diagRect, setDiagRect] = useState<DOMRect | null>(null);
  const [diagData, setDiagData] = useState<{
    avgRttMs: number | null;
    packetLossPct: number | null;
    bitrateKbps: number | null;
    codec: string;
    peers: Array<{ userId: string; state: string; rttMs: number | null }>;
  } | null>(null);

  useEffect(() => {
    if (!activeVoiceChannelId) {
      setDiagOpen(false);
      return;
    }
    if (!diagOpen) return;
    let mounted = true;
    const poll = async () => {
      const res = await voiceManager.getVoiceDiagnostics();
      if (mounted) setDiagData(res);
    };
    poll();
    const timer = setInterval(poll, 1500);
    const close = () => setDiagOpen(false);
    window.addEventListener('click', close);
    return () => {
      mounted = false;
      clearInterval(timer);
      window.removeEventListener('click', close);
    };
  }, [diagOpen, activeVoiceChannelId]);
  const displayName = currentUser?.displayName || currentUser?.username || 'User';
  const avatarLetter = displayName.charAt(0).toUpperCase();
  const avatarSrc = resolveAssetUrl(currentUser?.avatarUrl);
  const status = !isConnected ? 'idle' : (currentUser?.status || 'online');
  const subtitle = !isConnected
    ? 'Подключение...'
    : (currentUser?.customStatus || STATUS_LABELS[status] || 'В сети');

  const voiceTarget = (() => {
    if (!activeVoiceChannelId) return null;
    for (const s of servers) {
      const ch = s.channels.find((c) => c.id === activeVoiceChannelId);
      if (ch) {
        return {
          label: `${ch.name} / ${s.name}`,
          go: () => {
            setActiveServer(s.id);
            setActiveChannel(ch.id);
          }
        };
      }
    }
    const dm = dms.find((d) => d.id === activeVoiceChannelId);
    if (dm) {
      const otherId = dm.memberIds.find((id) => id !== currentUser?.id);
      const other = users.find((u) => u.id === otherId) || dm.members?.find((m) => m.id === otherId);
      const label = dm.type === 'group' ? (dm.name || 'Групповой звонок') : (other?.displayName || 'Личный звонок');
      return {
        label,
        go: () => setActiveDm(dm.id)
      };
    }
    return { label: 'Голосовой канал', go: () => {} };
  })();

  const pingColor =
    voicePingMs === null
      ? 'text-emerald-400'
      : voicePingMs < 80
        ? 'text-emerald-400'
        : voicePingMs < 180
          ? 'text-amber-400'
          : 'text-red-400';

  return (
    <div className="flex flex-col flex-shrink-0 bg-[var(--bg-secondary-alt)] border-t border-[var(--border-subtle)]">
      {activeVoiceChannelId && (
        <div className="border-b border-[var(--border-subtle)] px-2.5 py-2 flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setDiagRect(e.currentTarget.getBoundingClientRect());
                setDiagOpen((v) => !v);
              }}
              title="Диагностика голосовой связи"
              className={cn('text-xs font-bold leading-tight truncate flex items-center gap-1 cursor-pointer hover:underline', pingColor)}
            >
              <Signal className="w-3.5 h-3.5 flex-shrink-0" />
              <span>Голосовая связь</span>
              {voicePingMs !== null && (
                <span className="text-[10px] font-medium opacity-90 tabular-nums">{voicePingMs} мс</span>
              )}
            </button>
            <button
              type="button"
              onClick={() => voiceTarget?.go()}
              title="Перейти в окно звонка"
              className="text-[11px] text-discord-gray-400 hover:text-gray-200 hover:underline truncate leading-tight transition-colors cursor-pointer block max-w-full text-left"
            >
              {voiceTarget?.label}
            </button>
          </div>
          <div className="flex items-center gap-0.5 flex-shrink-0">
            <SoundboardPopover size="sm" align="up" />
            <button
              type="button"
              onClick={() => voiceManager.leaveChannel()}
              title="Отключиться"
              className="p-1.5 rounded-md hover:bg-red-500/20 text-discord-gray-300 hover:text-red-400 cursor-pointer flex-shrink-0 transition-all active:scale-95"
            >
              <PhoneOff className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
      {diagOpen &&
        diagRect &&
        createPortal(
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ left: Math.max(12, diagRect.left), bottom: window.innerHeight - diagRect.top + 8 }}
            className="fixed z-[280] w-[260px] bg-[#111214] rounded-xl border border-white/[0.1] shadow-[0_16px_40px_rgba(0,0,0,0.75)] p-3.5 text-xs animate-popout-in"
          >
            <div className="flex items-center justify-between mb-2.5">
              <span className="font-bold text-white flex items-center gap-1.5">
                <Signal className={cn('w-3.5 h-3.5', pingColor)} />
                Диагностика голоса
              </span>
              <span className="text-[10px] uppercase px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-bold">
                WebRTC P2P
              </span>
            </div>
            <div className="space-y-1.5 text-discord-gray-300">
              <div className="flex justify-between">
                <span>Задержка (RTT):</span>
                <span className="font-mono text-white">{diagData?.avgRttMs !== null && diagData?.avgRttMs !== undefined ? `${diagData.avgRttMs} мс` : '—'}</span>
              </div>
              <div className="flex justify-between">
                <span>Потеря пакетов:</span>
                <span className="font-mono text-white">{diagData?.packetLossPct !== null && diagData?.packetLossPct !== undefined ? `${diagData.packetLossPct}%` : '0%'}</span>
              </div>
              <div className="flex justify-between">
                <span>Аудиокодек:</span>
                <span className="font-mono text-white">{diagData?.codec || 'Opus 48kHz'}</span>
              </div>
              <div className="flex justify-between">
                <span>Подключений (пиров):</span>
                <span className="font-mono text-white">{diagData?.peers.length ?? 0}</span>
              </div>
            </div>
            {diagData && diagData.peers.length > 0 && (
              <div className="mt-2.5 pt-2 border-t border-white/[0.08] space-y-1 max-h-[110px] overflow-y-auto scrollbar-thin">
                {diagData.peers.map((p) => {
                  const u = users.find((x) => x.id === p.userId);
                  return (
                    <div key={p.userId} className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="truncate text-gray-200">{u?.displayName || 'Участник'}</span>
                      <span className={cn('font-mono flex-shrink-0', p.state === 'connected' ? 'text-emerald-400' : 'text-amber-400')}>
                        {p.rttMs !== null ? `${p.rttMs} мс` : p.state}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>,
          document.body
        )}
      <div className="h-[52px] flex items-center px-2 gap-1.5 flex-shrink-0 min-w-0">
        <div
          onClick={(e) => {
            e.stopPropagation();
            setUserPopout({
              rect: e.currentTarget.getBoundingClientRect(),
              member: currentUser || { name: displayName, status },
              position: 'top',
              isSelf: true
            });
          }}
          className="flex items-center gap-2 flex-1 min-w-0 hover:bg-[var(--bg-modifier-hover)] p-1 rounded-[4px] cursor-pointer group transition-colors"
        >
          <div className="w-8 h-8 rounded-full bg-discord-blue relative flex-shrink-0 flex items-center justify-center text-white text-xs font-bold">
            {avatarSrc ? (
              <img src={avatarSrc} alt={displayName} className="w-full h-full object-cover rounded-full" />
            ) : (
              avatarLetter
            )}
            <StatusBadge status={status} size={15} cutoutColor="var(--bg-secondary-alt)" className="absolute -bottom-0.5 -right-0.5" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-[13px] font-bold truncate leading-tight text-gray-100">{displayName}</div>
            <div className="text-[11px] text-discord-gray-400 truncate leading-tight">
              {subtitle}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-0.5 text-discord-gray-300 flex-shrink-0">
          <button
            type="button"
            title={isMuted ? 'Включить микрофон (Ctrl+Shift+M)' : 'Выключить микрофон (Ctrl+Shift+M)'}
            onClick={() => {
              toggleMute();
              setTimeout(() => voiceManager.syncMuteDeafen(), 0);
            }}
            className={cn(
              'p-1.5 rounded-md transition-all active:scale-95 relative cursor-pointer',
              isMuted
                ? 'bg-red-500/15 text-red-400 hover:bg-red-500/25'
                : 'hover:bg-white/[0.08] hover:text-white'
            )}
          >
            {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>
          <button
            type="button"
            title={isDeafened ? 'Включить звук (Ctrl+Shift+D)' : 'Выключить звук (Ctrl+Shift+D)'}
            onClick={() => {
              toggleDeafen();
              setTimeout(() => voiceManager.syncMuteDeafen(), 0);
            }}
            className={cn(
              'p-1.5 rounded-md transition-all active:scale-95 relative cursor-pointer',
              isDeafened
                ? 'bg-red-500/15 text-red-400 hover:bg-red-500/25'
                : 'hover:bg-white/[0.08] hover:text-white'
            )}
          >
            <Headphones className="w-4 h-4" />
            {isDeafened && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <div className="w-[18px] h-[2px] bg-[#15161a] absolute transform -rotate-45"></div>
                <div className="w-[16px] h-[2px] bg-red-400 absolute transform -rotate-45"></div>
              </div>
            )}
          </button>
          <button
            type="button"
            title="Настройки пользователя"
            onClick={() => setSettingsOpen(true)}
            className="p-1.5 hover:bg-white/[0.08] hover:text-white rounded-md transition-all active:scale-95 cursor-pointer"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
