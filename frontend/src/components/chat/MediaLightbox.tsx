import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Share2,
  X,
  ZoomIn,
  ZoomOut
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { useAppStore } from '../../store/useAppStore';

export function MediaLightbox() {
  const { lightbox, closeLightbox, setLightboxIndex } = useAppStore();

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragX, setDragX] = useState(0);
  const [dragY, setDragY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [copied, setCopied] = useState<'none' | 'image' | 'link'>('none');

  const touchRef = useRef<{
    mode: 'none' | 'single' | 'pinch' | 'pan';
    startX: number;
    startY: number;
    startPanX: number;
    startPanY: number;
    startDist: number;
    startZoom: number;
    axis: 'none' | 'h' | 'v';
  }>({
    mode: 'none',
    startX: 0,
    startY: 0,
    startPanX: 0,
    startPanY: 0,
    startDist: 1,
    startZoom: 1,
    axis: 'none'
  });
  const lastTapRef = useRef<number>(0);

  const items = lightbox?.items || [];
  const index = lightbox?.index ?? 0;
  const current = items[index];
  const hasPrev = index > 0;
  const hasNext = index < items.length - 1;

  // Reset transform when changing image or closing
  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setDragX(0);
    setDragY(0);
    setIsDragging(false);
  }, [index, Boolean(lightbox)]);

  // Keyboard shortcuts
  useEffect(() => {
    if (!lightbox) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeLightbox();
      } else if (e.key === 'ArrowLeft' && index > 0) {
        setLightboxIndex(index - 1);
      } else if (e.key === 'ArrowRight' && index < items.length - 1) {
        setLightboxIndex(index + 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightbox, index, items.length, closeLightbox, setLightboxIndex]);

  if (!lightbox || !current) return null;

  const goPrev = () => {
    if (hasPrev) setLightboxIndex(index - 1);
  };
  const goNext = () => {
    if (hasNext) setLightboxIndex(index + 1);
  };

  const handleDesktopZoomToggle = () => {
    if (zoom < 1.5) {
      setZoom(1.75);
      setPan({ x: 0, y: 0 });
    } else if (zoom < 2.2) {
      setZoom(2.5);
      setPan({ x: 0, y: 0 });
    } else {
      setZoom(1);
      setPan({ x: 0, y: 0 });
    }
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.stopPropagation();
    const delta = e.deltaY < 0 ? 0.25 : -0.25;
    setZoom((z) => {
      const next = Math.max(1, Math.min(4, Number((z + delta).toFixed(2))));
      if (next === 1) setPan({ x: 0, y: 0 });
      return next;
    });
  };

  const handleCopyImage = async () => {
    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('load failed'));
        img.src = current.url;
      });
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('no ctx');
      ctx.drawImage(img, 0, 0);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/png')
      );
      if (blob && typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        setCopied('image');
        setTimeout(() => setCopied('none'), 1600);
        return;
      }
    } catch {
      // Fallback to copying URL
    }
    try {
      await navigator.clipboard.writeText(current.url);
      setCopied('link');
      setTimeout(() => setCopied('none'), 1600);
    } catch {
      // ignore
    }
  };

  const handleShare = async () => {
    try {
      if (navigator.share) {
        await navigator.share({
          title: current.name,
          url: current.url
        });
        return;
      }
    } catch {
      // user cancelled or unsupported
      return;
    }
    try {
      await navigator.clipboard.writeText(current.url);
      setCopied('link');
      setTimeout(() => setCopied('none'), 1600);
    } catch {
      // ignore
    }
  };

  const getTouchDist = (t1: React.Touch, t2: React.Touch) =>
    Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      touchRef.current = {
        mode: 'pinch',
        startX: 0,
        startY: 0,
        startPanX: pan.x,
        startPanY: pan.y,
        startDist: Math.max(1, getTouchDist(e.touches[0], e.touches[1])),
        startZoom: zoom,
        axis: 'none'
      };
      setIsDragging(true);
      return;
    }

    if (e.touches.length === 1) {
      const t = e.touches[0];
      const now = Date.now();
      if (now - lastTapRef.current < 280) {
        lastTapRef.current = 0;
        if (zoom > 1) {
          setZoom(1);
          setPan({ x: 0, y: 0 });
        } else {
          setZoom(2.25);
          setPan({ x: 0, y: 0 });
        }
        return;
      }
      lastTapRef.current = now;

      if (zoom > 1.01) {
        touchRef.current = {
          mode: 'pan',
          startX: t.clientX,
          startY: t.clientY,
          startPanX: pan.x,
          startPanY: pan.y,
          startDist: 1,
          startZoom: zoom,
          axis: 'none'
        };
      } else {
        touchRef.current = {
          mode: 'single',
          startX: t.clientX,
          startY: t.clientY,
          startPanX: 0,
          startPanY: 0,
          startDist: 1,
          startZoom: 1,
          axis: 'none'
        };
      }
      setIsDragging(true);
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    const tr = touchRef.current;
    if (tr.mode === 'pinch' && e.touches.length === 2) {
      const dist = getTouchDist(e.touches[0], e.touches[1]);
      const nextZoom = Math.max(1, Math.min(4, tr.startZoom * (dist / tr.startDist)));
      setZoom(nextZoom);
      if (nextZoom <= 1.02) setPan({ x: 0, y: 0 });
      return;
    }

    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - tr.startX;
    const dy = t.clientY - tr.startY;

    if (tr.mode === 'pan') {
      setPan({ x: tr.startPanX + dx, y: tr.startPanY + dy });
      return;
    }

    if (tr.mode === 'single') {
      if (tr.axis === 'none') {
        if (Math.hypot(dx, dy) < 8) return;
        tr.axis = Math.abs(dx) > Math.abs(dy) ? 'h' : 'v';
      }
      if (tr.axis === 'h') {
        const edgeDamp = (dx > 0 && !hasPrev) || (dx < 0 && !hasNext) ? 0.3 : 1;
        setDragX(dx * edgeDamp);
      } else if (tr.axis === 'v') {
        setDragY(dy > 0 ? dy : dy * 0.25);
      }
    }
  };

  const handleTouchEnd = () => {
    const tr = touchRef.current;
    setIsDragging(false);

    if (tr.mode === 'single') {
      if (tr.axis === 'h') {
        if (dragX < -65 && hasNext) {
          goNext();
        } else if (dragX > 65 && hasPrev) {
          goPrev();
        }
      } else if (tr.axis === 'v') {
        if (dragY > 110) {
          closeLightbox();
          return;
        }
      }
    }

    if (tr.mode === 'pinch' && zoom < 1.05) {
      setZoom(1);
      setPan({ x: 0, y: 0 });
    }

    touchRef.current.mode = 'none';
    touchRef.current.axis = 'none';
    setDragX(0);
    setDragY(0);
  };

  const backdropAlpha = Math.max(0.2, 0.94 - Math.min(Math.abs(dragY), 320) / 420);

  return createPortal(
    <div
      style={{ backgroundColor: `rgba(8, 8, 12, ${backdropAlpha})` }}
      onClick={closeLightbox}
      className="fixed inset-0 z-[350] flex flex-col select-none animate-backdrop-in touch-none"
    >
      {/* Top Safe-Area Bar */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="pt-safe px-3 sm:px-5 flex items-center justify-between gap-3 bg-gradient-to-b from-black/70 to-transparent z-20 flex-shrink-0"
      >
        <div className="min-w-0 py-3">
          <div className="flex items-center gap-2">
            {items.length > 1 && (
              <span className="px-2 py-0.5 rounded-full bg-white/15 text-[11px] font-bold text-white tabular-nums flex-shrink-0">
                {index + 1} / {items.length}
              </span>
            )}
            <span className="text-sm font-semibold text-white truncate">
              {current.authorName || current.name}
            </span>
          </div>
          {current.authorName && (
            <div className="text-[11px] text-gray-300/80 truncate mt-0.5">
              {current.name}
              {current.timestamp ? ` • ${current.timestamp}` : ''}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 flex-shrink-0 py-2.5">
          <button
            type="button"
            onClick={handleDesktopZoomToggle}
            title="Масштаб"
            className="hidden sm:flex h-9 px-3 rounded-full bg-white/10 hover:bg-white/20 text-white items-center gap-1.5 text-xs font-semibold cursor-pointer border border-white/10 transition-colors"
          >
            {zoom > 1 ? <ZoomOut className="w-4 h-4" /> : <ZoomIn className="w-4 h-4" />}
            <span>{zoom.toFixed(zoom % 1 === 0 ? 0 : 1)}x</span>
          </button>
          <button
            type="button"
            onClick={closeLightbox}
            aria-label="Закрыть"
            title="Закрыть (ESC)"
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer border border-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Main Image Stage */}
      <div
        onWheel={handleWheel}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        className="flex-1 min-h-0 relative flex items-center justify-center overflow-hidden px-2 sm:px-14"
      >
        {/* Desktop Prev / Next */}
        {hasPrev && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              goPrev();
            }}
            aria-label="Предыдущее фото"
            className="hidden sm:flex absolute left-4 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-black/55 hover:bg-black/80 text-white items-center justify-center cursor-pointer border border-white/15 z-10 transition-all active:scale-95"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
        )}
        {hasNext && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              goNext();
            }}
            aria-label="Следующее фото"
            className="hidden sm:flex absolute right-4 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-black/55 hover:bg-black/80 text-white items-center justify-center cursor-pointer border border-white/15 z-10 transition-all active:scale-95"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        )}

        <img
          src={current.url}
          alt={current.name}
          draggable={false}
          onClick={(e) => {
            e.stopPropagation();
            if (window.innerWidth >= 640) {
              handleDesktopZoomToggle();
            }
          }}
          style={{
            transform: `translate3d(${dragX + pan.x}px, ${dragY + pan.y}px, 0) scale(${zoom})`,
            transition: isDragging ? 'none' : 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)'
          }}
          className={cn(
            'max-w-full max-h-full object-contain rounded shadow-2xl will-change-transform',
            zoom > 1 ? 'cursor-zoom-out' : 'sm:cursor-zoom-in'
          )}
        />
      </div>

      {/* Bottom Safe-Area Action Bar */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="pb-[max(14px,env(safe-area-inset-bottom))] pt-3 px-4 flex items-center justify-center gap-2 sm:gap-3 bg-gradient-to-t from-black/75 to-transparent z-20 flex-shrink-0 flex-wrap"
      >
        <button
          type="button"
          onClick={handleCopyImage}
          className="px-3.5 py-2 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-semibold flex items-center gap-1.5 border border-white/10 cursor-pointer transition-colors active:scale-95"
        >
          {copied !== 'none' ? (
            <>
              <Check className="w-4 h-4 text-emerald-400" />
              <span>{copied === 'image' ? 'Скопировано' : 'Ссылка скопирована'}</span>
            </>
          ) : (
            <>
              <Copy className="w-4 h-4" />
              <span>Копировать</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={handleShare}
          className="px-3.5 py-2 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-semibold flex items-center gap-1.5 border border-white/10 cursor-pointer transition-colors active:scale-95"
        >
          <Share2 className="w-4 h-4" />
          <span>Поделиться</span>
        </button>

        <a
          href={current.url}
          download={current.name}
          className="px-3.5 py-2 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-semibold flex items-center gap-1.5 border border-white/10 transition-colors active:scale-95"
        >
          <Download className="w-4 h-4" />
          <span>Скачать</span>
        </a>

        <a
          href={current.url}
          target="_blank"
          rel="noopener noreferrer"
          className="hidden sm:flex px-3.5 py-2 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-semibold items-center gap-1.5 border border-white/10 transition-colors active:scale-95"
        >
          <ExternalLink className="w-4 h-4" />
          <span>Оригинал</span>
        </a>
      </div>
    </div>,
    document.body
  );
}
