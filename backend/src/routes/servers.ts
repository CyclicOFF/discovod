import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { Router } from 'express';
import multer from 'multer';
import { UPLOADS_DIR } from '../config.js';
import {
  addAuditLog,
  createChannelWebhook,
  createForumPost,
  db,
  deleteChannelWebhook,
  getForumPosts,
  getServerAuditLogs,
  getServerBans,
  getServerBots,
  getServerFull,
  getServerOnboardingConfig,
  getServersForUser,
  getServerWebhooks,
  parseBotCommands,
  parseOnboardingConfig,
  purgeChannelMessages,
  saveMessage,
  searchMessages
} from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';
import type { Message, Permission, ServerInvitePublic } from '../types.js';
import { ALL_CHANNEL_PERMISSIONS, ALL_PERMISSIONS, hasChannelPermission, hasPermission, isServerMember } from '../utils/permissions.js';
import type { GatewayController } from '../ws/gateway.js';

const SERVERS_UPLOADS_DIR = path.resolve(UPLOADS_DIR, 'servers');
const EMOJIS_UPLOADS_DIR = path.resolve(UPLOADS_DIR, 'emojis');
const STICKERS_UPLOADS_DIR = path.resolve(UPLOADS_DIR, 'stickers');
const SOUNDS_UPLOADS_DIR = path.resolve(UPLOADS_DIR, 'sounds');
fs.mkdirSync(SERVERS_UPLOADS_DIR, { recursive: true });
fs.mkdirSync(EMOJIS_UPLOADS_DIR, { recursive: true });
fs.mkdirSync(STICKERS_UPLOADS_DIR, { recursive: true });
fs.mkdirSync(SOUNDS_UPLOADS_DIR, { recursive: true });

const ALLOWED_AUDIO_MIME: Record<string, string> = {
  'audio/mpeg': '.mp3',
  'audio/mp3': '.mp3',
  'audio/ogg': '.ogg',
  'audio/wav': '.wav',
  'audio/x-wav': '.wav',
  'audio/webm': '.webm',
  'audio/mp4': '.m4a'
};

const handleSoundUpload: express.RequestHandler = (() => {
  const uploader = multer({
    storage: multer.diskStorage({
      destination: (_req, _file, cb) => cb(null, SOUNDS_UPLOADS_DIR),
      filename: (req, file, cb) => {
        const ext = ALLOWED_AUDIO_MIME[file.mimetype] || path.extname(file.originalname || '').slice(0, 8) || '.mp3';
        cb(null, `${req.params.serverId || 'srv'}-${Date.now()}-${crypto.randomBytes(5).toString('hex')}${ext}`);
      }
    }),
    limits: { fileSize: 2 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      if (ALLOWED_AUDIO_MIME[file.mimetype] || file.mimetype.startsWith('audio/')) cb(null, true);
      else cb(new Error('Поддерживаются только аудиофайлы (MP3, OGG, WAV, WebM)'));
    }
  });
  return (req, res, next) => {
    uploader.single('file')(req, res, (err: any) => {
      if (err) {
        if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
          res.status(400).json({ error: 'Аудиофайл слишком большой (макс. 2 МБ)' });
          return;
        }
        res.status(400).json({ error: err?.message || 'Ошибка загрузки аудио' });
        return;
      }
      next();
    });
  };
})();

const EMOJI_NAME_REGEX = /^[a-zA-Z0-9_]{2,32}$/;

const ALLOWED_IMAGE_MIME: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/gif': '.gif',
  'image/webp': '.webp'
};

const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;
const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateServerInviteCode(): string {
  const bytes = crypto.randomBytes(6);
  let raw = '';
  for (let i = 0; i < 6; i++) {
    raw += INVITE_ALPHABET[bytes[i] % INVITE_ALPHABET.length];
  }
  return `SRV-${raw}`;
}

function getMemberHighestRolePosition(serverId: string, userId: string): number {
  const row = db
    .prepare(
      `SELECT MAX(r.position) AS maxPos
       FROM member_roles mr
       JOIN roles r ON r.id = mr.role_id AND r.server_id = mr.server_id
       WHERE mr.server_id = ? AND mr.user_id = ?`
    )
    .get(serverId, userId) as { maxPos: number | null } | undefined;
  return typeof row?.maxPos === 'number' ? row.maxPos : -1;
}

function safeRemoveFile(url: string | null | undefined) {
  if (!url || !url.startsWith('/uploads/')) return;
  const resolved = path.resolve(UPLOADS_DIR, url.slice('/uploads/'.length));
  if (!resolved.startsWith(UPLOADS_DIR)) return;
  try {
    if (fs.existsSync(resolved)) fs.unlinkSync(resolved);
  } catch (err) {
    console.warn('[Uploads] Failed to delete file:', resolved, err);
  }
}

const serverIconUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, SERVERS_UPLOADS_DIR),
    filename: (req, file, cb) => {
      const ext = ALLOWED_IMAGE_MIME[file.mimetype] || '.png';
      const unique = crypto.randomBytes(6).toString('hex');
      cb(null, `${req.params.serverId || 'srv'}-${Date.now()}-${unique}${ext}`);
    }
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_IMAGE_MIME[file.mimetype]) cb(null, true);
    else cb(new Error('Поддерживаются только изображения (JPG, PNG, GIF, WebP)'));
  }
});

const handleIconUpload: express.RequestHandler = (req, res, next) => {
  serverIconUpload.single('file')(req, res, (err: any) => {
    if (err) {
      if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
        res.status(400).json({ error: 'Иконка слишком большая (макс. 5 МБ)' });
        return;
      }
      res.status(400).json({ error: err?.message || 'Ошибка загрузки файла' });
      return;
    }
    next();
  });
};

function makeMediaUpload(destDir: string, maxMb: number): express.RequestHandler {
  const uploader = multer({
    storage: multer.diskStorage({
      destination: (_req, _file, cb) => cb(null, destDir),
      filename: (req, file, cb) => {
        const ext = ALLOWED_IMAGE_MIME[file.mimetype] || '.png';
        cb(null, `${req.params.serverId || 'srv'}-${Date.now()}-${crypto.randomBytes(5).toString('hex')}${ext}`);
      }
    }),
    limits: { fileSize: maxMb * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      if (ALLOWED_IMAGE_MIME[file.mimetype]) cb(null, true);
      else cb(new Error('Поддерживаются только изображения (JPG, PNG, GIF, WebP)'));
    }
  });
  return (req, res, next) => {
    uploader.single('file')(req, res, (err: any) => {
      if (err) {
        if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
          res.status(400).json({ error: `Файл слишком большой (макс. ${maxMb} МБ)` });
          return;
        }
        res.status(400).json({ error: err?.message || 'Ошибка загрузки файла' });
        return;
      }
      next();
    });
  };
}

const handleEmojiUpload = makeMediaUpload(EMOJIS_UPLOADS_DIR, 2);
const handleStickerUpload = makeMediaUpload(STICKERS_UPLOADS_DIR, 4);

function sanitizePermissions(raw: unknown): Permission[] {
  if (!Array.isArray(raw)) return [];
  return Array.from(new Set(raw.filter((p): p is Permission => ALL_PERMISSIONS.includes(p as Permission))));
}

function toPublicServerInvite(row: any): ServerInvitePublic {
  return {
    code: row.code,
    serverId: row.server_id,
    createdBy: row.created_by,
    creatorName: row.creator_display_name || row.creator_username || null,
    maxUses: row.max_uses === null ? null : Number(row.max_uses),
    uses: Number(row.uses),
    expiresAt: row.expires_at === null ? null : Number(row.expires_at),
    createdAt: Number(row.created_at)
  };
}

