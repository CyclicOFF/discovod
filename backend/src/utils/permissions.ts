import { db } from '../db/index.js';
import type { ChannelPermissionKey, ChannelPermissionOverride, Permission } from '../types.js';

export const ALL_PERMISSIONS: Permission[] = [
  'ADMINISTRATOR',
  'MANAGE_SERVER',
  'MANAGE_CHANNELS',
  'MANAGE_ROLES',
  'MANAGE_MESSAGES',
  'KICK_MEMBERS',
  'BAN_MEMBERS',
  'CREATE_INVITE'
];

export const ALL_CHANNEL_PERMISSIONS: ChannelPermissionKey[] = [
  'VIEW_CHANNEL',
  'SEND_MESSAGES',
  'ATTACH_FILES',
  'CONNECT_VOICE'
];

export function isServerMember(serverId: string, userId: string): boolean {
  const row = db
    .prepare('SELECT 1 as ok FROM server_members WHERE server_id = ? AND user_id = ?')
    .get(serverId, userId);
  return Boolean(row);
}

export function getUserServerPermissions(serverId: string, userId: string): Set<Permission> {
  const result = new Set<Permission>();

  const server = db.prepare('SELECT owner_id FROM servers WHERE id = ?').get(serverId) as
    | { owner_id: string }
    | undefined;

  if (!server) return result;

  if (server.owner_id === userId) {
    for (const p of ALL_PERMISSIONS) result.add(p);
    return result;
  }

  if (!isServerMember(serverId, userId)) return result;

  const roleRows = db.prepare(`
    SELECT r.permissions
    FROM roles r
    INNER JOIN member_roles mr ON mr.role_id = r.id
    WHERE mr.server_id = ? AND mr.user_id = ?
  `).all(serverId, userId) as Array<{ permissions: string }>;

  for (const row of roleRows) {
    try {
      const perms = JSON.parse(row.permissions) as unknown;
      if (Array.isArray(perms)) {
        for (const p of perms) {
          if (p === 'ADMINISTRATOR') {
            for (const all of ALL_PERMISSIONS) result.add(all);
            return result;
          }
          if (ALL_PERMISSIONS.includes(p as Permission)) {
            result.add(p as Permission);
          }
        }
      }
    } catch {
      // ignore invalid JSON
    }
  }

  return result;
}

export function hasPermission(serverId: string, userId: string, perm: Permission): boolean {
  const perms = getUserServerPermissions(serverId, userId);
  return perms.has('ADMINISTRATOR') || perms.has(perm);
}

export function hasChannelPermission(
  serverId: string,
  channelId: string,
  userId: string,
  perm: ChannelPermissionKey
): boolean {
  if (hasPermission(serverId, userId, 'ADMINISTRATOR')) return true;
  if (!isServerMember(serverId, userId)) return false;

  const chRow = db
    .prepare('SELECT permission_overrides FROM channels WHERE id = ? AND server_id = ?')
    .get(channelId, serverId) as { permission_overrides?: string | null } | undefined;
  if (!chRow || !chRow.permission_overrides) return true;

  let overrides: ChannelPermissionOverride[] = [];
  try {
    const parsed = JSON.parse(chRow.permission_overrides);
    if (Array.isArray(parsed)) overrides = parsed;
  } catch {
    return true;
  }
  if (overrides.length === 0) return true;

  // User-specific override takes highest precedence
  const userOv = overrides.find((o) => o && o.targetType === 'user' && o.targetId === userId);
  if (userOv) {
    if (Array.isArray(userOv.allow) && userOv.allow.includes(perm)) return true;
    if (Array.isArray(userOv.deny) && userOv.deny.includes(perm)) return false;
  }

  // Role overrides (allow beats deny across user's roles, matching Discord)
  const roleRows = db
    .prepare('SELECT role_id FROM member_roles WHERE server_id = ? AND user_id = ?')
    .all(serverId, userId) as Array<{ role_id: string }>;
  const roleIdSet = new Set(roleRows.map((r) => r.role_id));

  let roleAllowed = false;
  let roleDenied = false;
  for (const ov of overrides) {
    if (!ov || ov.targetType !== 'role' || !roleIdSet.has(ov.targetId)) continue;
    if (Array.isArray(ov.allow) && ov.allow.includes(perm)) roleAllowed = true;
    if (Array.isArray(ov.deny) && ov.deny.includes(perm)) roleDenied = true;
  }
  if (roleAllowed) return true;
  if (roleDenied) return false;

  return true;
}
