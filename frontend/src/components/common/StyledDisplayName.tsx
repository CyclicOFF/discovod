import React, { useEffect, useState } from 'react';
import type { NameEffect } from '../../lib/api';
import { cn } from '../../lib/utils';

export const NAME_EFFECT_OPTIONS: Array<{ id: NameEffect; label: string }> = [
  { id: 'solid', label: 'Минимализм' },
  { id: 'gradient', label: 'Градиент' },
  { id: 'neon', label: 'Неон' },
  { id: 'toon', label: 'Мультфильм' },
  { id: 'pop', label: 'Выделение' },
  { id: 'gummy', label: 'Гамми' },
  { id: 'prism', label: 'Призма' }
];

export const NAME_COLOR_PRESETS: Array<[string, string]> = [
  ['#d6eef8', '#3d4578'],
  ['#38d39f', '#f5b873'],
  ['#c054ff', '#4b8bff'],
  ['#6f7bf7', '#5de0a8'],
  ['#f6a68d', '#e668c7'],
  ['#f78a52', '#e84bb8']
];

const HEX_6_RE = /^#[0-9a-fA-F]{6}$/;
const HEX_3_RE = /^#[0-9a-fA-F]{3}$/;

function normalizeHex(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const prefixed = trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
  if (HEX_6_RE.test(prefixed)) {
    return prefixed.toLowerCase();
  }
  if (HEX_3_RE.test(prefixed)) {
    const [, r, g, b] = prefixed;
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return null;
}

export function HexColorInput({
  value,
  onChange,
  label,
  title,
  className
}: {
  value: string;
  onChange: (nextHex: string) => void;
  label?: string;
  title?: string;
  className?: string;
}) {
  const safePickerValue = HEX_6_RE.test(value) ? value : '#5865f2';
  const [text, setText] = useState(value || '#5865f2');

  useEffect(() => {
    setText(value || '#5865f2');
  }, [value]);

  const handleTextChange = (raw: string) => {
    setText(raw);
    const trimmed = raw.trim();
    const prefixed = trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
    if (HEX_6_RE.test(prefixed)) {
      onChange(prefixed.toLowerCase());
    }
  };

  const handleBlur = () => {
    const normalized = normalizeHex(text);
    if (normalized) {
      setText(normalized);
      onChange(normalized);
    } else {
      setText(safePickerValue);
    }
  };

  return (
    <div
      className={cn(
        'inline-flex items-center gap-2 bg-[#1e1f22] px-2.5 py-1.5 rounded border border-discord-gray-900/50',
        className
      )}
    >
      {label && <span className="text-xs text-gray-300 whitespace-nowrap">{label}</span>}
      <input
        type="color"
        value={safePickerValue}
        onChange={(e) => onChange(e.target.value.toLowerCase())}
        className="w-6 h-6 rounded cursor-pointer bg-transparent border-0 p-0 flex-shrink-0"
        title={title || 'Выбрать цвет'}
      />
      <input
        type="text"
        value={text}
        onChange={(e) => handleTextChange(e.target.value)}
        onBlur={handleBlur}
        maxLength={7}
        spellCheck={false}
        placeholder="#5865f2"
        className="w-[74px] bg-[#111214] text-gray-100 font-mono text-xs px-2 py-1 rounded border border-white/[0.08] outline-none focus:border-discord-blue uppercase"
      />
    </div>
  );
}

export function StyledDisplayName({
  name,
  effect,
  primaryColor,
  secondaryColor,
  fallbackColor,
  className,
  onClick
}: {
  name: string;
  effect?: NameEffect | null;
  primaryColor?: string | null;
  secondaryColor?: string | null;
  fallbackColor?: string;
  className?: string;
  onClick?: (e: React.MouseEvent<HTMLSpanElement>) => void;
}) {
  if (!effect) {
    return (
      <span
        onClick={onClick}
        className={className}
        style={fallbackColor ? { color: fallbackColor } : undefined}
      >
        {name}
      </span>
    );
  }

  const p1 = HEX_6_RE.test(primaryColor || '') ? primaryColor! : '#d6eef8';
  const p2 = HEX_6_RE.test(secondaryColor || '') ? secondaryColor! : '#3d4578';

  let effectStyle: React.CSSProperties = {};
  let extraClass = '';

  switch (effect) {
    case 'solid':
      effectStyle = { color: p1 };
      break;
    case 'gradient':
      effectStyle = {
        backgroundImage: `linear-gradient(90deg, ${p1}, ${p2})`,
        WebkitBackgroundClip: 'text',
        backgroundClip: 'text',
        WebkitTextFillColor: 'transparent',
        color: 'transparent',
        textDecorationColor: p1
      };
      break;
    case 'neon':
      effectStyle = {
        color: '#ffffff',
        textShadow: `0 0 6px ${p1}, 0 0 14px ${p1}, 0 0 24px ${p2}`
      };
      break;
    case 'toon':
      effectStyle = {
        color: p1,
        textShadow: `-1px -1px 0 #111214, 1px -1px 0 #111214, -1px 1px 0 #111214, 1px 1px 0 #111214, 2px 2px 0 ${p2}`
      };
      break;
    case 'pop':
      effectStyle = {
        color: '#ffffff',
        textShadow: `0 1.5px 0 ${p1}, 0 3px 0 ${p2}, 0 4px 10px rgba(0,0,0,0.45)`
      };
      break;
    case 'gummy':
      effectStyle = {
        backgroundImage: `linear-gradient(135deg, ${p1} 0%, #ffffff 50%, ${p2} 100%)`,
        WebkitBackgroundClip: 'text',
        backgroundClip: 'text',
        WebkitTextFillColor: 'transparent',
        color: 'transparent',
        filter: `drop-shadow(0 0 6px ${p1}66)`
      };
      break;
    case 'prism':
      effectStyle = {
        backgroundImage:
          'linear-gradient(90deg, #ff5f6d, #ffc371, #38ef7d, #4facfe, #c471ed, #ff5f6d)',
        WebkitBackgroundClip: 'text',
        backgroundClip: 'text',
        WebkitTextFillColor: 'transparent',
        color: 'transparent'
      };
      extraClass = 'name-effect-prism';
      break;
  }

  return (
    <span onClick={onClick} className={cn(extraClass, className)} style={effectStyle}>
      {name}
    </span>
  );
}
