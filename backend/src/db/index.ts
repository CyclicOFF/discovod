import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { DB_PATH } from '../config.js';
import type {
  AuditLogEntry,
  BookmarkedMessage,
  BotSlashCommand,
  DmChannel,
  FavoriteGif,
  Message,
  MessageAttachment,
  MessageCallInfo,
  MessageEmbed,
  MessageForwardedFrom,
  MessageReaction,
  MessageRow,
  MessageSystemInfo,
  Permission,
  ForumPost,
  ServerBanPublic,
  ServerAutoModConfig,
  ServerBotPublic,
  ServerBotWithToken,
  ServerCategory,
  ServerChannel,
  ServerEmoji,
  ServerScheduledEvent,
  ServerFull,
  ServerMember,
  ServerOnboardingConfig,
  ServerRole,
  ServerSound,
  ServerSticker,
  ChannelWebhook,
  UserSessionPublic,
  UserSessionRow
} from '../types.js';
import { deriveLegacySessionId } from '../utils/auth.js';

export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA busy_timeout = 5000;');

// Create users table
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    display_name TEXT NOT NULL,
    email TEXT UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    avatar_url TEXT,
    banner_color TEXT NOT NULL DEFAULT '#5865F2',
    banner_url TEXT,
    bio TEXT NOT NULL DEFAULT '',
    pronouns TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'online',
    custom_status TEXT NOT NULL DEFAULT '',
    is_admin INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );
`);

// Migrate existing users table for Stage 16 2FA columns
const userColumns = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
const userColSet = new Set(userColumns.map((col) => col.name));
if (!userColSet.has('totp_secret')) {
  db.exec('ALTER TABLE users ADD COLUMN totp_secret TEXT;');
}
if (!userColSet.has('totp_enabled')) {
  db.exec('ALTER TABLE users ADD COLUMN totp_enabled INTEGER NOT NULL DEFAULT 0;');
}
if (!userColSet.has('totp_backup_codes')) {
  db.exec('ALTER TABLE users ADD COLUMN totp_backup_codes TEXT;');
}
if (!userColSet.has('profile_theme_primary')) {
  db.exec('ALTER TABLE users ADD COLUMN profile_theme_primary TEXT;');
}
if (!userColSet.has('profile_theme_accent')) {
  db.exec('ALTER TABLE users ADD COLUMN profile_theme_accent TEXT;');
}
if (!userColSet.has('profile_tag_emoji')) {
  db.exec('ALTER TABLE users ADD COLUMN profile_tag_emoji TEXT;');
}
if (!userColSet.has('profile_tag_text')) {
  db.exec('ALTER TABLE users ADD COLUMN profile_tag_text TEXT;');
}
if (!userColSet.has('name_effect')) {
  db.exec('ALTER TABLE users ADD COLUMN name_effect TEXT;');
}
if (!userColSet.has('name_color_primary')) {
  db.exec('ALTER TABLE users ADD COLUMN name_color_primary TEXT;');
}
if (!userColSet.has('name_color_secondary')) {
  db.exec('ALTER TABLE users ADD COLUMN name_color_secondary TEXT;');
}
if (!userColSet.has('custom_status_expires_at')) {
  db.exec('ALTER TABLE users ADD COLUMN custom_status_expires_at INTEGER;');
}
if (!userColSet.has('client_theme')) {
  db.exec('ALTER TABLE users ADD COLUMN client_theme TEXT;');
}
if (!userColSet.has('client_theme_color1')) {
  db.exec('ALTER TABLE users ADD COLUMN client_theme_color1 TEXT;');
}
if (!userColSet.has('client_theme_color2')) {
  db.exec('ALTER TABLE users ADD COLUMN client_theme_color2 TEXT;');
}
if (!userColSet.has('client_theme_angle')) {
  db.exec('ALTER TABLE users ADD COLUMN client_theme_angle INTEGER;');
}
if (!userColSet.has('server_folders_json')) {
  db.exec('ALTER TABLE users ADD COLUMN server_folders_json TEXT;');
}
if (!userColSet.has('avatar_decoration')) {
  db.exec('ALTER TABLE users ADD COLUMN avatar_decoration TEXT;');
}
if (!userColSet.has('profile_effect')) {
  db.exec('ALTER TABLE users ADD COLUMN profile_effect TEXT;');
}
if (!userColSet.has('connections_json')) {
  db.exec("ALTER TABLE users ADD COLUMN connections_json TEXT NOT NULL DEFAULT '[]';");
}
if (!userColSet.has('is_bot')) {
  db.exec('ALTER TABLE users ADD COLUMN is_bot INTEGER NOT NULL DEFAULT 0;');
}

// Active user sessions table
db.exec(`
  CREATE TABLE IF NOT EXISTS user_sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    user_agent TEXT NOT NULL DEFAULT '',
    device_label TEXT NOT NULL DEFAULT 'Неизвестное устройство',
    ip_address TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    last_active_at INTEGER NOT NULL,
    revoked_at INTEGER,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_sessions_user ON user_sessions(user_id, last_active_at DESC);
`);

// Create invite_codes table
db.exec(`
  CREATE TABLE IF NOT EXISTS invite_codes (
    code TEXT PRIMARY KEY,
    created_by TEXT,
    max_uses INTEGER,
    uses INTEGER NOT NULL DEFAULT 0,
    expires_at INTEGER,
    grants_admin INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
  );
