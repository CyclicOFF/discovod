import { useEffect, useState } from 'react';
import { Bell, Keyboard, X } from 'lucide-react';
import { requestNotificationPermission } from '../../lib/sound';
import { useAppStore } from '../../store/useAppStore';

const SHORTCUTS = [
  { keys: ['Ctrl', 'K'], desc: 'Быстрый переход к серверу, каналу или ЛС' },
  { keys: ['Ctrl', 'Shift', 'M'], desc: 'Включить / выключить микрофон' },
  { keys: ['Ctrl', 'Shift', 'D'], desc: 'Включить / выключить звук' },
  { keys: ['↑'], desc: 'Редактировать своё последнее сообщение (в пустом поле)' },
  { keys: ['Tab'], desc: 'Автодополнение @упоминания' },
  { keys: ['Esc'], desc: 'Закрыть окно или отменить ответ / редактирование' }
];

export function ShortcutsModal() {
  const { isHelpModalOpen, setHelpModalOpen } = useAppStore();
  const [notifPerm, setNotifPerm] = useState<NotificationPermission | 'unsupported'>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
  });

  useEffect(() => {
    if (!isHelpModalOpen) return;
    if (typeof window !== 'undefined' && 'Notification' in window) {
      setNotifPerm(Notification.permission);
    }
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setHelpModalOpen(false);
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [isHelpModalOpen, setHelpModalOpen]);

  if (!isHelpModalOpen) return null;

  const handleEnableNotifications = async () => {
    const result = await requestNotificationPermission();
    setNotifPerm(result);
  };

  return (
    <div
      className="fixed inset-0 z-[290] flex items-center justify-center p-4 bg-black/70 backdrop-blur-[2px] animate-backdrop-in"
      onClick={() => setHelpModalOpen(false)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[460px] bg-[#222328] rounded-xl shadow-[0_24px_64px_rgba(0,0,0,0.7)] border border-white/[0.08] overflow-hidden animate-modal-in"
      >
        <div className="px-5 py-4 border-b border-white/[0.06] flex items-center justify-between">
          <div className="flex items-center gap-2.5 text-white font-bold text-base">
            <Keyboard className="w-5 h-5 text-discord-blue" />
            <span>Горячие клавиши и уведомления</span>
          </div>
          <button
            type="button"
            onClick={() => setHelpModalOpen(false)}
            className="text-discord-gray-400 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 flex flex-col gap-2.5">
          {SHORTCUTS.map((s) => (
            <div key={s.desc} className="flex items-center justify-between gap-3 py-1">
              <span className="text-sm text-discord-gray-300">{s.desc}</span>
              <div className="flex items-center gap-1 flex-shrink-0">
                {s.keys.map((k) => (
                  <kbd
                    key={k}
                    className="px-2 py-0.5 rounded bg-[#15161a] border border-white/[0.1] text-xs font-semibold text-gray-100"
                  >
                    {k}
                  </kbd>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="px-5 py-4 bg-[#1a1b1f] border-t border-white/[0.06] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Bell className="w-4 h-4 text-discord-gray-300 flex-shrink-0" />
            <div className="min-w-0">
              <div className="text-sm font-medium text-gray-100">Системные уведомления</div>
              <div className="text-xs text-discord-gray-400 truncate">
                {notifPerm === 'granted'
                  ? 'Включены (приходят, когда вкладка свёрнута)'
                  : notifPerm === 'denied'
                    ? 'Заблокированы в настройках браузера'
                    : notifPerm === 'unsupported'
                      ? 'Не поддерживаются этим браузером'
                      : 'Пока отключены'}
              </div>
            </div>
          </div>
          {notifPerm === 'default' && (
            <button
              type="button"
              onClick={handleEnableNotifications}
              className="px-3 py-1.5 rounded-md bg-discord-blue hover:bg-discord-blue-hover text-white text-xs font-semibold cursor-pointer flex-shrink-0 transition-colors active:scale-95"
            >
              Включить
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
