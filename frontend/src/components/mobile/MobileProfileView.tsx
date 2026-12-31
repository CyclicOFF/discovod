import { useEffect, useState } from 'react';
import { ArrowLeft, Bell, BellOff, LogOut, Pencil, Settings } from 'lucide-react';
import { api, resolveAssetUrl } from '../../lib/api';
import type { UserStatus } from '../../lib/api';
import { disableWebPush, enableWebPush, getCurrentPushSubscription } from '../../lib/push';
import { socketClient } from '../../lib/socket';
import { cn } from '../../lib/utils';
import { useAppStore } from '../../store/useAppStore';
import { STATUS_LABELS, StatusBadge } from '../common/StatusBadge';
import { StyledDisplayName } from '../common/StyledDisplayName';

const STATUS_OPTIONS: Array<Exclude<UserStatus, 'offline'>> = ['online', 'idle', 'dnd', 'invisible'];

export function MobileProfileView() {
  const { currentUser, setCurrentUser, openSettingsTab, logout, setMobileTab, setMobileNavOpen } = useAppStore();
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushMsg, setPushMsg] = useState<string | null>(null);

  useEffect(() => {
    getCurrentPushSubscription().then((sub) => setPushSubscribed(Boolean(sub)));
  }, []);

  if (!currentUser) return null;

  const avatarSrc = resolveAssetUrl(currentUser.avatarUrl);
  const bannerSrc = resolveAssetUrl(currentUser.bannerUrl);
  const bannerColor = currentUser.bannerColor || '#5865F2';

  const handleStatusChange = async (status: Exclude<UserStatus, 'offline'>) => {
    try {
      const res = await api.updateProfile({ status });
      setCurrentUser(res.user);
      socketClient.setStatus(status);
    } catch {
      // ignore
    }
  };

  const handleTogglePush = async () => {
    setPushBusy(true);
    setPushMsg(null);
    if (pushSubscribed) {
      await disableWebPush();
      setPushSubscribed(false);
      setPushMsg('Push-уведомления отключены.');
    } else {
      const res = await enableWebPush();
      if (res.ok) {
        setPushSubscribed(true);
        setPushMsg('Push-уведомления включены!');
      } else {
        setPushMsg(res.error || 'Не удалось включить уведомления.');
      }
    }
    setPushBusy(false);
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-[var(--bg-primary)] overflow-y-auto pb-safe">
      {/* Banner extends seamlessly under iOS status bar */}
      <div
        className="h-[calc(8.5rem+env(safe-area-inset-top,0px))] relative flex-shrink-0"
        style={{ backgroundColor: bannerColor }}
      >
        {bannerSrc && <img src={bannerSrc} alt="Banner" className="w-full h-full object-cover" />}
        <button
          type="button"
          onClick={() => {
            setMobileTab('home');
            setMobileNavOpen(true);
          }}
          aria-label="Назад"
          className="absolute top-[calc(env(safe-area-inset-top,0px)+10px)] left-3 w-9 h-9 rounded-full bg-black/50 text-white flex items-center justify-center cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <button
          type="button"
          onClick={() => openSettingsTab('account')}
          aria-label="Настройки"
          className="absolute top-[calc(env(safe-area-inset-top,0px)+10px)] right-3 w-9 h-9 rounded-full bg-black/50 text-white flex items-center justify-center cursor-pointer"
        >
          <Settings className="w-5 h-5" />
        </button>

        <div className="absolute -bottom-11 left-4 w-[88px] h-[88px] rounded-full border-[6px] border-[var(--bg-primary)] bg-discord-blue flex items-center justify-center text-3xl font-bold text-white overflow-visible">
          {avatarSrc ? (
            <img src={avatarSrc} alt={currentUser.displayName} className="w-full h-full object-cover rounded-full" />
          ) : (
            currentUser.displayName.charAt(0).toUpperCase()
          )}
          <StatusBadge
            status={currentUser.status}
            size={22}
            cutoutColor="var(--bg-primary)"
            className="absolute -bottom-0.5 -right-0.5"
          />
        </div>
      </div>

      <div className="pt-14 px-4 pb-6 flex flex-col gap-4">
        <div>
          <StyledDisplayName
            name={currentUser.displayName}
            effect={currentUser.nameEffect}
            primaryColor={currentUser.nameColorPrimary}
            secondaryColor={currentUser.nameColorSecondary}
            className="text-xl font-extrabold text-white"
          />
          <div className="text-sm text-discord-gray-400">@{currentUser.username}</div>
          {currentUser.customStatus && (
            <div className="mt-1.5 text-sm text-gray-200">{currentUser.customStatus}</div>
          )}
        </div>

        <button
          type="button"
          onClick={() => openSettingsTab('profiles')}
          className="w-full py-2.5 rounded-xl bg-discord-blue text-white text-sm font-semibold flex items-center justify-center gap-2 active:opacity-90 cursor-pointer"
        >
          <Pencil className="w-4 h-4" />
          Редактировать профиль
        </button>

        {/* Push Notifications Quick Card */}
        <div className="bg-[#232428] border border-white/[0.06] rounded-xl p-3.5 flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              {pushSubscribed ? (
                <Bell className="w-5 h-5 text-emerald-400 flex-shrink-0" />
              ) : (
                <BellOff className="w-5 h-5 text-discord-gray-400 flex-shrink-0" />
              )}
              <div className="min-w-0">
                <div className="text-sm font-semibold text-white">Push-уведомления</div>
                <div className="text-xs text-discord-gray-400">
                  {pushSubscribed ? 'Включены для этого устройства' : 'Получайте ЛС, @упоминания и звонки'}
                </div>
              </div>
            </div>
            <button
              type="button"
              disabled={pushBusy}
              onClick={handleTogglePush}
              className={cn(
                'px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer flex-shrink-0 disabled:opacity-60',
                pushSubscribed ? 'bg-white/10 text-gray-200' : 'bg-emerald-600 text-white'
              )}
            >
              {pushBusy ? '...' : pushSubscribed ? 'Выключить' : 'Включить'}
            </button>
          </div>
          {pushMsg && <div className="text-xs text-[#99a5ff]">{pushMsg}</div>}
        </div>

        {/* Status Selector */}
        <div className="bg-[#232428] border border-white/[0.06] rounded-xl p-2 flex flex-col gap-0.5">
          <div className="px-2.5 py-1.5 text-[11px] font-bold uppercase text-discord-gray-400">Статус</div>
          {STATUS_OPTIONS.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => handleStatusChange(st)}
              className={cn(
                'flex items-center gap-3 px-2.5 py-2.5 rounded-lg text-sm cursor-pointer',
                currentUser.status === st ? 'bg-discord-blue/25 text-white font-semibold' : 'text-gray-300'
              )}
            >
              <StatusBadge status={st} size={14} cutoutColor="#232428" />
              <span>{STATUS_LABELS[st]}</span>
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => openSettingsTab('account')}
          className="w-full py-3 rounded-xl bg-[#232428] border border-white/[0.06] text-gray-200 text-sm font-medium flex items-center justify-center gap-2 cursor-pointer"
        >
          <Settings className="w-4 h-4" />
          Все настройки
        </button>

        <button
          type="button"
          onClick={logout}
          className="w-full py-3 rounded-xl bg-red-500/15 border border-red-500/30 text-red-400 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          Выйти из аккаунта
        </button>
      </div>
    </div>
  );
}
