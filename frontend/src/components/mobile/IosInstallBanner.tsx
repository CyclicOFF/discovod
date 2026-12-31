import { useState } from 'react';
import { PlusSquare, Share, X } from 'lucide-react';
import { isIosDevice, isStandalonePwa } from '../../lib/push';

const DISMISS_KEY = 'discovod_ios_install_dismissed';

export function IosInstallBanner() {
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });

  if (dismissed || !isIosDevice() || isStandalonePwa()) {
    return null;
  }

  const handleDismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // ignore
    }
  };

  return (
    <div className="md:hidden bg-[#1e1f22]/95 border-b border-white/[0.08] px-3 py-2 flex items-center gap-2.5 text-xs text-gray-200 flex-shrink-0 z-30">
      <div className="w-8 h-8 rounded-lg bg-discord-blue flex items-center justify-center text-white font-bold text-base flex-shrink-0 shadow">
        Д
      </div>
      <div className="flex-1 min-w-0 leading-snug">
        <div className="font-semibold text-white">Установите Дисковод на iPhone</div>
        <div className="text-[11px] text-discord-gray-400 flex items-center flex-wrap gap-x-1">
          <span>Нажмите</span>
          <Share className="w-3 h-3 text-[#00a8fc] inline" />
          <span className="text-gray-200">Поделиться</span>
          <span>→</span>
          <PlusSquare className="w-3 h-3 text-gray-200 inline" />
          <span className="text-gray-200">На экран «Домой»</span>
        </div>
      </div>
      <button
        type="button"
        onClick={handleDismiss}
        aria-label="Скрыть подсказку"
        className="p-1.5 rounded-full text-discord-gray-400 hover:text-white active:bg-white/10 cursor-pointer flex-shrink-0"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
