export type ClientThemeId =
  | 'ash'
  | 'onyx'
  | 'midnight'
  | 'twilight'
  | 'sunset'
  | 'cyberpunk'
  | 'ocean'
  | 'emerald'
  | 'sakura'
  | 'custom';

export interface ClientThemePreset {
  id: Exclude<ClientThemeId, 'custom'>;
  label: string;
  color1: string;
  color2: string;
  angle: number;
  isGradient: boolean;
}

export const CLIENT_THEME_PRESETS: ClientThemePreset[] = [
  { id: 'ash', label: 'Стандарт', color1: '#313338', color2: '#2b2d31', angle: 180, isGradient: false },
  { id: 'onyx', label: 'Оникс', color1: '#1a1a1e', color2: '#121214', angle: 180, isGradient: false },
  { id: 'midnight', label: 'Полночь OLED', color1: '#050507', color2: '#000000', angle: 180, isGradient: false },
  { id: 'twilight', label: 'Сумерки', color1: '#4c248f', color2: '#8a2565', angle: 145, isGradient: true },
  { id: 'sunset', label: 'Закат', color1: '#822645', color2: '#b84b1e', angle: 135, isGradient: true },
  { id: 'cyberpunk', label: 'Киберпанк', color1: '#22388a', color2: '#822296', angle: 135, isGradient: true },
  { id: 'ocean', label: 'Океан', color1: '#104570', color2: '#186b7a', angle: 150, isGradient: true },
  { id: 'emerald', label: 'Изумруд', color1: '#105245', color2: '#1f6642', angle: 145, isGradient: true },
  { id: 'sakura', label: 'Сакура', color1: '#782b5a', color2: '#422569', angle: 140, isGradient: true }
];

export function applyClientTheme(
  themeId?: ClientThemeId | string | null,
  color1?: string | null,
  color2?: string | null,
  angle?: number | null
): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const id = (themeId || 'ash') as ClientThemeId;

  // Clear any previous inline gradient vars
  const clearVars = [
    '--app-gradient',
    '--bg-primary',
    '--bg-secondary',
    '--bg-secondary-alt',
    '--bg-tertiary',
    '--bg-floating',
    '--bg-input'
  ];
  for (const v of clearVars) root.style.removeProperty(v);

  if (id === 'midnight') {
    root.setAttribute('data-theme', 'onyx');
    root.removeAttribute('data-gradient-theme');
    root.style.setProperty('--bg-primary', '#09090b');
    root.style.setProperty('--bg-secondary', '#050507');
    root.style.setProperty('--bg-secondary-alt', '#07070a');
    root.style.setProperty('--bg-tertiary', '#000000');
    root.style.setProperty('--bg-floating', '#050507');
    root.style.setProperty('--bg-input', '#141418');
    return;
  }

  if (id === 'ash' || id === 'onyx') {
    root.setAttribute('data-theme', id);
    root.removeAttribute('data-gradient-theme');
    return;
  }

  const preset = CLIENT_THEME_PRESETS.find((p) => p.id === id);
  const c1 = (id === 'custom' ? color1 : preset?.color1) || '#3b1d6e';
  const c2 = (id === 'custom' ? color2 : preset?.color2) || '#6b1d4f';
  const deg = typeof angle === 'number' && Number.isFinite(angle) && id === 'custom'
    ? Math.max(0, Math.min(360, Math.round(angle)))
    : preset?.angle ?? 145;

  root.setAttribute('data-theme', 'onyx');
  root.setAttribute('data-gradient-theme', 'true');
  root.style.setProperty('--app-gradient', `linear-gradient(${deg}deg, ${c1} 0%, ${c2} 100%)`);
  root.style.setProperty('--bg-primary', 'rgba(14, 14, 22, 0.24)');
  root.style.setProperty('--bg-secondary', 'rgba(10, 10, 18, 0.44)');
  root.style.setProperty('--bg-secondary-alt', 'rgba(8, 8, 16, 0.56)');
  root.style.setProperty('--bg-tertiary', 'rgba(6, 6, 14, 0.58)');
  root.style.setProperty('--bg-floating', 'rgba(16, 16, 24, 0.96)');
  root.style.setProperty('--bg-input', 'rgba(0, 0, 0, 0.30)');
}
