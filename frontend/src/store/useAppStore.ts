import { create } from 'zustand';
import { api, clearStoredToken, getStoredToken, setStoredToken } from '../lib/api';
import type {
  ChannelPermissionKey,
  ChannelPermissionOverride,
  DmChannel,
  FavoriteGif,
  MessageAttachment,
  MessageCallInfo,
  MessageEmbed,
  MessageForwardedFrom,
  MessagePoll,
  MessageSystemInfo,
  Permission,
  RelationshipRecord,
  ServerFull,
  UserPublic,
  UserStatus
} from '../lib/api';
import { applyClientTheme } from '../lib/themes';
import { playDeafenSound, playMuteSound } from '../lib/sound';

const APPEARANCE_KEY = 'discovod_appearance';
const AUDIO_KEY = 'discovod_audio';
const UX_KEY = 'discovod_ux';
const FOLDERS_KEY = 'discovod_server_folders';
const DESKTOP_PREFS_KEY = 'discovod_desktop_prefs';

export interface UserActivity {
  name: string;
  type?: 'playing' | 'listening';
  startedAt: number;
}

export interface KeybindConfig {
  toggleMute: string;
  toggleDeafen: string;
  quickSwitcher: string;
  toggleStreamerMode: string;
}

export const DEFAULT_KEYBINDS: KeybindConfig = {
  toggleMute: 'Ctrl+Shift+M',
  toggleDeafen: 'Ctrl+Shift+D',
  quickSwitcher: 'Ctrl+K',
  toggleStreamerMode: 'Ctrl+Shift+S'
};

const KEYBINDS_KEY = 'discovod_keybinds';
const STREAMER_MODE_KEY = 'discovod_streamer_mode';
const STREAMER_AUTO_KEY = 'discovod_streamer_auto';
const SIDEBAR_WIDTH_KEY = 'discovod_channels_sidebar_w';

function loadKeybinds(): KeybindConfig {
  try {
    const raw = localStorage.getItem(KEYBINDS_KEY);
    if (!raw) return { ...DEFAULT_KEYBINDS };
    const parsed = JSON.parse(raw);
    return {
      toggleMute: typeof parsed.toggleMute === 'string' ? parsed.toggleMute : DEFAULT_KEYBINDS.toggleMute,
      toggleDeafen: typeof parsed.toggleDeafen === 'string' ? parsed.toggleDeafen : DEFAULT_KEYBINDS.toggleDeafen,
      quickSwitcher: typeof parsed.quickSwitcher === 'string' ? parsed.quickSwitcher : DEFAULT_KEYBINDS.quickSwitcher,
      toggleStreamerMode:
        typeof parsed.toggleStreamerMode === 'string'
          ? parsed.toggleStreamerMode
          : DEFAULT_KEYBINDS.toggleStreamerMode
    };
  } catch {
    return { ...DEFAULT_KEYBINDS };
  }
}

function loadSidebarWidth(): number {
  try {
    const n = Number(localStorage.getItem(SIDEBAR_WIDTH_KEY));
    if (Number.isFinite(n) && n >= 220 && n <= 380) return Math.round(n);
  } catch {
    // ignore
  }
  return 240;
}

export interface ServerFolder {
  id: string;
  name: string;
  color: string;
  serverIds: string[];
  collapsed: boolean;
}

export interface DesktopPrefs {
  shareGameActivity: boolean;
  closeToTray: boolean;
  customGames: Array<{ exe: string; name: string }>;
}

