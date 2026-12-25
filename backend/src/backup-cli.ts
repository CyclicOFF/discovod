import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { BACKUP_DIR, BACKUP_RETENTION_DAYS, DB_PATH } from './config.js';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatDatePrefix(now: Date): string {
  return `${now.getUTCFullYear()}-${pad2(now.getUTCMonth() + 1)}-${pad2(now.getUTCDate())}`;
}

function formatTimePart(now: Date): string {
  return `${pad2(now.getUTCHours())}${pad2(now.getUTCMinutes())}${pad2(now.getUTCSeconds())}`;
}

const isDaily = process.argv.includes('--daily');
fs.mkdirSync(BACKUP_DIR, { recursive: true });

const now = new Date();
const todayPrefix = `discovod-${formatDatePrefix(now)}_`;
const existingToday = fs.readdirSync(BACKUP_DIR).some((name) => name.startsWith(todayPrefix) && name.endsWith('.db'));

let createdFilename: string | null = null;

if (!isDaily || !existingToday) {
  const baseName = `discovod-${formatDatePrefix(now)}_${formatTimePart(now)}`;
  let filename = `${baseName}.db`;
  let targetPath = path.join(BACKUP_DIR, filename);
  if (fs.existsSync(targetPath)) {
    filename = `${baseName}_${now.getUTCMilliseconds()}.db`;
    targetPath = path.join(BACKUP_DIR, filename);
  }

  const db = new DatabaseSync(DB_PATH);
  try {
    db.exec('PRAGMA busy_timeout = 5000;');
    db.prepare('VACUUM INTO ?').run(targetPath);
  } finally {
    db.close();
  }
  createdFilename = filename;
}

const cutoffMs = Date.now() - BACKUP_RETENTION_DAYS * 86_400_000;
let pruned = 0;
for (const name of fs.readdirSync(BACKUP_DIR)) {
  if (!name.startsWith('discovod-') || !name.endsWith('.db')) continue;
  const fullPath = path.join(BACKUP_DIR, name);
  try {
    const stat = fs.statSync(fullPath);
    if (stat.isFile() && stat.mtimeMs < cutoffMs) {
      fs.unlinkSync(fullPath);
      pruned += 1;
    }
  } catch {
    // ignore
  }
}

if (createdFilename) {
  console.log(`[Backup CLI] Created ${createdFilename}, pruned ${pruned} old backup(s)`);
} else {
  console.log(`[Backup CLI] Daily backup already exists for today, pruned ${pruned} old backup(s)`);
}
