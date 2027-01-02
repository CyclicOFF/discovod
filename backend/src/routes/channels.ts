import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { Router } from 'express';
import multer from 'multer';
import { UPLOADS_DIR } from '../config.js';
import {
  db,
  getChannelMessagesPage,
  getDmsForUser,
  getPinnedMessages,
  getServersForUser,
  markChannelRead,
  searchMessages
} from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';
import type { MessageAttachment } from '../types.js';
import { hasChannelPermission } from '../utils/permissions.js';

const ATTACHMENTS_DIR = path.resolve(UPLOADS_DIR, 'attachments');
fs.mkdirSync(ATTACHMENTS_DIR, { recursive: true });

const attachmentUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, ATTACHMENTS_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').slice(0, 12) || '';
      const safeExt = /^[a-zA-Z0-9.]+$/.test(ext) ? ext : '';
      cb(null, `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${safeExt}`);
    }
  }),
  limits: {
    fileSize: 25 * 1024 * 1024,
    files: 5
  }
});

const handleAttachmentsUpload: express.RequestHandler = (req, res, next) => {
  attachmentUpload.array('files', 5)(req, res, (err: any) => {
    if (err) {
      if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
        res.status(400).json({ error: 'Файл слишком большой (максимум 25 МБ)' });
        return;
      }
      res.status(400).json({ error: err?.message || 'Ошибка загрузки файлов' });
      return;
    }
    next();
  });
};

export const channelsRouter = Router();
channelsRouter.use(requireAuth);

// Global search across all accessible servers and DMs (must be before /:channelId routes)
channelsRouter.get('/search/global', (req, res) => {
  const userId = req.user!.id;
  const userServers = getServersForUser(userId);
  const userDms = getDmsForUser(userId);

  const channelIds: string[] = [];
  for (const srv of userServers) {
    for (const ch of srv.channels) {
      if (hasChannelPermission(srv.id, ch.id, userId, 'VIEW_CHANNEL')) {
        channelIds.push(ch.id);
      }
    }
  }
  for (const dm of userDms) {
    channelIds.push(dm.id);
  }

  const q = typeof req.query.q === 'string' ? req.query.q : '';
  const authorId = typeof req.query.authorId === 'string' ? req.query.authorId : undefined;
  const fromUsername = typeof req.query.from === 'string' ? req.query.from : undefined;
  const mentions = typeof req.query.mentions === 'string' ? req.query.mentions : undefined;
  const inChannelName = typeof req.query.in === 'string' ? req.query.in : undefined;
  const rawHas = typeof req.query.has === 'string' ? req.query.has : '';
  const has = rawHas === 'file' || rawHas === 'image' || rawHas === 'link' ? rawHas : undefined;
  const before = req.query.before ? Number(req.query.before) : undefined;
  const after = req.query.after ? Number(req.query.after) : undefined;

  res.json({
    messages: searchMessages({
      channelIds,
      inChannelName,
      mentions,
      query: q,
      authorId,
      fromUsername,
      has,
      before: before && Number.isFinite(before) ? before : undefined,
      after: after && Number.isFinite(after) ? after : undefined,
      limit: 50
    })
  });
});

channelsRouter.get('/:channelId/messages', (req, res) => {
  const channelId = String(req.params.channelId);
  const before = req.query.before ? Number(req.query.before) : undefined;
  const limit = req.query.limit ? Number(req.query.limit) : 50;
  const page = getChannelMessagesPage(
    channelId,
    before && Number.isFinite(before) ? before : undefined,
    Number.isFinite(limit) ? limit : 50
  );
  res.json(page);
});

channelsRouter.get('/:channelId/pins', (req, res) => {
  const channelId = String(req.params.channelId);
  res.json({ messages: getPinnedMessages(channelId) });
});

channelsRouter.post('/:channelId/read', (req, res) => {
  const channelId = String(req.params.channelId);
  const rawTs = req.body?.lastReadAt;
  const ts =
    typeof rawTs === 'number' && Number.isFinite(rawTs) && rawTs >= 0
      ? Math.floor(rawTs)
      : Date.now();
  const lastReadAt = markChannelRead(req.user!.id, channelId, ts);
  res.json({ lastReadAt });
});

channelsRouter.get('/:channelId/search', (req, res) => {
  const channelId = String(req.params.channelId);
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  const authorId = typeof req.query.authorId === 'string' ? req.query.authorId : undefined;
  const fromUsername = typeof req.query.from === 'string' ? req.query.from : undefined;
  const mentions = typeof req.query.mentions === 'string' ? req.query.mentions : undefined;
  const rawHas = typeof req.query.has === 'string' ? req.query.has : '';
  const has = rawHas === 'file' || rawHas === 'image' || rawHas === 'link' ? rawHas : undefined;
  const before = req.query.before ? Number(req.query.before) : undefined;
  const after = req.query.after ? Number(req.query.after) : undefined;
  res.json({
    messages: searchMessages({
      channelId,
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

channelsRouter.post('/:channelId/attachments', handleAttachmentsUpload, (req, res) => {
  const channelId = String(req.params.channelId);
  const chRow = db.prepare('SELECT server_id FROM channels WHERE id = ?').get(channelId) as
    | { server_id: string }
    | undefined;
  if (chRow && !hasChannelPermission(chRow.server_id, channelId, req.user!.id, 'ATTACH_FILES')) {
    res.status(403).json({ error: 'Недостаточно прав для прикрепления файлов в этом канале' });
    return;
  }
  const files = (req.files as Express.Multer.File[]) || [];
  if (files.length === 0) {
    res.status(400).json({ error: 'Файлы не переданы' });
    return;
  }

  const attachments: MessageAttachment[] = files.map((f) => {
    let originalName = f.originalname || f.filename;
    try {
      // Fix latin1-decoded UTF-8 filenames in multer/busboy
      const decoded = Buffer.from(originalName, 'latin1').toString('utf8');
      if (!decoded.includes('\uFFFD')) originalName = decoded;
    } catch {
      // ignore
    }
    const isSpoiler = originalName.startsWith('SPOILER_');
    return {
      id: crypto.randomUUID(),
      url: `/uploads/attachments/${f.filename}`,
      name: originalName.slice(0, 120),
      size: f.size,
      mimeType: f.mimetype || 'application/octet-stream',
      ...(isSpoiler ? { spoiler: true } : {})
    };
  });

  res.status(201).json({ attachments });
});
