import { ExternalLink } from 'lucide-react';
import type { ConnectionPlatform, UserConnection } from '../../lib/api';

export const AVATAR_DECORATIONS: Array<{ id: string; label: string; emoji: string; ringClass: string }> = [
  { id: 'none', label: 'Без украшения', emoji: '—', ringClass: '' },
  { id: 'neon_ring', label: 'Неон', emoji: '💜', ringClass: 'decor-neon-ring' },
  { id: 'sakura', label: 'Сакура', emoji: '🌸', ringClass: 'decor-sakura-ring' },
  { id: 'cyber_glitch', label: 'Кибер', emoji: '⚡', ringClass: 'decor-cyber-ring' },
  { id: 'golden_crown', label: 'Золото', emoji: '👑', ringClass: 'decor-gold-ring' },
  { id: 'fire_aura', label: 'Пламя', emoji: '🔥', ringClass: 'decor-fire-ring' },
  { id: 'cosmic', label: 'Космос', emoji: '✨', ringClass: 'decor-cosmic-ring' },
  { id: 'emerald_pulse', label: 'Изумруд', emoji: '🍀', ringClass: 'decor-emerald-ring' }
];

export const PROFILE_EFFECTS: Array<{ id: string; label: string; emoji: string }> = [
  { id: 'none', label: 'Нет', emoji: '—' },
  { id: 'starfall', label: 'Звездопад', emoji: '🌠' },
  { id: 'rain', label: 'Дождь', emoji: '🌧️' },
  { id: 'sakura_fall', label: 'Лепестки', emoji: '🌸' },
  { id: 'aurora', label: 'Сияние', emoji: '🌌' },
  { id: 'matrix', label: 'Матрица', emoji: '🟩' }
];

export const CONNECTION_PLATFORMS: Record<
  ConnectionPlatform,
  { label: string; color: string; placeholder: string; defaultUrl: (h: string) => string }
> = {
  steam: {
    label: 'Steam',
    color: '#66c0f4',
    placeholder: 'ID или ник',
    defaultUrl: (h) => `https://steamcommunity.com/id/${encodeURIComponent(h)}`
  },
  github: {
    label: 'GitHub',
    color: '#e5e7eb',
    placeholder: 'username',
    defaultUrl: (h) => `https://github.com/${encodeURIComponent(h)}`
  },
  telegram: {
    label: 'Telegram',
    color: '#2aabee',
    placeholder: '@username',
    defaultUrl: (h) => `https://t.me/${encodeURIComponent(h.replace(/^@/, ''))}`
  },
  spotify: {
    label: 'Spotify',
    color: '#1db954',
    placeholder: 'профиль',
    defaultUrl: (h) => `https://open.spotify.com/user/${encodeURIComponent(h)}`
  },
  twitch: {
    label: 'Twitch',
    color: '#9146ff',
    placeholder: 'канал',
    defaultUrl: (h) => `https://twitch.tv/${encodeURIComponent(h)}`
  }
};

export function AvatarDecorationOverlay({ decoration }: { decoration?: string | null }) {
  if (!decoration || decoration === 'none') return null;
  const preset = AVATAR_DECORATIONS.find((d) => d.id === decoration);
  if (!preset || !preset.ringClass) return null;
  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute -inset-[4px] rounded-full ${preset.ringClass}`}
    />
  );
}

export function ProfileEffectOverlay({ effect }: { effect?: string | null }) {
  if (!effect || effect === 'none') return null;
  if (effect === 'aurora') {
    return <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden z-10 effect-aurora opacity-35" />;
  }
  const symbol =
    effect === 'sakura_fall'
      ? '🌸'
      : effect === 'starfall'
        ? '✦'
        : effect === 'rain'
          ? '|'
          : effect === 'matrix'
            ? '01'
            : '';
  if (!symbol) return null;
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden z-10">
      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
        <span
          key={i}
          style={{
            left: `${8 + i * 12}%`,
            animationDelay: `${(i * 0.45).toFixed(2)}s`,
            animationDuration: `${effect === 'rain' ? 1.4 : effect === 'matrix' ? 2.8 : 4.2 + (i % 3) * 0.8}s`
          }}
          className={`absolute -top-6 effect-fall select-none ${
            effect === 'rain'
              ? 'text-sky-300/45 text-sm font-light'
              : effect === 'matrix'
                ? 'text-emerald-400/35 text-[10px] font-mono'
                : effect === 'starfall'
                  ? 'text-amber-200/70 text-xs'
                  : 'text-sm opacity-75'
          }`}
        >
          {symbol}
        </span>
      ))}
    </div>
  );
}

export function ConnectionsList({ connections }: { connections?: UserConnection[] }) {
  if (!connections || connections.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {connections.map((conn, idx) => {
        const meta = CONNECTION_PLATFORMS[conn.platform];
        if (!meta) return null;
        const href = conn.url || meta.defaultUrl(conn.handle);
        return (
          <a
            key={`${conn.platform}-${conn.handle}-${idx}`}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/35 hover:bg-black/55 border border-white/[0.08] text-xs transition-colors"
          >
            <span
              className="w-2 h-2 rounded-full flex-shrink-0"
              style={{ backgroundColor: meta.color }}
            />
            <span className="text-gray-400 font-medium">{meta.label}:</span>
            <span className="text-white font-semibold truncate max-w-[140px]">{conn.handle}</span>
            <ExternalLink className="w-3 h-3 text-gray-400 flex-shrink-0" />
          </a>
        );
      })}
    </div>
  );
}
