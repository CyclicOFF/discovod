import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatMessageTimestamp(createdAt?: number, fallback?: string): string {
  if (typeof createdAt === "number" && Number.isFinite(createdAt) && createdAt > 0) {
    const date = new Date(createdAt);
    const now = new Date();
    const hh = date.getHours().toString().padStart(2, "0");
    const min = date.getMinutes().toString().padStart(2, "0");

    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfDate = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
    const diffDays = Math.round((startOfToday - startOfDate) / 86_400_000);

    if (diffDays === 0) return `Сегодня, в ${hh}:${min}`;
    if (diffDays === 1) return `Вчера, в ${hh}:${min}`;

    const dd = date.getDate().toString().padStart(2, "0");
    const mm = (date.getMonth() + 1).toString().padStart(2, "0");
    const yyyy = date.getFullYear();
    return `${dd}.${mm}.${yyyy}, ${hh}:${min}`;
  }
  return fallback || "";
}

export function formatMessageTimeOnly(createdAt?: number, fallback?: string): string {
  if (typeof createdAt === "number" && Number.isFinite(createdAt) && createdAt > 0) {
    const date = new Date(createdAt);
    const hh = date.getHours().toString().padStart(2, "0");
    const min = date.getMinutes().toString().padStart(2, "0");
    return `${hh}:${min}`;
  }
  return (fallback || "").split(" ").pop() || "";
}

interface GroupableMessage {
  type?: string;
  authorId?: string;
  author?: { name?: string };
  createdAt?: number;
  replyToId?: string | null;
  systemType?: string | null;
  callInfo?: unknown;
}

export function shouldStartMessageGroup(
  msg: GroupableMessage,
  prevMsg: GroupableMessage | undefined,
  hasDividerBefore = false
): boolean {
  if (!prevMsg || hasDividerBefore) return true;
  if (prevMsg.type === "divider" || prevMsg.systemType || prevMsg.callInfo) return true;
  if (msg.replyToId) return true;

  const prevAuthor = prevMsg.authorId || prevMsg.author?.name || "";
  const curAuthor = msg.authorId || msg.author?.name || "";
  if (!prevAuthor || !curAuthor || prevAuthor !== curAuthor) return true;

  if (
    typeof msg.createdAt === "number" &&
    typeof prevMsg.createdAt === "number" &&
    msg.createdAt > 0 &&
    prevMsg.createdAt > 0
  ) {
    if (Math.abs(msg.createdAt - prevMsg.createdAt) > 7 * 60_000) return true;
    const prevDate = new Date(prevMsg.createdAt);
    const curDate = new Date(msg.createdAt);
    if (
      prevDate.getFullYear() !== curDate.getFullYear() ||
      prevDate.getMonth() !== curDate.getMonth() ||
      prevDate.getDate() !== curDate.getDate()
    ) {
      return true;
    }
  }

  return false;
}
