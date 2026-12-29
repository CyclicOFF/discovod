import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Crown, KeyRound, ShieldCheck, Sparkles } from 'lucide-react';
import type { ServerFull, UserPublic } from '../../lib/api';

function parseHexRgb(hex?: string | null): [number, number, number] | null {
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex.trim())) return null;
  const clean = hex.trim().slice(1);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16)
  ];
}

function blendRgb(
  base: [number, number, number],
  tint: [number, number, number],
  ratio: number
): string {
  const r = Math.round(base[0] * (1 - ratio) + tint[0] * ratio);
  const g = Math.round(base[1] * (1 - ratio) + tint[1] * ratio);
  const b = Math.round(base[2] * (1 - ratio) + tint[2] * ratio);
  return `rgb(${r}, ${g}, ${b})`;
}

export function buildProfileThemeStyle(
  primary?: string | null,
  accent?: string | null
): {
  hasTheme: boolean;
  cardStyle: React.CSSProperties;
  accentButtonStyle?: React.CSSProperties;
} {
  const pRgb = parseHexRgb(primary);
  const aRgb = parseHexRgb(accent) || pRgb;

  if (!pRgb) {
    return {
      hasTheme: false,
      cardStyle: {}
    };
  }

  const baseDark: [number, number, number] = [17, 18, 22];
  const topColor = blendRgb(baseDark, pRgb, 0.34);
  const bottomColor = blendRgb(baseDark, aRgb || pRgb, 0.24);
  const borderColor = `rgba(${pRgb[0]}, ${pRgb[1]}, ${pRgb[2]}, 0.45)`;

  const btnSource = aRgb || pRgb;
  const btnBg = blendRgb([30, 31, 34], btnSource, 0.45);

  return {
    hasTheme: true,
    cardStyle: {
      background: `linear-gradient(180deg, ${topColor} 0%, ${bottomColor} 100%)`,
      borderColor
    },
    accentButtonStyle: {
      backgroundColor: btnBg,
      borderColor: `rgba(${btnSource[0]}, ${btnSource[1]}, ${btnSource[2]}, 0.5)`
    }
  };
}

export function ProfileTagBadge({
  emoji,
  text
}: {
  emoji?: string | null;
  text?: string | null;
}) {
  const cleanEmoji = emoji?.trim() || '';
  const cleanText = text?.trim() || '';
  if (!cleanEmoji && !cleanText) return null;

  return (
    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[5px] bg-white/[0.08] border border-white/[0.08] text-[11px] font-semibold text-gray-100 leading-none flex-shrink-0">
      {cleanEmoji && <span className="leading-none">{cleanEmoji}</span>}
      {cleanText && <span>{cleanText}</span>}
    </span>
  );
}

export function ProfileBadges({
  user,
  servers
}: {
  user: Partial<UserPublic> & { id?: string };
  servers: ServerFull[];
}) {
  const [hoveredBadge, setHoveredBadge] = useState<{ label: string; rect: DOMRect } | null>(null);

  const badges: Array<{ id: string; label: string; color: string; icon: React.ReactNode }> = [];

  if (user.isAdmin) {
    badges.push({
      id: 'admin',
      label: 'Администратор Дисковода',
      color: '#7c8aff',
      icon: <ShieldCheck className="w-3.5 h-3.5" />
    });
  }

  if (user.has2fa || user.totpEnabled) {
    badges.push({
      id: '2fa',
      label: 'Аккаунт защищён 2FA',
      color: '#23a559',
      icon: <KeyRound className="w-3.5 h-3.5" />
    });
  }

  if (user.id && servers.some((s) => s.ownerId === user.id)) {
    badges.push({
      id: 'owner',
      label: 'Создатель сервера',
      color: '#f0b232',
      icon: <Crown className="w-3.5 h-3.5" />
    });
  }

  if (user.id) {
    badges.push({
      id: 'early',
      label: 'Ранний участник Дисковода',
      color: '#c084fc',
      icon: <Sparkles className="w-3.5 h-3.5" />
    });
  }

  if (badges.length === 0) return null;

  return (
    <>
      <div className="inline-flex items-center gap-1.5 px-2 py-1 rounded-[6px] bg-black/30 border border-white/[0.06] w-fit">
        {badges.map((b) => (
          <span
            key={b.id}
            style={{ color: b.color }}
            onMouseEnter={(e) => setHoveredBadge({ label: b.label, rect: e.currentTarget.getBoundingClientRect() })}
            onMouseLeave={() => setHoveredBadge(null)}
            className="inline-flex items-center justify-center cursor-default transition-transform hover:scale-110"
          >
            {b.icon}
          </span>
        ))}
      </div>

      {hoveredBadge &&
        createPortal(
          <div
            className="fixed z-[310] pointer-events-none -translate-x-1/2 -translate-y-full px-2.5 py-1.5 rounded-md bg-[#111214] text-white text-xs font-semibold shadow-xl border border-white/[0.1] whitespace-nowrap"
            style={{
              left: hoveredBadge.rect.left + hoveredBadge.rect.width / 2,
              top: hoveredBadge.rect.top - 8
            }}
          >
            {hoveredBadge.label}
            <span
              aria-hidden="true"
              className="absolute left-1/2 -translate-x-1/2 -bottom-[5px] w-2.5 h-2.5 rotate-45 bg-[#111214] border-r border-b border-white/[0.1]"
            />
          </div>,
          document.body
        )}
    </>
  );
}
