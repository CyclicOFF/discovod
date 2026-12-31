import { useEffect, useRef, useState } from 'react';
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
  const [dragY, setDragY] = useState(0);
  const [closing, setClosing] = useState(false);
  const touchStartYRef = useRef<number | null>(null);
  const touchStartTimeRef = useRef(0);

  useEffect(() => {
    if (!message) return;
    setDragY(0);
    setClosing(false);
    window.getSelection()?.removeAllRanges();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [message, onClose]);

  if (!message) return null;

  const dismissAnimated = () => {
    setClosing(true);
    setTimeout(() => {
      setClosing(false);
      setDragY(0);
      onClose();
    }, 180);
  };

  const backdropAlpha = closing
    ? 0
    : Math.max(0.1, 0.65 * (1 - dragY / 360));

  return createPortal(
    <div
      onClick={dismissAnimated}
      style={{
        backgroundColor: `rgba(0, 0, 0, ${backdropAlpha})`,
        transition: dragY > 0 ? 'none' : 'background-color 180ms ease-out'
      }}
      className="fixed inset-0 z-[320] flex flex-col justify-end animate-backdrop-in md:hidden"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        onTouchStart={(e) => {
          const t = e.touches[0];
          if (!t) return;
          touchStartYRef.current = t.clientY;
          touchStartTimeRef.current = Date.now();
        }}
        onTouchMove={(e) => {
          const startY = touchStartYRef.current;
          const t = e.touches[0];
          if (startY === null || !t) return;
          const dy = t.clientY - startY;
          if (dy > 0) setDragY(dy);
        }}
        onTouchEnd={() => {
          const startY = touchStartYRef.current;
          touchStartYRef.current = null;
          if (startY === null) return;
          const dt = Math.max(1, Date.now() - touchStartTimeRef.current);
          const velocity = dragY / dt;
          if (dragY > 90 || velocity > 0.45) {
            dismissAnimated();
          } else {
            setDragY(0);
          }
        }}
        onTouchCancel={() => {
          touchStartYRef.current = null;
          setDragY(0);
        }}
        style={{
          transform: closing ? 'translate3d(0, 100%, 0)' : `translate3d(0, ${dragY}px, 0)`,
          transition:
            dragY > 0 && !closing
              ? 'none'
              : 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1)'
        }}
        className={
          dragY === 0 && !closing
            ? 'bg-[#1f2025] rounded-t-2xl border-t border-white/[0.1] pb-safe shadow-2xl animate-sheet-up select-none'
            : 'bg-[#1f2025] rounded-t-2xl border-t border-white/[0.1] pb-safe shadow-2xl select-none'
        }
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
