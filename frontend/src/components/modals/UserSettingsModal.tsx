import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Copy,
  Database,
  Download,
  KeyRound,
  Laptop,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
  X
} from 'lucide-react';
import { api, resolveAssetUrl } from '../../lib/api';
import type { BackupFileInfo, ConnectionPlatform, InviteCode, NameEffect, UserConnection, UserSession } from '../../lib/api';
import {
  AVATAR_DECORATIONS,
  CONNECTION_PLATFORMS,
  PROFILE_EFFECTS
} from '../common/ProfileDecorations';
import {
  disableWebPush,
  enableWebPush,
  getCurrentPushSubscription,
  isIosDevice,
  isStandalonePwa
} from '../../lib/push';
import {
  checkForDesktopUpdateManual,
  DESKTOP_RELEASES_URL,
  getAutostartEnabled,
  getDesktopAppVersion,
  isTauri,
  listRunningDesktopProcesses,
  setAutostartEnabled
} from '../../lib/desktop';
import { applyClientTheme, CLIENT_THEME_PRESETS } from '../../lib/themes';
import type { ClientThemeId } from '../../lib/themes';
import { useAppStore } from '../../store/useAppStore';
import { cn } from '../../lib/utils';
import { buildProfileThemeStyle, ProfileBadges } from '../common/ProfileBadges';
import { MarkdownContent } from '../chat/MarkdownContent';
import {
  HexColorInput,
  NAME_COLOR_PRESETS,
  NAME_EFFECT_OPTIONS,
  StyledDisplayName
} from '../common/StyledDisplayName';
import { StatusBadge } from '../common/StatusBadge';
import { VoiceSettingsTab } from './VoiceSettingsTab';
import { ImageCropModal } from './ImageCropModal';

const BANNER_PRESETS = ['#5865F2', '#23a559', '#f0b232', '#f23f43', '#eb459e', '#1e1f22', '#3498db', '#9b59b6'];
const NITRO_THEME_PRESETS: Array<{ label: string; primary: string; accent: string }> = [
  { label: 'Индиго', primary: '#4f46e5', accent: '#7c3aed' },
  { label: 'Изумруд', primary: '#059669', accent: '#0d9488' },
  { label: 'Закат', primary: '#e11d48', accent: '#ea580c' },
  { label: 'Киберпанк', primary: '#c026d3', accent: '#2563eb' }
];
const FONT_SIZES = [14, 15, 16, 18];