function loadServerFolders(): ServerFolder[] {
  try {
    const raw = localStorage.getItem(FOLDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveServerFolders(folders: ServerFolder[], syncRemote = true) {
  try {
    localStorage.setItem(FOLDERS_KEY, JSON.stringify(folders));
  } catch {
    // ignore
  }
  if (syncRemote) {
    api.updateProfile({ serverFolders: folders }).catch(() => {});
  }
}

const DRAFTS_KEY = 'discovod_drafts';
function loadDrafts(): Record<string, string> {
  try {
    const raw = localStorage.getItem(DRAFTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}
function saveDrafts(drafts: Record<string, string>) {
  try {
    localStorage.setItem(DRAFTS_KEY, JSON.stringify(drafts));
  } catch {
    // ignore
  }
}

function loadDesktopPrefs(): DesktopPrefs {
  try {
    const raw = localStorage.getItem(DESKTOP_PREFS_KEY);
    if (!raw) return { shareGameActivity: true, closeToTray: true, customGames: [] };
    const parsed = JSON.parse(raw);
    return {
      shareGameActivity: parsed?.shareGameActivity !== false,
      closeToTray: parsed?.closeToTray !== false,
      customGames: Array.isArray(parsed?.customGames) ? parsed.customGames : []
    };
  } catch {
    return { shareGameActivity: true, closeToTray: true, customGames: [] };
  }
}

function saveDesktopPrefs(prefs: DesktopPrefs) {
  try {
    localStorage.setItem(DESKTOP_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

export type NotificationLevel = 'all' | 'mentions' | 'none';

interface UxPrefs {
  showMembersSidebar: boolean;
  mutedChannels: Record<string, boolean>;
  mutedServers: Record<string, boolean>;
  channelNotifLevel: Record<string, NotificationLevel>;
  channelMutedUntil: Record<string, number>;
}

function loadUxPrefs(): UxPrefs {
  try {
    const raw = localStorage.getItem(UX_KEY);
    if (!raw) {
      return {
        showMembersSidebar: true,
        mutedChannels: {},
        mutedServers: {},
        channelNotifLevel: {},
        channelMutedUntil: {}
      };
    }
    const parsed = JSON.parse(raw);
    return {
      showMembersSidebar: parsed?.showMembersSidebar !== false,
      mutedChannels: parsed?.mutedChannels && typeof parsed.mutedChannels === 'object' ? parsed.mutedChannels : {},
      mutedServers: parsed?.mutedServers && typeof parsed.mutedServers === 'object' ? parsed.mutedServers : {},
      channelNotifLevel:
        parsed?.channelNotifLevel && typeof parsed.channelNotifLevel === 'object' ? parsed.channelNotifLevel : {},
      channelMutedUntil:
        parsed?.channelMutedUntil && typeof parsed.channelMutedUntil === 'object' ? parsed.channelMutedUntil : {}
    };
  } catch {
    return {
      showMembersSidebar: true,
      mutedChannels: {},
      mutedServers: {},
      channelNotifLevel: {},
      channelMutedUntil: {}
    };
  }
}

function saveUxPrefs(prefs: UxPrefs) {
  try {
    localStorage.setItem(UX_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

export interface VoiceParticipant {
  userId: string;
  channelId: string;
  muted: boolean;
  deafened: boolean;
  camera: boolean;
  screen: boolean;
  serverMuted?: boolean;
  serverDeafened?: boolean;
  stageSpeaker?: boolean;
  handRaised?: boolean;
}

export interface WatchTogetherState {
  channelId: string;
  videoId: string;
  title?: string;
  playing: boolean;
  positionSec: number;
  updatedAt: number;
  hostUserId: string;
  hostName: string;
}

export interface IncomingCall {
  dmId: string;
  fromUserId: string;
  fromName: string;
  fromAvatarUrl: string | null;
  withVideo: boolean;
  dmName: string | null;
  isGroup: boolean;
}

export interface AudioSettings {
  inputDeviceId: string;
  outputDeviceId: string;
  inputVolume: number;
  outputVolume: number;
  inputMode: 'vad' | 'ptt';
  vadThreshold: number;
  pttKey: string;
  soundboardVolume: number;
  noiseSuppression: boolean;
  echoCancellation: boolean;
  autoGainControl: boolean;
}

const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  inputDeviceId: 'default',
  outputDeviceId: 'default',
  inputVolume: 100,
  outputVolume: 100,
  inputMode: 'vad',
  vadThreshold: 20,
  pttKey: 'Space',
  soundboardVolume: 70,
  noiseSuppression: true,
  echoCancellation: true,
  autoGainControl: true
};

const USER_VOLUMES_KEY = 'discovod_user_volumes';
const LOCAL_MUTED_KEY = 'discovod_local_muted_users';

function loadUserVolumes(): Record<string, number> {
  try {
    const raw = localStorage.getItem(USER_VOLUMES_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveUserVolumes(vols: Record<string, number>) {
  try {
    localStorage.setItem(USER_VOLUMES_KEY, JSON.stringify(vols));
  } catch {
    // ignore
  }
}

function loadLocalMutedUsers(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(LOCAL_MUTED_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveLocalMutedUsers(muted: Record<string, boolean>) {
  try {
    localStorage.setItem(LOCAL_MUTED_KEY, JSON.stringify(muted));
  } catch {
    // ignore
  }
}

function loadAudioSettings(): AudioSettings {
  try {
    const raw = localStorage.getItem(AUDIO_KEY);
    if (!raw) return DEFAULT_AUDIO_SETTINGS;
    return { ...DEFAULT_AUDIO_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_AUDIO_SETTINGS;
  }
}

function saveAudioSettings(settings: AudioSettings) {
  try {
    localStorage.setItem(AUDIO_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}

export type AppTheme = 'ash' | 'onyx';

interface AppearanceSettings {
  fontSize: number;
  compactMode: boolean;
  theme: AppTheme;
}

function applyTheme(theme: AppTheme) {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = theme;
  }
}

function loadAppearance(): AppearanceSettings {
  try {
    const raw = localStorage.getItem(APPEARANCE_KEY);
    if (!raw) return { fontSize: 15, compactMode: false, theme: 'ash' };
    const parsed = JSON.parse(raw);
    const fontSize = [14, 15, 16, 18].includes(parsed?.fontSize) ? parsed.fontSize : 15;
    const compactMode = Boolean(parsed?.compactMode);
    const theme: AppTheme = parsed?.theme === 'onyx' ? 'onyx' : 'ash';
    return { fontSize, compactMode, theme };
  } catch {
    return { fontSize: 15, compactMode: false, theme: 'ash' };
  }
}

function saveAppearance(settings: AppearanceSettings) {
  try {
    localStorage.setItem(APPEARANCE_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage errors
  }
}

export function hasServerPermission(
  server: ServerFull | undefined | null,
  userId: string | undefined | null,
  perm: Permission
): boolean {
  if (!server || !userId) return false;
  if (server.ownerId === userId) return true;
  const member = server.members.find((m) => m.userId === userId);
  if (!member) return false;
  const memberRoleSet = new Set(member.roleIds);
  for (const role of server.roles) {
    if (!memberRoleSet.has(role.id)) continue;
    if (role.permissions.includes('ADMINISTRATOR') || role.permissions.includes(perm)) {
      return true;
    }
  }
  return false;
}

function pickDefaultChannelId(server: ServerFull | undefined): string | null {
  if (!server || server.channels.length === 0) return null;
  const firstText = server.channels.find((c) => c.type === 'text');
  return (firstText || server.channels[0]).id;
}

export interface MessageReaction {
  emoji: string;
  userIds: string[];
}

export interface Message {
  id: string;
  channelId?: string;
  type?: 'message' | 'divider';
  date?: string;
  authorId?: string;
  author?: {
    id?: string;
    name: string;
    avatarUrl?: string;
    color?: string;
  };
  content?: string;
  timestamp?: string;
  createdAt?: number;
  isGroupStart?: boolean;
  editedAt?: number | null;
  replyToId?: string | null;
  pinned?: boolean;
  reactions?: MessageReaction[];
  attachments?: MessageAttachment[];
  embeds?: MessageEmbed[];
  poll?: MessagePoll | null;
  callInfo?: MessageCallInfo | null;
  systemInfo?: MessageSystemInfo | null;
  forwardedFrom?: MessageForwardedFrom | null;
}

function computeUnreadDivider(
  state: {
    messagesByChannel: Record<string, Message[]>;
    readStates: Record<string, number>;
    currentUser: UserPublic | null;
  },
  channelId: string
): number {
  const prevRead = state.readStates[channelId] || 0;
  if (prevRead <= 0) return 0;
  const msgs = state.messagesByChannel[channelId] || [];
  const hasUnread = msgs.some(
    (m) =>
      m.type !== 'divider' &&
      (m.createdAt || 0) > prevRead &&
      (!m.authorId || m.authorId !== state.currentUser?.id)
  );
  return hasUnread ? prevRead : 0;
}

export interface TypingEntry {
  userId: string;
  displayName: string;
  expiresAt: number;
}

export interface SoundboardToast {
  soundName: string;
  emoji: string;
  playedByName: string;
  ts: number;
}

const REMINDERS_KEY = 'discovod_reminders';

export interface MessageReminder {
  id: string;
  messageId: string;
  channelId: string;
  serverId: string | null;
  authorName: string;
  preview: string;
  remindAt: number;
}

function loadReminders(): MessageReminder[] {
  try {
    const raw = localStorage.getItem(REMINDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveReminders(list: MessageReminder[]) {
  try {
    localStorage.setItem(REMINDERS_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}

export interface LightboxItem {
  url: string;
  name: string;
  authorName?: string;
  timestamp?: string;
}

export function hasChannelPermissionClient(
  server: ServerFull | undefined,
  channel: { permissionOverrides?: ChannelPermissionOverride[] } | undefined,
  userId: string | undefined,
  perm: ChannelPermissionKey
): boolean {
  if (!server || !channel || !userId) return true;
  if (hasServerPermission(server, userId, 'ADMINISTRATOR')) return true;
  const overrides = channel.permissionOverrides;
  if (!Array.isArray(overrides) || overrides.length === 0) return true;

  const userOv = overrides.find((o) => o && o.targetType === 'user' && o.targetId === userId);
  if (userOv) {
    if (userOv.allow?.includes(perm)) return true;
    if (userOv.deny?.includes(perm)) return false;
  }

  const member = server.members.find((m) => m.userId === userId);
  if (!member) return false;
  const roleSet = new Set(member.roleIds);
  let roleAllowed = false;
  let roleDenied = false;
  for (const ov of overrides) {
    if (!ov || ov.targetType !== 'role' || !roleSet.has(ov.targetId)) continue;
    if (ov.allow?.includes(perm)) roleAllowed = true;
    if (ov.deny?.includes(perm)) roleDenied = true;
  }
  if (roleAllowed) return true;
  if (roleDenied) return false;
  return true;
}

export function isChannelMutedNow(
  channelId: string,
  state: Pick<AppState, 'mutedChannels' | 'channelMutedUntil' | 'channelNotifLevel'>
): boolean {
  if (state.mutedChannels[channelId]) return true;
  if (state.channelNotifLevel[channelId] === 'none') return true;
  const until = state.channelMutedUntil[channelId];
  return typeof until === 'number' && until > Date.now();
}

export interface ServerSettingsState {
  serverId: string;
  tab?: 'overview' | 'roles' | 'members' | 'bans' | 'audit' | 'invites' | 'emojis' | 'stickers' | 'soundboard';
}

interface AppState {
  token: string | null;
  currentUser: UserPublic | null;
  authLoading: boolean;
  initAuth: () => Promise<void>;
  setAuth: (token: string, user: UserPublic) => void;
  setCurrentUser: (user: UserPublic) => void;
  logout: () => void;

  users: UserPublic[];
  setUsers: (users: UserPublic[]) => void;
  upsertUser: (user: UserPublic) => void;
  updateUserPresence: (userId: string, status: UserStatus) => void;

  servers: ServerFull[];
  setServers: (servers: ServerFull[]) => void;
  upsertServer: (server: ServerFull) => void;
  removeServer: (serverId: string) => void;

  dms: DmChannel[];
  setDms: (dms: DmChannel[]) => void;
  upsertDm: (dm: DmChannel) => void;
  removeDm: (dmId: string) => void;
  activeDmId: string | null;
  setActiveDm: (dmId: string | null) => void;

  fontSize: number;
  compactMode: boolean;
  theme: AppTheme;
  setAppearance: (partial: Partial<AppearanceSettings>) => void;

  activeServerId: string | null;
  activeChannelId: string | null;
  setActiveServer: (id: string) => void;
  setActiveChannel: (id: string) => void;

  isSettingsOpen: boolean;
  setSettingsOpen: (open: boolean) => void;
  settingsInitialTab: string | null;
  openSettingsTab: (tab: string) => void;

  isCreateServerOpen: boolean;
  setCreateServerOpen: (open: boolean) => void;

  isQuickSwitcherOpen: boolean;
  setQuickSwitcherOpen: (open: boolean) => void;

  isHelpModalOpen: boolean;
  setHelpModalOpen: (open: boolean) => void;

  showMembersSidebar: boolean;
  toggleMembersSidebar: () => void;

  mobileNavOpen: boolean;
  setMobileNavOpen: (open: boolean) => void;
  mobileMembersOpen: boolean;
  setMobileMembersOpen: (open: boolean) => void;
  mobileTab: 'home' | 'notifications' | 'you';
  setMobileTab: (tab: 'home' | 'notifications' | 'you') => void;

  mutedChannels: Record<string, boolean>;
  mutedServers: Record<string, boolean>;
  channelNotifLevel: Record<string, NotificationLevel>;
  channelMutedUntil: Record<string, number>;
  toggleMuteChannel: (channelId: string) => void;
  toggleMuteServer: (serverId: string) => void;
  setChannelNotifLevel: (channelId: string, level: NotificationLevel) => void;
  muteChannelFor: (channelId: string, durationMs: number | 'forever' | 0) => void;

  serverSettings: ServerSettingsState | null;
  setServerSettings: (settings: ServerSettingsState | null) => void;

  userPopout: { rect: DOMRect; member: any; position?: 'right' | 'left' | 'top'; isSelf?: boolean } | null;
  setUserPopout: (popout: { rect: DOMRect; member: any; position?: 'right' | 'left' | 'top'; isSelf?: boolean } | null) => void;
  profileModalUserId: string | null;
  profileModalInitialTab: 'about' | 'servers';
  setProfileModalUserId: (userId: string | null, tab?: 'about' | 'servers') => void;

  lightbox: { items: LightboxItem[]; index: number } | null;
  openLightbox: (items: LightboxItem[], index: number) => void;
  closeLightbox: () => void;
  setLightboxIndex: (index: number) => void;

  userActivities: Record<string, UserActivity>;
  setUserActivities: (activities: Record<string, UserActivity>) => void;
  setUserActivity: (userId: string, activity: UserActivity | null) => void;

  serverFolders: ServerFolder[];
  createServerFolder: (serverId: string, name?: string, color?: string, extraServerIds?: string[]) => void;
  addServerToFolder: (folderId: string, serverId: string) => void;
  removeServerFromFolder: (serverId: string) => void;
  toggleServerFolder: (folderId: string) => void;
  updateServerFolder: (folderId: string, partial: Partial<Pick<ServerFolder, 'name' | 'color'>>) => void;
  deleteServerFolder: (folderId: string) => void;

  draftsByChannel: Record<string, string>;
  setChannelDraft: (channelId: string, text: string) => void;

  voiceReactions: Record<string, { emoji: string; ts: number }>;
  setVoiceReaction: (userId: string, emoji: string, ts: number) => void;

  watchTogetherByChannel: Record<string, WatchTogetherState>;
  setWatchTogetherStates: (states: Record<string, WatchTogetherState>) => void;
  setWatchTogetherState: (channelId: string, state: WatchTogetherState | null) => void;

  desktopPrefs: DesktopPrefs;
  setDesktopPrefs: (partial: Partial<DesktopPrefs>) => void;

  streamerMode: boolean;
  streamerAutoDetect: boolean;
  setStreamerMode: (enabled: boolean) => void;
  setStreamerAutoDetect: (enabled: boolean) => void;

  keybinds: KeybindConfig;
  setKeybind: (action: keyof KeybindConfig, combo: string) => void;
  resetKeybinds: () => void;

  channelsSidebarWidth: number;
  setChannelsSidebarWidth: (width: number) => void;

  isMuted: boolean;
  isDeafened: boolean;
  toggleMute: () => void;
  toggleDeafen: () => void;

  isConnected: boolean;
  setIsConnected: (connected: boolean) => void;

  messagesByChannel: Record<string, Message[]>;
  setInitialMessages: (messagesByChannel: Record<string, Message[]>) => void;
  prependMessages: (channelId: string, older: Message[], hasMore: boolean) => void;
  hasMoreByChannel: Record<string, boolean>;
  addMessage: (channelId: string, content: string, replyToId?: string | null, attachments?: MessageAttachment[]) => void;
  addMessageFromServer: (channelId: string, message: Message) => void;
  updateMessageFromServer: (channelId: string, message: Message) => void;
  deleteMessage: (channelId: string, messageId: string) => void;
  deleteMessagesBulk: (channelId: string, messageIds: string[]) => void;

  reminders: MessageReminder[];
  addReminder: (r: Omit<MessageReminder, 'id'>) => void;
  removeReminder: (id: string) => void;
  activeReminderToast: MessageReminder | null;
  setActiveReminderToast: (r: MessageReminder | null) => void;

  systemToast: { message: string; kind: 'error' | 'info' } | null;
  showSystemToast: (message: string, kind?: 'error' | 'info') => void;
  clearSystemToast: () => void;

  readStates: Record<string, number>;
  setReadStates: (readStates: Record<string, number>) => void;
  markChannelAsRead: (channelId: string, atTimestamp?: number) => void;
  markChannelUnreadFrom: (channelId: string, createdAt: number) => void;
  unreadDividerAt: Record<string, number>;
  clearUnreadDivider: (channelId: string) => void;

  uiScale: number;
  setUiScale: (scale: number) => void;

  favoriteGifs: FavoriteGif[];
  setFavoriteGifs: (gifs: FavoriteGif[]) => void;
  toggleFavoriteGif: (gif: { url: string; previewUrl?: string; title?: string }) => Promise<void>;

  bookmarkedIds: Record<string, boolean>;
  setBookmarkedIds: (ids: string[]) => void;
  toggleBookmark: (messageId: string) => Promise<void>;

  slowmodeUntil: Record<string, number>;
  setSlowmodeCooldown: (channelId: string, seconds: number) => void;
  rejectSlowmode: (channelId: string, retryAfterSec: number) => void;

  typingByChannel: Record<string, TypingEntry[]>;
  addTypingUser: (channelId: string, userId: string, displayName: string) => void;
  pruneTypingUsers: () => void;

  voiceStates: Record<string, VoiceParticipant[]>;
  setVoiceStates: (voiceStates: Record<string, VoiceParticipant[]>) => void;
  activeVoiceChannelId: string | null;
  setActiveVoiceChannelId: (channelId: string | null) => void;
  voiceChatChannelId: string | null;
  setVoiceChatChannelId: (channelId: string | null) => void;
  watchedStreamUserId: string | null;
  setWatchedStreamUserId: (userId: string | null) => void;
  voicePingMs: number | null;
  setVoicePingMs: (ms: number | null) => void;
  incomingCall: IncomingCall | null;
  setIncomingCall: (call: IncomingCall | null) => void;
  soundboardToast: SoundboardToast | null;
  setSoundboardToast: (toast: SoundboardToast | null) => void;
  speakingUserIds: Record<string, boolean>;
  setUserSpeaking: (userId: string, speaking: boolean) => void;
  userVolumes: Record<string, number>;
  setUserVolume: (userId: string, volume: number) => void;
  localMutedUserIds: Record<string, boolean>;
  toggleLocalMuteUser: (userId: string) => void;
  streamVolumes: Record<string, number>;
  setStreamVolume: (userId: string, volume: number) => void;
  audioSettings: AudioSettings;
  setAudioSettings: (partial: Partial<AudioSettings>) => void;
  relationships: Record<string, RelationshipRecord>;
  setRelationships: (list: RelationshipRecord[]) => void;
  setRelationship: (userId: string, rel: RelationshipRecord | null) => void;

  isCameraOn: boolean;
  isScreenSharing: boolean;
  mediaVersion: number;
  setLocalMediaState: (partial: Partial<{ isCameraOn: boolean; isScreenSharing: boolean }>) => void;
  bumpMediaVersion: () => void;
}

const initialAppearance = loadAppearance();
applyTheme(initialAppearance.theme);
const initialAudio = loadAudioSettings();
const initialUx = loadUxPrefs();

export const useAppStore = create<AppState>((set) => ({
  token: getStoredToken(),
  currentUser: null,
  authLoading: true,

  initAuth: async () => {
    const token = getStoredToken();
    if (!token) {
      set({ token: null, currentUser: null, authLoading: false });
      return;
    }

    try {
      const { user } = await api.getMe();
      if (user.clientTheme) {
        applyClientTheme(user.clientTheme, user.clientThemeColor1, user.clientThemeColor2, user.clientThemeAngle);
      }
      const syncedFolders = Array.isArray(user.serverFolders) && user.serverFolders.length > 0
        ? user.serverFolders.map((f) => ({ ...f, collapsed: Boolean(f.collapsed) }))
        : undefined;
      if (syncedFolders) saveServerFolders(syncedFolders, false);
      set({
        token,
        currentUser: user,
        authLoading: false,
        ...(syncedFolders ? { serverFolders: syncedFolders } : {})
      });
      api
        .getRelationships()
        .then((res) => {
          const map: Record<string, RelationshipRecord> = {};
          for (const r of res.relationships || []) map[r.userId] = r;
          set({ relationships: map });
        })
        .catch(() => {});
    } catch {
      clearStoredToken();
      set({ token: null, currentUser: null, authLoading: false });
    }
  },

  setAuth: (token, user) => {
    setStoredToken(token);
    if (user.clientTheme) {
      applyClientTheme(user.clientTheme, user.clientThemeColor1, user.clientThemeColor2, user.clientThemeAngle);
    }
    const syncedFolders = Array.isArray(user.serverFolders) && user.serverFolders.length > 0
      ? user.serverFolders.map((f) => ({ ...f, collapsed: Boolean(f.collapsed) }))
      : undefined;
    if (syncedFolders) saveServerFolders(syncedFolders, false);
    set({
      token,
      currentUser: user,
      authLoading: false,
      ...(syncedFolders ? { serverFolders: syncedFolders } : {})
    });
    api
      .getRelationships()
      .then((res) => {
        const map: Record<string, RelationshipRecord> = {};
        for (const r of res.relationships || []) map[r.userId] = r;
        set({ relationships: map });
      })
      .catch(() => {});
  },

  setCurrentUser: (user) =>
    set((state) => {
      const exists = state.users.some((u) => u.id === user.id);
      const nextUsers = exists
        ? state.users.map((u) =>
            u.id === user.id
              ? { ...user, status: user.status === 'invisible' ? 'offline' : user.status }
              : u
          )
        : [...state.users, { ...user, status: user.status === 'invisible' ? 'offline' : user.status }];

      const nextMessages = updateAuthorInMessages(state.messagesByChannel, user);
      const mergedUser: UserPublic = {
        ...user,
        totpEnabled: user.totpEnabled ?? state.currentUser?.totpEnabled,
        backupCodesRemaining: user.backupCodesRemaining ?? state.currentUser?.backupCodesRemaining
      };
      if (mergedUser.clientTheme) {
        applyClientTheme(
          mergedUser.clientTheme,
          mergedUser.clientThemeColor1,
          mergedUser.clientThemeColor2,
          mergedUser.clientThemeAngle
        );
      }
      const nextFolders = Array.isArray(mergedUser.serverFolders)
        ? mergedUser.serverFolders.map((f) => ({ ...f, collapsed: Boolean(f.collapsed) }))
        : state.serverFolders;
      if (Array.isArray(mergedUser.serverFolders)) {
        saveServerFolders(nextFolders, false);
      }
      return {
        currentUser: mergedUser,
        serverFolders: nextFolders,
        users: nextUsers,
        messagesByChannel: nextMessages
      };
    }),

  logout: () => {
    clearStoredToken();
    set({
      token: null,
      currentUser: null,
      users: [],
      servers: [],
      dms: [],
      activeDmId: null,
      authLoading: false,
      isConnected: false,
      isSettingsOpen: false,
      isCreateServerOpen: false,
      serverSettings: null,
      userPopout: null,
      profileModalUserId: null,
      voiceChatChannelId: null,
      watchedStreamUserId: null,
      unreadDividerAt: {},
      favoriteGifs: []
    });
  },

  users: [],
  setUsers: (users) => set({ users }),

  upsertUser: (user) =>
    set((state) => {
      const exists = state.users.some((u) => u.id === user.id);
      const nextUsers = exists
        ? state.users.map((u) => (u.id === user.id ? user : u))
        : [...state.users, user];

      let nextCurrentUser = state.currentUser;
      if (state.currentUser && state.currentUser.id === user.id) {
        const preservedStatus =
          state.currentUser.status === 'invisible' && user.status === 'offline'
            ? 'invisible'
            : user.status;
        nextCurrentUser = {
          ...user,
          status: preservedStatus,
          totpEnabled: user.totpEnabled ?? state.currentUser.totpEnabled,
          backupCodesRemaining: user.backupCodesRemaining ?? state.currentUser.backupCodesRemaining
        };
      }

      const nextMessages = updateAuthorInMessages(state.messagesByChannel, user);
      return {
        users: nextUsers,
        currentUser: nextCurrentUser,
        messagesByChannel: nextMessages
      };
    }),

  updateUserPresence: (userId, status) =>
    set((state) => ({
      users: state.users.map((u) => (u.id === userId ? { ...u, status } : u)),
      currentUser:
        state.currentUser && state.currentUser.id === userId
          ? {
              ...state.currentUser,
              status:
                state.currentUser.status === 'invisible' && status === 'offline'
                  ? 'invisible'
                  : status
            }
          : state.currentUser
    })),

  servers: [],
  setServers: (servers) =>
    set((state) => {
      let nextServerId = state.activeServerId;
      let nextChannelId = state.activeChannelId;

      if (nextServerId !== 'home') {
        const current = servers.find((s) => s.id === nextServerId);
        if (!current) {
          const fallback = servers[0];
          nextServerId = fallback ? fallback.id : 'home';
          nextChannelId = pickDefaultChannelId(fallback);
        } else {
          const hasCh = current.channels.some((c) => c.id === nextChannelId);
          if (!hasCh) {
            nextChannelId = pickDefaultChannelId(current);
          }
        }
      }

      return { servers, activeServerId: nextServerId, activeChannelId: nextChannelId };
    }),

  upsertServer: (server) =>
    set((state) => {
      const exists = state.servers.some((s) => s.id === server.id);
      const nextServers = exists
        ? state.servers.map((s) => (s.id === server.id ? server : s))
        : [...state.servers, server];

      let nextChannelId = state.activeChannelId;
      if (state.activeServerId === server.id) {
        const hasCh = server.channels.some((c) => c.id === nextChannelId);
        if (!hasCh) {
          nextChannelId = pickDefaultChannelId(server);
        }
      }

      return { servers: nextServers, activeChannelId: nextChannelId };
    }),

  removeServer: (serverId) =>
    set((state) => {
      const nextServers = state.servers.filter((s) => s.id !== serverId);
      let nextServerId = state.activeServerId;
      let nextChannelId = state.activeChannelId;
      let nextServerSettings = state.serverSettings;

      if (state.activeServerId === serverId) {
        const fallback = nextServers[0];
        nextServerId = fallback ? fallback.id : 'home';
        nextChannelId = pickDefaultChannelId(fallback);
      }
      if (state.serverSettings?.serverId === serverId) {
        nextServerSettings = null;
      }

      return {
        servers: nextServers,
        activeServerId: nextServerId,
        activeChannelId: nextChannelId,
        serverSettings: nextServerSettings
      };
    }),

  dms: [],
  activeDmId: null,
  setDms: (dms) => set({ dms }),
  upsertDm: (dm) =>
    set((state) => {
      const exists = state.dms.some((d) => d.id === dm.id);
      const nextDms = exists ? state.dms.map((d) => (d.id === dm.id ? dm : d)) : [dm, ...state.dms];
      return { dms: nextDms };
    }),
  removeDm: (dmId) =>
    set((state) => ({
      dms: state.dms.filter((d) => d.id !== dmId),
      activeDmId: state.activeDmId === dmId ? null : state.activeDmId,
      activeChannelId: state.activeChannelId === dmId ? null : state.activeChannelId
    })),
  setActiveDm: (dmId) =>
    set((state) => {
      if (dmId) {
        const dividerAt = computeUnreadDivider(state, dmId);
        api.markChannelRead(dmId).catch(() => {});
        return {
          activeServerId: 'home',
          activeDmId: dmId,
          activeChannelId: dmId,
          mobileNavOpen: false,
          unreadDividerAt: { ...state.unreadDividerAt, [dmId]: dividerAt },
          readStates: { ...state.readStates, [dmId]: Date.now() }
        };
      }
      return {
        activeServerId: 'home',
        activeDmId: null,
        activeChannelId: null
      };
    }),

  fontSize: initialAppearance.fontSize,
  compactMode: initialAppearance.compactMode,
  theme: initialAppearance.theme,
  setAppearance: (partial) =>
    set((state) => {
      const next: AppearanceSettings = {
        fontSize: partial.fontSize ?? state.fontSize,
        compactMode: partial.compactMode ?? state.compactMode,
        theme: partial.theme ?? state.theme
      };
      applyTheme(next.theme);
      saveAppearance(next);
      return next;
    }),

  activeServerId: 'home',
  activeChannelId: null,
  isSettingsOpen: false,
  setSettingsOpen: (open) => set({ isSettingsOpen: open, settingsInitialTab: open ? null : null }),
  settingsInitialTab: null,
  openSettingsTab: (tab) => set({ isSettingsOpen: true, settingsInitialTab: tab }),

  isCreateServerOpen: false,
  setCreateServerOpen: (open) => set({ isCreateServerOpen: open }),

  isQuickSwitcherOpen: false,
  setQuickSwitcherOpen: (open) => set({ isQuickSwitcherOpen: open }),

  isHelpModalOpen: false,
  setHelpModalOpen: (open) => set({ isHelpModalOpen: open }),

  showMembersSidebar: initialUx.showMembersSidebar,
  toggleMembersSidebar: () =>
    set((state) => {
      const next = !state.showMembersSidebar;
      saveUxPrefs({
        showMembersSidebar: next,
        mutedChannels: state.mutedChannels,
        mutedServers: state.mutedServers,
        channelNotifLevel: state.channelNotifLevel,
        channelMutedUntil: state.channelMutedUntil
      });
      return { showMembersSidebar: next };
    }),

  mobileNavOpen: false,
  setMobileNavOpen: (open) => set({ mobileNavOpen: open }),
  mobileMembersOpen: false,
  setMobileMembersOpen: (open) => set({ mobileMembersOpen: open }),
  mobileTab: 'home',
  setMobileTab: (tab) => set({ mobileTab: tab, mobileNavOpen: false, mobileMembersOpen: false }),

  mutedChannels: initialUx.mutedChannels,
  mutedServers: initialUx.mutedServers,
  channelNotifLevel: initialUx.channelNotifLevel,
  channelMutedUntil: initialUx.channelMutedUntil,
  toggleMuteChannel: (channelId) =>
    set((state) => {
      const next = { ...state.mutedChannels };
      const nextUntil = { ...state.channelMutedUntil };
      if (next[channelId] || (nextUntil[channelId] && nextUntil[channelId] > Date.now())) {
        delete next[channelId];
        delete nextUntil[channelId];
      } else {
        next[channelId] = true;
      }
      saveUxPrefs({
        showMembersSidebar: state.showMembersSidebar,
        mutedChannels: next,
        mutedServers: state.mutedServers,
        channelNotifLevel: state.channelNotifLevel,
        channelMutedUntil: nextUntil
      });
      return { mutedChannels: next, channelMutedUntil: nextUntil };
    }),
  toggleMuteServer: (serverId) =>
    set((state) => {
      const next = { ...state.mutedServers };
      if (next[serverId]) delete next[serverId];
      else next[serverId] = true;
      saveUxPrefs({
        showMembersSidebar: state.showMembersSidebar,
        mutedChannels: state.mutedChannels,
        mutedServers: next,
        channelNotifLevel: state.channelNotifLevel,
        channelMutedUntil: state.channelMutedUntil
      });
      return { mutedServers: next };
    }),
  setChannelNotifLevel: (channelId, level) =>
    set((state) => {
      const nextLevel = { ...state.channelNotifLevel, [channelId]: level };
      const nextMuted = { ...state.mutedChannels };
      const nextUntil = { ...state.channelMutedUntil };
      if (level === 'none') nextMuted[channelId] = true;
      else {
        delete nextMuted[channelId];
        delete nextUntil[channelId];
      }
      saveUxPrefs({
        showMembersSidebar: state.showMembersSidebar,
        mutedChannels: nextMuted,
        mutedServers: state.mutedServers,
        channelNotifLevel: nextLevel,
        channelMutedUntil: nextUntil
      });
      return { channelNotifLevel: nextLevel, mutedChannels: nextMuted, channelMutedUntil: nextUntil };
    }),
  muteChannelFor: (channelId, durationMs) =>
    set((state) => {
      const nextMuted = { ...state.mutedChannels };
      const nextUntil = { ...state.channelMutedUntil };
      if (durationMs === 0) {
        delete nextMuted[channelId];
        delete nextUntil[channelId];
      } else if (durationMs === 'forever') {
        nextMuted[channelId] = true;
        delete nextUntil[channelId];
      } else {
        delete nextMuted[channelId];
        nextUntil[channelId] = Date.now() + durationMs;
      }
      saveUxPrefs({
        showMembersSidebar: state.showMembersSidebar,
        mutedChannels: nextMuted,
        mutedServers: state.mutedServers,
        channelNotifLevel: state.channelNotifLevel,
        channelMutedUntil: nextUntil
      });
      return { mutedChannels: nextMuted, channelMutedUntil: nextUntil };
    }),

  serverSettings: null,
  setServerSettings: (settings) => set({ serverSettings: settings }),

  lightbox: null,
  openLightbox: (items, index) =>
    set({
      lightbox: items.length > 0 ? { items, index: Math.max(0, Math.min(index, items.length - 1)) } : null
    }),
  closeLightbox: () => set({ lightbox: null }),
  setLightboxIndex: (index) =>
    set((state) => {
      if (!state.lightbox) return {};
      const clamped = Math.max(0, Math.min(index, state.lightbox.items.length - 1));
      return { lightbox: { ...state.lightbox, index: clamped } };
    }),

  userPopout: null,
  setUserPopout: (popout) => set({ userPopout: popout }),
  profileModalUserId: null,
  profileModalInitialTab: 'about',
  setProfileModalUserId: (userId, tab = 'about') =>
    set({ profileModalUserId: userId, profileModalInitialTab: tab }),

  userActivities: {},
  setUserActivities: (activities) => set({ userActivities: activities || {} }),
  setUserActivity: (userId, activity) =>
    set((state) => {
      const next = { ...state.userActivities };
      if (activity) {
        next[userId] = activity;
      } else {
        delete next[userId];
      }
      return { userActivities: next };
    }),

  serverFolders: loadServerFolders(),
  createServerFolder: (serverId, name = 'Папка серверов', color = '#5865F2', extraServerIds = []) =>
    set((state) => {
      const allIds = Array.from(new Set([serverId, ...extraServerIds]));
      const idSet = new Set(allIds);
      const cleaned = state.serverFolders
        .map((f) => ({ ...f, serverIds: f.serverIds.filter((id) => !idSet.has(id)) }))
        .filter((f) => f.serverIds.length > 0);
      const next: ServerFolder[] = [
        ...cleaned,
        {
          id: `folder-${Date.now()}`,
          name,
          color,
          serverIds: allIds,
          collapsed: false
        }
      ];
      saveServerFolders(next);
      return { serverFolders: next };
    }),
  addServerToFolder: (folderId, serverId) =>
    set((state) => {
      const next = state.serverFolders
        .map((f) => {
          const without = f.serverIds.filter((id) => id !== serverId);
          if (f.id === folderId) {
            return { ...f, serverIds: [...without, serverId] };
          }
          return { ...f, serverIds: without };
        })
        .filter((f) => f.serverIds.length > 0);
      saveServerFolders(next);
      return { serverFolders: next };
    }),
  removeServerFromFolder: (serverId) =>
    set((state) => {
      const next = state.serverFolders
        .map((f) => ({ ...f, serverIds: f.serverIds.filter((id) => id !== serverId) }))
        .filter((f) => f.serverIds.length > 0);
      saveServerFolders(next);
      return { serverFolders: next };
    }),
  toggleServerFolder: (folderId) =>
    set((state) => {
      const next = state.serverFolders.map((f) =>
        f.id === folderId ? { ...f, collapsed: !f.collapsed } : f
      );
      saveServerFolders(next);
      return { serverFolders: next };
    }),
  updateServerFolder: (folderId, partial) =>
    set((state) => {
      const next = state.serverFolders.map((f) =>
        f.id === folderId ? { ...f, ...partial } : f
      );
      saveServerFolders(next);
      return { serverFolders: next };
    }),
  deleteServerFolder: (folderId) =>
    set((state) => {
      const next = state.serverFolders.filter((f) => f.id !== folderId);
      saveServerFolders(next);
      return { serverFolders: next };
    }),

  desktopPrefs: loadDesktopPrefs(),
  setDesktopPrefs: (partial) =>
    set((state) => {
      const next = { ...state.desktopPrefs, ...partial };
      saveDesktopPrefs(next);
      return { desktopPrefs: next };
    }),

  streamerMode: (() => {
    try {
      return localStorage.getItem(STREAMER_MODE_KEY) === '1';
    } catch {
      return false;
    }
  })(),
  streamerAutoDetect: (() => {
    try {
      return localStorage.getItem(STREAMER_AUTO_KEY) !== '0';
    } catch {
      return true;
    }
  })(),
  setStreamerMode: (enabled) => {
    try {
      localStorage.setItem(STREAMER_MODE_KEY, enabled ? '1' : '0');
    } catch {
      // ignore
    }
    set({ streamerMode: enabled });
  },
  setStreamerAutoDetect: (enabled) => {
    try {
      localStorage.setItem(STREAMER_AUTO_KEY, enabled ? '1' : '0');
    } catch {
      // ignore
    }
    set({ streamerAutoDetect: enabled });
  },

  keybinds: loadKeybinds(),
  setKeybind: (action, combo) =>
    set((state) => {
      const next = { ...state.keybinds, [action]: combo };
      try {
        localStorage.setItem(KEYBINDS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return { keybinds: next };
    }),
  resetKeybinds: () => {
    const next = { ...DEFAULT_KEYBINDS };
    try {
      localStorage.setItem(KEYBINDS_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    set({ keybinds: next });
  },

  channelsSidebarWidth: loadSidebarWidth(),
  setChannelsSidebarWidth: (width) => {
    const clamped = Math.max(220, Math.min(380, Math.round(width)));
    try {
      localStorage.setItem(SIDEBAR_WIDTH_KEY, String(clamped));
    } catch {
      // ignore
    }
    set({ channelsSidebarWidth: clamped });
  },

  isMuted: false,
  isDeafened: false,
  toggleMute: () =>
    set((state) => {
      if (state.isDeafened) {
        playMuteSound(false);
        return { isDeafened: false, isMuted: false };
      }
      const nextMuted = !state.isMuted;
      playMuteSound(nextMuted);
      return { isMuted: nextMuted };
    }),
  toggleDeafen: () =>
    set((state) => {
      const newDeaf = !state.isDeafened;
      playDeafenSound(newDeaf);
      return { isDeafened: newDeaf, isMuted: newDeaf ? true : state.isMuted };
    }),

  isConnected: false,
  setIsConnected: (connected) => set({ isConnected: connected }),

  setActiveServer: (id) =>
    set((state) => {
      if (id === 'home') {
        return { activeServerId: id, activeDmId: null, activeChannelId: null };
      }
      const target = state.servers.find((s) => s.id === id);
      const nextCh = pickDefaultChannelId(target);
      if (nextCh) {
        const dividerAt = computeUnreadDivider(state, nextCh);
        api.markChannelRead(nextCh).catch(() => {});
        return {
          activeServerId: id,
          activeDmId: null,
          activeChannelId: nextCh,
          unreadDividerAt: { ...state.unreadDividerAt, [nextCh]: dividerAt },
          readStates: { ...state.readStates, [nextCh]: Date.now() }
        };
      }
      return { activeServerId: id, activeDmId: null, activeChannelId: null };
    }),
  setActiveChannel: (id) =>
    set((state) => {
      const dividerAt = computeUnreadDivider(state, id);
      api.markChannelRead(id).catch(() => {});
      return {
        activeChannelId: id,
        mobileNavOpen: false,
        unreadDividerAt: { ...state.unreadDividerAt, [id]: dividerAt },
        readStates: { ...state.readStates, [id]: Date.now() }
      };
    }),

  messagesByChannel: {},
  hasMoreByChannel: {},

  setInitialMessages: (serverMessages) => set((state) => {
    const merged = { ...state.messagesByChannel };
    const nextHasMore = { ...state.hasMoreByChannel };
    for (const [chId, msgs] of Object.entries(serverMessages)) {
      merged[chId] = msgs;
      nextHasMore[chId] = msgs.length >= 100;
    }
    return { messagesByChannel: merged, hasMoreByChannel: nextHasMore };
  }),

  prependMessages: (channelId, older, hasMore) => set((state) => {
    const existing = state.messagesByChannel[channelId] || [];
    const existingIds = new Set(existing.map((m) => m.id));
    const uniqueOlder = older.filter((m) => !existingIds.has(m.id));
    const combined = [...uniqueOlder, ...existing];
    return {
      unreadDividerAt: {
        ...state.unreadDividerAt,
        [channelId]: 0
      },
      messagesByChannel: {
        ...state.messagesByChannel,
        [channelId]: combined
      },
      hasMoreByChannel: {
        ...state.hasMoreByChannel,
        [channelId]: hasMore
      }
    };
  }),

  addMessage: (channelId, content, replyToId = null, attachments = []) => set((state) => {
    const channelMsgs = state.messagesByChannel[channelId] || [];
    const authorName = state.currentUser?.displayName || state.currentUser?.username || 'User';

    const lastMsg = channelMsgs[channelMsgs.length - 1];
    let isGroupStart = true;

    if (!replyToId && lastMsg && lastMsg.type !== 'divider' && lastMsg.author?.name === authorName) {
      isGroupStart = false;
    }

    const now = new Date();
    const nowTs = now.getTime();
    const timeString = `Сегодня, в ${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;

    const newMessage: Message = {
      id: 'local-' + nowTs.toString(),
      channelId,
      authorId: state.currentUser?.id,
      author: {
        id: state.currentUser?.id,
        name: authorName,
        color: '#4ade80',
        avatarUrl: state.currentUser?.avatarUrl || undefined
      },
      content,
      timestamp: timeString,
      createdAt: nowTs,
      isGroupStart,
      replyToId,
      editedAt: null,
      pinned: false,
      reactions: [],
      attachments,
      embeds: []
    };

    return {
      unreadDividerAt: {
        ...state.unreadDividerAt,
        [channelId]: 0
      },
      messagesByChannel: {
        ...state.messagesByChannel,
        [channelId]: [...channelMsgs, newMessage]
      },
      readStates: {
        ...state.readStates,
        [channelId]: nowTs
      }
    };
  }),

  addMessageFromServer: (channelId, message) => set((state) => {
    const channelMsgs = state.messagesByChannel[channelId] || [];

    const existingIndex = channelMsgs.findIndex(
      (m) => m.id === message.id || (m.id.startsWith('local-') && m.content === message.content && m.author?.name === message.author?.name)
    );

    if (existingIndex !== -1) {
      const updated = [...channelMsgs];
      updated[existingIndex] = {
        ...message,
        isGroupStart: updated[existingIndex].isGroupStart
      };
      return {
        messagesByChannel: {
          ...state.messagesByChannel,
          [channelId]: updated
        }
      };
    }

    const lastMsg = channelMsgs[channelMsgs.length - 1];
    const isGroupStart = Boolean(message.replyToId) || !lastMsg || lastMsg.type === 'divider' || lastMsg.author?.name !== message.author?.name;
    const finalMsg = { ...message, isGroupStart };

    return {
      unreadDividerAt: {
        ...state.unreadDividerAt,
        [channelId]: 0
      },
      messagesByChannel: {
        ...state.messagesByChannel,
        [channelId]: [...channelMsgs, finalMsg]
      }
    };
  }),

  updateMessageFromServer: (channelId, message) => set((state) => {
    const channelMsgs = state.messagesByChannel[channelId] || [];
    const idx = channelMsgs.findIndex((m) => m.id === message.id);
    if (idx === -1) return state;
    const updated = [...channelMsgs];
    updated[idx] = {
      ...message,
      isGroupStart: updated[idx].isGroupStart
    };
    return {
      unreadDividerAt: {
        ...state.unreadDividerAt,
        [channelId]: 0
      },
      messagesByChannel: {
        ...state.messagesByChannel,
        [channelId]: updated
      }
    };
  }),

  deleteMessage: (channelId, messageId) => set((state) => {
    const channelMsgs = state.messagesByChannel[channelId] || [];
    return {
      unreadDividerAt: {
        ...state.unreadDividerAt,
        [channelId]: 0
      },
      messagesByChannel: {
        ...state.messagesByChannel,
        [channelId]: channelMsgs.filter((m) => m.id !== messageId)
      }
    };
  }),

  deleteMessagesBulk: (channelId, messageIds) => set((state) => {
    const idSet = new Set(messageIds);
    const channelMsgs = state.messagesByChannel[channelId] || [];
    return {
      messagesByChannel: {
        ...state.messagesByChannel,
        [channelId]: channelMsgs.filter((m) => !idSet.has(m.id))
      }
    };
  }),

  reminders: loadReminders(),
  addReminder: (r) => set((state) => {
    const next = [...state.reminders, { ...r, id: `rem-${Date.now()}-${Math.random().toString(36).slice(2, 7)}` }];
    saveReminders(next);
    return { reminders: next };
  }),
  removeReminder: (id) => set((state) => {
    const next = state.reminders.filter((x) => x.id !== id);
    saveReminders(next);
    return { reminders: next };
  }),
  activeReminderToast: null,
  setActiveReminderToast: (r) => set({ activeReminderToast: r }),

  systemToast: null,
  showSystemToast: (message, kind = 'info') => {
    set({ systemToast: { message, kind } });
    setTimeout(() => {
      if (useAppStore.getState().systemToast?.message === message) {
        set({ systemToast: null });
      }
    }, 4500);
  },
  clearSystemToast: () => set({ systemToast: null }),

  readStates: {},
  setReadStates: (readStates) => set({ readStates }),
  markChannelAsRead: (channelId, atTimestamp) =>
    set((state) => {
      const ts = atTimestamp ?? Date.now();
      api.markChannelRead(channelId, atTimestamp).catch(() => {});
      return {
        readStates: {
          ...state.readStates,
          [channelId]: ts
        }
      };
    }),
  markChannelUnreadFrom: (channelId, createdAt) =>
    set((state) => {
      const ts = Math.max(0, Math.floor(createdAt) - 1);
      api.markChannelRead(channelId, ts).catch(() => {});
      return {
        readStates: {
          ...state.readStates,
          [channelId]: ts
        },
        unreadDividerAt: {
          ...state.unreadDividerAt,
          [channelId]: ts
        }
      };
    }),

  uiScale: (() => {
    try {
      const n = Number(localStorage.getItem('discovod_ui_scale'));
      if (Number.isFinite(n) && n >= 90 && n <= 120) return n;
    } catch {
      // ignore
    }
    return 100;
  })(),
  setUiScale: (scale) => {
    const clamped = Math.max(90, Math.min(120, Math.round(scale / 5) * 5));
    try {
      localStorage.setItem('discovod_ui_scale', String(clamped));
    } catch {
      // ignore
    }
    set({ uiScale: clamped });
  },

  unreadDividerAt: {},
  clearUnreadDivider: (channelId) =>
    set((state) => ({
      unreadDividerAt: { ...state.unreadDividerAt, [channelId]: 0 }
    })),

  favoriteGifs: [],
  setFavoriteGifs: (gifs) => set({ favoriteGifs: gifs }),
  toggleFavoriteGif: async (gif) => {
    const state = useAppStore.getState();
    const exists = state.favoriteGifs.some((f) => f.url === gif.url);
    const prev = state.favoriteGifs;
    if (exists) {
      set({ favoriteGifs: prev.filter((f) => f.url !== gif.url) });
      try {
        await api.removeFavoriteGif(gif.url);
      } catch {
        set({ favoriteGifs: prev });
      }
    } else {
      const optimistic: FavoriteGif = {
        url: gif.url,
        previewUrl: gif.previewUrl || gif.url,
        title: gif.title || '',
        createdAt: Date.now()
      };
      set({ favoriteGifs: [optimistic, ...prev] });
      try {
        const res = await api.addFavoriteGif({
          url: gif.url,
          previewUrl: gif.previewUrl || gif.url,
          title: gif.title || ''
        });
        set({ favoriteGifs: res.favorites });
      } catch {
        set({ favoriteGifs: prev });
      }
    }
  },

  bookmarkedIds: {},
  setBookmarkedIds: (ids) => {
    const map: Record<string, boolean> = {};
    for (const id of ids) map[id] = true;
    set({ bookmarkedIds: map });
  },
  toggleBookmark: async (messageId) => {
    const wasBookmarked = Boolean(useAppStore.getState().bookmarkedIds[messageId]);
    set((state) => {
      const next = { ...state.bookmarkedIds };
      if (wasBookmarked) delete next[messageId];
      else next[messageId] = true;
      return { bookmarkedIds: next };
    });
    try {
      if (wasBookmarked) await api.removeBookmark(messageId);
      else await api.addBookmark(messageId);
    } catch {
      set((state) => {
        const next = { ...state.bookmarkedIds };
        if (wasBookmarked) next[messageId] = true;
        else delete next[messageId];
        return { bookmarkedIds: next };
      });
    }
  },

  slowmodeUntil: {},
  setSlowmodeCooldown: (channelId, seconds) =>
    set((state) => ({
      slowmodeUntil: {
        ...state.slowmodeUntil,
        [channelId]: seconds > 0 ? Date.now() + seconds * 1000 : 0
      }
    })),
  rejectSlowmode: (channelId, retryAfterSec) =>
    set((state) => ({
      slowmodeUntil: {
        ...state.slowmodeUntil,
        [channelId]: Date.now() + retryAfterSec * 1000
      },
      messagesByChannel: {
        ...state.messagesByChannel,
        [channelId]: (state.messagesByChannel[channelId] || []).filter((m) => !String(m.id).startsWith('local-'))
      }
    })),

  typingByChannel: {},
  addTypingUser: (channelId, userId, displayName) =>
    set((state) => {
      const list = (state.typingByChannel[channelId] || []).filter(
        (t) => t.userId !== userId && t.expiresAt > Date.now()
      );
      return {
        typingByChannel: {
          ...state.typingByChannel,
          [channelId]: [...list, { userId, displayName, expiresAt: Date.now() + 4000 }]
        }
      };
    }),
  pruneTypingUsers: () =>
    set((state) => {
      const now = Date.now();
      let changed = false;
      const next: Record<string, TypingEntry[]> = {};
      for (const [chId, list] of Object.entries(state.typingByChannel)) {
        const filtered = list.filter((t) => t.expiresAt > now);
        if (filtered.length !== list.length) changed = true;
        if (filtered.length > 0) next[chId] = filtered;
      }
      return changed ? { typingByChannel: next } : state;
    }),

  voiceStates: {},
  setVoiceStates: (voiceStates) => set({ voiceStates }),
  activeVoiceChannelId: null,
  setActiveVoiceChannelId: (channelId) => set({ activeVoiceChannelId: channelId }),
  voiceChatChannelId: null,
  setVoiceChatChannelId: (channelId) =>
    set((state) => {
      if (channelId) {
        api.markChannelRead(channelId).catch(() => {});
        return {
          voiceChatChannelId: channelId,
          readStates: { ...state.readStates, [channelId]: Date.now() }
        };
      }
      return { voiceChatChannelId: null };
    }),
  watchedStreamUserId: null,
  setWatchedStreamUserId: (userId) => set({ watchedStreamUserId: userId }),
  voicePingMs: null,
  setVoicePingMs: (ms) => set({ voicePingMs: ms }),
  incomingCall: null,
  setIncomingCall: (call) => set({ incomingCall: call }),
  soundboardToast: null,
  setSoundboardToast: (toast) => set({ soundboardToast: toast }),
  speakingUserIds: {},
  setUserSpeaking: (userId, speaking) =>
    set((state) => {
      if (Boolean(state.speakingUserIds[userId]) === speaking) return state;
      return { speakingUserIds: { ...state.speakingUserIds, [userId]: speaking } };
    }),
  userVolumes: loadUserVolumes(),
  setUserVolume: (userId, volume) =>
    set((state) => {
      const next = { ...state.userVolumes, [userId]: Math.max(0, Math.min(200, volume)) };
      saveUserVolumes(next);
      return { userVolumes: next };
    }),
  localMutedUserIds: loadLocalMutedUsers(),
  toggleLocalMuteUser: (userId) =>
    set((state) => {
      const next = { ...state.localMutedUserIds };
      if (next[userId]) delete next[userId];
      else next[userId] = true;
      saveLocalMutedUsers(next);
      return { localMutedUserIds: next };
    }),
  streamVolumes: {},
  setStreamVolume: (userId, volume) =>
    set((state) => ({
      streamVolumes: { ...state.streamVolumes, [userId]: Math.max(0, Math.min(200, volume)) }
    })),
  draftsByChannel: loadDrafts(),
  setChannelDraft: (channelId, text) =>
    set((state) => {
      const next = { ...state.draftsByChannel };
      if (text) next[channelId] = text;
      else delete next[channelId];
      saveDrafts(next);
      return { draftsByChannel: next };
    }),

  voiceReactions: {},
  setVoiceReaction: (userId, emoji, ts) => {
    set((state) => ({
      voiceReactions: { ...state.voiceReactions, [userId]: { emoji, ts } }
    }));
    setTimeout(() => {
      set((state) => {
        if (state.voiceReactions[userId]?.ts !== ts) return state;
        const next = { ...state.voiceReactions };
        delete next[userId];
        return { voiceReactions: next };
      });
    }, 3500);
  },

  watchTogetherByChannel: {},
  setWatchTogetherStates: (states) => set({ watchTogetherByChannel: states }),
  setWatchTogetherState: (channelId, next) =>
    set((state) => {
      const copy = { ...state.watchTogetherByChannel };
      if (next) {
        copy[channelId] = next;
      } else {
        delete copy[channelId];
      }
      return { watchTogetherByChannel: copy };
    }),

  relationships: {},
  setRelationships: (list) => {
    const map: Record<string, RelationshipRecord> = {};
    for (const r of list) map[r.userId] = r;
    set({ relationships: map });
  },
  setRelationship: (userId, rel) =>
    set((state) => {
      const next = { ...state.relationships };
      if (rel) next[userId] = rel;
      else delete next[userId];
      return { relationships: next };
    }),
  audioSettings: initialAudio,
  setAudioSettings: (partial) =>
    set((state) => {
      const next = { ...state.audioSettings, ...partial };
      saveAudioSettings(next);
      return { audioSettings: next };
    }),

  isCameraOn: false,
  isScreenSharing: false,
  mediaVersion: 0,
  setLocalMediaState: (partial) =>
    set((state) => ({
      ...partial,
      mediaVersion: state.mediaVersion + 1
    })),
  bumpMediaVersion: () => set((state) => ({ mediaVersion: state.mediaVersion + 1 }))
}));

function updateAuthorInMessages(
  messagesByChannel: Record<string, Message[]>,
  user: UserPublic
): Record<string, Message[]> {
  let changedAny = false;
  const next: Record<string, Message[]> = {};

  for (const [channelId, msgs] of Object.entries(messagesByChannel)) {
    let channelChanged = false;
    const updatedMsgs = msgs.map((m) => {
      const authorId = m.authorId || m.author?.id;
      if (authorId === user.id && m.author) {
        const nextAvatar = user.avatarUrl || undefined;
        if (m.author.name !== user.displayName || m.author.avatarUrl !== nextAvatar) {
          channelChanged = true;
          return {
            ...m,
            author: {
              ...m.author,
              name: user.displayName,
              avatarUrl: nextAvatar
            }
          };
        }
      }
      return m;
    });

    if (channelChanged) {
      changedAny = true;
      next[channelId] = updatedMsgs;
    } else {
      next[channelId] = msgs;
    }
  }

  return changedAny ? next : messagesByChannel;
}
