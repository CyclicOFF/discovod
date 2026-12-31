import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Bookmark, Copy, Forward, MessageSquareReply, Pencil, Pin, Trash2 } from 'lucide-react';
import type { Message } from '../../store/useAppStore';

const QUICK_EMOJIS = ['👍', '❤️', '😂', '🔥', '👀', '😭'];

interface MobileMessageSheetProps {
  message: Message | null;
  isOwn: boolean;
  canDelete: boolean;
  canPin: boolean;
  isBookmarked: boolean;
  onClose: () => void;
  onReact: (emoji: string) => void;
  onReply: () => void;
  onCopy: () => void;
  onToggleBookmark: () => void;
  onForward: () => void;
  onEdit: () => void;
  onTogglePin: () => void;
  onDelete: () => void;
}

export function MobileMessageSheet({
  message,
  isOwn,
  canDelete,
  canPin,
  isBookmarked,
  onClose,
  onReact,
  onReply,
  onCopy,
  onToggleBookmark,
  onForward,
  onEdit,
  onTogglePin,
  onDelete
}: MobileMessageSheetProps) {
  useEffect(() => {
    if (!message) return;
    window.getSelection()?.removeAllRanges();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [message, onClose]);

  if (!message) return null;

  return createPortal(
    <div
      onClick={onClose}
      className="fixed inset-0 z-[320] bg-black/65 flex flex-col justify-end animate-backdrop-in md:hidden"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-[#1f2025] rounded-t-2xl border-t border-white/[0.1] pb-safe shadow-2xl animate-sheet-up select-none"
      >
        <div className="w-10 h-1 rounded-full bg-white/20 mx-auto mt-2.5 mb-2" />

        {/* Quick Reactions */}
        <div className="px-4 py-2 flex items-center justify-between gap-2 border-b border-white/[0.06]">
          {QUICK_EMOJIS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => {
                onReact(emoji);
                onClose();
              }}
              className="w-11 h-11 rounded-full bg-[#2b2d31] active:scale-90 text-xl flex items-center justify-center transition-transform cursor-pointer"
            >
              {emoji}
            </button>
          ))}
        </div>

        <div className="p-2 flex flex-col gap-0.5 text-[15px]">
          <button
            type="button"
            onClick={() => {
              onReply();
              onClose();
            }}
            className="flex items-center gap-3.5 px-3.5 py-3 rounded-xl text-gray-100 active:bg-white/[0.08] cursor-pointer"
          >
            <MessageSquareReply className="w-5 h-5 text-discord-gray-400" />
            Ответить
          </button>

          {message.content && (
            <button
              type="button"
              onClick={() => {
                onCopy();
                onClose();
              }}
              className="flex items-center gap-3.5 px-3.5 py-3 rounded-xl text-gray-100 active:bg-white/[0.08] cursor-pointer"
            >
              <Copy className="w-5 h-5 text-discord-gray-400" />
              Копировать текст
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              onToggleBookmark();
              onClose();
            }}
            className="flex items-center gap-3.5 px-3.5 py-3 rounded-xl text-gray-100 active:bg-white/[0.08] cursor-pointer"
          >
            <Bookmark className="w-5 h-5 text-discord-gray-400" />
            {isBookmarked ? 'Убрать из закладок' : 'Сохранить в закладки'}
          </button>

          <button
            type="button"
            onClick={() => {
              onForward();
              onClose();
            }}
            className="flex items-center gap-3.5 px-3.5 py-3 rounded-xl text-gray-100 active:bg-white/[0.08] cursor-pointer"
          >
            <Forward className="w-5 h-5 text-discord-gray-400" />
            Переслать
          </button>

          {isOwn && message.content && (
            <button
              type="button"
              onClick={() => {
                onEdit();
                onClose();
              }}
              className="flex items-center gap-3.5 px-3.5 py-3 rounded-xl text-gray-100 active:bg-white/[0.08] cursor-pointer"
            >
              <Pencil className="w-5 h-5 text-discord-gray-400" />
              Редактировать
            </button>
          )}

          {canPin && (
            <button
              type="button"
              onClick={() => {
                onTogglePin();
                onClose();
              }}
              className="flex items-center gap-3.5 px-3.5 py-3 rounded-xl text-gray-100 active:bg-white/[0.08] cursor-pointer"
            >
              <Pin className="w-5 h-5 text-discord-gray-400" />
              {message.pinned ? 'Открепить' : 'Закрепить сообщение'}
            </button>
          )}

          {canDelete && (
            <button
              type="button"
              onClick={() => {
                onDelete();
                onClose();
              }}
              className="flex items-center gap-3.5 px-3.5 py-3 rounded-xl text-red-400 active:bg-red-500/15 cursor-pointer"
            >
              <Trash2 className="w-5 h-5" />
              Удалить
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
