import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Copy, Plus, Trash2, Upload, X } from 'lucide-react';
import { api, resolveAssetUrl } from '../../lib/api';
import type { InviteCode } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';
import { cn } from '../../lib/utils';
import { StatusBadge } from '../common/StatusBadge';
import { VoiceSettingsTab } from './VoiceSettingsTab';

const BANNER_PRESETS = ['#5865F2', '#23a559', '#f0b232', '#f23f43', '#eb459e', '#1e1f22', '#3498db', '#9b59b6'];
const FONT_SIZES = [14, 15, 16, 18];

export function UserSettingsModal() {
  const {
    isSettingsOpen,
    setSettingsOpen,
    currentUser,
    setCurrentUser,
    logout,
    fontSize,
    compactMode,
    setAppearance
  } = useAppStore();
  const [activeTab, setActiveTab] = useState('account');

  // Change password state
  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordStatus, setPasswordStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [passwordSaving, setPasswordSaving] = useState(false);

  // Invites state
  const [invites, setInvites] = useState<InviteCode[]>([]);
  const [invitesLoading, setInvitesLoading] = useState(false);
  const [invitesError, setInvitesError] = useState<string | null>(null);
  const [inviteMaxUses, setInviteMaxUses] = useState<string>('1');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Profile editor state
  const [profileDisplayName, setProfileDisplayName] = useState('');
  const [profilePronouns, setProfilePronouns] = useState('');
  const [profileCustomStatus, setProfileCustomStatus] = useState('');
  const [profileBio, setProfileBio] = useState('');
  const [profileBannerColor, setProfileBannerColor] = useState('#5865F2');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);

  const avatarInputRef = useRef<HTMLInputElement>(null);
  const bannerInputRef = useRef<HTMLInputElement>(null);

  const syncProfileForm = useCallback(() => {
    if (!currentUser) return;
    setProfileDisplayName(currentUser.displayName || '');
    setProfilePronouns(currentUser.pronouns || '');
    setProfileCustomStatus(currentUser.customStatus || '');
    setProfileBio(currentUser.bio || '');
    setProfileBannerColor(currentUser.bannerColor || '#5865F2');
  }, [currentUser]);

  useEffect(() => {
    if (isSettingsOpen) {
      syncProfileForm();
      setProfileFeedback(null);
    }
  }, [isSettingsOpen, syncProfileForm]);

  const isProfileDirty = Boolean(
    currentUser &&
      (profileDisplayName !== (currentUser.displayName || '') ||
        profilePronouns !== (currentUser.pronouns || '') ||
        profileCustomStatus !== (currentUser.customStatus || '') ||
        profileBio !== (currentUser.bio || '') ||
        profileBannerColor.toLowerCase() !== (currentUser.bannerColor || '#5865F2').toLowerCase())
  );

  const loadInvites = useCallback(async () => {
    setInvitesLoading(true);
    setInvitesError(null);
    try {
      const { invites: list } = await api.getInvites();
      setInvites(list);
    } catch (err: any) {
      setInvitesError(err?.message || 'Не удалось загрузить инвайты');
    } finally {
      setInvitesLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isSettingsOpen && activeTab === 'account') {
      loadInvites();
    }
  }, [isSettingsOpen, activeTab, loadInvites]);

  // Close on ESC
  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSettingsOpen(false);
    };
    if (isSettingsOpen) window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isSettingsOpen, setSettingsOpen]);

  if (!isSettingsOpen) return null;

  const displayName = currentUser?.displayName || currentUser?.username || 'Пользователь';
  const username = currentUser?.username || 'user';
  const email = currentUser?.email || 'Не указана';
  const avatarLetter = displayName.charAt(0).toUpperCase();
  const avatarSrc = resolveAssetUrl(currentUser?.avatarUrl);
  const bannerSrc = resolveAssetUrl(currentUser?.bannerUrl);
  const bannerColor = currentUser?.bannerColor || '#5865F2';

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordStatus(null);
    if (newPassword.length < 6) {
      setPasswordStatus({ type: 'err', text: 'Новый пароль должен содержать минимум 6 символов' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordStatus({ type: 'err', text: 'Новые пароли не совпадают' });
      return;
    }
    setPasswordSaving(true);
    try {
      await api.changePassword({ currentPassword, newPassword });
      setPasswordStatus({ type: 'ok', text: 'Пароль успешно изменён' });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: any) {
      setPasswordStatus({ type: 'err', text: err?.message || 'Ошибка при смене пароля' });
    } finally {
      setPasswordSaving(false);
    }
  };

  const handleCreateInvite = async () => {
    setInvitesError(null);
    try {
      const maxUses = inviteMaxUses === 'unlimited' ? null : Number(inviteMaxUses);
      const { invite } = await api.createInvite({ maxUses });
      setInvites((prev) => [invite, ...prev]);
    } catch (err: any) {
      setInvitesError(err?.message || 'Не удалось создать инвайт-код');
    }
  };

  const handleDeleteInvite = async (code: string) => {
    setInvitesError(null);
    try {
      await api.deleteInvite(code);
      setInvites((prev) => prev.filter((i) => i.code !== code));
    } catch (err: any) {
      setInvitesError(err?.message || 'Не удалось удалить инвайт-код');
    }
  };

  const handleCopyInvite = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSaveProfile = async () => {
    setProfileFeedback(null);
    setProfileSaving(true);
    try {
      const { user } = await api.updateProfile({
        displayName: profileDisplayName.trim(),
        pronouns: profilePronouns.trim(),
        customStatus: profileCustomStatus.trim(),
        bio: profileBio.trim(),
        bannerColor: profileBannerColor
      });
      setCurrentUser(user);
      setProfileFeedback({ type: 'ok', text: 'Профиль сохранён!' });
      setTimeout(() => setProfileFeedback(null), 2500);
    } catch (err: any) {
      setProfileFeedback({ type: 'err', text: err?.message || 'Не удалось сохранить профиль' });
    } finally {
      setProfileSaving(false);
    }
  };

  const handleAvatarFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setProfileFeedback(null);
    setUploadingAvatar(true);
    try {
      const { user } = await api.uploadAvatar(file);
      setCurrentUser(user);
      setProfileFeedback({ type: 'ok', text: 'Аватар обновлён' });
    } catch (err: any) {
      setProfileFeedback({ type: 'err', text: err?.message || 'Ошибка загрузки аватара' });
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleDeleteAvatar = async () => {
    setProfileFeedback(null);
    setUploadingAvatar(true);
    try {
      const { user } = await api.deleteAvatar();
      setCurrentUser(user);
      setProfileFeedback({ type: 'ok', text: 'Аватар удалён' });
    } catch (err: any) {
      setProfileFeedback({ type: 'err', text: err?.message || 'Ошибка удаления аватара' });
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleBannerFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setProfileFeedback(null);
    setUploadingBanner(true);
    try {
      const { user } = await api.uploadBanner(file);
      setCurrentUser(user);
      setProfileFeedback({ type: 'ok', text: 'Баннер обновлён' });
    } catch (err: any) {
      setProfileFeedback({ type: 'err', text: err?.message || 'Ошибка загрузки баннера' });
    } finally {
      setUploadingBanner(false);
    }
  };

  const handleDeleteBanner = async () => {
    setProfileFeedback(null);
    setUploadingBanner(true);
    try {
      const { user } = await api.deleteBanner();
      setCurrentUser(user);
      setProfileFeedback({ type: 'ok', text: 'Баннер удалён' });
    } catch (err: any) {
      setProfileFeedback({ type: 'err', text: err?.message || 'Ошибка удаления баннера' });
    } finally {
      setUploadingBanner(false);
    }
  };

  const tabs = [
    { id: 'account', label: 'Моя учетная запись' },
    { id: 'profiles', label: 'Профили' },
    { id: 'privacy', label: 'Конфиденциальность' },
    { divider: true, id: 'd1' },
    { header: 'Настройки приложения', id: 'h1' },
    { id: 'appearance', label: 'Внешний вид' },
    { id: 'voice', label: 'Голос и видео' },
    { divider: true, id: 'd2' },
    { id: 'logout', label: 'Выйти', color: 'text-red-400' }
  ];

  const previewName = profileDisplayName.trim() || username;

  return (
    <div className="fixed inset-0 z-[100] flex bg-discord-gray-600 animate-in fade-in duration-200">
      {/* Sidebar */}
      <div className="w-[35%] min-w-[250px] bg-discord-gray-700 flex justify-end pr-4 py-14">
        <div className="w-[192px] flex flex-col gap-0.5">
          <div className="px-2 pb-1 text-xs font-bold text-discord-gray-400 uppercase">Настройки пользователя</div>

          {tabs.map((tab) => {
            if (tab.divider) return <div key={tab.id} className="my-2 border-b border-discord-gray-900/50"></div>;
            if (tab.header) return <div key={tab.id} className="px-2 pb-1 text-xs font-bold text-discord-gray-400 uppercase mt-2">{tab.header}</div>;

            const isActive = activeTab === tab.id;
            return (
              <div
                key={tab.id}
                onClick={() => (tab.id === 'logout' ? logout() : setActiveTab(tab.id))}
                className={cn(
                  'px-2 py-1.5 rounded cursor-pointer mb-0.5 transition-colors font-medium text-sm',
                  isActive ? 'bg-discord-gray-500/60 text-gray-200' : 'text-discord-gray-400 hover:bg-discord-gray-600/50 hover:text-gray-200',
                  tab.color ? tab.color : ''
                )}
              >
                {tab.label}
              </div>
            );
          })}
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 bg-discord-gray-600 p-10 py-14 relative overflow-y-auto pb-28">
        <div className="w-full max-w-[740px] pr-20">

          {activeTab === 'account' && (
            <div className="animate-in fade-in slide-in-from-right-4 duration-300">
              <h2 className="text-xl font-bold text-white mb-6">Моя учетная запись</h2>

              {/* Profile Card */}
              <div className="bg-[#1e1f22] rounded-lg pb-4 mb-8 overflow-hidden">
                <div className="h-[100px] relative" style={{ backgroundColor: bannerColor }}>
                  {bannerSrc && <img src={bannerSrc} alt="Banner" className="w-full h-full object-cover" />}
                  <div className="absolute -bottom-10 left-4 w-[88px] h-[88px] rounded-full border-[6px] border-[#1e1f22] bg-discord-blue flex items-center justify-center text-4xl font-bold text-white shadow-sm">
                    {avatarSrc ? (
                      <img src={avatarSrc} alt={displayName} className="w-full h-full object-cover rounded-full" />
                    ) : (
                      avatarLetter
                    )}
                    <StatusBadge
                      status={currentUser?.status || 'online'}
                      size={24}
                      cutoutColor="#1e1f22"
                      className="absolute -bottom-0.5 -right-0.5"
                    />
                  </div>
                </div>

                <div className="mt-14 px-4 bg-[#1e1f22] rounded-b-lg">
                  <div className="flex justify-between items-center mb-6">
                    <div>
                      <div className="text-xl font-bold text-white flex items-center gap-2">
                        {displayName}
                        {currentUser?.isAdmin && (
                          <span className="text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded bg-discord-blue/30 text-[#99a5ff] font-bold">
                            Админ
                          </span>
                        )}
                      </div>
                      <div className="text-sm text-discord-gray-400">@{username}</div>
                    </div>
                    <button onClick={() => setActiveTab('profiles')} className="bg-discord-blue hover:bg-[#4752C4] text-white px-4 py-1.5 rounded text-sm font-medium transition-colors cursor-pointer">
                      Редактировать профиль
                    </button>
                  </div>

                  <div className="bg-discord-gray-800 rounded-md p-4 flex flex-col gap-4">
                    <div className="flex justify-between items-center">
                      <div>
                        <div className="text-xs font-bold text-discord-gray-400 uppercase">Отображаемое имя</div>
                        <div className="text-gray-200 text-sm mt-1">{displayName}</div>
                      </div>
                    </div>
                    <div className="flex justify-between items-center">
                      <div>
                        <div className="text-xs font-bold text-discord-gray-400 uppercase">Имя пользователя</div>
                        <div className="text-gray-200 text-sm mt-1">{username}</div>
                      </div>
                    </div>
                    <div className="flex justify-between items-center">
                      <div>
                        <div className="text-xs font-bold text-discord-gray-400 uppercase">Электронная почта</div>
                        <div className="text-gray-200 text-sm mt-1">{email}</div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Password section */}
              <div className="border-t border-discord-gray-700/50 pt-8 mb-8">
                <h2 className="text-xl font-bold text-white mb-4">Пароль и аутентификация</h2>
                <button
                  onClick={() => {
                    setShowPasswordForm((v) => !v);
                    setPasswordStatus(null);
                  }}
                  className="bg-discord-blue hover:bg-[#4752C4] text-white px-4 py-2 rounded text-sm font-medium transition-colors mb-4 cursor-pointer"
                >
                  {showPasswordForm ? 'Скрыть форму' : 'Изменить пароль'}
                </button>

                {showPasswordForm && (
                  <form onSubmit={handlePasswordSubmit} className="bg-[#1e1f22] rounded-md p-4 max-w-md flex flex-col gap-3 border border-discord-gray-700/50">
                    {passwordStatus && (
                      <div className={cn(
                        'px-3 py-2 rounded text-sm',
                        passwordStatus.type === 'ok'
                          ? 'bg-green-500/15 border border-green-500/40 text-green-300'
                          : 'bg-red-500/15 border border-red-500/40 text-red-300'
                      )}>
                        {passwordStatus.text}
                      </div>
                    )}
                    <div>
                      <label className="block text-xs font-bold text-discord-gray-400 uppercase mb-1">Текущий пароль</label>
                      <input
                        type="password"
                        required
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        className="w-full h-9 px-3 rounded bg-[#111214] text-gray-100 text-sm outline-none focus:ring-2 focus:ring-discord-blue/60"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-discord-gray-400 uppercase mb-1">Новый пароль</label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        className="w-full h-9 px-3 rounded bg-[#111214] text-gray-100 text-sm outline-none focus:ring-2 focus:ring-discord-blue/60"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-discord-gray-400 uppercase mb-1">Подтвердите новый пароль</label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        className="w-full h-9 px-3 rounded bg-[#111214] text-gray-100 text-sm outline-none focus:ring-2 focus:ring-discord-blue/60"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={passwordSaving}
                      className="self-start bg-green-600 hover:bg-green-700 disabled:opacity-60 text-white px-4 py-1.5 rounded text-sm font-medium transition-colors cursor-pointer"
                    >
                      {passwordSaving ? 'Сохранение...' : 'Сохранить пароль'}
                    </button>
                  </form>
                )}
              </div>

              {/* Invites section */}
              <div className="border-t border-discord-gray-700/50 pt-8">
                <h2 className="text-xl font-bold text-white mb-2">Приглашения (Инвайт-коды)</h2>
                <p className="text-discord-gray-400 text-sm mb-4">
                  Создайте код приглашения, чтобы ваши друзья могли зарегистрироваться в Дисководе.
                </p>

                <div className="flex items-center gap-3 mb-4">
                  <select
                    value={inviteMaxUses}
                    onChange={(e) => setInviteMaxUses(e.target.value)}
                    className="h-9 px-3 rounded bg-[#1e1f22] text-gray-200 text-sm outline-none border border-discord-gray-700/50"
                  >
                    <option value="1">1 использование</option>
                    <option value="5">5 использований</option>
                    <option value="unlimited">Без лимита</option>
                  </select>
                  <button
                    onClick={handleCreateInvite}
                    className="flex items-center gap-1.5 h-9 px-4 rounded bg-discord-blue hover:bg-[#4752C4] text-white text-sm font-medium transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Создать инвайт
                  </button>
                </div>

                {invitesError && (
                  <div className="mb-3 px-3 py-2 rounded bg-red-500/15 border border-red-500/40 text-red-300 text-sm">
                    {invitesError}
                  </div>
                )}

                <div className="bg-[#1e1f22] rounded-md border border-discord-gray-700/50 divide-y divide-discord-gray-700/40">
                  {invitesLoading ? (
                    <div className="p-4 text-sm text-discord-gray-400">Загрузка кодов...</div>
                  ) : invites.length === 0 ? (
                    <div className="p-4 text-sm text-discord-gray-400">Активных инвайт-кодов пока нет.</div>
                  ) : (
                    invites.map((inv) => {
                      const exhausted = inv.maxUses !== null && inv.uses >= inv.maxUses;
                      return (
                        <div key={inv.code} className="flex items-center justify-between px-4 py-3 gap-4">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className={cn('font-mono text-sm font-bold tracking-wider', exhausted ? 'text-discord-gray-400 line-through' : 'text-white')}>
                                {inv.code}
                              </span>
                              {inv.grantsAdmin && (
                                <span className="text-[10px] uppercase px-1.5 py-0.5 rounded bg-yellow-500/20 text-yellow-300 font-bold">
                                  Админ
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-discord-gray-400 mt-0.5">
                              Использовано: {inv.uses} / {inv.maxUses === null ? '∞' : inv.maxUses}
                              {inv.creatorName ? ` • Создал: ${inv.creatorName}` : ''}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 flex-shrink-0">
                            <button
                              onClick={() => handleCopyInvite(inv.code)}
                              className="p-1.5 rounded bg-discord-gray-700 hover:bg-discord-gray-600 text-gray-200 transition-colors cursor-pointer"
                              title="Копировать код"
                            >
                              {copiedCode === inv.code ? <Check className="w-4 h-4 text-green-400" /> : <Copy className="w-4 h-4" />}
                            </button>
                            <button
                              onClick={() => handleDeleteInvite(inv.code)}
                              className="p-1.5 rounded bg-discord-gray-700 hover:bg-red-500/80 text-gray-200 transition-colors cursor-pointer"
                              title="Удалить код"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'profiles' && (
            <div className="animate-in fade-in slide-in-from-right-4 duration-300">
              <h2 className="text-xl font-bold text-white mb-6">Профили</h2>

              {profileFeedback && (
                <div className={cn(
                  'mb-4 px-3 py-2 rounded text-sm',
                  profileFeedback.type === 'ok'
                    ? 'bg-green-500/15 border border-green-500/40 text-green-300'
                    : 'bg-red-500/15 border border-red-500/40 text-red-300'
                )}>
                  {profileFeedback.text}
                </div>
              )}

              <div className="flex gap-8 flex-col xl:flex-row">
                <div className="flex-1 min-w-0">
                  <div className="mb-5">
                    <div className="text-xs font-bold text-discord-gray-400 uppercase mb-2">Отображаемое имя</div>
                    <input
                      type="text"
                      maxLength={32}
                      value={profileDisplayName}
                      onChange={(e) => setProfileDisplayName(e.target.value)}
                      placeholder="Ваше имя"
                      className="w-full bg-[#1e1f22] text-gray-200 p-2.5 rounded border border-discord-gray-900/50 outline-none focus:border-discord-blue transition-colors"
                    />
                  </div>

                  <div className="mb-5">
                    <div className="text-xs font-bold text-discord-gray-400 uppercase mb-2">Местоимения</div>
                    <input
                      type="text"
                      maxLength={40}
                      value={profilePronouns}
                      onChange={(e) => setProfilePronouns(e.target.value)}
                      placeholder="Укажите местоимения"
                      className="w-full bg-[#1e1f22] text-gray-200 p-2.5 rounded border border-discord-gray-900/50 outline-none focus:border-discord-blue transition-colors"
                    />
                  </div>

                  <div className="mb-5">
                    <div className="text-xs font-bold text-discord-gray-400 uppercase mb-2">Статус-текст</div>
                    <input
                      type="text"
                      maxLength={128}
                      value={profileCustomStatus}
                      onChange={(e) => setProfileCustomStatus(e.target.value)}
                      placeholder="Чем вы занимаетесь?"
                      className="w-full bg-[#1e1f22] text-gray-200 p-2.5 rounded border border-discord-gray-900/50 outline-none focus:border-discord-blue transition-colors"
                    />
                  </div>

                  <div className="mb-5 border-t border-discord-gray-700/50 pt-5">
                    <div className="text-xs font-bold text-discord-gray-400 uppercase mb-2">Аватар</div>
                    <div className="flex items-center gap-2">
                      <input
                        ref={avatarInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/gif,image/webp"
                        onChange={handleAvatarFile}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={uploadingAvatar}
                        onClick={() => avatarInputRef.current?.click()}
                        className="flex items-center gap-1.5 bg-discord-blue hover:bg-[#4752C4] disabled:opacity-60 text-white px-4 py-1.5 rounded text-sm font-medium transition-colors cursor-pointer"
                      >
                        <Upload className="w-4 h-4" />
                        {uploadingAvatar ? 'Загрузка...' : 'Сменить аватар'}
                      </button>
                      {currentUser?.avatarUrl && (
                        <button
                          type="button"
                          disabled={uploadingAvatar}
                          onClick={handleDeleteAvatar}
                          className="text-sm text-gray-300 hover:text-white hover:underline px-2 py-1.5 cursor-pointer"
                        >
                          Удалить аватар
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="mb-5 border-t border-discord-gray-700/50 pt-5">
                    <div className="text-xs font-bold text-discord-gray-400 uppercase mb-2">Баннер и цвет профиля</div>
                    <div className="flex items-center gap-2 mb-3 flex-wrap">
                      {BANNER_PRESETS.map((color) => (
                        <button
                          key={color}
                          type="button"
                          onClick={() => setProfileBannerColor(color)}
                          className={cn(
                            'w-8 h-8 rounded cursor-pointer border-2 transition-transform hover:scale-105',
                            profileBannerColor.toLowerCase() === color.toLowerCase()
                              ? 'border-white'
                              : 'border-transparent'
                          )}
                          style={{ backgroundColor: color }}
                          title={color}
                        />
                      ))}
                      <input
                        type="color"
                        value={profileBannerColor}
                        onChange={(e) => setProfileBannerColor(e.target.value)}
                        className="w-8 h-8 rounded cursor-pointer bg-transparent border-0 p-0"
                        title="Свой цвет"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        ref={bannerInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/gif,image/webp"
                        onChange={handleBannerFile}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={uploadingBanner}
                        onClick={() => bannerInputRef.current?.click()}
                        className="flex items-center gap-1.5 bg-discord-gray-500 hover:bg-discord-gray-400 disabled:opacity-60 text-white px-4 py-1.5 rounded text-sm font-medium transition-colors cursor-pointer"
                      >
                        <Upload className="w-4 h-4" />
                        {uploadingBanner ? 'Загрузка...' : 'Загрузить баннер'}
                      </button>
                      {currentUser?.bannerUrl && (
                        <button
                          type="button"
                          disabled={uploadingBanner}
                          onClick={handleDeleteBanner}
                          className="text-sm text-gray-300 hover:text-white hover:underline px-2 py-1.5 cursor-pointer"
                        >
                          Удалить баннер
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="mb-6 border-t border-discord-gray-700/50 pt-5">
                    <div className="text-xs font-bold text-discord-gray-400 uppercase mb-2">Обо мне</div>
                    <textarea
                      rows={4}
                      maxLength={300}
                      value={profileBio}
                      onChange={(e) => setProfileBio(e.target.value)}
                      placeholder="Расскажите о себе..."
                      className="w-full bg-[#1e1f22] text-gray-200 p-2.5 rounded border border-discord-gray-900/50 outline-none resize-none focus:border-discord-blue transition-colors"
                    ></textarea>
                    <div className="text-right text-[11px] text-discord-gray-400 mt-1">
                      {profileBio.length} / 300
                    </div>
                  </div>
                </div>

                {/* Live Preview */}
                <div className="w-[320px] flex-shrink-0">
                  <div className="text-xs font-bold text-discord-gray-400 uppercase mb-2">Предпросмотр</div>
                  <div className="bg-[#111214] rounded-lg pb-4 overflow-hidden border border-discord-gray-700/50 shadow-lg">
                    <div className="h-[68px] relative" style={{ backgroundColor: profileBannerColor }}>
                      {bannerSrc && <img src={bannerSrc} alt="Banner preview" className="w-full h-full object-cover" />}
                      <div className="absolute -bottom-10 left-4 w-[72px] h-[72px] rounded-full border-[6px] border-[#111214] bg-discord-blue flex items-center justify-center text-3xl font-bold text-white shadow-sm">
                        {avatarSrc ? (
                          <img src={avatarSrc} alt={previewName} className="w-full h-full object-cover rounded-full" />
                        ) : (
                          previewName.charAt(0).toUpperCase()
                        )}
                        <StatusBadge
                          status={currentUser?.status || 'online'}
                          size={20}
                          cutoutColor="#111214"
                          className="absolute -bottom-0.5 -right-0.5"
                        />
                      </div>
                    </div>
                    <div className="px-4 pt-12">
                      <div className="font-bold text-white text-xl leading-tight">{previewName}</div>
                      <div className="text-sm text-discord-gray-300 mb-2">
                        @{username}
                        {profilePronouns.trim() ? ` • ${profilePronouns.trim()}` : ''}
                      </div>
                      {profileCustomStatus.trim() && (
                        <div className="mb-3 text-sm text-gray-200 bg-[#1e1f22] px-2.5 py-1.5 rounded border border-[#2b2d31]">
                          {profileCustomStatus.trim()}
                        </div>
                      )}
                      <div className="w-full h-[1px] bg-discord-gray-700/50 my-3"></div>
                      <div className="text-xs font-bold text-discord-gray-400 uppercase mb-1">Обо мне</div>
                      <div className="text-sm text-gray-300 whitespace-pre-wrap">
                        {profileBio.trim() || 'Пока пусто'}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'appearance' && (
            <div className="animate-in fade-in slide-in-from-right-4 duration-300">
              <h2 className="text-xl font-bold text-white mb-6">Внешний вид</h2>

              <p className="text-discord-gray-400 mb-3 font-bold uppercase text-xs">Тема приложения</p>
              <div className="flex gap-4 mb-8">
                <div className="w-32 h-24 bg-discord-gray-800 border-2 border-discord-blue rounded-lg flex items-center justify-center text-white cursor-pointer relative overflow-hidden">
                  Тёмная
                  <div className="absolute top-2 right-2 w-5 h-5 bg-discord-blue rounded-full flex items-center justify-center">
                    <div className="w-2 h-2 bg-white rounded-full"></div>
                  </div>
                </div>
                <div className="w-32 h-24 bg-[#f2f3f5] border-2 border-transparent rounded-lg flex items-center justify-center text-black cursor-not-allowed opacity-40" title="Скоро">
                  Светлая
                </div>
              </div>

              <div className="border-t border-discord-gray-700/50 pt-6 mb-8">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-white font-medium">Компактный режим чата</div>
                    <div className="text-sm text-discord-gray-400 mt-0.5">
                      Скрывает аватарки и показывает больше сообщений на одном экране.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAppearance({ compactMode: !compactMode })}
                    className={cn(
                      'w-12 h-6 rounded-full p-0.5 transition-colors cursor-pointer flex-shrink-0',
                      compactMode ? 'bg-green-500' : 'bg-discord-gray-500'
                    )}
                  >
                    <div
                      className={cn(
                        'w-5 h-5 rounded-full bg-white transition-transform',
                        compactMode ? 'translate-x-6' : 'translate-x-0'
                      )}
                    />
                  </button>
                </div>
              </div>

              <div className="border-t border-discord-gray-700/50 pt-6 mb-8">
                <div className="text-xs font-bold text-discord-gray-400 uppercase mb-3">
                  Размер шрифта сообщений — {fontSize}px
                </div>
                <div className="flex gap-2 mb-6">
                  {FONT_SIZES.map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setAppearance({ fontSize: sz })}
                      className={cn(
                        'px-4 py-2 rounded text-sm font-medium transition-colors cursor-pointer',
                        fontSize === sz
                          ? 'bg-discord-blue text-white'
                          : 'bg-[#1e1f22] text-gray-300 hover:bg-discord-gray-700'
                      )}
                    >
                      {sz}px
                    </button>
                  ))}
                </div>

                {/* Preview */}
                <div className="bg-[#313338] rounded-md border border-discord-gray-700/50 p-4">
                  <div className="text-xs font-bold text-discord-gray-400 uppercase mb-3">Предпросмотр</div>
                  {compactMode ? (
                    <div className="flex flex-col gap-1">
                      <div className="flex items-baseline gap-2">
                        <span className="text-[10px] text-discord-gray-400">20:15</span>
                        <span className="font-medium text-green-400" style={{ fontSize }}>{displayName}</span>
                        <span className="text-gray-200" style={{ fontSize }}>Компактный режим включён!</span>
                      </div>
                      <div className="flex items-baseline gap-2">
                        <span className="text-[10px] text-discord-gray-400">20:16</span>
                        <span className="font-medium text-green-400" style={{ fontSize }}>{displayName}</span>
                        <span className="text-gray-200" style={{ fontSize }}>Больше сообщений на экране.</span>
                      </div>
                    </div>
                  ) : (
                    <div className="flex gap-3">
                      <div className="w-10 h-10 rounded-full bg-discord-blue flex items-center justify-center text-white font-bold flex-shrink-0 overflow-hidden">
                        {avatarSrc ? <img src={avatarSrc} alt={displayName} className="w-full h-full object-cover" /> : avatarLetter}
                      </div>
                      <div>
                        <div className="flex items-baseline gap-2">
                          <span className="font-medium text-green-400">{displayName}</span>
                          <span className="text-xs text-discord-gray-400">Сегодня, в 20:15</span>
                        </div>
                        <div className="text-gray-200" style={{ fontSize }}>
                          Так будут выглядеть сообщения в чате с выбранным размером шрифта.
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'voice' && <VoiceSettingsTab />}

          {['privacy'].includes(activeTab) && (
            <div className="animate-in fade-in slide-in-from-right-4 duration-300">
              <h2 className="text-xl font-bold text-white mb-6">В разработке</h2>
              <p className="text-discord-gray-400">Эта вкладка пока пуста. Дисковод еще строится! 🚧</p>
            </div>
          )}
        </div>

        {/* Unsaved changes bar */}
        {activeTab === 'profiles' && isProfileDirty && (
          <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[120] w-[90%] max-w-[700px] bg-[#111214] border border-discord-gray-700/70 shadow-2xl rounded-lg px-4 py-2.5 flex items-center justify-between gap-4">
            <div className="text-sm font-medium text-gray-100">
              Осторожно! У вас есть несохранённые изменения!
            </div>
            <div className="flex items-center gap-3 flex-shrink-0">
              <button
                type="button"
                onClick={() => {
                  syncProfileForm();
                  setProfileFeedback(null);
                }}
                className="text-sm text-gray-300 hover:text-white hover:underline px-2 py-1 cursor-pointer"
              >
                Сбросить
              </button>
              <button
                type="button"
                disabled={profileSaving}
                onClick={handleSaveProfile}
                className="bg-green-600 hover:bg-green-700 disabled:opacity-60 text-white text-sm font-medium px-4 py-1.5 rounded transition-colors cursor-pointer"
              >
                {profileSaving ? 'Сохранение...' : 'Сохранить изменения'}
              </button>
            </div>
          </div>
        )}

        {/* Close Button */}
        <div className="absolute top-14 right-10 flex flex-col items-center">
          <div
            onClick={(e) => {
              e.stopPropagation();
              setSettingsOpen(false);
            }}
            className="w-9 h-9 border-2 border-discord-gray-400 rounded-full flex items-center justify-center text-discord-gray-400 hover:text-white hover:border-white cursor-pointer transition-colors"
          >
            <X className="w-5 h-5" />
          </div>
          <span className="text-[11px] font-bold text-discord-gray-400 mt-1 select-none">ESC</span>
        </div>
      </div>
    </div>
  );
}
