import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Ban, Calendar, Check, Gamepad2, MessageSquare, Music, Pencil, Server, UserMinus, UserPlus, X } from 'lucide-react';
import { api, resolveAssetUrl } from '../../lib/api';
import { cn } from '../../lib/utils';
import { useAppStore } from '../../store/useAppStore';
import { buildProfileThemeStyle, ProfileBadges } from '../common/ProfileBadges';
import { AvatarDecorationOverlay, ConnectionsList, ProfileEffectOverlay } from '../common/ProfileDecorations';
import { MarkdownContent } from '../chat/MarkdownContent';
import { StyledDisplayName } from '../common/StyledDisplayName';
import { StatusBadge } from '../common/StatusBadge';

export function UserProfileModal() {
  const {
    profileModalUserId,
    profileModalInitialTab,
    setProfileModalUserId,
    users,
    currentUser,
    servers,
    activeServerId,
    setActiveServer,
    upsertDm,
    setActiveDm,
    openSettingsTab,
    userActivities,
    relationships,
    setRelationship
  } = useAppStore();

  const [tab, setTab] = useState<'about' | 'servers'>('about');
  const [note, setNote] = useState('');
  const [noteLoading, setNoteLoading] = useState(false);
  const [noteSaved, setNoteSaved] = useState(false);
  const [openingDm, setOpeningDm] = useState(false);
  const savedNoteRef = useRef('');

  const isSelf = Boolean(profileModalUserId && currentUser?.id === profileModalUserId);
  const user = isSelf
    ? currentUser
    : users.find((u) => u.id === profileModalUserId) || null;

  useEffect(() => {
    if (!profileModalUserId) return;
    setTab(profileModalInitialTab || 'about');
    setNoteSaved(false);
    setNoteLoading(true);
    api
      .getUserNote(profileModalUserId)
      .then((res) => {
        setNote(res.note || '');
        savedNoteRef.current = res.note || '';
      })
      .catch(() => {
        setNote('');
        savedNoteRef.current = '';
      })
      .finally(() => setNoteLoading(false));
  }, [profileModalUserId, profileModalInitialTab]);

  useEffect(() => {
    if (!profileModalUserId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setProfileModalUserId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [profileModalUserId, setProfileModalUserId]);

  if (!profileModalUserId || !user) return null;

  const activeServer = activeServerId && activeServerId !== 'home' ? servers.find((s) => s.id === activeServerId) : undefined;
  const serverMember = activeServer?.members.find((m) => m.userId === user.id);
  const displayName = serverMember?.nickname || user.displayName || user.username;
  const avatarSrc = resolveAssetUrl(serverMember?.avatarUrl || user.avatarUrl);
  const bannerSrc = resolveAssetUrl(serverMember?.bannerUrl || user.bannerUrl);
  const effectiveBio = serverMember?.bio || user.bio;
  const bannerColor = user.bannerColor || '#5865F2';
  const theme = buildProfileThemeStyle(user.profileThemePrimary, user.profileThemeAccent);

  const mutualServers = servers.filter((s) => s.members.some((m) => m.userId === user.id));
  const memberRoles = serverMember && activeServer
    ? [...activeServer.roles]
        .filter((r) => serverMember.roleIds.includes(r.id))
        .sort((a, b) => b.position - a.position)
    : [];

  const registeredDate = user.createdAt
    ? new Date(user.createdAt).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })
    : 'Неизвестно';
  const joinedServerDate = serverMember?.joinedAt
    ? new Date(serverMember.joinedAt).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })
    : null;

  const saveNoteIfChanged = async () => {
    if (note === savedNoteRef.current) return;
    try {
      const res = await api.setUserNote(user.id, note);
      savedNoteRef.current = res.note;
      setNote(res.note);
      setNoteSaved(true);
      setTimeout(() => setNoteSaved(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleOpenDm = async () => {
    if (isSelf || openingDm) return;
    setOpeningDm(true);
    try {
      const { dm } = await api.openDirectDm(user.id);
      upsertDm(dm);
      setActiveDm(dm.id);
      setProfileModalUserId(null);
    } catch (err) {
      console.error('Failed to open DM:', err);
    } finally {
      setOpeningDm(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[275] flex items-center justify-center bg-black/75 backdrop-blur-[2px] p-0 md:p-4 animate-backdrop-in"
      onClick={() => setProfileModalUserId(null)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={theme.hasTheme ? theme.cardStyle : undefined}
        className={cn(
          'relative w-full h-full max-h-full md:h-auto md:max-w-[600px] md:max-h-[88vh] rounded-none md:rounded-2xl overflow-hidden shadow-[0_24px_72px_rgba(0,0,0,0.8)] border-0 md:border-2 flex flex-col animate-modal-in pt-safe md:pt-0',
          !theme.hasTheme && 'bg-[var(--bg-floating)] border-[var(--border-subtle)]'
        )}
      >
        <ProfileEffectOverlay effect={user.profileEffect} />
        {/* Tall Banner */}
        <div className="h-[140px] relative flex-shrink-0" style={{ backgroundColor: bannerColor }}>
          {bannerSrc && <img src={bannerSrc} alt="Banner" className="w-full h-full object-cover" />}
          <button
            type="button"
            onClick={() => setProfileModalUserId(null)}
            className="absolute top-3 right-3 w-8 h-8 rounded-full bg-black/55 hover:bg-black/80 text-white flex items-center justify-center cursor-pointer transition-colors"
            title="Закрыть"
          >
            <X className="w-4 h-4" />
          </button>

          {/* Avatar */}
          <div className="absolute -bottom-14 left-6 w-[112px] h-[112px] rounded-full border-[6px] border-[var(--bg-floating)] bg-discord-blue flex items-center justify-center text-4xl font-bold text-white shadow-lg">
            {avatarSrc ? (
              <img src={avatarSrc} alt={displayName} className="w-full h-full object-cover rounded-full" />
            ) : (
              displayName.charAt(0).toUpperCase()
            )}
            <AvatarDecorationOverlay decoration={user.avatarDecoration} />
            <StatusBadge
              status={user.status || 'online'}
              size={28}
              cutoutColor="var(--bg-floating)"
              className="absolute bottom-0 right-0"
            />
          </div>
        </div>

        {/* Action button row */}
        <div className="px-6 pt-3 pb-2 flex justify-end items-center gap-2 flex-wrap flex-shrink-0">
          {isSelf ? (
            <button
              type="button"
              onClick={() => {
                setProfileModalUserId(null);
                openSettingsTab('profiles');
              }}
              style={theme.accentButtonStyle}
              className={cn(
                'flex items-center gap-1.5 px-4 py-1.5 rounded-md text-white text-sm font-medium cursor-pointer transition-opacity hover:opacity-90 border',
                !theme.hasTheme && 'bg-discord-blue hover:bg-[#4752C4] border-transparent'
              )}
            >
              <Pencil className="w-4 h-4" />
              Редактировать профиль
            </button>
          ) : (() => {
            const rel = relationships[user.id]?.status;
            return (
              <>
                {rel === 'friend' ? (
                  <button
                    type="button"
                    onClick={() => api.removeRelationship(user.id).then(() => setRelationship(user.id, null)).catch(() => {})}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#2b2d31] hover:bg-red-500/20 text-gray-200 hover:text-red-300 text-sm font-medium cursor-pointer transition-colors"
                    title="Удалить из друзей"
                  >
                    <UserMinus className="w-4 h-4" />
                    Удалить из друзей
                  </button>
                ) : rel === 'pending_in' ? (
                  <button
                    type="button"
                    onClick={() => api.acceptFriendRequest(user.id).then((r) => r.relationship && setRelationship(user.id, r.relationship)).catch(() => {})}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium cursor-pointer transition-colors"
                  >
                    <Check className="w-4 h-4" />
                    Принять заявку
                  </button>
                ) : rel === 'pending_out' ? (
                  <button
                    type="button"
                    onClick={() => api.removeRelationship(user.id).then(() => setRelationship(user.id, null)).catch(() => {})}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#2b2d31] hover:bg-white/10 text-gray-300 text-sm font-medium cursor-pointer transition-colors"
                  >
                    <X className="w-4 h-4" />
                    Запрос отправлен
                  </button>
                ) : rel !== 'blocked' ? (
                  <button
                    type="button"
                    onClick={() => api.sendFriendRequest({ userId: user.id }).then((r) => r.relationship && setRelationship(user.id, r.relationship)).catch(() => {})}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-discord-blue hover:bg-discord-blue-hover text-white text-sm font-medium cursor-pointer transition-colors"
                  >
                    <UserPlus className="w-4 h-4" />
                    Добавить в друзья
                  </button>
                ) : null}

                {rel === 'blocked' ? (
                  <button
                    type="button"
                    onClick={() => api.unblockUser(user.id).then(() => setRelationship(user.id, null)).catch(() => {})}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#2b2d31] hover:bg-emerald-500/20 text-emerald-300 text-sm font-medium cursor-pointer transition-colors"
                  >
                    <Check className="w-4 h-4" />
                    Разблокировать
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => api.blockUser(user.id).then((r) => setRelationship(user.id, r.relationship)).catch(() => {})}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#2b2d31] hover:bg-red-500/20 text-gray-300 hover:text-red-300 text-sm font-medium cursor-pointer transition-colors"
                    title="Заблокировать пользователя"
                  >
                    <Ban className="w-4 h-4" />
                  </button>
                )}

                {rel !== 'blocked' && (
                  <button
                    type="button"
                    disabled={openingDm}
                    onClick={handleOpenDm}
                    className="flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-sm font-medium cursor-pointer transition-colors"
                  >
                    <MessageSquare className="w-4 h-4" />
                    Написать сообщение
                  </button>
                )}
              </>
            );
          })()}
        </div>

        {/* Identity */}
        <div className="px-6 pt-3 pb-3 flex-shrink-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-2xl font-bold text-white leading-tight">
              <StyledDisplayName
                name={displayName}
                effect={user.nameEffect}
                primaryColor={user.nameColorPrimary}
                secondaryColor={user.nameColorSecondary}
              />
            </h2>
          </div>
          <div className="text-sm text-discord-gray-300 flex items-center gap-1.5 mt-0.5 flex-wrap">
            <span>{user.username}</span>
            {user.pronouns && (
              <>
                <span className="text-discord-gray-500">•</span>
                <span className="text-discord-gray-400">{user.pronouns}</span>
              </>
            )}
          </div>
          <div className="mt-2">
            <ProfileBadges user={user} servers={servers} />
            {user.isBot && (
              <span className="bg-[#5865f2] text-white text-[9px] font-bold px-1.5 py-[1px] rounded uppercase tracking-wide flex-shrink-0 leading-tight">
                БОТ
              </span>
            )}
          </div>
          {user.customStatus && (
            <div className="mt-2.5 inline-block text-sm text-gray-200 bg-black/30 px-3 py-1.5 rounded-md border border-white/[0.08]">
              {user.customStatus}
            </div>
          )}
        </div>

        {/* Tabs */}
        <div className="px-6 border-b border-white/[0.08] flex gap-6 flex-shrink-0">
          <button
            type="button"
            onClick={() => setTab('about')}
            className={cn(
              'pb-2.5 text-sm font-semibold border-b-2 transition-colors cursor-pointer',
              tab === 'about' ? 'border-white text-white' : 'border-transparent text-discord-gray-400 hover:text-gray-200'
            )}
          >
            Обо мне
          </button>
          <button
            type="button"
            onClick={() => setTab('servers')}
            className={cn(
              'pb-2.5 text-sm font-semibold border-b-2 transition-colors cursor-pointer flex items-center gap-1.5',
              tab === 'servers' ? 'border-white text-white' : 'border-transparent text-discord-gray-400 hover:text-gray-200'
            )}
          >
            <span>Общие серверы</span>
            <span className="px-1.5 py-0.2 rounded-full bg-white/[0.08] text-[11px] tabular-nums">
              {mutualServers.length}
            </span>
          </button>
        </div>

        {/* Tab body */}
        <div className="p-6 overflow-y-auto flex-1 bg-black/25">
          {tab === 'about' ? (
            <div className="flex flex-col gap-4">
              {userActivities[user.id] && user.status !== 'offline' && user.status !== 'invisible' && (() => {
                const isListening = userActivities[user.id].type === 'listening';
                return (
                  <div className={cn('bg-[#111216] border rounded-lg p-3 flex items-center gap-3', isListening ? 'border-emerald-500/30' : 'border-indigo-500/30')}>
                    <div className={cn('w-10 h-10 rounded-lg border flex items-center justify-center flex-shrink-0', isListening ? 'bg-emerald-500/20 border-emerald-400/30 text-emerald-300' : 'bg-indigo-500/20 border-indigo-400/30 text-indigo-300')}>
                      {isListening ? <Music className="w-5 h-5" /> : <Gamepad2 className="w-5 h-5" />}
                    </div>
                    <div className="min-w-0">
                      <div className={cn('text-[11px] font-bold uppercase tracking-wider', isListening ? 'text-emerald-300' : 'text-indigo-300')}>
                        {isListening ? 'Слушает' : 'Играет в'}
                      </div>
                      <div className="text-sm font-semibold text-white truncate">{userActivities[user.id].name}</div>
                    </div>
                  </div>
                );
              })()}

              {user.bio && (
                <div>
                  <div className="text-xs font-bold uppercase text-discord-gray-400 mb-1.5">Обо мне</div>
                  <div className="text-sm text-gray-200 whitespace-pre-wrap leading-relaxed break-words">
                    <MarkdownContent content={user.bio} />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="bg-[#111216] border border-white/[0.06] rounded-lg p-3">
                  <div className="text-[11px] font-bold uppercase text-discord-gray-400 mb-1 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5" />
                    Участник Дисковода с
                  </div>
                  <div className="text-sm text-gray-100 font-medium">{registeredDate}</div>
                </div>
                {joinedServerDate && (
                  <div className="bg-[#111216] border border-white/[0.06] rounded-lg p-3">
                    <div className="text-[11px] font-bold uppercase text-discord-gray-400 mb-1 flex items-center gap-1.5">
                      <Server className="w-3.5 h-3.5" />
                      Участник сервера с
                    </div>
                    <div className="text-sm text-gray-100 font-medium">{joinedServerDate}</div>
                  </div>
                )}
              </div>

              {user.connections && user.connections.length > 0 && (
                <div>
                  <div className="text-xs font-bold uppercase text-discord-gray-400 mb-1.5">
                    Связанные аккаунты
                  </div>
                  <ConnectionsList connections={user.connections} />
                </div>
              )}

              {effectiveBio && (
                <div className="sr-only">{effectiveBio}</div>
              )}

              {memberRoles.length > 0 && (
                <div>
                  <div className="text-xs font-bold uppercase text-discord-gray-400 mb-1.5">
                    Роли на сервере {activeServer?.name}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {memberRoles.map((r) => (
                      <span
                        key={r.id}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#2b2d31] text-xs font-medium text-gray-100"
                      >
                        <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: r.color }} />
                        {r.name}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-bold uppercase text-discord-gray-400">
                    Заметка (видна только вам)
                  </span>
                  {noteSaved && (
                    <span className="text-[11px] text-emerald-400 flex items-center gap-1">
                      <Check className="w-3 h-3" />
                      Сохранено
                    </span>
                  )}
                </div>
                <textarea
                  rows={3}
                  maxLength={500}
                  disabled={noteLoading}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  onBlur={saveNoteIfChanged}
                  onKeyDown={(e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                      e.currentTarget.blur();
                    }
                  }}
                  placeholder={noteLoading ? 'Загрузка...' : 'Нажмите, чтобы добавить заметку о пользователе...'}
                  className="w-full bg-[#111216] border border-white/[0.06] focus:border-discord-blue rounded-lg p-3 text-sm text-gray-100 placeholder-[#6d6f78] outline-none resize-none transition-colors"
                />
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {mutualServers.length === 0 ? (
                <div className="text-sm text-discord-gray-400 text-center py-8">
                  Нет общих серверов.
                </div>
              ) : (
                mutualServers.map((s) => {
                  const iconSrc = resolveAssetUrl(s.iconUrl);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        setActiveServer(s.id);
                        setProfileModalUserId(null);
                      }}
                      className="flex items-center justify-between p-2.5 rounded-lg bg-[#111216] hover:bg-[#2b2d31] border border-white/[0.06] transition-colors cursor-pointer text-left"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-[12px] bg-discord-blue flex items-center justify-center text-white font-bold overflow-hidden flex-shrink-0">
                          {iconSrc ? (
                            <img src={iconSrc} alt={s.name} className="w-full h-full object-cover" />
                          ) : (
                            s.name.slice(0, 2).toUpperCase()
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="font-semibold text-sm text-white truncate">{s.name}</div>
                          <div className="text-xs text-discord-gray-400">{s.members.length} участн.</div>
                        </div>
                      </div>
                      <span className="text-xs text-discord-gray-400 flex-shrink-0">Перейти →</span>
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
