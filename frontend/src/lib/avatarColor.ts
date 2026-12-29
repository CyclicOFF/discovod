import { useEffect, useState } from 'react';

const avatarColorCache = new Map<string, string>();
const DEFAULT_BASE_HEX = '#16171d';

function parseHexRgb(hex: string): [number, number, number] | null {
  const clean = hex.trim().replace('#', '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
    return [r, g, b];
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
    return [r, g, b];
  }
  return null;
}

function blendWithDarkBase(rgb: [number, number, number], weight = 0.38): string {
  const base = parseHexRgb(DEFAULT_BASE_HEX) || [22, 23, 29];
  const r = Math.round(rgb[0] * weight + base[0] * (1 - weight));
  const g = Math.round(rgb[1] * weight + base[1] * (1 - weight));
  const b = Math.round(rgb[2] * weight + base[2] * (1 - weight));
  return `rgb(${r}, ${g}, ${b})`;
}

export function hashColorForKey(key: string): string {
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) | 0;
  }
  const hue = Math.abs(hash) % 360;
  return `hsl(${hue}, 30%, 20%)`;
}

function computeFallbackTileColor(fallbackKey?: string, bannerColor?: string | null): string {
  if (bannerColor) {
    const norm = bannerColor.trim().toLowerCase();
    if (norm && norm !== '#5865f2' && norm !== '#2b2d31') {
      const rgb = parseHexRgb(norm);
      if (rgb) return blendWithDarkBase(rgb, 0.32);
    }
  }
  if (fallbackKey) {
    return hashColorForKey(fallbackKey);
  }
  return '#1f2128';
}

function extractDominantColorFromImage(url: string): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const size = 24;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        let satR = 0;
        let satG = 0;
        let satB = 0;
        let satWeight = 0;

        let allR = 0;
        let allG = 0;
        let allB = 0;
        let allCount = 0;

        for (let i = 0; i < data.length; i += 4) {
          const a = data[i + 3];
          if (a < 128) continue;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          allR += r;
          allG += g;
          allB += b;
          allCount++;

          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const luma = 0.299 * r + 0.587 * g + 0.114 * b;
          if (luma > 20 && luma < 235 && max - min > 18) {
            const weight = 1 + (max - min) / 64;
            satR += r * weight;
            satG += g * weight;
            satB += b * weight;
            satWeight += weight;
          }
        }

        if (satWeight > 0) {
          resolve(blendWithDarkBase([satR / satWeight, satG / satWeight, satB / satWeight], 0.38));
        } else if (allCount > 0) {
          resolve(blendWithDarkBase([allR / allCount, allG / allCount, allB / allCount], 0.34));
        } else {
          resolve(null);
        }
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

export function useAvatarTileColor(
  avatarUrl?: string | null,
  fallbackKey?: string,
  bannerColor?: string | null
): string {
  const fallback = computeFallbackTileColor(fallbackKey, bannerColor);
  const [color, setColor] = useState<string>(() => {
    if (avatarUrl && avatarColorCache.has(avatarUrl)) {
      return avatarColorCache.get(avatarUrl)!;
    }
    return fallback;
  });

  useEffect(() => {
    if (!avatarUrl) {
      setColor(computeFallbackTileColor(fallbackKey, bannerColor));
      return;
    }
    const cached = avatarColorCache.get(avatarUrl);
    if (cached) {
      setColor(cached);
      return;
    }

    let cancelled = false;
    extractDominantColorFromImage(avatarUrl).then((extracted) => {
      if (cancelled) return;
      if (extracted) {
        avatarColorCache.set(avatarUrl, extracted);
        setColor(extracted);
      } else {
        setColor(computeFallbackTileColor(fallbackKey, bannerColor));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [avatarUrl, fallbackKey, bannerColor]);

  return color;
}
