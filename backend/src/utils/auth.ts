import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { JWT_SECRET } from '../config.js';
import type { InviteCodePublic, InviteCodeRow, UserPublic, UserRow } from '../types.js';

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

export function signToken(userId: string): string {
  return jwt.sign({ userId }, JWT_SECRET, { expiresIn: '30d' });
}

export function verifyToken(token: string): { userId: string } | null {
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as { userId?: unknown };
    if (typeof decoded?.userId === 'string' && decoded.userId.length > 0) {
      return { userId: decoded.userId };
    }
    return null;
  } catch {
    return null;
  }
}

export function toPublicUser(row: UserRow): UserPublic {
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
    customStatus: row.custom_status,
    isAdmin: Boolean(row.is_admin),
    createdAt: Number(row.created_at)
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
