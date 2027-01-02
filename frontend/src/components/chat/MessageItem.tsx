import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, BarChart2, Bookmark, Check, Clock, Copy, CornerUpLeft, Download, Eye, EyeOff, FileText, Forward, MessageSquare, Pencil, PhoneCall, PhoneMissed, Pin, Play, SmilePlus, Star, Trash2 } from 'lucide-react';
import { cn, formatMessageTimeOnly, formatMessageTimestamp } from '../../lib/utils';
import { resolveAssetUrl } from '../../lib/api';
import type { ServerEmoji } from '../../lib/api';
import { voiceManager } from '../../lib/webrtc';
import { useAppStore } from '../../store/useAppStore';
import type { LightboxItem, Message } from '../../store/useAppStore';
import { MarkdownContent } from './MarkdownContent';
import { EmojiPicker } from './EmojiPicker';
import { VoiceMessagePlayer } from './VoiceMessagePlayer';
import { StyledDisplayName } from '../common/StyledDisplayName';

function extractYouTubeIds(text: string): string[] {
  if (!text) return [];
  const regex = /(?:https?:\/\/)?(?:www\.)?(?:youtube\.com\/(?:watch\?[^\s]*v=|shorts\/|embed\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/g;
  const ids = new Set<string>();
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    if (match[1]) ids.add(match[1]);
    if (ids.size >= 2) break;
  }
  return Array.from(ids);
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
}

export interface MessageProps {
  message: Message;
  repliedMessage?: Message;
  isHighlighted?: boolean;
  isEditing?: boolean;
  isGroupStart?: boolean;
  canModerate?: boolean;
  onStartEdit: (id: string) => void;
  onCancelEdit: () => void;
  onSaveEdit: (id: string, content: string) => void;
  onReply: (message: Message) => void;
  onTogglePin: (message: Message) => void;
  onToggleReaction: (messageId: string, emoji: string) => void;
  onVotePoll?: (messageId: string, optionId: string) => void;
  onOpenThread?: (message: Message) => void;
  threadCount?: number;
  onForward?: (message: Message) => void;
  onDelete: (messageId: string) => void;
  onJumpToMessage: (messageId: string) => void;
  onContextMenu?: (e: React.MouseEvent, id: string) => void;
  onLongPress?: (message: Message) => void;
}

const QUICK_EMOJIS = ['👍', '😂', '❤️'];

export function MessageItem({
  message,
  repliedMessage,
  isHighlighted,
  isEditing,
  isGroupStart,
  canModerate,
  onStartEdit,
  onCancelEdit,
  onSaveEdit,
  onReply,
  onTogglePin,
  onToggleReaction,
  onVotePoll,
  onOpenThread,
  threadCount = 0,
  onForward,
  onDelete,
  onJumpToMessage,
  onContextMenu,
  onLongPress
}: MessageProps) {
  const { setUserPopout, users, servers, activeServerId, activeChannelId, currentUser, fontSize, compactMode, activeVoiceChannelId, bookmarkedIds, toggleBookmark, favoriteGifs, toggleFavoriteGif, relationships, openLightbox, addReminder } = useAppStore();
  const [showBlocked, setShowBlocked] = useState(false);
  const [revealedSpoilers, setRevealedSpoilers] = useState<Record<string, boolean>>({});
  const [filePreviews, setFilePreviews] = useState<Record<string, { open: boolean; loading?: boolean; text?: string; error?: string; kind: 'text' | 'pdf' }>>({});
  const [editValue, setEditValue] = useState(message.content || '');
  const [pickerAnchor, setPickerAnchor] = useState<DOMRect | null>(null);
  const pickerOpen = Boolean(pickerAnchor);
  const [playingYoutubeId, setPlayingYoutubeId] = useState<string | null>(null);
  const [msgCtx, setMsgCtx] = useState<{ x: number; y: number } | null>(null);
  const [swipeX, setSwipeX] = useState(0);
  const editInputRef = useRef<HTMLInputElement>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressStartRef = useRef<{ x: number; y: number } | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const swipeXRef = useRef(0);
  const swipeVibratedRef = useRef(false);

  const openChannelImage = (clickedUrl: string, clickedName: string) => {
    const chMsgs = activeChannelId ? (useAppStore.getState().messagesByChannel[activeChannelId] || []) : [];
    const items: LightboxItem[] = [];
    for (const m of chMsgs) {
      if (m.type === 'divider') continue;
      const authorName = m.author?.name || 'Пользователь';
      const ts = formatMessageTimestamp(m.createdAt, m.timestamp);
      for (const att of m.attachments || []) {
        if (att.mimeType?.startsWith('image/')) {
          const url = resolveAssetUrl(att.url) || att.url;
          items.push({ url, name: att.name, authorName, timestamp: ts });
        }
      }
      for (const em of m.embeds || []) {
        if (em.image) {
          items.push({ url: em.image, name: em.title || 'preview', authorName, timestamp: ts });
        }
      }
    }
    const idx = items.findIndex((it) => it.url === clickedUrl);
    if (idx >= 0) {
      openLightbox(items, idx);
    } else {
      openLightbox([{ url: clickedUrl, name: clickedName, authorName: message.author?.name, timestamp: formatMessageTimestamp(message.createdAt, message.timestamp) }], 0);
    }
  };

  const clearLongPress = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressStartRef.current = null;
  };

  useEffect(() => {
    if (!msgCtx) return;
    const close = () => setMsgCtx(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMsgCtx(null);
    };
    window.addEventListener('click', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [msgCtx]);

  useEffect(() => {
    if (!pickerAnchor) return;
    const close = () => setPickerAnchor(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPickerAnchor(null);
    };
    window.addEventListener('click', close);
    window.addEventListener('keydown', onKey);
    window.addEventListener('scroll', close, true);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', close, true);
    };
  }, [pickerAnchor]);

  const emojiMap = new Map<string, ServerEmoji>();
  for (const s of servers) {
    for (const em of s.emojis || []) {
      if (!emojiMap.has(em.name)) emojiMap.set(em.name, em);
    }
  }

  useEffect(() => {
    if (isEditing) {
      setEditValue(message.content || '');
      setTimeout(() => editInputRef.current?.focus(), 0);
    }
  }, [isEditing, message.content]);

  const author = message.author || { name: 'User' };
  const authorId = message.authorId || author.id;
  const liveUser = authorId
    ? (currentUser?.id === authorId ? currentUser : users.find((u) => u.id === authorId))
    : undefined;

  const activeServer = activeServerId && activeServerId !== 'home' ? servers.find((s) => s.id === activeServerId) : undefined;
  const serverMember = authorId && activeServer ? activeServer.members.find((m) => m.userId === authorId) : undefined;
  const displayName = serverMember?.nickname || liveUser?.displayName || author.name;
  const avatarSrc = resolveAssetUrl(liveUser?.avatarUrl ?? author.avatarUrl);
  const nameColor = author.color || (liveUser?.isAdmin ? '#4ade80' : '#ffffff');
  const isOwn = Boolean(authorId && currentUser?.id && authorId === currentUser.id);
  const canDelete = isOwn || Boolean(canModerate) || !authorId;
  const canPin = isOwn || Boolean(canModerate);
  const isBookmarked = Boolean(bookmarkedIds[message.id]);

  const content = message.content || '';
  const mentionsMe = Boolean(
    content.toLowerCase().includes('@everyone') ||
      (currentUser?.username &&
        new RegExp(`@${currentUser.username.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![a-zA-Z0-9_.-])`, 'i').test(content))
  );

  const openPopout = (e: React.MouseEvent<HTMLElement>) => {
    e.stopPropagation();
    setUserPopout({
      rect: e.currentTarget.getBoundingClientRect(),
      member: liveUser || { name: displayName, status: 'online', bio: '' },
      position: 'right',
      isSelf: isOwn
    });
  };

  const handleEditKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && editValue.trim()) {
      e.preventDefault();
      onSaveEdit(message.id, editValue.trim());
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onCancelEdit();
    }
  };

  const replyAuthorName = repliedMessage
    ? (repliedMessage.authorId && users.find((u) => u.id === repliedMessage.authorId)?.displayName) ||
      repliedMessage.author?.name ||
      'Пользователь'
    : '';

  const showHeader = Boolean((isGroupStart ?? message.isGroupStart) || message.replyToId);
  const reactions = message.reactions || [];

  // Compact Discord-style system messages (join, pin)
  if (message.systemInfo) {
    const sys = message.systemInfo;
    return (
      <div
        data-message-id={message.id}
        className="flex items-center gap-3 px-4 py-1.5 my-0.5 hover:bg-black/10 transition-colors animate-message-in min-w-0 text-sm"
      >
        <div className="w-[44px] flex justify-center flex-shrink-0">
          {sys.type === 'member_join' ? (
            <ArrowRight className="w-4 h-4 text-emerald-400" />
          ) : (
            <Pin className="w-4 h-4 text-discord-gray-400" />
          )}
        </div>
        <div className="flex items-center flex-wrap gap-x-1.5 gap-y-0.5 min-w-0 text-discord-gray-300">
          <span className="font-semibold text-white">{sys.actorName}</span>
          {sys.type === 'member_join' ? (
            <span>присоединился(-лась) к серверу.</span>
          ) : (
            <>
              <span>закрепил(а)</span>
              {sys.targetMessageId ? (
                <button
                  type="button"
                  onClick={() => onJumpToMessage(sys.targetMessageId!)}
                  className="text-white font-semibold hover:underline cursor-pointer"
                >
                  сообщение
                </button>
              ) : (
                <span>сообщение</span>
              )}
              <span>в этом канале.</span>
            </>
          )}
          <span className="text-xs text-discord-gray-400 ml-1">
            {formatMessageTimestamp(message.createdAt, message.timestamp)}
          </span>
        </div>
      </div>
    );
  }

  // System call log message (Discord style)
  if (message.callInfo) {
    const info = message.callInfo;
    const isActive = info.status === 'active';
    const isMissed = info.status === 'missed';
    const inThisCall = Boolean(message.channelId && activeVoiceChannelId === message.channelId);

    const formatDuration = (ms: number) => {
      const totalSec = Math.max(1, Math.floor(ms / 1000));
      const hours = Math.floor(totalSec / 3600);
      const mins = Math.floor((totalSec % 3600) / 60);
      const secs = totalSec % 60;
      if (hours > 0) {
        const word = hours === 1 ? 'час' : hours < 5 ? 'часа' : 'часов';
        return `${hours} ${word}`;
      }
      if (mins > 0) {
        const word = mins === 1 ? 'минуту' : mins < 5 ? 'минуты' : 'минут';
        return `${mins} ${word}`;
      }
      return `${secs} сек.`;
    };

    const durationText = info.endedAt ? formatDuration(info.endedAt - info.startedAt) : '';

    return (
      <div
        data-message-id={message.id}
        className="flex items-center gap-3 px-4 py-2 my-1 hover:bg-black/10 transition-colors animate-message-in min-w-0"
      >
        <div className="w-[44px] flex justify-center flex-shrink-0">
          {isMissed ? (
            <PhoneMissed className="w-5 h-5 text-red-400" />
          ) : (
            <PhoneCall className={cn('w-5 h-5 text-emerald-400', isActive && 'animate-pulse')} />
          )}
        </div>
        <div className="flex items-center flex-wrap gap-x-2 gap-y-1 text-sm min-w-0">
          {isActive ? (
            <>
              <span className="font-semibold text-white">{info.callerName}</span>
              <span className="text-discord-gray-300">начал(а) звонок.</span>
              {!inThisCall && message.channelId && (
                <button
                  type="button"
                  onClick={() => voiceManager.joinChannel(message.channelId!)}
                  className="px-2.5 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer transition-colors active:scale-95"
                >
                  Присоединиться
                </button>
              )}
            </>
          ) : isMissed ? (
            <>
              <span className="text-red-400 font-medium">Пропущенный звонок</span>
              <span className="text-discord-gray-400">от</span>
              <span className="font-semibold text-white">{info.callerName}</span>
            </>
          ) : (
            <>
              <span className="font-semibold text-white">{info.callerName}</span>
              <span className="text-discord-gray-300">
                начал(а) звонок{durationText ? ` продолжительностью ${durationText}.` : '.'}
              </span>
            </>
          )}
          <span className="text-xs text-discord-gray-400">
            {formatMessageTimestamp(message.createdAt, message.timestamp)}
          </span>
        </div>
      </div>
    );
  }

  const isBlockedAuthor = Boolean(!isOwn && authorId && relationships[authorId]?.status === 'blocked');

  if (isBlockedAuthor && !showBlocked) {
    return (
      <div
        data-message-id={message.id}
        className="flex items-center gap-2 px-4 py-1.5 my-0.5 bg-white/[0.02] hover:bg-white/[0.04] rounded text-xs text-discord-gray-400"
      >
        <div className="w-[44px] flex-shrink-0 text-right pr-1 opacity-50">—</div>
        <span>1 заблокированное сообщение</span>
        <span className="text-discord-gray-500">—</span>
        <button
          type="button"
          onClick={() => setShowBlocked(true)}
          className="text-discord-blue hover:underline font-medium cursor-pointer"
        >
          Показать
        </button>
      </div>
    );
  }

  return (
    <div
      data-message-id={message.id}
      onTouchStart={(e) => {
        if (isEditing) return;
        const target = e.target as HTMLElement | null;
        if (target && target.closest('button, a, input, video, audio')) return;
        const t = e.touches[0];
        if (!t) return;
        swipeStartRef.current = { x: t.clientX, y: t.clientY };
        if (onLongPress) {
          longPressStartRef.current = { x: t.clientX, y: t.clientY };
          longPressTimerRef.current = setTimeout(() => {
            onLongPress(message);
            longPressTimerRef.current = null;
            longPressStartRef.current = null;
          }, 450);
        }
      }}
      onTouchMove={(e) => {
        const t = e.touches[0];
        if (!t) return;
        const start = longPressStartRef.current;
        if (start && (Math.abs(t.clientX - start.x) > 10 || Math.abs(t.clientY - start.y) > 10)) {
          clearLongPress();
        }
        const sStart = swipeStartRef.current;
        if (sStart && window.innerWidth < 768) {
          const dx = t.clientX - sStart.x;
          const dy = t.clientY - sStart.y;
          if (dx < -10 && Math.abs(dx) > Math.abs(dy) * 1.2) {
            e.stopPropagation();
            clearLongPress();
            const damped = dx < -48 ? -48 + (dx + 48) * 0.25 : dx;
            const clamped = Math.max(-72, damped);
            if (clamped <= -48 && !swipeVibratedRef.current) {
              swipeVibratedRef.current = true;
              try {
                navigator.vibrate?.(10);
              } catch {
                // ignore
              }
            } else if (clamped > -48) {
              swipeVibratedRef.current = false;
            }
            swipeXRef.current = clamped;
            setSwipeX(clamped);
          } else if (swipeXRef.current !== 0 && dx > -8) {
            swipeVibratedRef.current = false;
            swipeXRef.current = 0;
            setSwipeX(0);
          }
        }
      }}
      onTouchEnd={(e) => {
        clearLongPress();
        if (swipeXRef.current <= -48) {
          e.stopPropagation();
          onReply(message);
        }
        swipeStartRef.current = null;
        swipeVibratedRef.current = false;
        swipeXRef.current = 0;
        setSwipeX(0);
      }}
      onTouchCancel={() => {
        clearLongPress();
        swipeStartRef.current = null;
        swipeVibratedRef.current = false;
        swipeXRef.current = 0;
        setSwipeX(0);
      }}
      style={
        swipeX !== 0
          ? { transform: `translate3d(${swipeX}px, 0, 0)`, transition: 'none' }
          : { transition: 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1)' }
      }
      onContextMenu={(e) => {
        if (onContextMenu) {
          onContextMenu(e, message.id);
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        const menuW = 224;
        const menuH = 340;
        setMsgCtx({
          x: Math.max(12, Math.min(e.clientX, window.innerWidth - menuW - 12)),
          y: Math.max(12, Math.min(e.clientY, window.innerHeight - menuH - 12))
        });
      }}
      className={cn(
        'relative flex flex-col px-4 py-0.5 group transition-colors duration-100 animate-message-in min-w-0 touch-pan-y [content-visibility:auto] [contain-intrinsic-size:64px]',
        showHeader && !compactMode ? 'mt-[17px]' : '',
        mentionsMe ? 'bg-[#f0b232]/10 border-l-2 border-[#f0b232] hover:bg-[#f0b232]/15' : 'hover:bg-[var(--bg-message-hover)]',
        isHighlighted && 'bg-discord-blue/20!'
      )}
    >
      {swipeX < -10 && (
        <div
          className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center pointer-events-none"
          style={{ opacity: Math.min(1, Math.abs(swipeX) / 44) }}
        >
          <div
            className={cn(
              'w-8 h-8 rounded-full flex items-center justify-center transition-all duration-150',
              swipeX <= -48
                ? 'bg-discord-blue text-white scale-110 shadow-lg'
                : 'bg-white/10 text-discord-gray-200 scale-90'
            )}
          >
            <CornerUpLeft className="w-4 h-4" />
          </div>
        </div>
      )}
      {/* Hover Quick Actions */}
      {!isEditing && (
        <div
          className={cn(
            'absolute -top-4 right-4 z-20 flex items-center bg-[var(--bg-secondary)] border border-[var(--border-subtle)] rounded-[6px] shadow-[0_2px_8px_rgba(0,0,0,0.28)] p-0.5 gap-0.5 transition-all duration-150',
            pickerOpen
              ? 'opacity-100 translate-y-0 pointer-events-auto'
              : 'opacity-0 translate-y-1 pointer-events-none group-hover:opacity-100 group-hover:translate-y-0 group-hover:pointer-events-auto'
          )}
        >
          {QUICK_EMOJIS.map((em) => (
            <button
              key={em}
              type="button"
              onClick={() => onToggleReaction(message.id, em)}
              title={`Реакция ${em}`}
              className="w-7 h-7 rounded hover:bg-white/10 active:scale-95 flex items-center justify-center text-sm cursor-pointer transition-all"
            >
              {em}
            </button>
          ))}
          <div className="relative">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (pickerAnchor) {
                  setPickerAnchor(null);
                } else {
                  setPickerAnchor(e.currentTarget.getBoundingClientRect());
                }
              }}
              title="Добавить реакцию"
              className="w-7 h-7 rounded hover:bg-white/10 active:scale-95 text-discord-gray-300 hover:text-white flex items-center justify-center cursor-pointer transition-all"
            >
              <SmilePlus className="w-4 h-4" />
            </button>
            {pickerAnchor &&
              createPortal(
                <div
                  className="fixed z-[280] animate-popout-in"
                  style={(() => {
                    const pickerW = 296;
                    const pickerH = 310;
                    const spaceBelow = window.innerHeight - pickerAnchor.bottom;
                    const top = spaceBelow >= pickerH + 16
                      ? pickerAnchor.bottom + 8
                      : Math.max(12, pickerAnchor.top - pickerH - 8);
                    const left = Math.max(12, Math.min(pickerAnchor.right - pickerW, window.innerWidth - pickerW - 12));
                    return { top, left };
                  })()}
                  onClick={(e) => e.stopPropagation()}
                >
                  <EmojiPicker
                    onSelect={(em) => onToggleReaction(message.id, em)}
                    onClose={() => setPickerAnchor(null)}
                  />
                </div>,
                document.body
              )}
          </div>
          <button
            type="button"
            onClick={() => onReply(message)}
            title="Ответить"
            className="w-7 h-7 rounded hover:bg-white/10 active:scale-95 text-discord-gray-300 hover:text-white flex items-center justify-center cursor-pointer transition-all"
          >
            <CornerUpLeft className="w-4 h-4" />
          </button>
          {onForward && (
            <button
              type="button"
              onClick={() => onForward(message)}
              title="Переслать"
              className="w-7 h-7 rounded hover:bg-white/10 active:scale-95 text-discord-gray-300 hover:text-white flex items-center justify-center cursor-pointer transition-all"
            >
              <Forward className="w-4 h-4" />
            </button>
          )}
          {onOpenThread && (
            <button
              type="button"
              onClick={() => onOpenThread(message)}
              title="Открыть ветку"
              className="w-7 h-7 rounded hover:bg-white/10 active:scale-95 text-discord-gray-300 hover:text-white flex items-center justify-center cursor-pointer transition-all"
            >
              <MessageSquare className="w-3.5 h-3.5" />
            </button>
          )}
          {isOwn && (
            <button
              type="button"
              onClick={() => onStartEdit(message.id)}
              title="Изменить"
              className="w-7 h-7 rounded hover:bg-white/10 active:scale-95 text-discord-gray-300 hover:text-white flex items-center justify-center cursor-pointer transition-all"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
          )}
          {canPin && (
            <button
              type="button"
              onClick={() => onTogglePin(message)}
              title={message.pinned ? 'Открепить' : 'Закрепить'}
              className={cn(
                'w-7 h-7 rounded hover:bg-white/10 active:scale-95 flex items-center justify-center cursor-pointer transition-all',
                message.pinned ? 'text-[#f0b232]' : 'text-discord-gray-300 hover:text-white'
              )}
            >
              <Pin className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => toggleBookmark(message.id)}
            title={isBookmarked ? 'Убрать из избранного' : 'В избранное'}
            className={cn(
              'w-7 h-7 rounded hover:bg-white/10 active:scale-95 flex items-center justify-center cursor-pointer transition-all',
              isBookmarked ? 'text-[#f0b232]' : 'text-discord-gray-300 hover:text-white'
            )}
          >
            <Bookmark className={cn('w-3.5 h-3.5', isBookmarked && 'fill-current')} />
          </button>
          {canDelete && (
            <button
              type="button"
              onClick={() => onDelete(message.id)}
              title="Удалить"
              className="w-7 h-7 rounded hover:bg-red-500/85 active:scale-95 text-discord-gray-300 hover:text-white flex items-center justify-center cursor-pointer transition-all"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Reply preview */}
      {message.replyToId && (
        <div
          onClick={() => onJumpToMessage(message.replyToId!)}
          className="flex items-center gap-1.5 ml-6 mb-0.5 text-xs text-discord-gray-400 hover:text-gray-200 cursor-pointer select-none min-w-0"
        >
          <div className="w-7 h-3 border-l-2 border-t-2 border-discord-gray-500 rounded-tl-md mt-2 flex-shrink-0" />
          {repliedMessage ? (
            <>
              <span className="font-semibold text-gray-300 flex-shrink-0">@{replyAuthorName}</span>
              <span className="truncate opacity-80">{repliedMessage.content}</span>
            </>
          ) : (
            <span className="italic opacity-70">Исходное сообщение удалено</span>
          )}
        </div>
      )}

      <div className="flex">
        {compactMode ? (
          <>
            <span className="w-12 flex-shrink-0 text-[10px] text-discord-gray-400 text-right select-none pr-2 pt-0.5">
              {formatMessageTimeOnly(message.createdAt, message.timestamp)}
            </span>
            <div className="flex-1 min-w-0">
              <div className="flex items-baseline gap-2 flex-wrap">
                <span
                  onClick={openPopout}
                  className="font-medium hover:underline cursor-pointer flex-shrink-0"
                  style={{ color: nameColor, fontSize }}
                >
                  {displayName}
                </span>
                {isEditing ? (
                  <div className="flex-1 min-w-[200px]">
                    <input
                      ref={editInputRef}
                      type="text"
                      value={editValue}
                      onChange={(e) => setEditValue(e.target.value)}
                      onKeyDown={handleEditKeyDown}
                      className="w-full bg-[#383a40] text-gray-100 px-3 py-1.5 rounded outline-none"
                      style={{ fontSize }}
                    />
                    <div className="text-[11px] text-discord-gray-400 mt-1">
                      Escape — <button type="button" onClick={onCancelEdit} className="text-[#00a8fc] hover:underline cursor-pointer">отмена</button> • Enter — <button type="button" onClick={() => editValue.trim() && onSaveEdit(message.id, editValue.trim())} className="text-[#00a8fc] hover:underline cursor-pointer">сохранить</button>
                    </div>
                  </div>
                ) : (
                  <span
                    className="text-[var(--text-normal)] whitespace-pre-wrap break-words flex-1 min-w-0"
                    style={{ fontSize, lineHeight: '1.375rem' }}
                  >
                    <MarkdownContent content={content} />
                    {message.editedAt && (
                      <span className="text-[10px] text-discord-gray-400 ml-1.5">(изменено)</span>
                    )}
                    {message.pinned && (
                      <Pin className="inline w-3 h-3 text-[#f0b232] ml-1.5" />
                    )}
                  </span>
                )}
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="w-[56px] flex-shrink-0 flex justify-start">
              {showHeader ? (
                <div
                  onClick={openPopout}
                  className="w-10 h-10 rounded-full bg-discord-blue overflow-hidden cursor-pointer mt-0.5 relative"
                >
                  {avatarSrc ? (
                    <img src={avatarSrc} alt={displayName} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center font-bold text-white">
                      {displayName.charAt(0).toUpperCase()}
                    </div>
                  )}
                </div>
              ) : (
                <div className="w-10 text-[11px] text-discord-gray-400 opacity-0 group-hover:opacity-100 flex items-center justify-end h-[1.375rem] pr-1">
                  {formatMessageTimeOnly(message.createdAt, message.timestamp)}
                </div>
              )}
            </div>

            <div className="flex-1 min-w-0 pb-1 -ml-1">
              {showHeader && (
                <div className="flex items-baseline gap-2 mb-0.5">
                  <StyledDisplayName
                    name={displayName}
                    effect={liveUser?.nameEffect}
                    primaryColor={liveUser?.nameColorPrimary}
                    secondaryColor={liveUser?.nameColorSecondary}
                    fallbackColor={nameColor}
                    onClick={openPopout}
                    className="font-medium hover:underline cursor-pointer"
                  />
                  {liveUser?.isBot && (
                    <span className="bg-[#5865f2] text-white text-[9px] font-bold px-1 py-[1px] rounded uppercase tracking-wide flex-shrink-0 leading-tight">
                      БОТ
                    </span>
                  )}
                  <span className="text-[12px] text-[var(--text-muted)] font-medium">
                    {formatMessageTimestamp(message.createdAt, message.timestamp)}
                  </span>
                  {message.pinned && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] text-[#f0b232]">
                      <Pin className="w-3 h-3" /> закреплено
                    </span>
                  )}
                </div>
              )}

              {isEditing ? (
                <div>
                  <input
                    ref={editInputRef}
                    type="text"
                    value={editValue}
                    onChange={(e) => setEditValue(e.target.value)}
                    onKeyDown={handleEditKeyDown}
                    className="w-full bg-[var(--bg-input)] text-[var(--text-header)] px-3 py-2 rounded-[8px] outline-none"
                    style={{ fontSize }}
                  />
                  <div className="text-[11px] text-[var(--text-muted)] mt-1">
                    Escape — <button type="button" onClick={onCancelEdit} className="text-[#00a8fc] hover:underline cursor-pointer">отмена</button> • Enter — <button type="button" onClick={() => editValue.trim() && onSaveEdit(message.id, editValue.trim())} className="text-[#00a8fc] hover:underline cursor-pointer">сохранить</button>
                  </div>
                </div>
              ) : (
                <div
                  className="text-[var(--text-normal)] leading-[1.375rem] whitespace-pre-wrap break-words"
                  style={{ fontSize }}
                >
                  {content && <MarkdownContent content={content} />}
                  {message.editedAt && (
                    <span className="text-[10px] text-discord-gray-400 ml-1.5 select-none">(изменено)</span>
                  )}
                </div>
              )}

              {message.forwardedFrom && (
                <div className="mt-1.5 border-l-[3px] border-discord-gray-400/60 bg-black/15 rounded-r-md pl-3 pr-3 py-2 max-w-[520px]">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-discord-gray-400 mb-1">
                    <Forward className="w-3 h-3" />
                    <span>Переслано</span>
                  </div>
                  {message.forwardedFrom.content && (
                    <div className="text-sm text-gray-200 whitespace-pre-wrap break-words">
                      <MarkdownContent content={message.forwardedFrom.content} />
                    </div>
                  )}
                  {message.forwardedFrom.attachments && message.forwardedFrom.attachments.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-2">
                      {message.forwardedFrom.attachments.map((att) =>
                        att.mimeType?.startsWith('image/') ? (
                          <img
                            key={att.id}
                            src={resolveAssetUrl(att.url) || att.url}
                            alt={att.name}
                            className="max-h-36 rounded border border-[#1e1f22]"
                          />
                        ) : (
                          <span key={att.id} className="text-xs text-[#00a8fc] underline">
                            {att.name}
                          </span>
                        )
                      )}
                    </div>
                  )}
                  <div className="mt-1.5 text-[11px] text-discord-gray-400 flex items-center gap-1.5 flex-wrap">
                    <span className="font-medium text-gray-300">{message.forwardedFrom.authorName}</span>
                    {message.forwardedFrom.channelName && <span>• {message.forwardedFrom.channelName}</span>}
                    {message.forwardedFrom.originalTimestamp && <span>• {message.forwardedFrom.originalTimestamp}</span>}
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* Attachments */}
      {message.attachments && message.attachments.length > 0 && (() => {
        const imageAtts = message.attachments.filter((a) => a.mimeType?.startsWith('image/'));
        const otherAtts = message.attachments.filter((a) => !a.mimeType?.startsWith('image/'));
        const isAttSpoiler = (att: (typeof message.attachments)[number]) =>
          Boolean(att.spoiler || att.name?.startsWith('SPOILER_'));
        const cleanAttName = (name: string) => name.replace(/^SPOILER_/, '');
        const renderImageAtt = (att: (typeof imageAtts)[number], isGrid: boolean) => {
          const url = resolveAssetUrl(att.url) || att.url;
          const isGif = att.mimeType === 'image/gif' || url.toLowerCase().includes('.gif');
          const isFavGif = isGif && favoriteGifs.some((f) => f.url === att.url || f.url === url);
          const hiddenSpoiler = isAttSpoiler(att) && !revealedSpoilers[att.id];
          const displayName = cleanAttName(att.name);
          return (
            <div
              key={att.id}
              onClick={
                hiddenSpoiler
                  ? (e) => {
                      e.stopPropagation();
                      setRevealedSpoilers((prev) => ({ ...prev, [att.id]: true }));
                    }
                  : undefined
              }
              className={cn(
                'relative group/gif overflow-hidden',
                isGrid ? 'w-full h-[180px] bg-[#1e1f22]' : 'inline-block max-w-[420px] self-start rounded-md',
                hiddenSpoiler && 'cursor-pointer'
              )}
            >
              <img
                src={url}
                alt={displayName}
                onClick={hiddenSpoiler ? undefined : () => openChannelImage(url, displayName)}
                className={cn(
                  'bg-[#1e1f22] transition-all duration-200',
                  hiddenSpoiler ? 'blur-2xl scale-110 brightness-50 pointer-events-none select-none' : 'cursor-zoom-in',
                  isGrid
                    ? 'w-full h-full object-cover hover:opacity-95'
                    : 'max-w-full max-h-[320px] rounded-md object-contain border border-[#1e1f22]'
                )}
              />
              {hiddenSpoiler && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/30">
                  <span className="px-3 py-1.5 rounded-full bg-[#111214]/90 border border-white/15 text-[11px] font-bold uppercase tracking-widest text-white shadow-lg">
                    СПОЙЛЕР
                  </span>
                </div>
              )}
              {isGif && !hiddenSpoiler && (
                <button
                  type="button"
                  title={isFavGif ? 'Убрать GIF из избранного' : 'Сохранить GIF в избранное'}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleFavoriteGif({ url: att.url, previewUrl: att.url, title: displayName || 'GIF' });
                  }}
                  className={cn(
                    'absolute top-2 right-2 p-1.5 rounded-md bg-black/70 hover:bg-black/90 transition-opacity cursor-pointer',
                    isFavGif ? 'text-amber-400 opacity-100' : 'text-gray-200 opacity-0 group-hover/gif:opacity-100'
                  )}
                >
                  <Star className={cn('w-4 h-4', isFavGif && 'fill-amber-400')} />
                </button>
              )}
            </div>
          );
        };
        return (
          <div className={cn('flex flex-col gap-2 mt-1.5', compactMode ? 'pl-14' : 'pl-[52px]')}>
            {imageAtts.length >= 2 ? (
              <div className="grid grid-cols-2 max-w-[460px] gap-1 rounded-xl overflow-hidden border border-[#1e1f22]">
                {imageAtts.map((att) => renderImageAtt(att, true))}
              </div>
            ) : (
              imageAtts.map((att) => renderImageAtt(att, false))
            )}
            {otherAtts.map((att) => {
              const url = resolveAssetUrl(att.url) || att.url;
              const hiddenSpoiler = isAttSpoiler(att) && !revealedSpoilers[att.id];
              const displayName = cleanAttName(att.name);
              if (att.mimeType?.startsWith('video/')) {
                return (
                  <div
                    key={att.id}
                    onClick={
                      hiddenSpoiler
                        ? (e) => {
                            e.stopPropagation();
                            setRevealedSpoilers((prev) => ({ ...prev, [att.id]: true }));
                          }
                        : undefined
                    }
                    className={cn(
                      'relative inline-block max-w-[480px] rounded-md overflow-hidden bg-black border border-[#1e1f22]',
                      hiddenSpoiler && 'cursor-pointer'
                    )}
                  >
                    <video
                      src={url}
                      controls={!hiddenSpoiler}
                      className={cn(
                        'max-w-[480px] max-h-[320px] block transition-all duration-200',
                        hiddenSpoiler && 'blur-2xl scale-110 brightness-50 pointer-events-none'
                      )}
                    />
                    {hiddenSpoiler && (
                      <div className="absolute inset-0 flex items-center justify-center bg-black/35">
                        <span className="px-3 py-1.5 rounded-full bg-[#111214]/90 border border-white/15 text-[11px] font-bold uppercase tracking-widest text-white shadow-lg">
                          СПОЙЛЕР
                        </span>
                      </div>
                    )}
                  </div>
                );
              }
              if (att.mimeType?.startsWith('audio/')) {
                return <VoiceMessagePlayer key={att.id} url={url} name={displayName} />;
              }
              if (hiddenSpoiler) {
                return (
                  <button
                    key={att.id}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setRevealedSpoilers((prev) => ({ ...prev, [att.id]: true }));
                    }}
                    className="relative flex items-center gap-3 max-w-[380px] bg-[#1e1f22] hover:bg-[#2b2d31] border border-[#1e1f22] rounded-md p-3 transition-colors cursor-pointer text-left overflow-hidden"
                  >
                    <FileText className="w-7 h-7 text-discord-gray-400 flex-shrink-0 blur-[2px]" />
                    <div className="min-w-0 flex-1 blur-[4px] select-none">
                      <div className="text-sm font-medium text-gray-300 truncate">{displayName}</div>
                      <div className="text-[11px] text-discord-gray-400">{formatBytes(att.size)}</div>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-[#111214]/95 border border-white/15 text-[10px] font-bold uppercase tracking-widest text-white flex-shrink-0">
                      СПОЙЛЕР
                    </span>
                  </button>
                );
              }
              const lowerName = displayName.toLowerCase();
              const isPdf = att.mimeType === 'application/pdf' || lowerName.endsWith('.pdf');
              const isTextFile =
                att.mimeType?.startsWith('text/') ||
                att.mimeType === 'application/json' ||
                /\.(txt|md|json|log|js|ts|tsx|jsx|py|css|html|xml|yml|yaml|csv|sh|rs|go|sql)$/i.test(lowerName);
              const previewState = filePreviews[att.id];
              const togglePreview = async () => {
                if (previewState?.open) {
                  setFilePreviews((prev) => ({ ...prev, [att.id]: { ...prev[att.id], open: false } }));
                  return;
                }
                if (isPdf) {
                  setFilePreviews((prev) => ({ ...prev, [att.id]: { open: true, kind: 'pdf' } }));
                  return;
                }
                setFilePreviews((prev) => ({ ...prev, [att.id]: { open: true, loading: true, kind: 'text' } }));
                try {
                  const resp = await fetch(url);
                  if (!resp.ok) throw new Error('load');
                  const raw = await resp.text();
                  const capped = raw.length > 40000 ? `${raw.slice(0, 40000)}\n\n... (обрезано до 40 КБ)` : raw;
                  setFilePreviews((prev) => ({ ...prev, [att.id]: { open: true, loading: false, text: capped, kind: 'text' } }));
                } catch {
                  setFilePreviews((prev) => ({ ...prev, [att.id]: { open: true, loading: false, error: 'Не удалось загрузить превью', kind: 'text' } }));
                }
              };

              return (
                <div key={att.id} className="max-w-[560px] rounded-md border border-[#1e1f22] bg-[#2b2d31] overflow-hidden">
                  <div className="flex items-center gap-3 p-3 hover:bg-[#313338] transition-colors">
                    <FileText className="w-7 h-7 text-discord-blue flex-shrink-0" />
                    <a
                      href={url}
                      download={displayName}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-w-0 flex-1"
                    >
                      <div className="text-sm font-medium text-[#00a8fc] hover:underline truncate">{displayName}</div>
                      <div className="text-[11px] text-discord-gray-400">{formatBytes(att.size)}</div>
                    </a>
                    {(isPdf || isTextFile) && (
                      <button
                        type="button"
                        onClick={togglePreview}
                        className="px-2 py-1 rounded bg-[#1e1f22] hover:bg-discord-blue text-[11px] font-medium text-gray-200 hover:text-white flex items-center gap-1 cursor-pointer transition-colors flex-shrink-0"
                      >
                        {previewState?.open ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        <span>{previewState?.open ? 'Скрыть' : 'Превью'}</span>
                      </button>
                    )}
                    <a
                      href={url}
                      download={displayName}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-discord-gray-400 hover:text-white flex-shrink-0"
                    >
                      <Download className="w-4 h-4" />
                    </a>
                  </div>
                  {previewState?.open && (
                    <div className="border-t border-[#1e1f22] bg-[#1e1f22]">
                      {previewState.kind === 'pdf' ? (
                        <iframe src={url} title={displayName} className="w-full h-[360px] bg-white" />
                      ) : previewState.loading ? (
                        <div className="p-3 text-xs text-discord-gray-400">Загрузка...</div>
                      ) : previewState.error ? (
                        <div className="p-3 text-xs text-red-300">{previewState.error}</div>
                      ) : (
                        <pre className="p-3 text-[12px] font-mono text-gray-200 max-h-[280px] overflow-auto whitespace-pre-wrap break-words scrollbar-thin">
                          {previewState.text}
                        </pre>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        );
      })()}

      {/* YouTube Embeds */}
      {(() => {
        const ytIds = extractYouTubeIds(content);
        if (ytIds.length === 0) return null;
        return (
          <div className={cn('flex flex-col gap-2 mt-1.5', compactMode ? 'pl-14' : 'pl-[52px]')}>
            {ytIds.map((ytId) => {
              const isPlaying = playingYoutubeId === ytId;
              return (
                <div
                  key={ytId}
                  className="max-w-[440px] w-full rounded-lg overflow-hidden bg-[#18191e] border border-white/[0.08] border-l-[3px] border-l-[#ff0033] shadow-sm"
                >
                  <div className="px-3 py-1.5 text-[11px] font-semibold text-discord-gray-300 flex items-center justify-between">
                    <span>YouTube</span>
                    <a
                      href={`https://www.youtube.com/watch?v=${ytId}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#00a8fc] hover:underline"
                    >
                      Открыть на сайте
                    </a>
                  </div>
                  <div className="relative aspect-video bg-black">
                    {isPlaying ? (
                      <iframe
                        src={`https://www.youtube-nocookie.com/embed/${ytId}?autoplay=1`}
                        title="YouTube video player"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                        className="w-full h-full border-0"
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => setPlayingYoutubeId(ytId)}
                        className="w-full h-full relative group/yt cursor-pointer block"
                      >
                        <img
                          src={`https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`}
                          alt="YouTube preview"
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-0 bg-black/25 group-hover/yt:bg-black/40 transition-colors flex items-center justify-center">
                          <div className="w-14 h-10 rounded-xl bg-[#ff0033] group-hover/yt:scale-110 transition-transform flex items-center justify-center shadow-lg">
                            <Play className="w-5 h-5 text-white fill-white ml-0.5" />
                          </div>
                        </div>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        );
      })()}

      {/* Embeds */}
      {message.embeds && message.embeds.length > 0 && (
        <div className={cn('flex flex-col gap-2 mt-1.5', compactMode ? 'pl-14' : 'pl-[52px]')}>
          {message.embeds.map((em, idx) => (
            <div
              key={`${em.url}-${idx}`}
              className="max-w-[440px] bg-[var(--bg-secondary)] border border-[var(--border-subtle)] rounded-[6px] border-l-[3px] border-l-discord-blue p-3 shadow-sm"
            >
              {em.siteName && (
                <div className="text-[11px] text-discord-gray-400 mb-0.5">{em.siteName}</div>
              )}
              {em.title && (
                <a
                  href={em.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm font-semibold text-[#00a8fc] hover:underline block mb-1"
                >
                  {em.title}
                </a>
              )}
              {em.description && (
                <div className="text-xs text-gray-300 leading-relaxed mb-2">{em.description}</div>
              )}
              {em.image && (
                <img
                  src={em.image}
                  alt={em.title || ''}
                  onClick={() => openChannelImage(em.image!, em.title || 'preview')}
                  className="max-w-full max-h-[240px] rounded object-cover cursor-zoom-in"
                />
              )}
            </div>
          ))}
        </div>
      )}

      {/* Poll */}
      {message.poll && (() => {
        const poll = message.poll;
        const totalVotes = poll.options.reduce((sum, o) => sum + (o.voterIds?.length || 0), 0);
        return (
          <div className={cn('mt-1.5 mb-1', compactMode ? 'pl-14' : 'pl-[52px]')}>
            <div className="max-w-[420px] bg-[#1a1b1f] border border-white/[0.08] rounded-xl p-3.5">
              <div className="flex items-center gap-2 text-sm font-bold text-white mb-2.5">
                <BarChart2 className="w-4 h-4 text-discord-blue flex-shrink-0" />
                <span className="break-words">{poll.question}</span>
              </div>
              <div className="flex flex-col gap-1.5">
                {poll.options.map((opt) => {
                  const count = opt.voterIds?.length || 0;
                  const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
                  const voted = Boolean(currentUser?.id && opt.voterIds?.includes(currentUser.id));
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onVotePoll?.(message.id, opt.id)}
                      className={cn(
                        'relative w-full text-left px-3 py-2 rounded-lg border overflow-hidden cursor-pointer transition-all active:scale-[0.99]',
                        voted
                          ? 'border-discord-blue/80 bg-discord-blue/15'
                          : 'border-white/[0.06] bg-[#222328] hover:border-white/[0.15]'
                      )}
                    >
                      <div
                        className={cn(
                          'absolute inset-y-0 left-0 transition-all duration-300',
                          voted ? 'bg-discord-blue/30' : 'bg-white/[0.07]'
                        )}
                        style={{ width: `${pct}%` }}
                      />
                      <div className="relative flex items-center justify-between gap-2 text-sm">
                        <span className="flex items-center gap-1.5 text-gray-100 min-w-0">
                          {voted && <Check className="w-3.5 h-3.5 text-discord-blue flex-shrink-0" />}
                          <span className="truncate">{opt.text}</span>
                        </span>
                        <span className="text-xs text-discord-gray-300 flex-shrink-0 tabular-nums">
                          {pct}% ({count})
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
              <div className="text-[11px] text-discord-gray-400 mt-2 flex items-center justify-between">
                <span>Всего голосов: {totalVotes}</span>
                {poll.allowMultiple && <span>Можно выбрать несколько</span>}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Thread badge */}
      {threadCount > 0 && onOpenThread && (
        <div className={cn('mt-1 mb-0.5', compactMode ? 'pl-14' : 'pl-[52px]')}>
          <button
            type="button"
            onClick={() => onOpenThread(message)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#1a1b1f] hover:bg-[#2a2c34] border border-white/[0.08] text-xs font-medium text-[#7aa2f7] cursor-pointer transition-colors"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>{threadCount} ответов в ветке →</span>
          </button>
        </div>
      )}

      {/* Reactions bar */}
      {reactions.length > 0 && (
        <div className={cn('flex flex-wrap gap-1 mt-1 mb-1', compactMode ? 'pl-14' : 'pl-[52px]')}>
          {reactions.map((r) => {
            const reactedByMe = Boolean(currentUser?.id && r.userIds.includes(currentUser.id));
            const customMatch = r.emoji.startsWith(':') && r.emoji.endsWith(':')
              ? emojiMap.get(r.emoji.slice(1, -1))
              : undefined;
            return (
              <button
                key={r.emoji}
                type="button"
                onClick={() => onToggleReaction(message.id, r.emoji)}
                className={cn(
                  'inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-xs font-medium cursor-pointer transition-all duration-150 active:scale-90 animate-reaction-pop',
                  reactedByMe
                    ? 'bg-discord-blue/20 border-discord-blue text-[#c9cdfb]'
                    : 'bg-[#2b2d31] border-transparent text-gray-300 hover:border-discord-gray-500'
                )}
              >
                {customMatch ? (
                  <img src={resolveAssetUrl(customMatch.imageUrl)} alt={r.emoji} className="w-4 h-4 object-contain" />
                ) : (
                  <span className="text-sm leading-none">{r.emoji}</span>
                )}
                <span>{r.userIds.length}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Message Right-Click Context Menu */}
      {msgCtx &&
        createPortal(
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ left: msgCtx.x, top: msgCtx.y }}
            className="fixed z-[310] w-[224px] bg-[var(--bg-floating)] rounded-lg shadow-[0_14px_40px_rgba(0,0,0,0.72)] border border-[var(--border-subtle)] p-1.5 flex flex-col gap-0.5 text-sm animate-popout-in"
          >
            <div className="flex items-center justify-between px-1 py-1 mb-0.5 border-b border-[var(--border-subtle)]">
              {QUICK_EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => {
                    onToggleReaction(message.id, em);
                    setMsgCtx(null);
                  }}
                  className="w-8 h-8 rounded hover:bg-white/10 flex items-center justify-center text-base cursor-pointer"
                >
                  {em}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                onReply(message);
                setMsgCtx(null);
              }}
              className="flex items-center gap-2.5 px-2.5 py-1.5 rounded text-gray-200 hover:bg-discord-blue hover:text-white text-left cursor-pointer"
            >
              <CornerUpLeft className="w-4 h-4" />
              Ответить
            </button>
            {isOwn && (
              <button
                type="button"
                onClick={() => {
                  onStartEdit(message.id);
                  setMsgCtx(null);
                }}
                className="flex items-center gap-2.5 px-2.5 py-1.5 rounded text-gray-200 hover:bg-discord-blue hover:text-white text-left cursor-pointer"
              >
                <Pencil className="w-4 h-4" />
                Изменить
              </button>
            )}
            {canPin && (
              <button
                type="button"
                onClick={() => {
                  onTogglePin(message);
                  setMsgCtx(null);
                }}
                className="flex items-center gap-2.5 px-2.5 py-1.5 rounded text-gray-200 hover:bg-discord-blue hover:text-white text-left cursor-pointer"
              >
                <Pin className="w-4 h-4" />
                {message.pinned ? 'Открепить' : 'Закрепить'}
              </button>
            )}
            {onForward && (
              <button
                type="button"
                onClick={() => {
                  onForward(message);
                  setMsgCtx(null);
                }}
                className="flex items-center gap-2.5 px-2.5 py-1.5 rounded text-gray-200 hover:bg-discord-blue hover:text-white text-left cursor-pointer"
              >
                <Forward className="w-4 h-4" />
                Переслать
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                toggleBookmark(message.id);
                setMsgCtx(null);
              }}
              className="flex items-center gap-2.5 px-2.5 py-1.5 rounded text-gray-200 hover:bg-discord-blue hover:text-white text-left cursor-pointer"
            >
              <Bookmark className="w-4 h-4" />
              {isBookmarked ? 'Убрать из закладок' : 'В закладки'}
            </button>
            {activeChannelId && (
              <div className="px-2.5 py-1.5">
                <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-discord-gray-400 mb-1">
                  <Clock className="w-3 h-3" />
                  Напомнить через
                </div>
                <div className="flex gap-1">
                  {([
                    { label: '15м', ms: 15 * 60_000 },
                    { label: '1ч', ms: 60 * 60_000 },
                    { label: '3ч', ms: 3 * 60 * 60_000 },
                    { label: '24ч', ms: 24 * 60 * 60_000 }
                  ]).map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => {
                        addReminder({
                          messageId: message.id,
                          channelId: activeChannelId,
                          serverId: activeServerId && activeServerId !== 'home' ? activeServerId : null,
                          authorName: message.author?.name || 'Пользователь',
                          preview: (content || '').slice(0, 120) || 'Вложение / сообщение',
                          remindAt: Date.now() + opt.ms
                        });
                        setMsgCtx(null);
                      }}
                      className="flex-1 py-1 rounded bg-[#25272e] hover:bg-discord-blue text-[11px] font-semibold text-gray-200 hover:text-white cursor-pointer transition-colors"
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {content && (
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(content).catch(() => {});
                  setMsgCtx(null);
                }}
                className="flex items-center gap-2.5 px-2.5 py-1.5 rounded text-gray-200 hover:bg-discord-blue hover:text-white text-left cursor-pointer"
              >
                <Copy className="w-4 h-4" />
                Копировать текст
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(message.id).catch(() => {});
                setMsgCtx(null);
              }}
              className="flex items-center gap-2.5 px-2.5 py-1.5 rounded text-gray-200 hover:bg-discord-blue hover:text-white text-left cursor-pointer"
            >
              <Copy className="w-4 h-4" />
              Копировать ID
            </button>
            {canDelete && (
              <>
                <div className="my-0.5 border-b border-[var(--border-subtle)]" />
                <button
                  type="button"
                  onClick={() => {
                    onDelete(message.id);
                    setMsgCtx(null);
                  }}
                  className="flex items-center gap-2.5 px-2.5 py-1.5 rounded text-red-400 hover:bg-red-500/20 text-left cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  Удалить сообщение
                </button>
              </>
            )}
          </div>,
          document.body
        )}
    </div>
  );
}
