import crypto from 'node:crypto';
import type { Request } from 'express';
import { Router } from 'express';
import {
  createSession,
  db,
  listActiveSessions,
  revokeOtherSessions,
  revokeSession
} from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';
import type { InviteCodeRow, UserRow } from '../types.js';
import {
  extractClientIp,
  hashPassword,
  parseDeviceLabel,
  signToken,
  signTwoFactorChallenge,
  toSelfUser,
  verifyPassword,
  verifyTwoFactorChallenge
} from '../utils/auth.js';
import { listDatabaseBackups, runDatabaseBackup } from '../utils/backup.js';
import {
  buildOtpAuthUrl,
  consumeBackupCode,
  generateBackupCodes,
  generateQrDataUrl,
  generateTotpSecret,
  hashBackupCodeList,
  verifyTotpCode
} from '../utils/totp.js';
import type { GatewayController } from '../ws/gateway.js';

const USERNAME_REGEX = /^[a-zA-Z0-9_.-]+$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function issueSessionToken(req: Request, userId: string): string {
  const userAgent = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '';
  const deviceLabel = parseDeviceLabel(userAgent);
  const ipAddress = extractClientIp(req.headers, req.socket.remoteAddress);
  const session = createSession(userId, userAgent, deviceLabel, ipAddress);
  return signToken(userId, session.id);
}

export function createAuthRouter(gateway: GatewayController): Router {
  const authRouter = Router();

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
  gateway.broadcastUserUpdate(createdUser);
  const token = issueSessionToken(req, id);

  res.status(201).json({
    token,
    user: toSelfUser(createdUser)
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

  if (Boolean(user.totp_enabled) && user.totp_secret) {
    const tempToken = signTwoFactorChallenge(user.id);
    res.json({
      requiresTwoFactor: true,
      tempToken
    });
    return;
  }

  const token = issueSessionToken(req, user.id);
  res.json({
    token,
    user: toSelfUser(user)
  });
});

authRouter.post('/login/2fa', (req, res) => {
  const { tempToken, code } = req.body ?? {};
  const cleanTemp = typeof tempToken === 'string' ? tempToken.trim() : '';
  const cleanCode = typeof code === 'string' ? code.trim() : '';

  if (!cleanTemp || !cleanCode) {
    res.status(400).json({ error: 'Введите код подтверждения 2FA' });
    return;
  }

  const challenge = verifyTwoFactorChallenge(cleanTemp);
  if (!challenge) {
    res.status(401).json({ error: 'Сессия подтверждения 2FA истекла. Войдите заново.' });
    return;
  }

  let user = db.prepare('SELECT * FROM users WHERE id = ?').get(challenge.userId) as unknown as UserRow | undefined;
  if (!user || !Boolean(user.totp_enabled) || !user.totp_secret) {
    res.status(401).json({ error: '2FA не активна для этого аккаунта' });
    return;
  }

  let verified = verifyTotpCode(user.totp_secret, cleanCode);
  if (!verified) {
    const backupCheck = consumeBackupCode(user.id, user.totp_backup_codes, cleanCode);
    if (backupCheck.matched) {
      db.prepare('UPDATE users SET totp_backup_codes = ? WHERE id = ?').run(backupCheck.remainingHashesJson, user.id);
      user = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as unknown as UserRow;
      verified = true;
    }
  }

  if (!verified) {
    res.status(401).json({ error: 'Неверный 6-значный код или резервный код' });
    return;
  }

  const token = issueSessionToken(req, user.id);
  res.json({
    token,
    user: toSelfUser(user)
  });
});

authRouter.get('/me', requireAuth, (req, res) => {
  res.json({ user: toSelfUser(req.user!) });
});

authRouter.post('/logout', requireAuth, (req, res) => {
  if (req.sessionId) {
    revokeSession(req.user!.id, req.sessionId);
    gateway.disconnectSessions(req.user!.id, [req.sessionId]);
  }
  res.json({ ok: true });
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

  if (req.sessionId) {
    const revoked = revokeOtherSessions(req.user!.id, req.sessionId);
    gateway.disconnectSessions(req.user!.id, revoked);
  }

  res.json({ ok: true });
});

// Active sessions management
authRouter.get('/sessions', requireAuth, (req, res) => {
  const sessions = listActiveSessions(req.user!.id, req.sessionId || '');
  res.json({ sessions });
});

authRouter.delete('/sessions/:sessionId', requireAuth, (req, res) => {
  const targetId = String(req.params.sessionId || '');
  if (!targetId) {
    res.status(400).json({ error: 'Не указан идентификатор сессии' });
    return;
  }
  if (targetId === req.sessionId) {
    res.status(400).json({ error: 'Нельзя завершить текущую сессию отсюда — используйте кнопку «Выйти»' });
    return;
  }

  const ok = revokeSession(req.user!.id, targetId);
  if (!ok) {
    res.status(404).json({ error: 'Сессия не найдена или уже завершена' });
    return;
  }

  gateway.disconnectSessions(req.user!.id, [targetId]);
  res.json({ ok: true });
});

authRouter.post('/sessions/revoke-others', requireAuth, (req, res) => {
  const revoked = revokeOtherSessions(req.user!.id, req.sessionId || '');
  gateway.disconnectSessions(req.user!.id, revoked);
  res.json({ ok: true, revokedCount: revoked.length });
});

// Voluntary 2FA (TOTP + 8 backup codes)
authRouter.post('/2fa/setup', requireAuth, async (req, res) => {
  if (Boolean(req.user!.totp_enabled)) {
    res.status(400).json({ error: 'Двухфакторная аутентификация уже включена' });
    return;
  }

  const secret = generateTotpSecret();
  db.prepare('UPDATE users SET totp_secret = ?, totp_enabled = 0 WHERE id = ?').run(secret, req.user!.id);

  const otpauthUrl = buildOtpAuthUrl(req.user!.username, secret);
  const qrDataUrl = await generateQrDataUrl(otpauthUrl);

  res.json({ secret, otpauthUrl, qrDataUrl });
});

authRouter.post('/2fa/enable', requireAuth, (req, res) => {
  const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
  if (Boolean(req.user!.totp_enabled)) {
    res.status(400).json({ error: 'Двухфакторная аутентификация уже включена' });
    return;
  }
  if (!req.user!.totp_secret) {
    res.status(400).json({ error: 'Сначала запустите настройку 2FA (получите QR-код)' });
    return;
  }
  if (!verifyTotpCode(req.user!.totp_secret, code)) {
    res.status(400).json({ error: 'Неверный 6-значный код из приложения' });
    return;
  }

  const backupCodes = generateBackupCodes(8);
  const hashesJson = hashBackupCodeList(req.user!.id, backupCodes);
  db.prepare('UPDATE users SET totp_enabled = 1, totp_backup_codes = ? WHERE id = ?').run(
    hashesJson,
    req.user!.id
  );

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.id) as unknown as UserRow;
  res.json({ ok: true, backupCodes, user: toSelfUser(updated) });
});

