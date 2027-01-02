export const BACKEND_ORIGIN =
  import.meta.env.VITE_API_ORIGIN ||
  (import.meta.env.DEV ? 'http://127.0.0.1:8080' : window.location.origin);
export const API_BASE = `${BACKEND_ORIGIN}/api`;
export const TOKEN_KEY = 'discovod_token';

export function resolveAssetUrl(url?: string | null): string | undefined {
  if (!url) return undefined;
  if (url.startsWith('/uploads/')) {
    return `${BACKEND_ORIGIN}${url}`;
  }
  return url;
}

export type UserStatus = 'online' | 'idle' | 'dnd' | 'invisible' | 'offline';
export type NameEffect = 'solid' | 'gradient' | 'neon' | 'toon' | 'pop' | 'gummy' | 'prism';
export type ConnectionPlatform = 'steam' | 'github' | 'telegram' | 'spotify' | 'twitch';

export interface UserConnection {
  platform: ConnectionPlatform;
  handle: string;
  url: string;
}

export interface UserPublic {
  id: string;
  username: string;
  displayName: string;
  email: string | null;
  avatarUrl: string | null;
  bannerColor: string;
  bannerUrl: string | null;
  bio: string;
  pronouns: string;
  status: UserStatus;
  customStatus: string;
  isAdmin: boolean;
  isBot?: boolean;
  createdAt: number;
  totpEnabled?: boolean;
  backupCodesRemaining?: number;
  has2fa?: boolean;
  profileThemePrimary?: string | null;
  profileThemeAccent?: string | null;
  profileTagEmoji?: string | null;
  profileTagText?: string | null;
  nameEffect?: NameEffect | null;
  nameColorPrimary?: string | null;
  nameColorSecondary?: string | null;
  customStatusExpiresAt?: number | null;
  clientTheme?: string | null;
  clientThemeColor1?: string | null;
  clientThemeColor2?: string | null;
  clientThemeAngle?: number | null;
  serverFolders?: Array<{
    id: string;
    name: string;
    color: string;
    serverIds: string[];
    collapsed?: boolean;
  }>;
  avatarDecoration?: string | null;
  profileEffect?: string | null;
  connections?: UserConnection[];
}

export type RelationshipStatus = 'friend' | 'pending_in' | 'pending_out' | 'blocked';

export interface RelationshipRecord {
  userId: string;
  status: RelationshipStatus;
  createdAt: number;
}

export interface UserSession {
  id: string;
  deviceLabel: string;
  userAgent: string;
  ipAddress: string;
  createdAt: number;
  lastActiveAt: number;
  isCurrent: boolean;
}

export interface BackupFileInfo {
  filename: string;
  sizeBytes: number;
  createdAt: number;
}

export interface InviteCode {
  code: string;
  createdBy: string | null;
  creatorName: string | null;
  maxUses: number | null;
  uses: number;
  expiresAt: number | null;
  grantsAdmin: boolean;
  createdAt: number;
}

export interface AuthResponse {
  token: string;
  user: UserPublic;
}

export type LoginResponse = AuthResponse | { requiresTwoFactor: true; tempToken: string };

export type Permission =
  | 'ADMINISTRATOR'
  | 'MANAGE_SERVER'
  | 'MANAGE_CHANNELS'
  | 'MANAGE_ROLES'
  | 'MANAGE_MESSAGES'
  | 'KICK_MEMBERS'
  | 'BAN_MEMBERS'
  | 'CREATE_INVITE';

export interface ServerCategory {
  id: string;
  serverId: string;
  name: string;
  position: number;
}

export type ChannelPermissionKey =
  | 'VIEW_CHANNEL'
  | 'SEND_MESSAGES'
  | 'ATTACH_FILES'
  | 'CONNECT_VOICE';

export interface ChannelPermissionOverride {
  targetType: 'role' | 'user';
  targetId: string;
  allow: ChannelPermissionKey[];
  deny: ChannelPermissionKey[];
}

export interface ServerChannel {
  id: string;
  serverId: string;
  categoryId: string | null;
  name: string;
  type: 'text' | 'voice' | 'forum';
  position: number;
  topic?: string;
  isPrivate?: boolean;
  allowedRoleIds?: string[];
  permissionOverrides?: ChannelPermissionOverride[];
  isStage?: boolean;
  slowmodeSeconds?: number;
  userLimit?: number;
  createdAt: number;
}

export interface ServerRole {
  id: string;
  serverId: string;
  name: string;
  color: string;
  position: number;
  hoist: boolean;
  permissions: Permission[];
}

export interface ServerMember {
  userId: string;
  joinedAt: number;
  roleIds: string[];
  timeoutUntil?: number | null;
  onboardingCompleted?: boolean;
  nickname?: string | null;
  avatarUrl?: string | null;
  bannerUrl?: string | null;
  bio?: string | null;
}

export interface ChannelWebhook {
  id: string;
  serverId: string;
  channelId: string;
  name: string;
  avatarUrl: string | null;
  token: string;
  createdBy: string | null;
  createdAt: number;
}

