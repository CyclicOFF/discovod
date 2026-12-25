import fs from 'node:fs';
import path from 'node:path';
import { BACKUP_DIR, BACKUP_RETENTION_DAYS } from '../config.js';
import { db } from '../db/index.js';

export interface BackupFileInfo {
  filename: string;
  sizeBytes: number;
  createdAt: number;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatDatePrefix(now: Date): string {
  return `${now.getUTCFullYear()}-${pad2(now.getUTCMonth() + 1)}-${pad2(now.getUTCDate())}`;
}

function formatTimePart(now: Date): string {
  return `${pad2(now.getUTCHours())}${pad2(now.getUTCMinutes())}${pad2(now.getUTCSeconds())}`;
}

export function pruneOldBackups(): number {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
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
      // ignore individual stat/unlink errors
    }
  }

  return pruned;
}

export function hasBackupForToday(now = new Date()): boolean {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const prefix = `discovod-${formatDatePrefix(now)}_`;
  for (const name of fs.readdirSync(BACKUP_DIR)) {
    if (name.startsWith(prefix) && name.endsWith('.db')) {
      return true;
    }
  }
  return false;
}

export function runDatabaseBackup(
  reason: 'scheduled' | 'manual' | 'startup' = 'scheduled'
): BackupFileInfo & { prunedCount: number } {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const now = new Date();
  const baseName = `discovod-${formatDatePrefix(now)}_${formatTimePart(now)}`;
  let filename = `${baseName}.db`;
  let targetPath = path.join(BACKUP_DIR, filename);

  if (fs.existsSync(targetPath)) {
    filename = `${baseName}_${now.getUTCMilliseconds()}.db`;
    targetPath = path.join(BACKUP_DIR, filename);
  }

  db.prepare('VACUUM INTO ?').run(targetPath);
  const stat = fs.statSync(targetPath);
  const prunedCount = pruneOldBackups();

  console.log(
    `[Backup] (${reason}) Created ${filename} (${stat.size} bytes), pruned ${prunedCount} old backup(s)`
  );

  return {
    filename,
    sizeBytes: stat.size,
    createdAt: Math.round(stat.mtimeMs),
    prunedCount
  };
}

export function listDatabaseBackups(): BackupFileInfo[] {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const files: BackupFileInfo[] = [];

  for (const name of fs.readdirSync(BACKUP_DIR)) {
    if (!name.startsWith('discovod-') || !name.endsWith('.db')) continue;
    const fullPath = path.join(BACKUP_DIR, name);
    try {
      const stat = fs.statSync(fullPath);
      if (stat.isFile()) {
        files.push({
          filename: name,
          sizeBytes: stat.size,
          createdAt: Math.round(stat.mtimeMs)
        });
      }
    } catch {
      // ignore
    }
  }

  files.sort((a, b) => b.createdAt - a.createdAt);
  return files;
}

export function startAutoBackupScheduler(): void {
  setTimeout(() => {
    try {
      if (!hasBackupForToday()) {
        runDatabaseBackup('startup');
      } else {
        pruneOldBackups();
      }
    } catch (err) {
      console.error('[Backup] Startup backup error:', err);
    }
  }, 5000).unref();

  setInterval(() => {
    try {
      if (!hasBackupForToday()) {
        runDatabaseBackup('scheduled');
      }
    } catch (err) {
      console.error('[Backup] Scheduled backup error:', err);
    }
  }, 60 * 60 * 1000).unref();
}