`);

// Create servers, categories, channels, roles, members, invites, bans
db.exec(`
  CREATE TABLE IF NOT EXISTS servers (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    icon_url TEXT,
    owner_id TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS categories (
    id TEXT PRIMARY KEY,
    server_id TEXT NOT NULL,
    name TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (server_id) REFERENCES servers(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS channels (
    id TEXT PRIMARY KEY,
    server_id TEXT NOT NULL,
    category_id TEXT,
    name TEXT NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('text', 'voice')),
    position INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (server_id) REFERENCES servers(id) ON DELETE CASCADE,
    FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS roles (
    id TEXT PRIMARY KEY,
    server_id TEXT NOT NULL,
    name TEXT NOT NULL,
    color TEXT NOT NULL DEFAULT '#99aab5',
    position INTEGER NOT NULL DEFAULT 0,
    hoist INTEGER NOT NULL DEFAULT 1,
    permissions TEXT NOT NULL DEFAULT '[]',
    FOREIGN KEY (server_id) REFERENCES servers(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS server_members (
    server_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    joined_at INTEGER NOT NULL,
    PRIMARY KEY (server_id, user_id),
    FOREIGN KEY (server_id) REFERENCES servers(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS member_roles (
    server_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    role_id TEXT NOT NULL,
    PRIMARY KEY (server_id, user_id, role_id),
    FOREIGN KEY (server_id) REFERENCES servers(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS server_invites (
    code TEXT PRIMARY KEY,
    server_id TEXT NOT NULL,
    created_by TEXT,
    max_uses INTEGER,
    uses INTEGER NOT NULL DEFAULT 0,
    expires_at INTEGER,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (server_id) REFERENCES servers(id) ON DELETE CASCADE,
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS server_bans (
    server_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    reason TEXT,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (server_id, user_id),
    FOREIGN KEY (server_id) REFERENCES servers(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS app_config (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS push_subscriptions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    endpoint TEXT UNIQUE NOT NULL,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    user_agent TEXT,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS friendships (
    user_id TEXT NOT NULL,
    target_id TEXT NOT NULL,
    status TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, target_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (target_id) REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_friendships_user ON friendships(user_id);
`);

// Migrate existing channels table for Stage 10 (topic, privacy, allowed roles)
const chColumns = db.prepare('PRAGMA table_info(channels)').all() as Array<{ name: string }>;
const chColSet = new Set(chColumns.map((c) => c.name));
if (!chColSet.has('topic')) {
  db.exec("ALTER TABLE channels ADD COLUMN topic TEXT DEFAULT '';");
}
if (!chColSet.has('is_private')) {
  db.exec('ALTER TABLE channels ADD COLUMN is_private INTEGER NOT NULL DEFAULT 0;');
}
if (!chColSet.has('allowed_role_ids')) {
  db.exec("ALTER TABLE channels ADD COLUMN allowed_role_ids TEXT NOT NULL DEFAULT '[]';");
}
if (!chColSet.has('permission_overrides')) {
  db.exec("ALTER TABLE channels ADD COLUMN permission_overrides TEXT NOT NULL DEFAULT '[]';");
}
if (!chColSet.has('is_forum')) {
  db.exec('ALTER TABLE channels ADD COLUMN is_forum INTEGER NOT NULL DEFAULT 0;');
}
if (!chColSet.has('is_stage')) {
  db.exec('ALTER TABLE channels ADD COLUMN is_stage INTEGER NOT NULL DEFAULT 0;');
}
db.exec(`
  CREATE TABLE IF NOT EXISTS server_events (
    id TEXT PRIMARY KEY,
    server_id TEXT NOT NULL,
    creator_id TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    location TEXT NOT NULL DEFAULT '',
    channel_id TEXT,
    starts_at INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'scheduled',
    interested_user_ids TEXT NOT NULL DEFAULT '[]',
    created_at INTEGER NOT NULL,
    FOREIGN KEY (server_id) REFERENCES servers(id) ON DELETE CASCADE
  );
  CREATE TABLE IF NOT EXISTS forum_posts (
    id TEXT PRIMARY KEY,
    channel_id TEXT NOT NULL,
    server_id TEXT NOT NULL,
    author_id TEXT NOT NULL,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    tags TEXT NOT NULL DEFAULT '[]',
    pinned INTEGER NOT NULL DEFAULT 0,
    locked INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    last_activity_at INTEGER NOT NULL,
    FOREIGN KEY (channel_id) REFERENCES channels(id) ON DELETE CASCADE,
    FOREIGN KEY (server_id) REFERENCES servers(id) ON DELETE CASCADE
  );
`);
if (!chColSet.has('slowmode_seconds')) {
  db.exec('ALTER TABLE channels ADD COLUMN slowmode_seconds INTEGER NOT NULL DEFAULT 0;');
}
if (!chColSet.has('user_limit')) {
  db.exec('ALTER TABLE channels ADD COLUMN user_limit INTEGER NOT NULL DEFAULT 0;');
}

const srvColumns = db.prepare('PRAGMA table_info(servers)').all() as Array<{ name: string }>;
const srvColSet = new Set(srvColumns.map((c) => c.name));
if (!srvColSet.has('banner_url')) {
  db.exec('ALTER TABLE servers ADD COLUMN banner_url TEXT;');
}
if (!srvColSet.has('automod_config')) {
  db.exec("ALTER TABLE servers ADD COLUMN automod_config TEXT NOT NULL DEFAULT '{}';");
}
if (!srvColSet.has('onboarding_json')) {
  db.exec("ALTER TABLE servers ADD COLUMN onboarding_json TEXT NOT NULL DEFAULT '{}';");
}

db.exec(`
  CREATE TABLE IF NOT EXISTS server_bots (
    id TEXT PRIMARY KEY,
    server_id TEXT NOT NULL,
    bot_user_id TEXT NOT NULL,
    token TEXT UNIQUE NOT NULL,
    commands_json TEXT NOT NULL DEFAULT '[]',
    created_by TEXT,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (server_id) REFERENCES servers(id) ON DELETE CASCADE,
    FOREIGN KEY (bot_user_id) REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_server_bots_server ON server_bots(server_id);
`);

const smColumns = db.prepare('PRAGMA table_info(server_members)').all() as Array<{ name: string }>;
const smColSet = new Set(smColumns.map((c) => c.name));
if (!smColSet.has('timeout_until')) {
  db.exec('ALTER TABLE server_members ADD COLUMN timeout_until INTEGER;');
}
if (!smColSet.has('onboarding_completed')) {
  db.exec('ALTER TABLE server_members ADD COLUMN onboarding_completed INTEGER NOT NULL DEFAULT 1;');
}
if (!smColSet.has('nickname')) {
  db.exec('ALTER TABLE server_members ADD COLUMN nickname TEXT;');
}
if (!smColSet.has('avatar_url')) {
  db.exec('ALTER TABLE server_members ADD COLUMN avatar_url TEXT;');
}
if (!smColSet.has('banner_url')) {
  db.exec('ALTER TABLE server_members ADD COLUMN banner_url TEXT;');
}
if (!smColSet.has('bio')) {
  db.exec('ALTER TABLE server_members ADD COLUMN bio TEXT;');
}

db.exec(`
  CREATE TABLE IF NOT EXISTS channel_webhooks (
    id TEXT PRIMARY KEY,
    server_id TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    name TEXT NOT NULL,
    avatar_url TEXT,
    token TEXT NOT NULL,
    created_by TEXT,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (server_id) REFERENCES servers(id) ON DELETE CASCADE,
    FOREIGN KEY (channel_id) REFERENCES channels(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_webhooks_server ON channel_webhooks(server_id, created_at DESC);
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    server_id TEXT NOT NULL,
    actor_id TEXT,
    action TEXT NOT NULL,
    target_name TEXT,
    details TEXT,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (server_id) REFERENCES servers(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_audit_server ON audit_logs(server_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS user_bookmarks (
    user_id TEXT NOT NULL,
    message_id TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, message_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_bookmarks_user ON user_bookmarks(user_id, created_at DESC);
`);

// Create messages table
db.exec(`
  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    channel_id TEXT NOT NULL,
    author_id TEXT,
    author_name TEXT NOT NULL,
    author_color TEXT,
    author_avatar TEXT,
    content TEXT NOT NULL,
    timestamp TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    is_group_start INTEGER NOT NULL DEFAULT 1
  );
  CREATE INDEX IF NOT EXISTS idx_messages_channel ON messages(channel_id, created_at);
`);

// Migrate existing messages table if columns are missing
const msgColumns = db.prepare('PRAGMA table_info(messages)').all() as Array<{ name: string }>;
const colSet = new Set(msgColumns.map((col) => col.name));
if (!colSet.has('author_id')) {
  db.exec('ALTER TABLE messages ADD COLUMN author_id TEXT;');
  console.log('[Database] Migrated messages table: added author_id column');
}
if (!colSet.has('edited_at')) {
  db.exec('ALTER TABLE messages ADD COLUMN edited_at INTEGER;');
  console.log('[Database] Migrated messages table: added edited_at column');
}
if (!colSet.has('reply_to_id')) {
  db.exec('ALTER TABLE messages ADD COLUMN reply_to_id TEXT;');
  console.log('[Database] Migrated messages table: added reply_to_id column');
}
if (!colSet.has('pinned')) {
  db.exec('ALTER TABLE messages ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0;');
  console.log('[Database] Migrated messages table: added pinned column');
}
if (!colSet.has('attachments')) {
  db.exec('ALTER TABLE messages ADD COLUMN attachments TEXT;');
  console.log('[Database] Migrated messages table: added attachments column');
}
if (!colSet.has('embeds')) {
  db.exec('ALTER TABLE messages ADD COLUMN embeds TEXT;');
  console.log('[Database] Migrated messages table: added embeds column');
}
if (!colSet.has('poll')) {
  db.exec('ALTER TABLE messages ADD COLUMN poll TEXT;');
  console.log('[Database] Migrated messages table: added poll column');
}
if (!colSet.has('call_info')) {
  db.exec('ALTER TABLE messages ADD COLUMN call_info TEXT;');
  console.log('[Database] Migrated messages table: added call_info column');
}
if (!colSet.has('system_info')) {
  db.exec('ALTER TABLE messages ADD COLUMN system_info TEXT;');
  console.log('[Database] Migrated messages table: added system_info column');
}
if (!colSet.has('forwarded_from')) {
  db.exec('ALTER TABLE messages ADD COLUMN forwarded_from TEXT;');
  console.log('[Database] Migrated messages table: added forwarded_from column');
}

db.exec(`
  CREATE TABLE IF NOT EXISTS user_favorite_gifs (
    user_id TEXT NOT NULL,
    url TEXT NOT NULL,
    preview_url TEXT NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, url),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_fav_gifs_user ON user_favorite_gifs(user_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS user_notes (
    owner_id TEXT NOT NULL,
    target_user_id TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (owner_id, target_user_id),
    FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (target_user_id) REFERENCES users(id) ON DELETE CASCADE
  );
`);

// Custom emojis & stickers tables
db.exec(`
  CREATE TABLE IF NOT EXISTS server_emojis (
    id TEXT PRIMARY KEY,
    server_id TEXT NOT NULL,
    name TEXT NOT NULL,
    image_url TEXT NOT NULL,
    uploaded_by TEXT,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (server_id) REFERENCES servers(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS server_stickers (
    id TEXT PRIMARY KEY,
    server_id TEXT NOT NULL,
    name TEXT NOT NULL,
    image_url TEXT NOT NULL,
    uploaded_by TEXT,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (server_id) REFERENCES servers(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS server_sounds (
    id TEXT PRIMARY KEY,
    server_id TEXT NOT NULL,
    name TEXT NOT NULL,
    emoji TEXT NOT NULL DEFAULT '🔊',
    audio_url TEXT NOT NULL,
    uploaded_by TEXT,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (server_id) REFERENCES servers(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS dm_channels (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL CHECK(type IN ('direct', 'group')),
    name TEXT,
    owner_id TEXT,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS dm_members (
    dm_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    joined_at INTEGER NOT NULL,
    PRIMARY KEY (dm_id, user_id),
    FOREIGN KEY (dm_id) REFERENCES dm_channels(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );
`);

// Reactions & read states tables
db.exec(`
  CREATE TABLE IF NOT EXISTS message_reactions (
    message_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    emoji TEXT NOT NULL,
    PRIMARY KEY (message_id, user_id, emoji)
  );
  CREATE INDEX IF NOT EXISTS idx_reactions_msg ON message_reactions(message_id);

  CREATE TABLE IF NOT EXISTS channel_read_states (
    user_id TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    last_read_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, channel_id)
  );
`);

// Bootstrap admin invite if there are no users and no invites
const userCount = (db.prepare('SELECT COUNT(*) as count FROM users').get() as { count: number }).count;
const inviteCount = (db.prepare('SELECT COUNT(*) as count FROM invite_codes').get() as { count: number }).count;

export const BOOTSTRAP_INVITE_CODE = 'DISCOVOD-ADMIN';

if (userCount === 0 && inviteCount === 0) {
  db.prepare(`
    INSERT INTO invite_codes (code, created_by, max_uses, uses, expires_at, grants_admin, created_at)
    VALUES (?, NULL, 1, 0, NULL, 1, ?)
  `).run(BOOTSTRAP_INVITE_CODE, Date.now());

  console.log('===============================================');
  console.log('🔑 Создан первый админский инвайт-код:');
  console.log(`   ${BOOTSTRAP_INVITE_CODE}`);
  console.log('   Используй его при регистрации первого аккаунта!');
  console.log('===============================================');
}

function parsePermissions(raw: string): Permission[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Permission[]) : [];
  } catch {
    return [];
  }
}

export function isMemberTimedOut(serverId: string, userId: string): number | null {
  const row = db
    .prepare('SELECT timeout_until FROM server_members WHERE server_id = ? AND user_id = ?')
    .get(serverId, userId) as { timeout_until: number | null } | undefined;
  if (!row || !row.timeout_until) return null;
  const until = Number(row.timeout_until);
  return until > Date.now() ? until : null;
}

export function parseAutoModConfig(raw?: string | null): ServerAutoModConfig {
  const defaults: ServerAutoModConfig = {
    enabled: false,
    bannedWords: [],
    blockLinks: false,
    maxMentions: 0,
    action: 'block'
  };
  if (!raw) return defaults;
  try {
    const p = JSON.parse(raw);
    return {
      enabled: Boolean(p?.enabled),
      bannedWords: Array.isArray(p?.bannedWords)
        ? p.bannedWords
            .filter((w: unknown): w is string => typeof w === 'string' && w.trim().length > 0)
            .map((w: string) => w.trim().slice(0, 40))
            .slice(0, 100)
        : [],
      blockLinks: Boolean(p?.blockLinks),
      maxMentions: Number.isFinite(Number(p?.maxMentions))
        ? Math.max(0, Math.min(20, Math.floor(Number(p.maxMentions))))
        : 0,
      action: p?.action === 'timeout' ? 'timeout' : 'block'
    };
  } catch {
    return defaults;
  }
}

export function getServerEvents(serverId: string): ServerScheduledEvent[] {
  const rows = db
    .prepare(
      "SELECT * FROM server_events WHERE server_id = ? AND status != 'ended' ORDER BY starts_at ASC"
    )
    .all(serverId) as Array<{
      id: string;
      server_id: string;
      creator_id: string;
      title: string;
      description: string;
      location: string;
      channel_id: string | null;
      starts_at: number;
      status: 'scheduled' | 'active' | 'ended';
      interested_user_ids: string;
      created_at: number;
    }>;
  return rows.map((r) => ({
    id: r.id,
    serverId: r.server_id,
    creatorId: r.creator_id,
    title: r.title,
    description: r.description || '',
    location: r.location || '',
    channelId: r.channel_id || null,
    startsAt: Number(r.starts_at),
    status: r.status === 'active' || r.status === 'ended' ? r.status : 'scheduled',
    interestedUserIds: safeParseJsonArray<string>(r.interested_user_ids),
    createdAt: Number(r.created_at)
  }));
}

export function getForumPosts(serverId: string, channelId: string): ForumPost[] {
  const rows = db
    .prepare(
      `SELECT fp.*, u.display_name, u.avatar_url,
        (SELECT COUNT(*) FROM messages m WHERE m.channel_id = 'forum:' || fp.id) as reply_count
       FROM forum_posts fp
       LEFT JOIN users u ON u.id = fp.author_id
       WHERE fp.server_id = ? AND fp.channel_id = ?
       ORDER BY fp.pinned DESC, fp.last_activity_at DESC`
    )
    .all(serverId, channelId) as Array<{
      id: string;
      channel_id: string;
      server_id: string;
      author_id: string;
      display_name: string | null;
      avatar_url: string | null;
      title: string;
      content: string;
      tags: string;
      pinned: number;
      locked: number;
      reply_count: number;
      created_at: number;
      last_activity_at: number;
    }>;
  return rows.map((r) => ({
    id: r.id,
    channelId: r.channel_id,
    serverId: r.server_id,
    authorId: r.author_id,
    authorName: r.display_name || 'Пользователь',
    authorAvatar: r.avatar_url || null,
    title: r.title,
    content: r.content,
    tags: safeParseJsonArray<string>(r.tags),
    pinned: Boolean(r.pinned),
    locked: Boolean(r.locked),
    replyCount: Number(r.reply_count || 0),
    createdAt: Number(r.created_at),
    lastActivityAt: Number(r.last_activity_at)
  }));
}

export function createForumPost(opts: {
  serverId: string;
  channelId: string;
  authorId: string;
  title: string;
  content: string;
  tags: string[];
}): ForumPost {
  const id = crypto.randomUUID();
  const now = Date.now();
  db.prepare(
    'INSERT INTO forum_posts (id, channel_id, server_id, author_id, title, content, tags, pinned, locked, created_at, last_activity_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)'
  ).run(id, opts.channelId, opts.serverId, opts.authorId, opts.title, opts.content, JSON.stringify(opts.tags), now, now);
  return getForumPosts(opts.serverId, opts.channelId).find((p) => p.id === id)!;
}

export function getServerAutoModConfig(serverId: string): ServerAutoModConfig {
  const row = db.prepare('SELECT automod_config FROM servers WHERE id = ?').get(serverId) as
    | { automod_config?: string | null }
    | undefined;
  return parseAutoModConfig(row?.automod_config);
}

export function parseOnboardingConfig(raw?: string | null): ServerOnboardingConfig {
  if (!raw) return { enabled: false, welcomeMessage: '', rules: [], selectableRoleIds: [] };
  try {
    const parsed = JSON.parse(raw);
    return {
      enabled: Boolean(parsed?.enabled),
      welcomeMessage: typeof parsed?.welcomeMessage === 'string' ? parsed.welcomeMessage.slice(0, 500) : '',
      rules: Array.isArray(parsed?.rules)
        ? parsed.rules
            .filter((r: any) => typeof r === 'string' && r.trim().length > 0)
            .map((r: string) => r.trim().slice(0, 200))
            .slice(0, 12)
        : [],
      selectableRoleIds: Array.isArray(parsed?.selectableRoleIds)
        ? Array.from(new Set(parsed.selectableRoleIds.filter((id: any) => typeof id === 'string' && id.trim())))
        : []
    };
  } catch {
    return { enabled: false, welcomeMessage: '', rules: [], selectableRoleIds: [] };
  }
}

export function getServerOnboardingConfig(serverId: string): ServerOnboardingConfig {
  const row = db.prepare('SELECT onboarding_json FROM servers WHERE id = ?').get(serverId) as
    | { onboarding_json?: string | null }
    | undefined;
  return parseOnboardingConfig(row?.onboarding_json);
}

export function parseBotCommands(raw?: string | null): BotSlashCommand[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((c: any) => c && typeof c.name === 'string' && c.name.trim())
      .map((c: any) => ({
        name: c.name.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 24),
        description: typeof c.description === 'string' ? c.description.trim().slice(0, 120) : '',
        replyTemplate: typeof c.replyTemplate === 'string' ? c.replyTemplate.trim().slice(0, 500) : ''
      }))
      .filter((c) => c.name.length >= 1)
      .slice(0, 20);
  } catch {
    return [];
  }
}

export function getServerBots(serverId: string, includeToken: true): ServerBotWithToken[];
export function getServerBots(serverId: string, includeToken?: false): ServerBotPublic[];
export function getServerBots(serverId: string, includeToken = false): Array<ServerBotPublic | ServerBotWithToken> {
  const rows = db
    .prepare(
      `SELECT b.id, b.server_id, b.bot_user_id, b.token, b.commands_json, b.created_at,
              u.display_name, u.avatar_url
       FROM server_bots b
       JOIN users u ON u.id = b.bot_user_id
       WHERE b.server_id = ?
       ORDER BY b.created_at ASC`
    )
    .all(serverId) as Array<{
    id: string;
    server_id: string;
    bot_user_id: string;
    token: string;
    commands_json: string;
    created_at: number;
    display_name: string;
    avatar_url: string | null;
  }>;

  return rows.map((r) => {
    const base: ServerBotPublic = {
      id: r.id,
      serverId: r.server_id,
      userId: r.bot_user_id,
      name: r.display_name,
      avatarUrl: r.avatar_url || null,
      commands: parseBotCommands(r.commands_json),
      createdAt: Number(r.created_at)
    };
    return includeToken ? { ...base, token: r.token } : base;
  });
}

export function getServerFull(serverId: string): ServerFull | null {
  const s = db.prepare('SELECT * FROM servers WHERE id = ?').get(serverId) as
    | {
        id: string;
        name: string;
        icon_url: string | null;
        banner_url?: string | null;
        automod_config?: string | null;
        onboarding_json?: string | null;
        owner_id: string;
        created_at: number;
      }
    | undefined;

  if (!s) return null;

  const categories = (
    db.prepare('SELECT * FROM categories WHERE server_id = ? ORDER BY position ASC').all(serverId) as Array<{
      id: string;
      server_id: string;
      name: string;
      position: number;
    }>
  ).map<ServerCategory>((c) => ({
    id: c.id,
    serverId: c.server_id,
    name: c.name,
    position: Number(c.position)
  }));

  const channels = (
    db.prepare('SELECT * FROM channels WHERE server_id = ? ORDER BY position ASC, created_at ASC').all(serverId) as Array<{
      id: string;
      server_id: string;
      category_id: string | null;
      name: string;
      type: 'text' | 'voice';
      position: number;
      topic: string | null;
      is_private: number | null;
      allowed_role_ids: string | null;
      permission_overrides: string | null;
      is_forum?: number | null;
      is_stage?: number | null;
      slowmode_seconds: number | null;
      user_limit: number | null;
      created_at: number;
    }>
  ).map<ServerChannel>((ch) => ({
    id: ch.id,
    serverId: ch.server_id,
    categoryId: ch.category_id,
    name: ch.name,
    type: ch.is_forum ? 'forum' : ch.type,
    position: Number(ch.position),
    topic: ch.topic || '',
    isPrivate: Boolean(ch.is_private),
    allowedRoleIds: safeParseJsonArray<string>(ch.allowed_role_ids),
    permissionOverrides: safeParseJsonArray<any>(ch.permission_overrides),
    isStage: Boolean(ch.is_stage),
    slowmodeSeconds: Number(ch.slowmode_seconds || 0),
    userLimit: Number(ch.user_limit || 0),
    createdAt: Number(ch.created_at)
  }));

  const roles = (
    db.prepare('SELECT * FROM roles WHERE server_id = ? ORDER BY position DESC, name ASC').all(serverId) as Array<{
      id: string;
      server_id: string;
      name: string;
      color: string;
      position: number;
      hoist: number;
      permissions: string;
    }>
  ).map<ServerRole>((r) => ({
    id: r.id,
    serverId: r.server_id,
    name: r.name,
    color: r.color,
    position: Number(r.position),
    hoist: Boolean(r.hoist),
    permissions: parsePermissions(r.permissions)
  }));

  const memberRows = db.prepare('SELECT user_id, joined_at, timeout_until, onboarding_completed, nickname, avatar_url, banner_url, bio FROM server_members WHERE server_id = ? ORDER BY joined_at ASC').all(serverId) as Array<{
    user_id: string;
    joined_at: number;
    timeout_until: number | null;
    onboarding_completed?: number | null;
    nickname: string | null;
    avatar_url: string | null;
    banner_url: string | null;
    bio: string | null;
  }>;

  const memberRoleRows = db.prepare('SELECT user_id, role_id FROM member_roles WHERE server_id = ?').all(serverId) as Array<{
    user_id: string;
    role_id: string;
  }>;

  const roleMap = new Map<string, string[]>();
  for (const mr of memberRoleRows) {
    const arr = roleMap.get(mr.user_id) || [];
    arr.push(mr.role_id);
    roleMap.set(mr.user_id, arr);
  }

  const members: ServerMember[] = memberRows.map((m) => ({
    userId: m.user_id,
    joinedAt: Number(m.joined_at),
    roleIds: roleMap.get(m.user_id) || [],
    timeoutUntil: m.timeout_until && Number(m.timeout_until) > Date.now() ? Number(m.timeout_until) : null,
    onboardingCompleted: m.onboarding_completed !== 0,
    nickname: m.nickname || null,
    avatarUrl: m.avatar_url || null,
    bannerUrl: m.banner_url || null,
    bio: m.bio || null
  }));

  const emojis = (
    db.prepare('SELECT * FROM server_emojis WHERE server_id = ? ORDER BY created_at ASC').all(serverId) as Array<{
      id: string;
      server_id: string;
      name: string;
      image_url: string;
      uploaded_by: string | null;
      created_at: number;
    }>
  ).map<ServerEmoji>((e) => ({
    id: e.id,
    serverId: e.server_id,
    name: e.name,
    imageUrl: e.image_url,
    uploadedBy: e.uploaded_by,
    createdAt: Number(e.created_at)
  }));

  const stickers = (
    db.prepare('SELECT * FROM server_stickers WHERE server_id = ? ORDER BY created_at ASC').all(serverId) as Array<{
      id: string;
      server_id: string;
      name: string;
      image_url: string;
      uploaded_by: string | null;
      created_at: number;
    }>
  ).map<ServerSticker>((st) => ({
    id: st.id,
    serverId: st.server_id,
    name: st.name,
    imageUrl: st.image_url,
    uploadedBy: st.uploaded_by,
    createdAt: Number(st.created_at)
  }));

  const sounds = (
    db.prepare('SELECT * FROM server_sounds WHERE server_id = ? ORDER BY created_at ASC').all(serverId) as Array<{
      id: string;
      server_id: string;
      name: string;
      emoji: string;
      audio_url: string;
      uploaded_by: string | null;
      created_at: number;
    }>
  ).map<ServerSound>((sn) => ({
    id: sn.id,
    serverId: sn.server_id,
    name: sn.name,
    emoji: sn.emoji,
    audioUrl: sn.audio_url,
    uploadedBy: sn.uploaded_by,
    createdAt: Number(sn.created_at)
  }));

  return {
    id: s.id,
    name: s.name,
    iconUrl: s.icon_url,
    bannerUrl: s.banner_url || null,
    ownerId: s.owner_id,
    autoMod: parseAutoModConfig(s.automod_config),
    onboarding: parseOnboardingConfig(s.onboarding_json),
    bots: getServerBots(s.id, false),
    events: getServerEvents(s.id),
    createdAt: Number(s.created_at),
    categories,
    channels,
    roles,
    members,
    emojis,
    stickers,
    sounds
  };
}

export function canUserAccessChannel(server: ServerFull, userId: string, channel: ServerChannel): boolean {
  if (!channel.isPrivate) return true;
  if (server.ownerId === userId) return true;
  const member = server.members.find((m) => m.userId === userId);
  if (!member) return false;
  const memberRoleSet = new Set(member.roleIds);
  for (const role of server.roles) {
    if (memberRoleSet.has(role.id) && role.permissions.includes('ADMINISTRATOR')) {
      return true;
    }
  }
  const allowed = channel.allowedRoleIds || [];
  return allowed.some((rid) => memberRoleSet.has(rid));
}

export function filterServerForUser(server: ServerFull, userId: string): ServerFull {
  return {
    ...server,
    channels: server.channels.filter((ch) => canUserAccessChannel(server, userId, ch))
  };
}

export function getServersForUser(userId: string): ServerFull[] {
  const rows = db.prepare(`
    SELECT s.id
    FROM servers s
    INNER JOIN server_members sm ON sm.server_id = s.id
    WHERE sm.user_id = ?
    ORDER BY s.created_at ASC
  `).all(userId) as Array<{ id: string }>;

  const result: ServerFull[] = [];
  for (const r of rows) {
    const full = getServerFull(r.id);
    if (full) result.push(filterServerForUser(full, userId));
  }
  return result;
}

function loadReactionsForMessages(messageIds: string[]): Map<string, MessageReaction[]> {
  const result = new Map<string, MessageReaction[]>();
  if (messageIds.length === 0) return result;

  const placeholders = messageIds.map(() => '?').join(',');
  const rows = db.prepare(`SELECT message_id, user_id, emoji FROM message_reactions WHERE message_id IN (${placeholders})`).all(
    ...messageIds
  ) as Array<{ message_id: string; user_id: string; emoji: string }>;

  const nested = new Map<string, Map<string, string[]>>();
  for (const r of rows) {
    let emojiMap = nested.get(r.message_id);
    if (!emojiMap) {
      emojiMap = new Map<string, string[]>();
      nested.set(r.message_id, emojiMap);
    }
    const arr = emojiMap.get(r.emoji) || [];
    arr.push(r.user_id);
    emojiMap.set(r.emoji, arr);
  }

  for (const [msgId, emojiMap] of nested.entries()) {
    const reactions: MessageReaction[] = [];
    for (const [emoji, userIds] of emojiMap.entries()) {
      reactions.push({ emoji, userIds });
    }
    result.set(msgId, reactions);
  }
  return result;
}

function safeParseJsonArray<T>(raw: string | null | undefined): T[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

export function rowToMessage(row: MessageRow, reactions: MessageReaction[] = []): Message {
  return {
    id: String(row.id),
    channelId: row.channel_id,
    authorId: row.author_id || undefined,
    author: {
      id: row.author_id || undefined,
      name: row.author_name,
      color: row.author_color || '#4ade80',
      avatarUrl: row.author_avatar || undefined
    },
    content: row.content,
    timestamp: row.timestamp,
    createdAt: Number(row.created_at),
    isGroupStart: Boolean(row.is_group_start),
    editedAt: row.edited_at ? Number(row.edited_at) : null,
    replyToId: row.reply_to_id || null,
    pinned: Boolean(row.pinned),
    reactions,
    attachments: safeParseJsonArray<MessageAttachment>(row.attachments),
    embeds: safeParseJsonArray<MessageEmbed>(row.embeds),
    poll: row.poll ? (() => { try { return JSON.parse(row.poll); } catch { return null; } })() : null,
    callInfo: row.call_info ? (() => { try { return JSON.parse(row.call_info); } catch { return null; } })() : null,
    systemInfo: row.system_info ? (() => { try { return JSON.parse(row.system_info) as MessageSystemInfo; } catch { return null; } })() : null,
    forwardedFrom: row.forwarded_from ? (() => { try { return JSON.parse(row.forwarded_from) as MessageForwardedFrom; } catch { return null; } })() : null
  };
}

function hydrateRows(rows: MessageRow[]): Message[] {
  const reactionsMap = loadReactionsForMessages(rows.map((r) => String(r.id)));
  return rows.map((r) => rowToMessage(r, reactionsMap.get(String(r.id)) || []));
}

export function getDmChannel(dmId: string): DmChannel | null {
  const row = db.prepare('SELECT * FROM dm_channels WHERE id = ?').get(dmId) as
    | { id: string; type: 'direct' | 'group'; name: string | null; owner_id: string | null; created_at: number }
    | undefined;
  if (!row) return null;

  const memberRows = db.prepare(`
    SELECT m.user_id, u.username, u.display_name, u.avatar_url
    FROM dm_members m
    LEFT JOIN users u ON u.id = m.user_id
    WHERE m.dm_id = ?
    ORDER BY m.joined_at ASC
  `).all(dmId) as Array<{
    user_id: string;
    username: string | null;
    display_name: string | null;
    avatar_url: string | null;
  }>;

  const memberIds = memberRows.map((m) => m.user_id);
  const members = memberRows
    .filter((m) => m.username !== null)
    .map((m) => ({
      id: m.user_id,
      username: m.username!,
      displayName: m.display_name || m.username!,
      avatarUrl: m.avatar_url
    }));

  return {
    id: row.id,
    type: row.type,
    name: row.name,
    ownerId: row.owner_id,
    memberIds,
    members,
    createdAt: Number(row.created_at)
  };
}

export function getDmsForUser(userId: string): DmChannel[] {
  const rows = db.prepare(`
    SELECT d.id
    FROM dm_channels d
    INNER JOIN dm_members m ON m.dm_id = d.id
    WHERE m.user_id = ?
    ORDER BY d.created_at DESC
  `).all(userId) as Array<{ id: string }>;

  const result: DmChannel[] = [];
  for (const r of rows) {
    const dm = getDmChannel(r.id);
    if (dm) result.push(dm);
  }
  return result;
}

export function findDirectDm(userA: string, userB: string): DmChannel | null {
  const row = db.prepare(`
    SELECT d.id
    FROM dm_channels d
    INNER JOIN dm_members m1 ON m1.dm_id = d.id AND m1.user_id = ?
    INNER JOIN dm_members m2 ON m2.dm_id = d.id AND m2.user_id = ?
    WHERE d.type = 'direct'
    LIMIT 1
  `).get(userA, userB) as { id: string } | undefined;

  return row ? getDmChannel(row.id) : null;
}

export function getAllMessagesGrouped(): Record<string, Message[]> {
  const grouped: Record<string, Message[]> = {};
  const channelRows = db.prepare('SELECT id FROM channels').all() as Array<{ id: string }>;
  const channelIds = new Set(channelRows.map((c) => c.id));
  for (const ch of channelRows) {
    grouped[ch.id] = [];
  }

  const dmRows = db.prepare('SELECT id FROM dm_channels').all() as Array<{ id: string }>;
  for (const d of dmRows) {
    channelIds.add(d.id);
    grouped[d.id] = [];
  }

  const distinctMsgChannels = db.prepare('SELECT DISTINCT channel_id FROM messages').all() as Array<{ channel_id: string }>;
  for (const row of distinctMsgChannels) {
    channelIds.add(row.channel_id);
  }

  for (const chId of channelIds) {
    const rows = db
      .prepare('SELECT * FROM messages WHERE channel_id = ? ORDER BY created_at DESC LIMIT 100')
      .all(chId) as unknown as MessageRow[];
    rows.reverse();
    grouped[chId] = hydrateRows(rows);
  }

  return grouped;
}

export function getMessageById(messageId: string): MessageRow | undefined {
  return db.prepare('SELECT * FROM messages WHERE id = ?').get(messageId) as unknown as MessageRow | undefined;
}

export function getMessageFull(messageId: string): Message | null {
  const row = getMessageById(messageId);
  if (!row) return null;
  return hydrateRows([row])[0];
}

export function getChannelMessagesPage(
  channelId: string,
  before?: number,
  limit = 50
): { messages: Message[]; hasMore: boolean } {
  const safeLimit = Math.min(Math.max(1, limit), 100);
  const rows = before
    ? (db
        .prepare('SELECT * FROM messages WHERE channel_id = ? AND created_at < ? ORDER BY created_at DESC LIMIT ?')
        .all(channelId, before, safeLimit + 1) as unknown as MessageRow[])
    : (db
        .prepare('SELECT * FROM messages WHERE channel_id = ? ORDER BY created_at DESC LIMIT ?')
        .all(channelId, safeLimit + 1) as unknown as MessageRow[]);

  const hasMore = rows.length > safeLimit;
  const slice = rows.slice(0, safeLimit).reverse();
  return { messages: hydrateRows(slice), hasMore };
}

export function getPinnedMessages(channelId: string): Message[] {
  const rows = db
    .prepare('SELECT * FROM messages WHERE channel_id = ? AND pinned = 1 ORDER BY created_at DESC')
    .all(channelId) as unknown as MessageRow[];
  return hydrateRows(rows);
}

export function updateMessageContent(messageId: string, content: string): Message | null {
  const now = Date.now();
  db.prepare('UPDATE messages SET content = ?, edited_at = ? WHERE id = ?').run(content, now, messageId);
  return getMessageFull(messageId);
}

export function setMessagePinned(messageId: string, pinned: boolean): Message | null {
  db.prepare('UPDATE messages SET pinned = ? WHERE id = ?').run(pinned ? 1 : 0, messageId);
  return getMessageFull(messageId);
}

export function toggleMessageReaction(messageId: string, userId: string, emoji: string): Message | null {
  const exists = db
    .prepare('SELECT 1 FROM message_reactions WHERE message_id = ? AND user_id = ? AND emoji = ?')
    .get(messageId, userId, emoji);

  if (exists) {
    db.prepare('DELETE FROM message_reactions WHERE message_id = ? AND user_id = ? AND emoji = ?').run(
      messageId,
      userId,
      emoji
    );
  } else {
    db.prepare('INSERT INTO message_reactions (message_id, user_id, emoji) VALUES (?, ?, ?)').run(
      messageId,
      userId,
      emoji
    );
  }
  return getMessageFull(messageId);
}

export function getUserReadStates(userId: string): Record<string, number> {
  const rows = db
    .prepare('SELECT channel_id, last_read_at FROM channel_read_states WHERE user_id = ?')
    .all(userId) as Array<{ channel_id: string; last_read_at: number }>;
  const map: Record<string, number> = {};
  for (const r of rows) {
    map[r.channel_id] = Number(r.last_read_at);
  }
  return map;
}

export function markChannelRead(userId: string, channelId: string, timestamp = Date.now()): number {
  db.prepare(
    'INSERT INTO channel_read_states (user_id, channel_id, last_read_at) VALUES (?, ?, ?) ON CONFLICT(user_id, channel_id) DO UPDATE SET last_read_at = MAX(last_read_at, excluded.last_read_at)'
  ).run(userId, channelId, timestamp);
  return timestamp;
}

export function purgeChannelMessages(channelId: string, count: number): string[] {
  const limit = Math.min(Math.max(1, Math.floor(count)), 100);
  const rows = db
    .prepare('SELECT id FROM messages WHERE channel_id = ? ORDER BY created_at DESC LIMIT ?')
    .all(channelId, limit) as unknown as Array<{ id: string }>;
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const placeholders = ids.map(() => '?').join(', ');
  db.prepare(`DELETE FROM messages WHERE id IN (${placeholders})`).run(...ids);
  return ids;
}

export function searchMessages(opts: {
  serverId?: string;
  channelId?: string;
  channelIds?: string[];
  inChannelName?: string;
  mentions?: string;
  query: string;
  authorId?: string;
  fromUsername?: string;
  has?: 'file' | 'image' | 'link';
  before?: number;
  after?: number;
  limit?: number;
}): Message[] {
  const q = opts.query.trim();
  const limit = Math.min(Math.max(1, opts.limit || 40), 100);
  const conditions: string[] = [];
  const params: Array<string | number> = [];

  if (opts.channelId) {
    conditions.push('m.channel_id = ?');
    params.push(opts.channelId);
  } else if (Array.isArray(opts.channelIds)) {
    if (opts.channelIds.length === 0) return [];
    conditions.push(`m.channel_id IN (${opts.channelIds.map(() => '?').join(', ')})`);
    params.push(...opts.channelIds);
  } else if (opts.serverId) {
    conditions.push('m.channel_id IN (SELECT id FROM channels WHERE server_id = ?)');
    params.push(opts.serverId);
  }

  if (opts.inChannelName && opts.inChannelName.trim()) {
    const chClean = opts.inChannelName.trim().replace(/^#/, '').toLowerCase();
    const chRows = db
      .prepare('SELECT id, name, server_id FROM channels')
      .all() as unknown as Array<{ id: string; name: string; server_id: string }>;
    const matchedChIds = chRows
      .filter((c) => {
        if (opts.serverId && c.server_id !== opts.serverId) return false;
        return (c.name || '').toLowerCase().includes(chClean);
      })
      .map((c) => c.id);
    if (matchedChIds.length === 0) return [];
    conditions.push(`m.channel_id IN (${matchedChIds.map(() => '?').join(', ')})`);
    params.push(...matchedChIds);
  }

  const mentionsLower = opts.mentions?.trim().replace(/^@/, '').toLowerCase() || '';
  const hasNonAsciiQuery = Boolean(q && /[^\x00-\x7F]/.test(q));
  const hasNonAsciiMention = Boolean(mentionsLower && /[^\x00-\x7F]/.test(mentionsLower));
  const postFilterInJs = hasNonAsciiQuery || hasNonAsciiMention;

  if (q && !hasNonAsciiQuery) {
    conditions.push('LOWER(m.content) LIKE LOWER(?)');
    params.push(`%${q}%`);
  }

  if (mentionsLower && !hasNonAsciiMention) {
    conditions.push('LOWER(m.content) LIKE LOWER(?)');
    params.push(`%@${mentionsLower}%`);
  }

  if (opts.authorId) {
    conditions.push('m.author_id = ?');
    params.push(opts.authorId);
  }

  if (opts.fromUsername && opts.fromUsername.trim()) {
    const uClean = opts.fromUsername.trim().replace(/^@/, '').toLowerCase();
    const allUsers = db
      .prepare('SELECT id, username, display_name FROM users')
      .all() as unknown as Array<{ id: string; username: string; display_name: string }>;
    const matchedIds = allUsers
      .filter((u) => {
        const un = (u.username || '').toLowerCase();
        const dn = (u.display_name || '').toLowerCase();
        return un === uClean || un.includes(uClean) || dn.includes(uClean);
      })
      .map((u) => u.id);
    if (matchedIds.length === 0) return [];
    conditions.push(`m.author_id IN (${matchedIds.map(() => '?').join(', ')})`);
    params.push(...matchedIds);
  }

  if (opts.has === 'file') {
    conditions.push("m.attachments IS NOT NULL AND m.attachments != '[]'");
  } else if (opts.has === 'image') {
    conditions.push("m.attachments LIKE '%image/%'");
  } else if (opts.has === 'link') {
    conditions.push("(m.content LIKE '%http://%' OR m.content LIKE '%https://%')");
  }

  if (typeof opts.before === 'number' && Number.isFinite(opts.before)) {
    conditions.push('m.created_at <= ?');
    params.push(opts.before);
  }

  if (typeof opts.after === 'number' && Number.isFinite(opts.after)) {
    conditions.push('m.created_at >= ?');
    params.push(opts.after);
  }

  if (conditions.length === 0) return [];

  const sqlLimit = postFilterInJs ? 2000 : limit;
  params.push(sqlLimit);
  let rows = db
    .prepare(`SELECT m.* FROM messages m WHERE ${conditions.join(' AND ')} ORDER BY m.created_at DESC LIMIT ?`)
    .all(...params) as unknown as MessageRow[];

  if (postFilterInJs) {
    const qLower = q.toLowerCase();
    rows = rows
      .filter((r) => {
        const contentLower = (r.content || '').toLowerCase();
        if (qLower && !contentLower.includes(qLower)) return false;
        if (mentionsLower && !contentLower.includes(`@${mentionsLower}`)) return false;
        return true;
      })
      .slice(0, limit);
  }

  return hydrateRows(rows);
}

export function updateMessageEmbeds(messageId: string, embeds: MessageEmbed[]): Message | null {
  db.prepare('UPDATE messages SET embeds = ? WHERE id = ?').run(JSON.stringify(embeds), messageId);
  return getMessageFull(messageId);
}

export function togglePollVote(messageId: string, userId: string, optionId: string): Message | null {
  const row = db.prepare('SELECT poll FROM messages WHERE id = ?').get(messageId) as { poll: string | null } | undefined;
  if (!row?.poll) return null;
  let poll: any;
  try {
    poll = JSON.parse(row.poll);
  } catch {
    return null;
  }
  if (!poll || !Array.isArray(poll.options)) return null;
  const target = poll.options.find((o: any) => o.id === optionId);
  if (!target) return null;

  const alreadyVoted = Array.isArray(target.voterIds) && target.voterIds.includes(userId);
  for (const opt of poll.options) {
    const voters: string[] = Array.isArray(opt.voterIds) ? opt.voterIds : [];
    if (opt.id === optionId) {
      opt.voterIds = alreadyVoted ? voters.filter((id) => id !== userId) : [...voters, userId];
    } else if (!poll.allowMultiple) {
      opt.voterIds = voters.filter((id) => id !== userId);
    } else {
      opt.voterIds = voters;
    }
  }

  db.prepare('UPDATE messages SET poll = ? WHERE id = ?').run(JSON.stringify(poll), messageId);
  return getMessageFull(messageId);
}

export function updateMessageCallInfo(messageId: string, callInfo: MessageCallInfo): Message | null {
  db.prepare('UPDATE messages SET call_info = ? WHERE id = ?').run(JSON.stringify(callInfo), messageId);
  return getMessageFull(messageId);
}

export function saveMessage(msg: Message): void {
  db.prepare(`
    INSERT INTO messages (
      id, channel_id, author_id, author_name, author_color, author_avatar,
      content, timestamp, created_at, is_group_start, edited_at, reply_to_id, pinned,
      attachments, embeds, poll, call_info, system_info, forwarded_from
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    msg.id,
    msg.channelId,
    msg.authorId || msg.author.id || null,
    msg.author.name,
    msg.author.color || '#4ade80',
    msg.author.avatarUrl || null,
    msg.content,
    msg.timestamp,
    msg.createdAt,
    msg.isGroupStart ? 1 : 0,
    msg.editedAt || null,
    msg.replyToId || null,
    msg.pinned ? 1 : 0,
    msg.attachments && msg.attachments.length > 0 ? JSON.stringify(msg.attachments) : null,
    msg.embeds && msg.embeds.length > 0 ? JSON.stringify(msg.embeds) : null,
    msg.poll ? JSON.stringify(msg.poll) : null,
    msg.callInfo ? JSON.stringify(msg.callInfo) : null,
    msg.systemInfo ? JSON.stringify(msg.systemInfo) : null,
    msg.forwardedFrom ? JSON.stringify(msg.forwardedFrom) : null
  );
}

export function removeMessage(messageId: string): void {
  db.prepare('DELETE FROM message_reactions WHERE message_id = ?').run(messageId);
  db.prepare('DELETE FROM user_bookmarks WHERE message_id = ?').run(messageId);
  db.prepare('DELETE FROM messages WHERE id = ?').run(messageId);
}

export function addAuditLog(
  serverId: string,
  actorId: string | null,
  action: string,
  targetName?: string | null,
  details?: string | null
): void {
  try {
    db.prepare(`
      INSERT INTO audit_logs (id, server_id, actor_id, action, target_name, details, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(crypto.randomUUID(), serverId, actorId, action, targetName || null, details || null, Date.now());
  } catch (err) {
    console.warn('[AuditLog] Failed to insert audit entry:', err);
  }
}

export function getServerAuditLogs(serverId: string, actionFilter?: string, limit = 100): AuditLogEntry[] {
  const safeLimit = Math.min(Math.max(1, limit), 200);
  const rows = actionFilter && actionFilter.trim()
    ? (db.prepare(`
        SELECT a.*, u.username as actor_username, u.display_name as actor_display_name, u.avatar_url as actor_avatar_url
        FROM audit_logs a
        LEFT JOIN users u ON u.id = a.actor_id
        WHERE a.server_id = ? AND a.action = ?
        ORDER BY a.created_at DESC
        LIMIT ?
      `).all(serverId, actionFilter.trim(), safeLimit) as Array<any>)
    : (db.prepare(`
        SELECT a.*, u.username as actor_username, u.display_name as actor_display_name, u.avatar_url as actor_avatar_url
        FROM audit_logs a
        LEFT JOIN users u ON u.id = a.actor_id
        WHERE a.server_id = ?
        ORDER BY a.created_at DESC
        LIMIT ?
      `).all(serverId, safeLimit) as Array<any>);

  return rows.map((r) => ({
    id: r.id,
    serverId: r.server_id,
    actorId: r.actor_id || null,
    actorName: r.actor_display_name || r.actor_username || 'Система',
    actorAvatarUrl: r.actor_avatar_url || null,
    action: r.action,
    targetName: r.target_name || null,
    details: r.details || null,
    createdAt: Number(r.created_at)
  }));
}

export function getServerBans(serverId: string): ServerBanPublic[] {
  const rows = db.prepare(`
    SELECT b.server_id, b.user_id, b.reason, b.created_at, u.username, u.display_name, u.avatar_url
    FROM server_bans b
    LEFT JOIN users u ON u.id = b.user_id
    WHERE b.server_id = ?
    ORDER BY b.created_at DESC
  `).all(serverId) as Array<any>;

  return rows.map((r) => ({
    serverId: r.server_id,
    userId: r.user_id,
    username: r.username || 'deleted',
    displayName: r.display_name || r.username || 'Удалённый пользователь',
    avatarUrl: r.avatar_url || null,
    reason: r.reason || null,
    createdAt: Number(r.created_at)
  }));
}

export function getUserBookmarkedIds(userId: string): string[] {
  const rows = db.prepare('SELECT message_id FROM user_bookmarks WHERE user_id = ? ORDER BY created_at DESC').all(userId) as Array<{
    message_id: string;
  }>;
  return rows.map((r) => String(r.message_id));
}

export function addBookmark(userId: string, messageId: string): boolean {
  const msg = db.prepare('SELECT channel_id FROM messages WHERE id = ?').get(messageId) as { channel_id: string } | undefined;
  if (!msg) return false;
  db.prepare(`
    INSERT OR REPLACE INTO user_bookmarks (user_id, message_id, channel_id, created_at)
    VALUES (?, ?, ?, ?)
  `).run(userId, messageId, msg.channel_id, Date.now());
  return true;
}

export function removeBookmark(userId: string, messageId: string): void {
  db.prepare('DELETE FROM user_bookmarks WHERE user_id = ? AND message_id = ?').run(userId, messageId);
}

export function getUserBookmarks(userId: string): BookmarkedMessage[] {
  const rows = db.prepare(`
    SELECT m.*, ub.created_at as bookmarked_at
    FROM user_bookmarks ub
    INNER JOIN messages m ON m.id = ub.message_id
    WHERE ub.user_id = ?
    ORDER BY ub.created_at DESC
    LIMIT 100
  `).all(userId) as unknown as Array<MessageRow & { bookmarked_at: number }>;

  if (rows.length === 0) return [];
  const hydrated = hydrateRows(rows);
  const channelStmt = db.prepare(`
    SELECT c.name as channel_name, s.id as server_id, s.name as server_name
    FROM channels c
    LEFT JOIN servers s ON s.id = c.server_id
    WHERE c.id = ?
  `);
  const dmStmt = db.prepare('SELECT id, type, name FROM dm_channels WHERE id = ?');

  return hydrated.map((msg, idx) => {
    const chInfo = channelStmt.get(msg.channelId) as
      | { channel_name: string; server_id: string | null; server_name: string | null }
      | undefined;
    if (chInfo) {
      return {
        message: msg,
        bookmarkedAt: Number(rows[idx].bookmarked_at),
        channelId: msg.channelId,
        channelName: chInfo.channel_name,
        serverId: chInfo.server_id,
        serverName: chInfo.server_name,
        isDm: false
      };
    }
    const dmInfo = dmStmt.get(msg.channelId) as { id: string; type: string; name: string | null } | undefined;
    return {
      message: msg,
      bookmarkedAt: Number(rows[idx].bookmarked_at),
      channelId: msg.channelId,
      channelName: dmInfo?.name || 'Личные сообщения',
      serverId: null,
      serverName: null,
      isDm: true
    };
  });
}

export function createSession(
  userId: string,
  userAgent: string,
  deviceLabel: string,
  ipAddress: string,
  customId?: string
): UserSessionRow {
  const id = customId || crypto.randomUUID();
  const now = Date.now();
  db.prepare(`
    INSERT INTO user_sessions (id, user_id, user_agent, device_label, ip_address, created_at, last_active_at, revoked_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, NULL)
  `).run(id, userId, userAgent.slice(0, 300), deviceLabel.slice(0, 120), ipAddress.slice(0, 64), now, now);

  return {
    id,
    user_id: userId,
    user_agent: userAgent.slice(0, 300),
    device_label: deviceLabel.slice(0, 120),
    ip_address: ipAddress.slice(0, 64),
    created_at: now,
    last_active_at: now,
    revoked_at: null
  };
}

export function validateAndTouchSession(
  userId: string,
  sessionId: string | undefined,
  rawToken: string,
  userAgent: string,
  deviceLabel: string,
  ipAddress: string
): string | null {
  const now = Date.now();
  let row: UserSessionRow | undefined;

  if (sessionId) {
    row = db
      .prepare('SELECT * FROM user_sessions WHERE id = ? AND user_id = ?')
      .get(sessionId, userId) as unknown as UserSessionRow | undefined;
    if (!row || row.revoked_at !== null) return null;
  } else {
    const legId = deriveLegacySessionId(rawToken);
    row = db
      .prepare('SELECT * FROM user_sessions WHERE id = ? AND user_id = ?')
      .get(legId, userId) as unknown as UserSessionRow | undefined;
    if (!row) {
      createSession(userId, userAgent, deviceLabel, ipAddress, legId);
      return legId;
    }
    if (row.revoked_at !== null) return null;
  }

  if (now - Number(row.last_active_at) > 60_000) {
    db.prepare('UPDATE user_sessions SET last_active_at = ?, ip_address = ? WHERE id = ?').run(
      now,
      ipAddress.slice(0, 64),
      row.id
    );
  }

  return row.id;
}

export function listActiveSessions(userId: string, currentSessionId: string): UserSessionPublic[] {
  const rows = db
    .prepare('SELECT * FROM user_sessions WHERE user_id = ? AND revoked_at IS NULL ORDER BY last_active_at DESC')
    .all(userId) as unknown as UserSessionRow[];

  const mapped: UserSessionPublic[] = rows.map((r) => ({
    id: r.id,
    deviceLabel: r.device_label,
    userAgent: r.user_agent,
    ipAddress: r.ip_address,
    createdAt: Number(r.created_at),
    lastActiveAt: Number(r.last_active_at),
    isCurrent: r.id === currentSessionId
  }));

  mapped.sort((a, b) => {
    if (a.isCurrent !== b.isCurrent) return a.isCurrent ? -1 : 1;
    return b.lastActiveAt - a.lastActiveAt;
  });

  return mapped;
}

export function revokeSession(userId: string, sessionId: string): boolean {
  const result = db
    .prepare('UPDATE user_sessions SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL')
    .run(Date.now(), sessionId, userId);
  return Number(result.changes) > 0;
}

export function revokeOtherSessions(userId: string, keepSessionId: string): string[] {
  const rows = db
    .prepare('SELECT id FROM user_sessions WHERE user_id = ? AND id != ? AND revoked_at IS NULL')
    .all(userId, keepSessionId) as Array<{ id: string }>;

  if (rows.length === 0) return [];
  const ids = rows.map((r) => String(r.id));
  db.prepare('UPDATE user_sessions SET revoked_at = ? WHERE user_id = ? AND id != ? AND revoked_at IS NULL').run(
    Date.now(),
    userId,
    keepSessionId
  );
  return ids;
}

export function getUserFavoriteGifs(userId: string): FavoriteGif[] {
  const rows = db
    .prepare('SELECT url, preview_url, title, created_at FROM user_favorite_gifs WHERE user_id = ? ORDER BY created_at DESC LIMIT 100')
    .all(userId) as Array<{ url: string; preview_url: string; title: string; created_at: number }>;
  return rows.map((r) => ({
    url: r.url,
    previewUrl: r.preview_url,
    title: r.title,
    createdAt: Number(r.created_at)
  }));
}

export function addUserFavoriteGif(
  userId: string,
  url: string,
  previewUrl: string,
  title: string
): FavoriteGif {
  const now = Date.now();
  db.prepare(`
    INSERT OR REPLACE INTO user_favorite_gifs (user_id, url, preview_url, title, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(userId, url, previewUrl, title.slice(0, 120), now);
  return { url, previewUrl, title: title.slice(0, 120), createdAt: now };
}

export function removeUserFavoriteGif(userId: string, url: string): void {
  db.prepare('DELETE FROM user_favorite_gifs WHERE user_id = ? AND url = ?').run(userId, url);
}

export function getUserNote(ownerId: string, targetUserId: string): string {
  const row = db
    .prepare('SELECT note FROM user_notes WHERE owner_id = ? AND target_user_id = ?')
    .get(ownerId, targetUserId) as { note: string } | undefined;
  return row ? String(row.note) : '';
}

export function setUserNote(ownerId: string, targetUserId: string, note: string): string {
  const clean = note.slice(0, 500);
  if (clean.trim().length === 0) {
    db.prepare('DELETE FROM user_notes WHERE owner_id = ? AND target_user_id = ?').run(ownerId, targetUserId);
    return '';
  }
  db.prepare(`
    INSERT INTO user_notes (owner_id, target_user_id, note, updated_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(owner_id, target_user_id) DO UPDATE SET note = excluded.note, updated_at = excluded.updated_at
  `).run(ownerId, targetUserId, clean, Date.now());
  return clean;
}

export function getServerWebhooks(serverId: string): ChannelWebhook[] {
  const rows = db
    .prepare('SELECT * FROM channel_webhooks WHERE server_id = ? ORDER BY created_at DESC')
    .all(serverId) as Array<{
      id: string;
      server_id: string;
      channel_id: string;
      name: string;
      avatar_url: string | null;
      token: string;
      created_by: string | null;
      created_at: number;
    }>;
  return rows.map((r) => ({
    id: r.id,
    serverId: r.server_id,
    channelId: r.channel_id,
    name: r.name,
    avatarUrl: r.avatar_url,
    token: r.token,
    createdBy: r.created_by,
    createdAt: Number(r.created_at)
  }));
}

export function createChannelWebhook(
  serverId: string,
  channelId: string,
  name: string,
  avatarUrl: string | null,
  createdBy: string
): ChannelWebhook {
  const id = crypto.randomUUID();
  const token = crypto.randomBytes(24).toString('hex');
  const createdAt = Date.now();
  db.prepare(`
    INSERT INTO channel_webhooks (id, server_id, channel_id, name, avatar_url, token, created_by, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, serverId, channelId, name, avatarUrl, token, createdBy, createdAt);
  return { id, serverId, channelId, name, avatarUrl, token, createdBy, createdAt };
}

export function deleteChannelWebhook(serverId: string, webhookId: string): boolean {
  const info = db
    .prepare('DELETE FROM channel_webhooks WHERE id = ? AND server_id = ?')
    .run(webhookId, serverId);
  return info.changes > 0;
}

export function getWebhookByIdAndToken(id: string, token: string): ChannelWebhook | null {
  const r = db
    .prepare('SELECT * FROM channel_webhooks WHERE id = ? AND token = ?')
    .get(id, token) as
    | {
        id: string;
        server_id: string;
        channel_id: string;
        name: string;
        avatar_url: string | null;
        token: string;
        created_by: string | null;
        created_at: number;
      }
    | undefined;
  if (!r) return null;
  return {
    id: r.id,
    serverId: r.server_id,
    channelId: r.channel_id,
    name: r.name,
    avatarUrl: r.avatar_url,
    token: r.token,
    createdBy: r.created_by,
    createdAt: Number(r.created_at)
  };
}

// App config & Web Push subscriptions
export function getConfigValue(key: string): string | null {
  const row = db.prepare('SELECT value FROM app_config WHERE key = ?').get(key) as { value: string } | undefined;
  return row ? row.value : null;
}

export function setConfigValue(key: string, value: string): void {
  db.prepare('INSERT INTO app_config (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(
    key,
    value
  );
}

export interface StoredPushSubscription {
  id: string;
  userId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent: string | null;
  createdAt: number;
}

export function upsertPushSubscription(
  userId: string,
  endpoint: string,
  p256dh: string,
  auth: string,
  userAgent?: string | null
): StoredPushSubscription {
  const createdAt = Date.now();
  const id = crypto.randomUUID();
  db.prepare(
    `INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, user_agent, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(endpoint) DO UPDATE SET
       user_id = excluded.user_id,
       p256dh = excluded.p256dh,
       auth = excluded.auth,
       user_agent = excluded.user_agent,
       created_at = excluded.created_at`
  ).run(id, userId, endpoint, p256dh, auth, userAgent || null, createdAt);
  const row = db.prepare('SELECT * FROM push_subscriptions WHERE endpoint = ?').get(endpoint) as {
    id: string;
    user_id: string;
    endpoint: string;
    p256dh: string;
    auth: string;
    user_agent: string | null;
    created_at: number;
  };
  return {
    id: row.id,
    userId: row.user_id,
    endpoint: row.endpoint,
    p256dh: row.p256dh,
    auth: row.auth,
    userAgent: row.user_agent,
    createdAt: Number(row.created_at)
  };
}

export function deletePushSubscription(userId: string, endpoint: string): boolean {
  const info = db.prepare('DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?').run(userId, endpoint);
  return info.changes > 0;
}

export function deletePushSubscriptionByEndpoint(endpoint: string): void {
  db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(endpoint);
}

export function getPushSubscriptionsForUsers(userIds: string[]): StoredPushSubscription[] {
  if (userIds.length === 0) return [];
  const placeholders = userIds.map(() => '?').join(',');
  const rows = db
    .prepare(`SELECT * FROM push_subscriptions WHERE user_id IN (${placeholders})`)
    .all(...userIds) as Array<{
    id: string;
    user_id: string;
    endpoint: string;
    p256dh: string;
    auth: string;
    user_agent: string | null;
    created_at: number;
  }>;
  return rows.map((r) => ({
    id: r.id,
    userId: r.user_id,
    endpoint: r.endpoint,
    p256dh: r.p256dh,
    auth: r.auth,
    userAgent: r.user_agent,
    createdAt: Number(r.created_at)
  }));
}

// Friendships & Blocks
export type DbRelationshipStatus = 'friend' | 'pending_in' | 'pending_out' | 'blocked';

export function getRelationshipsForUser(
  userId: string
): Array<{ userId: string; status: DbRelationshipStatus; createdAt: number }> {
  const rows = db
    .prepare('SELECT target_id, status, created_at FROM friendships WHERE user_id = ? ORDER BY created_at DESC')
    .all(userId) as Array<{ target_id: string; status: DbRelationshipStatus; created_at: number }>;
  return rows.map((r) => ({
    userId: r.target_id,
    status: r.status,
    createdAt: Number(r.created_at)
  }));
}

export function getRelationship(
  userId: string,
  targetId: string
): { userId: string; status: DbRelationshipStatus; createdAt: number } | null {
  const row = db
    .prepare('SELECT target_id, status, created_at FROM friendships WHERE user_id = ? AND target_id = ?')
    .get(userId, targetId) as { target_id: string; status: DbRelationshipStatus; created_at: number } | undefined;
  if (!row) return null;
  return { userId: row.target_id, status: row.status, createdAt: Number(row.created_at) };
}

export function isBlockedEitherWay(userA: string, userB: string): boolean {
  const row = db
    .prepare(
      `SELECT 1 FROM friendships
       WHERE ((user_id = ? AND target_id = ?) OR (user_id = ? AND target_id = ?))
         AND status = 'blocked'
       LIMIT 1`
    )
    .get(userA, userB, userB, userA);
  return Boolean(row);
}

export function sendFriendRequest(
  fromId: string,
  toId: string
): { ok: true; autoAccepted: boolean; createdAt: number } | { ok: false; error: string } {
  if (fromId === toId) return { ok: false, error: 'Нельзя добавить в друзья самого себя' };
  if (isBlockedEitherWay(fromId, toId)) return { ok: false, error: 'Невозможно отправить заявку заблокированному пользователю' };
  const existing = getRelationship(fromId, toId);
  const now = Date.now();
  if (existing) {
    if (existing.status === 'friend') return { ok: false, error: 'Вы уже друзья' };
    if (existing.status === 'pending_out') return { ok: false, error: 'Заявка уже отправлена' };
    if (existing.status === 'pending_in') {
      db.prepare("UPDATE friendships SET status = 'friend', created_at = ? WHERE user_id = ? AND target_id = ?").run(
        now,
        fromId,
        toId
      );
      db.prepare("UPDATE friendships SET status = 'friend', created_at = ? WHERE user_id = ? AND target_id = ?").run(
        now,
        toId,
        fromId
      );
      return { ok: true, autoAccepted: true, createdAt: now };
    }
  }
  db.prepare(
    'INSERT OR REPLACE INTO friendships (user_id, target_id, status, created_at) VALUES (?, ?, ?, ?)'
  ).run(fromId, toId, 'pending_out', now);
  db.prepare(
    'INSERT OR REPLACE INTO friendships (user_id, target_id, status, created_at) VALUES (?, ?, ?, ?)'
  ).run(toId, fromId, 'pending_in', now);
  return { ok: true, autoAccepted: false, createdAt: now };
}

export function acceptFriendRequest(userId: string, fromId: string): { ok: true; createdAt: number } | { ok: false; error: string } {
  const rel = getRelationship(userId, fromId);
  if (!rel || rel.status !== 'pending_in') {
    return { ok: false, error: 'Входящая заявка в друзья не найдена' };
  }
  const now = Date.now();
  db.prepare("UPDATE friendships SET status = 'friend', created_at = ? WHERE user_id = ? AND target_id = ?").run(
    now,
    userId,
    fromId
  );
  db.prepare("UPDATE friendships SET status = 'friend', created_at = ? WHERE user_id = ? AND target_id = ?").run(
    now,
    fromId,
    userId
  );
  return { ok: true, createdAt: now };
}

export function removeRelationship(userId: string, targetId: string): void {
  const myRel = getRelationship(userId, targetId);
  if (myRel?.status === 'blocked') {
    db.prepare('DELETE FROM friendships WHERE user_id = ? AND target_id = ?').run(userId, targetId);
    return;
  }
  db.prepare(
    "DELETE FROM friendships WHERE (user_id = ? AND target_id = ?) OR (user_id = ? AND target_id = ? AND status != 'blocked')"
  ).run(userId, targetId, targetId, userId);
}

export function blockUser(userId: string, targetId: string): number {
  const now = Date.now();
  db.prepare("DELETE FROM friendships WHERE user_id = ? AND target_id = ? AND status != 'blocked'").run(targetId, userId);
  db.prepare(
    'INSERT OR REPLACE INTO friendships (user_id, target_id, status, created_at) VALUES (?, ?, ?, ?)'
  ).run(userId, targetId, 'blocked', now);
  return now;
}

export function unblockUser(userId: string, targetId: string): void {
  db.prepare("DELETE FROM friendships WHERE user_id = ? AND target_id = ? AND status = 'blocked'").run(userId, targetId);
}