export interface ServerEmoji {
  id: string;
  serverId: string;
  name: string;
  imageUrl: string;
  uploadedBy: string | null;
  createdAt: number;
}

export interface ServerSticker {
  id: string;
  serverId: string;
  name: string;
  imageUrl: string;
  uploadedBy: string | null;
  createdAt: number;
}

export interface ServerSound {
  id: string;
  serverId: string;
  name: string;
  emoji: string;
  audioUrl: string;
  uploadedBy: string | null;
  createdAt: number;
}

export interface MessageAttachment {
  id: string;
  url: string;
  name: string;
  size: number;
  mimeType: string;
  spoiler?: boolean;
}

export interface MessageEmbed {
  url: string;
  title?: string;
  description?: string;
  image?: string;
  siteName?: string;
}

export interface PollOption {
  id: string;
  text: string;
  voterIds: string[];
}

export interface MessagePoll {
  question: string;
  options: PollOption[];
  allowMultiple?: boolean;
}

export interface MessageCallInfo {
  status: 'active' | 'ended' | 'missed';
  startedAt: number;
  endedAt?: number | null;
  callerId: string;
  callerName: string;
}

export interface MessageSystemInfo {
  type: 'member_join' | 'message_pin';
  actorName: string;
  targetMessageId?: string;
}

export interface MessageForwardedFrom {
  authorName: string;
  authorAvatar?: string | null;
  channelName?: string | null;
  originalTimestamp?: string | null;
  content: string;
  attachments?: MessageAttachment[];
}

export interface GifItem {
  id: string;
  title: string;
  url: string;
  previewUrl: string;
}

export interface FavoriteGif {
  url: string;
  previewUrl: string;
  title: string;
  createdAt: number;
}

export interface ServerEvent {
  id: string;
  serverId: string;
  creatorId: string;
  title: string;
  description: string;
  location: string;
  channelId: string | null;
  startsAt: number;
  status: 'scheduled' | 'active' | 'ended';
  interestedUserIds: string[];
  createdAt: number;
}

export interface ForumPost {
  id: string;
  channelId: string;
  serverId: string;
  authorId: string;
  authorName: string;
  authorAvatar: string | null;
  title: string;
  content: string;
  tags: string[];
  pinned: boolean;
  locked: boolean;
  replyCount: number;
  createdAt: number;
  lastActivityAt: number;
}

export interface ServerAutoModConfig {
  enabled: boolean;
  bannedWords: string[];
  blockLinks: boolean;
  maxMentions: number;
  action: 'block' | 'timeout';
}

export interface BotSlashCommand {
  name: string;
  description: string;
  replyTemplate: string;
}

export interface ServerBotPublic {
  id: string;
  serverId: string;
  userId: string;
  name: string;
  avatarUrl: string | null;
  commands: BotSlashCommand[];
  createdAt: number;
}

export interface ServerBotWithToken extends ServerBotPublic {
  token: string;
}

export interface ServerOnboardingConfig {
  enabled: boolean;
  welcomeMessage: string;
  rules: string[];
  selectableRoleIds: string[];
}

export interface ServerFull {
  id: string;
  name: string;
  iconUrl: string | null;
  bannerUrl?: string | null;
  ownerId: string;
  autoMod?: ServerAutoModConfig;
  onboarding?: ServerOnboardingConfig;
  bots?: ServerBotPublic[];
  events?: ServerEvent[];
  createdAt: number;
  categories: ServerCategory[];
  channels: ServerChannel[];
  roles: ServerRole[];
  members: ServerMember[];
  emojis: ServerEmoji[];
  stickers: ServerSticker[];
  sounds?: ServerSound[];
}

export interface DmChannelMember {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
}

export interface DmChannel {
  id: string;
  type: 'direct' | 'group';
  name: string | null;
  ownerId: string | null;
  memberIds: string[];
  members?: DmChannelMember[];
  createdAt: number;
}

export interface ServerInvite {
  code: string;
  serverId: string;
  createdBy: string | null;
  creatorName: string | null;
  maxUses: number | null;
  uses: number;
  expiresAt: number | null;
  createdAt: number;
}

export interface ServerBan {
  serverId: string;
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  reason: string | null;
  createdAt: number;
}

export interface AuditLogEntry {
  id: string;
  serverId: string;
  actorId: string | null;
  actorName: string;
  actorAvatarUrl: string | null;
  action: string;
  targetName: string | null;
  details: string | null;
  createdAt: number;
}

export interface BookmarkedMessage {
  message: any;
  bookmarkedAt: number;
  channelId: string;
  channelName: string;
  serverId: string | null;
  serverName: string | null;
  isDm: boolean;
}

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string): void {
  try {
    localStorage.setItem(TOKEN_KEY, token);
  } catch {
    // ignore storage errors
  }
}

export function clearStoredToken(): void {
  try {
    localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers);
  const isFormData = options.body instanceof FormData;

  if (options.body && !isFormData && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers
    });
  } catch {
    throw new Error('Не удалось подключиться к серверу. Убедитесь, что бэкенд запущен.');
  }

  let data: any = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    throw new Error(data?.error || `Ошибка сервера (${res.status})`);
  }

  return data as T;
}

