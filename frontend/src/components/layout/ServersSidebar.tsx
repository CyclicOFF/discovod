import { useAppStore } from '../../store/useAppStore';
import type { Message } from '../../store/useAppStore';
import { resolveAssetUrl } from '../../lib/api';
import { cn } from '../../lib/utils';

function getChannelStats(
  msgs: Message[],
  lastReadAt: number,
  currentUserId?: string,
  currentUsername?: string
): { hasUnread: boolean; mentions: number } {
  let hasUnread = false;
  let mentions = 0;
  const userRegex = currentUsername
    ? new RegExp(`@${currentUsername.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![a-zA-Z0-9_.-])`, 'i')
    : null;

  for (const m of msgs) {
    if (m.type === 'divider') continue;
    const ts = m.createdAt || 0;
    if (ts <= lastReadAt) continue;
    if (m.authorId && currentUserId && m.authorId === currentUserId) continue;

    hasUnread = true;
    const text = m.content || '';
    if (text.toLowerCase().includes('@everyone') || (userRegex && userRegex.test(text))) {
      mentions++;
    }
  }
  return { hasUnread, mentions };
}

interface ServerIconProps {
  id: string;
  name: string;
  iconUrl?: string | null;
  isHome?: boolean;
  hasUnread?: boolean;
  mentions?: number;
}

function ServerIcon({ id, name, iconUrl, isHome, hasUnread, mentions = 0 }: ServerIconProps) {
  const { activeServerId, setActiveServer } = useAppStore();
  const isActive = activeServerId === id;
  const resolved = resolveAssetUrl(iconUrl);

  return (
    <div className="relative flex items-center justify-center w-full group mb-2" title={name}>
      {/* Pill Indicator (left side) */}
      <div
        className={cn(
          'absolute left-0 w-1 bg-white rounded-r-md transition-all duration-300 origin-left',
          isActive
            ? 'h-[40px] opacity-100'
            : hasUnread
              ? 'h-[8px] opacity-100 group-hover:h-[20px]'
              : 'h-[20px] opacity-0 scale-0 group-hover:opacity-100 group-hover:scale-100'
        )}
      ></div>

      {/* Icon Shape (always squircle rounded-[16px]) */}
      <div
        onClick={() => setActiveServer(id)}
        className={cn(
          'w-12 h-12 rounded-[16px] flex items-center justify-center transition-all duration-300 cursor-pointer overflow-hidden text-lg font-medium select-none',
          isActive
            ? 'bg-discord-blue text-white'
            : 'bg-discord-gray-600 text-gray-100 group-hover:bg-discord-blue group-hover:text-white'
        )}
      >
        {resolved ? (
          <img src={resolved} alt={name} className="w-full h-full object-cover" />
        ) : (
          <span>{isHome ? 'D' : name.charAt(0).toUpperCase()}</span>
        )}
      </div>

      {mentions > 0 && (
        <div className="absolute -bottom-0.5 right-2 min-w-[18px] h-[18px] px-1 rounded-full bg-[#f23f43] border-2 border-discord-gray-800 text-[10px] font-bold text-white flex items-center justify-center pointer-events-none">
          {mentions > 99 ? '99+' : mentions}
        </div>
      )}
    </div>
  );
}

export function ServersSidebar() {
  const { servers, dms, setCreateServerOpen, messagesByChannel, readStates, currentUser, activeChannelId } = useAppStore();

  let homeUnread = false;
  let homeMentions = 0;
  for (const dm of dms) {
    if (dm.id === activeChannelId) continue;
    const stats = getChannelStats(
      messagesByChannel[dm.id] || [],
      readStates[dm.id] || 0,
      currentUser?.id,
      currentUser?.username
    );
    if (stats.hasUnread) homeUnread = true;
    homeMentions += stats.mentions;
  }

  return (
    <div className="w-[72px] bg-discord-gray-800 flex flex-col items-center py-3 flex-shrink-0 overflow-y-auto scrollbar-thin">
      <ServerIcon id="home" name="Главная" isHome={true} hasUnread={homeUnread} mentions={homeMentions} />

      <div className="w-8 h-[2px] bg-discord-gray-700 rounded-lg mb-2"></div>

      {servers.map((srv) => {
        let hasUnread = false;
        let mentions = 0;
        for (const ch of srv.channels) {
          if (ch.type !== 'text' || ch.id === activeChannelId) continue;
          const stats = getChannelStats(
            messagesByChannel[ch.id] || [],
            readStates[ch.id] || 0,
            currentUser?.id,
            currentUser?.username
          );
          if (stats.hasUnread) hasUnread = true;
          mentions += stats.mentions;
        }
        return (
          <ServerIcon
            key={srv.id}
            id={srv.id}
            name={srv.name}
            iconUrl={srv.iconUrl}
            hasUnread={hasUnread}
            mentions={mentions}
          />
        );
      })}

      <button
        type="button"
        onClick={() => setCreateServerOpen(true)}
        title="Добавить или присоединиться к серверу"
        className="w-12 h-12 mt-2 bg-discord-gray-600 rounded-[16px] hover:bg-green-500 text-green-500 hover:text-white transition-all duration-300 cursor-pointer flex items-center justify-center flex-shrink-0"
      >
        <span className="text-2xl leading-none font-light">+</span>
      </button>
    </div>
  );
}
