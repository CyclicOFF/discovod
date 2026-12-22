import crypto from 'node:crypto';
import { Router } from 'express';
import { db, DEFAULT_SERVER_ID, ensureDefaultServer } from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';
import type { InviteCodeRow, UserRow } from '../types.js';
import { hashPassword, signToken, toPublicUser, verifyPassword } from '../utils/auth.js';

export const authRouter = Router();

const USERNAME_REGEX = /^[a-zA-Z0-9_.-]+$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

authRouter.post('/register', (req, res) => {
  const { username, displayName, email, password, inviteCode } = req.body ?? {};

  const cleanUsername = typeof username === 'string' ? username.trim() : '';
  const cleanDisplayName = typeof displayName === 'string' && displayName.trim().length > 0
    ? displayName.trim().slice(0, 32)
    : cleanUsername;
  const cleanEmail = typeof email === 'string' && email.trim().length > 0
    ? email.trim().toLowerCase()
    : null;
  const cleanPassword = typeof password === 'string' ? password : '';
  const cleanInvite = typeof inviteCode === 'string' ? inviteCode.trim().toUpperCase() : '';

  if (!cleanInvite) {
    res.status(400).json({ error: 'Для регистрации необходим инвайт-код' });
    return;
  }

  if (cleanUsername.length < 3 || cleanUsername.length > 24 || !USERNAME_REGEX.test(cleanUsername)) {
    res.status(400).json({
      error: 'Имя пользователя должно содержать 3–24 символа (латиница, цифры, _, ., -)'
    });
    return;
  }

  if (cleanEmail && !EMAIL_REGEX.test(cleanEmail)) {
    res.status(400).json({ error: 'Некорректный формат электронной почты' });
    return;
  }

  if (cleanPassword.length < 6) {
    res.status(400).json({ error: 'Пароль должен содержать минимум 6 символов' });
    return;
  }

  const invite = db
    .prepare('SELECT * FROM invite_codes WHERE UPPER(code) = ?')
    .get(cleanInvite) as unknown as InviteCodeRow | undefined;

  if (!invite) {
    res.status(400).json({ error: 'Инвайт-код не найден' });
    return;
  }

  if (invite.expires_at !== null && Number(invite.expires_at) <= Date.now()) {
    res.status(400).json({ error: 'Срок действия инвайт-кода истёк' });
    return;
  }

  if (invite.max_uses !== null && Number(invite.uses) >= Number(invite.max_uses)) {
    res.status(400).json({ error: 'Этот инвайт-код уже использован максимальное число раз' });
    return;
  }

  const existingUsername = db
    .prepare('SELECT id FROM users WHERE username = ?')
    .get(cleanUsername) as { id: string } | undefined;

  if (existingUsername) {
    res.status(409).json({ error: 'Пользователь с таким именем уже существует' });
    return;
  }

  if (cleanEmail) {
    const existingEmail = db
      .prepare('SELECT id FROM users WHERE email = ?')
      .get(cleanEmail) as { id: string } | undefined;

    if (existingEmail) {
      res.status(409).json({ error: 'Эта электронная почта уже зарегистрирована' });
      return;
    }
  }

  const id = crypto.randomUUID();
  const passwordHash = hashPassword(cleanPassword);
  const now = Date.now();
  const isAdmin = invite.grants_admin ? 1 : 0;

  try {
    db.exec('BEGIN;');
    db.prepare(`
      INSERT INTO users (
        id, username, display_name, email, password_hash,
        avatar_url, banner_color, banner_url, bio, pronouns,
        status, custom_status, is_admin, created_at
      ) VALUES (?, ?, ?, ?, ?, NULL, '#5865F2', NULL, '', '', 'online', '', ?, ?)
    `).run(id, cleanUsername, cleanDisplayName, cleanEmail, passwordHash, isAdmin, now);

    db.prepare('UPDATE invite_codes SET uses = uses + 1 WHERE code = ?').run(invite.code);
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    console.error('[Auth] Register error:', err);
    res.status(500).json({ error: 'Ошибка при создании аккаунта' });
    return;
  }

  const createdUser = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as unknown as UserRow;
  ensureDefaultServer();
  const defaultServer = db.prepare('SELECT id FROM servers WHERE id = ?').get(DEFAULT_SERVER_ID) as { id: string } | undefined;
  if (defaultServer) {
    db.prepare('INSERT OR IGNORE INTO server_members (server_id, user_id, joined_at) VALUES (?, ?, ?)')
      .run(DEFAULT_SERVER_ID, id, Date.now());
  }
  const token = signToken(id);

  res.status(201).json({
    token,
    user: toPublicUser(createdUser)
  });
});

authRouter.post('/login', (req, res) => {
  const { login, password } = req.body ?? {};
  const cleanLogin = typeof login === 'string' ? login.trim() : '';
  const cleanPassword = typeof password === 'string' ? password : '';

  if (!cleanLogin || !cleanPassword) {
    res.status(400).json({ error: 'Введите логин/email и пароль' });
    return;
  }

  const user = db
    .prepare('SELECT * FROM users WHERE username = ? OR email = ?')
    .get(cleanLogin, cleanLogin.toLowerCase()) as unknown as UserRow | undefined;

  if (!user || !verifyPassword(cleanPassword, user.password_hash)) {
    res.status(401).json({ error: 'Неверный логин или пароль' });
    return;
  }

  const token = signToken(user.id);
  res.json({
    token,
    user: toPublicUser(user)
  });
});

authRouter.get('/me', requireAuth, (req, res) => {
  res.json({ user: toPublicUser(req.user!) });
});

authRouter.post('/change-password', requireAuth, (req, res) => {
  const { currentPassword, newPassword } = req.body ?? {};
  const current = typeof currentPassword === 'string' ? currentPassword : '';
  const next = typeof newPassword === 'string' ? newPassword : '';

  if (!current || !next) {
    res.status(400).json({ error: 'Заполните текущий и новый пароли' });
    return;
  }

  if (next.length < 6) {
    res.status(400).json({ error: 'Новый пароль должен содержать минимум 6 символов' });
    return;
  }

  if (!verifyPassword(current, req.user!.password_hash)) {
    res.status(400).json({ error: 'Текущий пароль указан неверно' });
    return;
  }

  const newHash = hashPassword(next);
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(newHash, req.user!.id);

  res.json({ ok: true });
});
