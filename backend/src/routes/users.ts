import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { Router } from 'express';
import multer from 'multer';
import { UPLOADS_DIR } from '../config.js';
import {
  acceptFriendRequest,
  addBookmark,
  blockUser,
  db,
  getRelationship,
  getRelationshipsForUser,
  getUserBookmarkedIds,
  getUserBookmarks,
  getUserNote,
  removeBookmark,
  removeRelationship,
  sendFriendRequest,
  setUserNote,
  unblockUser
} from '../db/index.js';
import { sendPushToUsers } from '../utils/push.js';
import { requireAuth } from '../middleware/auth.js';
import type { UserRow, UserStatus } from '../types.js';
import { toPublicUser } from '../utils/auth.js';
import type { GatewayController } from '../ws/gateway.js';

const AVATARS_DIR = path.resolve(UPLOADS_DIR, 'avatars');
const BANNERS_DIR = path.resolve(UPLOADS_DIR, 'banners');
fs.mkdirSync(AVATARS_DIR, { recursive: true });
fs.mkdirSync(BANNERS_DIR, { recursive: true });

const ALLOWED_IMAGE_MIME: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/gif': '.gif',
  'image/webp': '.webp'
};

const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;
const ALLOWED_STATUSES: UserStatus[] = ['online', 'idle', 'dnd', 'invisible'];
const ALLOWED_NAME_EFFECTS = new Set(['solid', 'gradient', 'neon', 'toon', 'pop', 'gummy', 'prism']);
const ALLOWED_CLIENT_THEMES = new Set([
  'ash',
  'onyx',
  'midnight',
  'twilight',
  'sunset',
  'cyberpunk',
  'ocean',
  'emerald',
  'sakura',
  'custom'
]);

function safeRemoveUploadedFile(url: string | null | undefined) {
  if (!url || !url.startsWith('/uploads/')) return;
  const relative = url.slice('/uploads/'.length);
  const resolved = path.resolve(UPLOADS_DIR, relative);
  if (!resolved.startsWith(UPLOADS_DIR)) return;
  try {
    if (fs.existsSync(resolved)) {
      fs.unlinkSync(resolved);
    }
  } catch (err) {
    console.warn('[Uploads] Failed to delete old file:', resolved, err);
  }
}

function makeImageUpload(destDir: string, maxBytes: number) {
  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => {
      cb(null, destDir);
    },
    filename: (req, file, cb) => {
      const ext = ALLOWED_IMAGE_MIME[file.mimetype] || '.png';
      const userId = req.user?.id || 'anon';
      const unique = crypto.randomBytes(6).toString('hex');
      cb(null, `${userId}-${Date.now()}-${unique}${ext}`);
    }
  });

  return multer({
    storage,
    limits: { fileSize: maxBytes },
    fileFilter: (_req, file, cb) => {
      if (ALLOWED_IMAGE_MIME[file.mimetype]) {
        cb(null, true);
      } else {
        cb(new Error('Поддерживаются только изображения (JPG, PNG, GIF, WebP)'));
      }
    }
  });
}

const avatarUpload = makeImageUpload(AVATARS_DIR, 10 * 1024 * 1024);
const bannerUpload = makeImageUpload(BANNERS_DIR, 15 * 1024 * 1024);

function handleUploadSingle(
  upload: multer.Multer,
  fieldName: string
): express.RequestHandler {
  return (req, res, next) => {
    upload.single(fieldName)(req, res, (err: any) => {
      if (err) {
        if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
          res.status(400).json({ error: 'Файл слишком большой' });
          return;
        }
        res.status(400).json({ error: err?.message || 'Ошибка загрузки файла' });
        return;
      }
      next();
    });
  };
}

