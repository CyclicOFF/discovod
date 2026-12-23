import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Pause, Play } from 'lucide-react';
import { cn } from '../../lib/utils';

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function buildBars(seed: string, count = 32): number[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    h ^= i + 1;
    h = Math.imul(h, 16777619);
    const val = (Math.abs(h) % 72) + 22;
    out.push(val);
  }
  return out;
}

export function VoiceMessagePlayer({ url, name }: { url: string; name: string }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const bars = useMemo(() => buildBars(url + name, 32), [url, name]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    const onTime = () => setCurrentTime(el.currentTime);
    const onLoaded = () => setDuration(el.duration || 0);
    const onEnded = () => {
      setPlaying(false);
      setCurrentTime(0);
    };
    const onPause = () => setPlaying(false);
    const onPlay = () => setPlaying(true);

    el.addEventListener('timeupdate', onTime);
    el.addEventListener('loadedmetadata', onLoaded);
    el.addEventListener('durationchange', onLoaded);
    el.addEventListener('ended', onEnded);
    el.addEventListener('pause', onPause);
    el.addEventListener('play', onPlay);
    return () => {
      el.removeEventListener('timeupdate', onTime);
      el.removeEventListener('loadedmetadata', onLoaded);
      el.removeEventListener('durationchange', onLoaded);
      el.removeEventListener('ended', onEnded);
      el.removeEventListener('pause', onPause);
      el.removeEventListener('play', onPlay);
    };
  }, []);

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
    } else {
      el.play().catch(() => {});
    }
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = audioRef.current;
    if (!el || !duration || !Number.isFinite(duration)) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    el.currentTime = ratio * duration;
    setCurrentTime(ratio * duration);
  };

  const progress = duration > 0 && Number.isFinite(duration) ? currentTime / duration : 0;

  return (
    <div className="max-w-[360px] bg-[#1a1b1f] border border-white/[0.08] rounded-xl px-3 py-2.5 flex items-center gap-3">
      <audio ref={audioRef} src={url} preload="metadata" />
      <button
        type="button"
        onClick={togglePlay}
        title={playing ? 'Пауза' : 'Воспроизвести'}
        className="w-9 h-9 rounded-full bg-discord-blue hover:bg-discord-blue-hover active:scale-95 text-white flex items-center justify-center flex-shrink-0 cursor-pointer transition-all"
      >
        {playing ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
      </button>

      <div className="flex-1 min-w-0">
        <div
          onClick={handleSeek}
          className="h-8 flex items-center gap-[2px] cursor-pointer select-none"
          title="Нажмите, чтобы перемотать"
        >
          {bars.map((height, idx) => {
            const filled = idx / bars.length <= progress;
            return (
              <div
                key={idx}
                className={cn(
                  'flex-1 rounded-full transition-colors duration-100',
                  filled ? 'bg-discord-blue' : 'bg-white/25 hover:bg-white/40'
                )}
                style={{ height: `${height}%` }}
              />
            );
          })}
        </div>
        <div className="flex items-center justify-between text-[11px] text-discord-gray-400 mt-0.5 tabular-nums">
          <span>{formatTime(currentTime)}</span>
          <span className="truncate mx-2">{name.startsWith('voice-') ? 'Голосовое сообщение' : name}</span>
          <span>{formatTime(duration)}</span>
        </div>
      </div>

      <a
        href={url}
        download={name}
        title="Скачать"
        className="text-discord-gray-400 hover:text-white flex-shrink-0 p-1"
      >
        <Download className="w-4 h-4" />
      </a>
    </div>
  );
}
