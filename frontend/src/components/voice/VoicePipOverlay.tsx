import React, { useRef, useState } from 'react';
import { Maximize2, X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { voiceManager } from '../../lib/webrtc';
import { useAppStore } from '../../store/useAppStore';
import { StreamVideo } from './VoiceRoomView';

type PipCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

const PIP_CORNER_KEY = 'discovod_pip_corner';

function loadPipCorner(): PipCorner {
  try {
    const val = localStorage.getItem(PIP_CORNER_KEY);
    if (val === 'top-left' || val === 'top-right' || val === 'bottom-left' || val === 'bottom-right') {
      return val;
    }
  } catch {
    // ignore
  }
  return 'bottom-right';
}

function savePipCorner(corner: PipCorner) {
  try {
    localStorage.setItem(PIP_CORNER_KEY, corner);
  } catch {
    // ignore
  }
}

const CORNER_CLASSES: Record<PipCorner, string> = {
  'top-left': 'top-4 left-4',
  'top-right': 'top-4 right-4',
  'bottom-left': 'bottom-4 left-4',
  'bottom-right': 'bottom-4 right-4'
};

export function VoicePipOverlay() {
  const {
    activeVoiceChannelId,
    activeChannelId,
    watchedStreamUserId,
    voiceStates,
    servers,
    dms,
    users,
    currentUser,
    mediaVersion,
    setActiveServer,
    setActiveChannel,
    setActiveDm
  } = useAppStore();

  const [corner, setCorner] = useState<PipCorner>(loadPipCorner);
  const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const dragStartRef = useRef<{
    pointerX: number;
    pointerY: number;
    elemX: number;
    elemY: number;
    width: number;
    height: number;
  } | null>(null);
  const didDragRef = useRef(false);

  if (!activeVoiceChannelId || activeChannelId === activeVoiceChannelId) return null;

  const participants = voiceStates[activeVoiceChannelId] || [];

  let target: (typeof participants)[number] | undefined;
  let stream: MediaStream | null = null;
  let isWatchedRemote = false;

  if (mediaVersion >= 0) {
    if (watchedStreamUserId) {
      const watchedP = participants.find((p) => p.userId === watchedStreamUserId);
      const watchedStream = watchedP ? voiceManager.getScreenStreamForUser(watchedP.userId) : null;
      if (watchedP && watchedStream) {
        target = watchedP;
        stream = watchedStream;
        isWatchedRemote = true;
      }
    }

    if (!stream && currentUser) {
      const selfP = participants.find((p) => p.userId === currentUser.id);
      const selfScreen = voiceManager.getScreenStreamForUser(currentUser.id);
      if (selfP && selfScreen) {
        target = selfP;
        stream = selfScreen;
      }
    }

    if (!stream) {
      for (const p of participants) {
        const cam = voiceManager.getCameraStreamForUser(p.userId);
        if (cam) {
          target = p;
          stream = cam;
          break;
        }
      }
    }
  }

  if (!target || !stream) return null;

  const user = users.find((u) => u.id === target.userId) || (currentUser?.id === target.userId ? currentUser : undefined);
  const server = servers.find((s) => s.channels.some((c) => c.id === activeVoiceChannelId));
  const dm = !server ? dms.find((d) => d.id === activeVoiceChannelId) : undefined;

  const handleNavigateToCall = () => {
    if (server) {
      setActiveServer(server.id);
      setActiveChannel(activeVoiceChannelId);
    } else if (dm) {
      setActiveDm(dm.id);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    if (!containerRef.current) return;

    const rect = containerRef.current.getBoundingClientRect();
    didDragRef.current = false;
    dragStartRef.current = {
      pointerX: e.clientX,
      pointerY: e.clientY,
      elemX: rect.left,
      elemY: rect.top,
      width: rect.width,
      height: rect.height
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    if (!start) return;

    const dx = e.clientX - start.pointerX;
    const dy = e.clientY - start.pointerY;
    if (!didDragRef.current && Math.hypot(dx, dy) > 6) {
      didDragRef.current = true;
    }
    if (!didDragRef.current) return;

    const maxX = Math.max(12, window.innerWidth - start.width - 12);
    const maxY = Math.max(12, window.innerHeight - start.height - 12);
    setDragPos({
      x: Math.min(maxX, Math.max(12, start.elemX + dx)),
      y: Math.min(maxY, Math.max(12, start.elemY + dy))
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    if (!start) return;
    dragStartRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    if (didDragRef.current && dragPos) {
      const centerX = dragPos.x + start.width / 2;
      const centerY = dragPos.y + start.height / 2;
      const horiz = centerX < window.innerWidth / 2 ? 'left' : 'right';
      const vert = centerY < window.innerHeight / 2 ? 'top' : 'bottom';
      const nextCorner = `${vert}-${horiz}` as PipCorner;
      setCorner(nextCorner);
      savePipCorner(nextCorner);
      setDragPos(null);
      return;
    }

    setDragPos(null);
  };

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => {
        dragStartRef.current = null;
        setDragPos(null);
      }}
      onClick={() => {
        if (didDragRef.current) {
          didDragRef.current = false;
          return;
        }
        handleNavigateToCall();
      }}
      style={dragPos ? { left: dragPos.x, top: dragPos.y } : undefined}
      className={cn(
        'fixed z-[140] w-[280px] aspect-video rounded-lg overflow-hidden bg-black border border-discord-gray-700 shadow-2xl cursor-grab active:cursor-grabbing group touch-none select-none',
        !dragPos && cn('transition-all duration-200', CORNER_CLASSES[corner])
      )}
    >
      <StreamVideo stream={stream} muted={target.userId === currentUser?.id} />
      {isWatchedRemote && (
        <button
          type="button"
          title="Прекратить просмотр"
          onClick={(e) => {
            e.stopPropagation();
            voiceManager.stopWatchingStream();
          }}
          className="absolute top-1.5 right-1.5 z-10 p-1 rounded bg-black/75 hover:bg-red-600 text-white opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
      <div className="absolute inset-x-0 bottom-0 px-2.5 py-1.5 bg-gradient-to-t from-black/85 to-transparent flex items-center justify-between text-xs text-white pointer-events-none">
        <div className="flex items-center gap-1.5 min-w-0">
          {target.screen && (
            <span className="px-1 py-0.5 rounded bg-red-600 text-[9px] font-bold uppercase flex-shrink-0">
              LIVE
            </span>
          )}
          <span className="truncate font-medium">{user?.displayName || 'Участник'}</span>
        </div>
        <Maximize2 className="w-3.5 h-3.5 opacity-80 group-hover:opacity-100 flex-shrink-0" />
      </div>
    </div>
  );
}
