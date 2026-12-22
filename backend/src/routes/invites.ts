import { Router } from 'express';
import { db } from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';
import type { InviteCodeRow } from '../types.js';
import { generateInviteCode, toPublicInvite } from '../utils/auth.js';

export const invitesRouter = Router();

invitesRouter.use(requireAuth);

invitesRouter.get('/', (req, res) => {
  const user = req.user!;
  const rows = user.is_admin
    ? (db.prepare(`
        SELECT i.*, u.username as creator_username, u.display_name as creator_display_name
        FROM invite_codes i
        LEFT JOIN users u ON u.id = i.created_by
        ORDER BY i.created_at DESC
      `).all() as unknown as InviteCodeRow[])
    : (db.prepare(`
        SELECT i.*, u.username as creator_username, u.display_name as creator_display_name
        FROM invite_codes i
        LEFT JOIN users u ON u.id = i.created_by
        WHERE i.created_by = ?
        ORDER BY i.created_at DESC
      `).all(user.id) as unknown as InviteCodeRow[]);

  res.json({ invites: rows.map(toPublicInvite) });
});

invitesRouter.post('/', (req, res) => {
  const user = req.user!;
  const { maxUses, expiresInHours } = req.body ?? {};

  let parsedMaxUses: number | null = 1;
  if (maxUses === null) {
    parsedMaxUses = null;
  } else if (typeof maxUses === 'number' && Number.isFinite(maxUses) && maxUses > 0) {
    parsedMaxUses = Math.floor(maxUses);
  }

  let expiresAt: number | null = null;
  if (typeof expiresInHours === 'number' && Number.isFinite(expiresInHours) && expiresInHours > 0) {
    expiresAt = Date.now() + Math.floor(expiresInHours * 3600 * 1000);
  }

  let code = generateInviteCode();
  for (let attempt = 0; attempt < 10; attempt++) {
    const exists = db.prepare('SELECT code FROM invite_codes WHERE code = ?').get(code);
    if (!exists) break;
    code = generateInviteCode();
  }

  const now = Date.now();
  db.prepare(`
    INSERT INTO invite_codes (code, created_by, max_uses, uses, expires_at, grants_admin, created_at)
    VALUES (?, ?, ?, 0, ?, 0, ?)
  `).run(code, user.id, parsedMaxUses, expiresAt, now);

  const row = db.prepare(`
    SELECT i.*, u.username as creator_username, u.display_name as creator_display_name
    FROM invite_codes i
    LEFT JOIN users u ON u.id = i.created_by
    WHERE i.code = ?
  `).get(code) as unknown as InviteCodeRow;

  res.status(201).json({ invite: toPublicInvite(row) });
});

invitesRouter.delete('/:code', (req, res) => {
  const user = req.user!;
  const targetCode = String(req.params.code).trim().toUpperCase();

  const existing = db
    .prepare('SELECT * FROM invite_codes WHERE UPPER(code) = ?')
    .get(targetCode) as unknown as InviteCodeRow | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Инвайт-код не найден' });
    return;
  }

  if (existing.created_by !== user.id && !user.is_admin) {
    res.status(403).json({ error: 'Недостаточно прав для удаления этого инвайт-кода' });
    return;
  }

  db.prepare('DELETE FROM invite_codes WHERE code = ?').run(existing.code);
  res.json({ ok: true });
});
