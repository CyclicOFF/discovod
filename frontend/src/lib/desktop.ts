import { useAppStore } from '../store/useAppStore';
import { socketClient } from './socket';
import { voiceManager } from './webrtc';
import { computeUnreadBadgeCount } from './unreadBadge';

export const DESKTOP_RELEASES_URL = 'https://github.com/CyclicOFF/discovod/releases/latest';

export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

function mapKeyCodeToTauriAccelerator(code: string): string | null {
  if (!code) return null;
  if (code.startsWith('Key') && code.length === 4) {
    return code.slice(3).toUpperCase();
  }
  if (code.startsWith('Digit') && code.length === 6) {
    return code.slice(5);
  }
  if (/^F([1-9]|1[0-2])$/.test(code)) {
    return code;
  }
  const map: Record<string, string> = {
    Space: 'Space',
    Backquote: 'Backquote',
    Tab: 'Tab',
    CapsLock: 'CapsLock',
    Insert: 'Insert',
    Delete: 'Delete',
    Home: 'Home',
    End: 'End',
    PageUp: 'PageUp',
    PageDown: 'PageDown',
    Minus: 'Minus',
    Equal: 'Equal',
    BracketLeft: 'BracketLeft',
    BracketRight: 'BracketRight',
    Backslash: 'Backslash',
    Semicolon: 'Semicolon',
    Quote: 'Quote',
    Comma: 'Comma',
    Period: 'Period',
    Slash: 'Slash'
  };
  return map[code] || null;
}

export interface DesktopUpdateInfo {
  version: string;
  install: () => Promise<void>;
}

export interface StartupUpdateProgress {
  phase: 'checking' | 'downloading' | 'installing' | 'done';
  version?: string;
  progressPct?: number;
}

export async function runStartupUpdateCheck(
  onProgress: (state: StartupUpdateProgress) => void
): Promise<void> {
  if (!isTauri()) {
    onProgress({ phase: 'done' });
    return;
  }

  onProgress({ phase: 'checking' });

  try {
    const { check } = await import('@tauri-apps/plugin-updater');
    const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000));
    const update = await Promise.race([check(), timeoutPromise]);

    if (!update) {
      onProgress({ phase: 'done' });
      return;
    }

    onProgress({ phase: 'downloading', version: update.version, progressPct: 0 });
    let totalBytes = 0;
    let downloadedBytes = 0;

    await update.downloadAndInstall((event) => {
      if (event.event === 'Started') {
        totalBytes = event.data.contentLength || 0;
        downloadedBytes = 0;
      } else if (event.event === 'Progress') {
        downloadedBytes += event.data.chunkLength;
        const pct = totalBytes > 0 ? Math.min(99, Math.round((downloadedBytes / totalBytes) * 100)) : undefined;
        onProgress({ phase: 'downloading', version: update.version, progressPct: pct });
      } else if (event.event === 'Finished') {
        onProgress({ phase: 'installing', version: update.version, progressPct: 100 });
      }
    });

    const { relaunch } = await import('@tauri-apps/plugin-process');
    await relaunch();
  } catch {
    onProgress({ phase: 'done' });
  }
}

export async function getDesktopAppVersion(): Promise<string | null> {
  if (!isTauri()) return null;
  try {
    const { getVersion } = await import('@tauri-apps/api/app');
    return await getVersion();
  } catch {
    return null;
  }
}

export async function checkForDesktopUpdateManual(): Promise<{
  status: 'up-to-date' | 'available' | 'error';
  version?: string;
  install?: () => Promise<void>;
  error?: string;
}> {
  if (!isTauri()) {
    return { status: 'error', error: 'Доступно только в ПК-приложении' };
  }
  try {
    const { check } = await import('@tauri-apps/plugin-updater');
    const update = await check();
    if (!update) {
      return { status: 'up-to-date' };
    }
    return {
      status: 'available',
      version: update.version,
      install: async () => {
        await update.downloadAndInstall();
        const { relaunch } = await import('@tauri-apps/plugin-process');
        await relaunch();
      }
    };
  } catch (err: any) {
    return { status: 'error', error: err?.message || 'Не удалось проверить обновления' };
  }
}

