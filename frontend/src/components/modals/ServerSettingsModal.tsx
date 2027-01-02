import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDown, ArrowUp, Ban, Bot, Check, ClipboardList, Copy, Music, Play, Plus, Shield, Trash2, Upload, UserCheck, UserMinus, X } from 'lucide-react';
import { api, BACKEND_ORIGIN, resolveAssetUrl } from '../../lib/api';
import type { AuditLogEntry, ChannelWebhook, Permission, ServerBan, ServerBotWithToken, ServerInvite, ServerRole, UserPublic } from '../../lib/api';
import { cn } from '../../lib/utils';
import { hasServerPermission, useAppStore } from '../../store/useAppStore';

const ROLE_COLOR_PRESETS = ['#4ade80', '#5865F2', '#f87171', '#f0b232', '#eb459e', '#38bdf8', '#c084fc', '#99aab5'];

const PERMISSION_META: Array<{ key: Permission; label: string; desc: string }> = [
  { key: 'ADMINISTRATOR', label: 'Администратор', desc: 'Даёт все права на сервере.' },
  { key: 'MANAGE_SERVER', label: 'Управлять сервером', desc: 'Изменять название, иконку и приглашения.' },
  { key: 'MANAGE_CHANNELS', label: 'Управлять каналами', desc: 'Создавать, изменять и удалять каналы и категории.' },
  { key: 'MANAGE_ROLES', label: 'Управлять ролями', desc: 'Создавать и выдавать роли участникам.' },
  { key: 'MANAGE_MESSAGES', label: 'Управлять сообщениями', desc: 'Удалять чужие сообщения в каналах.' },
  { key: 'KICK_MEMBERS', label: 'Выгонять участников', desc: 'Исключать пользователей с сервера.' },
  { key: 'BAN_MEMBERS', label: 'Банить участников', desc: 'Блокировать пользователей на сервере.' },
  { key: 'CREATE_INVITE', label: 'Создавать приглашения', desc: 'Генерировать инвайт-коды на этот сервер.' }
];

type TabId = 'overview' | 'roles' | 'members' | 'bans' | 'audit' | 'automod' | 'onboarding' | 'bots' | 'invites' | 'webhooks' | 'emojis' | 'stickers' | 'soundboard';

const AUDIT_ACTION_LABELS: Record<string, string> = {
  SERVER_UPDATE: 'Изменение сервера',
  CHANNEL_CREATE: 'Создание канала',
  CHANNEL_UPDATE: 'Настройка канала',
  CHANNEL_DELETE: 'Удаление канала',
  ROLE_CREATE: 'Создание роли',
  ROLE_UPDATE: 'Изменение роли',
  ROLE_DELETE: 'Удаление роли',
  MEMBER_ROLES_UPDATE: 'Роли участника',
  MEMBER_KICK: 'Кик участника',
  MEMBER_BAN: 'Бан участника',
  MEMBER_UNBAN: 'Разбан участника',
  MEMBER_TIMEOUT: 'Тайм-аут участника',
  MEMBER_TIMEOUT_REMOVE: 'Снят тайм-аут',
  SOUND_CREATE: 'Добавлен звук',
  SOUND_DELETE: 'Удалён звук',
  MESSAGES_PURGE: 'Очистка сообщений',
  AUTOMOD_UPDATE: 'Настройка AutoMod',
  AUTOMOD_BLOCK: 'Блокировка AutoMod'
};

