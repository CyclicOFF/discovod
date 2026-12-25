import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const BACKEND_ROOT = path.resolve(__dirname, '..');
export const HOST = process.env.HOST || '127.0.0.1';
export const PORT = Number(process.env.PORT) || 8080;
export const DB_PATH = process.env.DB_PATH || path.resolve(BACKEND_ROOT, 'discovod.db');
export const UPLOADS_DIR = process.env.UPLOADS_DIR || path.resolve(BACKEND_ROOT, 'uploads');
export const BACKUP_DIR = process.env.BACKUP_DIR || path.resolve(path.dirname(DB_PATH), 'backups');
export const BACKUP_RETENTION_DAYS = Number(process.env.BACKUP_RETENTION_DAYS) || 14;

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });
fs.mkdirSync(BACKUP_DIR, { recursive: true });

function loadJwtSecret(): string {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length > 0) {
    return process.env.JWT_SECRET.trim();
  }

  const secretPath = path.resolve(path.dirname(DB_PATH), '.jwt-secret');
  if (fs.existsSync(secretPath)) {
    const existing = fs.readFileSync(secretPath, 'utf8').trim();
    if (existing.length > 0) return existing;
  }

  const generated = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(secretPath, generated, { encoding: 'utf8', mode: 0o600 });
  return generated;
}

export const JWT_SECRET = loadJwtSecret();