export function initDesktopBridge(
  onUpdateAvailable?: (info: DesktopUpdateInfo) => void
): () => void {
  if (!isTauri()) return () => {};

  let disposed = false;
  let unlistenMute: (() => void) | null = null;
  let unlistenDeafen: (() => void) | null = null;
  let unsubStore: (() => void) | null = null;
  let currentPttAccelerator: string | null = null;
  let updateTimer: ReturnType<typeof setTimeout> | null = null;
  let gamePollTimer: ReturnType<typeof setInterval> | null = null;
  let lastActivityKey: string | null = null;
  let lastActivityStartedAt = 0;
  let autoEnabledStreamer = false;

  const setup = async () => {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      if (!disposed) {
        const prefs = useAppStore.getState().desktopPrefs;
        await invoke('set_close_to_tray', { enabled: prefs.closeToTray }).catch(() => {});
      }

      const pollActivityAndStreamer = async () => {
        if (disposed) return;
        const { desktopPrefs, currentUser, streamerMode, streamerAutoDetect, setStreamerMode } =
          useAppStore.getState();

        if (streamerAutoDetect) {
          try {
            const streamingApp = await invoke<string | null>('detect_streaming_software');
            if (disposed) return;
            if (streamingApp && !streamerMode) {
              autoEnabledStreamer = true;
              setStreamerMode(true);
            } else if (!streamingApp && autoEnabledStreamer && streamerMode) {
              autoEnabledStreamer = false;
              setStreamerMode(false);
            }
          } catch {
            // ignore
          }
        }

        if (!currentUser || !desktopPrefs.shareGameActivity) {
          if (lastActivityKey !== null) {
            lastActivityKey = null;
            socketClient.setActivity(null);
          }
          return;
        }
        try {
          const pairs = (desktopPrefs.customGames || []).map((g) => [g.exe, g.name] as [string, string]);
          const detectedGame = await invoke<string | null>('detect_running_game', { customGames: pairs });
          if (disposed) return;

          let nextName: string | null = detectedGame;
          let nextType: 'playing' | 'listening' = 'playing';

          if (!nextName) {
            const detectedMusic = await invoke<string | null>('detect_listening_music').catch(() => null);
            if (disposed) return;
            if (detectedMusic) {
              nextName = detectedMusic;
              nextType = 'listening';
            }
          }

          const nextKey = nextName ? `${nextType}:${nextName}` : null;
          if (nextKey !== lastActivityKey) {
            lastActivityKey = nextKey;
            lastActivityStartedAt = nextName ? Date.now() : 0;
            socketClient.setActivity(
              nextName ? { name: nextName, type: nextType, startedAt: lastActivityStartedAt } : null
            );
          }
        } catch {
          // ignore
        }
      };

      await pollActivityAndStreamer();
      gamePollTimer = setInterval(pollActivityAndStreamer, 15000);
    } catch {
      // ignore
    }
    try {
      const { listen } = await import('@tauri-apps/api/event');
      if (disposed) return;

      unlistenMute = await listen('tray-toggle-mute', () => {
        useAppStore.getState().toggleMute();
        setTimeout(() => voiceManager.syncMuteDeafen(), 0);
      });

      unlistenDeafen = await listen('tray-toggle-deafen', () => {
        useAppStore.getState().toggleDeafen();
        setTimeout(() => voiceManager.syncMuteDeafen(), 0);
      });
    } catch (err) {
      console.warn('[Desktop] Tray listener init failed:', err);
    }

    try {
      const { register, unregister } = await import('@tauri-apps/plugin-global-shortcut');
      if (disposed) return;

      await register('CommandOrControl+Shift+M', (event) => {
        if (event.state === 'Pressed') {
          useAppStore.getState().toggleMute();
          setTimeout(() => voiceManager.syncMuteDeafen(), 0);
        }
      });

      await register('CommandOrControl+Shift+D', (event) => {
        if (event.state === 'Pressed') {
          useAppStore.getState().toggleDeafen();
          setTimeout(() => voiceManager.syncMuteDeafen(), 0);
        }
      });

      const syncPttShortcut = async () => {
        if (disposed) return;
        const { inputMode, pttKey } = useAppStore.getState().audioSettings;
        const desired = inputMode === 'ptt' ? mapKeyCodeToTauriAccelerator(pttKey) : null;
        if (desired === currentPttAccelerator) return;

        if (currentPttAccelerator) {
          const prev = currentPttAccelerator;
          currentPttAccelerator = null;
          try {
            await unregister(prev);
          } catch {
            // ignore
          }
        }

        if (desired) {
          try {
            await register(desired, (event) => {
              voiceManager.setPttActive(event.state === 'Pressed');
            });
            currentPttAccelerator = desired;
          } catch (err) {
            console.warn('[Desktop] Failed to register PTT global shortcut:', desired, err);
          }
        }
      };

      await syncPttShortcut();
      let lastInputMode = useAppStore.getState().audioSettings.inputMode;
      let lastPttKey = useAppStore.getState().audioSettings.pttKey;
      let lastCloseToTray = useAppStore.getState().desktopPrefs.closeToTray;
      let lastShareGame = useAppStore.getState().desktopPrefs.shareGameActivity;
      let lastBadgeCount = -1;

      const syncBadge = async () => {
        const nextCount = computeUnreadBadgeCount(useAppStore.getState());
        if (nextCount === lastBadgeCount) return;
        lastBadgeCount = nextCount;
        try {
          const { invoke } = await import('@tauri-apps/api/core');
          await invoke('set_unread_badge', { count: nextCount });
        } catch {
          // ignore
        }
      };

      syncBadge();

      unsubStore = useAppStore.subscribe((state) => {
        const nextMode = state.audioSettings.inputMode;
        const nextKey = state.audioSettings.pttKey;
        if (nextMode !== lastInputMode || nextKey !== lastPttKey) {
          lastInputMode = nextMode;
          lastPttKey = nextKey;
          syncPttShortcut();
        }
        if (state.desktopPrefs.closeToTray !== lastCloseToTray) {
          lastCloseToTray = state.desktopPrefs.closeToTray;
          import('@tauri-apps/api/core')
            .then(({ invoke }) => invoke('set_close_to_tray', { enabled: lastCloseToTray }))
            .catch(() => {});
        }
        if (state.desktopPrefs.shareGameActivity !== lastShareGame) {
          lastShareGame = state.desktopPrefs.shareGameActivity;
          if (!lastShareGame && lastActivityKey !== null) {
            lastActivityKey = null;
            socketClient.setActivity(null);
          }
        }
        syncBadge();
      });
    } catch (err) {
      console.warn('[Desktop] Global shortcuts init failed:', err);
    }

    if (onUpdateAvailable) {
      const checkBg = async () => {
        if (disposed) return;
        try {
          const { check } = await import('@tauri-apps/plugin-updater');
          const update = await check();
          if (update && !disposed) {
            onUpdateAvailable({
              version: update.version,
              install: async () => {
                await update.downloadAndInstall();
                const { relaunch } = await import('@tauri-apps/plugin-process');
                await relaunch();
              }
            });
          }
        } catch {
          // Updater check is best-effort
        }
      };
      updateTimer = setInterval(checkBg, 15 * 60 * 1000);
    }
  };

  setup();

  return () => {
    disposed = true;
    if (updateTimer) clearInterval(updateTimer);
    if (gamePollTimer) clearInterval(gamePollTimer);
    unlistenMute?.();
    unlistenDeafen?.();
    unsubStore?.();
    import('@tauri-apps/plugin-global-shortcut')
      .then(async ({ unregister }) => {
        await unregister('CommandOrControl+Shift+M').catch(() => {});
        await unregister('CommandOrControl+Shift+D').catch(() => {});
        if (currentPttAccelerator) {
          await unregister(currentPttAccelerator).catch(() => {});
        }
      })
      .catch(() => {});
  };
}