export function ServerSettingsModal() {
  const {
    serverSettings,
    setServerSettings,
    servers,
    users,
    currentUser,
    upsertServer,
    removeServer
  } = useAppStore();

  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Overview state
  const [serverName, setServerName] = useState('');
  const [savingOverview, setSavingOverview] = useState(false);
  const [uploadingIcon, setUploadingIcon] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const iconInputRef = useRef<HTMLInputElement>(null);
  const bannerInputRef = useRef<HTMLInputElement>(null);

  // Roles state
  const [selectedRoleId, setSelectedRoleId] = useState<string | null>(null);
  const [roleDraft, setRoleDraft] = useState<{
    name: string;
    color: string;
    hoist: boolean;
    permissions: Permission[];
  } | null>(null);
  const [savingRole, setSavingRole] = useState(false);

  // Invites state
  const [invites, setInvites] = useState<ServerInvite[]>([]);
  const [invitesLoading, setInvitesLoading] = useState(false);
  const [inviteMaxUses, setInviteMaxUses] = useState('1');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Emojis & Stickers state
  const [newEmojiName, setNewEmojiName] = useState('');
  const [newEmojiFile, setNewEmojiFile] = useState<File | null>(null);
  const [uploadingEmoji, setUploadingEmoji] = useState(false);
  const [newStickerName, setNewStickerName] = useState('');
  const [newStickerFile, setNewStickerFile] = useState<File | null>(null);
  const [uploadingSticker, setUploadingSticker] = useState(false);

  // Soundboard state
  const [newSoundName, setNewSoundName] = useState('');
  const [newSoundEmoji, setNewSoundEmoji] = useState('🔊');
  const [newSoundFile, setNewSoundFile] = useState<File | null>(null);
  const [uploadingSound, setUploadingSound] = useState(false);

  // Bans & Audit state
  const [bans, setBans] = useState<ServerBan[]>([]);
  const [bansLoading, setBansLoading] = useState(false);
  const [banSearch, setBanSearch] = useState('');
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditFilter, setAuditFilter] = useState('');

  // Webhooks state
  const [webhooks, setWebhooks] = useState<ChannelWebhook[]>([]);
  const [webhooksLoading, setWebhooksLoading] = useState(false);
  const [newWebhookName, setNewWebhookName] = useState('');
  const [newWebhookChannelId, setNewWebhookChannelId] = useState('');
  const [copiedWebhookId, setCopiedWebhookId] = useState<string | null>(null);

  // AutoMod state
  const [amEnabled, setAmEnabled] = useState(false);
  const [amWordsText, setAmWordsText] = useState('');
  const [amBlockLinks, setAmBlockLinks] = useState(false);
  const [amMaxMentions, setAmMaxMentions] = useState(0);
  const [amAction, setAmAction] = useState<'block' | 'timeout'>('block');
  const [savingAutoMod, setSavingAutoMod] = useState(false);

  // Onboarding state
  const [obEnabled, setObEnabled] = useState(false);
  const [obWelcome, setObWelcome] = useState('');
  const [obRulesText, setObRulesText] = useState('');
  const [obRoleIds, setObRoleIds] = useState<string[]>([]);
  const [savingOb, setSavingOb] = useState(false);

  // Bots state
  const [bots, setBots] = useState<ServerBotWithToken[]>([]);
  const [loadingBots, setLoadingBots] = useState(false);
  const [newBotName, setNewBotName] = useState('');
  const [newBotCmd, setNewBotCmd] = useState('');
  const [newBotReply, setNewBotReply] = useState('');
  const [copiedBotId, setCopiedBotId] = useState<string | null>(null);

  const server = serverSettings ? servers.find((s) => s.id === serverSettings.serverId) : undefined;

  const loadBots = useCallback(async () => {
    if (!server) return;
    setLoadingBots(true);
    try {
      const res = await api.getServerBots(server.id);
      setBots(res.bots);
    } catch {
      // ignore
    } finally {
      setLoadingBots(false);
    }
  }, [server]);

  useEffect(() => {
    if (!server) return;
    const am = server.autoMod;
    setAmEnabled(Boolean(am?.enabled));
    setAmWordsText((am?.bannedWords || []).join('\n'));
    setAmBlockLinks(Boolean(am?.blockLinks));
    setAmMaxMentions(Number(am?.maxMentions || 0));
    setAmAction(am?.action === 'timeout' ? 'timeout' : 'block');
    const ob = server.onboarding;
    setObEnabled(Boolean(ob?.enabled));
    setObWelcome(ob?.welcomeMessage || '');
    setObRulesText((ob?.rules || []).join('\n'));
    setObRoleIds(ob?.selectableRoleIds || []);
  }, [server?.id, serverSettings]);

  useEffect(() => {
    if (serverSettings?.tab) {
      setActiveTab(serverSettings.tab);
    } else {
      setActiveTab('overview');
    }
    setFeedback(null);
  }, [serverSettings]);

  useEffect(() => {
    if (server) {
      setServerName(server.name);
      if (selectedRoleId) {
        const found = server.roles.find((r) => r.id === selectedRoleId);
        if (found) {
          setRoleDraft({
            name: found.name,
            color: found.color,
            hoist: found.hoist,
            permissions: [...found.permissions]
          });
        } else {
          setSelectedRoleId(null);
          setRoleDraft(null);
        }
      }
    }
  }, [server, selectedRoleId]);

  const loadInvites = useCallback(async () => {
    if (!server) return;
    setInvitesLoading(true);
    try {
      const res = await api.getServerInvites(server.id);
      setInvites(res.invites);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Не удалось загрузить приглашения' });
    } finally {
      setInvitesLoading(false);
    }
  }, [server]);

  const loadBans = useCallback(async () => {
    if (!server) return;
    setBansLoading(true);
    try {
      const res = await api.getServerBans(server.id);
      setBans(res.bans);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Не удалось загрузить блокировки' });
    } finally {
      setBansLoading(false);
    }
  }, [server]);

  const loadAuditLogs = useCallback(async (action?: string) => {
    if (!server) return;
    setAuditLoading(true);
    try {
      const res = await api.getServerAuditLogs(server.id, action || undefined);
      setAuditLogs(res.logs);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Не удалось загрузить журнал аудита' });
    } finally {
      setAuditLoading(false);
    }
  }, [server]);

  const loadWebhooks = useCallback(async () => {
    if (!server) return;
    setWebhooksLoading(true);
    try {
      const res = await api.getServerWebhooks(server.id);
      setWebhooks(res.webhooks);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Не удалось загрузить вебхуки' });
    } finally {
      setWebhooksLoading(false);
    }
  }, [server]);

  useEffect(() => {
    if (serverSettings && activeTab === 'invites' && server) {
      loadInvites();
    } else if (serverSettings && activeTab === 'bans' && server) {
      loadBans();
    } else if (serverSettings && activeTab === 'audit' && server) {
      loadAuditLogs(auditFilter);
    } else if (serverSettings && activeTab === 'webhooks' && server) {
      loadWebhooks();
      if (!newWebhookChannelId) {
        const firstText = server.channels.find((c) => c.type === 'text');
        if (firstText) setNewWebhookChannelId(firstText.id);
      }
    } else if (serverSettings && activeTab === 'bots' && server) {
      loadBots();
    }
  }, [serverSettings, activeTab, server, loadInvites, loadBans, loadAuditLogs, loadWebhooks, loadBots, auditFilter, newWebhookChannelId]);

  useEffect(() => {
    if (!serverSettings) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setServerSettings(null);
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [serverSettings, setServerSettings]);

  if (!serverSettings || !server) return null;

  const isOwner = server.ownerId === currentUser?.id;
  const canManageServer = hasServerPermission(server, currentUser?.id, 'MANAGE_SERVER');
  const canManageRoles = hasServerPermission(server, currentUser?.id, 'MANAGE_ROLES');
  const canKick = hasServerPermission(server, currentUser?.id, 'KICK_MEMBERS');
  const canBan = hasServerPermission(server, currentUser?.id, 'BAN_MEMBERS');
  const canInvite = hasServerPermission(server, currentUser?.id, 'CREATE_INVITE') || canManageServer;

  const usersById = new Map<string, UserPublic>();
  for (const u of users) usersById.set(u.id, u);
  if (currentUser && !usersById.has(currentUser.id)) usersById.set(currentUser.id, currentUser);

  const tabs: Array<{ id: TabId; label: string; visible: boolean }> = [
    { id: 'overview', label: 'Обзор', visible: true },
    { id: 'roles', label: 'Роли', visible: canManageRoles },
    { id: 'emojis', label: 'Эмодзи', visible: canManageServer },
    { id: 'stickers', label: 'Стикеры', visible: canManageServer },
    { id: 'soundboard', label: 'Саундборд', visible: canManageServer },
    { id: 'members', label: 'Участники', visible: true },
    { id: 'bans', label: 'Блокировки', visible: canBan },
    { id: 'audit', label: 'Журнал аудита', visible: canManageServer },
    { id: 'automod', label: 'AutoMod', visible: canManageServer },
    { id: 'onboarding', label: 'Онбординг', visible: canManageServer },
    { id: 'bots', label: 'Боты (Bot API)', visible: canManageServer },
    { id: 'webhooks', label: 'Интеграции (Вебхуки)', visible: canManageServer },
    { id: 'invites', label: 'Приглашения', visible: canInvite }
  ];

  const handleSaveOverview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!serverName.trim()) return;
    setFeedback(null);
    setSavingOverview(true);
    try {
      const res = await api.updateServer(server.id, { name: serverName.trim() });
      upsertServer(res.server);
      setFeedback({ type: 'ok', text: 'Настройки сервера сохранены' });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Ошибка сохранения' });
    } finally {
      setSavingOverview(false);
    }
  };

  const handleIconFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFeedback(null);
    setUploadingIcon(true);
    try {
      const res = await api.uploadServerIcon(server.id, file);
      upsertServer(res.server);
      setFeedback({ type: 'ok', text: 'Иконка сервера обновлена' });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Ошибка загрузки иконки' });
    } finally {
      setUploadingIcon(false);
    }
  };

  const handleBannerFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !server) return;
    setFeedback(null);
    setUploadingBanner(true);
    try {
      const res = await api.uploadServerBanner(server.id, file);
      upsertServer(res.server);
      setFeedback({ type: 'ok', text: 'Баннер сервера обновлён' });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Ошибка загрузки баннера' });
    } finally {
      setUploadingBanner(false);
    }
  };

  const handleDeleteBanner = async () => {
    if (!server) return;
    setFeedback(null);
    setUploadingBanner(true);
    try {
      const res = await api.deleteServerBanner(server.id);
      upsertServer(res.server);
      setFeedback({ type: 'ok', text: 'Баннер сервера удалён' });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Ошибка удаления баннера' });
    } finally {
      setUploadingBanner(false);
    }
  };

  const handleDeleteServer = async () => {
    if (!window.confirm(`Удалить сервер «${server.name}» без возможности восстановления?`)) return;
    try {
      await api.deleteServer(server.id);
      removeServer(server.id);
      setServerSettings(null);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Ошибка удаления сервера' });
    }
  };

  const handleCreateRole = async () => {
    setFeedback(null);
    try {
      const res = await api.createRole(server.id, {
        name: 'Новая роль',
        color: '#5865F2',
        hoist: true,
        permissions: []
      });
      upsertServer(res.server);
      setSelectedRoleId(res.roleId);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Ошибка создания роли' });
    }
  };

  const selectRole = (role: ServerRole) => {
    setSelectedRoleId(role.id);
    setRoleDraft({
      name: role.name,
      color: role.color,
      hoist: role.hoist,
      permissions: [...role.permissions]
    });
  };

  const toggleDraftPermission = (perm: Permission) => {
    if (!roleDraft) return;
    const has = roleDraft.permissions.includes(perm);
    setRoleDraft({
      ...roleDraft,
      permissions: has
        ? roleDraft.permissions.filter((p) => p !== perm)
        : [...roleDraft.permissions, perm]
    });
  };

  const handleSaveRole = async () => {
    if (!selectedRoleId || !roleDraft) return;
    setFeedback(null);
    setSavingRole(true);
    try {
      const res = await api.updateRole(server.id, selectedRoleId, {
        name: roleDraft.name.trim(),
        color: roleDraft.color,
        hoist: roleDraft.hoist,
        permissions: roleDraft.permissions
      });
      upsertServer(res.server);
      setFeedback({ type: 'ok', text: 'Роль сохранена' });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Ошибка сохранения роли' });
    } finally {
      setSavingRole(false);
    }
  };

  const handleDeleteRole = async (roleId: string) => {
    setFeedback(null);
    try {
      const res = await api.deleteRole(server.id, roleId);
      upsertServer(res.server);
      if (selectedRoleId === roleId) {
        setSelectedRoleId(null);
        setRoleDraft(null);
      }
      setFeedback({ type: 'ok', text: 'Роль удалена' });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Ошибка удаления роли' });
    }
  };

  const handleMoveRole = async (index: number, direction: -1 | 1) => {
    const ordered = [...server.roles].sort((a, b) => b.position - a.position);
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= ordered.length) return;
    const swapped = [...ordered];
    const [moved] = swapped.splice(index, 1);
    swapped.splice(targetIndex, 0, moved);
    setFeedback(null);
    try {
      const res = await api.reorderRoles(server.id, swapped.map((r) => r.id));
      upsertServer(res.server);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Не удалось изменить порядок ролей' });
    }
  };

  const handleToggleMemberRole = async (userId: string, roleId: string, currentRoleIds: string[]) => {
    setFeedback(null);
    const nextRoleIds = currentRoleIds.includes(roleId)
      ? currentRoleIds.filter((id) => id !== roleId)
      : [...currentRoleIds, roleId];
    try {
      const res = await api.setMemberRoles(server.id, userId, nextRoleIds);
      upsertServer(res.server);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Ошибка назначения роли' });
    }
  };

  const handleKick = async (userId: string) => {
    setFeedback(null);
    try {
      const res = await api.kickMember(server.id, userId);
      upsertServer(res.server);
      setFeedback({ type: 'ok', text: 'Участник исключён' });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Ошибка исключения' });
    }
  };

  const handleBan = async (userId: string) => {
    setFeedback(null);
    try {
      const res = await api.banMember(server.id, userId);
      upsertServer(res.server);
      setFeedback({ type: 'ok', text: 'Участник заблокирован' });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Ошибка блокировки' });
    }
  };

  const handleCreateInvite = async () => {
    setFeedback(null);
    try {
      const maxUses = inviteMaxUses === 'unlimited' ? null : Number(inviteMaxUses);
      const { invite } = await api.createServerInvite(server.id, { maxUses });
      setInvites((prev) => [invite, ...prev]);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Ошибка создания приглашения' });
    }
  };

  const handleDeleteInvite = async (code: string) => {
    try {
      await api.deleteServerInvite(server.id, code);
      setInvites((prev) => prev.filter((i) => i.code !== code));
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Ошибка удаления приглашения' });
    }
  };

  const handleCopyInvite = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 2000);
    } catch {
      // ignore
    }
  };

  const handleUploadEmoji = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEmojiFile || !newEmojiName.trim()) return;
    setFeedback(null);
    setUploadingEmoji(true);
    try {
      const res = await api.uploadServerEmoji(server.id, newEmojiName.trim(), newEmojiFile);
      upsertServer(res.server);
      setNewEmojiName('');
      setNewEmojiFile(null);
      setFeedback({ type: 'ok', text: 'Эмодзи загружен!' });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Ошибка загрузки эмодзи' });
    } finally {
      setUploadingEmoji(false);
    }
  };

  const handleDeleteEmoji = async (emojiId: string) => {
    try {
      const res = await api.deleteServerEmoji(server.id, emojiId);
      upsertServer(res.server);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Ошибка удаления эмодзи' });
    }
  };

  const handleUploadSticker = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStickerFile || !newStickerName.trim()) return;
    setFeedback(null);
    setUploadingSticker(true);
    try {
      const res = await api.uploadServerSticker(server.id, newStickerName.trim(), newStickerFile);
      upsertServer(res.server);
      setNewStickerName('');
      setNewStickerFile(null);
      setFeedback({ type: 'ok', text: 'Стикер загружен!' });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Ошибка загрузки стикера' });
    } finally {
      setUploadingSticker(false);
    }
  };

  const handleDeleteSticker = async (stickerId: string) => {
    try {
      const res = await api.deleteServerSticker(server.id, stickerId);
      upsertServer(res.server);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Ошибка удаления стикера' });
    }
  };

  const handleUploadSound = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSoundName.trim() || !newSoundFile) return;
    setFeedback(null);
    setUploadingSound(true);
    try {
      const res = await api.uploadServerSound(
        server.id,
        newSoundName.trim(),
        newSoundEmoji.trim() || '🔊',
        newSoundFile
      );
      upsertServer(res.server);
      setNewSoundName('');
      setNewSoundEmoji('🔊');
      setNewSoundFile(null);
      setFeedback({ type: 'ok', text: 'Звук добавлен в саундборд!' });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Ошибка загрузки звука' });
    } finally {
      setUploadingSound(false);
    }
  };

  const handleDeleteSound = async (soundId: string) => {
    try {
      const res = await api.deleteServerSound(server.id, soundId);
      upsertServer(res.server);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Ошибка удаления звука' });
    }
  };

  const iconSrc = resolveAssetUrl(server.iconUrl);
  const serverBannerSrc = resolveAssetUrl(server.bannerUrl);

  return createPortal(
    <div
      className="fixed inset-0 z-[260] flex items-center justify-center bg-black/70 backdrop-blur-[3px] p-0 md:p-6 animate-backdrop-in"
      onClick={() => setServerSettings(null)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full h-full md:max-w-[1040px] md:h-[min(88vh,760px)] rounded-none md:rounded-2xl overflow-hidden shadow-[0_24px_72px_rgba(0,0,0,0.8)] border-0 md:border border-white/[0.08] flex flex-col md:flex-row bg-[#1a1a1e] animate-modal-in relative pt-safe md:pt-0 pb-safe md:pb-0"
      >
        {/* Mobile Top Tabs */}
        <div className="md:hidden bg-[#141519] border-b border-white/[0.06] flex-shrink-0">
          <div className="flex items-center justify-between px-4 py-3 gap-2">
            <span className="font-bold text-white text-base truncate">{server.name}</span>
            <button
              type="button"
              onClick={() => setServerSettings(null)}
              className="w-8 h-8 rounded-full bg-white/10 text-white flex items-center justify-center cursor-pointer flex-shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex items-center gap-1.5 px-3 pb-2.5 overflow-x-auto scrollbar-none">
            {tabs.filter((t) => t.visible).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setFeedback(null);
                }}
                className={cn(
                  'px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap flex-shrink-0 cursor-pointer',
                  activeTab === tab.id ? 'bg-discord-blue text-white' : 'bg-[#222328] text-discord-gray-400'
                )}
              >
                {tab.label}
              </button>
            ))}
            {isOwner && (
              <button
                type="button"
                onClick={handleDeleteServer}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap flex-shrink-0 cursor-pointer bg-red-500/15 text-red-400"
              >
                Удалить сервер
              </button>
            )}
          </div>
        </div>

        {/* Desktop Sidebar */}
        <div className="hidden md:block w-[210px] md:w-[236px] flex-shrink-0 bg-[#141519] border-r border-white/[0.06] p-4 py-6 overflow-y-auto scrollbar-thin">
          <div className="flex flex-col gap-0.5">
            <div className="px-2 pb-1 text-xs font-bold text-discord-gray-400 uppercase truncate">
              {server.name}
            </div>
            {tabs.filter((t) => t.visible).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setFeedback(null);
                }}
                className={cn(
                  'text-left px-2.5 py-1.5 rounded-md cursor-pointer mb-0.5 transition-colors font-medium text-sm',
                  activeTab === tab.id
                    ? 'bg-discord-gray-500/60 text-white'
                    : 'text-discord-gray-400 hover:bg-white/[0.06] hover:text-gray-200'
                )}
              >
                {tab.label}
              </button>
            ))}

            {isOwner && (
              <>
                <div className="my-2 border-b border-discord-gray-900/50" />
                <button
                  type="button"
                  onClick={handleDeleteServer}
                  className="text-left px-2.5 py-1.5 rounded-md cursor-pointer text-red-400 hover:bg-red-500/15 font-medium text-sm flex items-center justify-between"
                >
                  <span>Удалить сервер</span>
                  <Trash2 className="w-4 h-4" />
                </button>
              </>
            )}
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 bg-[#1a1a1e] p-4 pt-5 md:p-8 relative overflow-y-auto pb-24 pb-safe scrollbar-thin">
          <div className="w-full max-w-[780px] md:pr-10">
          {feedback && (
            <div className={cn(
              'mb-5 px-3 py-2 rounded text-sm',
              feedback.type === 'ok'
                ? 'bg-green-500/15 border border-green-500/40 text-green-300'
                : 'bg-red-500/15 border border-red-500/40 text-red-300'
            )}>
              {feedback.text}
            </div>
          )}

          {activeTab === 'overview' && (
            <div>
              <h2 className="text-xl font-bold text-white mb-6">Обзор сервера</h2>
              <div className="flex gap-8 items-start flex-col sm:flex-row">
                <div className="flex flex-col items-center gap-3">
                  <div className="w-24 h-24 rounded-[24px] bg-discord-blue overflow-hidden flex items-center justify-center text-3xl font-bold text-white shadow-md">
                    {iconSrc ? (
                      <img src={iconSrc} alt={server.name} className="w-full h-full object-cover" />
                    ) : (
                      server.name.charAt(0).toUpperCase()
                    )}
                  </div>
                  {canManageServer && (
                    <>
                      <input
                        ref={iconInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/gif,image/webp"
                        onChange={handleIconFile}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={uploadingIcon}
                        onClick={() => iconInputRef.current?.click()}
                        className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded bg-discord-gray-500 hover:bg-discord-gray-400 text-white cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        {uploadingIcon ? 'Загрузка...' : 'Загрузить иконку'}
                      </button>
                    </>
                  )}
                </div>

                <form onSubmit={handleSaveOverview} className="flex-1 w-full">
                  <label className="block text-xs font-bold uppercase text-discord-gray-400 mb-2">
                    Название сервера
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={50}
                    disabled={!canManageServer}
                    value={serverName}
                    onChange={(e) => setServerName(e.target.value)}
                    className="w-full h-10 px-3 rounded bg-[#1e1f22] text-gray-100 outline-none focus:ring-2 focus:ring-discord-blue/60 disabled:opacity-60 mb-4"
                  />
                  {canManageServer && (
                    <button
                      type="submit"
                      disabled={savingOverview}
                      className="px-4 py-2 rounded bg-green-600 hover:bg-green-700 disabled:opacity-60 text-white text-sm font-medium cursor-pointer"
                    >
                      {savingOverview ? 'Сохранение...' : 'Сохранить изменения'}
                    </button>
                  )}
                </form>
              </div>

              <div className="mt-8 pt-6 border-t border-white/[0.08]">
                <h3 className="text-sm font-bold text-white mb-1">Баннер сервера</h3>
                <p className="text-xs text-discord-gray-400 mb-3">
                  Отображается в верхней части списка каналов сервера. Поддерживаются JPG, PNG, GIF и WebP.
                </p>
                <div className="flex items-start gap-4 flex-col sm:flex-row">
                  <div className="w-[240px] h-[116px] rounded-xl bg-[#1e1f22] border border-white/[0.08] overflow-hidden flex items-center justify-center text-xs text-discord-gray-400 flex-shrink-0">
                    {serverBannerSrc ? (
                      <img src={serverBannerSrc} alt="Баннер сервера" className="w-full h-full object-cover" />
                    ) : (
                      <span>Баннер не задан</span>
                    )}
                  </div>
                  {canManageServer && (
                    <div className="flex items-center gap-2 flex-wrap">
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
                        className="flex items-center gap-1.5 text-xs px-3 py-2 rounded bg-discord-blue hover:bg-discord-blue-hover disabled:opacity-60 text-white font-medium cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        {uploadingBanner ? 'Загрузка...' : 'Загрузить баннер'}
                      </button>
                      {serverBannerSrc && (
                        <button
                          type="button"
                          disabled={uploadingBanner}
                          onClick={handleDeleteBanner}
                          className="text-xs px-3 py-2 rounded bg-red-500/15 hover:bg-red-500/25 text-red-300 cursor-pointer"
                        >
                          Удалить баннер
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'roles' && (
            <div>
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-xl font-bold text-white">Роли</h2>
                <button
                  type="button"
                  onClick={handleCreateRole}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-discord-blue hover:bg-[#4752C4] text-white text-sm font-medium cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Создать роль
                </button>
              </div>

              <div className="flex gap-6 flex-col md:flex-row">
                <div className="w-full md:w-[240px] flex-shrink-0 flex flex-col gap-1">
                  <div className="text-[11px] text-discord-gray-400 px-1 mb-1">
                    Выше в списке — выше приоритет цвета и группы
                  </div>
                  {server.roles.length === 0 ? (
                    <div className="text-sm text-discord-gray-400 p-3 bg-[#1e1f22] rounded">
                      Ролей пока нет.
                    </div>
                  ) : (
                    [...server.roles]
                      .sort((a, b) => b.position - a.position)
                      .map((r, idx, arr) => (
                        <div
                          key={r.id}
                          onClick={() => selectRole(r)}
                          className={cn(
                            'flex items-center gap-2 px-2.5 py-2 rounded text-sm font-medium cursor-pointer transition-colors group',
                            selectedRoleId === r.id
                              ? 'bg-discord-gray-500/70 text-white'
                              : 'bg-[#1e1f22]/60 text-gray-300 hover:bg-[#1e1f22]'
                          )}
                        >
                          <span className="w-3 h-3 rounded-full flex-shrink-0" style={{ backgroundColor: r.color }} />
                          <span className="truncate flex-1">{r.name}</span>
                          <div className="flex items-center gap-0.5 flex-shrink-0" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => handleMoveRole(idx, -1)}
                              title="Повысить приоритет"
                              className="p-0.5 rounded hover:bg-discord-gray-600 text-discord-gray-300 hover:text-white disabled:opacity-25 disabled:cursor-not-allowed cursor-pointer"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === arr.length - 1}
                              onClick={() => handleMoveRole(idx, 1)}
                              title="Понизить приоритет"
                              className="p-0.5 rounded hover:bg-discord-gray-600 text-discord-gray-300 hover:text-white disabled:opacity-25 disabled:cursor-not-allowed cursor-pointer"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))
                  )}
                </div>

                <div className="flex-1 bg-[#1e1f22] rounded-lg p-5 border border-discord-gray-700/50">
                  {!roleDraft || !selectedRoleId ? (
                    <div className="text-sm text-discord-gray-400 flex items-center gap-2">
                      <Shield className="w-4 h-4" />
                      Выберите роль слева или создайте новую.
                    </div>
                  ) : (
                    <div className="flex flex-col gap-5">
                      <div>
                        <label className="block text-xs font-bold uppercase text-discord-gray-400 mb-2">
                          Название роли
                        </label>
                        <input
                          type="text"
                          maxLength={32}
                          value={roleDraft.name}
                          onChange={(e) => setRoleDraft({ ...roleDraft, name: e.target.value })}
                          className="w-full h-9 px-3 rounded bg-[#111214] text-gray-100 text-sm outline-none focus:ring-2 focus:ring-discord-blue/60"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold uppercase text-discord-gray-400 mb-2">
                          Цвет роли
                        </label>
                        <div className="flex items-center gap-2 flex-wrap">
                          {ROLE_COLOR_PRESETS.map((c) => (
                            <button
                              key={c}
                              type="button"
                              onClick={() => setRoleDraft({ ...roleDraft, color: c })}
                              className={cn(
                                'w-7 h-7 rounded cursor-pointer border-2',
                                roleDraft.color.toLowerCase() === c.toLowerCase() ? 'border-white' : 'border-transparent'
                              )}
                              style={{ backgroundColor: c }}
                            />
                          ))}
                          <input
                            type="color"
                            value={roleDraft.color}
                            onChange={(e) => setRoleDraft({ ...roleDraft, color: e.target.value })}
                            className="w-7 h-7 rounded bg-transparent border-0 p-0 cursor-pointer"
                          />
                        </div>
                      </div>

                      <label className="flex items-center gap-3 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={roleDraft.hoist}
                          onChange={(e) => setRoleDraft({ ...roleDraft, hoist: e.target.checked })}
                          className="w-4 h-4 accent-discord-blue"
                        />
                        <span className="text-sm text-gray-200">
                          Отображать участников с этой ролью отдельно в списке
                        </span>
                      </label>

                      <div className="border-t border-discord-gray-700/50 pt-4">
                        <div className="text-xs font-bold uppercase text-discord-gray-400 mb-3">Права</div>
                        <div className="flex flex-col gap-2.5">
                          {PERMISSION_META.map((perm) => (
                            <label key={perm.key} className="flex items-start gap-3 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={roleDraft.permissions.includes(perm.key)}
                                onChange={() => toggleDraftPermission(perm.key)}
                                className="w-4 h-4 mt-0.5 accent-discord-blue"
                              />
                              <div>
                                <div className="text-sm font-medium text-gray-200">{perm.label}</div>
                                <div className="text-xs text-discord-gray-400">{perm.desc}</div>
                              </div>
                            </label>
                          ))}
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-discord-gray-700/50">
                        <button
                          type="button"
                          onClick={() => handleDeleteRole(selectedRoleId)}
                          className="text-sm text-red-400 hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                          Удалить роль
                        </button>
                        <button
                          type="button"
                          disabled={savingRole}
                          onClick={handleSaveRole}
                          className="px-4 py-1.5 rounded bg-green-600 hover:bg-green-700 disabled:opacity-60 text-white text-sm font-medium cursor-pointer"
                        >
                          {savingRole ? 'Сохранение...' : 'Сохранить роль'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'members' && (
            <div>
              <h2 className="text-xl font-bold text-white mb-6">
                Участники — {server.members.length}
              </h2>
              <div className="bg-[#1e1f22] rounded-lg border border-discord-gray-700/50 divide-y divide-discord-gray-700/40">
                {server.members.map((m) => {
                  const u = usersById.get(m.userId);
                  if (!u) return null;
                  const avatarSrc = resolveAssetUrl(u.avatarUrl);
                  const memberIsOwner = server.ownerId === u.id;
                  return (
                    <div key={m.userId} className="p-4 flex items-center justify-between gap-4 flex-wrap">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-full bg-discord-blue overflow-hidden flex items-center justify-center text-white font-bold flex-shrink-0">
                          {avatarSrc ? (
                            <img src={avatarSrc} alt={u.displayName} className="w-full h-full object-cover" />
                          ) : (
                            u.displayName.charAt(0).toUpperCase()
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="font-medium text-white flex items-center gap-2">
                            <span className="truncate">{u.displayName}</span>
                            {memberIsOwner && (
                              <span className="text-[10px] uppercase px-1.5 py-0.5 rounded bg-yellow-500/20 text-yellow-300 font-bold">
                                Владелец
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-discord-gray-400">@{u.username}</div>
                          {canManageRoles && server.roles.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 mt-2">
                              {server.roles.map((r) => {
                                const has = m.roleIds.includes(r.id);
                                return (
                                  <button
                                    key={r.id}
                                    type="button"
                                    onClick={() => handleToggleMemberRole(m.userId, r.id, m.roleIds)}
                                    className={cn(
                                      'text-[11px] px-2 py-0.5 rounded-full border transition-colors cursor-pointer flex items-center gap-1',
                                      has ? 'bg-discord-gray-700 text-white' : 'bg-transparent text-discord-gray-400 border-discord-gray-700 hover:text-gray-200'
                                    )}
                                    style={has ? { borderColor: r.color } : undefined}
                                  >
                                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: r.color }} />
                                    {r.name}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>

                      {!memberIsOwner && u.id !== currentUser?.id && (
                        <div className="flex items-center gap-2 flex-shrink-0">
                          {canKick && (
                            <button
                              type="button"
                              onClick={() => handleKick(u.id)}
                              title="Исключить"
                              className="flex items-center gap-1 px-2.5 py-1.5 rounded bg-discord-gray-700 hover:bg-orange-500/80 text-gray-200 text-xs cursor-pointer"
                            >
                              <UserMinus className="w-3.5 h-3.5" />
                              Кик
                            </button>
                          )}
                          {canBan && (
                            <button
                              type="button"
                              onClick={() => handleBan(u.id)}
                              title="Заблокировать"
                              className="flex items-center gap-1 px-2.5 py-1.5 rounded bg-discord-gray-700 hover:bg-red-500/80 text-gray-200 text-xs cursor-pointer"
                            >
                              <Ban className="w-3.5 h-3.5" />
                              Бан
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'emojis' && (
            <div>
              <h2 className="text-xl font-bold text-white mb-2">Эмодзи сервера</h2>
              <p className="text-sm text-discord-gray-400 mb-5">
                Загружайте PNG, GIF или WebP (до 2 МБ). Используйте в чате как <code className="bg-[#1e1f22] px-1.5 py-0.5 rounded text-gray-200">:имя:</code> или через пикер эмодзи.
              </p>

              <form onSubmit={handleUploadEmoji} className="bg-[#1e1f22] p-4 rounded-lg border border-discord-gray-700/50 flex flex-wrap items-end gap-3 mb-6">
                <div>
                  <label className="block text-xs font-bold uppercase text-discord-gray-400 mb-1">Имя (латиница, _)</label>
                  <input
                    type="text"
                    required
                    pattern="[a-zA-Z0-9_]{2,32}"
                    value={newEmojiName}
                    onChange={(e) => setNewEmojiName(e.target.value)}
                    placeholder="pepe_happy"
                    className="h-9 px-3 rounded bg-[#111214] text-gray-100 text-sm outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-discord-gray-400 mb-1">Изображение</label>
                  <input
                    type="file"
                    required
                    accept="image/jpeg,image/png,image/gif,image/webp"
                    onChange={(e) => setNewEmojiFile(e.target.files?.[0] || null)}
                    className="text-xs text-gray-300 file:mr-2 file:py-1.5 file:px-3 file:rounded file:border-0 file:bg-discord-gray-600 file:text-white file:cursor-pointer"
                  />
                </div>
                <button
                  type="submit"
                  disabled={uploadingEmoji || !newEmojiFile}
                  className="h-9 px-4 rounded bg-discord-blue hover:bg-[#4752C4] disabled:opacity-50 text-white text-sm font-medium cursor-pointer"
                >
                  {uploadingEmoji ? 'Загрузка...' : 'Загрузить эмодзи'}
                </button>
              </form>

              <div className="bg-[#1e1f22] rounded-lg border border-discord-gray-700/50 divide-y divide-discord-gray-700/40">
                {(server.emojis || []).length === 0 ? (
                  <div className="p-4 text-sm text-discord-gray-400">Кастомных эмодзи пока нет.</div>
                ) : (
                  (server.emojis || []).map((em) => (
                    <div key={em.id} className="flex items-center justify-between px-4 py-2.5">
                      <div className="flex items-center gap-3">
                        <img src={resolveAssetUrl(em.imageUrl)} alt={em.name} className="w-8 h-8 object-contain" />
                        <span className="font-mono text-sm text-gray-200">:{em.name}:</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteEmoji(em.id)}
                        className="p-1.5 rounded bg-discord-gray-700 hover:bg-red-500/80 text-gray-200 cursor-pointer"
                        title="Удалить"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {activeTab === 'stickers' && (
            <div>
              <h2 className="text-xl font-bold text-white mb-2">Стикеры сервера</h2>
              <p className="text-sm text-discord-gray-400 mb-5">
                Загружайте PNG, GIF или WebP (до 4 МБ). Стикеры появятся в кнопке стикеров справа в поле ввода чата.
              </p>

              <form onSubmit={handleUploadSticker} className="bg-[#1e1f22] p-4 rounded-lg border border-discord-gray-700/50 flex flex-wrap items-end gap-3 mb-6">
                <div>
                  <label className="block text-xs font-bold uppercase text-discord-gray-400 mb-1">Название</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={32}
                    value={newStickerName}
                    onChange={(e) => setNewStickerName(e.target.value)}
                    placeholder="Привет"
                    className="h-9 px-3 rounded bg-[#111214] text-gray-100 text-sm outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-discord-gray-400 mb-1">Изображение</label>
                  <input
                    type="file"
                    required
                    accept="image/jpeg,image/png,image/gif,image/webp"
                    onChange={(e) => setNewStickerFile(e.target.files?.[0] || null)}
                    className="text-xs text-gray-300 file:mr-2 file:py-1.5 file:px-3 file:rounded file:border-0 file:bg-discord-gray-600 file:text-white file:cursor-pointer"
                  />
                </div>
                <button
                  type="submit"
                  disabled={uploadingSticker || !newStickerFile}
                  className="h-9 px-4 rounded bg-discord-blue hover:bg-[#4752C4] disabled:opacity-50 text-white text-sm font-medium cursor-pointer"
                >
                  {uploadingSticker ? 'Загрузка...' : 'Загрузить стикер'}
                </button>
              </form>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {(server.stickers || []).length === 0 ? (
                  <div className="col-span-full p-4 bg-[#1e1f22] rounded-lg text-sm text-discord-gray-400">
                    Стикеров пока нет.
                  </div>
                ) : (
                  (server.stickers || []).map((st) => (
                    <div key={st.id} className="relative bg-[#1e1f22] border border-discord-gray-700/50 rounded-lg p-3 flex flex-col items-center group">
                      <button
                        type="button"
                        onClick={() => handleDeleteSticker(st.id)}
                        className="absolute top-1.5 right-1.5 opacity-0 group-hover:opacity-100 p-1 rounded bg-red-500/80 hover:bg-red-500 text-white cursor-pointer transition-opacity"
                        title="Удалить стикер"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                      <img src={resolveAssetUrl(st.imageUrl)} alt={st.name} className="w-24 h-24 object-contain mb-2" />
                      <div className="text-xs text-gray-200 truncate w-full text-center">{st.name}</div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {activeTab === 'soundboard' && (
            <div>
              <h2 className="text-xl font-bold text-white mb-2 flex items-center gap-2">
                <Music className="w-5 h-5 text-discord-blue" />
                Саундборд
              </h2>
              <p className="text-sm text-discord-gray-400 mb-5">
                Загружайте короткие звуки (MP3, OGG, WAV, WebM, до 2 МБ) — участники голосовых каналов смогут проигрывать их всем.
              </p>

              <form
                onSubmit={handleUploadSound}
                className="p-4 rounded-lg bg-[#1a1b1f] border border-white/[0.06] mb-6 flex flex-wrap items-end gap-3"
              >
                <div className="w-16">
                  <label className="block text-[11px] font-bold uppercase text-discord-gray-400 mb-1">Эмодзи</label>
                  <input
                    type="text"
                    maxLength={8}
                    value={newSoundEmoji}
                    onChange={(e) => setNewSoundEmoji(e.target.value)}
                    className="w-full h-9 px-2 rounded bg-[#121317] text-center text-gray-100 outline-none border border-white/[0.06]"
                  />
                </div>
                <div className="flex-1 min-w-[160px]">
                  <label className="block text-[11px] font-bold uppercase text-discord-gray-400 mb-1">Название</label>
                  <input
                    type="text"
                    required
                    maxLength={32}
                    value={newSoundName}
                    onChange={(e) => setNewSoundName(e.target.value)}
                    placeholder="Например: Фанфары"
                    className="w-full h-9 px-3 rounded bg-[#121317] text-sm text-gray-100 outline-none border border-white/[0.06]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-discord-gray-400 mb-1">Аудиофайл</label>
                  <input
                    type="file"
                    accept="audio/*"
                    required
                    onChange={(e) => setNewSoundFile(e.target.files?.[0] || null)}
                    className="text-xs text-gray-300 file:mr-2 file:py-1.5 file:px-3 file:rounded file:border-0 file:bg-[#222328] file:text-gray-200 file:cursor-pointer"
                  />
                </div>
                <button
                  type="submit"
                  disabled={uploadingSound || !newSoundFile || !newSoundName.trim()}
                  className="h-9 px-4 rounded bg-discord-blue hover:bg-discord-blue-hover disabled:opacity-50 text-white text-sm font-medium cursor-pointer"
                >
                  {uploadingSound ? 'Загрузка...' : 'Загрузить'}
                </button>
              </form>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {(server.sounds || []).length === 0 ? (
                  <div className="text-sm text-discord-gray-400 py-6 col-span-full">
                    Звуков пока нет. Загрузите первый!
                  </div>
                ) : (
                  (server.sounds || []).map((sn) => (
                    <div
                      key={sn.id}
                      className="flex items-center justify-between gap-2 p-3 rounded-lg bg-[#1a1b1f] border border-white/[0.06]"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="text-xl leading-none flex-shrink-0">{sn.emoji || '🔊'}</span>
                        <span className="text-sm font-medium text-gray-100 truncate">{sn.name}</span>
                      </div>
                      <div className="flex items-center gap-1 flex-shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            const url = resolveAssetUrl(sn.audioUrl);
                            if (url) {
                              const a = new Audio(url);
                              a.volume = 0.7;
                              a.play().catch(() => {});
                            }
                          }}
                          title="Предпрослушать"
                          className="p-1.5 rounded hover:bg-white/[0.08] text-gray-200 cursor-pointer"
                        >
                          <Play className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSound(sn.id)}
                          title="Удалить звук"
                          className="p-1.5 rounded hover:bg-red-500/20 text-discord-gray-400 hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* BANS TAB */}
          {activeTab === 'bans' && (
            <div>
              <h2 className="text-xl font-bold text-white mb-2 flex items-center gap-2">
                <Ban className="w-5 h-5 text-red-400" />
                Заблокированные пользователи
              </h2>
              <p className="text-sm text-discord-gray-400 mb-4">
                Пользователи из этого списка не могут войти на сервер по приглашениям, пока блокировка не снята.
              </p>

              <input
                type="text"
                value={banSearch}
                onChange={(e) => setBanSearch(e.target.value)}
                placeholder="Поиск по нику..."
                className="w-full h-9 px-3 rounded bg-[#121317] border border-white/[0.06] text-sm text-gray-100 placeholder-discord-gray-400 outline-none mb-4"
              />

              <div className="bg-[#1a1b1f] rounded-lg border border-white/[0.06] divide-y divide-white/[0.05]">
                {bansLoading ? (
                  <div className="p-4 text-sm text-discord-gray-400">Загрузка...</div>
                ) : bans.filter((b) => `${b.displayName} ${b.username}`.toLowerCase().includes(banSearch.trim().toLowerCase())).length === 0 ? (
                  <div className="p-6 text-sm text-discord-gray-400 text-center">Список блокировок пуст.</div>
                ) : (
                  bans
                    .filter((b) => `${b.displayName} ${b.username}`.toLowerCase().includes(banSearch.trim().toLowerCase()))
                    .map((b) => {
                      const av = resolveAssetUrl(b.avatarUrl);
                      return (
                        <div key={b.userId} className="flex items-center justify-between gap-3 px-4 py-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-full bg-discord-blue overflow-hidden flex items-center justify-center text-white text-sm font-bold flex-shrink-0">
                              {av ? <img src={av} alt={b.displayName} className="w-full h-full object-cover" /> : b.displayName.charAt(0).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-white truncate">
                                {b.displayName} <span className="text-xs font-normal text-discord-gray-400">@{b.username}</span>
                              </div>
                              <div className="text-xs text-discord-gray-400 truncate">
                                {b.reason ? `Причина: ${b.reason}` : 'Причина не указана'}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await api.unbanMember(server.id, b.userId);
                                setBans((prev) => prev.filter((x) => x.userId !== b.userId));
                                setFeedback({ type: 'ok', text: `Пользователь ${b.displayName} разблокирован` });
                              } catch (err: any) {
                                setFeedback({ type: 'err', text: err?.message || 'Ошибка разбана' });
                              }
                            }}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-emerald-600/20 hover:bg-emerald-600 text-emerald-300 hover:text-white text-xs font-semibold cursor-pointer transition-colors flex-shrink-0"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            Разбанить
                          </button>
                        </div>
                      );
                    })
                )}
              </div>
            </div>
          )}

          {/* AUDIT LOG TAB */}
          {activeTab === 'audit' && (
            <div>
              <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
                <h2 className="text-xl font-bold text-white flex items-center gap-2">
                  <ClipboardList className="w-5 h-5 text-discord-blue" />
                  Журнал аудита
                </h2>
                <select
                  value={auditFilter}
                  onChange={(e) => setAuditFilter(e.target.value)}
                  className="h-9 px-3 rounded bg-[#121317] border border-white/[0.06] text-xs text-gray-200 outline-none"
                >
                  <option value="">Все действия</option>
                  {Object.entries(AUDIT_ACTION_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="bg-[#1a1b1f] rounded-lg border border-white/[0.06] divide-y divide-white/[0.05]">
                {auditLoading ? (
                  <div className="p-4 text-sm text-discord-gray-400">Загрузка...</div>
                ) : auditLogs.length === 0 ? (
                  <div className="p-6 text-sm text-discord-gray-400 text-center">Записей в журнале аудита пока нет.</div>
                ) : (
                  auditLogs.map((log) => {
                    const av = resolveAssetUrl(log.actorAvatarUrl);
                    const dateStr = new Date(log.createdAt).toLocaleString('ru-RU', {
                      day: '2-digit',
                      month: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit'
                    });
                    return (
                      <div key={log.id} className="flex items-start justify-between gap-3 px-4 py-3">
                        <div className="flex items-start gap-3 min-w-0">
                          <div className="w-8 h-8 rounded-full bg-discord-blue overflow-hidden flex items-center justify-center text-white text-xs font-bold flex-shrink-0 mt-0.5">
                            {av ? <img src={av} alt={log.actorName} className="w-full h-full object-cover" /> : log.actorName.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm text-gray-200">
                              <span className="font-semibold text-white">{log.actorName}</span>{' '}
                              <span className="text-discord-gray-400">• {AUDIT_ACTION_LABELS[log.action] || log.action}</span>
                              {log.targetName && (
                                <>
                                  {' '}
                                  <span className="font-medium text-[#99a5ff]">{log.targetName}</span>
                                </>
                              )}
                            </div>
                            {log.details && (
                              <div className="text-xs text-discord-gray-400 mt-0.5 break-words">{log.details}</div>
                            )}
                          </div>
                        </div>
                        <span className="text-[11px] text-discord-gray-400 flex-shrink-0 tabular-nums">{dateStr}</span>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {activeTab === 'webhooks' && (
            <div>
              <h2 className="text-xl font-bold text-white mb-2">Интеграции (Вебхуки)</h2>
              <p className="text-sm text-discord-gray-400 mb-5">
                Создайте Discord-совместимый вебхук для отправки сообщений в канал из Minecraft-сервера, GitHub или любых скриптов.
              </p>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!newWebhookName.trim() || !newWebhookChannelId) return;
                  setFeedback(null);
                  try {
                    const res = await api.createServerWebhook(server.id, newWebhookChannelId, newWebhookName.trim());
                    setWebhooks((prev) => [res.webhook, ...prev]);
                    setNewWebhookName('');
                    setFeedback({ type: 'ok', text: 'Вебхук создан!' });
                  } catch (err: any) {
                    setFeedback({ type: 'err', text: err?.message || 'Ошибка создания вебхука' });
                  }
                }}
                className="flex flex-wrap items-center gap-2.5 mb-5"
              >
                <select
                  value={newWebhookChannelId}
                  onChange={(e) => setNewWebhookChannelId(e.target.value)}
                  className="h-9 px-3 rounded bg-[#1e1f22] text-gray-200 text-sm outline-none border border-white/[0.06]"
                >
                  {server.channels
                    .filter((c) => c.type === 'text')
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        #{c.name}
                      </option>
                    ))}
                </select>
                <input
                  type="text"
                  maxLength={32}
                  required
                  value={newWebhookName}
                  onChange={(e) => setNewWebhookName(e.target.value)}
                  placeholder="Название бота (напр. Minecraft)"
                  className="flex-1 min-w-[200px] h-9 px-3 rounded bg-[#1e1f22] text-gray-100 text-sm outline-none border border-white/[0.06] focus:border-discord-blue"
                />
                <button
                  type="submit"
                  className="flex items-center gap-1.5 h-9 px-4 rounded bg-discord-blue hover:bg-discord-blue-hover text-white text-sm font-medium cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Создать вебхук
                </button>
              </form>

              <div className="bg-[#1e1f22] rounded-md border border-discord-gray-700/50 divide-y divide-discord-gray-700/40">
                {webhooksLoading ? (
                  <div className="p-4 text-sm text-discord-gray-400">Загрузка вебхуков...</div>
                ) : webhooks.length === 0 ? (
                  <div className="p-4 text-sm text-discord-gray-400">Вебхуков пока нет.</div>
                ) : (
                  webhooks.map((wh) => {
                    const ch = server.channels.find((c) => c.id === wh.channelId);
                    const whUrl = `${BACKEND_ORIGIN}/api/webhooks/${wh.id}/${wh.token}`;
                    return (
                      <div key={wh.id} className="px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
                        <div className="min-w-0">
                          <div className="font-semibold text-white text-sm truncate">{wh.name}</div>
                          <div className="text-xs text-discord-gray-400 mt-0.5">
                            Канал: #{ch?.name || wh.channelId}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 flex-shrink-0">
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(whUrl);
                                setCopiedWebhookId(wh.id);
                                setTimeout(() => setCopiedWebhookId(null), 2000);
                              } catch {
                                // ignore
                              }
                            }}
                            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-discord-gray-700 hover:bg-discord-gray-600 text-xs text-gray-100 cursor-pointer"
                          >
                            {copiedWebhookId === wh.id ? <Check className="w-3.5 h-3.5 text-green-400" /> : <Copy className="w-3.5 h-3.5" />}
                            {copiedWebhookId === wh.id ? 'Скопировано' : 'URL'}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await api.executeWebhook(wh.id, wh.token, {
                                  content: `Тестовое сообщение от вебхука **${wh.name}**!`,
                                  username: wh.name
                                });
                                setFeedback({ type: 'ok', text: 'Тестовое сообщение отправлено в канал!' });
                              } catch (err: any) {
                                setFeedback({ type: 'err', text: err?.message || 'Ошибка отправки' });
                              }
                            }}
                            className="px-2.5 py-1.5 rounded bg-emerald-600/80 hover:bg-emerald-600 text-xs text-white font-medium cursor-pointer"
                          >
                            Тест
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await api.deleteServerWebhook(server.id, wh.id);
                                setWebhooks((prev) => prev.filter((x) => x.id !== wh.id));
                              } catch (err: any) {
                                setFeedback({ type: 'err', text: err?.message || 'Ошибка удаления' });
                              }
                            }}
                            className="p-1.5 rounded bg-discord-gray-700 hover:bg-red-500/80 text-gray-200 cursor-pointer"
                            title="Удалить вебхук"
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
          )}

          {activeTab === 'invites' && (
            <div>
              <h2 className="text-xl font-bold text-white mb-2">Приглашения на сервер</h2>
              <p className="text-sm text-discord-gray-400 mb-4">
                Поделитесь кодом, чтобы зарегистрированные пользователи могли присоединиться к «{server.name}».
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
                  type="button"
                  onClick={handleCreateInvite}
                  className="flex items-center gap-1.5 h-9 px-4 rounded bg-discord-blue hover:bg-[#4752C4] text-white text-sm font-medium cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Создать приглашение
                </button>
              </div>

              <div className="bg-[#1e1f22] rounded-md border border-discord-gray-700/50 divide-y divide-discord-gray-700/40">
                {invitesLoading ? (
                  <div className="p-4 text-sm text-discord-gray-400">Загрузка...</div>
                ) : invites.length === 0 ? (
                  <div className="p-4 text-sm text-discord-gray-400">Приглашений пока нет.</div>
                ) : (
                  invites.map((inv) => {
                    const exhausted = inv.maxUses !== null && inv.uses >= inv.maxUses;
                    return (
                      <div key={inv.code} className="flex items-center justify-between px-4 py-3 gap-4">
                        <div>
                          <div className={cn('font-mono text-sm font-bold tracking-wider', exhausted ? 'text-discord-gray-400 line-through' : 'text-white')}>
                            {inv.code}
                          </div>
                          <div className="text-xs text-discord-gray-400 mt-0.5">
                            Использовано: {inv.uses} / {inv.maxUses === null ? '∞' : inv.maxUses}
                            {inv.creatorName ? ` • Создал: ${inv.creatorName}` : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleCopyInvite(inv.code)}
                            className="p-1.5 rounded bg-discord-gray-700 hover:bg-discord-gray-600 text-gray-200 cursor-pointer"
                            title="Копировать код"
                          >
                            {copiedCode === inv.code ? <Check className="w-4 h-4 text-green-400" /> : <Copy className="w-4 h-4" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteInvite(inv.code)}
                            className="p-1.5 rounded bg-discord-gray-700 hover:bg-red-500/80 text-gray-200 cursor-pointer"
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
          )}
          {activeTab === 'automod' && canManageServer && (
            <div className="max-w-xl">
              <h2 className="text-xl font-bold text-white mb-2">AutoMod</h2>
              <p className="text-sm text-discord-gray-400 mb-5">
                Автоматически блокирует сообщения с запрещёнными словами, ссылками и спамом упоминаний от обычных участников.
              </p>

              <div className="flex flex-col gap-4 bg-[#1a1b1f] border border-white/[0.06] rounded-xl p-5">
                <label className="flex items-center justify-between gap-4 cursor-pointer">
                  <div>
                    <div className="text-sm font-semibold text-white">Включить AutoMod</div>
                    <div className="text-xs text-discord-gray-400">Модераторы и администраторы не ограничиваются</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={amEnabled}
                    onChange={(e) => setAmEnabled(e.target.checked)}
                    className="w-4 h-4 accent-discord-blue cursor-pointer"
                  />
                </label>

                <div className="border-t border-white/[0.06] pt-4">
                  <label className="block text-xs font-bold uppercase text-discord-gray-400 mb-1.5">
                    Запрещённые слова (через запятую или с новой строки)
                  </label>
                  <textarea
                    rows={4}
                    value={amWordsText}
                    onChange={(e) => setAmWordsText(e.target.value)}
                    placeholder="спам&#10;реклама&#10;..."
                    className="w-full p-3 rounded-lg bg-[#121317] border border-white/[0.06] text-sm text-gray-100 outline-none focus:ring-2 focus:ring-discord-blue/50 resize-y"
                  />
                </div>

                <label className="flex items-center justify-between gap-4 cursor-pointer">
                  <div>
                    <div className="text-sm font-semibold text-white">Блокировать внешние ссылки</div>
                    <div className="text-xs text-discord-gray-400">Запрещает http:// и https:// в сообщениях</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={amBlockLinks}
                    onChange={(e) => setAmBlockLinks(e.target.checked)}
                    className="w-4 h-4 accent-discord-blue cursor-pointer"
                  />
                </label>

                <div>
                  <label className="block text-xs font-bold uppercase text-discord-gray-400 mb-1.5">
                    Макс. число @упоминаний в сообщении (0 = выкл)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={20}
                    value={amMaxMentions}
                    onChange={(e) => setAmMaxMentions(Math.max(0, Math.min(20, Number(e.target.value) || 0)))}
                    className="w-full h-10 px-3 rounded-lg bg-[#121317] border border-white/[0.06] text-sm text-gray-100 outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-discord-gray-400 mb-1.5">
                    Действие при нарушении
                  </label>
                  <select
                    value={amAction}
                    onChange={(e) => setAmAction(e.target.value === 'timeout' ? 'timeout' : 'block')}
                    className="w-full h-10 px-3 rounded-lg bg-[#121317] border border-white/[0.06] text-sm text-gray-100 outline-none"
                  >
                    <option value="block">Только заблокировать сообщение</option>
                    <option value="timeout">Заблокировать + тайм-аут на 5 минут</option>
                  </select>
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="button"
                    disabled={savingAutoMod}
                    onClick={async () => {
                      setFeedback(null);
                      setSavingAutoMod(true);
                      try {
                        const words = amWordsText
                          .split(/[,\n]+/)
                          .map((w) => w.trim())
                          .filter(Boolean);
                        const res = await api.updateServerAutoMod(server.id, {
                          enabled: amEnabled,
                          bannedWords: words,
                          blockLinks: amBlockLinks,
                          maxMentions: amMaxMentions,
                          action: amAction
                        });
                        upsertServer(res.server);
                        setFeedback({ type: 'ok', text: 'Настройки AutoMod сохранены!' });
                      } catch (err: any) {
                        setFeedback({ type: 'err', text: err?.message || 'Ошибка сохранения AutoMod' });
                      } finally {
                        setSavingAutoMod(false);
                      }
                    }}
                    className="px-4 py-2 rounded-lg bg-discord-blue hover:bg-discord-blue-hover text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                  >
                    {savingAutoMod ? 'Сохранение...' : 'Сохранить AutoMod'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'onboarding' && (
            <div className="max-w-xl flex flex-col gap-5">
              <div>
                <h2 className="text-xl font-bold text-white">Онбординг и правила</h2>
                <p className="text-sm text-discord-gray-400 mt-1">
                  Новые участники при вступлении увидят экран правил и смогут выбрать разрешённые роли.
                </p>
              </div>
              <label className="flex items-center justify-between gap-4 px-4 py-3 rounded-xl bg-[#16171c] border border-white/[0.06] cursor-pointer">
                <span className="text-sm font-semibold text-white">Включить экран правил при вступлении</span>
                <input
                  type="checkbox"
                  checked={obEnabled}
                  onChange={(e) => setObEnabled(e.target.checked)}
                  className="w-5 h-5 accent-emerald-500 cursor-pointer"
                />
              </label>
              <div>
                <label className="block text-xs font-bold uppercase text-discord-gray-400 mb-1.5">
                  Приветственное сообщение
                </label>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={obWelcome}
                  onChange={(e) => setObWelcome(e.target.value)}
                  placeholder="Рады видеть тебя на сервере! Прочитай правила ниже."
                  className="w-full px-3 py-2 rounded-lg bg-[#16171c] border border-white/[0.08] text-sm text-gray-100 outline-none focus:border-discord-blue resize-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-discord-gray-400 mb-1.5">
                  Правила (по одному на строку)
                </label>
                <textarea
                  rows={4}
                  value={obRulesText}
                  onChange={(e) => setObRulesText(e.target.value)}
                  placeholder={'Уважайте друг друга\nБез спама и флуда\nПишите по теме каналов'}
                  className="w-full px-3 py-2 rounded-lg bg-[#16171c] border border-white/[0.08] text-sm text-gray-100 outline-none focus:border-discord-blue resize-y"
                />
              </div>
              <div>
                <div className="text-xs font-bold uppercase text-discord-gray-400 mb-2">
                  Роли для самовыбора
                </div>
                {server.roles.length === 0 ? (
                  <p className="text-xs text-discord-gray-400">На сервере пока нет ролей.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {server.roles.map((role) => {
                      const active = obRoleIds.includes(role.id);
                      return (
                        <button
                          key={role.id}
                          type="button"
                          onClick={() =>
                            setObRoleIds((prev) =>
                              prev.includes(role.id) ? prev.filter((x) => x !== role.id) : [...prev, role.id]
                            )
                          }
                          className={cn(
                            'flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer',
                            active
                              ? 'bg-discord-blue/25 border-discord-blue text-white'
                              : 'bg-[#16171c] border-white/[0.08] text-gray-300'
                          )}
                        >
                          <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: role.color || '#99aab5' }} />
                          {role.name}
                          {active && <Check className="w-3.5 h-3.5 text-emerald-300" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
              <div>
                <button
                  type="button"
                  disabled={savingOb}
                  onClick={async () => {
                    setSavingOb(true);
                    setFeedback(null);
                    try {
                      const rules = obRulesText.split('\n').map((l) => l.trim()).filter(Boolean);
                      const res = await api.updateServerOnboarding(server.id, {
                        enabled: obEnabled,
                        welcomeMessage: obWelcome.trim(),
                        rules,
                        selectableRoleIds: obRoleIds
                      });
                      upsertServer(res.server);
                      setFeedback({ type: 'ok', text: 'Настройки онбординга сохранены' });
                    } catch (err: any) {
                      setFeedback({ type: 'err', text: err?.message || 'Ошибка сохранения' });
                    } finally {
                      setSavingOb(false);
                    }
                  }}
                  className="px-4 py-2 rounded-lg bg-discord-blue hover:bg-discord-blue-hover text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                >
                  {savingOb ? 'Сохранение...' : 'Сохранить онбординг'}
                </button>
              </div>
            </div>
          )}

          {activeTab === 'bots' && (
            <div className="max-w-2xl flex flex-col gap-5">
              <div>
                <h2 className="text-xl font-bold text-white flex items-center gap-2">
                  <Bot className="w-5 h-5 text-[#99a5ff]" />
                  Боты сервера (Bot API)
                </h2>
                <p className="text-sm text-discord-gray-400 mt-1">
                  Создавайте бот-аккаунты с токеном доступа для REST API и кастомными /командами прямо в чате.
                </p>
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (newBotName.trim().length < 2) return;
                  setFeedback(null);
                  try {
                    const commands = newBotCmd.trim()
                      ? [{
                          name: newBotCmd.trim().toLowerCase().replace(/[^a-z0-9_-]/g, ''),
                          description: `Команда бота ${newBotName.trim()}`,
                          replyTemplate: newBotReply.trim() || `Привет, {user}! {args}`
                        }]
                      : [];
                    const res = await api.createServerBot(server.id, {
                      name: newBotName.trim(),
                      commands
                    });
                    upsertServer(res.server);
                    setBots((prev) => [...prev, res.bot]);
                    setNewBotName('');
                    setNewBotCmd('');
                    setNewBotReply('');
                    setFeedback({ type: 'ok', text: `Бот «${res.bot.name}» создан` });
                  } catch (err: any) {
                    setFeedback({ type: 'err', text: err?.message || 'Ошибка создания бота' });
                  }
                }}
                className="p-4 rounded-xl bg-[#16171c] border border-white/[0.06] flex flex-col gap-3"
              >
                <div className="text-xs font-bold uppercase text-discord-gray-400">Создать нового бота</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={32}
                    value={newBotName}
                    onChange={(e) => setNewBotName(e.target.value)}
                    placeholder="Имя бота (напр. HelperBot)"
                    className="h-9 px-3 rounded-lg bg-[#111216] border border-white/[0.08] text-sm text-white outline-none focus:border-discord-blue"
                  />
                  <input
                    type="text"
                    maxLength={24}
                    value={newBotCmd}
                    onChange={(e) => setNewBotCmd(e.target.value)}
                    placeholder="/команда (необяз., напр. hello)"
                    className="h-9 px-3 rounded-lg bg-[#111216] border border-white/[0.08] text-sm text-white outline-none focus:border-discord-blue"
                  />
                </div>
                <input
                  type="text"
                  maxLength={500}
                  value={newBotReply}
                  onChange={(e) => setNewBotReply(e.target.value)}
                  placeholder="Шаблон ответа (доступны {user} и {args})"
                  className="h-9 px-3 rounded-lg bg-[#111216] border border-white/[0.08] text-sm text-white outline-none focus:border-discord-blue"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="px-4 py-1.5 rounded-lg bg-[#5865f2] hover:bg-[#4752c4] text-white text-xs font-semibold cursor-pointer"
                  >
                    Создать бота
                  </button>
                </div>
              </form>

              {loadingBots ? (
                <div className="text-sm text-discord-gray-400">Загрузка ботов...</div>
              ) : bots.length === 0 ? (
                <div className="text-sm text-discord-gray-400 py-4 text-center">Ботов пока нет.</div>
              ) : (
                <div className="flex flex-col gap-3">
                  {bots.map((bot) => (
                    <div key={bot.id} className="p-4 rounded-xl bg-[#16171c] border border-white/[0.06] flex flex-col gap-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-bold text-white truncate">{bot.name}</span>
                          <span className="bg-[#5865f2] text-white text-[9px] font-bold px-1.5 py-[1px] rounded uppercase">
                            БОТ
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            if (!window.confirm(`Удалить бота «${bot.name}»?`)) return;
                            try {
                              const res = await api.deleteServerBot(server.id, bot.id);
                              upsertServer(res.server);
                              setBots((prev) => prev.filter((b) => b.id !== bot.id));
                            } catch (err: any) {
                              setFeedback({ type: 'err', text: err?.message || 'Ошибка удаления' });
                            }
                          }}
                          className="p-1.5 rounded-lg text-red-400 hover:bg-red-500/15 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="flex items-center gap-2 bg-[#111216] border border-white/[0.06] rounded-lg px-2.5 py-1.5">
                        <code className="text-[11px] text-emerald-300 truncate flex-1">
                          Authorization: Bot {bot.token}
                        </code>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(bot.token).catch(() => {});
                            setCopiedBotId(bot.id);
                            setTimeout(() => setCopiedBotId(null), 1500);
                          }}
                          className="text-xs text-discord-gray-300 hover:text-white cursor-pointer flex-shrink-0"
                        >
                          {copiedBotId === bot.id ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                      </div>

                      {bot.commands.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {bot.commands.map((c) => (
                            <span key={c.name} className="px-2 py-0.5 rounded bg-[#23242a] text-xs font-mono text-[#99a5ff]">
                              /{c.name}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="text-[11px] text-discord-gray-400 font-mono bg-[#111216] px-2.5 py-1.5 rounded-lg overflow-x-auto">
                        curl -X POST {BACKEND_ORIGIN || window.location.origin}/api/bots/channels/&lt;CHANNEL_ID&gt;/messages -H "Authorization: Bot {bot.token.slice(0, 12)}..." -H "Content-Type: application/json" -d '{`{"content":"Привет!"}`}'
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Close */}
        <button
          type="button"
          onClick={() => setServerSettings(null)}
          title="Закрыть (ESC)"
          className="hidden md:flex absolute top-4 right-4 w-8 h-8 rounded-full bg-black/45 hover:bg-black/75 text-gray-300 hover:text-white items-center justify-center cursor-pointer transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      </div>
    </div>,
    document.body
  );
}
