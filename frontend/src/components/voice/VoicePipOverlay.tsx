import { Maximize2 } from 'lucide-react';
import { voiceManager } from '../../lib/webrtc';
import { useAppStore } from '../../store/useAppStore';
import { StreamVideo } from './VoiceRoomView';

export function VoicePipOverlay() {
  const {
    activeVoiceChannelId,
    activeChannelId,
    voiceStates,
    servers,
    users,
    currentUser,
    mediaVersion,
    setActiveServer,
    setActiveChannel
  } = useAppStore();

  if (!activeVoiceChannelId || activeChannelId === activeVoiceChannelId) return null;

  const participants = voiceStates[activeVoiceChannelId] || [];
  // Prefer screen sharer, then any user with active video stream
  const target = mediaVersion >= 0
    ? (participants.find((p) => p.screen && voiceManager.getVideoStreamForUser(p.userId)) ||
        participants.find((p) => voiceManager.getVideoStreamForUser(p.userId)))
    : undefined;

  if (!target) return null;
  const stream = voiceManager.getVideoStreamForUser(target.userId);
  if (!stream) return null;

  const user = users.find((u) => u.id === target.userId) || (currentUser?.id === target.userId ? currentUser : undefined);
  const server = servers.find((s) => s.channels.some((c) => c.id === activeVoiceChannelId));

  return (
    <div
      onClick={() => {
        if (server) setActiveServer(server.id);
        setActiveChannel(activeVoiceChannelId);
      }}
      className="fixed bottom-4 right-4 z-[140] w-[280px] aspect-video rounded-lg overflow-hidden bg-black border border-discord-gray-700 shadow-2xl cursor-pointer group"
    >
      <StreamVideo stream={stream} muted={target.userId === currentUser?.id} />
      <div className="absolute inset-x-0 bottom-0 px-2.5 py-1.5 bg-gradient-to-t from-black/85 to-transparent flex items-center justify-between text-xs text-white">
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