export async function sendNativeDesktopNotification(title: string, body: string): Promise<boolean> {
  if (!isTauri()) return false;
  try {
    const { isPermissionGranted, requestPermission, sendNotification } = await import(
      '@tauri-apps/plugin-notification'
    );
    let granted = await isPermissionGranted();
    if (!granted) {
      const perm = await requestPermission();
      granted = perm === 'granted';
    }
    if (granted) {
      sendNotification({ title, body: body.slice(0, 180) });
      return true;
    }
  } catch {
    // ignore
  }
  return false;
}

export function flashDesktopWindow(): void {
  if (!isTauri()) return;
  import('@tauri-apps/api/core')
    .then(({ invoke }) => invoke('flash_window'))
    .catch(() => {});
}

export async function listRunningDesktopProcesses(): Promise<string[]> {
  if (!isTauri()) return [];
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<string[]>('list_running_processes');
  } catch {
    return [];
  }
}

export async function getAutostartEnabled(): Promise<boolean> {
  if (!isTauri()) return false;
  try {
    const { isEnabled } = await import('@tauri-apps/plugin-autostart');
    return await isEnabled();
  } catch {
    return false;
  }
}

export async function setAutostartEnabled(enabled: boolean): Promise<boolean> {
  if (!isTauri()) return false;
  try {
    const { enable, disable, isEnabled } = await import('@tauri-apps/plugin-autostart');
    if (enabled) {
      await enable();
    } else {
      await disable();
    }
    return await isEnabled();
  } catch {
    return false;
  }
}