export function createServersRouter(gateway: GatewayController): Router {
  const router = Router();
  router.use(requireAuth);

  // List user's servers
  router.get('/', (req, res) => {
    res.json({ servers: getServersForUser(req.user!.id) });
  });

  // Search messages inside server
  router.get('/:serverId/search', (req, res) => {
    const serverId = String(req.params.serverId);
    if (!isServerMember(serverId, req.user!.id)) {
      res.status(403).json({ error: 'Нет доступа к этому серверу' });
      return;
    }
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const authorId = typeof req.query.authorId === 'string' && req.query.authorId.trim()
      ? req.query.authorId.trim()
      : undefined;
    const fromUsername = typeof req.query.from === 'string' && req.query.from.trim()
      ? req.query.from.trim()
      : undefined;
    const mentions = typeof req.query.mentions === 'string' && req.query.mentions.trim()
      ? req.query.mentions.trim()
      : undefined;
    const inChannelName = typeof req.query.in === 'string' && req.query.in.trim()
      ? req.query.in.trim()
      : undefined;
    const rawHas = typeof req.query.has === 'string' ? req.query.has : '';
    const has = rawHas === 'file' || rawHas === 'image' || rawHas === 'link' ? rawHas : undefined;
    const before = req.query.before ? Number(req.query.before) : undefined;
    const after = req.query.after ? Number(req.query.after) : undefined;
    res.json({
      messages: searchMessages({
        serverId,
        inChannelName,
        mentions,
        query: q,
        authorId,
        fromUsername,
        has,
        before: before && Number.isFinite(before) ? before : undefined,
        after: after && Number.isFinite(after) ? after : undefined
      })
    });
  });

  // Bulk delete (Purge) recent messages in a channel
  router.post('/:serverId/channels/:channelId/purge', (req, res) => {
    const serverId = String(req.params.serverId);
    const channelId = String(req.params.channelId);
    if (!hasPermission(serverId, req.user!.id, 'MANAGE_MESSAGES')) {
      res.status(403).json({ error: 'Недостаточно прав для массового удаления сообщений' });
      return;
    }
    const chRow = db
      .prepare('SELECT id, name FROM channels WHERE id = ? AND server_id = ?')
      .get(channelId, serverId) as { id: string; name: string } | undefined;
    if (!chRow) {
      res.status(404).json({ error: 'Канал не найден' });
      return;
    }
    const rawCount = Number(req.body?.count ?? 10);
    const count = Number.isFinite(rawCount) ? Math.min(100, Math.max(1, Math.floor(rawCount))) : 10;
    const deletedIds = purgeChannelMessages(channelId, count);
    if (deletedIds.length > 0) {
      addAuditLog(
        serverId,
        req.user!.id,
        'MESSAGES_PURGE',
        `#${chRow.name}`,
        `Удалено сообщений: ${deletedIds.length}`
      );
      gateway.broadcastMessagesPurged(channelId, deletedIds);
    }
    res.json({ deletedIds });
  });

  // Create server
  router.post('/', (req, res) => {
    const user = req.user!;
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (name.length < 2 || name.length > 50) {
      res.status(400).json({ error: 'Название сервера должно содержать от 2 до 50 символов' });
      return;
    }

    const serverId = crypto.randomUUID();
    const catTextId = crypto.randomUUID();
    const catVoiceId = crypto.randomUUID();
    const chGeneralId = crypto.randomUUID();
    const chVoiceId = crypto.randomUUID();
    const now = Date.now();

    db.exec('BEGIN;');
    try {
      db.prepare('INSERT INTO servers (id, name, icon_url, owner_id, created_at) VALUES (?, ?, NULL, ?, ?)')
        .run(serverId, name, user.id, now);
      db.prepare('INSERT INTO categories (id, server_id, name, position) VALUES (?, ?, ?, ?)')
        .run(catTextId, serverId, 'Текстовые каналы', 0);
      db.prepare('INSERT INTO categories (id, server_id, name, position) VALUES (?, ?, ?, ?)')
        .run(catVoiceId, serverId, 'Голосовые каналы', 1);
      db.prepare('INSERT INTO channels (id, server_id, category_id, name, type, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(chGeneralId, serverId, catTextId, 'основной', 'text', 0, now);
      db.prepare('INSERT INTO channels (id, server_id, category_id, name, type, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(chVoiceId, serverId, catVoiceId, 'Основной', 'voice', 0, now);
      db.prepare('INSERT INTO server_members (server_id, user_id, joined_at) VALUES (?, ?, ?)')
        .run(serverId, user.id, now);
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      console.error('[Servers] Create error:', err);
      res.status(500).json({ error: 'Не удалось создать сервер' });
      return;
    }

    const server = getServerFull(serverId)!;
    gateway.broadcastServerUpdate(serverId);
    res.status(201).json({ server });
  });

  // Join server by invite code
  router.post('/join', (req, res) => {
    const user = req.user!;
    const rawCode = typeof req.body?.code === 'string' ? req.body.code.trim().toUpperCase() : '';
    if (!rawCode) {
      res.status(400).json({ error: 'Введите код приглашения на сервер' });
      return;
    }

    const invite = db.prepare('SELECT * FROM server_invites WHERE UPPER(code) = ?').get(rawCode) as any;
    if (!invite) {
      res.status(404).json({ error: 'Приглашение не найдено' });
      return;
    }

    if (invite.expires_at !== null && Number(invite.expires_at) <= Date.now()) {
      res.status(400).json({ error: 'Срок действия приглашения истёк' });
      return;
    }

    if (invite.max_uses !== null && Number(invite.uses) >= Number(invite.max_uses)) {
      res.status(400).json({ error: 'Лимит использований приглашения исчерпан' });
      return;
    }

    const banned = db.prepare('SELECT 1 FROM server_bans WHERE server_id = ? AND user_id = ?').get(invite.server_id, user.id);
    if (banned) {
      res.status(403).json({ error: 'Вы заблокированы на этом сервере' });
      return;
    }

    const alreadyMember = isServerMember(invite.server_id, user.id);
    if (!alreadyMember) {
      const ob = getServerOnboardingConfig(invite.server_id);
      db.exec('BEGIN;');
      try {
        db.prepare('INSERT INTO server_members (server_id, user_id, joined_at, onboarding_completed) VALUES (?, ?, ?, ?)')
          .run(invite.server_id, user.id, Date.now(), ob.enabled ? 0 : 1);
        db.prepare('UPDATE server_invites SET uses = uses + 1 WHERE code = ?').run(invite.code);
        db.exec('COMMIT;');
      } catch (err) {
        db.exec('ROLLBACK;');
        res.status(500).json({ error: 'Не удалось присоединиться к серверу' });
        return;
      }
    }

    const server = getServerFull(invite.server_id)!;
    gateway.broadcastServerUpdate(invite.server_id);

    if (!alreadyMember) {
      const firstText = server.channels.find((c) => c.type === 'text');
      if (firstText) {
        const nowDate = new Date();
        const nowTs = nowDate.getTime();
        const timeString = `Сегодня, в ${nowDate.getHours().toString().padStart(2, '0')}:${nowDate.getMinutes().toString().padStart(2, '0')}`;
        const actorName = user.display_name || user.username;
        const sysMsg: Message = {
          id: `sys-${nowTs}-${Math.random().toString(36).slice(2, 6)}`,
          channelId: firstText.id,
          authorId: user.id,
          author: {
            id: user.id,
            name: actorName,
            avatarUrl: user.avatar_url || undefined
          },
          content: '',
          timestamp: timeString,
          createdAt: nowTs,
          isGroupStart: true,
          systemInfo: {
            type: 'member_join',
            actorName
          }
        };
        saveMessage(sysMsg);
        gateway.broadcastMessageCreate(firstText.id, sysMsg);
      }
    }

    res.json({ server });
  });

  // Update server
  router.patch('/:serverId', (req, res) => {
    const serverId = String(req.params.serverId);
    if (!hasPermission(serverId, req.user!.id, 'MANAGE_SERVER')) {
      res.status(403).json({ error: 'Недостаточно прав для изменения сервера' });
      return;
    }

    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (name.length < 2 || name.length > 50) {
      res.status(400).json({ error: 'Название сервера должно содержать от 2 до 50 символов' });
      return;
    }

    db.prepare('UPDATE servers SET name = ? WHERE id = ?').run(name, serverId);
    addAuditLog(serverId, req.user!.id, 'SERVER_UPDATE', name, 'Изменено название сервера');
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  // Upload or remove server banner
  router.post('/:serverId/banner', (req, res, next) => {
    if (!hasPermission(String(req.params.serverId), req.user!.id, 'MANAGE_SERVER')) {
      res.status(403).json({ error: 'Недостаточно прав для изменения баннера сервера' });
      return;
    }
    next();
  }, handleIconUpload, (req, res) => {
    const serverId = String(req.params.serverId);
    if (!req.file) {
      res.status(400).json({ error: 'Файл изображения не передан' });
      return;
    }
    const existing = db.prepare('SELECT banner_url FROM servers WHERE id = ?').get(serverId) as
      | { banner_url: string | null }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Сервер не найден' });
      return;
    }
    safeRemoveFile(existing.banner_url);
    const nextUrl = `/uploads/servers/${req.file.filename}`;
    db.prepare('UPDATE servers SET banner_url = ? WHERE id = ?').run(nextUrl, serverId);
    addAuditLog(serverId, req.user!.id, 'SERVER_UPDATE', 'Баннер сервера', 'Обновлён баннер сервера');
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  router.delete('/:serverId/banner', (req, res) => {
    const serverId = String(req.params.serverId);
    if (!hasPermission(serverId, req.user!.id, 'MANAGE_SERVER')) {
      res.status(403).json({ error: 'Недостаточно прав для удаления баннера сервера' });
      return;
    }
    const existing = db.prepare('SELECT banner_url FROM servers WHERE id = ?').get(serverId) as
      | { banner_url: string | null }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Сервер не найден' });
      return;
    }
    safeRemoveFile(existing.banner_url);
    db.prepare('UPDATE servers SET banner_url = NULL WHERE id = ?').run(serverId);
    addAuditLog(serverId, req.user!.id, 'SERVER_UPDATE', 'Баннер сервера', 'Удалён баннер сервера');
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  // Upload server icon
  router.post('/:serverId/icon', (req, res, next) => {
    if (!hasPermission(String(req.params.serverId), req.user!.id, 'MANAGE_SERVER')) {
      res.status(403).json({ error: 'Недостаточно прав для изменения иконки сервера' });
      return;
    }
    next();
  }, handleIconUpload, (req, res) => {
    const serverId = String(req.params.serverId);
    if (!req.file) {
      res.status(400).json({ error: 'Файл изображения не передан' });
      return;
    }

    const existing = db.prepare('SELECT icon_url FROM servers WHERE id = ?').get(serverId) as
      | { icon_url: string | null }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Сервер не найден' });
      return;
    }

    safeRemoveFile(existing.icon_url);
    const nextUrl = `/uploads/servers/${req.file.filename}`;
    db.prepare('UPDATE servers SET icon_url = ? WHERE id = ?').run(nextUrl, serverId);

    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  // Upload or remove server banner
  router.post('/:serverId/banner', (req, res, next) => {
    if (!hasPermission(String(req.params.serverId), req.user!.id, 'MANAGE_SERVER')) {
      res.status(403).json({ error: 'Недостаточно прав для изменения баннера сервера' });
      return;
    }
    next();
  }, handleIconUpload, (req, res) => {
    const serverId = String(req.params.serverId);
    if (!req.file) {
      res.status(400).json({ error: 'Файл изображения не передан' });
      return;
    }
    const existing = db.prepare('SELECT banner_url FROM servers WHERE id = ?').get(serverId) as
      | { banner_url: string | null }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Сервер не найден' });
      return;
    }
    safeRemoveFile(existing.banner_url);
    const nextUrl = `/uploads/servers/${req.file.filename}`;
    db.prepare('UPDATE servers SET banner_url = ? WHERE id = ?').run(nextUrl, serverId);
    addAuditLog(serverId, req.user!.id, 'SERVER_UPDATE', 'Баннер сервера', 'Обновлён баннер сервера');
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  router.delete('/:serverId/banner', (req, res) => {
    const serverId = String(req.params.serverId);
    if (!hasPermission(serverId, req.user!.id, 'MANAGE_SERVER')) {
      res.status(403).json({ error: 'Недостаточно прав для удаления баннера сервера' });
      return;
    }
    const existing = db.prepare('SELECT banner_url FROM servers WHERE id = ?').get(serverId) as
      | { banner_url: string | null }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Сервер не найден' });
      return;
    }
    safeRemoveFile(existing.banner_url);
    db.prepare('UPDATE servers SET banner_url = NULL WHERE id = ?').run(serverId);
    addAuditLog(serverId, req.user!.id, 'SERVER_UPDATE', 'Баннер сервера', 'Удалён баннер сервера');
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  // Delete server (owner only)
  router.delete('/:serverId', (req, res) => {
    const serverId = String(req.params.serverId);
    const existing = db.prepare('SELECT owner_id, icon_url FROM servers WHERE id = ?').get(serverId) as
      | { owner_id: string; icon_url: string | null }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Сервер не найден' });
      return;
    }
    if (existing.owner_id !== req.user!.id) {
      res.status(403).json({ error: 'Только владелец может удалить сервер' });
      return;
    }

    const memberIds = (
      db.prepare('SELECT user_id FROM server_members WHERE server_id = ?').all(serverId) as Array<{ user_id: string }>
    ).map((m) => m.user_id);

    const channelIds = (
      db.prepare('SELECT id FROM channels WHERE server_id = ?').all(serverId) as Array<{ id: string }>
    ).map((c) => c.id);

    db.exec('BEGIN;');
    try {
      for (const chId of channelIds) {
        db.prepare('DELETE FROM messages WHERE channel_id = ?').run(chId);
      }
      db.prepare('DELETE FROM servers WHERE id = ?').run(serverId);
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      console.error('[Servers] Delete error:', err);
      res.status(500).json({ error: 'Ошибка удаления сервера' });
      return;
    }

    safeRemoveFile(existing.icon_url);
    gateway.broadcastServerDelete(serverId, memberIds);
    res.json({ ok: true });
  });

  // Leave server
  router.post('/:serverId/leave', (req, res) => {
    const serverId = String(req.params.serverId);
    const user = req.user!;
    const existing = db.prepare('SELECT owner_id FROM servers WHERE id = ?').get(serverId) as
      | { owner_id: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Сервер не найден' });
      return;
    }
    if (existing.owner_id === user.id) {
      res.status(400).json({ error: 'Владелец не может покинуть свой сервер — сначала удалите его' });
      return;
    }

    db.prepare('DELETE FROM member_roles WHERE server_id = ? AND user_id = ?').run(serverId, user.id);
    db.prepare('DELETE FROM server_members WHERE server_id = ? AND user_id = ?').run(serverId, user.id);

    gateway.broadcastServerDelete(serverId, [user.id]);
    gateway.broadcastServerUpdate(serverId);
    res.json({ ok: true });
  });

  // Categories
  router.post('/:serverId/categories', (req, res) => {
    const serverId = String(req.params.serverId);
    if (!hasPermission(serverId, req.user!.id, 'MANAGE_CHANNELS')) {
      res.status(403).json({ error: 'Недостаточно прав для создания категории' });
      return;
    }
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!name || name.length > 40) {
      res.status(400).json({ error: 'Название категории должно содержать 1–40 символов' });
      return;
    }

    const maxPos = (
      db.prepare('SELECT COALESCE(MAX(position), -1) as p FROM categories WHERE server_id = ?').get(serverId) as { p: number }
    ).p;
    const id = crypto.randomUUID();
    db.prepare('INSERT INTO categories (id, server_id, name, position) VALUES (?, ?, ?, ?)')
      .run(id, serverId, name, maxPos + 1);

    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.status(201).json({ server });
  });

  router.patch('/:serverId/categories/:categoryId', (req, res) => {
    const serverId = String(req.params.serverId);
    const categoryId = String(req.params.categoryId);
    if (!hasPermission(serverId, req.user!.id, 'MANAGE_CHANNELS')) {
      res.status(403).json({ error: 'Недостаточно прав для изменения категории' });
      return;
    }
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!name || name.length > 40) {
      res.status(400).json({ error: 'Название категории должно содержать 1–40 символов' });
      return;
    }
    db.prepare('UPDATE categories SET name = ? WHERE id = ? AND server_id = ?').run(name, categoryId, serverId);
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  // Upload or remove server banner
  router.post('/:serverId/banner', (req, res, next) => {
    if (!hasPermission(String(req.params.serverId), req.user!.id, 'MANAGE_SERVER')) {
      res.status(403).json({ error: 'Недостаточно прав для изменения баннера сервера' });
      return;
    }
    next();
  }, handleIconUpload, (req, res) => {
    const serverId = String(req.params.serverId);
    if (!req.file) {
      res.status(400).json({ error: 'Файл изображения не передан' });
      return;
    }
    const existing = db.prepare('SELECT banner_url FROM servers WHERE id = ?').get(serverId) as
      | { banner_url: string | null }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Сервер не найден' });
      return;
    }
    safeRemoveFile(existing.banner_url);
    const nextUrl = `/uploads/servers/${req.file.filename}`;
    db.prepare('UPDATE servers SET banner_url = ? WHERE id = ?').run(nextUrl, serverId);
    addAuditLog(serverId, req.user!.id, 'SERVER_UPDATE', 'Баннер сервера', 'Обновлён баннер сервера');
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  router.delete('/:serverId/banner', (req, res) => {
    const serverId = String(req.params.serverId);
    if (!hasPermission(serverId, req.user!.id, 'MANAGE_SERVER')) {
      res.status(403).json({ error: 'Недостаточно прав для удаления баннера сервера' });
      return;
    }
    const existing = db.prepare('SELECT banner_url FROM servers WHERE id = ?').get(serverId) as
      | { banner_url: string | null }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Сервер не найден' });
      return;
    }
    safeRemoveFile(existing.banner_url);
    db.prepare('UPDATE servers SET banner_url = NULL WHERE id = ?').run(serverId);
    addAuditLog(serverId, req.user!.id, 'SERVER_UPDATE', 'Баннер сервера', 'Удалён баннер сервера');
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  router.delete('/:serverId/categories/:categoryId', (req, res) => {
    const serverId = String(req.params.serverId);
    const categoryId = String(req.params.categoryId);
    if (!hasPermission(serverId, req.user!.id, 'MANAGE_CHANNELS')) {
      res.status(403).json({ error: 'Недостаточно прав для удаления категории' });
      return;
    }
    db.prepare('DELETE FROM categories WHERE id = ? AND server_id = ?').run(categoryId, serverId);
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  // Upload or remove server banner
  router.post('/:serverId/banner', (req, res, next) => {
    if (!hasPermission(String(req.params.serverId), req.user!.id, 'MANAGE_SERVER')) {
      res.status(403).json({ error: 'Недостаточно прав для изменения баннера сервера' });
      return;
    }
    next();
  }, handleIconUpload, (req, res) => {
    const serverId = String(req.params.serverId);
    if (!req.file) {
      res.status(400).json({ error: 'Файл изображения не передан' });
      return;
    }
    const existing = db.prepare('SELECT banner_url FROM servers WHERE id = ?').get(serverId) as
      | { banner_url: string | null }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Сервер не найден' });
      return;
    }
    safeRemoveFile(existing.banner_url);
    const nextUrl = `/uploads/servers/${req.file.filename}`;
    db.prepare('UPDATE servers SET banner_url = ? WHERE id = ?').run(nextUrl, serverId);
    addAuditLog(serverId, req.user!.id, 'SERVER_UPDATE', 'Баннер сервера', 'Обновлён баннер сервера');
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  router.delete('/:serverId/banner', (req, res) => {
    const serverId = String(req.params.serverId);
    if (!hasPermission(serverId, req.user!.id, 'MANAGE_SERVER')) {
      res.status(403).json({ error: 'Недостаточно прав для удаления баннера сервера' });
      return;
    }
    const existing = db.prepare('SELECT banner_url FROM servers WHERE id = ?').get(serverId) as
      | { banner_url: string | null }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Сервер не найден' });
      return;
    }
    safeRemoveFile(existing.banner_url);
    db.prepare('UPDATE servers SET banner_url = NULL WHERE id = ?').run(serverId);
    addAuditLog(serverId, req.user!.id, 'SERVER_UPDATE', 'Баннер сервера', 'Удалён баннер сервера');
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  // Channels
  router.post('/:serverId/channels', (req, res) => {
    const serverId = String(req.params.serverId);
    if (!hasPermission(serverId, req.user!.id, 'MANAGE_CHANNELS')) {
      res.status(403).json({ error: 'Недостаточно прав для создания канала' });
      return;
    }
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const reqType = req.body?.type;
    const isForum = reqType === 'forum';
    const isStage = reqType === 'stage' || Boolean(req.body?.isStage);
    const type = reqType === 'voice' || isStage ? 'voice' : 'text';
    const categoryId = typeof req.body?.categoryId === 'string' && req.body.categoryId.trim()
      ? req.body.categoryId.trim()
      : null;

    if (!name || name.length > 40) {
      res.status(400).json({ error: 'Название канала должно содержать 1–40 символов' });
      return;
    }

    if (categoryId) {
      const cat = db.prepare('SELECT id FROM categories WHERE id = ? AND server_id = ?').get(categoryId, serverId);
      if (!cat) {
        res.status(400).json({ error: 'Указанная категория не найдена' });
        return;
      }
    }

    const maxPos = (
      db.prepare('SELECT COALESCE(MAX(position), -1) as p FROM channels WHERE server_id = ?').get(serverId) as { p: number }
    ).p;
    const rawLimit = typeof req.body?.userLimit === 'number' && Number.isFinite(req.body.userLimit)
      ? Math.max(0, Math.min(99, Math.floor(req.body.userLimit)))
      : 0;
    const userLimit = type === 'voice' ? rawLimit : 0;
    const id = crypto.randomUUID();
    db.prepare('INSERT INTO channels (id, server_id, category_id, name, type, is_forum, is_stage, position, user_limit, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, serverId, categoryId, name, type, isForum ? 1 : 0, isStage ? 1 : 0, maxPos + 1, userLimit, Date.now());
    addAuditLog(
      serverId,
      req.user!.id,
      'CHANNEL_CREATE',
      `#${name}`,
      isForum ? 'Форум-канал' : isStage ? 'Трибуна (Stage)' : type === 'voice' ? 'Голосовой канал' : 'Текстовый канал'
    );

    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.status(201).json({ server, channelId: id });
  });

  router.put('/:serverId/channels/reorder', (req, res) => {
    const serverId = String(req.params.serverId);
    if (!hasPermission(serverId, req.user!.id, 'MANAGE_CHANNELS')) {
      res.status(403).json({ error: 'Недостаточно прав для изменения порядка каналов' });
      return;
    }

    const channelOrders = Array.isArray(req.body?.channelOrders) ? req.body.channelOrders : [];
    const categoryOrders = Array.isArray(req.body?.categoryOrders) ? req.body.categoryOrders : [];

    db.exec('BEGIN;');
    try {
      const updateCat = db.prepare('UPDATE categories SET position = ? WHERE id = ? AND server_id = ?');
      for (const co of categoryOrders) {
        if (co && typeof co.id === 'string' && Number.isFinite(co.position)) {
          updateCat.run(Math.floor(co.position), co.id, serverId);
        }
      }

      const updateCh = db.prepare('UPDATE channels SET category_id = ?, position = ? WHERE id = ? AND server_id = ?');
      for (const ch of channelOrders) {
        if (ch && typeof ch.id === 'string' && Number.isFinite(ch.position)) {
          const catId = typeof ch.categoryId === 'string' && ch.categoryId.trim() ? ch.categoryId.trim() : null;
          updateCh.run(catId, Math.floor(ch.position), ch.id, serverId);
        }
      }
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      console.error('[Servers] Reorder channels error:', err);
      res.status(500).json({ error: 'Не удалось обновить порядок каналов' });
      return;
    }

    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  // Upload or remove server banner
  router.post('/:serverId/banner', (req, res, next) => {
    if (!hasPermission(String(req.params.serverId), req.user!.id, 'MANAGE_SERVER')) {
      res.status(403).json({ error: 'Недостаточно прав для изменения баннера сервера' });
      return;
    }
    next();
  }, handleIconUpload, (req, res) => {
    const serverId = String(req.params.serverId);
    if (!req.file) {
      res.status(400).json({ error: 'Файл изображения не передан' });
      return;
    }
    const existing = db.prepare('SELECT banner_url FROM servers WHERE id = ?').get(serverId) as
      | { banner_url: string | null }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Сервер не найден' });
      return;
    }
    safeRemoveFile(existing.banner_url);
    const nextUrl = `/uploads/servers/${req.file.filename}`;
    db.prepare('UPDATE servers SET banner_url = ? WHERE id = ?').run(nextUrl, serverId);
    addAuditLog(serverId, req.user!.id, 'SERVER_UPDATE', 'Баннер сервера', 'Обновлён баннер сервера');
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  router.delete('/:serverId/banner', (req, res) => {
    const serverId = String(req.params.serverId);
    if (!hasPermission(serverId, req.user!.id, 'MANAGE_SERVER')) {
      res.status(403).json({ error: 'Недостаточно прав для удаления баннера сервера' });
      return;
    }
    const existing = db.prepare('SELECT banner_url FROM servers WHERE id = ?').get(serverId) as
      | { banner_url: string | null }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Сервер не найден' });
      return;
    }
    safeRemoveFile(existing.banner_url);
    db.prepare('UPDATE servers SET banner_url = NULL WHERE id = ?').run(serverId);
    addAuditLog(serverId, req.user!.id, 'SERVER_UPDATE', 'Баннер сервера', 'Удалён баннер сервера');
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  router.patch('/:serverId/channels/:channelId', (req, res) => {
    const serverId = String(req.params.serverId);
    const channelId = String(req.params.channelId);
    if (!hasPermission(serverId, req.user!.id, 'MANAGE_CHANNELS')) {
      res.status(403).json({ error: 'Недостаточно прав для изменения канала' });
      return;
    }

    const updates: string[] = [];
    const params: Array<string | number | null> = [];

    if (req.body?.name !== undefined) {
      const clean = typeof req.body.name === 'string' ? req.body.name.trim() : '';
      if (!clean || clean.length > 40) {
        res.status(400).json({ error: 'Название канала должно содержать 1–40 символов' });
        return;
      }
      updates.push('name = ?');
      params.push(clean);
    }

    if (req.body?.categoryId !== undefined) {
      const catId = typeof req.body.categoryId === 'string' && req.body.categoryId.trim() ? req.body.categoryId.trim() : null;
      updates.push('category_id = ?');
      params.push(catId);
    }

    if (req.body?.topic !== undefined) {
      const cleanTopic = typeof req.body.topic === 'string' ? req.body.topic.trim().slice(0, 200) : '';
      updates.push('topic = ?');
      params.push(cleanTopic);
    }

    if (req.body?.isPrivate !== undefined) {
      updates.push('is_private = ?');
      params.push(req.body.isPrivate ? 1 : 0);
    }

    if (req.body?.isStage !== undefined) {
      updates.push('is_stage = ?');
      params.push(req.body.isStage ? 1 : 0);
    }

    if (req.body?.allowedRoleIds !== undefined) {
      const validRoles = new Set(
        (db.prepare('SELECT id FROM roles WHERE server_id = ?').all(serverId) as Array<{ id: string }>).map((r) => r.id)
      );
      const rawIds: string[] = Array.isArray(req.body.allowedRoleIds)
        ? Array.from(new Set((req.body.allowedRoleIds as unknown[]).filter((x): x is string => typeof x === 'string' && validRoles.has(x))))
        : [];
      updates.push('allowed_role_ids = ?');
      params.push(JSON.stringify(rawIds));
    }

    if (req.body?.permissionOverrides !== undefined) {
      const rawOverrides = Array.isArray(req.body.permissionOverrides) ? req.body.permissionOverrides : [];
      const cleanOverrides = rawOverrides
        .filter((o: any) => o && (o.targetType === 'role' || o.targetType === 'user') && typeof o.targetId === 'string' && o.targetId.trim())
        .map((o: any) => ({
          targetType: o.targetType as 'role' | 'user',
          targetId: o.targetId.trim(),
          allow: Array.isArray(o.allow)
            ? Array.from(new Set(o.allow.filter((p: any) => ALL_CHANNEL_PERMISSIONS.includes(p))))
            : [],
          deny: Array.isArray(o.deny)
            ? Array.from(new Set(o.deny.filter((p: any) => ALL_CHANNEL_PERMISSIONS.includes(p))))
            : []
        }))
        .filter((o: any) => o.allow.length > 0 || o.deny.length > 0);
      updates.push('permission_overrides = ?');
      params.push(JSON.stringify(cleanOverrides));
    }

    if (req.body?.slowmodeSeconds !== undefined && typeof req.body.slowmodeSeconds === 'number' && Number.isFinite(req.body.slowmodeSeconds)) {
      const cleanSlow = Math.max(0, Math.min(21600, Math.floor(req.body.slowmodeSeconds)));
      updates.push('slowmode_seconds = ?');
      params.push(cleanSlow);
    }

    if (req.body?.userLimit !== undefined && typeof req.body.userLimit === 'number' && Number.isFinite(req.body.userLimit)) {
      const cleanLimit = Math.max(0, Math.min(99, Math.floor(req.body.userLimit)));
      updates.push('user_limit = ?');
      params.push(cleanLimit);
    }

    if (updates.length > 0) {
      params.push(channelId, serverId);
      db.prepare(`UPDATE channels SET ${updates.join(', ')} WHERE id = ? AND server_id = ?`).run(...params);
      const chAfter = db.prepare('SELECT name, slowmode_seconds, is_private FROM channels WHERE id = ?').get(channelId) as
        | { name: string; slowmode_seconds: number; is_private: number }
        | undefined;
      const details: string[] = [];
      if (req.body?.slowmodeSeconds !== undefined) details.push(`Slowmode: ${chAfter?.slowmode_seconds || 0}с`);
      if (req.body?.isPrivate !== undefined) details.push(chAfter?.is_private ? 'Приватный' : 'Публичный');
      if (req.body?.topic !== undefined) details.push('Обновлена тема');
      if (req.body?.permissionOverrides !== undefined) details.push('Обновлены права канала');
      addAuditLog(serverId, req.user!.id, 'CHANNEL_UPDATE', `#${chAfter?.name || channelId}`, details.join(', ') || null);
    }

    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  // Upload or remove server banner
  router.post('/:serverId/banner', (req, res, next) => {
    if (!hasPermission(String(req.params.serverId), req.user!.id, 'MANAGE_SERVER')) {
      res.status(403).json({ error: 'Недостаточно прав для изменения баннера сервера' });
      return;
    }
    next();
  }, handleIconUpload, (req, res) => {
    const serverId = String(req.params.serverId);
    if (!req.file) {
      res.status(400).json({ error: 'Файл изображения не передан' });
      return;
    }
    const existing = db.prepare('SELECT banner_url FROM servers WHERE id = ?').get(serverId) as
      | { banner_url: string | null }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Сервер не найден' });
      return;
    }
    safeRemoveFile(existing.banner_url);
    const nextUrl = `/uploads/servers/${req.file.filename}`;
    db.prepare('UPDATE servers SET banner_url = ? WHERE id = ?').run(nextUrl, serverId);
    addAuditLog(serverId, req.user!.id, 'SERVER_UPDATE', 'Баннер сервера', 'Обновлён баннер сервера');
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  router.delete('/:serverId/banner', (req, res) => {
    const serverId = String(req.params.serverId);
    if (!hasPermission(serverId, req.user!.id, 'MANAGE_SERVER')) {
      res.status(403).json({ error: 'Недостаточно прав для удаления баннера сервера' });
      return;
    }
    const existing = db.prepare('SELECT banner_url FROM servers WHERE id = ?').get(serverId) as
      | { banner_url: string | null }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Сервер не найден' });
      return;
    }
    safeRemoveFile(existing.banner_url);
    db.prepare('UPDATE servers SET banner_url = NULL WHERE id = ?').run(serverId);
    addAuditLog(serverId, req.user!.id, 'SERVER_UPDATE', 'Баннер сервера', 'Удалён баннер сервера');
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  router.delete('/:serverId/channels/:channelId', (req, res) => {
    const serverId = String(req.params.serverId);
    const channelId = String(req.params.channelId);
    if (!hasPermission(serverId, req.user!.id, 'MANAGE_CHANNELS')) {
      res.status(403).json({ error: 'Недостаточно прав для удаления канала' });
      return;
    }
    const existingCh = db.prepare('SELECT name FROM channels WHERE id = ? AND server_id = ?').get(channelId, serverId) as
      | { name: string }
      | undefined;
    db.prepare('DELETE FROM messages WHERE channel_id = ?').run(channelId);
    db.prepare('DELETE FROM channels WHERE id = ? AND server_id = ?').run(channelId, serverId);
    if (existingCh) {
      addAuditLog(serverId, req.user!.id, 'CHANNEL_DELETE', `#${existingCh.name}`);
    }
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  // Upload or remove server banner
  router.post('/:serverId/banner', (req, res, next) => {
    if (!hasPermission(String(req.params.serverId), req.user!.id, 'MANAGE_SERVER')) {
      res.status(403).json({ error: 'Недостаточно прав для изменения баннера сервера' });
      return;
    }
    next();
  }, handleIconUpload, (req, res) => {
    const serverId = String(req.params.serverId);
    if (!req.file) {
      res.status(400).json({ error: 'Файл изображения не передан' });
      return;
    }
    const existing = db.prepare('SELECT banner_url FROM servers WHERE id = ?').get(serverId) as
      | { banner_url: string | null }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Сервер не найден' });
      return;
    }
    safeRemoveFile(existing.banner_url);
    const nextUrl = `/uploads/servers/${req.file.filename}`;
    db.prepare('UPDATE servers SET banner_url = ? WHERE id = ?').run(nextUrl, serverId);
    addAuditLog(serverId, req.user!.id, 'SERVER_UPDATE', 'Баннер сервера', 'Обновлён баннер сервера');
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  router.delete('/:serverId/banner', (req, res) => {
    const serverId = String(req.params.serverId);
    if (!hasPermission(serverId, req.user!.id, 'MANAGE_SERVER')) {
      res.status(403).json({ error: 'Недостаточно прав для удаления баннера сервера' });
      return;
    }
    const existing = db.prepare('SELECT banner_url FROM servers WHERE id = ?').get(serverId) as
      | { banner_url: string | null }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Сервер не найден' });
      return;
    }
    safeRemoveFile(existing.banner_url);
    db.prepare('UPDATE servers SET banner_url = NULL WHERE id = ?').run(serverId);
    addAuditLog(serverId, req.user!.id, 'SERVER_UPDATE', 'Баннер сервера', 'Удалён баннер сервера');
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  // Roles
  router.post('/:serverId/roles', (req, res) => {
    const serverId = String(req.params.serverId);
    if (!hasPermission(serverId, req.user!.id, 'MANAGE_ROLES')) {
      res.status(403).json({ error: 'Недостаточно прав для создания роли' });
      return;
    }
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : 'Новая роль';
    if (!name || name.length > 32) {
      res.status(400).json({ error: 'Название роли должно содержать 1–32 символа' });
      return;
    }
    const color = typeof req.body?.color === 'string' && HEX_COLOR_REGEX.test(req.body.color)
      ? req.body.color
      : '#99aab5';
    const hoist = req.body?.hoist === undefined ? 1 : (req.body.hoist ? 1 : 0);
    const permissions = sanitizePermissions(req.body?.permissions);

    const maxPos = (
      db.prepare('SELECT COALESCE(MAX(position), 0) as p FROM roles WHERE server_id = ?').get(serverId) as { p: number }
    ).p;

    const id = crypto.randomUUID();
    db.prepare('INSERT INTO roles (id, server_id, name, color, position, hoist, permissions) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(id, serverId, name, color, maxPos + 1, hoist, JSON.stringify(permissions));
    addAuditLog(serverId, req.user!.id, 'ROLE_CREATE', name);

    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.status(201).json({ server, roleId: id });
  });

  router.put('/:serverId/roles/reorder', (req, res) => {
    const serverId = String(req.params.serverId);
    if (!hasPermission(serverId, req.user!.id, 'MANAGE_ROLES')) {
      res.status(403).json({ error: 'Недостаточно прав для изменения порядка ролей' });
      return;
    }

    const roleIds: string[] = Array.isArray(req.body?.roleIds)
      ? Array.from(new Set((req.body.roleIds as unknown[]).filter((x): x is string => typeof x === 'string')))
      : [];

    if (roleIds.length === 0) {
      res.status(400).json({ error: 'Передайте список идентификаторов ролей' });
      return;
    }

    const existingRows = db.prepare('SELECT id FROM roles WHERE server_id = ?').all(serverId) as Array<{ id: string }>;
    const existingIds = new Set(existingRows.map((r) => r.id));
    const orderedValid = roleIds.filter((id) => existingIds.has(id));
    for (const id of existingIds) {
      if (!orderedValid.includes(id)) orderedValid.push(id);
    }

    db.exec('BEGIN;');
    try {
      const updateStmt = db.prepare('UPDATE roles SET position = ? WHERE id = ? AND server_id = ?');
      orderedValid.forEach((roleId, index) => {
        const position = (orderedValid.length - index) * 10;
        updateStmt.run(position, roleId, serverId);
      });
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      console.error('[Servers] Role reorder error:', err);
      res.status(500).json({ error: 'Не удалось обновить порядок ролей' });
      return;
    }

    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  // Upload or remove server banner
  router.post('/:serverId/banner', (req, res, next) => {
    if (!hasPermission(String(req.params.serverId), req.user!.id, 'MANAGE_SERVER')) {
      res.status(403).json({ error: 'Недостаточно прав для изменения баннера сервера' });
      return;
    }
    next();
  }, handleIconUpload, (req, res) => {
    const serverId = String(req.params.serverId);
    if (!req.file) {
      res.status(400).json({ error: 'Файл изображения не передан' });
      return;
    }
    const existing = db.prepare('SELECT banner_url FROM servers WHERE id = ?').get(serverId) as
      | { banner_url: string | null }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Сервер не найден' });
      return;
    }
    safeRemoveFile(existing.banner_url);
    const nextUrl = `/uploads/servers/${req.file.filename}`;
    db.prepare('UPDATE servers SET banner_url = ? WHERE id = ?').run(nextUrl, serverId);
    addAuditLog(serverId, req.user!.id, 'SERVER_UPDATE', 'Баннер сервера', 'Обновлён баннер сервера');
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  router.delete('/:serverId/banner', (req, res) => {
    const serverId = String(req.params.serverId);
    if (!hasPermission(serverId, req.user!.id, 'MANAGE_SERVER')) {
      res.status(403).json({ error: 'Недостаточно прав для удаления баннера сервера' });
      return;
    }
    const existing = db.prepare('SELECT banner_url FROM servers WHERE id = ?').get(serverId) as
      | { banner_url: string | null }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Сервер не найден' });
      return;
    }
    safeRemoveFile(existing.banner_url);
    db.prepare('UPDATE servers SET banner_url = NULL WHERE id = ?').run(serverId);
    addAuditLog(serverId, req.user!.id, 'SERVER_UPDATE', 'Баннер сервера', 'Удалён баннер сервера');
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  router.patch('/:serverId/roles/:roleId', (req, res) => {
    const serverId = String(req.params.serverId);
    const roleId = String(req.params.roleId);
    if (!hasPermission(serverId, req.user!.id, 'MANAGE_ROLES')) {
      res.status(403).json({ error: 'Недостаточно прав для изменения роли' });
      return;
    }

    const updates: string[] = [];
    const params: Array<string | number> = [];

    if (req.body?.name !== undefined) {
      const clean = typeof req.body.name === 'string' ? req.body.name.trim() : '';
      if (!clean || clean.length > 32) {
        res.status(400).json({ error: 'Название роли должно содержать 1–32 символа' });
        return;
      }
      updates.push('name = ?');
      params.push(clean);
    }

    if (req.body?.color !== undefined) {
      if (typeof req.body.color !== 'string' || !HEX_COLOR_REGEX.test(req.body.color)) {
        res.status(400).json({ error: 'Цвет должен быть в формате #RRGGBB' });
        return;
      }
      updates.push('color = ?');
      params.push(req.body.color);
    }

    if (req.body?.hoist !== undefined) {
      updates.push('hoist = ?');
      params.push(req.body.hoist ? 1 : 0);
    }

    if (req.body?.position !== undefined && typeof req.body.position === 'number') {
      updates.push('position = ?');
      params.push(Math.floor(req.body.position));
    }

    if (req.body?.permissions !== undefined) {
      updates.push('permissions = ?');
      params.push(JSON.stringify(sanitizePermissions(req.body.permissions)));
    }

    if (updates.length > 0) {
      params.push(roleId, serverId);
      db.prepare(`UPDATE roles SET ${updates.join(', ')} WHERE id = ? AND server_id = ?`).run(...params);
      const rAfter = db.prepare('SELECT name FROM roles WHERE id = ?').get(roleId) as { name: string } | undefined;
      addAuditLog(serverId, req.user!.id, 'ROLE_UPDATE', rAfter?.name || roleId);
    }

    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  // Upload or remove server banner
  router.post('/:serverId/banner', (req, res, next) => {
    if (!hasPermission(String(req.params.serverId), req.user!.id, 'MANAGE_SERVER')) {
      res.status(403).json({ error: 'Недостаточно прав для изменения баннера сервера' });
      return;
    }
    next();
  }, handleIconUpload, (req, res) => {
    const serverId = String(req.params.serverId);
    if (!req.file) {
      res.status(400).json({ error: 'Файл изображения не передан' });
      return;
    }
    const existing = db.prepare('SELECT banner_url FROM servers WHERE id = ?').get(serverId) as
      | { banner_url: string | null }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Сервер не найден' });
      return;
    }
    safeRemoveFile(existing.banner_url);
    const nextUrl = `/uploads/servers/${req.file.filename}`;
    db.prepare('UPDATE servers SET banner_url = ? WHERE id = ?').run(nextUrl, serverId);
    addAuditLog(serverId, req.user!.id, 'SERVER_UPDATE', 'Баннер сервера', 'Обновлён баннер сервера');
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  router.delete('/:serverId/banner', (req, res) => {
    const serverId = String(req.params.serverId);
    if (!hasPermission(serverId, req.user!.id, 'MANAGE_SERVER')) {
      res.status(403).json({ error: 'Недостаточно прав для удаления баннера сервера' });
      return;
    }
    const existing = db.prepare('SELECT banner_url FROM servers WHERE id = ?').get(serverId) as
      | { banner_url: string | null }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Сервер не найден' });
      return;
    }
    safeRemoveFile(existing.banner_url);
    db.prepare('UPDATE servers SET banner_url = NULL WHERE id = ?').run(serverId);
    addAuditLog(serverId, req.user!.id, 'SERVER_UPDATE', 'Баннер сервера', 'Удалён баннер сервера');
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  router.delete('/:serverId/roles/:roleId', (req, res) => {
    const serverId = String(req.params.serverId);
    const roleId = String(req.params.roleId);
    if (!hasPermission(serverId, req.user!.id, 'MANAGE_ROLES')) {
      res.status(403).json({ error: 'Недостаточно прав для удаления роли' });
      return;
    }
    const rBefore = db.prepare('SELECT name FROM roles WHERE id = ? AND server_id = ?').get(roleId, serverId) as
      | { name: string }
      | undefined;
    db.prepare('DELETE FROM roles WHERE id = ? AND server_id = ?').run(roleId, serverId);
    if (rBefore) addAuditLog(serverId, req.user!.id, 'ROLE_DELETE', rBefore.name);
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  // Upload or remove server banner
  router.post('/:serverId/banner', (req, res, next) => {
    if (!hasPermission(String(req.params.serverId), req.user!.id, 'MANAGE_SERVER')) {
      res.status(403).json({ error: 'Недостаточно прав для изменения баннера сервера' });
      return;
    }
    next();
  }, handleIconUpload, (req, res) => {
    const serverId = String(req.params.serverId);
    if (!req.file) {
      res.status(400).json({ error: 'Файл изображения не передан' });
      return;
    }
    const existing = db.prepare('SELECT banner_url FROM servers WHERE id = ?').get(serverId) as
      | { banner_url: string | null }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Сервер не найден' });
      return;
    }
    safeRemoveFile(existing.banner_url);
    const nextUrl = `/uploads/servers/${req.file.filename}`;
    db.prepare('UPDATE servers SET banner_url = ? WHERE id = ?').run(nextUrl, serverId);
    addAuditLog(serverId, req.user!.id, 'SERVER_UPDATE', 'Баннер сервера', 'Обновлён баннер сервера');
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  router.delete('/:serverId/banner', (req, res) => {
    const serverId = String(req.params.serverId);
    if (!hasPermission(serverId, req.user!.id, 'MANAGE_SERVER')) {
      res.status(403).json({ error: 'Недостаточно прав для удаления баннера сервера' });
      return;
    }
    const existing = db.prepare('SELECT banner_url FROM servers WHERE id = ?').get(serverId) as
      | { banner_url: string | null }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Сервер не найден' });
      return;
    }
    safeRemoveFile(existing.banner_url);
    db.prepare('UPDATE servers SET banner_url = NULL WHERE id = ?').run(serverId);
    addAuditLog(serverId, req.user!.id, 'SERVER_UPDATE', 'Баннер сервера', 'Удалён баннер сервера');
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  router.put('/:serverId/members/:userId/roles', (req, res) => {
    const serverId = String(req.params.serverId);
    const targetUserId = String(req.params.userId);
    if (!hasPermission(serverId, req.user!.id, 'MANAGE_ROLES')) {
      res.status(403).json({ error: 'Недостаточно прав для назначения ролей' });
      return;
    }
    if (!isServerMember(serverId, targetUserId)) {
      res.status(404).json({ error: 'Пользователь не состоит на сервере' });
      return;
    }

    const srv = db.prepare('SELECT owner_id FROM servers WHERE id = ?').get(serverId) as { owner_id: string } | undefined;
    if (!srv) {
      res.status(404).json({ error: 'Сервер не найден' });
      return;
    }

    const roleIds: string[] = Array.isArray(req.body?.roleIds)
      ? Array.from(new Set((req.body.roleIds as unknown[]).filter((x): x is string => typeof x === 'string')))
      : [];

    const validRoleRows = db.prepare('SELECT id, position FROM roles WHERE server_id = ?').all(serverId) as Array<{
      id: string;
      position: number;
    }>;
    const rolePosMap = new Map(validRoleRows.map((r) => [r.id, r.position]));

    if (req.user!.id !== srv.owner_id) {
      if (targetUserId === srv.owner_id) {
        res.status(403).json({ error: 'Нельзя изменять роли владельца сервера' });
        return;
      }
      const actorHighest = getMemberHighestRolePosition(serverId, req.user!.id);
      if (targetUserId !== req.user!.id) {
        const targetHighest = getMemberHighestRolePosition(serverId, targetUserId);
        if (actorHighest <= targetHighest) {
          res.status(403).json({ error: 'Нельзя изменять роли участника с равной или более высокой ролью' });
          return;
        }
      }

      const currentRows = db
        .prepare('SELECT role_id FROM member_roles WHERE server_id = ? AND user_id = ?')
        .all(serverId, targetUserId) as Array<{ role_id: string }>;
      const currentSet = new Set(currentRows.map((r) => r.role_id));
      const nextSet = new Set(roleIds.filter((id) => rolePosMap.has(id)));

      const changedIds = new Set<string>();
      for (const id of currentSet) {
        if (!nextSet.has(id)) changedIds.add(id);
      }
      for (const id of nextSet) {
        if (!currentSet.has(id)) changedIds.add(id);
      }

      for (const changedId of changedIds) {
        const pos = rolePosMap.get(changedId);
        if (typeof pos === 'number' && pos >= actorHighest) {
          res.status(403).json({ error: 'Нельзя выдавать или снимать роли, равные или выше вашей наивысшей роли' });
          return;
        }
      }
    }

    db.exec('BEGIN;');
    try {
      db.prepare('DELETE FROM member_roles WHERE server_id = ? AND user_id = ?').run(serverId, targetUserId);
      const insert = db.prepare('INSERT INTO member_roles (server_id, user_id, role_id) VALUES (?, ?, ?)');
      for (const rId of roleIds) {
        if (rolePosMap.has(rId)) {
          insert.run(serverId, targetUserId, rId);
        }
      }
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      res.status(500).json({ error: 'Не удалось обновить роли участника' });
      return;
    }

    const targetUser = db.prepare('SELECT display_name, username FROM users WHERE id = ?').get(targetUserId) as
      | { display_name: string; username: string }
      | undefined;
    addAuditLog(serverId, req.user!.id, 'MEMBER_ROLES_UPDATE', targetUser?.display_name || targetUser?.username || targetUserId);

    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  // Upload or remove server banner
  router.post('/:serverId/banner', (req, res, next) => {
    if (!hasPermission(String(req.params.serverId), req.user!.id, 'MANAGE_SERVER')) {
      res.status(403).json({ error: 'Недостаточно прав для изменения баннера сервера' });
      return;
    }
    next();
  }, handleIconUpload, (req, res) => {
    const serverId = String(req.params.serverId);
    if (!req.file) {
      res.status(400).json({ error: 'Файл изображения не передан' });
      return;
    }
    const existing = db.prepare('SELECT banner_url FROM servers WHERE id = ?').get(serverId) as
      | { banner_url: string | null }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Сервер не найден' });
      return;
    }
    safeRemoveFile(existing.banner_url);
    const nextUrl = `/uploads/servers/${req.file.filename}`;
    db.prepare('UPDATE servers SET banner_url = ? WHERE id = ?').run(nextUrl, serverId);
    addAuditLog(serverId, req.user!.id, 'SERVER_UPDATE', 'Баннер сервера', 'Обновлён баннер сервера');
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  router.delete('/:serverId/banner', (req, res) => {
    const serverId = String(req.params.serverId);
    if (!hasPermission(serverId, req.user!.id, 'MANAGE_SERVER')) {
      res.status(403).json({ error: 'Недостаточно прав для удаления баннера сервера' });
      return;
    }
    const existing = db.prepare('SELECT banner_url FROM servers WHERE id = ?').get(serverId) as
      | { banner_url: string | null }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Сервер не найден' });
      return;
    }
    safeRemoveFile(existing.banner_url);
    db.prepare('UPDATE servers SET banner_url = NULL WHERE id = ?').run(serverId);
    addAuditLog(serverId, req.user!.id, 'SERVER_UPDATE', 'Баннер сервера', 'Удалён баннер сервера');
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  // Kick / Ban
  router.post('/:serverId/members/:userId/kick', (req, res) => {
    const serverId = String(req.params.serverId);
    const targetUserId = String(req.params.userId);
    if (!hasPermission(serverId, req.user!.id, 'KICK_MEMBERS')) {
      res.status(403).json({ error: 'Недостаточно прав для исключения участников' });
      return;
    }

    const srv = db.prepare('SELECT owner_id FROM servers WHERE id = ?').get(serverId) as { owner_id: string } | undefined;
    if (!srv) {
      res.status(404).json({ error: 'Сервер не найден' });
      return;
    }
    if (srv.owner_id === targetUserId) {
      res.status(400).json({ error: 'Нельзя исключить владельца сервера' });
      return;
    }
    if (
      req.user!.id !== srv.owner_id &&
      getMemberHighestRolePosition(serverId, req.user!.id) <= getMemberHighestRolePosition(serverId, targetUserId)
    ) {
      res.status(403).json({ error: 'Нельзя исключить участника с равной или более высокой ролью' });
      return;
    }

    const kickedUser = db.prepare('SELECT display_name, username FROM users WHERE id = ?').get(targetUserId) as
      | { display_name: string; username: string }
      | undefined;
    db.prepare('DELETE FROM member_roles WHERE server_id = ? AND user_id = ?').run(serverId, targetUserId);
    db.prepare('DELETE FROM server_members WHERE server_id = ? AND user_id = ?').run(serverId, targetUserId);
    addAuditLog(serverId, req.user!.id, 'MEMBER_KICK', kickedUser?.display_name || kickedUser?.username || targetUserId);

    gateway.broadcastServerDelete(serverId, [targetUserId]);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server: getServerFull(serverId) });
  });

  router.post('/:serverId/members/:userId/timeout', (req, res) => {
    const serverId = String(req.params.serverId);
    const targetUserId = String(req.params.userId);
    if (!hasPermission(serverId, req.user!.id, 'KICK_MEMBERS')) {
      res.status(403).json({ error: 'Недостаточно прав для выдачи тайм-аута' });
      return;
    }

    const srv = db.prepare('SELECT owner_id FROM servers WHERE id = ?').get(serverId) as { owner_id: string } | undefined;
    if (!srv) {
      res.status(404).json({ error: 'Сервер не найден' });
      return;
    }
    if (srv.owner_id === targetUserId) {
      res.status(400).json({ error: 'Нельзя выдать тайм-аут владельцу сервера' });
      return;
    }
    if (targetUserId === req.user!.id) {
      res.status(400).json({ error: 'Нельзя выдать тайм-аут самому себе' });
      return;
    }
    if (
      req.user!.id !== srv.owner_id &&
      getMemberHighestRolePosition(serverId, req.user!.id) <= getMemberHighestRolePosition(serverId, targetUserId)
    ) {
      res.status(403).json({ error: 'Нельзя выдать тайм-аут участнику с равной или более высокой ролью' });
      return;
    }

    const durationMinutes = req.body?.durationMinutes;
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 200) : '';
    const targetUser = db.prepare('SELECT display_name, username FROM users WHERE id = ?').get(targetUserId) as
      | { display_name: string; username: string }
      | undefined;

    if (durationMinutes === null || durationMinutes === 0) {
      db.prepare('UPDATE server_members SET timeout_until = NULL WHERE server_id = ? AND user_id = ?').run(
        serverId,
        targetUserId
      );
      addAuditLog(
        serverId,
        req.user!.id,
        'MEMBER_TIMEOUT_REMOVE',
        targetUser?.display_name || targetUser?.username || targetUserId
      );
    } else {
      const mins = Number(durationMinutes);
      if (!Number.isFinite(mins) || mins < 1 || mins > 40320) {
        res.status(400).json({ error: 'Длительность тайм-аута должна быть от 1 минуты до 28 дней' });
        return;
      }
      const until = Date.now() + Math.round(mins) * 60_000;
      db.prepare('UPDATE server_members SET timeout_until = ? WHERE server_id = ? AND user_id = ?').run(
        until,
        serverId,
        targetUserId
      );
      addAuditLog(
        serverId,
        req.user!.id,
        'MEMBER_TIMEOUT',
        targetUser?.display_name || targetUser?.username || targetUserId,
        `${Math.round(mins)} мин.${reason ? ` (${reason})` : ''}`
      );
      gateway.kickFromServerVoice(serverId, targetUserId);
    }

    gateway.broadcastServerUpdate(serverId);
    res.json({ server: getServerFull(serverId) });
  });

  router.post('/:serverId/members/:userId/ban', (req, res) => {
    const serverId = String(req.params.serverId);
    const targetUserId = String(req.params.userId);
    if (!hasPermission(serverId, req.user!.id, 'BAN_MEMBERS')) {
      res.status(403).json({ error: 'Недостаточно прав для блокировки участников' });
      return;
    }

    const srv = db.prepare('SELECT owner_id FROM servers WHERE id = ?').get(serverId) as { owner_id: string } | undefined;
    if (!srv) {
      res.status(404).json({ error: 'Сервер не найден' });
      return;
    }
    if (srv.owner_id === targetUserId) {
      res.status(400).json({ error: 'Нельзя заблокировать владельца сервера' });
      return;
    }
    if (
      req.user!.id !== srv.owner_id &&
      getMemberHighestRolePosition(serverId, req.user!.id) <= getMemberHighestRolePosition(serverId, targetUserId)
    ) {
      res.status(403).json({ error: 'Нельзя заблокировать участника с равной или более высокой ролью' });
      return;
    }

    const bannedUser = db.prepare('SELECT display_name, username FROM users WHERE id = ?').get(targetUserId) as
      | { display_name: string; username: string }
      | undefined;
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 200) : null;
    db.prepare('INSERT OR REPLACE INTO server_bans (server_id, user_id, reason, created_at) VALUES (?, ?, ?, ?)')
      .run(serverId, targetUserId, reason, Date.now());
    db.prepare('DELETE FROM member_roles WHERE server_id = ? AND user_id = ?').run(serverId, targetUserId);
    db.prepare('DELETE FROM server_members WHERE server_id = ? AND user_id = ?').run(serverId, targetUserId);
    addAuditLog(
      serverId,
      req.user!.id,
      'MEMBER_BAN',
      bannedUser?.display_name || bannedUser?.username || targetUserId,
      reason ? `Причина: ${reason}` : null
    );

    gateway.broadcastServerDelete(serverId, [targetUserId]);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server: getServerFull(serverId) });
  });

  router.post('/:serverId/members/:userId/timeout', (req, res) => {
    const serverId = String(req.params.serverId);
    const targetUserId = String(req.params.userId);
    if (!hasPermission(serverId, req.user!.id, 'KICK_MEMBERS')) {
      res.status(403).json({ error: 'Недостаточно прав для выдачи тайм-аута' });
      return;
    }

    const srv = db.prepare('SELECT owner_id FROM servers WHERE id = ?').get(serverId) as { owner_id: string } | undefined;
    if (!srv) {
      res.status(404).json({ error: 'Сервер не найден' });
      return;
    }
    if (srv.owner_id === targetUserId) {
      res.status(400).json({ error: 'Нельзя выдать тайм-аут владельцу сервера' });
      return;
    }
    if (targetUserId === req.user!.id) {
      res.status(400).json({ error: 'Нельзя выдать тайм-аут самому себе' });
      return;
    }
    if (
      req.user!.id !== srv.owner_id &&
      getMemberHighestRolePosition(serverId, req.user!.id) <= getMemberHighestRolePosition(serverId, targetUserId)
    ) {
      res.status(403).json({ error: 'Нельзя выдать тайм-аут участнику с равной или более высокой ролью' });
      return;
    }

    const durationMinutes = req.body?.durationMinutes;
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 200) : '';
    const targetUser = db.prepare('SELECT display_name, username FROM users WHERE id = ?').get(targetUserId) as
      | { display_name: string; username: string }
      | undefined;

    if (durationMinutes === null || durationMinutes === 0) {
      db.prepare('UPDATE server_members SET timeout_until = NULL WHERE server_id = ? AND user_id = ?').run(
        serverId,
        targetUserId
      );
      addAuditLog(
        serverId,
        req.user!.id,
        'MEMBER_TIMEOUT_REMOVE',
        targetUser?.display_name || targetUser?.username || targetUserId
      );
    } else {
      const mins = Number(durationMinutes);
      if (!Number.isFinite(mins) || mins < 1 || mins > 40320) {
        res.status(400).json({ error: 'Длительность тайм-аута должна быть от 1 минуты до 28 дней' });
        return;
      }
      const until = Date.now() + Math.round(mins) * 60_000;
      db.prepare('UPDATE server_members SET timeout_until = ? WHERE server_id = ? AND user_id = ?').run(
        until,
        serverId,
        targetUserId
      );
      addAuditLog(
        serverId,
        req.user!.id,
        'MEMBER_TIMEOUT',
        targetUser?.display_name || targetUser?.username || targetUserId,
        `${Math.round(mins)} мин.${reason ? ` (${reason})` : ''}`
      );
      gateway.kickFromServerVoice(serverId, targetUserId);
    }

    gateway.broadcastServerUpdate(serverId);
    res.json({ server: getServerFull(serverId) });
  });

  // Bans list & Unban
  router.get('/:serverId/bans', (req, res) => {
    const serverId = String(req.params.serverId);
    if (!hasPermission(serverId, req.user!.id, 'BAN_MEMBERS')) {
      res.status(403).json({ error: 'Недостаточно прав для просмотра блокировок' });
      return;
    }
    res.json({ bans: getServerBans(serverId) });
  });

  router.delete('/:serverId/bans/:userId', (req, res) => {
    const serverId = String(req.params.serverId);
    const targetUserId = String(req.params.userId);
    if (!hasPermission(serverId, req.user!.id, 'BAN_MEMBERS')) {
      res.status(403).json({ error: 'Недостаточно прав для снятия блокировки' });
      return;
    }
    const existing = db.prepare('SELECT 1 FROM server_bans WHERE server_id = ? AND user_id = ?').get(serverId, targetUserId);
    if (!existing) {
      res.status(404).json({ error: 'Блокировка не найдена' });
      return;
    }
    const targetUser = db.prepare('SELECT display_name, username FROM users WHERE id = ?').get(targetUserId) as
      | { display_name: string; username: string }
      | undefined;
    db.prepare('DELETE FROM server_bans WHERE server_id = ? AND user_id = ?').run(serverId, targetUserId);
    addAuditLog(serverId, req.user!.id, 'MEMBER_UNBAN', targetUser?.display_name || targetUser?.username || targetUserId);
    res.json({ ok: true });
  });

  // Audit Log
  router.get('/:serverId/audit-logs', (req, res) => {
    const serverId = String(req.params.serverId);
    if (!hasPermission(serverId, req.user!.id, 'MANAGE_SERVER')) {
      res.status(403).json({ error: 'Недостаточно прав для просмотра журнала аудита' });
      return;
    }
    const action = typeof req.query.action === 'string' ? req.query.action : undefined;
    const limit = req.query.limit ? Number(req.query.limit) : 100;
    res.json({ logs: getServerAuditLogs(serverId, action, Number.isFinite(limit) ? limit : 100) });
  });

  // Server Invites
  router.get('/:serverId/invites', (req, res) => {
    const serverId = String(req.params.serverId);
    if (
      !hasPermission(serverId, req.user!.id, 'CREATE_INVITE') &&
      !hasPermission(serverId, req.user!.id, 'MANAGE_SERVER')
    ) {
      res.status(403).json({ error: 'Недостаточно прав для просмотра приглашений' });
      return;
    }

    const rows = db.prepare(`
      SELECT i.*, u.username as creator_username, u.display_name as creator_display_name
      FROM server_invites i
      LEFT JOIN users u ON u.id = i.created_by
      WHERE i.server_id = ?
      ORDER BY i.created_at DESC
    `).all(serverId);

    res.json({ invites: rows.map(toPublicServerInvite) });
  });

  router.post('/:serverId/invites', (req, res) => {
    const serverId = String(req.params.serverId);
    if (
      !hasPermission(serverId, req.user!.id, 'CREATE_INVITE') &&
      !hasPermission(serverId, req.user!.id, 'MANAGE_SERVER')
    ) {
      res.status(403).json({ error: 'Недостаточно прав для создания приглашений' });
      return;
    }

    let maxUses: number | null = 1;
    if (req.body?.maxUses === null) maxUses = null;
    else if (typeof req.body?.maxUses === 'number' && Number.isFinite(req.body.maxUses) && req.body.maxUses > 0) {
      maxUses = Math.floor(req.body.maxUses);
    }

    let code = generateServerInviteCode();
    for (let i = 0; i < 10; i++) {
      if (!db.prepare('SELECT code FROM server_invites WHERE code = ?').get(code)) break;
      code = generateServerInviteCode();
    }

    db.prepare('INSERT INTO server_invites (code, server_id, created_by, max_uses, uses, expires_at, created_at) VALUES (?, ?, ?, ?, 0, NULL, ?)')
      .run(code, serverId, req.user!.id, maxUses, Date.now());

    const row = db.prepare(`
      SELECT i.*, u.username as creator_username, u.display_name as creator_display_name
      FROM server_invites i
      LEFT JOIN users u ON u.id = i.created_by
      WHERE i.code = ?
    `).get(code);

    res.status(201).json({ invite: toPublicServerInvite(row) });
  });

  router.delete('/:serverId/invites/:code', (req, res) => {
    const serverId = String(req.params.serverId);
    const code = String(req.params.code).trim().toUpperCase();
    const existing = db.prepare('SELECT * FROM server_invites WHERE server_id = ? AND UPPER(code) = ?').get(serverId, code) as any;
    if (!existing) {
      res.status(404).json({ error: 'Приглашение не найдено' });
      return;
    }
    if (existing.created_by !== req.user!.id && !hasPermission(serverId, req.user!.id, 'MANAGE_SERVER')) {
      res.status(403).json({ error: 'Недостаточно прав для удаления приглашения' });
      return;
    }
    db.prepare('DELETE FROM server_invites WHERE code = ?').run(existing.code);
    res.json({ ok: true });
  });

  // Server Emojis
  router.post('/:serverId/emojis', (req, res, next) => {
    if (!hasPermission(String(req.params.serverId), req.user!.id, 'MANAGE_SERVER')) {
      res.status(403).json({ error: 'Недостаточно прав для загрузки эмодзи' });
      return;
    }
    next();
  }, handleEmojiUpload, (req, res) => {
    const serverId = String(req.params.serverId);
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!EMOJI_NAME_REGEX.test(name)) {
      if (req.file) safeRemoveFile(`/uploads/emojis/${req.file.filename}`);
      res.status(400).json({ error: 'Имя эмодзи: 2–32 символа (латиница, цифры, _)' });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'Файл изображения не передан' });
      return;
    }

    const id = crypto.randomUUID();
    const imageUrl = `/uploads/emojis/${req.file.filename}`;
    db.prepare('INSERT INTO server_emojis (id, server_id, name, image_url, uploaded_by, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, serverId, name, imageUrl, req.user!.id, Date.now());

    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.status(201).json({ server });
  });

  router.delete('/:serverId/emojis/:emojiId', (req, res) => {
    const serverId = String(req.params.serverId);
    const emojiId = String(req.params.emojiId);
    if (!hasPermission(serverId, req.user!.id, 'MANAGE_SERVER')) {
      res.status(403).json({ error: 'Недостаточно прав для удаления эмодзи' });
      return;
    }
    const existing = db.prepare('SELECT image_url FROM server_emojis WHERE id = ? AND server_id = ?').get(emojiId, serverId) as
      | { image_url: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Эмодзи не найден' });
      return;
    }
    safeRemoveFile(existing.image_url);
    db.prepare('DELETE FROM server_emojis WHERE id = ? AND server_id = ?').run(emojiId, serverId);
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  // Upload or remove server banner
  router.post('/:serverId/banner', (req, res, next) => {
    if (!hasPermission(String(req.params.serverId), req.user!.id, 'MANAGE_SERVER')) {
      res.status(403).json({ error: 'Недостаточно прав для изменения баннера сервера' });
      return;
    }
    next();
  }, handleIconUpload, (req, res) => {
    const serverId = String(req.params.serverId);
    if (!req.file) {
      res.status(400).json({ error: 'Файл изображения не передан' });
      return;
    }
    const existing = db.prepare('SELECT banner_url FROM servers WHERE id = ?').get(serverId) as
      | { banner_url: string | null }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Сервер не найден' });
      return;
    }
    safeRemoveFile(existing.banner_url);
    const nextUrl = `/uploads/servers/${req.file.filename}`;
    db.prepare('UPDATE servers SET banner_url = ? WHERE id = ?').run(nextUrl, serverId);
    addAuditLog(serverId, req.user!.id, 'SERVER_UPDATE', 'Баннер сервера', 'Обновлён баннер сервера');
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  router.delete('/:serverId/banner', (req, res) => {
    const serverId = String(req.params.serverId);
    if (!hasPermission(serverId, req.user!.id, 'MANAGE_SERVER')) {
      res.status(403).json({ error: 'Недостаточно прав для удаления баннера сервера' });
      return;
    }
    const existing = db.prepare('SELECT banner_url FROM servers WHERE id = ?').get(serverId) as
      | { banner_url: string | null }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Сервер не найден' });
      return;
    }
    safeRemoveFile(existing.banner_url);
    db.prepare('UPDATE servers SET banner_url = NULL WHERE id = ?').run(serverId);
    addAuditLog(serverId, req.user!.id, 'SERVER_UPDATE', 'Баннер сервера', 'Удалён баннер сервера');
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  // Server Stickers
  router.post('/:serverId/stickers', (req, res, next) => {
    if (!hasPermission(String(req.params.serverId), req.user!.id, 'MANAGE_SERVER')) {
      res.status(403).json({ error: 'Недостаточно прав для загрузки стикеров' });
      return;
    }
    next();
  }, handleStickerUpload, (req, res) => {
    const serverId = String(req.params.serverId);
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (name.length < 2 || name.length > 32) {
      if (req.file) safeRemoveFile(`/uploads/stickers/${req.file.filename}`);
      res.status(400).json({ error: 'Название стикера: 2–32 символа' });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'Файл изображения не передан' });
      return;
    }

    const id = crypto.randomUUID();
    const imageUrl = `/uploads/stickers/${req.file.filename}`;
    db.prepare('INSERT INTO server_stickers (id, server_id, name, image_url, uploaded_by, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, serverId, name, imageUrl, req.user!.id, Date.now());

    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.status(201).json({ server });
  });

  router.delete('/:serverId/stickers/:stickerId', (req, res) => {
    const serverId = String(req.params.serverId);
    const stickerId = String(req.params.stickerId);
    if (!hasPermission(serverId, req.user!.id, 'MANAGE_SERVER')) {
      res.status(403).json({ error: 'Недостаточно прав для удаления стикеров' });
      return;
    }
    const existing = db.prepare('SELECT image_url FROM server_stickers WHERE id = ? AND server_id = ?').get(stickerId, serverId) as
      | { image_url: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Стикер не найден' });
      return;
    }
    safeRemoveFile(existing.image_url);
    db.prepare('DELETE FROM server_stickers WHERE id = ? AND server_id = ?').run(stickerId, serverId);
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  // Upload or remove server banner
  router.post('/:serverId/banner', (req, res, next) => {
    if (!hasPermission(String(req.params.serverId), req.user!.id, 'MANAGE_SERVER')) {
      res.status(403).json({ error: 'Недостаточно прав для изменения баннера сервера' });
      return;
    }
    next();
  }, handleIconUpload, (req, res) => {
    const serverId = String(req.params.serverId);
    if (!req.file) {
      res.status(400).json({ error: 'Файл изображения не передан' });
      return;
    }
    const existing = db.prepare('SELECT banner_url FROM servers WHERE id = ?').get(serverId) as
      | { banner_url: string | null }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Сервер не найден' });
      return;
    }
    safeRemoveFile(existing.banner_url);
    const nextUrl = `/uploads/servers/${req.file.filename}`;
    db.prepare('UPDATE servers SET banner_url = ? WHERE id = ?').run(nextUrl, serverId);
    addAuditLog(serverId, req.user!.id, 'SERVER_UPDATE', 'Баннер сервера', 'Обновлён баннер сервера');
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  router.delete('/:serverId/banner', (req, res) => {
    const serverId = String(req.params.serverId);
    if (!hasPermission(serverId, req.user!.id, 'MANAGE_SERVER')) {
      res.status(403).json({ error: 'Недостаточно прав для удаления баннера сервера' });
      return;
    }
    const existing = db.prepare('SELECT banner_url FROM servers WHERE id = ?').get(serverId) as
      | { banner_url: string | null }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Сервер не найден' });
      return;
    }
    safeRemoveFile(existing.banner_url);
    db.prepare('UPDATE servers SET banner_url = NULL WHERE id = ?').run(serverId);
    addAuditLog(serverId, req.user!.id, 'SERVER_UPDATE', 'Баннер сервера', 'Удалён баннер сервера');
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  // Server Soundboard
  router.post('/:serverId/sounds', (req, res, next) => {
    if (!hasPermission(String(req.params.serverId), req.user!.id, 'MANAGE_SERVER')) {
      res.status(403).json({ error: 'Недостаточно прав для загрузки звуков' });
      return;
    }
    next();
  }, handleSoundUpload, (req, res) => {
    const serverId = String(req.params.serverId);
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const emoji = typeof req.body?.emoji === 'string' && req.body.emoji.trim()
      ? req.body.emoji.trim().slice(0, 8)
      : '🔊';
    if (name.length < 1 || name.length > 32) {
      if (req.file) safeRemoveFile(`/uploads/sounds/${req.file.filename}`);
      res.status(400).json({ error: 'Название звука: 1–32 символа' });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'Аудиофайл не передан' });
      return;
    }

    const id = crypto.randomUUID();
    const audioUrl = `/uploads/sounds/${req.file.filename}`;
    db.prepare('INSERT INTO server_sounds (id, server_id, name, emoji, audio_url, uploaded_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(id, serverId, name, emoji, audioUrl, req.user!.id, Date.now());
    addAuditLog(serverId, req.user!.id, 'SOUND_CREATE', name);

    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.status(201).json({ server });
  });

  router.delete('/:serverId/sounds/:soundId', (req, res) => {
    const serverId = String(req.params.serverId);
    const soundId = String(req.params.soundId);
    if (!hasPermission(serverId, req.user!.id, 'MANAGE_SERVER')) {
      res.status(403).json({ error: 'Недостаточно прав для удаления звуков' });
      return;
    }
    const existing = db.prepare('SELECT name, audio_url FROM server_sounds WHERE id = ? AND server_id = ?').get(soundId, serverId) as
      | { name: string; audio_url: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Звук не найден' });
      return;
    }
    safeRemoveFile(existing.audio_url);
    db.prepare('DELETE FROM server_sounds WHERE id = ? AND server_id = ?').run(soundId, serverId);
    addAuditLog(serverId, req.user!.id, 'SOUND_DELETE', existing.name);
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  // Upload or remove server banner
  router.post('/:serverId/banner', (req, res, next) => {
    if (!hasPermission(String(req.params.serverId), req.user!.id, 'MANAGE_SERVER')) {
      res.status(403).json({ error: 'Недостаточно прав для изменения баннера сервера' });
      return;
    }
    next();
  }, handleIconUpload, (req, res) => {
    const serverId = String(req.params.serverId);
    if (!req.file) {
      res.status(400).json({ error: 'Файл изображения не передан' });
      return;
    }
    const existing = db.prepare('SELECT banner_url FROM servers WHERE id = ?').get(serverId) as
      | { banner_url: string | null }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Сервер не найден' });
      return;
    }
    safeRemoveFile(existing.banner_url);
    const nextUrl = `/uploads/servers/${req.file.filename}`;
    db.prepare('UPDATE servers SET banner_url = ? WHERE id = ?').run(nextUrl, serverId);
    addAuditLog(serverId, req.user!.id, 'SERVER_UPDATE', 'Баннер сервера', 'Обновлён баннер сервера');
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  router.delete('/:serverId/banner', (req, res) => {
    const serverId = String(req.params.serverId);
    if (!hasPermission(serverId, req.user!.id, 'MANAGE_SERVER')) {
      res.status(403).json({ error: 'Недостаточно прав для удаления баннера сервера' });
      return;
    }
    const existing = db.prepare('SELECT banner_url FROM servers WHERE id = ?').get(serverId) as
      | { banner_url: string | null }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Сервер не найден' });
      return;
    }
    safeRemoveFile(existing.banner_url);
    db.prepare('UPDATE servers SET banner_url = NULL WHERE id = ?').run(serverId);
    addAuditLog(serverId, req.user!.id, 'SERVER_UPDATE', 'Баннер сервера', 'Удалён баннер сервера');
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  // Member server nickname
  router.put('/:serverId/members/me/nickname', (req, res) => {
    const serverId = String(req.params.serverId);
    const userId = req.user!.id;
    const member = db
      .prepare('SELECT user_id FROM server_members WHERE server_id = ? AND user_id = ?')
      .get(serverId, userId);
    if (!member) {
      res.status(403).json({ error: 'Вы не состоите на этом сервере' });
      return;
    }
    const raw = req.body?.nickname;
    const clean = typeof raw === 'string' ? raw.trim().slice(0, 32) : '';
    db.prepare('UPDATE server_members SET nickname = ? WHERE server_id = ? AND user_id = ?').run(
      clean || null,
      serverId,
      userId
    );
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  // Server Webhooks
  router.get('/:serverId/webhooks', (req, res) => {
    const serverId = String(req.params.serverId);
    if (!hasPermission(serverId, req.user!.id, 'MANAGE_SERVER') && !hasPermission(serverId, req.user!.id, 'MANAGE_CHANNELS')) {
      res.status(403).json({ error: 'Недостаточно прав для просмотра вебхуков' });
      return;
    }
    res.json({ webhooks: getServerWebhooks(serverId) });
  });

  router.post('/:serverId/webhooks', (req, res) => {
    const serverId = String(req.params.serverId);
    if (!hasPermission(serverId, req.user!.id, 'MANAGE_SERVER') && !hasPermission(serverId, req.user!.id, 'MANAGE_CHANNELS')) {
      res.status(403).json({ error: 'Недостаточно прав для создания вебхука' });
      return;
    }
    const channelId = typeof req.body?.channelId === 'string' ? req.body.channelId : '';
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 32) : '';
    if (!channelId || !name) {
      res.status(400).json({ error: 'Укажите канал и название вебхука' });
      return;
    }
    const ch = db
      .prepare('SELECT id FROM channels WHERE id = ? AND server_id = ? AND type = ?')
      .get(channelId, serverId, 'text');
    if (!ch) {
      res.status(400).json({ error: 'Текстовый канал не найден на этом сервере' });
      return;
    }
    const webhook = createChannelWebhook(serverId, channelId, name, null, req.user!.id);
    addAuditLog(serverId, req.user!.id, 'SERVER_UPDATE', name, 'Создан вебхук');
    res.status(201).json({ webhook });
  });

  router.delete('/:serverId/webhooks/:webhookId', (req, res) => {
    const serverId = String(req.params.serverId);
    const webhookId = String(req.params.webhookId);
    if (!hasPermission(serverId, req.user!.id, 'MANAGE_SERVER') && !hasPermission(serverId, req.user!.id, 'MANAGE_CHANNELS')) {
      res.status(403).json({ error: 'Недостаточно прав для удаления вебхука' });
      return;
    }
    const ok = deleteChannelWebhook(serverId, webhookId);
    if (!ok) {
      res.status(404).json({ error: 'Вебхук не найден' });
      return;
    }
    res.json({ ok: true });
  });

  // Update server AutoMod config
  router.put('/:serverId/automod', (req, res) => {
    const serverId = String(req.params.serverId);
    if (!hasPermission(serverId, req.user!.id, 'MANAGE_SERVER')) {
      res.status(403).json({ error: 'Недостаточно прав для настройки AutoMod' });
      return;
    }
    const rawWords = Array.isArray(req.body?.bannedWords) ? req.body.bannedWords : [];
    const bannedWords = Array.from(
      new Set(
        rawWords
          .filter((w: unknown): w is string => typeof w === 'string' && w.trim().length > 0)
          .map((w: string) => w.trim().slice(0, 40))
      )
    ).slice(0, 100);
    const maxMentionsRaw = Number(req.body?.maxMentions ?? 0);
    const config = {
      enabled: Boolean(req.body?.enabled),
      bannedWords,
      blockLinks: Boolean(req.body?.blockLinks),
      maxMentions: Number.isFinite(maxMentionsRaw)
        ? Math.max(0, Math.min(20, Math.floor(maxMentionsRaw)))
        : 0,
      action: req.body?.action === 'timeout' ? 'timeout' : 'block'
    };
    db.prepare('UPDATE servers SET automod_config = ? WHERE id = ?').run(JSON.stringify(config), serverId);
    addAuditLog(
      serverId,
      req.user!.id,
      'AUTOMOD_UPDATE',
      'AutoMod',
      config.enabled
        ? `Слов: ${config.bannedWords.length}, ссылки: ${config.blockLinks ? 'блок' : 'ок'}, @: ${config.maxMentions}`
        : 'Выключен'
    );
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  // Scheduled Server Events
  router.post('/:serverId/events', (req, res) => {
    const serverId = String(req.params.serverId);
    if (!hasPermission(serverId, req.user!.id, 'MANAGE_CHANNELS') && !hasPermission(serverId, req.user!.id, 'MANAGE_SERVER')) {
      res.status(403).json({ error: 'Недостаточно прав для создания события' });
      return;
    }
    const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 100) : '';
    const description = typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 500) : '';
    const location = typeof req.body?.location === 'string' ? req.body.location.trim().slice(0, 120) : '';
    const channelId = typeof req.body?.channelId === 'string' && req.body.channelId.trim() ? req.body.channelId.trim() : null;
    const startsAt = Number(req.body?.startsAt);
    if (title.length < 2) {
      res.status(400).json({ error: 'Название события должно содержать минимум 2 символа' });
      return;
    }
    if (!Number.isFinite(startsAt)) {
      res.status(400).json({ error: 'Укажите корректную дату и время события' });
      return;
    }
    const id = crypto.randomUUID();
    db.prepare(
      "INSERT INTO server_events (id, server_id, creator_id, title, description, location, channel_id, starts_at, status, interested_user_ids, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'scheduled', ?, ?)"
    ).run(id, serverId, req.user!.id, title, description, location, channelId, Math.floor(startsAt), JSON.stringify([req.user!.id]), Date.now());
    addAuditLog(serverId, req.user!.id, 'SERVER_UPDATE', title, 'Создано событие');
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.status(201).json({ server, eventId: id });
  });

  router.post('/:serverId/events/:eventId/interest', (req, res) => {
    const serverId = String(req.params.serverId);
    const eventId = String(req.params.eventId);
    if (!isServerMember(serverId, req.user!.id)) {
      res.status(403).json({ error: 'Нет доступа к серверу' });
      return;
    }
    const row = db
      .prepare('SELECT interested_user_ids FROM server_events WHERE id = ? AND server_id = ?')
      .get(eventId, serverId) as { interested_user_ids: string } | undefined;
    if (!row) {
      res.status(404).json({ error: 'Событие не найдено' });
      return;
    }
    let list: string[] = [];
    try {
      const p = JSON.parse(row.interested_user_ids);
      if (Array.isArray(p)) list = p.filter((x): x is string => typeof x === 'string');
    } catch {
      list = [];
    }
    const uid = req.user!.id;
    const next = list.includes(uid) ? list.filter((id) => id !== uid) : [...list, uid];
    db.prepare('UPDATE server_events SET interested_user_ids = ? WHERE id = ? AND server_id = ?').run(
      JSON.stringify(next),
      eventId,
      serverId
    );
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  router.patch('/:serverId/events/:eventId', (req, res) => {
    const serverId = String(req.params.serverId);
    const eventId = String(req.params.eventId);
    const row = db
      .prepare('SELECT creator_id FROM server_events WHERE id = ? AND server_id = ?')
      .get(eventId, serverId) as { creator_id: string } | undefined;
    if (!row) {
      res.status(404).json({ error: 'Событие не найдено' });
      return;
    }
    const canManage =
      row.creator_id === req.user!.id ||
      hasPermission(serverId, req.user!.id, 'MANAGE_CHANNELS') ||
      hasPermission(serverId, req.user!.id, 'MANAGE_SERVER');
    if (!canManage) {
      res.status(403).json({ error: 'Недостаточно прав для изменения события' });
      return;
    }
    const status = req.body?.status;
    if (status === 'scheduled' || status === 'active' || status === 'ended') {
      db.prepare('UPDATE server_events SET status = ? WHERE id = ? AND server_id = ?').run(status, eventId, serverId);
    }
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  router.delete('/:serverId/events/:eventId', (req, res) => {
    const serverId = String(req.params.serverId);
    const eventId = String(req.params.eventId);
    const row = db
      .prepare('SELECT creator_id FROM server_events WHERE id = ? AND server_id = ?')
      .get(eventId, serverId) as { creator_id: string } | undefined;
    if (!row) {
      res.status(404).json({ error: 'Событие не найдено' });
      return;
    }
    const canManage =
      row.creator_id === req.user!.id ||
      hasPermission(serverId, req.user!.id, 'MANAGE_CHANNELS') ||
      hasPermission(serverId, req.user!.id, 'MANAGE_SERVER');
    if (!canManage) {
      res.status(403).json({ error: 'Недостаточно прав для удаления события' });
      return;
    }
    db.prepare('DELETE FROM server_events WHERE id = ? AND server_id = ?').run(eventId, serverId);
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  // Forum Posts
  router.get('/:serverId/channels/:channelId/forum-posts', (req, res) => {
    const serverId = String(req.params.serverId);
    const channelId = String(req.params.channelId);
    if (!isServerMember(serverId, req.user!.id)) {
      res.status(403).json({ error: 'Нет доступа к серверу' });
      return;
    }
    res.json({ posts: getForumPosts(serverId, channelId) });
  });

  router.post('/:serverId/channels/:channelId/forum-posts', (req, res) => {
    const serverId = String(req.params.serverId);
    const channelId = String(req.params.channelId);
    if (!isServerMember(serverId, req.user!.id)) {
      res.status(403).json({ error: 'Нет доступа к серверу' });
      return;
    }
    if (!hasChannelPermission(serverId, channelId, req.user!.id, 'SEND_MESSAGES')) {
      res.status(403).json({ error: 'Недостаточно прав для создания темы' });
      return;
    }
    const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 100) : '';
    const content = typeof req.body?.content === 'string' ? req.body.content.trim().slice(0, 4000) : '';
    const rawTags = Array.isArray(req.body?.tags) ? req.body.tags : [];
    const tags: string[] = Array.from(
      new Set<string>(
        rawTags
          .filter((t: unknown): t is string => typeof t === 'string' && t.trim().length > 0)
          .map((t: string) => t.trim().slice(0, 24))
      )
    ).slice(0, 5);
    if (title.length < 2 || !content) {
      res.status(400).json({ error: 'Укажите заголовок (от 2 символов) и текст публикации' });
      return;
    }
    const post = createForumPost({
      serverId,
      channelId,
      authorId: req.user!.id,
      title,
      content,
      tags
    });
    res.status(201).json({ post });
  });

  router.patch('/:serverId/channels/:channelId/forum-posts/:postId', (req, res) => {
    const serverId = String(req.params.serverId);
    const channelId = String(req.params.channelId);
    const postId = String(req.params.postId);
    const row = db
      .prepare('SELECT author_id FROM forum_posts WHERE id = ? AND server_id = ? AND channel_id = ?')
      .get(postId, serverId, channelId) as { author_id: string } | undefined;
    if (!row) {
      res.status(404).json({ error: 'Тема не найдена' });
      return;
    }
    const isMod = hasPermission(serverId, req.user!.id, 'MANAGE_MESSAGES');
    if (!isMod && row.author_id !== req.user!.id) {
      res.status(403).json({ error: 'Недостаточно прав' });
      return;
    }
    if (req.body?.locked !== undefined) {
      db.prepare('UPDATE forum_posts SET locked = ? WHERE id = ?').run(req.body.locked ? 1 : 0, postId);
    }
    if (req.body?.pinned !== undefined && isMod) {
      db.prepare('UPDATE forum_posts SET pinned = ? WHERE id = ?').run(req.body.pinned ? 1 : 0, postId);
    }
    const post = getForumPosts(serverId, channelId).find((p) => p.id === postId);
    res.json({ post });
  });

  router.delete('/:serverId/channels/:channelId/forum-posts/:postId', (req, res) => {
    const serverId = String(req.params.serverId);
    const channelId = String(req.params.channelId);
    const postId = String(req.params.postId);
    const row = db
      .prepare('SELECT author_id FROM forum_posts WHERE id = ? AND server_id = ? AND channel_id = ?')
      .get(postId, serverId, channelId) as { author_id: string } | undefined;
    if (!row) {
      res.status(404).json({ error: 'Тема не найдена' });
      return;
    }
    const isMod = hasPermission(serverId, req.user!.id, 'MANAGE_MESSAGES');
    if (!isMod && row.author_id !== req.user!.id) {
      res.status(403).json({ error: 'Недостаточно прав для удаления темы' });
      return;
    }
    db.prepare('DELETE FROM messages WHERE channel_id = ?').run(`forum:${postId}`);
    db.prepare('DELETE FROM forum_posts WHERE id = ?').run(postId);
    res.json({ ok: true });
  });

  // Per-server profile (nickname, bio, avatar, banner)
  router.put('/:serverId/members/me/profile', (req, res) => {
    const serverId = String(req.params.serverId);
    const userId = req.user!.id;
    const member = db
      .prepare('SELECT user_id FROM server_members WHERE server_id = ? AND user_id = ?')
      .get(serverId, userId);
    if (!member) {
      res.status(403).json({ error: 'Вы не состоите на этом сервере' });
      return;
    }
    const updates: string[] = [];
    const params: Array<string | null> = [];
    if (req.body?.nickname !== undefined) {
      const clean = typeof req.body.nickname === 'string' ? req.body.nickname.trim().slice(0, 32) : '';
      updates.push('nickname = ?');
      params.push(clean || null);
    }
    if (req.body?.bio !== undefined) {
      const clean = typeof req.body.bio === 'string' ? req.body.bio.trim().slice(0, 300) : '';
      updates.push('bio = ?');
      params.push(clean || null);
    }
    if (req.body?.avatarUrl === null) {
      updates.push('avatar_url = NULL');
    }
    if (req.body?.bannerUrl === null) {
      updates.push('banner_url = NULL');
    }
    if (updates.length > 0) {
      params.push(serverId, userId);
      db.prepare(`UPDATE server_members SET ${updates.join(', ')} WHERE server_id = ? AND user_id = ?`).run(...params);
    }
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  router.post('/:serverId/members/me/avatar', handleIconUpload, (req, res) => {
    const serverId = String(req.params.serverId);
    const userId = req.user!.id;
    if (!isServerMember(serverId, userId)) {
      res.status(403).json({ error: 'Вы не состоите на этом сервере' });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'Файл не передан' });
      return;
    }
    const avatarUrl = `/uploads/servers/${req.file.filename}`;
    db.prepare('UPDATE server_members SET avatar_url = ? WHERE server_id = ? AND user_id = ?').run(
      avatarUrl,
      serverId,
      userId
    );
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  router.post('/:serverId/members/me/banner', handleIconUpload, (req, res) => {
    const serverId = String(req.params.serverId);
    const userId = req.user!.id;
    if (!isServerMember(serverId, userId)) {
      res.status(403).json({ error: 'Вы не состоите на этом сервере' });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'Файл не передан' });
      return;
    }
    const bannerUrl = `/uploads/servers/${req.file.filename}`;
    db.prepare('UPDATE server_members SET banner_url = ? WHERE server_id = ? AND user_id = ?').run(
      bannerUrl,
      serverId,
      userId
    );
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  // Server Onboarding (Rules & self-assign roles)
  router.put('/:serverId/onboarding', (req, res) => {
    const serverId = String(req.params.serverId);
    if (!hasPermission(serverId, req.user!.id, 'MANAGE_SERVER')) {
      res.status(403).json({ error: 'Недостаточно прав для настройки онбординга' });
      return;
    }
    const validRoleIds = new Set(
      (db.prepare('SELECT id FROM roles WHERE server_id = ?').all(serverId) as Array<{ id: string }>).map((r) => r.id)
    );
    const parsed = parseOnboardingConfig(JSON.stringify(req.body ?? {}));
    parsed.selectableRoleIds = parsed.selectableRoleIds.filter((id) => validRoleIds.has(id));
    db.prepare('UPDATE servers SET onboarding_json = ? WHERE id = ?').run(JSON.stringify(parsed), serverId);
    addAuditLog(serverId, req.user!.id, 'SERVER_UPDATE', 'Онбординг', parsed.enabled ? 'Включён' : 'Выключен');
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server, onboarding: parsed });
  });

  router.post('/:serverId/onboarding/complete', (req, res) => {
    const serverId = String(req.params.serverId);
    const userId = req.user!.id;
    if (!isServerMember(serverId, userId)) {
      res.status(403).json({ error: 'Вы не состоите на этом сервере' });
      return;
    }
    const ob = getServerOnboardingConfig(serverId);
    const allowed = new Set(ob.selectableRoleIds);
    const requested: string[] = Array.isArray(req.body?.roleIds)
      ? req.body.roleIds.filter((id: any) => typeof id === 'string' && allowed.has(id))
      : [];

    db.exec('BEGIN;');
    try {
      db.prepare('UPDATE server_members SET onboarding_completed = 1 WHERE server_id = ? AND user_id = ?').run(
        serverId,
        userId
      );
      for (const roleId of requested) {
        db.prepare('INSERT OR IGNORE INTO member_roles (server_id, user_id, role_id) VALUES (?, ?, ?)').run(
          serverId,
          userId,
          roleId
        );
      }
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      res.status(500).json({ error: 'Не удалось завершить онбординг' });
      return;
    }

    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ server });
  });

  // Server Bots (Bot API accounts, tokens & custom slash commands)
  router.get('/:serverId/bots', (req, res) => {
    const serverId = String(req.params.serverId);
    if (!hasPermission(serverId, req.user!.id, 'MANAGE_SERVER')) {
      res.status(403).json({ error: 'Недостаточно прав для просмотра ботов' });
      return;
    }
    res.json({ bots: getServerBots(serverId, true) });
  });

  router.post('/:serverId/bots', (req, res) => {
    const serverId = String(req.params.serverId);
    if (!hasPermission(serverId, req.user!.id, 'MANAGE_SERVER')) {
      res.status(403).json({ error: 'Недостаточно прав для создания бота' });
      return;
    }
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 32) : '';
    if (name.length < 2) {
      res.status(400).json({ error: 'Имя бота должно содержать не менее 2 символов' });
      return;
    }
    const commands = parseBotCommands(JSON.stringify(Array.isArray(req.body?.commands) ? req.body.commands : []));
    const botId = crypto.randomUUID();
    const botUserId = `bot-${crypto.randomUUID()}`;
    const username = `bot_${botId.slice(0, 8)}`;
    const token = `dvbot_${crypto.randomBytes(24).toString('hex')}`;
    const now = Date.now();

    db.exec('BEGIN;');
    try {
      db.prepare(
        `INSERT INTO users (id, username, display_name, email, password_hash, banner_color, bio, pronouns, status, custom_status, is_admin, is_bot, created_at)
         VALUES (?, ?, ?, NULL, ?, '#5865f2', 'Бот сервера Дисковод', '', 'online', '', 0, 1, ?)`
      ).run(botUserId, username, name, `!bot:${crypto.randomBytes(16).toString('hex')}`, now);
      db.prepare(
        'INSERT INTO server_members (server_id, user_id, joined_at, onboarding_completed) VALUES (?, ?, ?, 1)'
      ).run(serverId, botUserId, now);
      db.prepare(
        'INSERT INTO server_bots (id, server_id, bot_user_id, token, commands_json, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).run(botId, serverId, botUserId, token, JSON.stringify(commands), req.user!.id, now);
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      console.error('[Bots] Create error:', err);
      res.status(500).json({ error: 'Не удалось создать бота' });
      return;
    }

    const botUserRow = db.prepare('SELECT * FROM users WHERE id = ?').get(botUserId) as any;
    if (botUserRow) {
      gateway.broadcastUserUpdate(botUserRow);
    }
    addAuditLog(serverId, req.user!.id, 'SERVER_UPDATE', `Бот: ${name}`, 'Создан бот сервера');
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.status(201).json({
      bot: {
        id: botId,
        serverId,
        userId: botUserId,
        name,
        avatarUrl: null,
        token,
        commands,
        createdAt: now
      },
      server
    });
  });

  router.patch('/:serverId/bots/:botId', (req, res) => {
    const serverId = String(req.params.serverId);
    const botId = String(req.params.botId);
    if (!hasPermission(serverId, req.user!.id, 'MANAGE_SERVER')) {
      res.status(403).json({ error: 'Недостаточно прав для изменения бота' });
      return;
    }
    const existing = db
      .prepare('SELECT id, bot_user_id FROM server_bots WHERE id = ? AND server_id = ?')
      .get(botId, serverId) as { id: string; bot_user_id: string } | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Бот не найден' });
      return;
    }

    if (typeof req.body?.name === 'string') {
      const cleanName = req.body.name.trim().slice(0, 32);
      if (cleanName.length >= 2) {
        db.prepare('UPDATE users SET display_name = ? WHERE id = ?').run(cleanName, existing.bot_user_id);
        const uRow = db.prepare('SELECT * FROM users WHERE id = ?').get(existing.bot_user_id) as any;
        if (uRow) gateway.broadcastUserUpdate(uRow);
      }
    }
    if (Array.isArray(req.body?.commands)) {
      const commands = parseBotCommands(JSON.stringify(req.body.commands));
      db.prepare('UPDATE server_bots SET commands_json = ? WHERE id = ?').run(JSON.stringify(commands), botId);
    }

    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    const bot = getServerBots(serverId, true).find((b) => b.id === botId) || null;
    res.json({ bot, server });
  });

  router.delete('/:serverId/bots/:botId', (req, res) => {
    const serverId = String(req.params.serverId);
    const botId = String(req.params.botId);
    if (!hasPermission(serverId, req.user!.id, 'MANAGE_SERVER')) {
      res.status(403).json({ error: 'Недостаточно прав для удаления бота' });
      return;
    }
    const existing = db
      .prepare('SELECT id, bot_user_id FROM server_bots WHERE id = ? AND server_id = ?')
      .get(botId, serverId) as { id: string; bot_user_id: string } | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Бот не найден' });
      return;
    }
    db.exec('BEGIN;');
    try {
      db.prepare('DELETE FROM server_bots WHERE id = ?').run(botId);
      db.prepare('DELETE FROM server_members WHERE server_id = ? AND user_id = ?').run(serverId, existing.bot_user_id);
      db.prepare('DELETE FROM users WHERE id = ? AND is_bot = 1').run(existing.bot_user_id);
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      res.status(500).json({ error: 'Не удалось удалить бота' });
      return;
    }
    const server = getServerFull(serverId);
    gateway.broadcastServerUpdate(serverId);
    res.json({ ok: true, server });
  });

  return router;
}
