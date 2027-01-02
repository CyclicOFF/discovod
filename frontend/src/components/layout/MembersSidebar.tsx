import { useEffect, useState } from 'react';
import { ArrowLeft, Ban, Check, Clock, Gamepad2, Music, User as UserIcon, UserMinus } from 'lucide-react';
import { cn } from '../../lib/utils';
import { api, resolveAssetUrl } from '../../lib/api';
import type { ServerRole, UserPublic } from '../../lib/api';
import { hasServerPermission, useAppStore } from '../../store/useAppStore';
import { StyledDisplayName } from '../common/StyledDisplayName';
import { StatusBadge } from '../common/StatusBadge';
import { MobileChannelDetailsView } from '../mobile/MobileChannelDetailsView';

interface MemberEntry {
  user: UserPublic;
  roleIds: string[];
  color: string;
  highestHoistRole: ServerRole | null;
  timeoutUntil?: number | null;
  nickname?: string | null;
}

function MemberRow({
  entry,
  activityName,
  activityType,
  onClick,
  onContextMenu
}: {
  entry: MemberEntry;
  activityName?: string;
  activityType?: 'playing' | 'listening';
  onClick: (e: React.MouseEvent<HTMLDivElement>) => void;
  onContextMenu: (e: React.MouseEvent<HTMLDivElement>) => void;
}) {
  const { user, color, timeoutUntil, nickname } = entry;
  const shownName = nickname || user.displayName;
  const isTimedOut = Boolean(timeoutUntil && timeoutUntil > Date.now());
  const isOffline = user.status === 'offline' || user.status === 'invisible';
  const avatarSrc = resolveAssetUrl(user.avatarUrl);

  return (
    <div
      onClick={onClick}
      onContextMenu={onContextMenu}
      className={cn(
        'flex items-center gap-3 px-2 py-1.5 rounded-[4px] hover:bg-[var(--bg-modifier-hover)] cursor-pointer transition-colors group min-w-0',
        isOffline ? 'opacity-50 hover:opacity-100' : ''
      )}
    >
      <div className="w-8 h-8 rounded-full bg-discord-blue relative flex-shrink-0 flex items-center justify-center text-white font-medium text-sm">
        {avatarSrc ? (
          <img src={avatarSrc} alt={user.displayName} className="w-full h-full object-cover rounded-full" />
        ) : (
          user.displayName.charAt(0).toUpperCase()
        )}

        {!isOffline && (
          <StatusBadge status={user.status} size={16} cutoutColor="var(--bg-secondary)" className="absolute -bottom-1 -right-1" />
        )}
      </div>

      <div className="flex-1 min-w-0">
        <div className="font-medium truncate leading-tight text-[15px] flex items-center gap-1.5">
          <StyledDisplayName
            name={shownName}
            effect={isOffline ? null : user.nameEffect}
            primaryColor={user.nameColorPrimary}
            secondaryColor={user.nameColorSecondary}
            fallbackColor={isOffline ? '#949ba4' : color}
          />
          {user.isBot && (
            <span className="bg-[#5865f2] text-white text-[9px] font-bold px-1 py-[1px] rounded uppercase tracking-wide flex-shrink-0 leading-tight">
              БОТ
            </span>
          )}
          {isTimedOut && (
            <span title="Тайм-аут">
              <Clock className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
            </span>
          )}
        </div>
        {!isOffline && activityName ? (
          <div
            className={cn(
              'text-[11px] flex items-center gap-1 truncate leading-tight mt-0.5',
              activityType === 'listening' ? 'text-emerald-300' : 'text-indigo-300'
            )}
          >
            {activityType === 'listening' ? (
              <Music className="w-3 h-3 flex-shrink-0" />
            ) : (
              <Gamepad2 className="w-3 h-3 flex-shrink-0" />
            )}
            <span className="truncate">
              {activityType === 'listening' ? 'Слушает ' : 'Играет в '}
              {activityName}
            </span>
          </div>
        ) : user.customStatus ? (
          <div className="text-[11px] text-discord-gray-300 truncate leading-tight mt-0.5">
            {user.customStatus}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function MembersSidebar() {
  const {
    activeServerId,
    servers,
    setUserPopout,
    users,
    currentUser,
    upsertServer,
    showMembersSidebar,
    mobileMembersOpen,
    setMobileMembersOpen,
    userActivities
  } = useAppStore();
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; userId: string; rect: DOMRect } | null>(null);

  useEffect(() => {
    if (!contextMenu) return;
    const handleClick = () => setContextMenu(null);
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null);
    };
    window.addEventListener('click', handleClick);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('click', handleClick);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [contextMenu]);

  if (activeServerId === 'home' || (!showMembersSidebar && !mobileMembersOpen)) return null;

  const activeServer = servers.find((s) => s.id === activeServerId);
  if (!activeServer) return null;

  const usersById = new Map<string, UserPublic>();
  for (const u of users) usersById.set(u.id, u);
  if (currentUser && !usersById.has(currentUser.id)) {
    usersById.set(currentUser.id, currentUser);
  }

  const sortedRoles = [...activeServer.roles].sort((a, b) => b.position - a.position);

  const entries: MemberEntry[] = [];
  for (const m of activeServer.members) {
    const user = usersById.get(m.userId);
    if (!user) continue;
    const roleSet = new Set(m.roleIds);
    const memberRoles = sortedRoles.filter((r) => roleSet.has(r.id));
    const highestRole = memberRoles[0] || null;
    const highestHoistRole = memberRoles.find((r) => r.hoist) || null;
    entries.push({
      user,
      roleIds: m.roleIds,
      color: highestRole?.color || '#e3e5e8',
      highestHoistRole,
      timeoutUntil: m.timeoutUntil || null,
      nickname: m.nickname || null
    });
  }

  const groups: Array<{ category: string; entries: MemberEntry[] }> = [];
  const placedOnline = new Set<string>();

  for (const role of sortedRoles) {
    if (!role.hoist) continue;
    const roleMembers = entries.filter(
      (e) =>
        e.user.status !== 'offline' &&
        e.user.status !== 'invisible' &&
        !placedOnline.has(e.user.id) &&
        e.highestHoistRole?.id === role.id
    );
    if (roleMembers.length > 0) {
      for (const e of roleMembers) placedOnline.add(e.user.id);
      groups.push({ category: role.name, entries: roleMembers });
    }
  }

  const unhoistedOnline = entries.filter(
    (e) =>
      e.user.status !== 'offline' &&
      e.user.status !== 'invisible' &&
      !placedOnline.has(e.user.id)
  );
  if (unhoistedOnline.length > 0) {
    groups.push({ category: 'В сети', entries: unhoistedOnline });
  }

  const offline = entries.filter((e) => e.user.status === 'offline' || e.user.status === 'invisible');
  if (offline.length > 0) {
    groups.push({ category: 'Не в сети', entries: offline });
  }

  const canManageRoles = hasServerPermission(activeServer, currentUser?.id, 'MANAGE_ROLES');
  const canKick = hasServerPermission(activeServer, currentUser?.id, 'KICK_MEMBERS');
  const canBan = hasServerPermission(activeServer, currentUser?.id, 'BAN_MEMBERS');

  const getHighestRolePos = (userId?: string | null): number => {
    if (!userId) return -1;
    const m = activeServer.members.find((x) => x.userId === userId);
    if (!m || m.roleIds.length === 0) return -1;
    let maxPos = -1;
    for (const rId of m.roleIds) {
      const role = activeServer.roles.find((r) => r.id === rId);
      if (role && role.position > maxPos) maxPos = role.position;
    }
    return maxPos;
  };
  const isActorOwner = activeServer.ownerId === currentUser?.id;
  const actorHighestPos = getHighestRolePos(currentUser?.id);

  const handleMemberContextMenu = (e: React.MouseEvent<HTMLDivElement>, userId: string) => {
    e.preventDefault();
    e.stopPropagation();
    const menuWidth = 220;
    const estimatedHeight = 120 + (canManageRoles ? sortedRoles.length * 32 : 0) + (canKick || canBan ? 70 : 0);
    const x = Math.max(8, Math.min(e.clientX, window.innerWidth - menuWidth - 8));
    const y = Math.max(8, Math.min(e.clientY, window.innerHeight - estimatedHeight - 8));
    setContextMenu({ x, y, userId, rect: e.currentTarget.getBoundingClientRect() });
  };

  const ctxEntry = contextMenu ? entries.find((e) => e.user.id === contextMenu.userId) : undefined;
  const ctxIsOwner = ctxEntry ? activeServer.ownerId === ctxEntry.user.id : false;
  const ctxIsSelf = ctxEntry ? ctxEntry.user.id === currentUser?.id : false;
  const ctxTargetHighestPos = ctxEntry ? getHighestRolePos(ctxEntry.user.id) : -1;
  const ctxOutranksTarget = isActorOwner || (!ctxIsOwner && (ctxIsSelf || actorHighestPos > ctxTargetHighestPos));
  const ctxManageableRoles = canManageRoles && ctxOutranksTarget
    ? sortedRoles.filter((r) => isActorOwner || r.position < actorHighestPos)
    : [];

  const handleToggleRole = async (userId: string, roleId: string, currentRoleIds: string[]) => {
    const nextRoleIds = currentRoleIds.includes(roleId)
      ? currentRoleIds.filter((id) => id !== roleId)
      : [...currentRoleIds, roleId];
    try {
      const res = await api.setMemberRoles(activeServer.id, userId, nextRoleIds);
      upsertServer(res.server);
    } catch (err) {
      console.error('Failed to toggle member role:', err);
    }
  };

  const handleKick = async (userId: string) => {
    setContextMenu(null);
    try {
      const res = await api.kickMember(activeServer.id, userId);
      upsertServer(res.server);
    } catch (err) {
      console.error('Failed to kick member:', err);
    }
  };

  const handleBan = async (userId: string) => {
    setContextMenu(null);
    try {
      const res = await api.banMember(activeServer.id, userId);
      upsertServer(res.server);
    } catch (err) {
      console.error('Failed to ban member:', err);
    }
  };

  const handleTimeout = async (userId: string, durationMinutes: number | null) => {
    setContextMenu(null);
    try {
      const res = await api.timeoutMember(activeServer.id, userId, durationMinutes);
      upsertServer(res.server);
    } catch (err) {
      console.error('Failed to timeout member:', err);
    }
  };

  return (
    <>
      {mobileMembersOpen && (
        <MobileChannelDetailsView onClose={() => setMobileMembersOpen(false)} />
      )}
      <div
        className="hidden lg:flex w-[240px] bg-[var(--bg-secondary)] flex-shrink-0 flex-col relative"
      >
      <div className="lg:hidden pt-safe flex-shrink-0 border-b border-white/[0.06]">
      <div className="h-12 px-3 flex items-center gap-2">
        <button
          type="button"
          onClick={() => setMobileMembersOpen(false)}
          aria-label="Закрыть участников"
          className="p-1.5 rounded-full text-discord-gray-300 hover:text-white cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <span className="font-bold text-white text-sm">Участники</span>
      </div>
      </div>
      <div className="px-2 py-4 flex-1 overflow-y-auto scrollbar-thin">
        {groups.map((group) => (
          <div key={group.category} className="mb-5">
            <div className="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-[0.04em] mb-1 px-2">
              {group.category} — {group.entries.length}
            </div>

            {group.entries.map((entry) => (
              <MemberRow
                key={entry.user.id}
                entry={entry}
                activityName={userActivities[entry.user.id]?.name}
                activityType={userActivities[entry.user.id]?.type}
                onClick={(e) => {
                  e.stopPropagation();
                  setContextMenu(null);
                  setUserPopout({
                    rect: e.currentTarget.getBoundingClientRect(),
                    member: entry.user,
                    position: 'left',
                    isSelf: entry.user.id === currentUser?.id
                  });
                }}
                onContextMenu={(e) => handleMemberContextMenu(e, entry.user.id)}
              />
            ))}
          </div>
        ))}
      </div>

      {/* Member Context Menu */}
      {contextMenu && ctxEntry && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{ left: contextMenu.x, top: contextMenu.y }}
          className="fixed z-[260] w-[220px] bg-[var(--bg-floating)] rounded-md shadow-[0_12px_36px_rgba(0,0,0,0.65)] border border-[var(--border-subtle)] p-1.5 flex flex-col gap-0.5 text-sm animate-popout-in"
        >
          <button
            type="button"
            onClick={() => {
              setContextMenu(null);
              setUserPopout({
                rect: contextMenu.rect,
                member: ctxEntry.user,
                position: 'left',
                isSelf: ctxIsSelf
              });
            }}
            className="flex items-center justify-between px-2.5 py-1.5 rounded text-gray-200 hover:bg-discord-blue hover:text-white cursor-pointer transition-colors"
          >
            <span>Профиль</span>
            <UserIcon className="w-4 h-4" />
          </button>

          {ctxManageableRoles.length > 0 && (
            <>
              <div className="my-1 border-b border-[#2b2d31]" />
              <div className="px-2.5 py-1 text-[11px] font-bold uppercase text-discord-gray-400">
                Роли
              </div>
              <div className="flex flex-col gap-0.5 max-h-[200px] overflow-y-auto scrollbar-thin">
                {ctxManageableRoles.map((role) => {
                  const hasRole = ctxEntry.roleIds.includes(role.id);
                  return (
                    <button
                      key={role.id}
                      type="button"
                      onClick={() => handleToggleRole(ctxEntry.user.id, role.id, ctxEntry.roleIds)}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded text-gray-200 hover:bg-[#2b2d31] cursor-pointer transition-colors"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: role.color }} />
                        <span className="truncate">{role.name}</span>
                      </span>
                      <span
                        className={cn(
                          'w-4 h-4 rounded border flex items-center justify-center flex-shrink-0',
                          hasRole ? 'bg-discord-blue border-discord-blue text-white' : 'border-discord-gray-500'
                        )}
                      >
                        {hasRole && <Check className="w-3 h-3" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {!ctxIsOwner && !ctxIsSelf && ctxOutranksTarget && (canKick || canBan) && (
            <>
              <div className="my-1 border-b border-[#2b2d31]" />
              {canKick && (
                <>
                  {ctxEntry.timeoutUntil && ctxEntry.timeoutUntil > Date.now() ? (
                    <button
                      type="button"
                      onClick={() => handleTimeout(ctxEntry.user.id, null)}
                      className="flex items-center justify-between px-2.5 py-1.5 rounded text-emerald-400 hover:bg-emerald-600 hover:text-white cursor-pointer transition-colors"
                    >
                      <span>Снять тайм-аут</span>
                      <Clock className="w-4 h-4" />
                    </button>
                  ) : (
                    <div className="px-2.5 py-1">
                      <div className="text-[11px] font-bold uppercase text-amber-400 flex items-center gap-1 mb-1">
                        <Clock className="w-3 h-3" />
                        Тайм-аут
                      </div>
                      <div className="flex items-center gap-1">
                        {[
                          { label: '1м', mins: 1 },
                          { label: '5м', mins: 5 },
                          { label: '10м', mins: 10 },
                          { label: '1ч', mins: 60 },
                          { label: '1д', mins: 1440 }
                        ].map((d) => (
                          <button
                            key={d.mins}
                            type="button"
                            onClick={() => handleTimeout(ctxEntry.user.id, d.mins)}
                            className="flex-1 py-1 rounded bg-[#1e1f22] hover:bg-amber-500 hover:text-black text-[11px] font-semibold text-gray-200 cursor-pointer transition-colors"
                          >
                            {d.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
              {canKick && (
                <button
                  type="button"
                  onClick={() => handleKick(ctxEntry.user.id)}
                  className="flex items-center justify-between px-2.5 py-1.5 rounded text-orange-400 hover:bg-orange-500 hover:text-white cursor-pointer transition-colors"
                >
                  <span>Исключить</span>
                  <UserMinus className="w-4 h-4" />
                </button>
              )}
              {canBan && (
                <button
                  type="button"
                  onClick={() => handleBan(ctxEntry.user.id)}
                  className="flex items-center justify-between px-2.5 py-1.5 rounded text-red-400 hover:bg-red-500 hover:text-white cursor-pointer transition-colors"
                >
                  <span>Заблокировать</span>
                  <Ban className="w-4 h-4" />
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
    </>
  );
}
