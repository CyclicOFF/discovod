import type { Message } from '../store/useAppStore';

export interface UnreadBadgeState {
  messagesByChannel: Record<string, Message[]>;
  activeChannelId: string | null;
  readStates: Record<string, number>;
  dms: Array<{ id: string }>;
  currentUser: { id: string; username?: string | null } | null;
}

export function computeUnreadBadgeCount(s: UnreadBadgeState): number {
  let count = 0;
  const myId = s.currentUser?.id;
  const uname = s.currentUser?.username?.toLowerCase();
  const dmIds = new Set(s.dms.map((d) => d.id));

  for (const [chId, msgs] of Object.entries(s.messagesByChannel)) {
    if (chId === s.activeChannelId || chId.startsWith('thread:')) continue;
    const lastRead = s.readStates[chId] || 0;
    const isDm = dmIds.has(chId);
    for (const m of msgs) {
      if (m.type === 'divider' || (m.createdAt || 0) <= lastRead) continue;
      if (m.authorId && myId && m.authorId === myId) continue;
      const txt = (m.content || '').toLowerCase();
      if (isDm || txt.includes('@everyone') || (uname && txt.includes(`@${uname}`))) {
        count++;
      }
    }
  }
  return count;
}
