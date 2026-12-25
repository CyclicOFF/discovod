import crypto from 'node:crypto';
import QRCode from 'qrcode';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const BACKUP_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateTotpSecret(byteLength = 20): string {
  const bytes = crypto.randomBytes(byteLength);
  let bits = 0;
  let value = 0;
  let output = '';

  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }

  return output;
}

export function base32Decode(secret: string): Buffer {
  const cleaned = secret.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];

  for (let i = 0; i < cleaned.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }

  return Buffer.from(out);
}

function hotpAtCounter(secret: string, counter: number): string {
  const key = base32Decode(secret);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(counter));

  const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  const otp = binary % 1_000_000;
  return String(otp).padStart(6, '0');
}

export function generateTotpCode(secret: string, nowMs = Date.now()): string {
  const counter = Math.floor(nowMs / 1000 / 30);
  return hotpAtCounter(secret, counter);
}

export function verifyTotpCode(secret: string, code: string, window = 1, nowMs = Date.now()): boolean {
  const cleaned = code.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(cleaned)) return false;

  const baseCounter = Math.floor(nowMs / 1000 / 30);
  const candidateBuf = Buffer.from(cleaned, 'utf8');

  for (let offset = -window; offset <= window; offset++) {
    const expected = hotpAtCounter(secret, baseCounter + offset);
    const expectedBuf = Buffer.from(expected, 'utf8');
    if (candidateBuf.length === expectedBuf.length && crypto.timingSafeEqual(candidateBuf, expectedBuf)) {
      return true;
    }
  }

  return false;
}

export function buildOtpAuthUrl(username: string, secret: string): string {
  const label = encodeURIComponent(`Discovod:${username}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=Discovod&algorithm=SHA1&digits=6&period=30`;
}

export async function generateQrDataUrl(otpauthUrl: string): Promise<string> {
  return QRCode.toDataURL(otpauthUrl, { margin: 1, width: 220 });
}

export function generateBackupCodes(count = 8): string[] {
  const codes = new Set<string>();
  while (codes.size < count) {
    const bytes = crypto.randomBytes(8);
    let raw = '';
    for (let i = 0; i < 8; i++) {
      raw += BACKUP_ALPHABET[bytes[i] % BACKUP_ALPHABET.length];
    }
    codes.add(`${raw.slice(0, 4)}-${raw.slice(4, 8)}`);
  }
  return Array.from(codes);
}

export function normalizeBackupCode(input: string): string {
  return input.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function hashBackupCode(userId: string, code: string): string {
  const normalized = normalizeBackupCode(code);
  return crypto.createHash('sha256').update(`discovod-backup:${userId}:${normalized}`).digest('hex');
}

export function hashBackupCodeList(userId: string, codes: string[]): string {
  const hashes = codes.map((c) => hashBackupCode(userId, c));
  return JSON.stringify(hashes);
}

function parseHashes(storedJson: string | null | undefined): string[] {
  if (!storedJson) return [];
  try {
    const parsed = JSON.parse(storedJson);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function countRemainingBackupCodes(storedJson: string | null | undefined): number {
  return parseHashes(storedJson).length;
}

export function consumeBackupCode(
  userId: string,
  storedJson: string | null | undefined,
  candidate: string
): { matched: boolean; remainingHashesJson: string } {
  const normalized = normalizeBackupCode(candidate);
  const hashes = parseHashes(storedJson);
  if (normalized.length !== 8 || hashes.length === 0) {
    return { matched: false, remainingHashesJson: JSON.stringify(hashes) };
  }

  const candidateHash = hashBackupCode(userId, normalized);
  const idx = hashes.findIndex((h) => {
    const a = Buffer.from(h, 'utf8');
    const b = Buffer.from(candidateHash, 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  });

  if (idx === -1) {
    return { matched: false, remainingHashesJson: JSON.stringify(hashes) };
  }

  const remaining = hashes.filter((_, i) => i !== idx);
  return { matched: true, remainingHashesJson: JSON.stringify(remaining) };
}
