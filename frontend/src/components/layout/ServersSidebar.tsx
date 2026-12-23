import { useState } from 'react';
import { createPortal } from 'react-dom';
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

interface TooltipState {
  label: string;
  rect: DOMRect;
}

function SidebarTooltip({ tooltip }: { tooltip: TooltipState | null }) {
  if (!tooltip) return null;
  const top = tooltip.rect.top + tooltip.rect.height / 2;
  const left = tooltip.rect.right + 12;

  return createPortal(
    <div
      className="fixed z-[300] pointer-events-none px-3 py-1.5 rounded-md bg-[#0e0f12] text-gray-100 text-sm font-semibold shadow-[0_8px_24px_rgba(0,0,0,0.55)] border border-white/[0.08] whitespace-nowrap animate-tooltip-in"
      style={{ top, left }}
    >
      <span
        aria-hidden="true"
        className="absolute -left-[5px] top-1/2 -translate-y-1/2 w-2.5 h-2.5 rotate-45 bg-[#0e0f12] border-l border-b border-white/[0.08]"
      />
      <span className="relative">{tooltip.label}</span>
    </div>,
    document.body
  );
}

interface ServerIconProps {
  id: string;
  name: string;
  iconUrl?: string | null;
  isHome?: boolean;
  hasUnread?: boolean;
  mentions?: number;
  onHover: (tooltip: TooltipState | null) => void;
}

function ServerIcon({ id, name, iconUrl, isHome, hasUnread, mentions = 0, onHover }: ServerIconProps) {
  const { activeServerId, setActiveServer } = useAppStore();
  const isActive = activeServerId === id;
  const resolved = resolveAssetUrl(iconUrl);

  return (
    <div className="relative flex items-center justify-center w-full group mb-2">
      {/* Pill Indicator (left side) */}
      <div
        className={cn(
          'absolute left-0 w-1 bg-white rounded-r-full transition-all duration-200 ease-out origin-left',
          isActive
            ? 'h-[36px] opacity-100 scale-y-100'
            : hasUnread
              ? 'h-[8px] opacity-100 group-hover:h-[20px]'
              : 'h-[16px] opacity-0 scale-y-0 group-hover:opacity-100 group-hover:scale-y-100'
        )}
      />

      {/* Icon Shape (always squircle rounded-[16px]) */}
      <button
        type="button"
        aria-label={name}
        onClick={() => setActiveServer(id)}
        onMouseEnter={(e) => onHover({ label: name, rect: e.currentTarget.getBoundingClientRect() })}
        onMouseLeave={() => onHover(null)}
        onFocus={(e) => onHover({ label: name, rect: e.currentTarget.getBoundingClientRect() })}
        onBlur={() => onHover(null)}
        className={cn(
          'w-12 h-12 rounded-[16px] flex items-center justify-center transition-all duration-150 cursor-pointer overflow-hidden text-lg font-semibold select-none active:translate-y-[1px] focus:outline-none focus-visible:ring-2 focus-visible:ring-discord-blue/80',
          isActive
            ? 'bg-discord-blue text-white shadow-[0_6px_16px_rgba(88,101,242,0.35)]'
            : 'bg-discord-gray-600 text-gray-100 hover:bg-discord-blue hover:text-white border border-white/[0.04] hover:border-transparent'
        )}
      >
        {resolved ? (
          <img src={resolved} alt={name} className="w-full h-full object-cover" />
        ) : (
          <span>{isHome ? 'D' : name.charAt(0).toUpperCase()}</span>
        )}
      </button>

      {mentions > 0 && (
        <div className="absolute -bottom-0.5 right-2 min-w-[18px] h-[18px] px-1 rounded-full bg-[#f23f43] border-2 border-discord-gray-800 text-[10px] font-bold text-white flex items-center justify-center pointer-events-none tabular-nums">
          {mentions > 99 ? '99+' : mentions}
        </div>
      )}
    </div>
  );
}

export function ServersSidebar() {
  const { servers, dms, setCreateServerOpen, messagesByChannel, readStates, currentUser, activeChannelId } = useAppStore();
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);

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
    <div className="w-[72px] bg-discord-gray-800 border-r border-white/[0.04] flex flex-col items-center py-3 flex-shrink-0 overflow-y-auto scrollbar-none">
      <ServerIcon
        id="home"
        name="Главная"
        isHome={true}
        hasUnread={homeUnread}
        mentions={homeMentions}
        onHover={setTooltip}
      />

      <div className="w-8 h-[2px] bg-white/[0.08] rounded-full mb-2" />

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
            onHover={setTooltip}
          />
        );
      })}

      <button
        type="button"
        aria-label="Добавить или присоединиться к серверу"
        onClick={() => setCreateServerOpen(true)}
        onMouseEnter={(e) => setTooltip({ label: 'Добавить сервер', rect: e.currentTarget.getBoundingClientRect() })}
        onMouseLeave={() => setTooltip(null)}
        onFocus={(e) => setTooltip({ label: 'Добавить сервер', rect: e.currentTarget.getBoundingClientRect() })}
        onBlur={() => setTooltip(null)}
        className="w-12 h-12 mt-1 bg-discord-gray-600 rounded-[16px] border border-white/[0.05] hover:border-transparent hover:bg-emerald-600 text-emerald-400 hover:text-white transition-all duration-150 active:translate-y-[1px] cursor-pointer flex items-center justify-center flex-shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70"
      >
        <span className="text-2xl leading-none font-light">+</span>
      </button>

      <SidebarTooltip tooltip={tooltip} />
    </div>
  );
}
