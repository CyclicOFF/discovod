import { useEffect, useState } from 'react';
import { Loader2, Search, Star, X } from 'lucide-react';
import { api } from '../../lib/api';
import type { GifItem } from '../../lib/api';
import { cn } from '../../lib/utils';
import { useAppStore } from '../../store/useAppStore';

export function GifPicker({
  onSelect,
  onClose
}: {
  onSelect: (gif: { url: string; previewUrl: string; title: string }) => void;
  onClose: () => void;
}) {
  const { favoriteGifs, toggleFavoriteGif } = useAppStore();
  const [tab, setTab] = useState<'search' | 'favorites'>('search');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GifItem[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (tab !== 'search') return;
    let canceled = false;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const res = await api.searchGifs(query.trim(), 24);
        if (!canceled) setResults(res.gifs);
      } catch {
        if (!canceled) setResults([]);
      } finally {
        if (!canceled) setLoading(false);
      }
    }, query.trim() ? 350 : 0);

    return () => {
      canceled = true;
      clearTimeout(timer);
    };
  }, [query, tab]);

  const favSet = new Set(favoriteGifs.map((f) => f.url));

  const items =
    tab === 'favorites'
      ? favoriteGifs.map((f) => ({
          id: f.url,
          title: f.title || 'GIF',
          url: f.url,
          previewUrl: f.previewUrl || f.url
        }))
      : results;

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="w-[340px] max-w-[92vw] h-[380px] bg-[#2b2d31] border border-[#1e1f22] rounded-lg shadow-2xl flex flex-col overflow-hidden"
    >
      {/* Header Tabs */}
      <div className="flex items-center justify-between px-3 pt-2.5 pb-2 border-b border-[#1e1f22] gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTab('search')}
            className={cn(
              'px-2.5 py-1 rounded text-xs font-semibold transition-colors cursor-pointer',
              tab === 'search' ? 'bg-discord-blue text-white' : 'text-discord-gray-300 hover:bg-[#3f4147]'
            )}
          >
            Поиск GIF
          </button>
          <button
            type="button"
            onClick={() => setTab('favorites')}
            className={cn(
              'flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold transition-colors cursor-pointer',
              tab === 'favorites' ? 'bg-discord-blue text-white' : 'text-discord-gray-300 hover:bg-[#3f4147]'
            )}
          >
            <Star className="w-3 h-3" />
            Избранное
            {favoriteGifs.length > 0 && (
              <span className="px-1 rounded bg-black/25 text-[10px] tabular-nums">{favoriteGifs.length}</span>
            )}
          </button>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded text-discord-gray-400 hover:text-white cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Search bar */}
      {tab === 'search' && (
        <div className="p-2 border-b border-[#1e1f22]">
          <div className="flex items-center gap-2 bg-[#1e1f22] rounded px-2.5 py-1.5">
            <Search className="w-3.5 h-3.5 text-discord-gray-400 flex-shrink-0" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Поиск GIF в Tenor..."
              className="w-full bg-transparent text-xs text-gray-100 placeholder-[#6d6f78] outline-none"
            />
          </div>
        </div>
      )}

      {/* Grid */}
      <div className="flex-1 overflow-y-auto p-2">
        {tab === 'search' && loading ? (
          <div className="h-full flex items-center justify-center text-discord-gray-400 gap-2 text-xs">
            <Loader2 className="w-4 h-4 animate-spin" />
            Загрузка GIF...
          </div>
        ) : items.length === 0 ? (
          <div className="h-full flex items-center justify-center text-center px-4 text-xs text-discord-gray-400">
            {tab === 'favorites'
              ? 'Нет избранных GIF. Нажмите звёздочку на любой гифке, чтобы сохранить её сюда.'
              : 'Ничего не найдено.'}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {items.map((gif) => {
              const isFav = favSet.has(gif.url);
              return (
                <div
                  key={gif.id}
                  onClick={() => onSelect({ url: gif.url, previewUrl: gif.previewUrl, title: gif.title })}
                  className="relative rounded-md overflow-hidden bg-[#1e1f22] aspect-video cursor-pointer group border border-transparent hover:border-discord-blue transition-colors"
                >
                  <img
                    src={gif.previewUrl}
                    alt={gif.title}
                    loading="lazy"
                    className="w-full h-full object-cover"
                  />
                  <button
                    type="button"
                    title={isFav ? 'Убрать из избранного' : 'В избранное'}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleFavoriteGif({ url: gif.url, previewUrl: gif.previewUrl, title: gif.title });
                    }}
                    className={cn(
                      'absolute top-1 right-1 p-1 rounded bg-black/70 hover:bg-black/90 transition-opacity cursor-pointer',
                      isFav ? 'text-amber-400 opacity-100' : 'text-gray-200 opacity-0 group-hover:opacity-100'
                    )}
                  >
                    <Star className={cn('w-3.5 h-3.5', isFav && 'fill-amber-400')} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
