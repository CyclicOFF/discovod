import { useEffect, useState } from 'react';
import { ServersSidebar } from './components/layout/ServersSidebar';
import { ChannelsSidebar } from './components/layout/ChannelsSidebar';
import { ChatArea } from './components/layout/ChatArea';
import { MembersSidebar } from './components/layout/MembersSidebar';
import { DesktopTitlebar } from './components/layout/DesktopTitlebar';
import { UserSettingsModal } from './components/modals/UserSettingsModal';
import { UserProfileModal } from './components/modals/UserProfileModal';
import { UserProfilePopout } from './components/modals/UserProfilePopout';
import { CreateServerModal } from './components/modals/CreateServerModal';
import { ServerOnboardingModal } from './components/modals/ServerOnboardingModal';
import { ServerSettingsModal } from './components/modals/ServerSettingsModal';
import { QuickSwitcherModal } from './components/modals/QuickSwitcherModal';
import { ShortcutsModal } from './components/modals/ShortcutsModal';
import { IncomingCallOverlay } from './components/voice/IncomingCallOverlay';
import { VoicePipOverlay } from './components/voice/VoicePipOverlay';
import { MobileVoiceBar } from './components/voice/MobileVoiceBar';
import { MediaLightbox } from './components/chat/MediaLightbox';
import { IosInstallBanner } from './components/mobile/IosInstallBanner';
import { MobileHomeShell } from './components/mobile/MobileHomeShell';
import { MobileNotificationsView } from './components/mobile/MobileNotificationsView';
import { MobileProfileView } from './components/mobile/MobileProfileView';
import { AuthScreen } from './components/auth/AuthScreen';
import { socketClient } from './lib/socket';
import { voiceManager } from './lib/webrtc';
import {
  initDesktopBridge,
  isTauri,
  runStartupUpdateCheck,
  type DesktopUpdateInfo,
  type StartupUpdateProgress
} from './lib/desktop';
import { computeUnreadBadgeCount } from './lib/unreadBadge';
import { useAppStore } from './store/useAppStore';
import { useRef } from 'react';

function matchesKeybind(e: KeyboardEvent, combo: string): boolean {
  if (!combo) return false;
  const parts = combo.split('+').map((p) => p.trim().toLowerCase());
  const needCtrl = parts.includes('ctrl') || parts.includes('control');
  const needShift = parts.includes('shift');
  const needAlt = parts.includes('alt');
  const needMeta = parts.includes('meta') || parts.includes('cmd');
  const keyPart = parts.find((p) => !['ctrl', 'control', 'shift', 'alt', 'meta', 'cmd'].includes(p));
  if (!keyPart) return false;
  if (Boolean(e.ctrlKey || (needCtrl && e.metaKey)) !== needCtrl && !(needCtrl && e.metaKey)) return false;
  if (e.ctrlKey !== needCtrl && !(needCtrl && e.metaKey)) return false;
  if (e.shiftKey !== needShift) return false;
  if (e.altKey !== needAlt) return false;
  if (!needCtrl && e.metaKey !== needMeta) return false;
  const code = e.code.toLowerCase();
  const key = e.key.toLowerCase();
  if (keyPart.length === 1) {
    return key === keyPart || code === `key${keyPart}` || code === `digit${keyPart}`;
  }
  return key === keyPart || code === keyPart;
}

