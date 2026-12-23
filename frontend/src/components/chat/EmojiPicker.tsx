import { useMemo, useState } from 'react';
import { cn } from '../../lib/utils';
import { resolveAssetUrl } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';

const EMOJI_CATEGORIES = [
  {
    id: 'smileys',
    label: '😀',
    name: 'Смайлы',
    emojis: ['😀', '😃', '😄', '😁', '😆', '😅', '😂', '🤣', '😊', '😇', '🙂', '😉', '😍', '🥰', '😘', '😋', '😜', '🤪', '😎', '🤓', '🧐', '🤔', '🤨', '😐', '😑', '😶', '🙄', '😏', '😴', '🤯', '😱', '😭', '😤', '😡', '🤬', '🥳', '🥺', '😳', '🫠', '🫡']
  },
  {
    id: 'gestures',
    label: '👍',
    name: 'Жесты',
    emojis: ['👍', '👎', '👌', '🤌', '✌️', '🤞', '🤟', '🤘', '🤙', '👈', '👉', '👆', '👇', '☝️', '👋', '🤚', '🖐️', '✋', '👏', '🙌', '🤝', '🙏', '💪', '👀', '🧠', '💀', '👻', '🤡', '💩', '🤖']
  },
  {
    id: 'hearts',
    label: '❤️',
    name: 'Сердца',
    emojis: ['❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '🤎', '💔', '❤️‍🔥', '💕', '💖', '💗', '💘', '💝', '✨', '⭐', '🌟', '💫']
  },
  {
    id: 'objects',
    label: '🎮',
    name: 'Разное',
    emojis: ['🔥', '💯', '🎉', '🎊', '🚀', '⚡', '💎', '🎮', '🎧', '🎤', '🎵', '🎶', '💻', '📱', '☕', '🍕', '🍔', '🍟', '🍺', '🏆', '🥇', '🎯', '📌', '🔒', '🔑', '✅', '❌', '⚠️', '❓', '❗']
  }
];

interface EmojiPickerProps {
  onSelect: (emoji: string) => void;
  onClose?: () => void;
  className?: string;
}

export function EmojiPicker({ onSelect, onClose, className }: EmojiPickerProps) {
  const { servers, activeServerId } = useAppStore();
  const activeServer = servers.find((s) => s.id === activeServerId);
  const customEmojis = activeServer?.emojis || [];

  const [activeCat, setActiveCat] = useState(customEmojis.length > 0 ? 'server' : EMOJI_CATEGORIES[0].id);
  const [search, setSearch] = useState('');

  const displayedCustom = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customEmojis;
    return customEmojis.filter((e) => e.name.toLowerCase().includes(q));
  }, [customEmojis, search]);

  const displayedEmojis = useMemo(() => {
    const q = search.trim();
    if (!q) {
      return EMOJI_CATEGORIES.find((c) => c.id === activeCat)?.emojis || [];
    }
    return EMOJI_CATEGORIES.flatMap((c) => c.emojis).filter((e) => e.includes(q));
  }, [activeCat, search]);

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className={cn(
        'w-[296px] max-w-[calc(100vw-24px)] bg-[#1a1b1f] rounded-xl shadow-[0_16px_48px_rgba(0,0,0,0.65)] border border-white/[0.08] overflow-hidden z-[220]',
        className
      )}
    >
      <div className="p-2 border-b border-white/[0.06]">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Найти эмодзи..."
          className="w-full h-8 px-2.5 rounded bg-[#1e1f22] text-sm text-gray-200 placeholder-discord-gray-400 outline-none"
        />
      </div>

      <div className="flex items-center gap-1 px-2 py-1.5 bg-[#15161a] border-b border-white/[0.06]">
        {customEmojis.length > 0 && (
          <button
            type="button"
            title="Эмодзи сервера"
            onClick={() => {
              setSearch('');
              setActiveCat('server');
            }}
            className={cn(
              'w-8 h-7 rounded flex items-center justify-center text-xs font-bold cursor-pointer transition-colors',
              activeCat === 'server' && !search ? 'bg-discord-gray-500/70 text-white' : 'text-discord-gray-300 hover:bg-discord-gray-600/50'
            )}
          >
            ★
          </button>
        )}
        {EMOJI_CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            title={cat.name}
            onClick={() => {
              setSearch('');
              setActiveCat(cat.id);
            }}
            className={cn(
              'w-8 h-7 rounded flex items-center justify-center text-base cursor-pointer transition-colors',
              activeCat === cat.id && !search ? 'bg-discord-gray-500/70' : 'hover:bg-discord-gray-600/50'
            )}
          >
            {cat.label}
          </button>
        ))}
      </div>

      <div className="p-2 h-[200px] overflow-y-auto scrollbar-thin grid grid-cols-8 gap-1 content-start">
        {(activeCat === 'server' || search) && displayedCustom.map((ce) => (
          <button
            key={ce.id}
            type="button"
            title={`:${ce.name}:`}
            onClick={() => {
              onSelect(`:${ce.name}:`);
              onClose?.();
            }}
            className="w-8 h-8 rounded hover:bg-[#3f4147] flex items-center justify-center cursor-pointer transition-transform hover:scale-110 p-0.5"
          >
            <img src={resolveAssetUrl(ce.imageUrl)} alt={ce.name} className="w-full h-full object-contain" />
          </button>
        ))}

        {activeCat !== 'server' && displayedEmojis.map((emoji) => (
          <button
            key={emoji}
            type="button"
            onClick={() => {
              onSelect(emoji);
              onClose?.();
            }}
            className="w-8 h-8 rounded hover:bg-[#3f4147] flex items-center justify-center text-xl cursor-pointer transition-transform hover:scale-110"
          >
            {emoji}
          </button>
        ))}
      </div>
    </div>
  );
}
