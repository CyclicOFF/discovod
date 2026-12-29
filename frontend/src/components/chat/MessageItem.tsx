import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, BarChart2, Bookmark, Check, CornerUpLeft, Download, FileText, Forward, MessageSquare, Pencil, PhoneCall, PhoneMissed, Pin, SmilePlus, Star, Trash2, X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { resolveAssetUrl } from '../../lib/api';
import type { ServerEmoji } from '../../lib/api';
import { voiceManager } from '../../lib/webrtc';
import { useAppStore } from '../../store/useAppStore';
import type { Message } from '../../store/useAppStore';
import { MarkdownContent } from './MarkdownContent';
import { EmojiPicker } from './EmojiPicker';
import { VoiceMessagePlayer } from './VoiceMessagePlayer';
import { StyledDisplayName } from '../common/StyledDisplayName';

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
}

const QUICK_EMOJIS = ['👍', '😂', '❤️'];

export function MessageItem({
  message,
  repliedMessage,
  isHighlighted,
  isEditing,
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
  onContextMenu
}: MessageProps) {
  const { setUserPopout, users, servers, currentUser, fontSize, compactMode, activeVoiceChannelId, bookmarkedIds, toggleBookmark, favoriteGifs, toggleFavoriteGif } = useAppStore();
  const [editValue, setEditValue] = useState(message.content || '');
  const [pickerAnchor, setPickerAnchor] = useState<DOMRect | null>(null);
  const pickerOpen = Boolean(pickerAnchor);
  const [lightboxUrl, setLightboxUrl] = useState<{ url: string; name: string } | null>(null);
  const editInputRef = useRef<HTMLInputElement>(null);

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

  const displayName = liveUser?.displayName || author.name;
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

  const showHeader = Boolean(message.isGroupStart || message.replyToId);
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
          <span className="text-xs text-discord-gray-400 ml-1">{message.timestamp}</span>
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
          <span className="text-xs text-discord-gray-400">{message.timestamp}</span>
        </div>
      </div>
    );
  }

  return (
    <div
      data-message-id={message.id}
      onContextMenu={(e) => onContextMenu && onContextMenu(e, message.id)}
      className={cn(
        'relative flex flex-col px-4 py-0.5 group transition-colors duration-100 animate-message-in min-w-0',
        showHeader && !compactMode ? 'mt-[17px]' : '',
        mentionsMe ? 'bg-[#f0b232]/10 border-l-2 border-[#f0b232] hover:bg-[#f0b232]/15' : 'hover:bg-[var(--bg-message-hover)]',
        isHighlighted && 'bg-discord-blue/20!'
      )}
    >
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
              {(message.timestamp || '').split(' ').pop()}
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
                  {(message.timestamp || '').split(' ').pop()}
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
                  <span className="text-[12px] text-[var(--text-muted)] font-medium">{message.timestamp}</span>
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
      {message.attachments && message.attachments.length > 0 && (
        <div className={cn('flex flex-col gap-2 mt-1.5', compactMode ? 'pl-14' : 'pl-[52px]')}>
          {message.attachments.map((att) => {
            const url = resolveAssetUrl(att.url) || att.url;
            if (att.mimeType?.startsWith('image/')) {
              const isGif = att.mimeType === 'image/gif' || url.toLowerCase().includes('.gif');
              const isFavGif = isGif && favoriteGifs.some((f) => f.url === att.url || f.url === url);
              return (
                <div key={att.id} className="relative inline-block max-w-[420px] group/gif self-start">
                  <img
                    src={url}
                    alt={att.name}
                    onClick={() => setLightboxUrl({ url, name: att.name })}
                    className="max-w-full max-h-[320px] rounded-md object-contain cursor-zoom-in border border-[#1e1f22] bg-[#1e1f22]"
                  />
                  {isGif && (
                    <button
                      type="button"
                      title={isFavGif ? 'Убрать GIF из избранного' : 'Сохранить GIF в избранное'}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleFavoriteGif({ url: att.url, previewUrl: att.url, title: att.name || 'GIF' });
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
            }
            if (att.mimeType?.startsWith('video/')) {
              return (
                <video
                  key={att.id}
                  src={url}
                  controls
                  className="max-w-[480px] max-h-[320px] rounded-md bg-black border border-[#1e1f22]"
                />
              );
            }
            if (att.mimeType?.startsWith('audio/')) {
              return <VoiceMessagePlayer key={att.id} url={url} name={att.name} />;
            }
            return (
              <a
                key={att.id}
                href={url}
                download={att.name}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-3 max-w-[380px] bg-[#2b2d31] hover:bg-[#313338] border border-[#1e1f22] rounded-md p-3 transition-colors"
              >
                <FileText className="w-7 h-7 text-discord-blue flex-shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-[#00a8fc] truncate">{att.name}</div>
                  <div className="text-[11px] text-discord-gray-400">{formatBytes(att.size)}</div>
                </div>
                <Download className="w-4 h-4 text-discord-gray-400 flex-shrink-0" />
              </a>
            );
          })}
        </div>
      )}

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
                  onClick={() => setLightboxUrl({ url: em.image!, name: em.title || 'preview' })}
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
                  'inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-xs font-medium cursor-pointer transition-colors',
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

      {/* Lightbox */}
      {lightboxUrl && (
        <div
          onClick={() => setLightboxUrl(null)}
          className="fixed inset-0 z-[300] bg-black/85 flex flex-col items-center justify-center p-6 animate-in fade-in duration-100"
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            className="absolute top-5 right-5 w-10 h-10 rounded-full bg-black/50 hover:bg-black/80 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-6 h-6" />
          </button>
          <img
            src={lightboxUrl.url}
            alt={lightboxUrl.name}
            onClick={(e) => e.stopPropagation()}
            className="max-w-[90vw] max-h-[82vh] object-contain rounded shadow-2xl"
          />
          <div className="mt-3 flex items-center gap-4 text-sm text-gray-300" onClick={(e) => e.stopPropagation()}>
            <a href={lightboxUrl.url} target="_blank" rel="noopener noreferrer" className="hover:text-white hover:underline">
              Открыть оригинал
            </a>
            <a href={lightboxUrl.url} download={lightboxUrl.name} className="hover:text-white hover:underline flex items-center gap-1">
              <Download className="w-4 h-4" /> Скачать
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