export function createUsersRouter(gateway: GatewayController): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', (_req, res) => {
    const rows = db.prepare('SELECT * FROM users ORDER BY created_at ASC').all() as unknown as UserRow[];
    const users = rows.map((row) => ({
      ...toPublicUser(row),
      status: gateway.getEffectiveStatus(row)
    }));
    res.json({ users });
  });

  router.patch('/me', (req, res) => {
    const user = req.user!;
    const {
      displayName,
      pronouns,
      bio,
      bannerColor,
      customStatus,
      customStatusExpiresAt,
      status,
      profileThemePrimary,
      profileThemeAccent,
      profileTagEmoji,
      profileTagText,
      nameEffect,
      nameColorPrimary,
      nameColorSecondary,
      clientTheme,
      clientThemeColor1,
      clientThemeColor2,
      clientThemeAngle,
      serverFolders,
      avatarDecoration,
      profileEffect,
      connections
    } = req.body ?? {};

    const updates: string[] = [];
    const params: Array<string | number | null> = [];
    let statusChanged = false;

    if (displayName !== undefined) {
      const clean = typeof displayName === 'string' ? displayName.trim() : '';
      if (clean.length < 1 || clean.length > 32) {
        res.status(400).json({ error: 'Отображаемое имя должно содержать от 1 до 32 символов' });
        return;
      }
      updates.push('display_name = ?');
      params.push(clean);
    }

    if (pronouns !== undefined) {
      const clean = typeof pronouns === 'string' ? pronouns.trim() : '';
      if (clean.length > 40) {
        res.status(400).json({ error: 'Местоимения не должны превышать 40 символов' });
        return;
      }
      updates.push('pronouns = ?');
      params.push(clean);
    }

    if (bio !== undefined) {
      const clean = typeof bio === 'string' ? bio.trim() : '';
      if (clean.length > 300) {
        res.status(400).json({ error: 'Раздел «Обо мне» не должен превышать 300 символов' });
        return;
      }
      updates.push('bio = ?');
      params.push(clean);
    }

    if (customStatus !== undefined) {
      const clean = typeof customStatus === 'string' ? customStatus.trim() : '';
      if (clean.length > 128) {
        res.status(400).json({ error: 'Статус не должен превышать 128 символов' });
        return;
      }
      updates.push('custom_status = ?');
      params.push(clean);
      if (!clean) {
        updates.push('custom_status_expires_at = NULL');
      }
    }

    if (customStatusExpiresAt !== undefined) {
      if (customStatusExpiresAt === null) {
        updates.push('custom_status_expires_at = NULL');
      } else if (typeof customStatusExpiresAt === 'number' && Number.isFinite(customStatusExpiresAt) && customStatusExpiresAt > Date.now()) {
        updates.push('custom_status_expires_at = ?');
        params.push(Math.floor(customStatusExpiresAt));
      } else {
        updates.push('custom_status_expires_at = NULL');
      }
    }

    if (bannerColor !== undefined) {
      const clean = typeof bannerColor === 'string' ? bannerColor.trim() : '';
      if (!HEX_COLOR_REGEX.test(clean)) {
        res.status(400).json({ error: 'Цвет баннера должен быть в формате #RRGGBB' });
        return;
      }
      updates.push('banner_color = ?');
      params.push(clean);
    }

    if (status !== undefined) {
      if (typeof status !== 'string' || !ALLOWED_STATUSES.includes(status as UserStatus)) {
        res.status(400).json({ error: 'Недопустимый статус пользователя' });
        return;
      }
      statusChanged = status !== user.status;
      updates.push('status = ?');
      params.push(status);
    }

    if (profileThemePrimary !== undefined) {
      if (profileThemePrimary === null || profileThemePrimary === '') {
        updates.push('profile_theme_primary = NULL');
      } else {
        const clean = typeof profileThemePrimary === 'string' ? profileThemePrimary.trim() : '';
        if (!HEX_COLOR_REGEX.test(clean)) {
          res.status(400).json({ error: 'Основной цвет темы профиля должен быть в формате #RRGGBB' });
          return;
        }
        updates.push('profile_theme_primary = ?');
        params.push(clean);
      }
    }

    if (profileThemeAccent !== undefined) {
      if (profileThemeAccent === null || profileThemeAccent === '') {
        updates.push('profile_theme_accent = NULL');
      } else {
        const clean = typeof profileThemeAccent === 'string' ? profileThemeAccent.trim() : '';
        if (!HEX_COLOR_REGEX.test(clean)) {
          res.status(400).json({ error: 'Акцентный цвет темы профиля должен быть в формате #RRGGBB' });
          return;
        }
        updates.push('profile_theme_accent = ?');
        params.push(clean);
      }
    }

    if (profileTagEmoji !== undefined) {
      if (profileTagEmoji === null || profileTagEmoji === '') {
        updates.push('profile_tag_emoji = NULL');
      } else {
        const clean = typeof profileTagEmoji === 'string' ? profileTagEmoji.trim().slice(0, 8) : '';
        updates.push('profile_tag_emoji = ?');
        params.push(clean || null);
      }
    }

    if (profileTagText !== undefined) {
      if (profileTagText === null || profileTagText === '') {
        updates.push('profile_tag_text = NULL');
      } else {
        const clean = typeof profileTagText === 'string' ? profileTagText.trim().slice(0, 4) : '';
        updates.push('profile_tag_text = ?');
        params.push(clean || null);
      }
    }

    if (nameEffect !== undefined) {
      if (nameEffect === null || nameEffect === '') {
        updates.push('name_effect = NULL');
      } else if (typeof nameEffect !== 'string' || !ALLOWED_NAME_EFFECTS.has(nameEffect)) {
        res.status(400).json({ error: 'Недопустимый эффект имени' });
        return;
      } else {
        updates.push('name_effect = ?');
        params.push(nameEffect);
      }
    }

    if (nameColorPrimary !== undefined) {
      if (nameColorPrimary === null || nameColorPrimary === '') {
        updates.push('name_color_primary = NULL');
      } else {
        const clean = typeof nameColorPrimary === 'string' ? nameColorPrimary.trim() : '';
        if (!HEX_COLOR_REGEX.test(clean)) {
          res.status(400).json({ error: 'Основной цвет имени должен быть в формате #RRGGBB' });
          return;
        }
        updates.push('name_color_primary = ?');
        params.push(clean);
      }
    }

    if (nameColorSecondary !== undefined) {
      if (nameColorSecondary === null || nameColorSecondary === '') {
        updates.push('name_color_secondary = NULL');
      } else {
        const clean = typeof nameColorSecondary === 'string' ? nameColorSecondary.trim() : '';
        if (!HEX_COLOR_REGEX.test(clean)) {
          res.status(400).json({ error: 'Второй цвет имени должен быть в формате #RRGGBB' });
          return;
        }
        updates.push('name_color_secondary = ?');
        params.push(clean);
      }
    }

    if (clientTheme !== undefined) {
      if (clientTheme === null || clientTheme === '') {
        updates.push('client_theme = NULL');
      } else if (typeof clientTheme === 'string' && ALLOWED_CLIENT_THEMES.has(clientTheme)) {
        updates.push('client_theme = ?');
        params.push(clientTheme);
      } else {
        res.status(400).json({ error: 'Неизвестная тема оформления' });
        return;
      }
    }

    if (clientThemeColor1 !== undefined) {
      if (clientThemeColor1 === null || clientThemeColor1 === '') {
        updates.push('client_theme_color1 = NULL');
      } else {
        const clean = typeof clientThemeColor1 === 'string' ? clientThemeColor1.trim() : '';
        if (!HEX_COLOR_REGEX.test(clean)) {
          res.status(400).json({ error: 'Первый цвет темы должен быть в формате #RRGGBB' });
          return;
        }
        updates.push('client_theme_color1 = ?');
        params.push(clean);
      }
    }

    if (clientThemeColor2 !== undefined) {
      if (clientThemeColor2 === null || clientThemeColor2 === '') {
        updates.push('client_theme_color2 = NULL');
      } else {
        const clean = typeof clientThemeColor2 === 'string' ? clientThemeColor2.trim() : '';
        if (!HEX_COLOR_REGEX.test(clean)) {
          res.status(400).json({ error: 'Второй цвет темы должен быть в формате #RRGGBB' });
          return;
        }
        updates.push('client_theme_color2 = ?');
        params.push(clean);
      }
    }

    if (clientThemeAngle !== undefined) {
      if (clientThemeAngle === null) {
        updates.push('client_theme_angle = NULL');
      } else if (typeof clientThemeAngle === 'number' && Number.isFinite(clientThemeAngle)) {
        const clamped = Math.max(0, Math.min(360, Math.round(clientThemeAngle)));
        updates.push('client_theme_angle = ?');
        params.push(clamped);
      } else {
        res.status(400).json({ error: 'Угол градиента должен быть числом от 0 до 360' });
        return;
      }
    }

    if (serverFolders !== undefined) {
      if (serverFolders === null) {
        updates.push('server_folders_json = NULL');
      } else if (Array.isArray(serverFolders)) {
        const cleanFolders = serverFolders
          .slice(0, 30)
          .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === 'object'))
          .map((f) => {
            const id = typeof f.id === 'string' && f.id.trim() ? f.id.trim().slice(0, 64) : '';
            const name = typeof f.name === 'string' && f.name.trim() ? f.name.trim().slice(0, 40) : 'Папка';
            const rawColor = typeof f.color === 'string' ? f.color.trim() : '#5865F2';
            const color = HEX_COLOR_REGEX.test(rawColor) ? rawColor : '#5865F2';
            const serverIds = Array.isArray(f.serverIds)
              ? f.serverIds.filter((x): x is string => typeof x === 'string' && x.length > 0).slice(0, 50)
              : [];
            const collapsed = Boolean(f.collapsed);
            return { id, name, color, serverIds, collapsed };
          })
          .filter((f) => f.id && f.serverIds.length > 0);
        updates.push('server_folders_json = ?');
        params.push(JSON.stringify(cleanFolders));
      } else {
        res.status(400).json({ error: 'Некорректный формат папок серверов' });
        return;
      }
    }

    if (avatarDecoration !== undefined) {
      if (avatarDecoration === null || avatarDecoration === '' || avatarDecoration === 'none') {
        updates.push('avatar_decoration = NULL');
      } else if (typeof avatarDecoration === 'string' && /^[a-z0-9_]{1,32}$/i.test(avatarDecoration)) {
        updates.push('avatar_decoration = ?');
        params.push(avatarDecoration);
      } else {
        res.status(400).json({ error: 'Некорректное украшение аватара' });
        return;
      }
    }

    if (profileEffect !== undefined) {
      if (profileEffect === null || profileEffect === '' || profileEffect === 'none') {
        updates.push('profile_effect = NULL');
      } else if (typeof profileEffect === 'string' && /^[a-z0-9_]{1,32}$/i.test(profileEffect)) {
        updates.push('profile_effect = ?');
        params.push(profileEffect);
      } else {
        res.status(400).json({ error: 'Некорректный эффект профиля' });
        return;
      }
    }

    if (connections !== undefined) {
      if (connections === null) {
        updates.push("connections_json = '[]'");
      } else if (Array.isArray(connections)) {
        const VALID_PLATFORMS = new Set(['steam', 'github', 'telegram', 'spotify', 'twitch']);
        const cleanConns = connections
          .slice(0, 8)
          .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
          .map((c) => {
            const platform = typeof c.platform === 'string' ? c.platform.toLowerCase() : '';
            const handle = typeof c.handle === 'string' ? c.handle.trim().slice(0, 64) : '';
            const rawUrl = typeof c.url === 'string' ? c.url.trim().slice(0, 200) : '';
            const safeUrl = /^https?:\/\/[^\s]+$/i.test(rawUrl) ? rawUrl : '';
            return { platform, handle, url: safeUrl };
          })
          .filter((c) => VALID_PLATFORMS.has(c.platform) && c.handle.length > 0);
        updates.push('connections_json = ?');
        params.push(JSON.stringify(cleanConns));
      } else {
        res.status(400).json({ error: 'Некорректный формат связанных аккаунтов' });
        return;
      }
    }

    if (updates.length > 0) {
      params.push(user.id);
      db.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`).run(...params);
    }

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as unknown as UserRow;
    gateway.broadcastUserUpdate(updated);
    if (statusChanged) {
      gateway.broadcastPresence(updated.id, gateway.getEffectiveStatus(updated));
    }

    res.json({ user: toPublicUser(updated) });
  });

  router.post('/me/avatar', handleUploadSingle(avatarUpload, 'file'), (req, res) => {
    const user = req.user!;
    if (!req.file) {
      res.status(400).json({ error: 'Файл изображения не передан' });
      return;
    }

    safeRemoveUploadedFile(user.avatar_url);
    const nextUrl = `/uploads/avatars/${req.file.filename}`;
    db.prepare('UPDATE users SET avatar_url = ? WHERE id = ?').run(nextUrl, user.id);

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as unknown as UserRow;
    gateway.broadcastUserUpdate(updated);
    res.json({ user: toPublicUser(updated) });
  });

  router.delete('/me/avatar', (req, res) => {
    const user = req.user!;
    safeRemoveUploadedFile(user.avatar_url);
    db.prepare('UPDATE users SET avatar_url = NULL WHERE id = ?').run(user.id);

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as unknown as UserRow;
    gateway.broadcastUserUpdate(updated);
    res.json({ user: toPublicUser(updated) });
  });

  router.post('/me/banner', handleUploadSingle(bannerUpload, 'file'), (req, res) => {
    const user = req.user!;
    if (!req.file) {
      res.status(400).json({ error: 'Файл изображения не передан' });
      return;
    }

    safeRemoveUploadedFile(user.banner_url);
    const nextUrl = `/uploads/banners/${req.file.filename}`;
    db.prepare('UPDATE users SET banner_url = ? WHERE id = ?').run(nextUrl, user.id);

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as unknown as UserRow;
    gateway.broadcastUserUpdate(updated);
    res.json({ user: toPublicUser(updated) });
  });

  router.delete('/me/banner', (req, res) => {
    const user = req.user!;
    safeRemoveUploadedFile(user.banner_url);
    db.prepare('UPDATE users SET banner_url = NULL WHERE id = ?').run(user.id);

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as unknown as UserRow;
    gateway.broadcastUserUpdate(updated);
    res.json({ user: toPublicUser(updated) });
  });

  // User Relationships (Friends & Blocks)
  router.get('/me/relationships', (req, res) => {
    res.json({ relationships: getRelationshipsForUser(req.user!.id) });
  });

  router.post('/me/friends/request', (req, res) => {
    const me = req.user!;
    const rawUserId = typeof req.body?.userId === 'string' ? req.body.userId.trim() : '';
    const rawUsername = typeof req.body?.username === 'string' ? req.body.username.trim().replace(/^@/, '') : '';

    let target: UserRow | undefined;
    if (rawUserId) {
      target = db.prepare('SELECT * FROM users WHERE id = ?').get(rawUserId) as unknown as UserRow | undefined;
    } else if (rawUsername) {
      target = db
        .prepare('SELECT * FROM users WHERE LOWER(username) = LOWER(?)')
        .get(rawUsername) as unknown as UserRow | undefined;
    } else {
      res.status(400).json({ error: 'Укажите никнейм пользователя' });
      return;
    }

    if (!target) {
      res.status(404).json({ error: 'Пользователь не найден' });
      return;
    }

    const result = sendFriendRequest(me.id, target.id);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }

    if (result.autoAccepted) {
      gateway.broadcastRelationshipUpdate(me.id, target.id, {
        userId: target.id,
        status: 'friend',
        createdAt: result.createdAt
      });
      gateway.broadcastRelationshipUpdate(target.id, me.id, {
        userId: me.id,
        status: 'friend',
        createdAt: result.createdAt
      });
    } else {
      gateway.broadcastRelationshipUpdate(me.id, target.id, {
        userId: target.id,
        status: 'pending_out',
        createdAt: result.createdAt
      });
      gateway.broadcastRelationshipUpdate(target.id, me.id, {
        userId: me.id,
        status: 'pending_in',
        createdAt: result.createdAt
      });
      if (!gateway.isUserActivelyViewing(target.id)) {
        void sendPushToUsers([target.id], {
          title: 'Заявка в друзья',
          body: `${me.display_name} хочет добавить вас в друзья`,
          tag: `friend-${me.id}`
        }).catch(() => {});
      }
    }

    res.status(201).json({
      ok: true,
      autoAccepted: result.autoAccepted,
      relationship: getRelationship(me.id, target.id)
    });
  });

  router.post('/me/friends/:userId/accept', (req, res) => {
    const me = req.user!;
    const targetId = String(req.params.userId);
    const result = acceptFriendRequest(me.id, targetId);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    gateway.broadcastRelationshipUpdate(me.id, targetId, {
      userId: targetId,
      status: 'friend',
      createdAt: result.createdAt
    });
    gateway.broadcastRelationshipUpdate(targetId, me.id, {
      userId: me.id,
      status: 'friend',
      createdAt: result.createdAt
    });
    res.json({ ok: true, relationship: getRelationship(me.id, targetId) });
  });

  router.delete('/me/friends/:userId', (req, res) => {
    const me = req.user!;
    const targetId = String(req.params.userId);
    removeRelationship(me.id, targetId);
    gateway.broadcastRelationshipUpdate(me.id, targetId, getRelationship(me.id, targetId));
    gateway.broadcastRelationshipUpdate(targetId, me.id, getRelationship(targetId, me.id));
    res.json({ ok: true });
  });

  router.post('/me/blocks/:userId', (req, res) => {
    const me = req.user!;
    const targetId = String(req.params.userId);
    if (targetId === me.id) {
      res.status(400).json({ error: 'Нельзя заблокировать самого себя' });
      return;
    }
    const target = db.prepare('SELECT id FROM users WHERE id = ?').get(targetId);
    if (!target) {
      res.status(404).json({ error: 'Пользователь не найден' });
      return;
    }
    const createdAt = blockUser(me.id, targetId);
    gateway.broadcastRelationshipUpdate(me.id, targetId, {
      userId: targetId,
      status: 'blocked',
      createdAt
    });
    gateway.broadcastRelationshipUpdate(targetId, me.id, getRelationship(targetId, me.id));
    res.json({ ok: true, relationship: getRelationship(me.id, targetId) });
  });

  router.delete('/me/blocks/:userId', (req, res) => {
    const me = req.user!;
    const targetId = String(req.params.userId);
    unblockUser(me.id, targetId);
    gateway.broadcastRelationshipUpdate(me.id, targetId, null);
    res.json({ ok: true });
  });

  // User Bookmarks
  router.get('/me/bookmarks', (req, res) => {
    const userId = req.user!.id;
    res.json({
      bookmarks: getUserBookmarks(userId),
      bookmarkedIds: getUserBookmarkedIds(userId)
    });
  });

  router.post('/me/bookmarks/:messageId', (req, res) => {
    const ok = addBookmark(req.user!.id, String(req.params.messageId));
    if (!ok) {
      res.status(404).json({ error: 'Сообщение не найдено' });
      return;
    }
    res.status(201).json({ ok: true });
  });

  router.delete('/me/bookmarks/:messageId', (req, res) => {
    removeBookmark(req.user!.id, String(req.params.messageId));
    res.json({ ok: true });
  });

  // Private user notes
  router.get('/:userId/note', (req, res) => {
    const targetUserId = String(req.params.userId);
    const exists = db.prepare('SELECT id FROM users WHERE id = ?').get(targetUserId) as { id: string } | undefined;
    if (!exists) {
      res.status(404).json({ error: 'Пользователь не найден' });
      return;
    }
    res.json({ note: getUserNote(req.user!.id, targetUserId) });
  });

  router.put('/:userId/note', (req, res) => {
    const targetUserId = String(req.params.userId);
    const exists = db.prepare('SELECT id FROM users WHERE id = ?').get(targetUserId) as { id: string } | undefined;
    if (!exists) {
      res.status(404).json({ error: 'Пользователь не найден' });
      return;
    }
    const note = typeof req.body?.note === 'string' ? req.body.note : '';
    const saved = setUserNote(req.user!.id, targetUserId, note);
    res.json({ note: saved });
  });

  return router;
}
