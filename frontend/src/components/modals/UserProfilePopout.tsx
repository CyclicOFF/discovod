import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Maximize2, Plus, X } from 'lucide-react';
import { api, resolveAssetUrl } from '../../lib/api';
import type { UserStatus } from '../../lib/api';
import { socketClient } from '../../lib/socket';
import { hasServerPermission, useAppStore } from '../../store/useAppStore';
import { cn } from '../../lib/utils';
import { STATUS_LABELS, StatusBadge } from '../common/StatusBadge';

const STATUS_OPTIONS: Array<{ value: Exclude<UserStatus, 'offline'>; label: string; hint?: string }> = [
  { value: 'online', label: 'В сети' },
  { value: 'idle', label: 'Не активен' },
  { value: 'dnd', label: 'Не беспокоить', hint: 'Уведомления отключены' },
  { value: 'invisible', label: 'Невидимый', hint: 'Вы будете отображаться не в сети' }
];

export function UserProfilePopout() {
  const {
    userPopout,
    setUserPopout,
    setProfileModalUserId,
    users,
    currentUser,
    setCurrentUser,
    activeServerId,
    servers,
    upsertServer,
    upsertDm,
    setActiveDm,
    addMessage
  } = useAppStore();
  const popoutRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ left: number; top: number } | null>(null);
  const [customStatusInput, setCustomStatusInput] = useState('');
  const [quickDmText, setQuickDmText] = useState('');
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
    const timer = setTimeout(() => window.addEventListener('click', handleClick), 0);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('click', handleClick);
    };
  }, [userPopout, setUserPopout]);

  useLayoutEffect(() => {
    if (!userPopout || !popoutRef.current) {
      setCoords(null);
      return;
    }
    const { rect, position } = userPopout;
    const width = popoutRef.current.offsetWidth || 340;
    const height = popoutRef.current.offsetHeight || 460;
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
  }, [userPopout, rolePickerOpen, isSelf]);

  if (!userPopout || !resolvedMember) return null;
  const { rect, position } = userPopout;

  const displayName = resolvedMember.displayName || resolvedMember.name || 'Пользователь';
  const username = resolvedMember.username || displayName.toLowerCase();
  const pronouns = resolvedMember.pronouns || '';
  const bio = resolvedMember.bio || resolvedMember.activity || '';
  const customStatus = resolvedMember.customStatus || '';
  const bannerColor = resolvedMember.bannerColor || '#5865F2';
  const bannerSrc = resolveAssetUrl(resolvedMember.bannerUrl);
  const avatarSrc = resolveAssetUrl(resolvedMember.avatarUrl);
  const status: UserStatus = resolvedMember.status || 'online';

  // Server roles for this member
  const activeServer = activeServerId && activeServerId !== 'home'
    ? servers.find((s) => s.id === activeServerId)
    : undefined;
  const serverMember = activeServer && resolvedMember.id
    ? activeServer.members.find((m) => m.userId === resolvedMember.id)
    : undefined;
  const sortedServerRoles = activeServer
    ? [...activeServer.roles].sort((a, b) => b.position - a.position)
    : [];
  const memberRoles = serverMember
    ? sortedServerRoles.filter((r) => serverMember.roleIds.includes(r.id))
    : [];
  const availableRoles = serverMember
    ? sortedServerRoles.filter((r) => !serverMember.roleIds.includes(r.id))
    : [];
  const canManageRoles = Boolean(
    activeServer && serverMember && hasServerPermission(activeServer, currentUser?.id, 'MANAGE_ROLES')
  );
  const showRolesSection = memberRoles.length > 0 || (canManageRoles && sortedServerRoles.length > 0);

  const fallbackWidth = 340;
  const fallbackHeight = isSelf ? 520 : 440;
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
    } catch (err) {
      console.error('Failed to update status:', err);
    } finally {
      setSavingStatus(false);
    }
  };

  const handleCustomStatusKeyDown = async (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' || !currentUser) return;
    e.preventDefault();
    try {
      const { user } = await api.updateProfile({ customStatus: customStatusInput.trim() });
      setCurrentUser(user);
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

  return createPortal(
    <div
      ref={popoutRef}
      className="fixed z-[260] w-[340px] max-w-[calc(100vw-24px)] max-h-[calc(100vh-24px)] overflow-y-auto scrollbar-thin bg-[var(--bg-floating)] rounded-xl shadow-[0_16px_48px_rgba(0,0,0,0.65)] border border-[var(--border-subtle)] animate-popout-in"
      style={{ left: renderedX, top: renderedY }}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Banner */}
      <div className="h-[68px] relative" style={{ backgroundColor: bannerColor }}>
        {bannerSrc && (
          <img src={bannerSrc} alt="Banner" className="w-full h-full object-cover" />
        )}
        {resolvedMember.id && (
          <button
            type="button"
            title="Открыть полный профиль"
            onClick={() => {
              setProfileModalUserId(resolvedMember.id);
              setUserPopout(null);
            }}
            className="absolute top-2 right-2 p-1.5 rounded-full bg-black/45 hover:bg-black/75 text-white cursor-pointer transition-colors"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        )}
        <div
          onClick={() => {
            if (!resolvedMember.id) return;
            setProfileModalUserId(resolvedMember.id);
            setUserPopout(null);
          }}
          title={resolvedMember.id ? 'Открыть полный профиль' : undefined}
          className={cn(
            'absolute -bottom-10 left-4 w-[80px] h-[80px] rounded-full border-[6px] border-[var(--bg-floating)] bg-discord-blue flex items-center justify-center text-3xl font-bold text-white shadow-sm group',
            resolvedMember.id && 'cursor-pointer'
          )}
        >
          {avatarSrc ? (
            <img src={avatarSrc} alt={displayName} className="w-full h-full object-cover rounded-full" />
          ) : (
            displayName.charAt(0).toUpperCase()
          )}
          {resolvedMember.id && (
            <div className="absolute inset-0 rounded-full bg-black/55 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-[10px] font-bold uppercase tracking-wider text-white">
              Профиль
            </div>
          )}
          <StatusBadge
            status={status}
            size={22}
            cutoutColor="var(--bg-floating)"
            className="absolute -bottom-0.5 -right-0.5"
          />
        </div>
      </div>

      {/* Content */}
      <div className="px-4 pb-4 pt-12">
        <div className="flex items-center gap-2">
          <div className="font-bold text-white text-xl leading-tight truncate">{displayName}</div>
          {resolvedMember.isAdmin && (
            <span className="text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded bg-discord-blue/30 text-[#99a5ff] font-bold flex-shrink-0">
              Админ
            </span>
          )}
        </div>
        <div className="text-sm text-discord-gray-300 flex items-center gap-1.5">
          <span>@{username}</span>
          {pronouns && (
            <>
              <span className="text-discord-gray-500">•</span>
              <span className="text-discord-gray-400">{pronouns}</span>
            </>
          )}
        </div>

        {customStatus && !isSelf && (
          <div className="mt-2 text-sm text-gray-200 bg-[#1e1f22] px-2.5 py-1.5 rounded border border-[#2b2d31]">
            {customStatus}
          </div>
        )}

        <div className="w-full h-[1px] bg-discord-gray-700/50 my-3"></div>

        <div className="bg-[var(--bg-secondary)] p-3 rounded-lg border border-[var(--border-subtle)]">
          {bio && (
            <div className="mb-3">
              <div className="text-xs font-bold text-discord-gray-400 uppercase mb-1">Обо мне</div>
              <div className="text-sm text-gray-300 whitespace-pre-wrap">{bio}</div>
            </div>
          )}

          {showRolesSection && (
            <div className="mb-3 relative">
              <div className="text-xs font-bold text-discord-gray-400 uppercase mb-1.5">
                {memberRoles.length === 1 ? 'Роль' : 'Роли'}
              </div>
              <div className="flex flex-wrap gap-1.5 items-center">
                {memberRoles.map((role) => (
                  <div
                    key={role.id}
                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#2b2d31] text-xs font-medium text-gray-200 group"
                  >
                    {canManageRoles ? (
                      <button
                        type="button"
                        onClick={() => handleToggleRole(role.id)}
                        title="Снять роль"
                        className="w-3 h-3 rounded-full flex items-center justify-center flex-shrink-0 cursor-pointer"
                        style={{ backgroundColor: role.color }}
                      >
                        <X className="w-2.5 h-2.5 text-[#111214] opacity-0 group-hover:opacity-100 transition-opacity" />
                      </button>
                    ) : (
                      <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: role.color }} />
                    )}
                    <span>{role.name}</span>
                  </div>
                ))}

                {canManageRoles && availableRoles.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setRolePickerOpen((v) => !v)}
                    title="Выдать роль"
                    className="w-6 h-5 rounded bg-[#2b2d31] hover:bg-[#3f4147] text-discord-gray-300 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {rolePickerOpen && availableRoles.length > 0 && (
                <div className="mt-2 bg-[#111214] rounded-md border border-discord-gray-700/60 p-1 flex flex-col gap-0.5 max-h-[140px] overflow-y-auto scrollbar-thin shadow-lg">
                  {availableRoles.map((role) => (
                    <button
                      key={role.id}
                      type="button"
                      onClick={() => handleToggleRole(role.id)}
                      className="flex items-center gap-2 px-2 py-1.5 rounded text-xs text-gray-200 hover:bg-[#2b2d31] text-left cursor-pointer transition-colors"
                    >
                      <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: role.color }} />
                      <span className="truncate">{role.name}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {isSelf ? (
            <>
              <div className="text-xs font-bold text-discord-gray-400 uppercase mb-2">
                Статус — {STATUS_LABELS[currentUser?.status || 'online']}
              </div>
              <div className="flex flex-col gap-0.5 mb-3">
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
                        active ? 'bg-discord-blue/25 text-white' : 'text-gray-300 hover:bg-[#2b2d31]'
                      )}
                    >
                      <StatusBadge status={opt.value} size={14} cutoutColor="#1e1f22" />
                      <div className="min-w-0">
                        <div className="text-sm font-medium leading-tight">{opt.label}</div>
                        {opt.hint && (
                          <div className="text-[11px] text-discord-gray-400 leading-tight">{opt.hint}</div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              <input
                type="text"
                value={customStatusInput}
                onChange={(e) => setCustomStatusInput(e.target.value)}
                onKeyDown={handleCustomStatusKeyDown}
                placeholder="Задать статус... (Enter)"
                maxLength={128}
                className="w-full bg-[#111214] text-sm text-gray-200 p-2 rounded border border-discord-gray-900/50 outline-none focus:border-discord-blue transition-colors"
              />
            </>
          ) : (
            <input
              type="text"
              value={quickDmText}
              onChange={(e) => setQuickDmText(e.target.value)}
              onKeyDown={async (e) => {
                if (e.key !== 'Enter' || !quickDmText.trim() || !resolvedMember.id) return;
                e.preventDefault();
                const text = quickDmText.trim();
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
              }}
              placeholder={`Написать @${displayName}`}
              className="w-full bg-[#111214] text-sm text-gray-200 p-2.5 rounded border border-discord-gray-900/50 outline-none focus:border-discord-gray-500 transition-colors"
            />
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
