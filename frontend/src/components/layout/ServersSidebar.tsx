import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Folder, FolderPlus, Pencil, Trash2, X } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import type { Message, ServerFolder } from '../../store/useAppStore';
import { resolveAssetUrl } from '../../lib/api';
import type { ServerFull } from '../../lib/api';
import { cn } from '../../lib/utils';

const FOLDER_COLORS = ['#5865F2', '#23a559', '#f0b232', '#f23f43', '#eb459e', '#38bdf8', '#c084fc'];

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
      className="hidden md:block fixed z-[300] pointer-events-none px-3 py-1.5 rounded-md bg-[var(--bg-floating)] text-[var(--text-header)] text-sm font-semibold shadow-[0_8px_24px_rgba(0,0,0,0.55)] border border-[var(--border-subtle)] whitespace-nowrap animate-tooltip-in"
      style={{ top, left }}
    >
      <span
        aria-hidden="true"
        className="absolute -left-[5px] top-1/2 -translate-y-1/2 w-2.5 h-2.5 rotate-45 bg-[var(--bg-floating)] border-l border-b border-[var(--border-subtle)]"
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
  draggable?: boolean;
  isDragOver?: boolean;
  onDragStart?: (e: React.DragEvent) => void;
  onDragOver?: (e: React.DragEvent) => void;
  onDragLeave?: () => void;
  onDrop?: (e: React.DragEvent) => void;
  onHover: (tooltip: TooltipState | null) => void;
  onContextMenu?: (e: React.MouseEvent<HTMLButtonElement>) => void;
}

function ServerIcon({
  id,
  name,
  iconUrl,
  isHome,
  hasUnread,
  mentions = 0,
  draggable,
  isDragOver,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
  onHover,
  onContextMenu
}: ServerIconProps) {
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
        draggable={draggable}
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        onClick={() => setActiveServer(id)}
        onContextMenu={onContextMenu}
        onMouseEnter={(e) => onHover({ label: name, rect: e.currentTarget.getBoundingClientRect() })}
        onMouseLeave={() => onHover(null)}
        onFocus={(e) => onHover({ label: name, rect: e.currentTarget.getBoundingClientRect() })}
        onBlur={() => onHover(null)}
        className={cn(
          'w-12 h-12 rounded-[16px] flex items-center justify-center transition-all duration-150 cursor-pointer overflow-hidden text-lg font-semibold select-none active:translate-y-[1px] focus:outline-none focus-visible:ring-2 focus-visible:ring-discord-blue/80',
          isActive
            ? 'bg-discord-blue text-white shadow-[0_4px_14px_rgba(88,101,242,0.35)]'
            : 'bg-[var(--bg-primary)] text-[var(--text-header)] hover:bg-discord-blue hover:text-white',
          isDragOver && 'ring-2 ring-emerald-400 scale-105'
        )}
      >
        {resolved ? (
          <img src={resolved} alt={name} className="w-full h-full object-cover" />
        ) : (
          <span>{isHome ? 'D' : name.charAt(0).toUpperCase()}</span>
        )}
      </button>

      {mentions > 0 && (
        <div className="absolute -bottom-0.5 right-2 min-w-[18px] h-[18px] px-1 rounded-full bg-[#f23f43] border-2 border-[var(--bg-tertiary)] text-[10px] font-bold text-white flex items-center justify-center pointer-events-none tabular-nums">
          {mentions > 99 ? '99+' : mentions}
        </div>
      )}
    </div>
  );
}

