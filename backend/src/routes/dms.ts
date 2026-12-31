import crypto from 'node:crypto';
import { Router } from 'express';
import { db, findDirectDm, getDmChannel, getDmsForUser, isBlockedEitherWay } from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';
import type { GatewayController } from '../ws/gateway.js';

export function createDmsRouter(gateway: GatewayController): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', (req, res) => {
    res.json({ dms: getDmsForUser(req.user!.id) });
  });

  // Open or create 1-on-1 DM
  router.post('/direct', (req, res) => {
    const userId = req.user!.id;
    const targetUserId = typeof req.body?.targetUserId === 'string' ? req.body.targetUserId.trim() : '';

    if (!targetUserId || targetUserId === userId) {
      res.status(400).json({ error: 'Укажите другого пользователя' });
      return;
    }

    const targetUser = db.prepare('SELECT id FROM users WHERE id = ?').get(targetUserId);
    if (!targetUser) {
      res.status(404).json({ error: 'Пользователь не найден' });
      return;
    }
    if (isBlockedEitherWay(userId, targetUserId)) {
      res.status(403).json({ error: 'Невозможно открыть личный чат из-за блокировки' });
      return;
    }

    const existing = findDirectDm(userId, targetUserId);
    if (existing) {
      res.json({ dm: existing });
      return;
    }

    const dmId = crypto.randomUUID();
    const now = Date.now();
    db.exec('BEGIN;');
    try {
      db.prepare('INSERT INTO dm_channels (id, type, name, owner_id, created_at) VALUES (?, ?, NULL, NULL, ?)')
        .run(dmId, 'direct', now);
      db.prepare('INSERT INTO dm_members (dm_id, user_id, joined_at) VALUES (?, ?, ?)').run(dmId, userId, now);
      db.prepare('INSERT INTO dm_members (dm_id, user_id, joined_at) VALUES (?, ?, ?)').run(dmId, targetUserId, now);
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      console.error('[DMs] Direct create error:', err);
      res.status(500).json({ error: 'Не удалось создать личный чат' });
      return;
    }

    const dm = getDmChannel(dmId)!;
    gateway.broadcastDmUpdate(dmId);
    res.status(201).json({ dm });
  });

  // Create group DM
  router.post('/group', (req, res) => {
    const userId = req.user!.id;
    const name = typeof req.body?.name === 'string' && req.body.name.trim()
      ? req.body.name.trim().slice(0, 50)
      : null;
    const rawMembers: string[] = Array.isArray(req.body?.memberIds)
      ? Array.from(new Set((req.body.memberIds as unknown[]).filter((x): x is string => typeof x === 'string' && x !== userId)))
      : [];

    const validMembers: string[] = [];
    for (const mId of rawMembers) {
      if (db.prepare('SELECT id FROM users WHERE id = ?').get(mId)) {
        validMembers.push(mId);
      }
    }

    if (validMembers.length === 0) {
      res.status(400).json({ error: 'Выберите хотя бы одного участника для группы' });
      return;
    }

    const dmId = crypto.randomUUID();
    const now = Date.now();
    db.exec('BEGIN;');
    try {
      db.prepare('INSERT INTO dm_channels (id, type, name, owner_id, created_at) VALUES (?, ?, ?, ?, ?)')
        .run(dmId, 'group', name, userId, now);
      const insert = db.prepare('INSERT INTO dm_members (dm_id, user_id, joined_at) VALUES (?, ?, ?)');
      insert.run(dmId, userId, now);
      for (const mId of validMembers) {
        insert.run(dmId, mId, now);
      }
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      console.error('[DMs] Group create error:', err);
      res.status(500).json({ error: 'Не удалось создать групповой чат' });
      return;
    }

    const dm = getDmChannel(dmId)!;
    gateway.broadcastDmUpdate(dmId);
    res.status(201).json({ dm });
  });

  // Rename group DM
  router.patch('/:dmId', (req, res) => {
    const dmId = String(req.params.dmId);
    const dm = getDmChannel(dmId);
    if (!dm || dm.type !== 'group' || !dm.memberIds.includes(req.user!.id)) {
      res.status(404).json({ error: 'Групповой чат не найден' });
      return;
    }

    const name = typeof req.body?.name === 'string' && req.body.name.trim()
      ? req.body.name.trim().slice(0, 50)
      : null;
    db.prepare('UPDATE dm_channels SET name = ? WHERE id = ?').run(name, dmId);

    const updated = getDmChannel(dmId)!;
    gateway.broadcastDmUpdate(dmId);
    res.json({ dm: updated });
  });

  // Add member to group DM
  router.post('/:dmId/members', (req, res) => {
    const dmId = String(req.params.dmId);
    const targetUserId = typeof req.body?.userId === 'string' ? req.body.userId.trim() : '';
    const dm = getDmChannel(dmId);
    if (!dm || dm.type !== 'group' || !dm.memberIds.includes(req.user!.id)) {
      res.status(404).json({ error: 'Групповой чат не найден' });
      return;
    }
    if (!targetUserId || !db.prepare('SELECT id FROM users WHERE id = ?').get(targetUserId)) {
      res.status(404).json({ error: 'Пользователь не найден' });
      return;
    }

    db.prepare('INSERT OR IGNORE INTO dm_members (dm_id, user_id, joined_at) VALUES (?, ?, ?)')
      .run(dmId, targetUserId, Date.now());

    const updated = getDmChannel(dmId)!;
    gateway.broadcastDmUpdate(dmId);
    res.json({ dm: updated });
  });

  // Remove member / leave group DM
  router.delete('/:dmId/members/:userId', (req, res) => {
    const dmId = String(req.params.dmId);
    const targetUserId = String(req.params.userId);
    const dm = getDmChannel(dmId);
    if (!dm || !dm.memberIds.includes(req.user!.id)) {
      res.status(404).json({ error: 'Чат не найден' });
      return;
    }
    if (targetUserId !== req.user!.id && dm.ownerId !== req.user!.id) {
      res.status(403).json({ error: 'Только создатель группы может удалять участников' });
      return;
    }

    db.prepare('DELETE FROM dm_members WHERE dm_id = ? AND user_id = ?').run(dmId, targetUserId);
    gateway.broadcastDmDelete(dmId, [targetUserId]);

    const updated = getDmChannel(dmId);
    if (!updated || updated.memberIds.length === 0) {
      db.prepare('DELETE FROM messages WHERE channel_id = ?').run(dmId);
      db.prepare('DELETE FROM dm_channels WHERE id = ?').run(dmId);
    } else {
      gateway.broadcastDmUpdate(dmId);
    }

    res.json({ ok: true });
  });

  return router;
}
