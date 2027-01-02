import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Ban,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Gamepad2,
  MoreHorizontal,
  Music,
  Pencil,
  Plus,
  Smile,
  User as UserIcon,
  UserMinus,
  UserPlus,
  X
} from 'lucide-react';
import { api, resolveAssetUrl } from '../../lib/api';
import type { UserStatus } from '../../lib/api';
import { socketClient } from '../../lib/socket';
import { cn } from '../../lib/utils';
import { hasServerPermission, useAppStore } from '../../store/useAppStore';
import { EmojiPicker } from '../chat/EmojiPicker';
import { MarkdownContent } from '../chat/MarkdownContent';
import { buildProfileThemeStyle, ProfileBadges } from '../common/ProfileBadges';
import { AvatarDecorationOverlay, ConnectionsList, ProfileEffectOverlay } from '../common/ProfileDecorations';
import { StyledDisplayName } from '../common/StyledDisplayName';
import { STATUS_LABELS, StatusBadge } from '../common/StatusBadge';

const STATUS_OPTIONS: Array<{ value: Exclude<UserStatus, 'offline'>; label: string; hint?: string }> = [
  { value: 'online', label: 'В сети' },
  { value: 'idle', label: 'Не активен' },
  { value: 'dnd', label: 'Не беспокоить', hint: 'Уведомления отключены' },
  { value: 'invisible', label: 'Невидимый', hint: 'Вы отображаетесь не в сети' }
];

