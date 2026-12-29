import { useEffect } from 'react';
import { ServersSidebar } from './components/layout/ServersSidebar';
import { ChannelsSidebar } from './components/layout/ChannelsSidebar';
import { ChatArea } from './components/layout/ChatArea';
import { MembersSidebar } from './components/layout/MembersSidebar';
import { UserSettingsModal } from './components/modals/UserSettingsModal';
import { UserProfileModal } from './components/modals/UserProfileModal';
import { UserProfilePopout } from './components/modals/UserProfilePopout';
import { CreateServerModal } from './components/modals/CreateServerModal';
import { ServerSettingsModal } from './components/modals/ServerSettingsModal';
import { QuickSwitcherModal } from './components/modals/QuickSwitcherModal';
import { ShortcutsModal } from './components/modals/ShortcutsModal';
import { IncomingCallOverlay } from './components/voice/IncomingCallOverlay';
import { VoicePipOverlay } from './components/voice/VoicePipOverlay';
import { AuthScreen } from './components/auth/AuthScreen';
import { socketClient } from './lib/socket';
import { voiceManager } from './lib/webrtc';
import { useAppStore } from './store/useAppStore';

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
    soundboardToast
  } = useAppStore();

  useEffect(() => {
    initAuth();
  }, [initAuth]);

  useEffect(() => {
    if (!currentUser) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyK') {
        e.preventDefault();
        setQuickSwitcherOpen(!isQuickSwitcherOpen);
      } else if (e.ctrlKey && e.shiftKey && e.code === 'KeyM') {
        e.preventDefault();
        toggleMute();
        setTimeout(() => voiceManager.syncMuteDeafen(), 0);
      } else if (e.ctrlKey && e.shiftKey && e.code === 'KeyD') {
        e.preventDefault();
        toggleDeafen();
        setTimeout(() => voiceManager.syncMuteDeafen(), 0);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentUser, toggleMute, toggleDeafen, isQuickSwitcherOpen, setQuickSwitcherOpen]);

  useEffect(() => {
    if (token && currentUser) {
      socketClient.connect(token);
      return () => {
        socketClient.disconnect();
      };
    }
    socketClient.disconnect();
  }, [token, currentUser]);

  if (authLoading) {
    return (
      <div className="flex flex-col items-center justify-center h-[100dvh] w-full bg-discord-gray-600 text-gray-200 select-none">
        <div className="w-16 h-16 rounded-[20px] bg-discord-blue flex items-center justify-center text-white font-bold text-3xl animate-pulse mb-4 shadow-lg">
          Д
        </div>
        <div className="text-sm font-medium text-[#b5bac1]">Загрузка Дисковода...</div>
      </div>
    );
  }

  if (!currentUser) {
    return <AuthScreen />;
  }

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-discord-gray-600 text-gray-100 font-sans relative">
      {/* Mobile Left Drawer Backdrop */}
      {mobileNavOpen && (
        <div
          onClick={() => setMobileNavOpen(false)}
          className="fixed inset-0 z-[130] bg-black/60 backdrop-blur-[1px] md:hidden animate-backdrop-in"
        />
      )}

      {/* Left Navigation (static on md+, slide-out drawer on mobile) */}
      <div
        className={`fixed inset-y-0 left-0 z-[140] flex transition-transform duration-200 ease-out md:static md:translate-x-0 md:z-auto flex-shrink-0 ${
          mobileNavOpen ? 'translate-x-0 shadow-[0_0_40px_rgba(0,0,0,0.75)]' : '-translate-x-full'
        }`}
      >
        <ServersSidebar />
        <ChannelsSidebar />
      </div>

      <ChatArea />
      <MembersSidebar />

      {/* Modals and Overlays */}
      <UserSettingsModal />
      <UserProfilePopout />
      <UserProfileModal />
      <CreateServerModal />
      <ServerSettingsModal />
      <QuickSwitcherModal />
      <ShortcutsModal />
      <IncomingCallOverlay />
      <VoicePipOverlay />
      {soundboardToast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[295] px-4 py-2 rounded-full bg-[#15161a]/95 border border-white/[0.1] shadow-[0_12px_36px_rgba(0,0,0,0.65)] flex items-center gap-2 text-sm text-gray-100 pointer-events-none animate-popout-in">
          <span className="text-base leading-none">{soundboardToast.emoji}</span>
          <span className="font-semibold text-white">{soundboardToast.playedByName}</span>
          <span className="text-discord-gray-400">проиграл</span>
          <span className="font-medium text-discord-blue">{soundboardToast.soundName}</span>
        </div>
      )}
    </div>
  );
}

export default App;
