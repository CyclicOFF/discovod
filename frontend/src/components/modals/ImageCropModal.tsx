import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, X, ZoomIn } from 'lucide-react';
import { cn } from '../../lib/utils';

interface ImageCropModalProps {
  file: File | null;
  aspect: 1 | 3;
  title?: string;
  onCancel: () => void;
  onConfirm: (croppedFile: File) => void;
}

export function ImageCropModal({ file, aspect, title, onCancel, onConfirm }: ImageCropModalProps) {
  const [imgUrl, setImgUrl] = useState<string | null>(null);
  const [natSize, setNatSize] = useState<{ w: number; h: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ x: number; y: number; startX: number; startY: number } | null>(null);

  const frameW = aspect === 1 ? 260 : 390;
  const frameH = aspect === 1 ? 260 : 130;

  useEffect(() => {
    if (!file) {
      setImgUrl(null);
      setNatSize(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setImgUrl(url);
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [file]);

  if (!file || !imgUrl) return null;

  const baseScale = natSize ? Math.max(frameW / natSize.w, frameH / natSize.h) : 1;
  const drawScale = baseScale * zoom;
  const drawW = natSize ? natSize.w * drawScale : frameW;
  const drawH = natSize ? natSize.h * drawScale : frameH;

  const clampOffset = (nx: number, ny: number, z = zoom) => {
    if (!natSize) return { x: 0, y: 0 };
    const s = baseScale * z;
    const dw = natSize.w * s;
    const dh = natSize.h * s;
    const maxX = Math.max(0, (dw - frameW) / 2);
    const maxY = Math.max(0, (dh - frameH) / 2);
    return {
      x: Math.max(-maxX, Math.min(maxX, nx)),
      y: Math.max(-maxY, Math.min(maxY, ny))
    };
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = { x: e.clientX, y: e.clientY, startX: offset.x, startY: offset.y };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.x;
    const dy = e.clientY - dragRef.current.y;
    setOffset(clampOffset(dragRef.current.startX + dx, dragRef.current.startY + dy));
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  const handleSave = () => {
    if (!natSize) return;
    const img = new Image();
    img.onload = () => {
      const outW = aspect === 1 ? 512 : 960;
      const outH = aspect === 1 ? 512 : 320;
      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const srcX = (drawW / 2 - frameW / 2 - offset.x) / drawScale;
      const srcY = (drawH / 2 - frameH / 2 - offset.y) / drawScale;
      const srcW = frameW / drawScale;
      const srcH = frameH / drawScale;

      ctx.drawImage(img, srcX, srcY, srcW, srcH, 0, 0, outW, outH);
      canvas.toBlob(
        (blob) => {
          if (!blob) return;
          const baseName = file.name.replace(/\.[^.]+$/, '') || 'image';
          const outFile = new File([blob], `${baseName}.webp`, { type: 'image/webp' });
          onConfirm(outFile);
        },
        'image/webp',
        0.92
      );
    };
    img.src = imgUrl;
  };

  return createPortal(
    <div
      onClick={onCancel}
      className="fixed inset-0 z-[350] flex items-center justify-center bg-black/80 backdrop-blur-xs p-4 animate-backdrop-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[450px] bg-[#1a1a1e] border border-white/[0.08] rounded-2xl p-5 shadow-2xl animate-modal-in flex flex-col gap-4"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-white">
            {title || (aspect === 1 ? 'Обрезать аватар' : 'Обрезать баннер')}
          </h3>
          <button
            type="button"
            onClick={onCancel}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center justify-center py-2">
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={{ width: frameW, height: frameH }}
            className={cn(
              'relative overflow-hidden bg-[#0e0f12] border-2 border-discord-blue/70 cursor-grab active:cursor-grabbing select-none touch-none max-w-full',
              aspect === 1 ? 'rounded-full' : 'rounded-xl'
            )}
          >
            <img
              src={imgUrl}
              alt="Crop preview"
              draggable={false}
              onLoad={(e) => {
                const el = e.currentTarget;
                setNatSize({ w: el.naturalWidth || 1, h: el.naturalHeight || 1 });
              }}
              style={{
                position: 'absolute',
                left: '50%',
                top: '50%',
                width: drawW,
                height: drawH,
                transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`,
                pointerEvents: 'none',
                maxWidth: 'none'
              }}
            />
          </div>
        </div>

        <div className="flex items-center gap-3 px-1">
          <ZoomIn className="w-4 h-4 text-discord-gray-400 flex-shrink-0" />
          <input
            type="range"
            min={1}
            max={3}
            step={0.05}
            value={zoom}
            onChange={(e) => {
              const nextZ = Number(e.target.value);
              setZoom(nextZ);
              setOffset((prev) => clampOffset(prev.x, prev.y, nextZ));
            }}
            className="flex-1 accent-discord-blue cursor-pointer"
          />
          <span className="text-xs text-discord-gray-300 tabular-nums w-10 text-right">{zoom.toFixed(1)}x</span>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-lg text-sm text-gray-300 hover:bg-white/[0.06] cursor-pointer"
          >
            Отмена
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="px-4 py-2 rounded-lg bg-discord-blue hover:bg-discord-blue-hover text-sm font-semibold text-white flex items-center gap-1.5 cursor-pointer"
          >
            <Check className="w-4 h-4" />
            Применить
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
