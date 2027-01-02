import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { JWT_SECRET } from '../config.js';
import type { InviteCodePublic, InviteCodeRow, UserPublic, UserRow } from '../types.js';
import { countRemainingBackupCodes } from './totp.js';

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;

  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);

  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function signToken(userId: string, sessionId?: string): string {
  return jwt.sign(sessionId ? { userId, sessionId } : { userId }, JWT_SECRET, { expiresIn: '30d' });
}

export function signTwoFactorChallenge(userId: string): string {
  return jwt.sign({ userId, purpose: '2fa_challenge' }, JWT_SECRET, { expiresIn: '5m' });
}

export function verifyTwoFactorChallenge(token: string): { userId: string } | null {
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as { userId?: unknown; purpose?: unknown };
    if (decoded?.purpose === '2fa_challenge' && typeof decoded?.userId === 'string' && decoded.userId.length > 0) {
      return { userId: decoded.userId };
    }
    return null;
  } catch {
    return null;
  }
}

export function verifyToken(token: string): { userId: string; sessionId?: string } | null {
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as {
      userId?: unknown;
      sessionId?: unknown;
      purpose?: unknown;
    };
    if (decoded?.purpose) return null;
    if (typeof decoded?.userId === 'string' && decoded.userId.length > 0) {
      return {
        userId: decoded.userId,
        sessionId: typeof decoded.sessionId === 'string' ? decoded.sessionId : undefined
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function deriveLegacySessionId(token: string): string {
  return `leg_${crypto.createHash('sha256').update(token).digest('hex').slice(0, 24)}`;
}

export function parseDeviceLabel(ua: string): string {
  const raw = ua || '';
  let browser = 'API клиент';
  if (/Edg\//i.test(raw)) browser = 'Edge';
  else if (/YaBrowser/i.test(raw)) browser = 'Яндекс Браузер';
  else if (/OPR\/|Opera/i.test(raw)) browser = 'Opera';
  else if (/Firefox\//i.test(raw)) browser = 'Firefox';
  else if (/Chrome\//i.test(raw)) browser = 'Chrome';
  else if (/Safari\//i.test(raw)) browser = 'Safari';
  else if (raw.trim().length > 0) browser = 'Браузер';

  let os = '';
  if (/Windows/i.test(raw)) os = 'Windows';
  else if (/Android/i.test(raw)) os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(raw)) os = 'iOS';
  else if (/Mac OS X|Macintosh/i.test(raw)) os = 'macOS';
  else if (/Linux/i.test(raw)) os = 'Linux';

  return os ? `${browser} • ${os}` : browser;
}

export function extractClientIp(
  headers: Record<string, string | string[] | undefined>,
  remoteAddress?: string | null
): string {
  const xff = headers['x-forwarded-for'];
  const xffFirst = Array.isArray(xff) ? xff[0] : typeof xff === 'string' ? xff.split(',')[0] : '';
  const xri = headers['x-real-ip'];
  const xriVal = Array.isArray(xri) ? xri[0] : typeof xri === 'string' ? xri : '';
  const raw = (xffFirst || xriVal || remoteAddress || '').trim();
  return raw.replace(/^::ffff:/, '');
}

export function toPublicUser(row: UserRow): UserPublic {
  const expiresAt = row.custom_status_expires_at ? Number(row.custom_status_expires_at) : null;
  const expired = Boolean(expiresAt && expiresAt <= Date.now());
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    email: row.email,
    avatarUrl: row.avatar_url,
    bannerColor: row.banner_color,
    bannerUrl: row.banner_url,
    bio: row.bio,
    pronouns: row.pronouns,
    status: row.status,
    customStatus: expired ? '' : row.custom_status,
    customStatusExpiresAt: expired ? null : expiresAt,
    isAdmin: Boolean(row.is_admin),
    isBot: Boolean(row.is_bot),
    createdAt: Number(row.created_at),
    has2fa: Boolean(row.totp_enabled),
    profileThemePrimary: row.profile_theme_primary || null,
    profileThemeAccent: row.profile_theme_accent || null,
    profileTagEmoji: row.profile_tag_emoji || null,
    profileTagText: row.profile_tag_text || null,
    nameEffect: (row.name_effect as UserPublic['nameEffect']) || null,
    nameColorPrimary: row.name_color_primary || null,
    nameColorSecondary: row.name_color_secondary || null,
    clientTheme: (row.client_theme as UserPublic['clientTheme']) || null,
    clientThemeColor1: row.client_theme_color1 || null,
    clientThemeColor2: row.client_theme_color2 || null,
    clientThemeAngle: typeof row.client_theme_angle === 'number' ? Number(row.client_theme_angle) : null,
    serverFolders: (() => {
      if (!row.server_folders_json) return [];
      try {
        const parsed = JSON.parse(row.server_folders_json);
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    })(),
    avatarDecoration: row.avatar_decoration || null,
    profileEffect: row.profile_effect || null,
    connections: (() => {
      if (!row.connections_json) return [];
      try {
        const parsed = JSON.parse(row.connections_json);
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    })()
  };
}

export function toSelfUser(row: UserRow): UserPublic {
  const totpEnabled = Boolean(row.totp_enabled);
  return {
    ...toPublicUser(row),
    totpEnabled,
    backupCodesRemaining: totpEnabled ? countRemainingBackupCodes(row.totp_backup_codes) : 0
  };
}

export function toPublicInvite(row: InviteCodeRow): InviteCodePublic {
  return {
    code: row.code,
    createdBy: row.created_by,
    creatorName: row.creator_display_name || row.creator_username || null,
    maxUses: row.max_uses === null ? null : Number(row.max_uses),
    uses: Number(row.uses),
    expiresAt: row.expires_at === null ? null : Number(row.expires_at),
    grantsAdmin: Boolean(row.grants_admin),
    createdAt: Number(row.created_at)
  };
}

const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateInviteCode(): string {
  const bytes = crypto.randomBytes(8);
  let raw = '';
  for (let i = 0; i < 8; i++) {
    raw += INVITE_ALPHABET[bytes[i] % INVITE_ALPHABET.length];
  }
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
}
