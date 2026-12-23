import { Phone, PhoneOff, Video } from 'lucide-react';
import { resolveAssetUrl } from '../../lib/api';
import { socketClient } from '../../lib/socket';
import { stopRingtone } from '../../lib/sound';
import { voiceManager } from '../../lib/webrtc';
import { useAppStore } from '../../store/useAppStore';

export function IncomingCallOverlay() {
  const { incomingCall, setIncomingCall, setActiveDm } = useAppStore();

  if (!incomingCall) return null;

  const avatarSrc = resolveAssetUrl(incomingCall.fromAvatarUrl);
  const label = incomingCall.isGroup && incomingCall.dmName ? incomingCall.dmName : incomingCall.fromName;

  const handleAccept = async () => {
    const call = incomingCall;
    stopRingtone();
    setIncomingCall(null);
    setActiveDm(call.dmId);
    await voiceManager.joinChannel(call.dmId);
    if (call.withVideo) {
      await voiceManager.toggleCamera();
    }
  };

  const handleDecline = () => {
    const call = incomingCall;
    stopRingtone();
    setIncomingCall(null);
    socketClient.declineCall(call.dmId);
  };

  return (
    <div className="fixed top-6 left-1/2 -translate-x-1/2 z-[295] w-[300px] bg-[#15161a] rounded-2xl border border-white/[0.1] shadow-[0_24px_64px_rgba(0,0,0,0.75)] p-5 flex flex-col items-center text-center animate-modal-in">
      <div className="relative mb-3">
        <div className="absolute inset-0 rounded-full bg-emerald-500/30 animate-ping" />
        <div className="relative w-16 h-16 rounded-full bg-discord-blue overflow-hidden flex items-center justify-center text-white text-2xl font-bold ring-2 ring-emerald-500">
          {avatarSrc ? (
            <img src={avatarSrc} alt={label} className="w-full h-full object-cover" />
          ) : (
            label.charAt(0).toUpperCase()
          )}
        </div>
      </div>

      <div className="text-base font-bold text-white truncate max-w-full">{label}</div>
      <div className="text-xs text-discord-gray-400 mt-0.5 mb-5 flex items-center gap-1.5">
        {incomingCall.withVideo ? <Video className="w-3.5 h-3.5 text-emerald-400" /> : <Phone className="w-3.5 h-3.5 text-emerald-400" />}
        <span>
          {incomingCall.isGroup
            ? incomingCall.withVideo ? 'Групповой видеозвонок' : 'Групповой звонок'
            : incomingCall.withVideo ? 'Входящий видеозвонок' : 'Входящий звонок'}
        </span>
      </div>

      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={handleDecline}
          title="Отклонить"
          className="w-12 h-12 rounded-full bg-red-500 hover:bg-red-600 active:scale-95 text-white flex items-center justify-center cursor-pointer transition-all shadow-lg"
        >
          <PhoneOff className="w-5 h-5" />
        </button>
        <button
          type="button"
          onClick={handleAccept}
          title="Принять"
          className="w-12 h-12 rounded-full bg-emerald-500 hover:bg-emerald-600 active:scale-95 text-white flex items-center justify-center cursor-pointer transition-all shadow-lg"
        >
          {incomingCall.withVideo ? <Video className="w-5 h-5" /> : <Phone className="w-5 h-5" />}
        </button>
      </div>
    </div>
  );
}