function App() {
  const {
    token,
    currentUser,
    authLoading,
    initAuth,
    toggleMute,
    toggleDeafen,
    isQuickSwitcherOpen,
    setQuickSwitcherOpen,
    mobileNavOpen,
    setMobileNavOpen,
    mobileMembersOpen,
    setMobileMembersOpen,
    mobileTab,
    setMobileTab,
    setActiveDm,
    setActiveChannel,
    setActiveServer,
    servers,
    soundboardToast,
    messagesByChannel,
    readStates,
    activeChannelId,
    dms,
    reminders,
    removeReminder,
    activeReminderToast,
    setActiveReminderToast,
    systemToast,
    clearSystemToast,
    streamerMode,
    setStreamerMode,
    keybinds,
    uiScale,
    setUiScale
  } = useAppStore();

  useEffect(() => {
    document.documentElement.style.fontSize = `${(uiScale / 100) * 16}px`;
  }, [uiScale]);

  // Check due message reminders every 5 seconds
  useEffect(() => {
    if (reminders.length === 0) return;
    const timer = setInterval(() => {
      const now = Date.now();
      const due = useAppStore.getState().reminders.filter((r) => r.remindAt <= now);
      if (due.length === 0) return;
      const first = due[0];
      for (const r of due) {
        removeReminder(r.id);
      }
      setActiveReminderToast(first);
      try {
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted' && document.hidden) {
          new Notification(`Напоминание: ${first.authorName}`, { body: first.preview });
        }
      } catch {
        // ignore
      }
    }, 5000);
    return () => clearInterval(timer);
  }, [reminders.length, removeReminder, setActiveReminderToast]);

  // Sync unread badge to document.title & Web Badging API (iOS PWA / Chrome / Desktop)
  useEffect(() => {
    const count = computeUnreadBadgeCount({
      messagesByChannel,
      activeChannelId,
      readStates,
      dms,
      currentUser
    });
    document.title = count > 0 ? `(${count}) Дисковод` : 'Дисковод';
    const nav = navigator as Navigator & {
      setAppBadge?: (contents?: number) => Promise<void>;
      clearAppBadge?: () => Promise<void>;
    };
    if (count > 0) {
      nav.setAppBadge?.(count).catch(() => {});
    } else {
      nav.clearAppBadge?.().catch(() => {});
    }
  }, [messagesByChannel, activeChannelId, readStates, dms, currentUser]);

  const [viewportBox, setViewportBox] = useState<{ height: number; offsetTop: number } | null>(null);
  const [chatDragX, setChatDragX] = useState<number | null>(null);
  const dragStateRef = useRef<{
    startX: number;
    startY: number;
    startTime: number;
    locked: 'h' | 'v' | null;
    initialOpen: boolean;
    onMessageRow: boolean;
    allowNav: boolean;
  } | null>(null);
  const mobileInitDoneRef = useRef(false);

  useEffect(() => {
    if (!currentUser || mobileInitDoneRef.current) return;
    mobileInitDoneRef.current = true;
    if (window.innerWidth < 768) {
      setMobileNavOpen(true);
    }
  }, [currentUser, setMobileNavOpen]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.visualViewport) return;
    const vv = window.visualViewport;
    const update = () => {
      const mobile = window.innerWidth < 768;
      if (!mobile) {
        setViewportBox(null);
        document.documentElement.removeAttribute('data-keyboard-open');
        return;
      }
      if (window.innerHeight - vv.height > 120 || vv.offsetTop > 0) {
        setViewportBox({
          height: Math.round(vv.height),
          offsetTop: Math.max(0, Math.round(vv.offsetTop))
        });
        document.documentElement.setAttribute('data-keyboard-open', 'true');
      } else {
        setViewportBox(null);
        document.documentElement.removeAttribute('data-keyboard-open');
      }
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    window.addEventListener('orientationchange', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
      window.removeEventListener('orientationchange', update);
      document.documentElement.removeAttribute('data-keyboard-open');
    };
  }, []);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const handler = (event: MessageEvent) => {
      const data = event.data;
      if (!data || data.type !== 'OPEN_PUSH_TARGET') return;
      if (data.dmId) {
        setActiveDm(data.dmId);
        setMobileTab('home');
      } else if (data.channelId) {
        const ownerServer = servers.find((s) => s.channels.some((c) => c.id === data.channelId));
        if (ownerServer) {
          setActiveServer(ownerServer.id);
        }
        setActiveChannel(data.channelId);
        setMobileTab('home');
      }
    };
    navigator.serviceWorker.addEventListener('message', handler);
    return () => navigator.serviceWorker.removeEventListener('message', handler);
  }, [servers, setActiveChannel, setActiveDm, setActiveServer, setMobileTab]);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (window.innerWidth >= 768 || mobileTab !== 'home') return;
    const target = e.target as HTMLElement | null;
    if (target && target.closest('input, textarea, select, [data-no-swipe]')) return;
    const touch = e.touches[0];
    if (!touch) return;
    dragStateRef.current = {
      startX: touch.clientX,
      startY: touch.clientY,
      startTime: Date.now(),
      locked: null,
      initialOpen: mobileNavOpen,
      onMessageRow: Boolean(target?.closest('[data-message-id]')),
      allowNav: !mobileMembersOpen
    };
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    const d = dragStateRef.current;
    if (!d || window.innerWidth >= 768 || mobileTab !== 'home') return;
    const touch = e.touches[0];
    if (!touch) return;
    const dx = touch.clientX - d.startX;
    const dy = touch.clientY - d.startY;

    if (!d.locked) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      d.locked = Math.abs(dx) > Math.abs(dy) * 1.15 ? 'h' : 'v';
    }
    if (d.locked === 'v') return;

    // Don't hijack message swipe-to-reply
    if (!d.initialOpen && d.onMessageRow && dx < 0) return;
    if (!d.allowNav) return;

    const w = window.innerWidth;
    if (d.initialOpen && dx < 0) {
      // Channels open -> drag left to pull chat card in from right
      setChatDragX(Math.max(0, Math.min(w, w + dx)));
    } else if (!d.initialOpen && dx > 0) {
      // Chat open -> drag right to push chat card off to right and reveal channels underneath
      setChatDragX(Math.max(0, Math.min(w, dx)));
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const d = dragStateRef.current;
    dragStateRef.current = null;
    if (!d || window.innerWidth >= 768 || mobileTab !== 'home') {
      setChatDragX(null);
      return;
    }
    const touch = e.changedTouches[0];
    if (!touch) {
      setChatDragX(null);
      return;
    }
    const dx = touch.clientX - d.startX;
    const dt = Math.max(1, Date.now() - d.startTime);
    const velocity = dx / dt;
    const w = window.innerWidth;

    if (d.locked === 'h' && d.allowNav) {
      if (d.initialOpen && dx < 0) {
        const curX = Math.max(0, Math.min(w, w + dx));
        if (curX < w * 0.72 || velocity < -0.35) {
          setMobileNavOpen(false);
        }
        setChatDragX(null);
        return;
      }
      if (!d.initialOpen && dx > 0) {
        const curX = Math.max(0, Math.min(w, dx));
        if (curX > w * 0.28 || velocity > 0.35) {
          setMobileNavOpen(true);
        }
        setChatDragX(null);
        return;
      }
    }

    setChatDragX(null);
    const dy = touch.clientY - d.startY;
    if (Math.abs(dx) < 65 || Math.abs(dx) < Math.abs(dy) * 1.5) return;

    if (dx > 0) {
      if (mobileMembersOpen) setMobileMembersOpen(false);
    } else if (
      !d.onMessageRow &&
      !mobileNavOpen &&
      !mobileMembersOpen &&
      useAppStore.getState().activeServerId !== 'home'
    ) {
      setMobileMembersOpen(true);
    }
  };

  const handleTouchCancel = () => {
    dragStateRef.current = null;
    setChatDragX(null);
  };

  const [desktopUpdate, setDesktopUpdate] = useState<DesktopUpdateInfo | null>(null);
  const [installingUpdate, setInstallingUpdate] = useState(false);
  const [startupUpdate, setStartupUpdate] = useState<StartupUpdateProgress>(() =>
    isTauri() ? { phase: 'checking' } : { phase: 'done' }
  );

  useEffect(() => {
    if (!isTauri()) return;
    let cancelled = false;
    runStartupUpdateCheck((progress) => {
      if (!cancelled) {
        setStartupUpdate(progress);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    initAuth();
  }, [initAuth]);

  useEffect(() => {
    return initDesktopBridge((info) => {
      setDesktopUpdate(info);
    });
  }, []);

  useEffect(() => {
    if (!currentUser) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      const hasMod = e.ctrlKey || e.altKey || e.metaKey;
      if (inInput && !hasMod) return;

      if (matchesKeybind(e, keybinds.quickSwitcher)) {
        e.preventDefault();
        setQuickSwitcherOpen(!isQuickSwitcherOpen);
      } else if (matchesKeybind(e, keybinds.toggleMute)) {
        e.preventDefault();
        toggleMute();
        setTimeout(() => voiceManager.syncMuteDeafen(), 0);
      } else if (matchesKeybind(e, keybinds.toggleDeafen)) {
        e.preventDefault();
        toggleDeafen();
        setTimeout(() => voiceManager.syncMuteDeafen(), 0);
      } else if (matchesKeybind(e, keybinds.toggleStreamerMode)) {
        e.preventDefault();
        setStreamerMode(!streamerMode);
      } else if ((e.ctrlKey || e.metaKey) && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        setUiScale(uiScale + 5);
      } else if ((e.ctrlKey || e.metaKey) && e.key === '-') {
        e.preventDefault();
        setUiScale(uiScale - 5);
      } else if ((e.ctrlKey || e.metaKey) && e.key === '0') {
        e.preventDefault();
        setUiScale(100);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentUser, toggleMute, toggleDeafen, isQuickSwitcherOpen, setQuickSwitcherOpen, keybinds, streamerMode, setStreamerMode, uiScale, setUiScale]);

  useEffect(() => {
    if (token && currentUser?.id) {
      socketClient.connect(token);
      return () => {
        socketClient.disconnect();
      };
    }
    socketClient.disconnect();
  }, [token, currentUser?.id]);

  if (startupUpdate.phase !== 'done') {
    const pct = startupUpdate.progressPct;
    const statusText =
      startupUpdate.phase === 'checking'
        ? 'Проверка обновлений...'
        : startupUpdate.phase === 'downloading'
          ? `Загрузка обновления v${startupUpdate.version}${typeof pct === 'number' ? ` (${pct}%)` : '...'}`
          : `Установка обновления v${startupUpdate.version}...`;

    return (
      <div className="flex flex-col h-[100dvh] w-full overflow-hidden bg-[#1e1f22] text-gray-200 select-none">
        <DesktopTitlebar />
        <div className="flex-1 flex flex-col items-center justify-center px-6">
          <div className="w-20 h-20 rounded-[24px] bg-discord-blue flex items-center justify-center text-white font-extrabold text-4xl mb-6 shadow-[0_12px_36px_rgba(88,101,242,0.4)] animate-pulse">
            Д
          </div>
          <div className="text-base font-semibold text-white mb-3">{statusText}</div>
          <div className="w-64 h-2 rounded-full bg-white/10 overflow-hidden mb-5">
            {startupUpdate.phase === 'downloading' && typeof pct === 'number' ? (
              <div
                className="h-full bg-discord-blue transition-all duration-150 rounded-full"
                style={{ width: `${Math.max(5, pct)}%` }}
              />
            ) : (
              <div className="h-full w-1/2 bg-discord-blue rounded-full animate-pulse mx-auto" />
            )}
          </div>
          {startupUpdate.phase === 'checking' && (
            <button
              type="button"
              onClick={() => setStartupUpdate({ phase: 'done' })}
              className="text-xs text-discord-gray-400 hover:text-white hover:underline cursor-pointer"
            >
              Пропустить
            </button>
          )}
        </div>
      </div>
    );
  }

  if (authLoading) {
    return (
      <div className="flex flex-col h-[100dvh] w-full overflow-hidden bg-discord-gray-600 text-gray-200 select-none">
        <DesktopTitlebar />
        <div className="flex-1 flex flex-col items-center justify-center">
          <div className="w-16 h-16 rounded-[20px] bg-discord-blue flex items-center justify-center text-white font-bold text-3xl animate-pulse mb-4 shadow-lg">
            Д
          </div>
          <div className="text-sm font-medium text-[#b5bac1]">Загрузка Дисковода...</div>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <div className="flex flex-col h-[100dvh] w-full overflow-hidden bg-discord-gray-600">
        <DesktopTitlebar />
        {desktopUpdate && (
          <div className="bg-emerald-600/95 text-white px-4 py-1.5 text-xs font-medium flex items-center justify-center gap-3 flex-shrink-0 border-b border-white/10">
            <span>Доступно обновление Дисковод Desktop v{desktopUpdate.version}</span>
            <button
              type="button"
              disabled={installingUpdate}
              onClick={async () => {
                setInstallingUpdate(true);
                try {
                  await desktopUpdate.install();
                } catch {
                  setInstallingUpdate(false);
                }
              }}
              className="px-2.5 py-0.5 rounded bg-white text-emerald-800 font-bold hover:bg-gray-100 disabled:opacity-60 cursor-pointer"
            >
              {installingUpdate ? 'Установка...' : 'Обновить и перезапустить'}
            </button>
            <button
              type="button"
              onClick={() => setDesktopUpdate(null)}
              className="text-white/80 hover:text-white cursor-pointer"
            >
              ✕
            </button>
          </div>
        )}
        <div className="flex-1 min-h-0 flex">
          <AuthScreen />
        </div>
      </div>
    );
  }

  return (
    <div
      style={
        viewportBox
          ? {
              position: 'fixed',
              top: `${viewportBox.offsetTop}px`,
              left: 0,
              right: 0,
              height: `${viewportBox.height}px`
            }
          : undefined
      }
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchCancel}
      className="relative app-root-shell flex flex-col w-full overflow-clip text-gray-100 font-sans"
    >
      <DesktopTitlebar />
      {streamerMode && (
        <div className="bg-[#5865f2] text-white px-4 py-1 text-[11px] font-medium flex items-center justify-center gap-3 flex-shrink-0 border-b border-white/15 z-50">
          <span>Режим стримера включён — личные данные, приглашения и уведомления скрыты</span>
          <button
            type="button"
            onClick={() => setStreamerMode(false)}
            className="px-2 py-0.5 rounded bg-white/20 hover:bg-white/30 text-white font-semibold cursor-pointer"
          >
            Выключить
          </button>
        </div>
      )}
      <IosInstallBanner />
      {desktopUpdate && (
        <div className="bg-emerald-600/95 text-white px-4 py-1.5 text-xs font-medium flex items-center justify-center gap-3 flex-shrink-0 border-b border-white/10">
          <span>Доступно обновление Дисковод Desktop v{desktopUpdate.version}</span>
          <button
            type="button"
            disabled={installingUpdate}
            onClick={async () => {
              setInstallingUpdate(true);
              try {
                await desktopUpdate.install();
              } catch {
                setInstallingUpdate(false);
              }
            }}
            className="px-2.5 py-0.5 rounded bg-white text-emerald-800 font-bold hover:bg-gray-100 disabled:opacity-60 cursor-pointer"
          >
            {installingUpdate ? 'Установка...' : 'Обновить и перезапустить'}
          </button>
          <button
            type="button"
            onClick={() => setDesktopUpdate(null)}
            className="text-white/80 hover:text-white cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}
      <div className="flex flex-1 min-h-0 w-full overflow-clip relative">
      {/* Desktop Left Navigation (md+) */}
      <div className="hidden md:flex flex-shrink-0">
        <ServersSidebar />
        <ChannelsSidebar />
      </div>

      {/* Mobile BASE layer: Channels/DMs list underneath with subtle Discord iOS parallax */}
      {mobileTab === 'home' && (() => {
        const w = typeof window !== 'undefined' ? window.innerWidth || 390 : 390;
        const progress = chatDragX !== null ? Math.max(0, Math.min(1, chatDragX / w)) : mobileNavOpen ? 1 : 0;
        const parallaxX = -10 * (1 - progress);
        const scale = 0.96 + 0.04 * progress;
        return (
          <div
            style={{
              transform: `translate3d(${parallaxX}%, 0, 0) scale(${scale})`,
              transition:
                chatDragX !== null
                  ? 'none'
                  : 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)'
            }}
            className={`absolute inset-0 z-10 md:hidden ${mobileNavOpen || chatDragX !== null ? '' : 'pointer-events-none'}`}
          >
            <MobileHomeShell />
            <div
              className="absolute inset-0 bg-black pointer-events-none"
              style={{
                opacity: 0.38 * (1 - progress),
                transition: chatDragX !== null ? 'none' : 'opacity 280ms cubic-bezier(0.22, 1, 0.36, 1)'
              }}
            />
          </div>
        );
      })()}

      {/* Mobile tab overrides (< md) */}
      {mobileTab === 'notifications' ? (
        <div className="flex-1 min-w-0 flex md:hidden animate-tab-in z-[150] relative">
          <MobileNotificationsView />
        </div>
      ) : mobileTab === 'you' ? (
        <div className="flex-1 min-w-0 flex md:hidden animate-tab-in z-[150] relative">
          <MobileProfileView />
        </div>
      ) : null}

      {/* Chat layer: TOP sliding card on mobile (true Discord iOS), normal flex on desktop */}
      <div
        style={
          chatDragX !== null && mobileTab === 'home' && typeof window !== 'undefined' && window.innerWidth < 768
            ? { transform: `translate3d(${chatDragX}px, 0, 0)`, transition: 'none' }
            : undefined
        }
        className={
          mobileTab === 'home'
            ? `absolute inset-0 z-[140] flex min-w-0 mobile-chat-canvas shadow-[-12px_0_32px_rgba(0,0,0,0.55)] transition-transform duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)] md:static md:z-auto md:flex-1 md:shadow-none md:bg-transparent md:transform-none ${
                chatDragX !== null
                  ? ''
                  : mobileNavOpen
                    ? 'translate-x-full pointer-events-none md:translate-x-0 md:pointer-events-auto'
                    : 'translate-x-0'
              }`
            : 'hidden md:flex md:flex-1 md:min-w-0'
        }
      >
        <ChatArea />
        <MembersSidebar />
      </div>

      {/* Modals and Overlays */}
      <UserSettingsModal />
      <UserProfilePopout />
      <UserProfileModal />
      <CreateServerModal />
      <ServerOnboardingModal />
      <ServerSettingsModal />
      <QuickSwitcherModal />
      <ShortcutsModal />
      <IncomingCallOverlay />
      <VoicePipOverlay />
      <MobileVoiceBar />
      <MediaLightbox />
      {soundboardToast && (
        <div className="fixed bottom-16 md:bottom-6 left-1/2 -translate-x-1/2 z-[295] px-4 py-2 rounded-full bg-[#15161a]/95 border border-white/[0.1] shadow-[0_12px_36px_rgba(0,0,0,0.65)] flex items-center gap-2 text-sm text-gray-100 pointer-events-none animate-popout-in">
          <span className="text-base leading-none">{soundboardToast.emoji}</span>
          <span className="font-semibold text-white">{soundboardToast.playedByName}</span>
          <span className="text-discord-gray-400">проиграл</span>
          <span className="font-medium text-discord-blue">{soundboardToast.soundName}</span>
        </div>
      )}
      {systemToast && (
        <div
          onClick={clearSystemToast}
          className={`fixed top-[calc(env(safe-area-inset-top)+14px)] left-1/2 -translate-x-1/2 z-[360] max-w-[92vw] px-4 py-2.5 rounded-xl border shadow-[0_12px_36px_rgba(0,0,0,0.65)] text-xs sm:text-sm font-medium cursor-pointer animate-popout-in ${
            systemToast.kind === 'error'
              ? 'bg-[#2a1517]/95 border-red-500/50 text-red-200'
              : 'bg-[#151822]/95 border-discord-blue/50 text-gray-100'
          }`}
        >
          {systemToast.message}
        </div>
      )}
      {activeReminderToast && (
        <div className="fixed bottom-20 md:bottom-6 right-3 left-3 md:left-auto md:w-[340px] z-[296] rounded-xl bg-[#18191e]/98 border border-amber-500/40 shadow-[0_16px_48px_rgba(0,0,0,0.75)] p-3.5 flex flex-col gap-2 animate-popout-in">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-amber-300">Напоминание • {activeReminderToast.authorName}</span>
            <button
              type="button"
              onClick={() => setActiveReminderToast(null)}
              className="text-discord-gray-400 hover:text-white cursor-pointer text-xs"
            >
              ✕
            </button>
          </div>
          <div className="text-xs text-gray-200 line-clamp-2 break-words">{activeReminderToast.preview || 'Сообщение'}</div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                const r = activeReminderToast;
                setActiveReminderToast(null);
                setMobileTab('home');
                setMobileNavOpen(false);
                if (r.serverId) {
                  setActiveServer(r.serverId);
                  setActiveChannel(r.channelId);
                } else {
                  setActiveDm(r.channelId);
                }
              }}
              className="px-3 py-1 rounded-md bg-discord-blue hover:bg-discord-blue-hover text-white text-xs font-semibold cursor-pointer"
            >
              Перейти
            </button>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}

export default App;