function pluralizeMutualServers(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return `${count} общий сервер`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${count} общих сервера`;
  return `${count} общих серверов`;
}

export function UserProfilePopout() {
  const {
    userPopout,
    setUserPopout,
    setProfileModalUserId,
    openSettingsTab,
    users,
    currentUser,
    setCurrentUser,
    activeServerId,
    servers,
    userActivities,
    upsertServer,
    upsertDm,
    setActiveDm,
    addMessage,
    relationships,
    setRelationship
  } = useAppStore();

  const popoutRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ left: number; top: number } | null>(null);
  const [customStatusInput, setCustomStatusInput] = useState('');
  const [statusExpiryChoice, setStatusExpiryChoice] = useState<'never' | '30' | '60' | '240' | 'today'>('never');
  const [editingBubble, setEditingBubble] = useState(false);
  const [statusMenuOpen, setStatusMenuOpen] = useState(false);
  const [topMenuOpen, setTopMenuOpen] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [quickDmText, setQuickDmText] = useState('');
  const [quickEmojiOpen, setQuickEmojiOpen] = useState(false);
  const [rolesExpanded, setRolesExpanded] = useState(false);
  const [savingStatus, setSavingStatus] = useState(false);
  const [rolePickerOpen, setRolePickerOpen] = useState(false);

  const memberRaw = userPopout?.member;
  const isSelf = Boolean(userPopout?.isSelf || (memberRaw?.id && currentUser?.id && memberRaw.id === currentUser.id));

  const resolvedMember = (() => {
    if (!memberRaw) return null;
    if (isSelf && currentUser) return currentUser;
    if (memberRaw.id) {
      const found = users.find((u) => u.id === memberRaw.id);
      if (found) return found;
    }
    return memberRaw;
  })();

  useEffect(() => {
    setRolePickerOpen(false);
    setStatusMenuOpen(false);
    setTopMenuOpen(false);
    setEditingBubble(false);
    setCopiedId(false);
    setQuickDmText('');
    setQuickEmojiOpen(false);
    setRolesExpanded(false);
    if (isSelf && currentUser) {
      setCustomStatusInput(currentUser.customStatus || '');
    }
  }, [isSelf, currentUser, userPopout]);

  useEffect(() => {
    if (!userPopout) return;
    const handleClick = (e: MouseEvent) => {
      if (popoutRef.current && !popoutRef.current.contains(e.target as Node)) {
        setUserPopout(null);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (quickEmojiOpen) {
          setQuickEmojiOpen(false);
        } else if (editingBubble) {
          setEditingBubble(false);
        } else {
          setUserPopout(null);
        }
      }
    };
    const timer = setTimeout(() => {
      window.addEventListener('click', handleClick);
      window.addEventListener('keydown', handleEsc);
    }, 0);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('click', handleClick);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [userPopout, setUserPopout, editingBubble, quickEmojiOpen]);

  useLayoutEffect(() => {
    if (!userPopout || !popoutRef.current) {
      setCoords(null);
      return;
    }
    const { rect, position } = userPopout;
    const width = popoutRef.current.offsetWidth || 310;
    const height = popoutRef.current.offsetHeight || 440;
    const margin = 12;

    let finalX = 0;
    let finalY = 0;

    if (position === 'left') {
      finalX = rect.left - width - 12;
      if (finalX < margin) finalX = rect.right + 12;
      finalY = rect.top;
    } else if (position === 'right') {
      finalX = rect.right + 12;
      if (finalX + width > window.innerWidth - margin) finalX = rect.left - width - 12;
      finalY = rect.top;
    } else {
      finalX = rect.left;
      finalY = rect.top - height - 12;
      if (finalY < margin) finalY = rect.bottom + 12;
    }

    finalX = Math.max(margin, Math.min(finalX, window.innerWidth - width - margin));
    finalY = Math.max(margin, Math.min(finalY, window.innerHeight - height - margin));
    setCoords({ left: finalX, top: finalY });
  }, [userPopout, rolePickerOpen, statusMenuOpen, editingBubble, rolesExpanded, quickEmojiOpen, isSelf]);

  if (!userPopout || !resolvedMember) return null;
  const { rect, position } = userPopout;

  const activeServer = activeServerId && activeServerId !== 'home'
    ? servers.find((s) => s.id === activeServerId)
    : undefined;
  const serverMember = activeServer && resolvedMember.id
    ? activeServer.members.find((m) => m.userId === resolvedMember.id)
    : undefined;
  const displayName = serverMember?.nickname || resolvedMember.displayName || resolvedMember.name || 'Пользователь';
  const username = resolvedMember.username || displayName.toLowerCase();
  const pronouns = resolvedMember.pronouns || '';
  const bio = serverMember?.bio || resolvedMember.bio || resolvedMember.activity || '';
  const customStatus = resolvedMember.customStatus || '';
  const bannerColor = resolvedMember.bannerColor || '#5865F2';
  const bannerSrc = resolveAssetUrl(serverMember?.bannerUrl || resolvedMember.bannerUrl);
  const avatarSrc = resolveAssetUrl(serverMember?.avatarUrl || resolvedMember.avatarUrl);
  const status: UserStatus = resolvedMember.status || 'online';

  const theme = buildProfileThemeStyle(
    resolvedMember.profileThemePrimary,
    resolvedMember.profileThemeAccent
  );

  // Mutual servers (for other users)
  const mutualServers = !isSelf && resolvedMember.id
    ? servers.filter((s) => s.members.some((m) => m.userId === resolvedMember.id))
    : [];
  const sortedServerRoles = activeServer
    ? [...activeServer.roles].sort((a, b) => b.position - a.position)
    : [];
  const memberRoles = serverMember
    ? sortedServerRoles.filter((r) => serverMember.roleIds.includes(r.id))
    : [];
  const visibleRoles = rolesExpanded || memberRoles.length <= 4 ? memberRoles : memberRoles.slice(0, 4);
  const hiddenRoleCount = memberRoles.length - visibleRoles.length;
  const getHighestRolePos = (userId?: string | null): number => {
    if (!activeServer || !userId) return -1;
    const m = activeServer.members.find((x) => x.userId === userId);
    if (!m || m.roleIds.length === 0) return -1;
    let maxPos = -1;
    for (const rId of m.roleIds) {
      const r = activeServer.roles.find((x) => x.id === rId);
      if (r && r.position > maxPos) maxPos = r.position;
    }
    return maxPos;
  };
  const isActorOwner = Boolean(activeServer && activeServer.ownerId === currentUser?.id);
  const isTargetOwner = Boolean(activeServer && serverMember && activeServer.ownerId === serverMember.userId);
  const actorHighestPos = getHighestRolePos(currentUser?.id);
  const targetHighestPos = getHighestRolePos(serverMember?.userId);
  const actorOutranksTarget = Boolean(
    activeServer && serverMember && (isActorOwner || (!isTargetOwner && (isSelf || actorHighestPos > targetHighestPos)))
  );
  const canManageRoles = Boolean(
    activeServer &&
      serverMember &&
      actorOutranksTarget &&
      hasServerPermission(activeServer, currentUser?.id, 'MANAGE_ROLES')
  );
  const canManageSpecificRole = (rolePosition: number) =>
    canManageRoles && (isActorOwner || rolePosition < actorHighestPos);
  const availableRoles = serverMember
    ? sortedServerRoles.filter((r) => !serverMember.roleIds.includes(r.id) && canManageSpecificRole(r.position))
    : [];
  const showRolesSection = memberRoles.length > 0 || (canManageRoles && availableRoles.length > 0);

  const fallbackWidth = 310;
  const fallbackHeight = isSelf ? 480 : 420;
  let finalX = position === 'left' ? rect.left - fallbackWidth - 12 : position === 'right' ? rect.right + 12 : rect.left;
  let finalY = position === 'top' ? rect.top - fallbackHeight - 12 : rect.top;
  finalX = Math.max(12, Math.min(finalX, window.innerWidth - fallbackWidth - 12));
  finalY = Math.max(12, Math.min(finalY, window.innerHeight - fallbackHeight - 12));

  const renderedX = coords ? coords.left : finalX;
  const renderedY = coords ? coords.top : finalY;

  const handleStatusChange = async (nextStatus: Exclude<UserStatus, 'offline'>) => {
    if (!currentUser || savingStatus) return;
    setSavingStatus(true);
    try {
      const { user } = await api.updateProfile({ status: nextStatus });
      setCurrentUser(user);
      socketClient.setStatus(nextStatus);
      setStatusMenuOpen(false);
    } catch (err) {
      console.error('Failed to update status:', err);
    } finally {
      setSavingStatus(false);
    }
  };

  const saveCustomStatus = async (value: string) => {
    if (!currentUser) return;
    const clean = value.trim();
    let customStatusExpiresAt: number | null = null;
    if (clean && statusExpiryChoice !== 'never') {
      if (statusExpiryChoice === 'today') {
        const end = new Date();
        end.setHours(23, 59, 59, 999);
        customStatusExpiresAt = end.getTime();
      } else {
        customStatusExpiresAt = Date.now() + Number(statusExpiryChoice) * 60_000;
      }
    }
    try {
      const { user } = await api.updateProfile({
        customStatus: clean,
        customStatusExpiresAt
      });
      setCurrentUser(user);
      setEditingBubble(false);
    } catch (err) {
      console.error('Failed to update custom status:', err);
    }
  };

  const handleToggleRole = async (roleId: string) => {
    if (!activeServer || !serverMember) return;
    const has = serverMember.roleIds.includes(roleId);
    const nextRoleIds = has
      ? serverMember.roleIds.filter((id) => id !== roleId)
      : [...serverMember.roleIds, roleId];
    try {
      const res = await api.setMemberRoles(activeServer.id, serverMember.userId, nextRoleIds);
      upsertServer(res.server);
      if (!has && availableRoles.length <= 1) {
        setRolePickerOpen(false);
      }
    } catch (err) {
      console.error('Failed to update member role:', err);
    }
  };

  const handleCopyUserId = async () => {
    if (!resolvedMember.id) return;
    try {
      await navigator.clipboard.writeText(resolvedMember.id);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleSendQuickDm = async () => {
    if (!resolvedMember.id) return;
    const text = quickDmText.trim();
    if (!text) return;
    try {
      const { dm } = await api.openDirectDm(resolvedMember.id);
      upsertDm(dm);
      setActiveDm(dm.id);
      addMessage(dm.id, text);
      socketClient.sendMessage(dm.id, text);
      setQuickDmText('');
      setUserPopout(null);
    } catch (err) {
      console.error('Quick DM failed:', err);
    }
  };

  const showBubble = isSelf || Boolean(customStatus);

  return createPortal(
    <div
      ref={popoutRef}
      className={cn(
        'fixed z-[260] w-[310px] max-w-[calc(100vw-24px)] max-h-[calc(100vh-24px)] overflow-y-auto scrollbar-thin rounded-[14px] shadow-[0_18px_50px_rgba(0,0,0,0.7)] border-2 animate-popout-in',
        !theme.hasTheme && 'bg-[var(--bg-floating)] border-[var(--border-subtle)]'
      )}
      style={{
        left: renderedX,
        top: renderedY,
        ...(theme.hasTheme ? theme.cardStyle : {})
      }}
      onClick={(e) => {
        e.stopPropagation();
        if (topMenuOpen) setTopMenuOpen(false);
        if (quickEmojiOpen) setQuickEmojiOpen(false);
      }}
    >
      {/* Profile Effect Overlay */}
      <ProfileEffectOverlay effect={resolvedMember.profileEffect} />
      {/* Tall Banner */}
      <div className="h-[105px] relative flex-shrink-0" style={{ backgroundColor: bannerColor }}>
        {bannerSrc && (
          <img src={bannerSrc} alt="Banner" className="w-full h-full object-cover" />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-black/10 via-transparent to-black/35 pointer-events-none" />

        {/* Top-right ... menu */}
        {resolvedMember.id && (
          <div className="absolute top-2.5 right-2.5 z-40 flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
            {!isSelf && (
              <button
                type="button"
                onClick={() => {
                  setProfileModalUserId(resolvedMember.id, 'about');
                  setUserPopout(null);
                }}
                title="Открыть полный профиль"
                className="w-8 h-8 rounded-full bg-black/55 hover:bg-black/80 text-white flex items-center justify-center cursor-pointer transition-colors"
              >
                <UserIcon className="w-4 h-4" />
              </button>
            )}
            <div className="relative">
              <button
                type="button"
                onClick={() => setTopMenuOpen((v) => !v)}
                title="Действия"
                className="w-8 h-8 rounded-full bg-black/55 hover:bg-black/80 text-white flex items-center justify-center cursor-pointer transition-colors"
              >
                <MoreHorizontal className="w-4 h-4" />
              </button>
              {topMenuOpen && (
                <div className="absolute right-0 mt-1.5 w-48 z-50 bg-[#111214] border border-white/[0.08] rounded-lg shadow-2xl p-1 flex flex-col gap-0.5 text-xs animate-popout-in">
                  <button
                    type="button"
                    onClick={() => {
                      setTopMenuOpen(false);
                      setProfileModalUserId(resolvedMember.id, 'about');
                      setUserPopout(null);
                    }}
                    className="flex items-center gap-2 px-2.5 py-2 rounded text-gray-200 hover:bg-discord-blue hover:text-white text-left cursor-pointer"
                  >
                    <UserIcon className="w-3.5 h-3.5" />
                    Открыть полный профиль
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleCopyUserId();
                      setTopMenuOpen(false);
                    }}
                    className="flex items-center gap-2 px-2.5 py-2 rounded text-gray-200 hover:bg-discord-blue hover:text-white text-left cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Копировать ID
                  </button>
                  {!isSelf && resolvedMember.id && (() => {
                    const rel = relationships[resolvedMember.id]?.status;
                    return (
                      <>
                        <div className="my-0.5 border-b border-white/[0.08]" />
                        {rel === 'friend' ? (
                          <button
                            type="button"
                            onClick={() => {
                              setTopMenuOpen(false);
                              api.removeRelationship(resolvedMember.id).then(() => setRelationship(resolvedMember.id, null)).catch(() => {});
                            }}
                            className="flex items-center gap-2 px-2.5 py-2 rounded text-red-400 hover:bg-red-500/20 text-left cursor-pointer"
                          >
                            <UserMinus className="w-3.5 h-3.5" />
                            Удалить из друзей
                          </button>
                        ) : rel === 'pending_in' ? (
                          <button
                            type="button"
                            onClick={() => {
                              setTopMenuOpen(false);
                              api.acceptFriendRequest(resolvedMember.id).then((r) => r.relationship && setRelationship(resolvedMember.id, r.relationship)).catch(() => {});
                            }}
                            className="flex items-center gap-2 px-2.5 py-2 rounded text-emerald-400 hover:bg-emerald-500/20 text-left cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Принять заявку
                          </button>
                        ) : rel === 'pending_out' ? (
                          <button
                            type="button"
                            onClick={() => {
                              setTopMenuOpen(false);
                              api.removeRelationship(resolvedMember.id).then(() => setRelationship(resolvedMember.id, null)).catch(() => {});
                            }}
                            className="flex items-center gap-2 px-2.5 py-2 rounded text-gray-300 hover:bg-white/10 text-left cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                            Запрос отправлен
                          </button>
                        ) : rel !== 'blocked' ? (
                          <button
                            type="button"
                            onClick={() => {
                              setTopMenuOpen(false);
                              api.sendFriendRequest({ userId: resolvedMember.id }).then((r) => r.relationship && setRelationship(resolvedMember.id, r.relationship)).catch(() => {});
                            }}
                            className="flex items-center gap-2 px-2.5 py-2 rounded text-emerald-400 hover:bg-emerald-500/20 text-left cursor-pointer"
                          >
                            <UserPlus className="w-3.5 h-3.5" />
                            Добавить в друзья
                          </button>
                        ) : null}
                        {rel === 'blocked' ? (
                          <button
                            type="button"
                            onClick={() => {
                              setTopMenuOpen(false);
                              api.unblockUser(resolvedMember.id).then(() => setRelationship(resolvedMember.id, null)).catch(() => {});
                            }}
                            className="flex items-center gap-2 px-2.5 py-2 rounded text-emerald-400 hover:bg-emerald-500/20 text-left cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Разблокировать
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setTopMenuOpen(false);
                              api.blockUser(resolvedMember.id).then((r) => setRelationship(resolvedMember.id, r.relationship)).catch(() => {});
                            }}
                            className="flex items-center gap-2 px-2.5 py-2 rounded text-red-400 hover:bg-red-500/20 text-left cursor-pointer"
                          >
                            <Ban className="w-3.5 h-3.5" />
                            Заблокировать
                          </button>
                        )}
                      </>
                    );
                  })()}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Avatar */}
        <div
          onClick={() => {
            if (!resolvedMember.id) return;
            setProfileModalUserId(resolvedMember.id, 'about');
            setUserPopout(null);
          }}
          title={resolvedMember.id ? 'Открыть полный профиль' : undefined}
          className={cn(
            'absolute -bottom-10 left-4 w-[82px] h-[82px] rounded-full border-[6px] border-[#111216] bg-discord-blue flex items-center justify-center text-3xl font-bold text-white shadow-md group z-10',
            resolvedMember.id && 'cursor-pointer'
          )}
        >
          {avatarSrc ? (
            <img src={avatarSrc} alt={displayName} className="w-full h-full object-cover rounded-full" />
          ) : (
            displayName.charAt(0).toUpperCase()
          )}
          <AvatarDecorationOverlay decoration={resolvedMember.avatarDecoration} />
          {resolvedMember.id && (
            <div className="absolute inset-0 rounded-full bg-black/55 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-[10px] font-bold uppercase tracking-wider text-white">
              Профиль
            </div>
          )}
          <StatusBadge
            status={status}
            size={22}
            cutoutColor="#111216"
            className="absolute -bottom-0.5 -right-0.5"
          />
        </div>

        {/* Thought Bubble (Status Bubble) */}
        {showBubble && (
          <div className="absolute left-[106px] right-3 -bottom-8 z-20 flex items-start gap-1">
            <div className="flex flex-col items-center gap-0.5 mt-2 flex-shrink-0">
              <span className="w-2.5 h-2.5 rounded-full bg-[#18191e]/95 border border-white/[0.08] shadow" />
              <span className="w-1.5 h-1.5 rounded-full bg-[#18191e]/95 border border-white/[0.08] -ml-2" />
            </div>

            {isSelf && editingBubble ? (
              <div className="flex-1 bg-[#18191e] border border-discord-blue/70 rounded-xl px-2.5 py-1.5 shadow-xl flex flex-col gap-1.5">
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    autoFocus
                    maxLength={128}
                    value={customStatusInput}
                    onChange={(e) => setCustomStatusInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        saveCustomStatus(customStatusInput);
                      } else if (e.key === 'Escape') {
                        setEditingBubble(false);
                      }
                    }}
                    placeholder="Задать статус..."
                    className="w-full bg-transparent text-xs text-white placeholder-[#6d6f78] outline-none"
                  />
                  {customStatusInput && (
                    <button
                      type="button"
                      title="Очистить статус"
                      onClick={() => {
                        setCustomStatusInput('');
                        saveCustomStatus('');
                      }}
                      className="text-discord-gray-400 hover:text-red-400 cursor-pointer flex-shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/[0.06]">
                  <select
                    value={statusExpiryChoice}
                    onChange={(e) => setStatusExpiryChoice(e.target.value as any)}
                    className="bg-[#111214] text-[10px] text-gray-300 rounded px-1.5 py-0.5 outline-none border border-white/[0.06]"
                    title="Очистить статус через"
                  >
                    <option value="never">Не очищать</option>
                    <option value="30">30 минут</option>
                    <option value="60">1 час</option>
                    <option value="240">4 часа</option>
                    <option value="today">Сегодня</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => saveCustomStatus(customStatusInput)}
                    className="text-[10px] font-semibold px-2 py-0.5 rounded bg-discord-blue text-white cursor-pointer"
                  >
                    Ок
                  </button>
                </div>
              </div>
            ) : (
              <div
                onClick={() => {
                  if (isSelf) {
                    setCustomStatusInput(customStatus);
                    setEditingBubble(true);
                  }
                }}
                title={isSelf ? 'Нажмите, чтобы изменить статус' : undefined}
                className={cn(
                  'bg-[#18191e]/95 border border-white/[0.08] rounded-xl px-3 py-1.5 shadow-lg text-xs leading-snug max-w-full',
                  isSelf && 'cursor-pointer hover:border-white/20 transition-colors'
                )}
              >
                {customStatus ? (
                  <span className="text-gray-100 break-words line-clamp-2">{customStatus}</span>
                ) : (
                  <span className="text-discord-gray-400 flex items-center gap-1">
                    <Plus className="w-3 h-3" />
                    Добавить статус
                  </span>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Content */}
      <div className={cn('px-4 pb-4', showBubble ? 'pt-12' : 'pt-11')}>
        {/* Name + inline identity row (username, pronouns, tag, badges) */}
        <div className="font-bold text-white text-[20px] leading-tight truncate">
          <StyledDisplayName
            name={displayName}
            effect={resolvedMember.nameEffect}
            primaryColor={resolvedMember.nameColorPrimary}
            secondaryColor={resolvedMember.nameColorSecondary}
          />
        </div>
        <div className="text-[13px] text-gray-300 flex items-center gap-1.5 flex-wrap mt-1">
          <span>{username}</span>
          {pronouns && (
            <>
              <span className="text-discord-gray-400">•</span>
              <span className="text-gray-300">{pronouns}</span>
            </>
          )}
          <ProfileBadges user={resolvedMember} servers={servers} />
          {resolvedMember.isBot && (
            <span className="bg-[#5865f2] text-white text-[9px] font-bold px-1.5 py-[1px] rounded uppercase tracking-wide flex-shrink-0 leading-tight">
              БОТ
            </span>
          )}
        </div>

        {/* Mutual servers row (other users) */}
        {!isSelf && mutualServers.length > 0 && (
          <button
            type="button"
            onClick={() => {
              if (!resolvedMember.id) return;
              setProfileModalUserId(resolvedMember.id, 'servers');
              setUserPopout(null);
            }}
            className="mt-2.5 flex items-center gap-2 text-xs text-gray-300 hover:text-white hover:underline cursor-pointer"
          >
            <div className="flex items-center -space-x-1.5">
              {mutualServers.slice(0, 3).map((s) => {
                const icon = resolveAssetUrl(s.iconUrl);
                return (
                  <div
                    key={s.id}
                    className="w-4 h-4 rounded-full bg-discord-blue border border-[#111216] overflow-hidden flex items-center justify-center text-[8px] font-bold text-white"
                  >
                    {icon ? (
                      <img src={icon} alt={s.name} className="w-full h-full object-cover" />
                    ) : (
                      s.name.charAt(0).toUpperCase()
                    )}
                  </div>
                );
              })}
            </div>
            <span>{pluralizeMutualServers(mutualServers.length)}</span>
          </button>
        )}

        {bio && (
          <div className="mt-2.5 text-[13px] text-gray-200 whitespace-pre-wrap leading-relaxed break-words">
            <MarkdownContent content={bio} />
          </div>
        )}

        {resolvedMember.id && userActivities[resolvedMember.id] && status !== 'offline' && status !== 'invisible' && (() => {
          const isListening = userActivities[resolvedMember.id].type === 'listening';
          return (
            <div className="mt-2.5 bg-black/30 border border-white/[0.08] rounded-lg p-2.5 flex items-center gap-2.5">
              <div className={cn('w-8 h-8 rounded-lg border flex items-center justify-center flex-shrink-0', isListening ? 'bg-emerald-500/20 border-emerald-400/30 text-emerald-300' : 'bg-indigo-500/20 border-indigo-400/30 text-indigo-300')}>
                {isListening ? <Music className="w-4 h-4" /> : <Gamepad2 className="w-4 h-4" />}
              </div>
              <div className="min-w-0">
                <div className={cn('text-[10px] font-bold uppercase tracking-wider', isListening ? 'text-emerald-300' : 'text-indigo-300')}>
                  {isListening ? 'Слушает' : 'Играет в'}
                </div>
                <div className="text-xs font-semibold text-white truncate">{userActivities[resolvedMember.id].name}</div>
              </div>
            </div>
          );
        })()}

        {isSelf ? (
          <div className="mt-3 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() => {
                setUserPopout(null);
                openSettingsTab('profiles');
              }}
              style={theme.accentButtonStyle}
              className={cn(
                'w-full py-2 px-3 rounded-[8px] text-sm font-medium text-white flex items-center justify-center gap-2 border transition-opacity hover:opacity-90 cursor-pointer',
                !theme.hasTheme && 'bg-discord-blue hover:bg-discord-blue-hover border-transparent'
              )}
            >
              <Pencil className="w-3.5 h-3.5" />
              Редактировать профиль
            </button>

            {/* Grouped Discord Menu Card */}
            <ConnectionsList connections={resolvedMember.connections} />
            <div className="bg-black/25 rounded-[10px] border border-white/[0.06] divide-y divide-white/[0.06] overflow-hidden text-sm">
              <div>
                <button
                  type="button"
                  onClick={() => setStatusMenuOpen((v) => !v)}
                  className="w-full px-3 py-2.5 flex items-center justify-between hover:bg-white/[0.06] transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2.5 text-gray-100">
                    <StatusBadge status={currentUser?.status || 'online'} size={14} cutoutColor="#18191e" />
                    <span>{STATUS_LABELS[currentUser?.status || 'online']}</span>
                  </span>
                  {statusMenuOpen ? (
                    <ChevronDown className="w-4 h-4 text-discord-gray-400" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-discord-gray-400" />
                  )}
                </button>

                {statusMenuOpen && (
                  <div className="px-1.5 pb-1.5 flex flex-col gap-0.5 bg-black/20">
                    {STATUS_OPTIONS.map((opt) => {
                      const active = currentUser?.status === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          disabled={savingStatus}
                          onClick={() => handleStatusChange(opt.value)}
                          className={cn(
                            'flex items-center gap-2.5 px-2 py-1.5 rounded text-left transition-colors cursor-pointer',
                            active ? 'bg-discord-blue/30 text-white' : 'text-gray-300 hover:bg-white/[0.06]'
                          )}
                        >
                          <StatusBadge status={opt.value} size={13} cutoutColor="#141519" />
                          <div className="min-w-0">
                            <div className="text-xs font-medium leading-tight">{opt.label}</div>
                            {opt.hint && (
                              <div className="text-[10px] text-discord-gray-400 leading-tight">{opt.hint}</div>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {resolvedMember.id && (
                <button
                  type="button"
                  onClick={() => {
                    setProfileModalUserId(resolvedMember.id, 'about');
                    setUserPopout(null);
                  }}
                  className="w-full px-3 py-2.5 flex items-center justify-between hover:bg-white/[0.06] text-gray-200 transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <UserIcon className="w-4 h-4 text-discord-gray-400" />
                    <span>Полный профиль</span>
                  </span>
                  <ChevronRight className="w-4 h-4 text-discord-gray-400" />
                </button>
              )}

              {resolvedMember.id && (
                <button
                  type="button"
                  onClick={handleCopyUserId}
                  className="w-full px-3 py-2.5 flex items-center justify-between hover:bg-white/[0.06] text-gray-200 transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    {copiedId ? (
                      <Check className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <Copy className="w-4 h-4 text-discord-gray-400" />
                    )}
                    <span>{copiedId ? 'ID скопирован' : 'Копировать ID пользователя'}</span>
                  </span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="mt-3 flex flex-col gap-3">
            {showRolesSection && (
              <div className="relative">
                <div className="flex flex-wrap gap-1.5 items-center">
                  {visibleRoles.map((role) => (
                    <div
                      key={role.id}
                      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[5px] bg-black/35 border border-white/[0.08] text-xs font-medium text-gray-100 group"
                    >
                      <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: role.color }} />
                      <span>{role.name}</span>
                      {canManageSpecificRole(role.position) && (
                        <button
                          type="button"
                          onClick={() => handleToggleRole(role.id)}
                          title="Снять роль"
                          className="text-discord-gray-400 hover:text-white cursor-pointer flex-shrink-0"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  ))}

                  {hiddenRoleCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setRolesExpanded(true)}
                      className="px-2 py-0.5 rounded-[5px] bg-black/35 border border-white/[0.08] text-xs font-medium text-gray-300 hover:text-white cursor-pointer"
                    >
                      +{hiddenRoleCount}
                    </button>
                  )}

                  {canManageRoles && availableRoles.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setRolePickerOpen((v) => !v)}
                      title="Выдать роль"
                      className="w-6 h-5 rounded-[5px] bg-black/35 hover:bg-white/15 border border-white/[0.08] text-discord-gray-300 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {rolePickerOpen && availableRoles.length > 0 && (
                  <div className="mt-2 bg-[#111214] rounded-md border border-white/[0.08] p-1 flex flex-col gap-0.5 max-h-[140px] overflow-y-auto scrollbar-thin shadow-lg">
                    {availableRoles.map((role) => (
                      <button
                        key={role.id}
                        type="button"
                        onClick={() => handleToggleRole(role.id)}
                        className="flex items-center gap-2 px-2 py-1.5 rounded text-xs text-gray-200 hover:bg-white/10 text-left cursor-pointer transition-colors"
                      >
                        <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: role.color }} />
                        <span className="truncate">{role.name}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {resolvedMember.id && (
              <div className="relative" onClick={(e) => e.stopPropagation()}>
                <div className="flex items-center gap-2 bg-black/35 border border-white/[0.08] focus-within:border-discord-blue rounded-[8px] px-3 py-2 transition-colors">
                  <input
                    type="text"
                    value={quickDmText}
                    onChange={(e) => setQuickDmText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleSendQuickDm();
                      }
                    }}
                    placeholder={`Сообщение для @${username}`}
                    className="w-full bg-transparent text-sm text-gray-100 placeholder-discord-gray-400 outline-none min-w-0"
                  />
                  <button
                    type="button"
                    onClick={() => setQuickEmojiOpen((v) => !v)}
                    title="Эмодзи"
                    className="text-discord-gray-400 hover:text-white cursor-pointer flex-shrink-0"
                  >
                    <Smile className="w-4 h-4" />
                  </button>
                </div>
                {quickEmojiOpen && (
                  <div className="absolute right-0 bottom-11 z-30 animate-popout-in">
                    <EmojiPicker
                      onSelect={(em) => setQuickDmText((prev) => prev + em)}
                      onClose={() => setQuickEmojiOpen(false)}
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
