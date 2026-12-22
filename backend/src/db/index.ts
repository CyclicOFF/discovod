import { DatabaseSync } from 'node:sqlite';
import { DB_PATH } from '../config.js';
import type {
  DmChannel,
  Message,
  MessageAttachment,
  MessageEmbed,
  MessageReaction,
  MessageRow,
  Permission,
  ServerCategory,
  ServerChannel,
  ServerEmoji,
  ServerFull,
  ServerMember,
  ServerRole,
  ServerSticker
} from '../types.js';

export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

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

// Pre-seed messages if empty
const msgCount = (db.prepare('SELECT COUNT(*) as count FROM messages').get() as { count: number }).count;
if (msgCount === 0) {
  const seedMessages = [
    {
      id: '1',
      channel_id: 'general',
      author_name: 'Scher',
      author_color: '#4ade80',
      content: 'Всем привет! Я начал делать Дисковод.',
      timestamp: 'Вчера, в 14:20',
      created_at: Date.now() - 86400000,
      is_group_start: 1
    },
    {
      id: '2',
      channel_id: 'general',
      author_name: 'Scher',
      author_color: '#4ade80',
      content: 'Бэкенд теперь на Express + TypeScript с базой SQLite 🚀',
      timestamp: 'Вчера, в 14:21',
      created_at: Date.now() - 86340000,
      is_group_start: 0
    },
    {
      id: '3',
      channel_id: 'general',
      author_name: 'DevBot',
      author_color: '#f87171',
      content: 'Отлично! WebSocket сервер готов, авторизация по инвайтам включена.',
      timestamp: 'Сегодня, в 18:24',
      created_at: Date.now() - 3600000,
      is_group_start: 1
    },
    {
      id: 'f1',
      channel_id: 'flood',
      author_name: 'DevBot',
      author_color: '#f87171',
      content: 'Кто-нибудь пробовал запустить?',
      timestamp: 'Сегодня, в 12:00',
      created_at: Date.now() - 7200000,
      is_group_start: 1
    },
    {
      id: 'f2',
      channel_id: 'flood',
      author_name: 'Scher',
      author_color: '#4ade80',
      content: 'Да, сокеты летают!',
      timestamp: 'Сегодня, в 12:45',
      created_at: Date.now() - 3600000,
      is_group_start: 1
    }
  ];

  const insertSeed = db.prepare(`
    INSERT INTO messages (id, channel_id, author_id, author_name, author_color, author_avatar, content, timestamp, created_at, is_group_start)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const m of seedMessages) {
    insertSeed.run(m.id, m.channel_id, null, m.author_name, m.author_color, null, m.content, m.timestamp, m.created_at, m.is_group_start);
  }
  console.log(`[Database] Pre-seeded ${seedMessages.length} initial messages into discovod.db`);
}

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

export const DEFAULT_SERVER_ID = 'server-1';

export function ensureDefaultServer(): void {
  const serverCount = (db.prepare('SELECT COUNT(*) as count FROM servers').get() as { count: number }).count;
  if (serverCount > 0) return;

  const owner = db
    .prepare('SELECT id FROM users ORDER BY is_admin DESC, created_at ASC LIMIT 1')
    .get() as { id: string } | undefined;

  if (!owner) return;

  const now = Date.now();
  const catTextId = 'cat-text-default';
  const catVoiceId = 'cat-voice-default';
  const adminRoleId = 'role-admin-default';

  db.exec('BEGIN;');
  try {
    db.prepare('INSERT INTO servers (id, name, icon_url, owner_id, created_at) VALUES (?, ?, NULL, ?, ?)')
      .run(DEFAULT_SERVER_ID, 'Дисковод', owner.id, now);

    db.prepare('INSERT INTO categories (id, server_id, name, position) VALUES (?, ?, ?, ?)')
      .run(catTextId, DEFAULT_SERVER_ID, 'Текстовые каналы', 0);
    db.prepare('INSERT INTO categories (id, server_id, name, position) VALUES (?, ?, ?, ?)')
      .run(catVoiceId, DEFAULT_SERVER_ID, 'Голосовые каналы', 1);

    db.prepare('INSERT INTO channels (id, server_id, category_id, name, type, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run('general', DEFAULT_SERVER_ID, catTextId, 'основной', 'text', 0, now);
    db.prepare('INSERT INTO channels (id, server_id, category_id, name, type, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run('flood', DEFAULT_SERVER_ID, catTextId, 'флудилка', 'text', 1, now);
    db.prepare('INSERT INTO channels (id, server_id, category_id, name, type, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run('voice', DEFAULT_SERVER_ID, catVoiceId, 'Основной', 'voice', 0, now);

    db.prepare('INSERT INTO roles (id, server_id, name, color, position, hoist, permissions) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(adminRoleId, DEFAULT_SERVER_ID, 'Администратор', '#4ade80', 100, 1, JSON.stringify(['ADMINISTRATOR']));

    const allUsers = db.prepare('SELECT id, is_admin FROM users').all() as Array<{ id: string; is_admin: number }>;
    const addMember = db.prepare('INSERT OR IGNORE INTO server_members (server_id, user_id, joined_at) VALUES (?, ?, ?)');
    const addRole = db.prepare('INSERT OR IGNORE INTO member_roles (server_id, user_id, role_id) VALUES (?, ?, ?)');

    for (const u of allUsers) {
      addMember.run(DEFAULT_SERVER_ID, u.id, now);
      if (u.is_admin || u.id === owner.id) {
        addRole.run(DEFAULT_SERVER_ID, u.id, adminRoleId);
      }
    }

    db.exec('COMMIT;');
    console.log(`[Database] Seeded default server "${DEFAULT_SERVER_ID}" (Дисковод) with owner ${owner.id}`);
  } catch (err) {
    db.exec('ROLLBACK;');
    console.error('[Database] Failed to seed default server:', err);
  }
}

ensureDefaultServer();

function parsePermissions(raw: string): Permission[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Permission[]) : [];
  } catch {
    return [];
  }
}

export function getServerFull(serverId: string): ServerFull | null {
  const s = db.prepare('SELECT * FROM servers WHERE id = ?').get(serverId) as
    | { id: string; name: string; icon_url: string | null; owner_id: string; created_at: number }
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
      created_at: number;
    }>
  ).map<ServerChannel>((ch) => ({
    id: ch.id,
    serverId: ch.server_id,
    categoryId: ch.category_id,
    name: ch.name,
    type: ch.type,
    position: Number(ch.position),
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

  const memberRows = db.prepare('SELECT user_id, joined_at FROM server_members WHERE server_id = ? ORDER BY joined_at ASC').all(serverId) as Array<{
    user_id: string;
    joined_at: number;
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
    roleIds: roleMap.get(m.user_id) || []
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

  return {
    id: s.id,
    name: s.name,
    iconUrl: s.icon_url,
    ownerId: s.owner_id,
    createdAt: Number(s.created_at),
    categories,
    channels,
    roles,
    members,
    emojis,
    stickers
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
    if (full) result.push(full);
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
    embeds: safeParseJsonArray<MessageEmbed>(row.embeds)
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

  const memberIds = (
    db.prepare('SELECT user_id FROM dm_members WHERE dm_id = ? ORDER BY joined_at ASC').all(dmId) as Array<{ user_id: string }>
  ).map((m) => m.user_id);

  return {
    id: row.id,
    type: row.type,
    name: row.name,
    ownerId: row.owner_id,
    memberIds,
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

export function searchMessages(opts: {
  serverId?: string;
  channelId?: string;
  query: string;
  authorId?: string;
  limit?: number;
}): Message[] {
  const q = opts.query.trim();
  const limit = Math.min(Math.max(1, opts.limit || 40), 100);
  const conditions: string[] = [];
  const params: Array<string | number> = [];

  if (opts.channelId) {
    conditions.push('m.channel_id = ?');
    params.push(opts.channelId);
  } else if (opts.serverId) {
    conditions.push('m.channel_id IN (SELECT id FROM channels WHERE server_id = ?)');
    params.push(opts.serverId);
  }

  if (q) {
    conditions.push('LOWER(m.content) LIKE LOWER(?)');
    params.push(`%${q}%`);
  }

  if (opts.authorId) {
    conditions.push('m.author_id = ?');
    params.push(opts.authorId);
  }

  if (conditions.length === 0) return [];

  params.push(limit);
  const rows = db
    .prepare(`SELECT m.* FROM messages m WHERE ${conditions.join(' AND ')} ORDER BY m.created_at DESC LIMIT ?`)
    .all(...params) as unknown as MessageRow[];

  return hydrateRows(rows);
}

export function updateMessageEmbeds(messageId: string, embeds: MessageEmbed[]): Message | null {
  db.prepare('UPDATE messages SET embeds = ? WHERE id = ?').run(JSON.stringify(embeds), messageId);
  return getMessageFull(messageId);
}

export function saveMessage(msg: Message): void {
  db.prepare(`
    INSERT INTO messages (
      id, channel_id, author_id, author_name, author_color, author_avatar,
      content, timestamp, created_at, is_group_start, edited_at, reply_to_id, pinned,
      attachments, embeds
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
    msg.embeds && msg.embeds.length > 0 ? JSON.stringify(msg.embeds) : null
  );
}

export function removeMessage(messageId: string): void {
  db.prepare('DELETE FROM message_reactions WHERE message_id = ?').run(messageId);
  db.prepare('DELETE FROM messages WHERE id = ?').run(messageId);
}