authRouter.post('/2fa/disable', requireAuth, (req, res) => {
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';

  if (!Boolean(req.user!.totp_enabled) || !req.user!.totp_secret) {
    res.status(400).json({ error: 'Двухфакторная аутентификация не включена' });
    return;
  }
  if (!password || !verifyPassword(password, req.user!.password_hash)) {
    res.status(400).json({ error: 'Неверный текущий пароль' });
    return;
  }

  const totpOk = verifyTotpCode(req.user!.totp_secret, code);
  const backupOk = !totpOk && consumeBackupCode(req.user!.id, req.user!.totp_backup_codes, code).matched;
  if (!totpOk && !backupOk) {
    res.status(400).json({ error: 'Неверный код 2FA или резервный код' });
    return;
  }

  db.prepare('UPDATE users SET totp_enabled = 0, totp_secret = NULL, totp_backup_codes = NULL WHERE id = ?').run(
    req.user!.id
  );
  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.id) as unknown as UserRow;
  res.json({ ok: true, user: toSelfUser(updated) });
});

authRouter.post('/2fa/backup-codes/regenerate', requireAuth, (req, res) => {
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!Boolean(req.user!.totp_enabled)) {
    res.status(400).json({ error: 'Сначала включите двухфакторную аутентификацию' });
    return;
  }
  if (!password || !verifyPassword(password, req.user!.password_hash)) {
    res.status(400).json({ error: 'Неверный текущий пароль' });
    return;
  }

  const backupCodes = generateBackupCodes(8);
  const hashesJson = hashBackupCodeList(req.user!.id, backupCodes);
  db.prepare('UPDATE users SET totp_backup_codes = ? WHERE id = ?').run(hashesJson, req.user!.id);

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.id) as unknown as UserRow;
  res.json({ ok: true, backupCodes, user: toSelfUser(updated) });
});

// Admin SQLite backups management
authRouter.get('/backups', requireAuth, (req, res) => {
  if (!req.user!.is_admin) {
    res.status(403).json({ error: 'Только администратор может просматривать резервные копии БД' });
    return;
  }
  res.json({ backups: listDatabaseBackups() });
});

authRouter.post('/backups', requireAuth, (req, res) => {
  if (!req.user!.is_admin) {
    res.status(403).json({ error: 'Только администратор может создавать резервные копии БД' });
    return;
  }
  const backup = runDatabaseBackup('manual');
  res.status(201).json({ backup, backups: listDatabaseBackups() });
});

  return authRouter;
}