export const api = {
  register(payload: {
    inviteCode: string;
    username: string;
    displayName?: string;
    email?: string;
    password: string;
  }) {
    return request<AuthResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  login(payload: { login: string; password: string }) {
    return request<LoginResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  verifyLogin2FA(payload: { tempToken: string; code: string }) {
    return request<AuthResponse>('/auth/login/2fa', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  logout() {
    return request<{ ok: boolean }>('/auth/logout', { method: 'POST' });
  },

  getSessions() {
    return request<{ sessions: UserSession[] }>('/auth/sessions');
  },

  revokeSession(sessionId: string) {
    return request<{ ok: boolean }>(`/auth/sessions/${encodeURIComponent(sessionId)}`, {
      method: 'DELETE'
    });
  },

  revokeOtherSessions() {
    return request<{ ok: boolean; revokedCount: number }>('/auth/sessions/revoke-others', {
      method: 'POST'
    });
  },

  setup2FA() {
    return request<{ secret: string; otpauthUrl: string; qrDataUrl: string }>('/auth/2fa/setup', {
      method: 'POST'
    });
  },

  enable2FA(code: string) {
    return request<{ ok: boolean; backupCodes: string[]; user: UserPublic }>('/auth/2fa/enable', {
      method: 'POST',
      body: JSON.stringify({ code })
    });
  },

  disable2FA(payload: { password: string; code: string }) {
    return request<{ ok: boolean; user: UserPublic }>('/auth/2fa/disable', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  regenerateBackupCodes(password: string) {
    return request<{ ok: boolean; backupCodes: string[]; user: UserPublic }>('/auth/2fa/backup-codes/regenerate', {
      method: 'POST',
      body: JSON.stringify({ password })
    });
  },

  getBackups() {
    return request<{ backups: BackupFileInfo[] }>('/auth/backups');
  },

  createBackup() {
    return request<{ backup: BackupFileInfo; backups: BackupFileInfo[] }>('/auth/backups', {
      method: 'POST'
    });
  },

  getMe() {
    return request<{ user: UserPublic }>('/auth/me');
  },

  changePassword(payload: { currentPassword: string; newPassword: string }) {
    return request<{ ok: boolean }>('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  getInvites() {
    return request<{ invites: InviteCode[] }>('/invites');
  },

  createInvite(payload: { maxUses?: number | null; expiresInHours?: number | null }) {
    return request<{ invite: InviteCode }>('/invites', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  deleteInvite(code: string) {
    return request<{ ok: boolean }>(`/invites/${encodeURIComponent(code)}`, {
      method: 'DELETE'
    });
  },

  getUsers() {
    return request<{ users: UserPublic[] }>('/users');
  },

  updateProfile(
    payload: Partial<{
      displayName: string;
      pronouns: string;
      bio: string;
      bannerColor: string;
      customStatus: string;
      customStatusExpiresAt: number | null;
      status: UserStatus;
      profileThemePrimary: string | null;
      profileThemeAccent: string | null;
      profileTagEmoji: string | null;
      profileTagText: string | null;
      nameEffect: NameEffect | null;
      nameColorPrimary: string | null;
      nameColorSecondary: string | null;
      clientTheme: string | null;
      clientThemeColor1: string | null;
      clientThemeColor2: string | null;
      clientThemeAngle: number | null;
      avatarDecoration: string | null;
      profileEffect: string | null;
      connections: UserConnection[];
      serverFolders: Array<{
        id: string;
        name: string;
        color: string;
        serverIds: string[];
        collapsed?: boolean;
      }> | null;
    }>
  ) {
    return request<{ user: UserPublic }>('/users/me', {
      method: 'PATCH',
      body: JSON.stringify(payload)
    });
  },

  uploadAvatar(file: File) {
    const formData = new FormData();
    formData.append('file', file);
    return request<{ user: UserPublic }>('/users/me/avatar', {
      method: 'POST',
      body: formData
    });
  },

  deleteAvatar() {
    return request<{ user: UserPublic }>('/users/me/avatar', {
      method: 'DELETE'
    });
  },

  uploadBanner(file: File) {
    const formData = new FormData();
    formData.append('file', file);
    return request<{ user: UserPublic }>('/users/me/banner', {
      method: 'POST',
      body: formData
    });
  },

  deleteBanner() {
    return request<{ user: UserPublic }>('/users/me/banner', {
      method: 'DELETE'
    });
  },

  // Servers
  getServers() {
    return request<{ servers: ServerFull[] }>('/servers');
  },

  createServer(name: string) {
    return request<{ server: ServerFull }>('/servers', {
      method: 'POST',
      body: JSON.stringify({ name })
    });
  },

  joinServer(code: string) {
    return request<{ server: ServerFull }>('/servers/join', {
      method: 'POST',
      body: JSON.stringify({ code })
    });
  },

  updateServer(serverId: string, payload: { name: string }) {
    return request<{ server: ServerFull }>(`/servers/${encodeURIComponent(serverId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    });
  },

  uploadServerIcon(serverId: string, file: File) {
    const formData = new FormData();
    formData.append('file', file);
    return request<{ server: ServerFull }>(`/servers/${encodeURIComponent(serverId)}/icon`, {
      method: 'POST',
      body: formData
    });
  },

  uploadServerBanner(serverId: string, file: File) {
    const formData = new FormData();
    formData.append('file', file);
    return request<{ server: ServerFull }>(`/servers/${encodeURIComponent(serverId)}/banner`, {
      method: 'POST',
      body: formData
    });
  },

  deleteServerBanner(serverId: string) {
    return request<{ server: ServerFull }>(`/servers/${encodeURIComponent(serverId)}/banner`, {
      method: 'DELETE'
    });
  },

  deleteServer(serverId: string) {
    return request<{ ok: boolean }>(`/servers/${encodeURIComponent(serverId)}`, {
      method: 'DELETE'
    });
  },

  leaveServer(serverId: string) {
    return request<{ ok: boolean }>(`/servers/${encodeURIComponent(serverId)}/leave`, {
      method: 'POST'
    });
  },

  // Categories
  createCategory(serverId: string, name: string) {
    return request<{ server: ServerFull }>(`/servers/${encodeURIComponent(serverId)}/categories`, {
      method: 'POST',
      body: JSON.stringify({ name })
    });
  },

  updateCategory(serverId: string, categoryId: string, name: string) {
    return request<{ server: ServerFull }>(`/servers/${encodeURIComponent(serverId)}/categories/${encodeURIComponent(categoryId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ name })
    });
  },

  deleteCategory(serverId: string, categoryId: string) {
    return request<{ server: ServerFull }>(`/servers/${encodeURIComponent(serverId)}/categories/${encodeURIComponent(categoryId)}`, {
      method: 'DELETE'
    });
  },

  // Channels
  createChannel(serverId: string, payload: { name: string; type: 'text' | 'voice' | 'forum'; isStage?: boolean; categoryId?: string | null; userLimit?: number }) {
    return request<{ server: ServerFull; channelId: string }>(`/servers/${encodeURIComponent(serverId)}/channels`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  updateChannel(
    serverId: string,
    channelId: string,
    payload: {
      name?: string;
      categoryId?: string | null;
      topic?: string;
      isPrivate?: boolean;
      allowedRoleIds?: string[];
      permissionOverrides?: ChannelPermissionOverride[];
      isStage?: boolean;
      slowmodeSeconds?: number;
      userLimit?: number;
    }
  ) {
    return request<{ server: ServerFull }>(`/servers/${encodeURIComponent(serverId)}/channels/${encodeURIComponent(channelId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    });
  },

  reorderChannels(
    serverId: string,
    payload: {
      channelOrders?: Array<{ id: string; categoryId: string | null; position: number }>;
      categoryOrders?: Array<{ id: string; position: number }>;
    }
  ) {
    return request<{ server: ServerFull }>(`/servers/${encodeURIComponent(serverId)}/channels/reorder`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
  },

  deleteChannel(serverId: string, channelId: string) {
    return request<{ server: ServerFull }>(`/servers/${encodeURIComponent(serverId)}/channels/${encodeURIComponent(channelId)}`, {
      method: 'DELETE'
    });
  },

  // Roles
  createRole(serverId: string, payload: { name: string; color?: string; hoist?: boolean; permissions?: Permission[] }) {
    return request<{ server: ServerFull; roleId: string }>(`/servers/${encodeURIComponent(serverId)}/roles`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  reorderRoles(serverId: string, roleIds: string[]) {
    return request<{ server: ServerFull }>(`/servers/${encodeURIComponent(serverId)}/roles/reorder`, {
      method: 'PUT',
      body: JSON.stringify({ roleIds })
    });
  },

  updateRole(
    serverId: string,
    roleId: string,
    payload: Partial<{ name: string; color: string; hoist: boolean; permissions: Permission[]; position: number }>
  ) {
    return request<{ server: ServerFull }>(`/servers/${encodeURIComponent(serverId)}/roles/${encodeURIComponent(roleId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    });
  },

  deleteRole(serverId: string, roleId: string) {
    return request<{ server: ServerFull }>(`/servers/${encodeURIComponent(serverId)}/roles/${encodeURIComponent(roleId)}`, {
      method: 'DELETE'
    });
  },

  setMemberRoles(serverId: string, userId: string, roleIds: string[]) {
    return request<{ server: ServerFull }>(`/servers/${encodeURIComponent(serverId)}/members/${encodeURIComponent(userId)}/roles`, {
      method: 'PUT',
      body: JSON.stringify({ roleIds })
    });
  },

  kickMember(serverId: string, userId: string) {
    return request<{ server: ServerFull }>(`/servers/${encodeURIComponent(serverId)}/members/${encodeURIComponent(userId)}/kick`, {
      method: 'POST'
    });
  },

  banMember(serverId: string, userId: string, reason?: string) {
    return request<{ server: ServerFull }>(`/servers/${encodeURIComponent(serverId)}/members/${encodeURIComponent(userId)}/ban`, {
      method: 'POST',
      body: JSON.stringify({ reason })
    });
  },

  timeoutMember(serverId: string, userId: string, durationMinutes: number | null, reason?: string) {
    return request<{ server: ServerFull }>(`/servers/${encodeURIComponent(serverId)}/members/${encodeURIComponent(userId)}/timeout`, {
      method: 'POST',
      body: JSON.stringify({ durationMinutes, reason })
    });
  },

  setMyServerNickname(serverId: string, nickname: string | null) {
    return request<{ server: ServerFull }>(`/servers/${encodeURIComponent(serverId)}/members/me/nickname`, {
      method: 'PUT',
      body: JSON.stringify({ nickname })
    });
  },

  updateMyServerProfile(
    serverId: string,
    payload: { nickname?: string; bio?: string; avatarUrl?: null; bannerUrl?: null }
  ) {
    return request<{ server: ServerFull }>(`/servers/${encodeURIComponent(serverId)}/members/me/profile`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
  },

  uploadMyServerAvatar(serverId: string, file: File) {
    const fd = new FormData();
    fd.append('file', file);
    return request<{ server: ServerFull }>(`/servers/${encodeURIComponent(serverId)}/members/me/avatar`, {
      method: 'POST',
      body: fd
    });
  },

  uploadMyServerBanner(serverId: string, file: File) {
    const fd = new FormData();
    fd.append('file', file);
    return request<{ server: ServerFull }>(`/servers/${encodeURIComponent(serverId)}/members/me/banner`, {
      method: 'POST',
      body: fd
    });
  },

  getServerWebhooks(serverId: string) {
    return request<{ webhooks: ChannelWebhook[] }>(`/servers/${encodeURIComponent(serverId)}/webhooks`);
  },

  createServerWebhook(serverId: string, channelId: string, name: string) {
    return request<{ webhook: ChannelWebhook }>(`/servers/${encodeURIComponent(serverId)}/webhooks`, {
      method: 'POST',
      body: JSON.stringify({ channelId, name })
    });
  },

  deleteServerWebhook(serverId: string, webhookId: string) {
    return request<{ ok: boolean }>(`/servers/${encodeURIComponent(serverId)}/webhooks/${encodeURIComponent(webhookId)}`, {
      method: 'DELETE'
    });
  },

  async executeWebhook(webhookId: string, token: string, payload: { content?: string; username?: string }) {
    const res = await fetch(`${API_BASE}/webhooks/${encodeURIComponent(webhookId)}/${encodeURIComponent(token)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      throw new Error('Ошибка отправки вебхука');
    }
    return res.json();
  },

  // Server Invites
  getServerInvites(serverId: string) {
    return request<{ invites: ServerInvite[] }>(`/servers/${encodeURIComponent(serverId)}/invites`);
  },

  createServerInvite(serverId: string, payload: { maxUses?: number | null }) {
    return request<{ invite: ServerInvite }>(`/servers/${encodeURIComponent(serverId)}/invites`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  deleteServerInvite(serverId: string, code: string) {
    return request<{ ok: boolean }>(`/servers/${encodeURIComponent(serverId)}/invites/${encodeURIComponent(code)}`, {
      method: 'DELETE'
    });
  },

  // Channels & Search
  getChannelMessages(channelId: string, before?: number, limit = 50) {
    const params = new URLSearchParams({ limit: String(limit) });
    if (before) params.set('before', String(before));
    return request<{ messages: any[]; hasMore: boolean }>(
      `/channels/${encodeURIComponent(channelId)}/messages?${params.toString()}`
    );
  },

  getPinnedMessages(channelId: string) {
    return request<{ messages: any[] }>(`/channels/${encodeURIComponent(channelId)}/pins`);
  },

  markChannelRead(channelId: string, lastReadAt?: number) {
    return request<{ lastReadAt: number }>(`/channels/${encodeURIComponent(channelId)}/read`, {
      method: 'POST',
      body: lastReadAt !== undefined ? JSON.stringify({ lastReadAt }) : undefined
    });
  },

  searchServerMessages(
    serverId: string,
    q: string,
    opts?: string | { authorId?: string; from?: string; mentions?: string; inChannel?: string; has?: 'file' | 'image' | 'link'; before?: number; after?: number }
  ) {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (typeof opts === 'string') {
      if (opts) params.set('authorId', opts);
    } else if (opts) {
      if (opts.authorId) params.set('authorId', opts.authorId);
      if (opts.from) params.set('from', opts.from);
      if (opts.mentions) params.set('mentions', opts.mentions);
      if (opts.inChannel) params.set('in', opts.inChannel);
      if (opts.has) params.set('has', opts.has);
      if (typeof opts.before === 'number') params.set('before', String(opts.before));
      if (typeof opts.after === 'number') params.set('after', String(opts.after));
    }
    return request<{ messages: any[] }>(
      `/servers/${encodeURIComponent(serverId)}/search?${params.toString()}`
    );
  },

  searchChannelMessages(
    channelId: string,
    q: string,
    opts?: { authorId?: string; from?: string; mentions?: string; has?: 'file' | 'image' | 'link'; before?: number; after?: number }
  ) {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (opts) {
      if (opts.authorId) params.set('authorId', opts.authorId);
      if (opts.from) params.set('from', opts.from);
      if (opts.mentions) params.set('mentions', opts.mentions);
      if (opts.has) params.set('has', opts.has);
      if (typeof opts.before === 'number') params.set('before', String(opts.before));
      if (typeof opts.after === 'number') params.set('after', String(opts.after));
    }
    return request<{ messages: any[] }>(
      `/channels/${encodeURIComponent(channelId)}/search?${params.toString()}`
    );
  },

  searchGlobalMessages(
    q: string,
    opts?: { authorId?: string; from?: string; mentions?: string; inChannel?: string; has?: 'file' | 'image' | 'link'; before?: number; after?: number }
  ) {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (opts) {
      if (opts.authorId) params.set('authorId', opts.authorId);
      if (opts.from) params.set('from', opts.from);
      if (opts.mentions) params.set('mentions', opts.mentions);
      if (opts.inChannel) params.set('in', opts.inChannel);
      if (opts.has) params.set('has', opts.has);
      if (typeof opts.before === 'number') params.set('before', String(opts.before));
      if (typeof opts.after === 'number') params.set('after', String(opts.after));
    }
    return request<{ messages: any[] }>(`/channels/search/global?${params.toString()}`);
  },

  purgeChannelMessages(serverId: string, channelId: string, count: number) {
    return request<{ deletedIds: string[] }>(
      `/servers/${encodeURIComponent(serverId)}/channels/${encodeURIComponent(channelId)}/purge`,
      {
        method: 'POST',
        body: JSON.stringify({ count })
      }
    );
  },

  updateServerAutoMod(serverId: string, config: ServerAutoModConfig) {
    return request<{ server: ServerFull }>(`/servers/${encodeURIComponent(serverId)}/automod`, {
      method: 'PUT',
      body: JSON.stringify(config)
    });
  },

  updateServerOnboarding(serverId: string, config: ServerOnboardingConfig) {
    return request<{ server: ServerFull; onboarding: ServerOnboardingConfig }>(
      `/servers/${encodeURIComponent(serverId)}/onboarding`,
      { method: 'PUT', body: JSON.stringify(config) }
    );
  },

  completeServerOnboarding(serverId: string, roleIds: string[]) {
    return request<{ server: ServerFull }>(
      `/servers/${encodeURIComponent(serverId)}/onboarding/complete`,
      { method: 'POST', body: JSON.stringify({ roleIds }) }
    );
  },

  getServerBots(serverId: string) {
    return request<{ bots: ServerBotWithToken[] }>(`/servers/${encodeURIComponent(serverId)}/bots`);
  },

  createServerBot(serverId: string, payload: { name: string; commands?: BotSlashCommand[] }) {
    return request<{ bot: ServerBotWithToken; server: ServerFull }>(
      `/servers/${encodeURIComponent(serverId)}/bots`,
      { method: 'POST', body: JSON.stringify(payload) }
    );
  },

  updateServerBot(serverId: string, botId: string, payload: { name?: string; commands?: BotSlashCommand[] }) {
    return request<{ bot: ServerBotWithToken | null; server: ServerFull }>(
      `/servers/${encodeURIComponent(serverId)}/bots/${encodeURIComponent(botId)}`,
      { method: 'PATCH', body: JSON.stringify(payload) }
    );
  },

  deleteServerBot(serverId: string, botId: string) {
    return request<{ ok: boolean; server: ServerFull }>(
      `/servers/${encodeURIComponent(serverId)}/bots/${encodeURIComponent(botId)}`,
      { method: 'DELETE' }
    );
  },

  createServerEvent(
    serverId: string,
    payload: { title: string; description?: string; location?: string; channelId?: string | null; startsAt: number }
  ) {
    return request<{ server: ServerFull; eventId: string }>(
      `/servers/${encodeURIComponent(serverId)}/events`,
      { method: 'POST', body: JSON.stringify(payload) }
    );
  },

  toggleServerEventInterest(serverId: string, eventId: string) {
    return request<{ server: ServerFull }>(
      `/servers/${encodeURIComponent(serverId)}/events/${encodeURIComponent(eventId)}/interest`,
      { method: 'POST' }
    );
  },

  updateServerEventStatus(serverId: string, eventId: string, status: 'scheduled' | 'active' | 'ended') {
    return request<{ server: ServerFull }>(
      `/servers/${encodeURIComponent(serverId)}/events/${encodeURIComponent(eventId)}`,
      { method: 'PATCH', body: JSON.stringify({ status }) }
    );
  },

  deleteServerEvent(serverId: string, eventId: string) {
    return request<{ server: ServerFull }>(
      `/servers/${encodeURIComponent(serverId)}/events/${encodeURIComponent(eventId)}`,
      { method: 'DELETE' }
    );
  },

  getForumPosts(serverId: string, channelId: string) {
    return request<{ posts: ForumPost[] }>(
      `/servers/${encodeURIComponent(serverId)}/channels/${encodeURIComponent(channelId)}/forum-posts`
    );
  },

  createForumPost(
    serverId: string,
    channelId: string,
    payload: { title: string; content: string; tags?: string[] }
  ) {
    return request<{ post: ForumPost }>(
      `/servers/${encodeURIComponent(serverId)}/channels/${encodeURIComponent(channelId)}/forum-posts`,
      { method: 'POST', body: JSON.stringify(payload) }
    );
  },

  updateForumPost(
    serverId: string,
    channelId: string,
    postId: string,
    payload: { locked?: boolean; pinned?: boolean }
  ) {
    return request<{ post: ForumPost }>(
      `/servers/${encodeURIComponent(serverId)}/channels/${encodeURIComponent(channelId)}/forum-posts/${encodeURIComponent(postId)}`,
      { method: 'PATCH', body: JSON.stringify(payload) }
    );
  },

  deleteForumPost(serverId: string, channelId: string, postId: string) {
    return request<{ ok: boolean }>(
      `/servers/${encodeURIComponent(serverId)}/channels/${encodeURIComponent(channelId)}/forum-posts/${encodeURIComponent(postId)}`,
      { method: 'DELETE' }
    );
  },

  uploadAttachments(channelId: string, files: File[], onProgress?: (pct: number) => void) {
    const formData = new FormData();
    for (const f of files) {
      formData.append('files', f);
    }
    if (!onProgress) {
      return request<{ attachments: MessageAttachment[] }>(
        `/channels/${encodeURIComponent(channelId)}/attachments`,
        { method: 'POST', body: formData }
      );
    }
    const token = getStoredToken();
    const url = `${API_BASE}/channels/${encodeURIComponent(channelId)}/attachments`;
    return new Promise<{ attachments: MessageAttachment[] }>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', url);
      if (token) {
        xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      }
      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable && ev.total > 0) {
          onProgress(Math.min(100, Math.round((ev.loaded / ev.total) * 100)));
        }
      };
      xhr.onload = () => {
        try {
          const data = JSON.parse(xhr.responseText || '{}');
          if (xhr.status >= 200 && xhr.status < 300) {
            onProgress(100);
            resolve(data);
          } else {
            reject(new Error(data.error || `Ошибка загрузки (${xhr.status})`));
          }
        } catch {
          reject(new Error('Не удалось обработать ответ сервера'));
        }
      };
      xhr.onerror = () => reject(new Error('Ошибка сети при загрузке файлов'));
      xhr.send(formData);
    });
  },

  uploadServerEmoji(serverId: string, name: string, file: File) {
    const formData = new FormData();
    formData.append('name', name);
    formData.append('file', file);
    return request<{ server: ServerFull }>(`/servers/${encodeURIComponent(serverId)}/emojis`, {
      method: 'POST',
      body: formData
    });
  },

  deleteServerEmoji(serverId: string, emojiId: string) {
    return request<{ server: ServerFull }>(
      `/servers/${encodeURIComponent(serverId)}/emojis/${encodeURIComponent(emojiId)}`,
      { method: 'DELETE' }
    );
  },

  uploadServerSticker(serverId: string, name: string, file: File) {
    const formData = new FormData();
    formData.append('name', name);
    formData.append('file', file);
    return request<{ server: ServerFull }>(`/servers/${encodeURIComponent(serverId)}/stickers`, {
      method: 'POST',
      body: formData
    });
  },

  deleteServerSticker(serverId: string, stickerId: string) {
    return request<{ server: ServerFull }>(
      `/servers/${encodeURIComponent(serverId)}/stickers/${encodeURIComponent(stickerId)}`,
      { method: 'DELETE' }
    );
  },

  uploadServerSound(serverId: string, name: string, emoji: string, file: File) {
    const formData = new FormData();
    formData.append('name', name);
    formData.append('emoji', emoji);
    formData.append('file', file);
    return request<{ server: ServerFull }>(`/servers/${encodeURIComponent(serverId)}/sounds`, {
      method: 'POST',
      body: formData
    });
  },

  deleteServerSound(serverId: string, soundId: string) {
    return request<{ server: ServerFull }>(
      `/servers/${encodeURIComponent(serverId)}/sounds/${encodeURIComponent(soundId)}`,
      { method: 'DELETE' }
    );
  },

  // DMs & Group Chats
  getDms() {
    return request<{ dms: DmChannel[] }>('/dms');
  },

  getIceServers() {
    return request<{ iceServers: RTCIceServer[] }>('/voice/ice-servers');
  },

  getServerBans(serverId: string) {
    return request<{ bans: ServerBan[] }>(`/servers/${encodeURIComponent(serverId)}/bans`);
  },

  unbanMember(serverId: string, userId: string) {
    return request<{ ok: boolean }>(`/servers/${encodeURIComponent(serverId)}/bans/${encodeURIComponent(userId)}`, {
      method: 'DELETE'
    });
  },

  getServerAuditLogs(serverId: string, action?: string) {
    const qs = action ? `?action=${encodeURIComponent(action)}` : '';
    return request<{ logs: AuditLogEntry[] }>(`/servers/${encodeURIComponent(serverId)}/audit-logs${qs}`);
  },

  getBookmarks() {
    return request<{ bookmarks: BookmarkedMessage[]; bookmarkedIds: string[] }>('/users/me/bookmarks');
  },

  addBookmark(messageId: string) {
    return request<{ ok: boolean }>(`/users/me/bookmarks/${encodeURIComponent(messageId)}`, {
      method: 'POST'
    });
  },

  removeBookmark(messageId: string) {
    return request<{ ok: boolean }>(`/users/me/bookmarks/${encodeURIComponent(messageId)}`, {
      method: 'DELETE'
    });
  },

  searchGifs(query: string, limit = 24) {
    return request<{ gifs: GifItem[] }>(`/gifs/search?q=${encodeURIComponent(query)}&limit=${limit}`);
  },

  getFavoriteGifs() {
    return request<{ favorites: FavoriteGif[] }>('/gifs/favorites');
  },

  addFavoriteGif(payload: { url: string; previewUrl?: string; title?: string }) {
    return request<{ favorite: FavoriteGif; favorites: FavoriteGif[] }>('/gifs/favorites', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  removeFavoriteGif(url: string) {
    return request<{ ok: boolean; favorites: FavoriteGif[] }>('/gifs/favorites', {
      method: 'DELETE',
      body: JSON.stringify({ url })
    });
  },

  getUserNote(userId: string) {
    return request<{ note: string }>(`/users/${encodeURIComponent(userId)}/note`);
  },

  setUserNote(userId: string, note: string) {
    return request<{ note: string }>(`/users/${encodeURIComponent(userId)}/note`, {
      method: 'PUT',
      body: JSON.stringify({ note })
    });
  },

  openDirectDm(targetUserId: string) {
    return request<{ dm: DmChannel }>('/dms/direct', {
      method: 'POST',
      body: JSON.stringify({ targetUserId })
    });
  },

  createGroupDm(name: string | null, memberIds: string[]) {
    return request<{ dm: DmChannel }>('/dms/group', {
      method: 'POST',
      body: JSON.stringify({ name, memberIds })
    });
  },

  renameGroupDm(dmId: string, name: string | null) {
    return request<{ dm: DmChannel }>(`/dms/${encodeURIComponent(dmId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ name })
    });
  },

  addDmMember(dmId: string, userId: string) {
    return request<{ dm: DmChannel }>(`/dms/${encodeURIComponent(dmId)}/members`, {
      method: 'POST',
      body: JSON.stringify({ userId })
    });
  },

  removeDmMember(dmId: string, userId: string) {
    return request<{ ok: boolean }>(`/dms/${encodeURIComponent(dmId)}/members/${encodeURIComponent(userId)}`, {
      method: 'DELETE'
    });
  },

  getVapidPublicKey() {
    return request<{ publicKey: string }>('/push/vapid-public-key');
  },

  getPushStatus() {
    return request<{ subscribedCount: number }>('/push/status');
  },

  subscribePush(sub: { endpoint: string; keys: { p256dh: string; auth: string } }) {
    return request<{ ok: boolean; id: string }>('/push/subscribe', {
      method: 'POST',
      body: JSON.stringify(sub)
    });
  },

  unsubscribePush(endpoint: string) {
    return request<{ ok: boolean; removed: boolean }>('/push/unsubscribe', {
      method: 'POST',
      body: JSON.stringify({ endpoint })
    });
  },

  sendTestPush() {
    return request<{ ok: boolean; sent: number }>('/push/test', {
      method: 'POST'
    });
  },

  getRelationships() {
    return request<{ relationships: RelationshipRecord[] }>('/users/me/relationships');
  },

  sendFriendRequest(payload: { userId?: string; username?: string }) {
    return request<{ ok: boolean; autoAccepted: boolean; relationship: RelationshipRecord | null }>(
      '/users/me/friends/request',
      { method: 'POST', body: JSON.stringify(payload) }
    );
  },

  acceptFriendRequest(userId: string) {
    return request<{ ok: boolean; relationship: RelationshipRecord | null }>(
      `/users/me/friends/${encodeURIComponent(userId)}/accept`,
      { method: 'POST' }
    );
  },

  removeRelationship(userId: string) {
    return request<{ ok: boolean }>(`/users/me/friends/${encodeURIComponent(userId)}`, {
      method: 'DELETE'
    });
  },

  blockUser(userId: string) {
    return request<{ ok: boolean; relationship: RelationshipRecord | null }>(
      `/users/me/blocks/${encodeURIComponent(userId)}`,
      { method: 'POST' }
    );
  },

  unblockUser(userId: string) {
    return request<{ ok: boolean }>(`/users/me/blocks/${encodeURIComponent(userId)}`, {
      method: 'DELETE'
    });
  }
};