export function UserSettingsModal() {
  const {
    isSettingsOpen,
    setSettingsOpen,
    settingsInitialTab,
    currentUser,
    setCurrentUser,
    servers,
    logout,
    fontSize,
    compactMode,
    theme,
    setAppearance,
    desktopPrefs,
    setDesktopPrefs,
    streamerMode,
    streamerAutoDetect,
    setStreamerMode,
    setStreamerAutoDetect,
    keybinds,
    setKeybind,
    resetKeybinds,
    uiScale,
    setUiScale
  } = useAppStore();
  const [recordingKeybind, setRecordingKeybind] = useState<keyof typeof keybinds | null>(null);
  const [activeTab, setActiveTab] = useState('account');
  const [customThemeColor1, setCustomThemeColor1] = useState(currentUser?.clientThemeColor1 || '#3b1d6e');
  const [customThemeColor2, setCustomThemeColor2] = useState(currentUser?.clientThemeColor2 || '#6b1d4f');
  const [customThemeAngle, setCustomThemeAngle] = useState(currentUser?.clientThemeAngle ?? 145);
  const [savingTheme, setSavingTheme] = useState(false);

  useEffect(() => {
    if (!currentUser) return;
    if (currentUser.clientThemeColor1) setCustomThemeColor1(currentUser.clientThemeColor1);
    if (currentUser.clientThemeColor2) setCustomThemeColor2(currentUser.clientThemeColor2);
    if (typeof currentUser.clientThemeAngle === 'number') setCustomThemeAngle(currentUser.clientThemeAngle);
  }, [currentUser?.clientThemeColor1, currentUser?.clientThemeColor2, currentUser?.clientThemeAngle]);

  const activeClientTheme: ClientThemeId = (currentUser?.clientTheme as ClientThemeId) || (theme === 'onyx' ? 'onyx' : 'ash');

  const handleSelectClientTheme = async (
    nextTheme: ClientThemeId,
    c1 = customThemeColor1,
    c2 = customThemeColor2,
    ang = customThemeAngle
  ) => {
    applyClientTheme(nextTheme, c1, c2, ang);
    if (nextTheme === 'ash' || nextTheme === 'onyx') {
      setAppearance({ theme: nextTheme });
    }
    setSavingTheme(true);
    try {
      const { user } = await api.updateProfile({
        clientTheme: nextTheme,
        clientThemeColor1: nextTheme === 'custom' ? c1 : null,
        clientThemeColor2: nextTheme === 'custom' ? c2 : null,
        clientThemeAngle: nextTheme === 'custom' ? ang : null
      });
      setCurrentUser(user);
    } catch {
      // ignore
    } finally {
      setSavingTheme(false);
    }
  };

  // Web Push notifications state
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushMessage, setPushMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!isSettingsOpen) return;
    getCurrentPushSubscription().then((sub) => setPushSubscribed(Boolean(sub)));
  }, [isSettingsOpen]);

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

  // 2FA state
  const [twoFaSetup, setTwoFaSetup] = useState<{ secret: string; qrDataUrl: string } | null>(null);
  const [twoFaCode, setTwoFaCode] = useState('');
  const [twoFaLoading, setTwoFaLoading] = useState(false);
  const [twoFaFeedback, setTwoFaFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [backupCodesModal, setBackupCodesModal] = useState<string[] | null>(null);
  const [backupCodesCopied, setBackupCodesCopied] = useState(false);
  const [secretCopied, setSecretCopied] = useState(false);
  const [showDisable2fa, setShowDisable2fa] = useState(false);
  const [disable2faPassword, setDisable2faPassword] = useState('');
  const [disable2faCode, setDisable2faCode] = useState('');
  const [showRegenCodes, setShowRegenCodes] = useState(false);
  const [regenPassword, setRegenPassword] = useState('');

  // Active sessions state
  const [sessions, setSessions] = useState<UserSession[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [cropTarget, setCropTarget] = useState<{ file: File; kind: 'avatar' | 'banner' } | null>(null);

  // Admin DB backups state
  const [backups, setBackups] = useState<BackupFileInfo[]>([]);
  const [backupsLoading, setBackupsLoading] = useState(false);
  const [backupsError, setBackupsError] = useState<string | null>(null);
  const [creatingBackup, setCreatingBackup] = useState(false);

  // Desktop autostart & updater state
  const [autostartEnabled, setAutostartState] = useState(false);
  const [autostartSaving, setAutostartSaving] = useState(false);
  const [desktopAppVersion, setDesktopAppVersion] = useState<string | null>(null);
  const [runningProcesses, setRunningProcesses] = useState<string[]>([]);
  const [newGameExe, setNewGameExe] = useState('');
  const [newGameName, setNewGameName] = useState('');
  const [updateCheckStatus, setUpdateCheckStatus] = useState<{
    checking?: boolean;
    text?: string;
    install?: () => Promise<void>;
  } | null>(null);

  // Profile editor state
  const [profileDisplayName, setProfileDisplayName] = useState('');
  const [profilePronouns, setProfilePronouns] = useState('');
  const [profileCustomStatus, setProfileCustomStatus] = useState('');
  const [profileStatusExpiry, setProfileStatusExpiry] = useState<'keep' | 'never' | '30' | '60' | '240' | 'today'>('keep');
  const [profileBio, setProfileBio] = useState('');
  const [profileBannerColor, setProfileBannerColor] = useState('#5865F2');
  const [profileThemePrimary, setProfileThemePrimary] = useState('');
  const [profileThemeAccent, setProfileThemeAccent] = useState('');
  const [profileNameEffect, setProfileNameEffect] = useState<NameEffect | ''>('');
  const [profileNameColorPrimary, setProfileNameColorPrimary] = useState('#d6eef8');
  const [profileNameColorSecondary, setProfileNameColorSecondary] = useState('#3d4578');
  const [profileDecoration, setProfileDecoration] = useState('none');
  const [profileEffect, setProfileEffect] = useState('none');
  const [profileConnections, setProfileConnections] = useState<UserConnection[]>([]);
  const [newConnPlatform, setNewConnPlatform] = useState<ConnectionPlatform>('github');
  const [newConnHandle, setNewConnHandle] = useState('');
  const [newConnUrl, setNewConnUrl] = useState('');
  const [profileScope, setProfileScope] = useState<'main' | 'server'>('main');
  const [selectedProfileServerId, setSelectedProfileServerId] = useState('');
  const [srvNick, setSrvNick] = useState('');
  const [srvBio, setSrvBio] = useState('');
  const [savingSrvProfile, setSavingSrvProfile] = useState(false);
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
    setProfileStatusExpiry('keep');
    setProfileBio(currentUser.bio || '');
    setProfileBannerColor(currentUser.bannerColor || '#5865F2');
    setProfileThemePrimary(currentUser.profileThemePrimary || '');
    setProfileThemeAccent(currentUser.profileThemeAccent || '');
    setProfileNameEffect(currentUser.nameEffect || '');
    setProfileNameColorPrimary(currentUser.nameColorPrimary || '#d6eef8');
    setProfileNameColorSecondary(currentUser.nameColorSecondary || '#3d4578');
    setProfileDecoration(currentUser.avatarDecoration || 'none');
    setProfileEffect(currentUser.profileEffect || 'none');
    setProfileConnections(currentUser.connections || []);
  }, [currentUser]);

  useEffect(() => {
    if (isSettingsOpen) {
      if (settingsInitialTab) {
        setActiveTab(settingsInitialTab);
      }
      syncProfileForm();
      setProfileFeedback(null);
    }
  }, [isSettingsOpen, settingsInitialTab, syncProfileForm]);

  const isProfileDirty = Boolean(
    currentUser &&
      (profileDisplayName !== (currentUser.displayName || '') ||
        profilePronouns !== (currentUser.pronouns || '') ||
        profileCustomStatus !== (currentUser.customStatus || '') ||
        profileBio !== (currentUser.bio || '') ||
        profileBannerColor.toLowerCase() !== (currentUser.bannerColor || '#5865F2').toLowerCase() ||
        profileThemePrimary.toLowerCase() !== (currentUser.profileThemePrimary || '').toLowerCase() ||
        profileThemeAccent.toLowerCase() !== (currentUser.profileThemeAccent || '').toLowerCase() ||
        profileDecoration !== (currentUser.avatarDecoration || 'none') ||
        profileEffect !== (currentUser.profileEffect || 'none') ||
        JSON.stringify(profileConnections) !== JSON.stringify(currentUser.connections || []) ||
        profileNameEffect !== (currentUser.nameEffect || '') ||
        (Boolean(profileNameEffect) &&
          (profileNameColorPrimary.toLowerCase() !== (currentUser.nameColorPrimary || '#d6eef8').toLowerCase() ||
            profileNameColorSecondary.toLowerCase() !== (currentUser.nameColorSecondary || '#3d4578').toLowerCase())))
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

  const loadSessions = useCallback(async () => {
    setSessionsLoading(true);
    setSessionsError(null);
    try {
      const { sessions: list } = await api.getSessions();
      setSessions(list);
    } catch (err: any) {
      setSessionsError(err?.message || 'Не удалось загрузить список устройств');
    } finally {
      setSessionsLoading(false);
    }
  }, []);

  const loadBackups = useCallback(async () => {
    if (!currentUser?.isAdmin) return;
    setBackupsLoading(true);
    setBackupsError(null);
    try {
      const { backups: list } = await api.getBackups();
      setBackups(list);
    } catch (err: any) {
      setBackupsError(err?.message || 'Не удалось загрузить список бэкапов');
    } finally {
      setBackupsLoading(false);
    }
  }, [currentUser?.isAdmin]);

  useEffect(() => {
    if (isSettingsOpen && activeTab === 'account') {
      loadInvites();
      if (currentUser?.isAdmin) {
        loadBackups();
      }
    }
    if (isSettingsOpen && activeTab === 'devices') {
      loadSessions();
    }
    if (isSettingsOpen && activeTab === 'appearance' && isTauri()) {
      getAutostartEnabled().then(setAutostartState);
      getDesktopAppVersion().then(setDesktopAppVersion);
      listRunningDesktopProcesses().then(setRunningProcesses);
    }
  }, [isSettingsOpen, activeTab, loadInvites, loadBackups, loadSessions, currentUser?.isAdmin]);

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
      let customStatusExpiresAt: number | null | undefined = undefined;
      if (!profileCustomStatus.trim() || profileStatusExpiry === 'never') {
        customStatusExpiresAt = null;
      } else if (profileStatusExpiry === 'today') {
        const end = new Date();
        end.setHours(23, 59, 59, 999);
        customStatusExpiresAt = end.getTime();
      } else if (profileStatusExpiry !== 'keep') {
        customStatusExpiresAt = Date.now() + Number(profileStatusExpiry) * 60_000;
      }

      const { user } = await api.updateProfile({
        displayName: profileDisplayName.trim(),
        pronouns: profilePronouns.trim(),
        customStatus: profileCustomStatus.trim(),
        ...(customStatusExpiresAt !== undefined ? { customStatusExpiresAt } : {}),
        bio: profileBio.trim(),
        bannerColor: profileBannerColor,
        profileThemePrimary: profileThemePrimary.trim() || null,
        profileThemeAccent: profileThemeAccent.trim() || null,
        nameEffect: profileNameEffect || null,
        nameColorPrimary: profileNameEffect ? profileNameColorPrimary : null,
        nameColorSecondary: profileNameEffect ? profileNameColorSecondary : null,
        avatarDecoration: profileDecoration === 'none' ? null : profileDecoration,
        profileEffect: profileEffect === 'none' ? null : profileEffect,
        connections: profileConnections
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

  const uploadAvatarFile = async (file: File) => {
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

  const handleAvatarFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.type === 'image/gif') {
      await uploadAvatarFile(file);
      return;
    }
    setCropTarget({ file, kind: 'avatar' });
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

  const uploadBannerFile = async (file: File) => {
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

  const handleBannerFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.type === 'image/gif') {
      await uploadBannerFile(file);
      return;
    }
    setCropTarget({ file, kind: 'banner' });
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

  const handleLogoutClick = () => {
    api
      .logout()
      .catch(() => {})
      .finally(() => logout());
  };

  const handleStart2faSetup = async () => {
    setTwoFaFeedback(null);
    setTwoFaLoading(true);
    try {
      const data = await api.setup2FA();
      setTwoFaSetup({ secret: data.secret, qrDataUrl: data.qrDataUrl });
      setTwoFaCode('');
    } catch (err: any) {
      setTwoFaFeedback({ type: 'err', text: err?.message || 'Не удалось начать настройку 2FA' });
    } finally {
      setTwoFaLoading(false);
    }
  };

  const handleEnable2fa = async (e: React.FormEvent) => {
    e.preventDefault();
    setTwoFaFeedback(null);
    setTwoFaLoading(true);
    try {
      const res = await api.enable2FA(twoFaCode.trim());
      setCurrentUser(res.user);
      setTwoFaSetup(null);
      setTwoFaCode('');
      setBackupCodesModal(res.backupCodes);
      setTwoFaFeedback({ type: 'ok', text: 'Двухфакторная аутентификация включена!' });
    } catch (err: any) {
      setTwoFaFeedback({ type: 'err', text: err?.message || 'Неверный код подтверждения' });
    } finally {
      setTwoFaLoading(false);
    }
  };

  const handleDisable2fa = async (e: React.FormEvent) => {
    e.preventDefault();
    setTwoFaFeedback(null);
    setTwoFaLoading(true);
    try {
      const res = await api.disable2FA({
        password: disable2faPassword,
        code: disable2faCode.trim()
      });
      setCurrentUser(res.user);
      setShowDisable2fa(false);
      setDisable2faPassword('');
      setDisable2faCode('');
      setBackupCodesModal(null);
      setTwoFaFeedback({ type: 'ok', text: 'Двухфакторная аутентификация отключена' });
    } catch (err: any) {
      setTwoFaFeedback({ type: 'err', text: err?.message || 'Не удалось отключить 2FA' });
    } finally {
      setTwoFaLoading(false);
    }
  };

  const handleRegenerateBackupCodes = async (e: React.FormEvent) => {
    e.preventDefault();
    setTwoFaFeedback(null);
    setTwoFaLoading(true);
    try {
      const res = await api.regenerateBackupCodes(regenPassword);
      setCurrentUser(res.user);
      setShowRegenCodes(false);
      setRegenPassword('');
      setBackupCodesModal(res.backupCodes);
      setTwoFaFeedback({ type: 'ok', text: 'Новые резервные коды сгенерированы' });
    } catch (err: any) {
      setTwoFaFeedback({ type: 'err', text: err?.message || 'Не удалось обновить резервные коды' });
    } finally {
      setTwoFaLoading(false);
    }
  };

  const handleCopyBackupCodes = async () => {
    if (!backupCodesModal) return;
    try {
      await navigator.clipboard.writeText(backupCodesModal.join('\n'));
      setBackupCodesCopied(true);
      setTimeout(() => setBackupCodesCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleDownloadBackupCodes = () => {
    if (!backupCodesModal) return;
    const text = `Дисковод — резервные коды 2FA (@${username})\nСохраните эти коды в надёжном месте. Каждый код можно использовать один раз.\n\n${backupCodesModal.join('\n')}\n`;
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'discovod_backup_codes.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRevokeSession = async (sessionId: string) => {
    setSessionsError(null);
    try {
      await api.revokeSession(sessionId);
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
    } catch (err: any) {
      setSessionsError(err?.message || 'Не удалось завершить сессию');
    }
  };

  const handleRevokeOtherSessions = async () => {
    setSessionsError(null);
    try {
      await api.revokeOtherSessions();
      setSessions((prev) => prev.filter((s) => s.isCurrent));
    } catch (err: any) {
      setSessionsError(err?.message || 'Не удалось завершить остальные сессии');
    }
  };

  const handleCreateBackup = async () => {
    setBackupsError(null);
    setCreatingBackup(true);
    try {
      const res = await api.createBackup();
      setBackups(res.backups);
    } catch (err: any) {
      setBackupsError(err?.message || 'Не удалось создать резервную копию');
    } finally {
      setCreatingBackup(false);
    }
  };

  const tabs = [
    { id: 'account', label: 'Моя учетная запись' },
    { id: 'profiles', label: 'Профили' },
    { id: 'privacy', label: 'Конфиденциальность' },
    { id: 'devices', label: 'Устройства' },
    { divider: true, id: 'd1' },
    { header: 'Настройки приложения', id: 'h1' },
    { id: 'appearance', label: 'Внешний вид' },
    { id: 'voice', label: 'Голос и видео' },
    { id: 'keybinds', label: 'Клавиши и стример' },
    { divider: true, id: 'd2' },
    { id: 'logout', label: 'Выйти', color: 'text-red-400' }
  ];

  const previewName = profileDisplayName.trim() || username;

  return createPortal(
    <div
      className="fixed inset-0 z-[260] flex items-center justify-center bg-black/70 backdrop-blur-[3px] p-0 md:p-6 animate-backdrop-in"
      onClick={() => setSettingsOpen(false)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full h-full md:max-w-[1040px] md:h-[min(88vh,760px)] rounded-none md:rounded-2xl overflow-hidden shadow-[0_24px_72px_rgba(0,0,0,0.8)] border-0 md:border border-white/[0.08] flex flex-col md:flex-row bg-[#1a1a1e] animate-modal-in relative pt-safe md:pt-0"
      >
        {/* Mobile Top Tabs */}
        <div className="md:hidden bg-[#1e1f22] border-b border-white/[0.06] flex-shrink-0">
          <div className="flex items-center justify-between px-4 py-3">
            <span className="font-bold text-white text-base">Настройки</span>
            <button
              type="button"
              onClick={() => setSettingsOpen(false)}
              className="w-8 h-8 rounded-full bg-white/10 text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex items-center gap-1.5 px-3 pb-2.5 overflow-x-auto scrollbar-none">
            {tabs
              .filter((t) => !t.divider && !t.header)
              .map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => (tab.id === 'logout' ? handleLogoutClick() : setActiveTab(tab.id))}
                    className={cn(
                      'px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap flex-shrink-0 cursor-pointer',
                      isActive ? 'bg-discord-blue text-white' : 'bg-[#2b2d31] text-discord-gray-400',
                      tab.color ? tab.color : ''
                    )}
                  >
                    {tab.label}
                  </button>
                );
              })}
          </div>
        </div>

        {/* Desktop Sidebar */}
        <div className="hidden md:block w-[210px] md:w-[236px] flex-shrink-0 bg-[#1e1f22] border-r border-white/[0.06] p-4 py-6 overflow-y-auto scrollbar-thin">
          <div className="flex flex-col gap-0.5">
            <div className="px-2 pb-1 text-xs font-bold text-discord-gray-400 uppercase">Настройки пользователя</div>

            {tabs.map((tab) => {
              if (tab.divider) return <div key={tab.id} className="my-2 border-b border-discord-gray-900/50"></div>;
              if (tab.header) return <div key={tab.id} className="px-2 pb-1 text-xs font-bold text-discord-gray-400 uppercase mt-2">{tab.header}</div>;

              const isActive = activeTab === tab.id;
              return (
                <div
                  key={tab.id}
                  onClick={() => (tab.id === 'logout' ? handleLogoutClick() : setActiveTab(tab.id))}
                  className={cn(
                    'px-2.5 py-1.5 rounded-md cursor-pointer mb-0.5 transition-colors font-medium text-sm',
                    isActive ? 'bg-discord-gray-500/60 text-white' : 'text-discord-gray-400 hover:bg-white/[0.06] hover:text-gray-200',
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
        <div className="flex-1 bg-[#1a1a1e] p-4 pt-5 md:p-8 relative overflow-y-auto pb-24 pb-safe scrollbar-thin">
          <div className="w-full max-w-[740px] md:pr-10">

          {activeTab === 'account' && (
            <div className="animate-in fade-in slide-in-from-right-4 duration-300">
              <h2 className="text-lg md:text-xl font-bold text-white mb-5">Моя учетная запись</h2>

              {/* Profile Card */}
              <div className="bg-[#111216] border border-white/[0.06] rounded-xl pb-4 mb-6 overflow-hidden">
                <div className="h-[100px] relative" style={{ backgroundColor: bannerColor }}>
                  {bannerSrc && <img src={bannerSrc} alt="Banner" className="w-full h-full object-cover" />}
                  <div className="absolute -bottom-10 left-4 w-[88px] h-[88px] rounded-full border-[6px] border-[#111216] bg-discord-blue flex items-center justify-center text-4xl font-bold text-white shadow-sm">
                    {avatarSrc ? (
                      <img src={avatarSrc} alt={displayName} className="w-full h-full object-cover rounded-full" />
                    ) : (
                      avatarLetter
                    )}
                    <StatusBadge
                      status={currentUser?.status || 'online'}
                      size={24}
                      cutoutColor="#111216"
                      className="absolute -bottom-0.5 -right-0.5"
                    />
                  </div>
                </div>

                <div className="mt-14 px-4 rounded-b-xl">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
                    <div className="min-w-0">
                      <div className="text-xl font-bold text-white flex items-center gap-2 flex-wrap">
                        <span className="truncate">{displayName}</span>
                        {currentUser?.isAdmin && (
                          <span className="text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded bg-discord-blue/30 text-[#99a5ff] font-bold flex-shrink-0">
                            Админ
                          </span>
                        )}
                      </div>
                      <div className="text-sm text-discord-gray-400 truncate">@{username}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('profiles')}
                      className="inline-flex items-center justify-center gap-1.5 w-full sm:w-auto bg-discord-blue hover:bg-[#4752C4] text-white px-3.5 py-2 sm:py-1.5 rounded-lg text-sm font-semibold whitespace-nowrap flex-shrink-0 transition-colors cursor-pointer"
                    >
                      Редактировать профиль
                    </button>
                  </div>

                  <div className="bg-[#1a1b20] border border-white/[0.05] rounded-xl p-4 flex flex-col gap-3.5">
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
                        <div className="text-gray-200 text-sm mt-1">
                          {streamerMode ? 'Скрыто в режиме стримера' : email}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Web Push Notifications section */}
              <div className="border-t border-white/[0.07] pt-6 mb-6">
                <h2 className="text-lg font-bold text-white mb-1.5">Push-уведомления</h2>
                <p className="text-sm text-discord-gray-400 mb-4">
                  Присылать системные уведомления о новых ЛС, @упоминаниях, ответах и входящих звонках, даже когда Дисковод закрыт.
                </p>
                {isIosDevice() && !isStandalonePwa() && (
                  <div className="mb-4 px-3.5 py-2.5 rounded-lg bg-amber-500/15 border border-amber-500/35 text-xs text-amber-200">
                    На iPhone Push-уведомления работают только после добавления сайта на экран «Домой»: нажмите <b>Поделиться → На экран «Домой»</b> и откройте Дисковод с иконки.
                  </div>
                )}
                {pushMessage && (
                  <div
                    className={cn(
                      'mb-4 px-3 py-2 rounded-lg text-sm border',
                      pushMessage.type === 'ok'
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                        : 'bg-red-500/15 border-red-500/40 text-red-300'
                    )}
                  >
                    {pushMessage.text}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={pushBusy}
                    onClick={async () => {
                      setPushBusy(true);
                      setPushMessage(null);
                      if (pushSubscribed) {
                        await disableWebPush();
                        setPushSubscribed(false);
                        setPushMessage({ type: 'ok', text: 'Push-уведомления выключены для этого устройства.' });
                      } else {
                        const res = await enableWebPush();
                        if (res.ok) {
                          setPushSubscribed(true);
                          setPushMessage({ type: 'ok', text: 'Push-уведомления успешно включены!' });
                        } else {
                          setPushMessage({ type: 'err', text: res.error || 'Не удалось включить Push.' });
                        }
                      }
                      setPushBusy(false);
                    }}
                    className={cn(
                      'px-4 py-2 rounded-lg text-sm font-semibold text-white cursor-pointer disabled:opacity-60 transition-colors',
                      pushSubscribed ? 'bg-red-600/80 hover:bg-red-600' : 'bg-emerald-600 hover:bg-emerald-700'
                    )}
                  >
                    {pushBusy ? 'Подождите...' : pushSubscribed ? 'Отключить Push' : 'Включить Push-уведомления'}
                  </button>
                  {pushSubscribed && (
                    <button
                      type="button"
                      disabled={pushBusy}
                      onClick={async () => {
                        setPushBusy(true);
                        setPushMessage(null);
                        try {
                          await api.sendTestPush();
                          setPushMessage({ type: 'ok', text: 'Тестовое уведомление отправлено!' });
                        } catch (err) {
                          setPushMessage({
                            type: 'err',
                            text: err instanceof Error ? err.message : 'Не удалось отправить тестовый пуш.'
                          });
                        }
                        setPushBusy(false);
                      }}
                      className="px-4 py-2 rounded-lg bg-[#111216] hover:bg-[#222328] border border-white/[0.08] text-sm font-semibold text-gray-200 cursor-pointer disabled:opacity-60"
                    >
                      Отправить тестовый пуш
                    </button>
                  )}
                </div>
              </div>

              {/* Password section */}
              <div className="border-t border-white/[0.07] pt-6 mb-6">
                <h2 className="text-lg font-bold text-white mb-3">Пароль и аутентификация</h2>
                <button
                  onClick={() => {
                    setShowPasswordForm((v) => !v);
                    setPasswordStatus(null);
                  }}
                  className="bg-discord-blue hover:bg-[#4752C4] text-white px-4 py-2 rounded-lg text-sm font-semibold transition-colors mb-4 cursor-pointer"
                >
                  {showPasswordForm ? 'Скрыть форму' : 'Изменить пароль'}
                </button>

                {showPasswordForm && (
                  <form onSubmit={handlePasswordSubmit} className="bg-[#111216] border border-white/[0.06] rounded-xl p-4 max-w-md flex flex-col gap-3 mb-6">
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

                {/* Two-Factor Authentication */}
                <div className="bg-[#1e1f22] rounded-md p-4 border border-discord-gray-700/50 mt-2">
                  <div className="flex items-center justify-between gap-4 flex-wrap">
                    <div>
                      <div className="flex items-center gap-2 text-white font-semibold text-base">
                        <ShieldCheck className="w-5 h-5 text-discord-blue" />
                        Двухфакторная аутентификация (2FA)
                        {currentUser?.totpEnabled && (
                          <span className="text-[11px] px-2 py-0.5 rounded bg-green-500/20 text-green-300 font-bold uppercase">
                            Включена
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-discord-gray-400 mt-1">
                        {currentUser?.totpEnabled
                          ? `Защита через приложение-аутентификатор активна. Резервных кодов осталось: ${currentUser?.backupCodesRemaining ?? 0} из 8.`
                          : 'Защитите аккаунт с помощью Google Authenticator, Яндекс Ключа или другого TOTP-приложения.'}
                      </p>
                    </div>

                    {!currentUser?.totpEnabled && !twoFaSetup && (
                      <button
                        type="button"
                        disabled={twoFaLoading}
                        onClick={handleStart2faSetup}
                        className="bg-discord-blue hover:bg-[#4752C4] disabled:opacity-60 text-white px-4 py-2 rounded text-sm font-medium transition-colors cursor-pointer"
                      >
                        {twoFaLoading ? 'Загрузка...' : 'Включить двухфакторную аутентификацию'}
                      </button>
                    )}

                    {currentUser?.totpEnabled && (
                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() => {
                            setShowRegenCodes((v) => !v);
                            setShowDisable2fa(false);
                            setTwoFaFeedback(null);
                          }}
                          className="flex items-center gap-1.5 bg-discord-gray-700 hover:bg-discord-gray-500 text-gray-100 px-3 py-1.5 rounded text-sm font-medium transition-colors cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          Новые резервные коды
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowDisable2fa((v) => !v);
                            setShowRegenCodes(false);
                            setTwoFaFeedback(null);
                          }}
                          className="bg-red-500/20 hover:bg-red-500/30 text-red-300 border border-red-500/40 px-3 py-1.5 rounded text-sm font-medium transition-colors cursor-pointer"
                        >
                          Отключить 2FA
                        </button>
                      </div>
                    )}
                  </div>

                  {twoFaFeedback && (
                    <div
                      className={cn(
                        'mt-3 px-3 py-2 rounded text-sm',
                        twoFaFeedback.type === 'ok'
                          ? 'bg-green-500/15 border border-green-500/40 text-green-300'
                          : 'bg-red-500/15 border border-red-500/40 text-red-300'
                      )}
                    >
                      {twoFaFeedback.text}
                    </div>
                  )}

                  {twoFaSetup && !currentUser?.totpEnabled && (
                    <form onSubmit={handleEnable2fa} className="mt-4 pt-4 border-t border-discord-gray-700/50 flex flex-col sm:flex-row gap-5 items-start">
                      <div className="bg-white p-2.5 rounded-lg flex-shrink-0">
                        <img src={twoFaSetup.qrDataUrl} alt="QR-код 2FA" className="w-40 h-40 block" />
                      </div>
                      <div className="flex-1 min-w-0 flex flex-col gap-3">
                        <div className="text-sm text-gray-200">
                          1. Отсканируйте QR-код в приложении (Google Authenticator, Яндекс Ключ и т.п.) или введите ключ вручную:
                        </div>
                        <div className="flex items-center gap-2 bg-[#111214] px-3 py-2 rounded border border-discord-gray-700/50">
                          <code className="text-xs font-mono text-gray-100 break-all flex-1">{twoFaSetup.secret}</code>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(twoFaSetup.secret);
                                setSecretCopied(true);
                                setTimeout(() => setSecretCopied(false), 2000);
                              } catch {
                                // ignore
                              }
                            }}
                            className="p-1.5 rounded bg-discord-gray-700 hover:bg-discord-gray-600 text-gray-200 cursor-pointer flex-shrink-0"
                            title="Копировать секрет"
                          >
                            {secretCopied ? <Check className="w-3.5 h-3.5 text-green-400" /> : <Copy className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                        <div className="text-sm text-gray-200">
                          2. Введите 6-значный код из приложения для подтверждения:
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <input
                            type="text"
                            required
                            maxLength={8}
                            value={twoFaCode}
                            onChange={(e) => setTwoFaCode(e.target.value)}
                            placeholder="000000"
                            className="w-36 h-9 px-3 rounded bg-[#111214] text-gray-100 font-mono text-center tracking-widest outline-none focus:ring-2 focus:ring-discord-blue/60"
                          />
                          <button
                            type="submit"
                            disabled={twoFaLoading}
                            className="h-9 px-4 rounded bg-green-600 hover:bg-green-700 disabled:opacity-60 text-white text-sm font-medium transition-colors cursor-pointer"
                          >
                            {twoFaLoading ? 'Проверка...' : 'Активировать 2FA'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setTwoFaSetup(null);
                              setTwoFaCode('');
                            }}
                            className="h-9 px-3 rounded text-sm text-discord-gray-400 hover:text-white cursor-pointer"
                          >
                            Отмена
                          </button>
                        </div>
                      </div>
                    </form>
                  )}

                  {showRegenCodes && currentUser?.totpEnabled && (
                    <form onSubmit={handleRegenerateBackupCodes} className="mt-4 pt-4 border-t border-discord-gray-700/50 flex flex-col gap-3 max-w-md">
                      <div className="text-xs text-discord-gray-300">
                        Старые резервные коды перестанут работать. Введите пароль для генерации 8 новых кодов:
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="password"
                          required
                          value={regenPassword}
                          onChange={(e) => setRegenPassword(e.target.value)}
                          placeholder="Текущий пароль"
                          className="flex-1 h-9 px-3 rounded bg-[#111214] text-gray-100 text-sm outline-none focus:ring-2 focus:ring-discord-blue/60"
                        />
                        <button
                          type="submit"
                          disabled={twoFaLoading}
                          className="h-9 px-4 rounded bg-discord-blue hover:bg-[#4752C4] disabled:opacity-60 text-white text-sm font-medium cursor-pointer"
                        >
                          Обновить
                        </button>
                      </div>
                    </form>
                  )}

                  {showDisable2fa && currentUser?.totpEnabled && (
                    <form onSubmit={handleDisable2fa} className="mt-4 pt-4 border-t border-discord-gray-700/50 flex flex-col gap-3 max-w-md">
                      <div className="text-xs text-discord-gray-300">
                        Для отключения 2FA введите текущий пароль и 6-значный код из приложения (или резервный код):
                      </div>
                      <input
                        type="password"
                        required
                        value={disable2faPassword}
                        onChange={(e) => setDisable2faPassword(e.target.value)}
                        placeholder="Текущий пароль"
                        className="w-full h-9 px-3 rounded bg-[#111214] text-gray-100 text-sm outline-none focus:ring-2 focus:ring-discord-blue/60"
                      />
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          required
                          value={disable2faCode}
                          onChange={(e) => setDisable2faCode(e.target.value)}
                          placeholder="Код 2FA или XXXX-XXXX"
                          className="flex-1 h-9 px-3 rounded bg-[#111214] text-gray-100 font-mono text-sm outline-none focus:ring-2 focus:ring-discord-blue/60"
                        />
                        <button
                          type="submit"
                          disabled={twoFaLoading}
                          className="h-9 px-4 rounded bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-sm font-medium cursor-pointer"
                        >
                          Отключить
                        </button>
                      </div>
                    </form>
                  )}

                  {backupCodesModal && (
                    <div className="mt-4 pt-4 border-t border-discord-gray-700/50 bg-[#111214] rounded-md p-4">
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <div className="flex items-center gap-2 text-sm font-bold text-yellow-300">
                          <KeyRound className="w-4 h-4" />
                          Ваши 8 одноразовых резервных кодов
                        </div>
                        <button
                          type="button"
                          onClick={() => setBackupCodesModal(null)}
                          className="text-xs text-discord-gray-400 hover:text-white cursor-pointer"
                        >
                          Скрыть
                        </button>
                      </div>
                      <p className="text-xs text-discord-gray-400 mb-3">
                        Сохраните эти коды в надёжном месте — они помогут войти в аккаунт, если вы потеряете телефон.
                      </p>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
                        {backupCodesModal.map((c) => (
                          <div
                            key={c}
                            className="bg-[#1e1f22] border border-discord-gray-700/50 rounded px-2.5 py-1.5 font-mono text-xs text-center text-gray-100 select-all"
                          >
                            {c}
                          </div>
                        ))}
                      </div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={handleCopyBackupCodes}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-discord-gray-700 hover:bg-discord-gray-600 text-xs text-gray-100 font-medium cursor-pointer"
                        >
                          {backupCodesCopied ? <Check className="w-3.5 h-3.5 text-green-400" /> : <Copy className="w-3.5 h-3.5" />}
                          {backupCodesCopied ? 'Скопировано' : 'Скопировать все'}
                        </button>
                        <button
                          type="button"
                          onClick={handleDownloadBackupCodes}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-discord-blue hover:bg-[#4752C4] text-xs text-white font-medium cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Скачать .txt
                        </button>
                      </div>
                    </div>
                  )}
                </div>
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

              {/* Admin SQLite Backups */}
              {currentUser?.isAdmin && (
                <div className="border-t border-discord-gray-700/50 pt-8 mt-8">
                  <div className="flex items-center justify-between gap-4 flex-wrap mb-3">
                    <div>
                      <h2 className="text-xl font-bold text-white flex items-center gap-2">
                        <Database className="w-5 h-5 text-discord-blue" />
                        Резервные копии БД (Админ)
                      </h2>
                      <p className="text-discord-gray-400 text-sm mt-1">
                        Ежедневный автобэкап SQLite сохраняется на сервере в <code className="text-gray-300">~/discovod/backups</code> и хранится 14 дней.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={creatingBackup}
                      onClick={handleCreateBackup}
                      className="flex items-center gap-1.5 h-9 px-4 rounded bg-discord-blue hover:bg-[#4752C4] disabled:opacity-60 text-white text-sm font-medium transition-colors cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      {creatingBackup ? 'Создание...' : 'Создать бэкап сейчас'}
                    </button>
                  </div>

                  {backupsError && (
                    <div className="mb-3 px-3 py-2 rounded bg-red-500/15 border border-red-500/40 text-red-300 text-sm">
                      {backupsError}
                    </div>
                  )}

                  <div className="bg-[#1e1f22] rounded-md border border-discord-gray-700/50 divide-y divide-discord-gray-700/40">
                    {backupsLoading ? (
                      <div className="p-4 text-sm text-discord-gray-400">Загрузка списка бэкапов...</div>
                    ) : backups.length === 0 ? (
                      <div className="p-4 text-sm text-discord-gray-400">Резервных копий пока нет.</div>
                    ) : (
                      backups.map((b) => (
                        <div key={b.filename} className="flex items-center justify-between px-4 py-2.5 gap-4 text-sm">
                          <span className="font-mono text-gray-100 truncate">{b.filename}</span>
                          <div className="flex items-center gap-4 text-xs text-discord-gray-400 flex-shrink-0">
                            <span>{(b.sizeBytes / 1024).toFixed(1)} КБ</span>
                            <span>{new Date(b.createdAt).toLocaleString('ru-RU')}</span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'profiles' && (
            <div className="animate-in fade-in slide-in-from-right-4 duration-300">
              <div className="flex items-center justify-between flex-wrap gap-3 mb-5">
                <h2 className="text-xl font-bold text-white">Профили</h2>
                <div className="flex gap-1 bg-[#1e1f22] p-1 rounded-lg border border-white/[0.06]">
                  <button
                    type="button"
                    onClick={() => setProfileScope('main')}
                    className={cn(
                      'px-3 py-1 rounded-md text-xs font-semibold cursor-pointer transition-colors',
                      profileScope === 'main' ? 'bg-discord-blue text-white' : 'text-discord-gray-400 hover:text-white'
                    )}
                  >
                    Основной профиль
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileScope('server');
                      const list = useAppStore.getState().servers;
                      const sid = selectedProfileServerId || list[0]?.id || '';
                      setSelectedProfileServerId(sid);
                      const srv = list.find((s) => s.id === sid);
                      const me = srv?.members.find((m) => m.userId === currentUser?.id);
                      setSrvNick(me?.nickname || '');
                      setSrvBio(me?.bio || '');
                    }}
                    className={cn(
                      'px-3 py-1 rounded-md text-xs font-semibold cursor-pointer transition-colors',
                      profileScope === 'server' ? 'bg-discord-blue text-white' : 'text-discord-gray-400 hover:text-white'
                    )}
                  >
                    Профиль сервера
                  </button>
                </div>
              </div>

              {profileScope === 'server' && (
                <div className="max-w-lg mb-8 bg-[#1e1f22] border border-white/[0.06] rounded-xl p-5 flex flex-col gap-4">
                  {useAppStore.getState().servers.length === 0 ? (
                    <div className="text-sm text-discord-gray-400">Вы пока не состоите ни на одном сервере.</div>
                  ) : (
                    <>
                      <div>
                        <label className="block text-xs font-bold uppercase text-discord-gray-400 mb-1.5">Сервер</label>
                        <select
                          value={selectedProfileServerId}
                          onChange={(e) => {
                            const sid = e.target.value;
                            setSelectedProfileServerId(sid);
                            const srv = useAppStore.getState().servers.find((s) => s.id === sid);
                            const me = srv?.members.find((m) => m.userId === currentUser?.id);
                            setSrvNick(me?.nickname || '');
                            setSrvBio(me?.bio || '');
                          }}
                          className="w-full h-10 px-3 rounded-lg bg-[#121317] border border-white/[0.06] text-sm text-white outline-none"
                        >
                          {useAppStore.getState().servers.map((s) => (
                            <option key={s.id} value={s.id}>{s.name}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-bold uppercase text-discord-gray-400 mb-1.5">Ник на сервере</label>
                        <input
                          type="text"
                          maxLength={32}
                          value={srvNick}
                          onChange={(e) => setSrvNick(e.target.value)}
                          placeholder={currentUser?.displayName || 'Основной ник'}
                          className="w-full h-10 px-3 rounded-lg bg-[#121317] border border-white/[0.06] text-sm text-white outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold uppercase text-discord-gray-400 mb-1.5">Обо мне (на этом сервере)</label>
                        <textarea
                          rows={3}
                          maxLength={300}
                          value={srvBio}
                          onChange={(e) => setSrvBio(e.target.value)}
                          placeholder="Оставьте пустым, чтобы использовать основное описание"
                          className="w-full p-3 rounded-lg bg-[#121317] border border-white/[0.06] text-sm text-white outline-none resize-none"
                        />
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <label className="px-3 py-1.5 rounded-lg bg-[#2b2d31] hover:bg-[#383a40] text-xs font-semibold text-white cursor-pointer">
                          Загрузить аватар сервера
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              if (!file || !selectedProfileServerId) return;
                              const res = await api.uploadMyServerAvatar(selectedProfileServerId, file);
                              useAppStore.getState().upsertServer(res.server);
                              setProfileFeedback({ type: 'ok', text: 'Аватар на сервере обновлён!' });
                            }}
                          />
                        </label>
                        <label className="px-3 py-1.5 rounded-lg bg-[#2b2d31] hover:bg-[#383a40] text-xs font-semibold text-white cursor-pointer">
                          Загрузить баннер сервера
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              if (!file || !selectedProfileServerId) return;
                              const res = await api.uploadMyServerBanner(selectedProfileServerId, file);
                              useAppStore.getState().upsertServer(res.server);
                              setProfileFeedback({ type: 'ok', text: 'Баннер на сервере обновлён!' });
                            }}
                          />
                        </label>
                      </div>
                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={savingSrvProfile}
                          onClick={async () => {
                            if (!selectedProfileServerId) return;
                            setSavingSrvProfile(true);
                            try {
                              const res = await api.updateMyServerProfile(selectedProfileServerId, {
                                nickname: srvNick.trim(),
                                bio: srvBio.trim()
                              });
                              useAppStore.getState().upsertServer(res.server);
                              setProfileFeedback({ type: 'ok', text: 'Профиль сервера сохранён!' });
                            } finally {
                              setSavingSrvProfile(false);
                            }
                          }}
                          className="px-4 py-2 rounded-lg bg-discord-blue hover:bg-discord-blue-hover text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                        >
                          {savingSrvProfile ? 'Сохранение...' : 'Сохранить профиль сервера'}
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}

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
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        maxLength={128}
                        value={profileCustomStatus}
                        onChange={(e) => setProfileCustomStatus(e.target.value)}
                        placeholder="Чем вы занимаетесь?"
                        className="flex-1 bg-[#1e1f22] text-gray-200 p-2.5 rounded border border-discord-gray-900/50 outline-none focus:border-discord-blue transition-colors"
                      />
                      <select
                        value={profileStatusExpiry}
                        onChange={(e) => setProfileStatusExpiry(e.target.value as any)}
                        title="Очистить через"
                        className="bg-[#1e1f22] text-xs text-gray-200 px-2.5 py-2.5 rounded border border-discord-gray-900/50 outline-none focus:border-discord-blue"
                      >
                        <option value="keep">Как есть</option>
                        <option value="never">Не очищать</option>
                        <option value="30">30 минут</option>
                        <option value="60">1 час</option>
                        <option value="240">4 часа</option>
                        <option value="today">Сегодня</option>
                      </select>
                    </div>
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
                    <p className="text-[11px] text-discord-gray-400 mt-1.5">
                      Поддерживаются JPG, PNG, а также анимированные GIF и WebP (до 10 МБ).
                    </p>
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
                      <HexColorInput
                        value={profileBannerColor}
                        onChange={setProfileBannerColor}
                        title="Свой цвет баннера"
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
                    <p className="text-[11px] text-discord-gray-400 mt-1.5">
                      Поддерживаются JPG, PNG, а также анимированные GIF и WebP (до 15 МБ).
                    </p>
                  </div>

                  <div className="mb-5 border-t border-discord-gray-700/50 pt-5">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-bold text-discord-gray-400 uppercase">
                        Цвета темы профиля (Nitro)
                      </span>
                      {(profileThemePrimary || profileThemeAccent) && (
                        <button
                          type="button"
                          onClick={() => {
                            setProfileThemePrimary('');
                            setProfileThemeAccent('');
                          }}
                          className="text-xs text-discord-gray-400 hover:text-white hover:underline cursor-pointer"
                        >
                          Сбросить тему
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-3 flex-wrap mb-3">
                      <HexColorInput
                        label="Основной"
                        value={profileThemePrimary || '#4f46e5'}
                        onChange={(hex) => {
                          setProfileThemePrimary(hex);
                          if (!profileThemeAccent) setProfileThemeAccent('#7c3aed');
                        }}
                      />
                      <HexColorInput
                        label="Акцент"
                        value={profileThemeAccent || '#7c3aed'}
                        onChange={(hex) => {
                          setProfileThemeAccent(hex);
                          if (!profileThemePrimary) setProfileThemePrimary('#4f46e5');
                        }}
                      />
                    </div>
                    {(profileThemePrimary || profileThemeAccent) && (
                      <div
                        className="h-3 w-full rounded-full mb-3 border border-white/[0.08]"
                        style={{
                          background: `linear-gradient(90deg, ${profileThemePrimary || '#4f46e5'}, ${profileThemeAccent || profileThemePrimary || '#7c3aed'})`
                        }}
                      />
                    )}
                    <div className="flex items-center gap-2 flex-wrap">
                      {NITRO_THEME_PRESETS.map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => {
                            setProfileThemePrimary(preset.primary);
                            setProfileThemeAccent(preset.accent);
                          }}
                          className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#1e1f22] hover:bg-[#2b2d31] border border-white/[0.08] text-xs text-gray-200 cursor-pointer"
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-full"
                            style={{ background: `linear-gradient(135deg, ${preset.primary}, ${preset.accent})` }}
                          />
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="mb-5 border-t border-discord-gray-700/50 pt-5">
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-xs font-bold text-discord-gray-400 uppercase">
                        Стиль отображаемого имени
                      </span>
                      {profileNameEffect && (
                        <button
                          type="button"
                          onClick={() => setProfileNameEffect('')}
                          className="text-xs text-discord-gray-400 hover:text-white hover:underline cursor-pointer"
                        >
                          Сбросить
                        </button>
                      )}
                    </div>

                    <div className="text-xs font-semibold text-gray-200 mb-2">Выбор эффекта</div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4">
                      {NAME_EFFECT_OPTIONS.map((opt) => {
                        const active = profileNameEffect === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setProfileNameEffect(opt.id)}
                            className={cn(
                              'h-14 px-2.5 rounded-lg bg-[#111216] border flex items-center justify-center text-sm font-bold transition-all cursor-pointer overflow-hidden',
                              active
                                ? 'border-discord-blue ring-1 ring-discord-blue bg-[#161822]'
                                : 'border-white/[0.08] hover:border-white/25'
                            )}
                          >
                            <StyledDisplayName
                              name={opt.label}
                              effect={opt.id}
                              primaryColor={profileNameColorPrimary}
                              secondaryColor={profileNameColorSecondary}
                              className="truncate"
                            />
                          </button>
                        );
                      })}
                    </div>

                    <div className="text-xs font-semibold text-gray-200 mb-2">Выбор цвета</div>
                    <div className="flex items-center gap-2.5 flex-wrap mb-3">
                      <div
                        className="h-11 px-2.5 rounded-lg border border-white/[0.12] flex items-center gap-4"
                        style={{
                          background: `linear-gradient(90deg, ${profileNameColorPrimary}, ${profileNameColorSecondary})`
                        }}
                      >
                        <input
                          type="color"
                          value={profileNameColorPrimary}
                          onChange={(e) => {
                            setProfileNameColorPrimary(e.target.value.toLowerCase());
                            if (!profileNameEffect) setProfileNameEffect('gradient');
                          }}
                          title="Цвет 1"
                          className="w-7 h-7 rounded-md cursor-pointer border-2 border-white/90 bg-transparent p-0"
                        />
                        <input
                          type="color"
                          value={profileNameColorSecondary}
                          onChange={(e) => {
                            setProfileNameColorSecondary(e.target.value.toLowerCase());
                            if (!profileNameEffect) setProfileNameEffect('gradient');
                          }}
                          title="Цвет 2"
                          className="w-7 h-7 rounded-md cursor-pointer border-2 border-white/90 bg-transparent p-0"
                        />
                      </div>

                      {NAME_COLOR_PRESETS.map(([c1, c2]) => {
                        const selected =
                          profileNameColorPrimary.toLowerCase() === c1.toLowerCase() &&
                          profileNameColorSecondary.toLowerCase() === c2.toLowerCase();
                        return (
                          <button
                            key={`${c1}-${c2}`}
                            type="button"
                            onClick={() => {
                              setProfileNameColorPrimary(c1);
                              setProfileNameColorSecondary(c2);
                              if (!profileNameEffect) setProfileNameEffect('gradient');
                            }}
                            title={`${c1} → ${c2}`}
                            className={cn(
                              'w-11 h-11 rounded-lg border-2 cursor-pointer transition-transform hover:scale-105',
                              selected ? 'border-white' : 'border-white/[0.08]'
                            )}
                            style={{ background: `linear-gradient(135deg, ${c1}, ${c2})` }}
                          />
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-3 flex-wrap">
                      <HexColorInput
                        label="Цвет 1"
                        value={profileNameColorPrimary}
                        onChange={(hex) => {
                          setProfileNameColorPrimary(hex);
                          if (!profileNameEffect) setProfileNameEffect('gradient');
                        }}
                      />
                      <HexColorInput
                        label="Цвет 2"
                        value={profileNameColorSecondary}
                        onChange={(hex) => {
                          setProfileNameColorSecondary(hex);
                          if (!profileNameEffect) setProfileNameEffect('gradient');
                        }}
                      />
                    </div>
                  </div>

                  <div className="mb-6 border-t border-discord-gray-700/50 pt-5">
                    <div className="text-xs font-bold text-discord-gray-400 uppercase mb-2.5">Украшение аватара</div>
                    <div className="grid grid-cols-4 gap-2 mb-5">
                      {AVATAR_DECORATIONS.map((dec) => (
                        <button
                          key={dec.id}
                          type="button"
                          onClick={() => setProfileDecoration(dec.id)}
                          className={cn(
                            'p-2 rounded-lg bg-[#1e1f22] border text-center cursor-pointer transition-all',
                            profileDecoration === dec.id ? 'border-discord-blue bg-[#262838]' : 'border-white/[0.06] hover:border-white/20'
                          )}
                        >
                          <div className="text-lg leading-none mb-1">{dec.emoji}</div>
                          <div className="text-[11px] text-gray-200 truncate">{dec.label}</div>
                        </button>
                      ))}
                    </div>

                    <div className="text-xs font-bold text-discord-gray-400 uppercase mb-2.5">Эффект профиля</div>
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 mb-5">
                      {PROFILE_EFFECTS.map((ef) => (
                        <button
                          key={ef.id}
                          type="button"
                          onClick={() => setProfileEffect(ef.id)}
                          className={cn(
                            'p-2 rounded-lg bg-[#1e1f22] border text-center cursor-pointer transition-all',
                            profileEffect === ef.id ? 'border-discord-blue bg-[#262838]' : 'border-white/[0.06] hover:border-white/20'
                          )}
                        >
                          <div className="text-lg leading-none mb-1">{ef.emoji}</div>
                          <div className="text-[11px] text-gray-200 truncate">{ef.label}</div>
                        </button>
                      ))}
                    </div>

                    <div className="text-xs font-bold text-discord-gray-400 uppercase mb-2.5">Связанные аккаунты</div>
                    <div className="flex flex-col gap-2 mb-3">
                      {profileConnections.map((conn, idx) => (
                        <div key={`${conn.platform}-${idx}`} className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#1e1f22] border border-white/[0.06] text-xs">
                          <span className="font-semibold text-white">
                            {CONNECTION_PLATFORMS[conn.platform]?.label}: <span className="text-gray-300 font-normal">{conn.handle}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => setProfileConnections((prev) => prev.filter((_, i) => i !== idx))}
                            className="text-discord-gray-400 hover:text-red-400 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <select
                        value={newConnPlatform}
                        onChange={(e) => setNewConnPlatform(e.target.value as ConnectionPlatform)}
                        className="h-9 px-2.5 rounded-lg bg-[#1e1f22] border border-white/[0.06] text-xs text-white outline-none"
                      >
                        {(Object.keys(CONNECTION_PLATFORMS) as ConnectionPlatform[]).map((p) => (
                          <option key={p} value={p}>{CONNECTION_PLATFORMS[p].label}</option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={newConnHandle}
                        onChange={(e) => setNewConnHandle(e.target.value)}
                        placeholder={CONNECTION_PLATFORMS[newConnPlatform].placeholder}
                        className="flex-1 h-9 px-3 rounded-lg bg-[#1e1f22] border border-white/[0.06] text-xs text-white outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const h = newConnHandle.trim();
                          if (!h) return;
                          const url = newConnUrl.trim() || CONNECTION_PLATFORMS[newConnPlatform].defaultUrl(h);
                          setProfileConnections((prev) => [...prev, { platform: newConnPlatform, handle: h, url }].slice(0, 8));
                          setNewConnHandle('');
                          setNewConnUrl('');
                        }}
                        className="px-3 h-9 rounded-lg bg-discord-blue hover:bg-discord-blue-hover text-white text-xs font-semibold cursor-pointer flex-shrink-0"
                      >
                        Добавить
                      </button>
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
                {(() => {
                  const previewTheme = buildProfileThemeStyle(profileThemePrimary, profileThemeAccent);
                  return (
                    <div className="w-[310px] flex-shrink-0">
                      <div className="text-xs font-bold text-discord-gray-400 uppercase mb-2">Предпросмотр</div>
                      <div
                        className="bg-[#111216] rounded-[14px] pb-4 overflow-hidden border-2 border-discord-gray-700/50 shadow-xl"
                        style={previewTheme.hasTheme ? previewTheme.cardStyle : undefined}
                      >
                        <div className="h-[96px] relative" style={{ backgroundColor: profileBannerColor }}>
                          {bannerSrc && <img src={bannerSrc} alt="Banner preview" className="w-full h-full object-cover" />}
                          <div className="absolute -bottom-10 left-4 w-[78px] h-[78px] rounded-full border-[6px] border-[#111216] bg-discord-blue flex items-center justify-center text-3xl font-bold text-white shadow-sm">
                            {avatarSrc ? (
                              <img src={avatarSrc} alt={previewName} className="w-full h-full object-cover rounded-full" />
                            ) : (
                              previewName.charAt(0).toUpperCase()
                            )}
                            <StatusBadge
                              status={currentUser?.status || 'online'}
                              size={20}
                              cutoutColor="#111216"
                              className="absolute -bottom-0.5 -right-0.5"
                            />
                          </div>
                          {profileCustomStatus.trim() && (
                            <div className="absolute left-[102px] right-3 -bottom-7 z-10 flex items-start gap-1">
                              <div className="flex flex-col items-center gap-0.5 mt-1.5 flex-shrink-0">
                                <span className="w-2 h-2 rounded-full bg-[#18191e]/95 border border-white/[0.08]" />
                                <span className="w-1.5 h-1.5 rounded-full bg-[#18191e]/95 border border-white/[0.08] -ml-1.5" />
                              </div>
                              <div className="bg-[#18191e]/95 border border-white/[0.08] rounded-xl px-2.5 py-1 text-xs text-gray-100 line-clamp-2 shadow">
                                {profileCustomStatus.trim()}
                              </div>
                            </div>
                          )}
                        </div>
                        <div className="px-4 pt-12">
                          <div className="font-bold text-white text-xl leading-tight">
                            <StyledDisplayName
                              name={previewName}
                              effect={profileNameEffect || null}
                              primaryColor={profileNameColorPrimary}
                              secondaryColor={profileNameColorSecondary}
                            />
                          </div>
                          <div className="text-xs text-gray-300 mb-2 flex items-center gap-1.5 flex-wrap mt-0.5">
                            <span>{username}</span>
                            {profilePronouns.trim() && <span>• {profilePronouns.trim()}</span>}
                          </div>
                          {currentUser && (
                            <div className="mb-3">
                              <ProfileBadges user={currentUser} servers={servers} />
                            </div>
                          )}
                          <div className="bg-black/25 rounded-[10px] border border-white/[0.06] p-3">
                            <div className="text-[11px] font-bold text-discord-gray-400 uppercase mb-1">Обо мне</div>
                            <div className="text-sm text-gray-200 whitespace-pre-wrap break-words">
                              {profileBio.trim() ? <MarkdownContent content={profileBio.trim()} /> : 'Пока пусто'}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
          )}

          {activeTab === 'appearance' && (
            <div className="animate-in fade-in slide-in-from-right-4 duration-300">
              <h2 className="text-xl font-bold text-white mb-6">Внешний вид</h2>

              <div className="flex items-center justify-between mb-3">
                <p className="text-discord-gray-400 font-bold uppercase text-xs">
                  Темы приложения (синхронизируются с аккаунтом на ПК и iPhone)
                </p>
                {savingTheme && <span className="text-[11px] text-emerald-400">Сохранение...</span>}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-5">
                {CLIENT_THEME_PRESETS.map((preset) => {
                  const selected = activeClientTheme === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectClientTheme(preset.id)}
                      style={{
                        background: preset.isGradient
                          ? `linear-gradient(${preset.angle}deg, ${preset.color1} 0%, ${preset.color2} 100%)`
                          : preset.color1
                      }}
                      className={cn(
                        'h-20 rounded-xl border-2 flex flex-col justify-between p-3 text-left cursor-pointer relative overflow-hidden transition-all',
                        selected ? 'border-discord-blue shadow-[0_0_0_1px_var(--brand)]' : 'border-white/[0.1] hover:border-white/30'
                      )}
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-white/80 border border-black/20" />
                        <span className="w-2.5 h-2.5 rounded-full bg-white/40" />
                        {preset.isGradient && (
                          <span className="ml-auto px-1.5 py-0.2 rounded bg-black/35 text-[9px] font-bold uppercase text-white/90">
                            Nitro
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-bold text-white drop-shadow">{preset.label}</div>
                      {selected && (
                        <div className="absolute top-2 right-2 w-5 h-5 bg-discord-blue rounded-full flex items-center justify-center shadow">
                          <Check className="w-3 h-3 text-white" />
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Custom Gradient Builder */}
              <div className="bg-[#1e1f22] border border-white/[0.06] rounded-xl p-4 mb-8">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div>
                    <div className="text-sm font-bold text-white">Свой градиент</div>
                    <div className="text-xs text-discord-gray-400">Выберите два HEX-цвета и угол наклона</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSelectClientTheme('custom', customThemeColor1, customThemeColor2, customThemeAngle)}
                    className="px-3.5 py-1.5 rounded-lg bg-discord-blue hover:bg-discord-blue-hover text-xs font-semibold text-white cursor-pointer"
                  >
                    {activeClientTheme === 'custom' ? 'Обновить тему' : 'Применить'}
                  </button>
                </div>
                <div
                  className="h-10 rounded-lg border border-white/[0.1] mb-3"
                  style={{
                    background: `linear-gradient(${customThemeAngle}deg, ${customThemeColor1} 0%, ${customThemeColor2} 100%)`
                  }}
                />
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                  <div>
                    <div className="text-[11px] font-bold uppercase text-discord-gray-400 mb-1">Цвет 1</div>
                    <HexColorInput
                      value={customThemeColor1}
                      onChange={(hex) => {
                        setCustomThemeColor1(hex);
                        applyClientTheme('custom', hex, customThemeColor2, customThemeAngle);
                      }}
                    />
                  </div>
                  <div>
                    <div className="text-[11px] font-bold uppercase text-discord-gray-400 mb-1">Цвет 2</div>
                    <HexColorInput
                      value={customThemeColor2}
                      onChange={(hex) => {
                        setCustomThemeColor2(hex);
                        applyClientTheme('custom', customThemeColor1, hex, customThemeAngle);
                      }}
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] font-bold uppercase text-discord-gray-400 mb-1">
                      <span>Угол</span>
                      <span className="text-white">{customThemeAngle}°</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={360}
                      value={customThemeAngle}
                      onChange={(e) => {
                        const deg = Number(e.target.value);
                        setCustomThemeAngle(deg);
                        applyClientTheme('custom', customThemeColor1, customThemeColor2, deg);
                      }}
                      className="w-full accent-discord-blue cursor-pointer"
                    />
                  </div>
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

                <div className="text-xs font-bold uppercase text-discord-gray-400 mb-2">
                  Масштаб интерфейса — {uiScale}% <span className="font-normal normal-case text-discord-gray-400/80">(Ctrl + / − / 0)</span>
                </div>
                <div className="flex flex-wrap gap-2 mb-6">
                  {[90, 95, 100, 105, 110, 115, 120].map((sc) => (
                    <button
                      key={sc}
                      type="button"
                      onClick={() => setUiScale(sc)}
                      className={cn(
                        'px-3 py-1.5 rounded text-xs font-semibold transition-colors cursor-pointer',
                        uiScale === sc
                          ? 'bg-discord-blue text-white'
                          : 'bg-[#1e1f22] text-gray-300 hover:bg-discord-gray-700'
                      )}
                    >
                      {sc}%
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

              <div className="border-t border-discord-gray-700/50 pt-6 mt-8">
                {isTauri() ? (
                  <div className="flex flex-col gap-4">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <div className="text-white font-medium">Запускать вместе с Windows</div>
                        <div className="text-sm text-discord-gray-400 mt-0.5">
                          Автоматически открывать Дисковод при входе в систему.
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={autostartSaving}
                        onClick={async () => {
                          setAutostartSaving(true);
                          const next = await setAutostartEnabled(!autostartEnabled);
                          setAutostartState(next);
                          setAutostartSaving(false);
                        }}
                        className={cn(
                          'w-12 h-6 rounded-full p-0.5 transition-colors cursor-pointer flex-shrink-0 disabled:opacity-60',
                          autostartEnabled ? 'bg-green-500' : 'bg-discord-gray-500'
                        )}
                      >
                        <div
                          className={cn(
                            'w-5 h-5 rounded-full bg-white transition-transform',
                            autostartEnabled ? 'translate-x-6' : 'translate-x-0'
                          )}
                        />
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <div className="text-white font-medium">Показывать текущую игру (Игровая активность)</div>
                        <div className="text-sm text-discord-gray-400 mt-0.5">
                          Автоматически отображать запущенную игру в вашем профиле и «Активных контактах».
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setDesktopPrefs({ shareGameActivity: !desktopPrefs.shareGameActivity })}
                        className={cn(
                          'w-12 h-6 rounded-full p-0.5 transition-colors cursor-pointer flex-shrink-0',
                          desktopPrefs.shareGameActivity ? 'bg-green-500' : 'bg-discord-gray-500'
                        )}
                      >
                        <div
                          className={cn(
                            'w-5 h-5 rounded-full bg-white transition-transform',
                            desktopPrefs.shareGameActivity ? 'translate-x-6' : 'translate-x-0'
                          )}
                        />
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <div className="text-white font-medium">Сворачивать в трей при закрытии окна</div>
                        <div className="text-sm text-discord-gray-400 mt-0.5">
                          Если выключить, нажатие на крестик полностью закроет приложение.
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setDesktopPrefs({ closeToTray: !desktopPrefs.closeToTray })}
                        className={cn(
                          'w-12 h-6 rounded-full p-0.5 transition-colors cursor-pointer flex-shrink-0',
                          desktopPrefs.closeToTray ? 'bg-green-500' : 'bg-discord-gray-500'
                        )}
                      >
                        <div
                          className={cn(
                            'w-5 h-5 rounded-full bg-white transition-transform',
                            desktopPrefs.closeToTray ? 'translate-x-6' : 'translate-x-0'
                          )}
                        />
                      </button>
                    </div>

                    <div className="bg-[#1e1f22] rounded-md p-3.5 border border-discord-gray-700/50 flex items-center justify-between gap-4 flex-wrap">
                      <div>
                        <div className="text-sm font-semibold text-white">
                          Дисковод Desktop {desktopAppVersion ? `v${desktopAppVersion}` : ''}
                        </div>
                        <div className="text-xs text-discord-gray-400 mt-0.5">
                          {updateCheckStatus?.text || 'Автоматическая проверка обновлений при запуске и каждые 15 минут.'}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {updateCheckStatus?.install ? (
                          <button
                            type="button"
                            onClick={() => updateCheckStatus.install?.()}
                            className="px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                          >
                            Обновить и перезапустить
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={updateCheckStatus?.checking}
                            onClick={async () => {
                              setUpdateCheckStatus({ checking: true, text: 'Проверка обновлений...' });
                              const res = await checkForDesktopUpdateManual();
                              if (res.status === 'up-to-date') {
                                setUpdateCheckStatus({ text: 'Установлена последняя версия.' });
                              } else if (res.status === 'available' && res.install) {
                                setUpdateCheckStatus({
                                  text: `Доступно обновление v${res.version}`,
                                  install: res.install
                                });
                              } else {
                                setUpdateCheckStatus({ text: res.error || 'Не удалось проверить обновления.' });
                              }
                            }}
                            className="px-3 py-1.5 rounded bg-discord-blue hover:bg-[#4752C4] disabled:opacity-60 text-white text-xs font-medium cursor-pointer"
                          >
                            {updateCheckStatus?.checking ? 'Проверка...' : 'Проверить обновления'}
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="bg-[#1e1f22] rounded-md p-3.5 border border-discord-gray-700/50 flex flex-col gap-3">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="text-sm font-semibold text-white">Мои игры (Игровая активность)</div>
                          <div className="text-xs text-discord-gray-400">
                            Добавьте любую программу или игру (.exe), чтобы она отображалась в вашем профиле.
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => listRunningDesktopProcesses().then(setRunningProcesses)}
                          className="text-xs px-2.5 py-1 rounded bg-[#111214] hover:bg-white/[0.08] text-gray-200 border border-white/[0.08] cursor-pointer flex-shrink-0"
                        >
                          Обновить .exe
                        </button>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <select
                          value=""
                          onChange={(e) => {
                            const exe = e.target.value;
                            if (!exe) return;
                            setNewGameExe(exe);
                            if (!newGameName.trim()) {
                              setNewGameName(exe.replace(/\.exe$/i, ''));
                            }
                          }}
                          className="h-8 px-2.5 rounded bg-[#111214] text-xs text-gray-200 border border-white/[0.08] outline-none max-w-[180px]"
                        >
                          <option value="">Выбрать процесс...</option>
                          {runningProcesses.map((proc) => (
                            <option key={proc} value={proc}>
                              {proc}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={newGameExe}
                          onChange={(e) => setNewGameExe(e.target.value)}
                          placeholder="game.exe"
                          className="w-36 h-8 px-2.5 rounded bg-[#111214] text-xs text-gray-100 border border-white/[0.08] outline-none focus:border-discord-blue font-mono"
                        />
                        <input
                          type="text"
                          value={newGameName}
                          onChange={(e) => setNewGameName(e.target.value)}
                          placeholder="Название игры"
                          className="flex-1 min-w-[140px] h-8 px-2.5 rounded bg-[#111214] text-xs text-gray-100 border border-white/[0.08] outline-none focus:border-discord-blue"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const exe = newGameExe.trim();
                            const name = newGameName.trim();
                            if (!exe || !name) return;
                            const filtered = desktopPrefs.customGames.filter(
                              (g) => g.exe.toLowerCase() !== exe.toLowerCase()
                            );
                            setDesktopPrefs({ customGames: [...filtered, { exe, name }] });
                            setNewGameExe('');
                            setNewGameName('');
                          }}
                          className="h-8 px-3 rounded bg-discord-blue hover:bg-[#4752C4] text-white text-xs font-medium cursor-pointer"
                        >
                          Добавить
                        </button>
                      </div>

                      {desktopPrefs.customGames.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {desktopPrefs.customGames.map((g) => (
                            <div
                              key={g.exe}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#111214] border border-white/[0.08] text-xs text-gray-200"
                            >
                              <span className="font-medium text-white">{g.name}</span>
                              <span className="text-[10px] text-discord-gray-400 font-mono">({g.exe})</span>
                              <button
                                type="button"
                                onClick={() =>
                                  setDesktopPrefs({
                                    customGames: desktopPrefs.customGames.filter((x) => x.exe !== g.exe)
                                  })
                                }
                                className="text-discord-gray-400 hover:text-red-400 cursor-pointer"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="bg-[#1e1f22] rounded-md p-3.5 border border-discord-gray-700/50 text-xs text-discord-gray-300 space-y-1">
                      <div className="font-bold text-white uppercase mb-1">Глобальные горячие клавиши (поверх игр)</div>
                      <div><code className="text-gray-100 bg-[#111214] px-1.5 py-0.5 rounded">Ctrl + Shift + M</code> — Вкл/выкл микрофон</div>
                      <div><code className="text-gray-100 bg-[#111214] px-1.5 py-0.5 rounded">Ctrl + Shift + D</code> — Вкл/выкл звук</div>
                      <div><span className="text-gray-100 font-medium">Push-to-Talk</span> — работает глобально, если выбран в «Голос и видео»</div>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-4 flex-wrap bg-[#1e1f22] rounded-md p-4 border border-discord-gray-700/50">
                    <div>
                      <div className="text-white font-semibold">Приложение для Windows (.exe)</div>
                      <div className="text-sm text-discord-gray-400 mt-0.5">
                        Лёгкий клиент на Rust (Tauri) с треем, автозапуском и глобальными хоткеями поверх игр.
                      </div>
                    </div>
                    <a
                      href={DESKTOP_RELEASES_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-discord-blue hover:bg-[#4752C4] text-white text-sm font-medium transition-colors"
                    >
                      <Download className="w-4 h-4" />
                      Скачать
                    </a>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'voice' && <VoiceSettingsTab />}

          {activeTab === 'keybinds' && (
            <div className="animate-in fade-in slide-in-from-right-4 duration-300 flex flex-col gap-6">
              <div>
                <h2 className="text-xl font-bold text-white">Режим стримера</h2>
                <p className="text-sm text-discord-gray-400 mt-1">
                  Скрывает электронную почту, коды приглашений и отключает звуки/уведомления во время трансляции.
                </p>
                <div className="mt-4 bg-[#1e1f22] rounded-xl border border-white/[0.06] divide-y divide-white/[0.06]">
                  <label className="flex items-center justify-between gap-4 px-4 py-3.5 cursor-pointer">
                    <div>
                      <div className="text-sm font-semibold text-white">Включить режим стримера</div>
                      <div className="text-xs text-discord-gray-400 mt-0.5">
                        Скрывает конфиденциальные данные и глушит оповещения
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={streamerMode}
                      onChange={(e) => setStreamerMode(e.target.checked)}
                      className="w-5 h-5 accent-[#5865f2] cursor-pointer flex-shrink-0"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-4 px-4 py-3.5 cursor-pointer">
                    <div>
                      <div className="text-sm font-semibold text-white">Автоматически при запуске OBS / Streamlabs</div>
                      <div className="text-xs text-discord-gray-400 mt-0.5">
                        Работает в ПК-приложении Дисковод (сканирует obs64.exe, Streamlabs, XSplit)
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={streamerAutoDetect}
                      onChange={(e) => setStreamerAutoDetect(e.target.checked)}
                      className="w-5 h-5 accent-[#5865f2] cursor-pointer flex-shrink-0"
                    />
                  </label>
                </div>
              </div>

              <div className="border-t border-white/[0.07] pt-6">
                <div className="flex items-center justify-between gap-3 flex-wrap mb-4">
                  <div>
                    <h2 className="text-xl font-bold text-white">Горячие клавиши</h2>
                    <p className="text-sm text-discord-gray-400 mt-1">
                      Нажмите на комбинацию и введите новое сочетание клавиш.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      resetKeybinds();
                      setRecordingKeybind(null);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#2b2d31] hover:bg-[#383a40] text-xs font-semibold text-gray-200 border border-white/[0.06] cursor-pointer"
                  >
                    Сбросить по умолчанию
                  </button>
                </div>

                <div className="bg-[#1e1f22] rounded-xl border border-white/[0.06] divide-y divide-white/[0.06]">
                  {(
                    [
                      { key: 'toggleMute', label: 'Включить / выключить микрофон' },
                      { key: 'toggleDeafen', label: 'Включить / выключить звук' },
                      { key: 'quickSwitcher', label: 'Быстрый переход по каналам' },
                      { key: 'toggleStreamerMode', label: 'Переключить режим стримера' }
                    ] as const
                  ).map((item) => {
                    const isRec = recordingKeybind === item.key;
                    return (
                      <div key={item.key} className="flex items-center justify-between gap-4 px-4 py-3.5">
                        <span className="text-sm font-medium text-gray-100">{item.label}</span>
                        <button
                          type="button"
                          onClick={() => setRecordingKeybind(isRec ? null : item.key)}
                          onKeyDown={(e) => {
                            if (!isRec) return;
                            e.preventDefault();
                            e.stopPropagation();
                            if (e.key === 'Escape') {
                              setRecordingKeybind(null);
                              return;
                            }
                            if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return;
                            const parts: string[] = [];
                            if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
                            if (e.shiftKey) parts.push('Shift');
                            if (e.altKey) parts.push('Alt');
                            const label =
                              e.code.startsWith('Key')
                                ? e.code.slice(3).toUpperCase()
                                : e.code.startsWith('Digit')
                                  ? e.code.slice(5)
                                  : e.key.length === 1
                                    ? e.key.toUpperCase()
                                    : e.key;
                            parts.push(label);
                            setKeybind(item.key, parts.join('+'));
                            setRecordingKeybind(null);
                          }}
                          className={cn(
                            'px-3 py-1.5 rounded-lg text-xs font-mono font-bold border transition-colors cursor-pointer min-w-[130px] text-center',
                            isRec
                              ? 'bg-red-500/20 border-red-400 text-red-200 animate-pulse'
                              : 'bg-[#111216] border-white/[0.1] text-gray-100 hover:border-discord-blue'
                          )}
                        >
                          {isRec ? 'Нажмите клавиши...' : keybinds[item.key]}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'devices' && (
            <div className="animate-in fade-in slide-in-from-right-4 duration-300">
              <div className="flex items-center justify-between gap-4 flex-wrap mb-6">
                <div>
                  <h2 className="text-xl font-bold text-white">Устройства</h2>
                  <p className="text-sm text-discord-gray-400 mt-1">
                    Список всех активных сессий вашего аккаунта. Завершите незнакомые или старые устройства.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={loadSessions}
                  disabled={sessionsLoading}
                  className="flex items-center gap-1.5 h-9 px-3 rounded bg-[#1e1f22] hover:bg-discord-gray-700 text-gray-200 text-sm font-medium border border-discord-gray-700/50 cursor-pointer"
                >
                  <RefreshCw className={cn('w-4 h-4', sessionsLoading && 'animate-spin')} />
                  Обновить
                </button>
              </div>

              {sessionsError && (
                <div className="mb-4 px-3 py-2 rounded bg-red-500/15 border border-red-500/40 text-red-300 text-sm">
                  {sessionsError}
                </div>
              )}

              {sessionsLoading && sessions.length === 0 ? (
                <div className="bg-[#1e1f22] rounded-md p-6 text-sm text-discord-gray-400">Загрузка активных сессий...</div>
              ) : (
                <>
                  {(() => {
                    const current = sessions.find((s) => s.isCurrent);
                    const others = sessions.filter((s) => !s.isCurrent);
                    const renderIcon = (label: string) =>
                      /Android|iOS/i.test(label) ? (
                        <Smartphone className="w-5 h-5 text-discord-gray-300" />
                      ) : (
                        <Laptop className="w-5 h-5 text-discord-gray-300" />
                      );

                    return (
                      <div className="flex flex-col gap-6">
                        {current && (
                          <div>
                            <div className="text-xs font-bold text-discord-gray-400 uppercase mb-2">Текущее устройство</div>
                            <div className="bg-[#1e1f22] rounded-md p-4 border border-discord-gray-700/50 flex items-center justify-between gap-4">
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="w-10 h-10 rounded-full bg-discord-gray-700 flex items-center justify-center flex-shrink-0">
                                  {renderIcon(current.deviceLabel)}
                                </div>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="font-semibold text-white text-sm">{current.deviceLabel}</span>
                                    <span className="text-[10px] uppercase px-1.5 py-0.5 rounded bg-green-500/20 text-green-300 font-bold">
                                      Текущая сессия
                                    </span>
                                  </div>
                                  <div className="text-xs text-discord-gray-400 mt-0.5">
                                    {current.ipAddress ? `IP: ${current.ipAddress} • ` : ''}
                                    Вход: {new Date(current.createdAt).toLocaleString('ru-RU')}
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>
                        )}

                        <div>
                          <div className="flex items-center justify-between gap-3 mb-2">
                            <div className="text-xs font-bold text-discord-gray-400 uppercase">
                              Другие активные сессии ({others.length})
                            </div>
                            {others.length > 0 && (
                              <button
                                type="button"
                                onClick={handleRevokeOtherSessions}
                                className="flex items-center gap-1.5 text-xs font-medium text-red-400 hover:text-red-300 hover:underline cursor-pointer"
                              >
                                <LogOut className="w-3.5 h-3.5" />
                                Выйти со всех остальных устройств
                              </button>
                            )}
                          </div>

                          <div className="bg-[#1e1f22] rounded-md border border-discord-gray-700/50 divide-y divide-discord-gray-700/40">
                            {others.length === 0 ? (
                              <div className="p-4 text-sm text-discord-gray-400">
                                Других активных сессий нет.
                              </div>
                            ) : (
                              others.map((sess) => (
                                <div key={sess.id} className="flex items-center justify-between gap-4 px-4 py-3">
                                  <div className="flex items-center gap-3 min-w-0">
                                    <div className="w-9 h-9 rounded-full bg-discord-gray-700/80 flex items-center justify-center flex-shrink-0">
                                      {renderIcon(sess.deviceLabel)}
                                    </div>
                                    <div className="min-w-0">
                                      <div className="font-medium text-gray-100 text-sm">{sess.deviceLabel}</div>
                                      <div className="text-xs text-discord-gray-400 mt-0.5">
                                        {sess.ipAddress ? `IP: ${sess.ipAddress} • ` : ''}
                                        Активность: {new Date(sess.lastActiveAt).toLocaleString('ru-RU')}
                                      </div>
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => handleRevokeSession(sess.id)}
                                    className="px-3 py-1.5 rounded bg-red-500/15 hover:bg-red-500/30 text-red-300 border border-red-500/30 text-xs font-medium transition-colors cursor-pointer flex-shrink-0"
                                  >
                                    Завершить
                                  </button>
                                </div>
                              ))
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </>
              )}
            </div>
          )}

          {['privacy'].includes(activeTab) && (
            <div className="animate-in fade-in slide-in-from-right-4 duration-300">
              <h2 className="text-xl font-bold text-white mb-6">В разработке</h2>
              <p className="text-discord-gray-400">Эта вкладка пока пуста. Дисковод еще строится! 🚧</p>
            </div>
          )}
        </div>

        {/* Unsaved changes bar */}
        {activeTab === 'profiles' && isProfileDirty && (
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-[30] w-[92%] max-w-[700px] bg-[#111214] border border-discord-gray-700/70 shadow-2xl rounded-lg px-4 py-2.5 flex items-center justify-between gap-4">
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
        <button
          type="button"
          onClick={() => setSettingsOpen(false)}
          title="Закрыть (ESC)"
          className="hidden md:flex absolute top-4 right-4 w-8 h-8 rounded-full bg-black/45 hover:bg-black/75 text-gray-300 hover:text-white items-center justify-center cursor-pointer transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      </div>
      <ImageCropModal
        file={cropTarget?.file || null}
        aspect={cropTarget?.kind === 'banner' ? 3 : 1}
        title={cropTarget?.kind === 'banner' ? 'Обрезать баннер' : 'Обрезать аватар'}
        onCancel={() => setCropTarget(null)}
        onConfirm={async (croppedFile) => {
          const kind = cropTarget?.kind;
          setCropTarget(null);
          if (kind === 'banner') {
            await uploadBannerFile(croppedFile);
          } else if (kind === 'avatar') {
            await uploadAvatarFile(croppedFile);
          }
        }}
      />
    </div>,
    document.body
  );
}
