import { useAppStore } from '../store/useAppStore';
import { isTauri, sendNativeDesktopNotification } from './desktop';

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  try {
    if (!audioCtx) {
      const Ctx = window.AudioContext || (window as any).webkitAudioContext;
      if (!Ctx) return null;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  } catch {
    return null;
  }
}

function playTone(freqStart: number, freqEnd: number, duration = 0.12, type: OscillatorType = 'sine', volume = 0.09) {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.setValueAtTime(freqEnd, now + duration * 0.45);
    }

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  } catch {
    // ignore autoplay / audio errors
  }
}

export function playNotificationSound() {
  if (useAppStore.getState().streamerMode) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.08);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.12, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.2);
  } catch {
    // ignore autoplay / audio errors
  }
}

export function playVoiceJoinSound() {
  playTone(440, 587.33, 0.22, 'triangle', 0.1);
}

export function playVoiceLeaveSound() {
  playTone(523.25, 349.23, 0.22, 'triangle', 0.1);
}

export function playMuteSound(muted: boolean) {
  if (muted) {
    playTone(392, 293.66, 0.12, 'triangle', 0.07);
  } else {
    playTone(329.63, 440, 0.12, 'triangle', 0.07);
  }
}

export function playDeafenSound(deafened: boolean) {
  if (deafened) {
    playTone(349.23, 220, 0.16, 'triangle', 0.08);
  } else {
    playTone(261.63, 392, 0.16, 'triangle', 0.08);
  }
}

export async function requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export function showDesktopNotification(title: string, body: string, onClick?: () => void) {
  if (typeof window === 'undefined') return;
  if (useAppStore.getState().streamerMode) return;
  if (!document.hidden) return;

  if (isTauri()) {
    void sendNativeDesktopNotification(title, body);
    return;
  }

  if (!('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  try {
    const n = new Notification(title, {
      body: body.slice(0, 180),
      tag: title,
      silent: true
    });
    n.onclick = () => {
      try {
        window.focus();
        onClick?.();
        n.close();
      } catch {
        // ignore
      }
    };
  } catch {
    // ignore
  }
}

let ringtoneTimer: ReturnType<typeof setInterval> | null = null;

function playRingBurst() {
  playTone(523.25, 659.25, 0.35, 'sine', 0.11);
  setTimeout(() => {
    playTone(587.33, 783.99, 0.35, 'sine', 0.09);
  }, 420);
}

export function startRingtone() {
  if (ringtoneTimer) return;
  playRingBurst();
  ringtoneTimer = setInterval(playRingBurst, 2200);
}

export function stopRingtone() {
  if (ringtoneTimer) {
    clearInterval(ringtoneTimer);
    ringtoneTimer = null;
  }
}