export function ServersSidebar() {
  const {
    servers,
    dms,
    setCreateServerOpen,
    messagesByChannel,
    readStates,
    currentUser,
    activeChannelId,
    activeServerId,
    serverFolders,
    createServerFolder,
    addServerToFolder,
    removeServerFromFolder,
    toggleServerFolder,
    updateServerFolder,
    deleteServerFolder
  } = useAppStore();

  const [tooltip, setTooltip] = useState<TooltipState | null>(null);
  const [dragServerId, setDragServerId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [ctxMenu, setCtxMenu] = useState<{
    x: number;
    y: number;
    serverId?: string;
    folder?: ServerFolder;
  } | null>(null);
  const [editingFolder, setEditingFolder] = useState<{ id: string; name: string; color: string } | null>(null);

  useEffect(() => {
    if (!ctxMenu) return;
    const close = () => setCtxMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('click', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [ctxMenu]);

  const computeServerStats = (server: ServerFull) => {
    let srvUnread = false;
    let srvMentions = 0;
    for (const ch of server.channels) {
      if (ch.type !== 'text' || ch.id === activeChannelId) continue;
      const stats = getChannelStats(
        messagesByChannel[ch.id] || [],
        readStates[ch.id] || 0,
        currentUser?.id,
        currentUser?.username
      );
      if (stats.hasUnread) srvUnread = true;
      srvMentions += stats.mentions;
    }
    return { srvUnread, srvMentions };
  };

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

  const serversById = new Map(servers.map((s) => [s.id, s]));
  const folderedServerIds = new Set(serverFolders.flatMap((f) => f.serverIds));
  const ungroupedServers = servers.filter((s) => !folderedServerIds.has(s.id));

  const openServerCtx = (e: React.MouseEvent, serverId: string) => {
    e.preventDefault();
    e.stopPropagation();
    setTooltip(null);
    setCtxMenu({
      x: Math.min(e.clientX, window.innerWidth - 220),
      y: Math.min(e.clientY, window.innerHeight - 220),
      serverId
    });
  };

  const openFolderCtx = (e: React.MouseEvent, folder: ServerFolder) => {
    e.preventDefault();
    e.stopPropagation();
    setTooltip(null);
    setCtxMenu({
      x: Math.min(e.clientX, window.innerWidth - 220),
      y: Math.min(e.clientY, window.innerHeight - 160),
      folder
    });
  };

  return (
    <div className="w-[72px] bg-[var(--bg-tertiary)] flex flex-col items-center py-3 flex-shrink-0 overflow-y-auto scrollbar-none">
      {/* Home / Direct Messages Button */}
      <ServerIcon
        id="home"
        name="Личные сообщения"
        isHome
        hasUnread={homeUnread}
        mentions={homeMentions}
        onHover={setTooltip}
      />

      <div className="w-8 h-[2px] bg-[var(--border-subtle)] rounded-full my-1.5 mb-2.5 flex-shrink-0" />

      {/* Server Folders */}
      {serverFolders.map((folder) => {
        const folderServers = folder.serverIds
          .map((id) => serversById.get(id))
          .filter((s): s is ServerFull => Boolean(s));
        if (folderServers.length === 0) return null;

        let folderUnread = false;
        let folderMentions = 0;
        let folderHasActive = false;
        for (const s of folderServers) {
          if (s.id === activeServerId) folderHasActive = true;
          const st = computeServerStats(s);
          if (st.srvUnread) folderUnread = true;
          folderMentions += st.srvMentions;
        }

        if (folder.collapsed) {
          return (
            <div key={folder.id} className="relative flex items-center justify-center w-full group mb-2">
              <div
                className={cn(
                  'absolute left-0 w-1 bg-white rounded-r-full transition-all duration-200 ease-out origin-left',
                  folderHasActive
                    ? 'h-[36px] opacity-100'
                    : folderUnread
                      ? 'h-[8px] opacity-100 group-hover:h-[20px]'
                      : 'h-[16px] opacity-0 scale-y-0 group-hover:opacity-100 group-hover:scale-y-100'
                )}
              />
              <button
                type="button"
                onClick={() => toggleServerFolder(folder.id)}
                onContextMenu={(e) => openFolderCtx(e, folder)}
                onDragOver={(e) => {
                  if (!dragServerId) return;
                  e.preventDefault();
                  setDragOverId(`folder:${folder.id}`);
                }}
                onDragLeave={() => {
                  if (dragOverId === `folder:${folder.id}`) setDragOverId(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragServerId && !folder.serverIds.includes(dragServerId)) {
                    addServerToFolder(folder.id, dragServerId);
                  }
                  setDragServerId(null);
                  setDragOverId(null);
                }}
                onMouseEnter={(e) => setTooltip({ label: folder.name, rect: e.currentTarget.getBoundingClientRect() })}
                onMouseLeave={() => setTooltip(null)}
                style={{ backgroundColor: `${folder.color}33` }}
                className={cn(
                  'w-12 h-12 rounded-[16px] p-1.5 grid grid-cols-2 gap-1 cursor-pointer border border-white/[0.08] hover:border-white/25 transition-all',
                  dragOverId === `folder:${folder.id}` && 'ring-2 ring-emerald-400 scale-105'
                )}
              >
                {folderServers.slice(0, 4).map((s) => {
                  const icon = resolveAssetUrl(s.iconUrl);
                  return (
                    <div
                      key={s.id}
                      className="w-full h-full rounded-[4px] bg-[var(--bg-primary)] overflow-hidden flex items-center justify-center text-[9px] font-bold text-white"
                    >
                      {icon ? <img src={icon} alt={s.name} className="w-full h-full object-cover" /> : s.name.charAt(0).toUpperCase()}
                    </div>
                  );
                })}
              </button>
              {folderMentions > 0 && (
                <div className="absolute -bottom-0.5 right-2 min-w-[18px] h-[18px] px-1 rounded-full bg-[#f23f43] border-2 border-[var(--bg-tertiary)] text-[10px] font-bold text-white flex items-center justify-center pointer-events-none tabular-nums">
                  {folderMentions > 99 ? '99+' : folderMentions}
                </div>
              )}
            </div>
          );
        }

        return (
          <div
            key={folder.id}
            style={{ backgroundColor: `${folder.color}22` }}
            onDragOver={(e) => {
              if (!dragServerId) return;
              e.preventDefault();
              setDragOverId(`folder:${folder.id}`);
            }}
            onDragLeave={() => {
              if (dragOverId === `folder:${folder.id}`) setDragOverId(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (dragServerId && !folder.serverIds.includes(dragServerId)) {
                addServerToFolder(folder.id, dragServerId);
              }
              setDragServerId(null);
              setDragOverId(null);
            }}
            className={cn(
              'w-14 rounded-[18px] py-1.5 mb-2 flex flex-col items-center border border-white/[0.06] transition-all',
              dragOverId === `folder:${folder.id}` && 'ring-2 ring-emerald-400'
            )}
          >
            <button
              type="button"
              onClick={() => toggleServerFolder(folder.id)}
              onContextMenu={(e) => openFolderCtx(e, folder)}
              onMouseEnter={(e) => setTooltip({ label: `${folder.name} (свернуть)`, rect: e.currentTarget.getBoundingClientRect() })}
              onMouseLeave={() => setTooltip(null)}
              style={{ color: folder.color }}
              className="w-10 h-7 rounded-lg hover:bg-white/[0.08] flex items-center justify-center cursor-pointer mb-1.5 transition-colors"
            >
              <Folder className="w-4 h-4" />
            </button>
            {folderServers.map((server) => {
              const { srvUnread, srvMentions } = computeServerStats(server);
              return (
                <ServerIcon
                  key={server.id}
                  id={server.id}
                  name={server.name}
                  iconUrl={server.iconUrl}
                  hasUnread={srvUnread}
                  mentions={srvMentions}
                  draggable
                  onDragStart={() => {
                    setTooltip(null);
                    setDragServerId(server.id);
                  }}
                  onHover={setTooltip}
                  onContextMenu={(e) => openServerCtx(e, server.id)}
                />
              );
            })}
          </div>
        );
      })}

      {/* Ungrouped Servers */}
      {ungroupedServers.map((server) => {
        const { srvUnread, srvMentions } = computeServerStats(server);
        return (
          <ServerIcon
            key={server.id}
            id={server.id}
            name={server.name}
            iconUrl={server.iconUrl}
            hasUnread={srvUnread}
            mentions={srvMentions}
            draggable
            isDragOver={dragOverId === `srv:${server.id}`}
            onDragStart={() => {
              setTooltip(null);
              setDragServerId(server.id);
            }}
            onDragOver={(e) => {
              if (!dragServerId || dragServerId === server.id) return;
              e.preventDefault();
              setDragOverId(`srv:${server.id}`);
            }}
            onDragLeave={() => {
              if (dragOverId === `srv:${server.id}`) setDragOverId(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (dragServerId && dragServerId !== server.id) {
                createServerFolder(server.id, 'Папка серверов', '#5865F2', [dragServerId]);
              }
              setDragServerId(null);
              setDragOverId(null);
            }}
            onHover={setTooltip}
            onContextMenu={(e) => openServerCtx(e, server.id)}
          />
        );
      })}

      {/* Add Server Button */}
      <div className="relative flex items-center justify-center w-full group mt-1">
        <button
          type="button"
          aria-label="Добавить или создать сервер"
          onClick={() => setCreateServerOpen(true)}
          onMouseEnter={(e) => setTooltip({ label: 'Добавить сервер', rect: e.currentTarget.getBoundingClientRect() })}
          onMouseLeave={() => setTooltip(null)}
          onFocus={(e) => setTooltip({ label: 'Добавить сервер', rect: e.currentTarget.getBoundingClientRect() })}
          onBlur={() => setTooltip(null)}
          className="w-12 h-12 rounded-[16px] bg-[var(--bg-primary)] text-[var(--positive)] hover:bg-[var(--positive)] hover:text-white flex items-center justify-center transition-all duration-150 cursor-pointer text-2xl font-normal select-none active:translate-y-[1px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--positive)]/70"
        >
          +
        </button>
      </div>

      <SidebarTooltip tooltip={tooltip} />

      {ctxMenu &&
        createPortal(
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ left: ctxMenu.x, top: ctxMenu.y }}
            className="fixed z-[280] w-[210px] bg-[var(--bg-floating)] rounded-md shadow-[0_12px_36px_rgba(0,0,0,0.65)] border border-[var(--border-subtle)] p-1.5 flex flex-col gap-0.5 text-sm animate-popout-in"
          >
            {ctxMenu.serverId && (() => {
              const sid = ctxMenu.serverId;
              const currentFolder = serverFolders.find((f) => f.serverIds.includes(sid));
              return (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      createServerFolder(sid);
                      setCtxMenu(null);
                    }}
                    className="flex items-center gap-2 px-2 py-1.5 rounded text-gray-200 hover:bg-discord-blue hover:text-white text-left cursor-pointer"
                  >
                    <FolderPlus className="w-4 h-4" />
                    Создать папку
                  </button>
                  {serverFolders
                    .filter((f) => f.id !== currentFolder?.id)
                    .map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => {
                          addServerToFolder(f.id, sid);
                          setCtxMenu(null);
                        }}
                        className="flex items-center gap-2 px-2 py-1.5 rounded text-gray-200 hover:bg-discord-blue hover:text-white text-left cursor-pointer"
                      >
                        <Folder className="w-4 h-4" style={{ color: f.color }} />
                        <span className="truncate">В «{f.name}»</span>
                      </button>
                    ))}
                  {currentFolder && (
                    <button
                      type="button"
                      onClick={() => {
                        removeServerFromFolder(sid);
                        setCtxMenu(null);
                      }}
                      className="flex items-center gap-2 px-2 py-1.5 rounded text-red-400 hover:bg-red-500/15 text-left cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                      Убрать из папки
                    </button>
                  )}
                </>
              );
            })()}

            {ctxMenu.folder && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setEditingFolder({
                      id: ctxMenu.folder!.id,
                      name: ctxMenu.folder!.name,
                      color: ctxMenu.folder!.color
                    });
                    setCtxMenu(null);
                  }}
                  className="flex items-center gap-2 px-2 py-1.5 rounded text-gray-200 hover:bg-discord-blue hover:text-white text-left cursor-pointer"
                >
                  <Pencil className="w-4 h-4" />
                  Настроить папку
                </button>
                <button
                  type="button"
                  onClick={() => {
                    deleteServerFolder(ctxMenu.folder!.id);
                    setCtxMenu(null);
                  }}
                  className="flex items-center gap-2 px-2 py-1.5 rounded text-red-400 hover:bg-red-500/15 text-left cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  Расформировать папку
                </button>
              </>
            )}
          </div>,
          document.body
        )}

      {editingFolder &&
        createPortal(
          <div
            onClick={() => setEditingFolder(null)}
            className="fixed inset-0 z-[290] flex items-center justify-center bg-black/65 backdrop-blur-[2px] p-4 animate-backdrop-in"
          >
            <form
              onClick={(e) => e.stopPropagation()}
              onSubmit={(e) => {
                e.preventDefault();
                updateServerFolder(editingFolder.id, {
                  name: editingFolder.name.trim() || 'Папка серверов',
                  color: editingFolder.color
                });
                setEditingFolder(null);
              }}
              className="w-full max-w-[360px] bg-[#222328] rounded-xl p-5 border border-white/[0.08] shadow-2xl animate-modal-in"
            >
              <h3 className="text-base font-bold text-white mb-4">Настройки папки</h3>
              <div className="mb-4">
                <label className="block text-xs font-bold uppercase text-discord-gray-400 mb-1.5">Название</label>
                <input
                  type="text"
                  maxLength={32}
                  value={editingFolder.name}
                  onChange={(e) => setEditingFolder({ ...editingFolder, name: e.target.value })}
                  className="w-full h-9 px-3 rounded bg-[#1e1f22] text-sm text-gray-100 outline-none border border-white/[0.06] focus:border-discord-blue"
                />
              </div>
              <div className="mb-5">
                <label className="block text-xs font-bold uppercase text-discord-gray-400 mb-2">Цвет</label>
                <div className="flex items-center gap-2 flex-wrap">
                  {FOLDER_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setEditingFolder({ ...editingFolder, color: c })}
                      className={cn(
                        'w-7 h-7 rounded-full border-2 cursor-pointer transition-transform hover:scale-105',
                        editingFolder.color === c ? 'border-white' : 'border-transparent'
                      )}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingFolder(null)}
                  className="px-3 py-1.5 text-sm text-gray-300 hover:text-white cursor-pointer"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded bg-discord-blue hover:bg-discord-blue-hover text-white text-sm font-medium cursor-pointer"
                >
                  Сохранить
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}
    </div>
  );
}
