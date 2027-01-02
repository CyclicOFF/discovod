import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  BarChart2,
  Bell,
  BellOff,
  Bookmark,
  Download,
  GitBranch,
  Mail,
  ChevronRight,
  Clock,
  Copy,
  Eye,
  EyeOff,
  FileText,
  Forward,
  Hash,
  HelpCircle,
  Image as ImageIcon,
  Inbox,
  Link2,
  Loader2,
  Lock,
  Maximize2,
  MessageSquare,
  MessageSquareReply,
  Mic,
  Minimize2,
  MonitorOff,
  MonitorUp,
  MoreHorizontal,
  Pencil,
  PhoneCall,
  PhoneOff,
  Pin,
  Plus,
  Search,
  Send,
  Smile,
  Sticker,
  Trash2,
  Upload,
  User as UserIcon,
  Users,
  Video,
  VideoOff,
  Volume2,
  X
} from 'lucide-react';
import { api, resolveAssetUrl } from '../../lib/api';
import { useAvatarTileColor } from '../../lib/avatarColor';
import type { BookmarkedMessage, ServerSticker } from '../../lib/api';
import { socketClient } from '../../lib/socket';
import { cn, formatMessageTimestamp, shouldStartMessageGroup } from '../../lib/utils';
import { voiceManager } from '../../lib/webrtc';
import { hasChannelPermissionClient, hasServerPermission, useAppStore } from '../../store/useAppStore';
import type { Message } from '../../store/useAppStore';
import { DateDivider } from '../chat/DateDivider';
import { EmojiPicker } from '../chat/EmojiPicker';
import { GifPicker } from '../chat/GifPicker';
import { MessageItem } from '../chat/MessageItem';
import { HomeUsersView } from '../home/HomeUsersView';
import { MobileMessageSheet } from '../mobile/MobileMessageSheet';
import { ScreenShareModal } from '../modals/ScreenShareModal';
import { StreamVideo, VoiceRoomView } from '../voice/VoiceRoomView';
import { ForumChannelView } from '../chat/ForumChannelView';

interface DmCallTileProps {
  participant: { userId: string; muted: boolean; deafened: boolean; camera?: boolean; screen?: boolean };
  inThisCall: boolean;
  isFocused: boolean;
  onToggleFocus: (hasStream: boolean) => void;
  onWatchStream: () => void;
  onStopWatchStream: () => void;
  onToggleFullscreen: (el: HTMLElement | null) => void;
}

function DmCallParticipantTile({
  participant: p,
  inThisCall,
  isFocused,
  onToggleFocus,
  onWatchStream,
  onStopWatchStream,
  onToggleFullscreen
}: DmCallTileProps) {
  const { users, currentUser, speakingUserIds, watchedStreamUserId, mediaVersion } = useAppStore();
  const u = users.find((x) => x.id === p.userId) || (currentUser?.id === p.userId ? currentUser : undefined);
  const pName = u?.displayName || 'Участник';
  const pAvatar = resolveAssetUrl(u?.avatarUrl);
  const tileBgColor = useAvatarTileColor(pAvatar || null, p.userId, u?.bannerColor);
  const isSpeaking = Boolean(speakingUserIds[p.userId]);
  const isSelf = p.userId === currentUser?.id;
  const screenStream = mediaVersion >= 0 ? voiceManager.getScreenStreamForUser(p.userId) : null;
  const cameraStream = mediaVersion >= 0 ? voiceManager.getCameraStreamForUser(p.userId) : null;
  const isWatchingThis = !isSelf && Boolean(p.screen) && watchedStreamUserId === p.userId;
  const stream = (isSelf && screenStream) || (isWatchingThis && screenStream) ? screenStream : cameraStream;
  const showWatchTile = !isSelf && Boolean(p.screen) && !isWatchingThis;

  return (
    <div
      onClick={() => onToggleFocus(Boolean(stream))}
      onDoubleClick={(e) => {
        if (!stream) return;
        e.stopPropagation();
        onToggleFullscreen(e.currentTarget);
      }}
      style={!stream ? { backgroundColor: tileBgColor } : undefined}
      className={cn(
        'relative overflow-hidden bg-[#1a1b1f] border-2 flex items-center justify-center transition-colors group',
        stream || showWatchTile
          ? cn('w-56 aspect-video rounded-xl cursor-pointer', isFocused && 'ring-2 ring-discord-blue')
          : 'w-20 h-20 rounded-full',
        isSpeaking ? 'border-emerald-500' : 'border-white/[0.08]'
      )}
      title={stream ? `${pName} (клик — развернуть, двойной клик — полный экран)` : pName}
    >
      {stream ? (
        <StreamVideo stream={stream} muted={isSelf} />
      ) : pAvatar ? (
        <img src={pAvatar} alt={pName} className="w-full h-full object-cover" />
      ) : (
        <span className="text-xl font-bold text-white">{pName.charAt(0).toUpperCase()}</span>
      )}
      {showWatchTile && (
        <div className="absolute inset-0 bg-black/55 flex flex-col items-center justify-center gap-1.5">
          <span className="px-1.5 py-0.5 rounded bg-red-600 text-[9px] font-bold uppercase text-white">
            LIVE
          </span>
          {inThisCall && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onWatchStream();
              }}
              className="flex items-center gap-1 px-2.5 py-1 rounded bg-discord-blue hover:bg-[#4752C4] text-[11px] font-medium text-white cursor-pointer"
            >
              <Eye className="w-3 h-3" />
              Смотреть стрим
            </button>
          )}
        </div>
      )}
      {stream && p.screen && (
        <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-red-600 text-[9px] font-bold uppercase text-white">
          LIVE
        </span>
      )}
      {stream && (
        <>
          <div className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded bg-black/65 text-[11px] text-white font-medium truncate max-w-[65%]">
            {pName}
          </div>
          <div className="absolute bottom-1.5 right-1.5 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
            {isWatchingThis && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onStopWatchStream();
                }}
                title="Прекратить просмотр"
                className="p-1 rounded bg-red-600/85 hover:bg-red-600 text-white cursor-pointer"
              >
                <EyeOff className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleFullscreen(e.currentTarget.parentElement?.parentElement || null);
              }}
              title="Во весь экран"
              className="p-1 rounded bg-black/65 hover:bg-black/85 text-white cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </>
      )}
    </div>
  );
}

const STANDARD_EMOJI_SHORTCODES: Array<{ code: string; value: string }> = [
  { code: 'fire', value: '🔥' },
  { code: 'heart', value: '❤️' },
  { code: 'joy', value: '😂' },
  { code: 'thumbsup', value: '👍' },
  { code: 'eyes', value: '👀' },
  { code: 'rocket', value: '🚀' },
  { code: 'skull', value: '💀' },
  { code: 'sob', value: '😭' },
  { code: '100', value: '💯' },
  { code: 'party', value: '🥳' },
  { code: 'tada', value: '🎉' },
  { code: 'check', value: '✅' },
  { code: 'star', value: '⭐' },
  { code: 'sparkles', value: '✨' },
  { code: 'clown', value: '🤡' },
  { code: 'sunglasses', value: '😎' },
  { code: 'thinking', value: '🤔' },
  { code: 'wave', value: '👋' },
  { code: 'gg', value: '🏆' },
  { code: 'cat', value: '🐱' }
];

export function ChatArea() {
  const {
    activeChannelId,
    activeServerId,
    activeDmId,
    dms,
    upsertDm,
    removeDm,
    servers,
    users,
    currentUser,
    messagesByChannel,
    hasMoreByChannel,
    prependMessages,
    addMessage,
    deleteMessage,
    setActiveChannel,
    typingByChannel,
    pruneTypingUsers,
    showMembersSidebar,
    toggleMembersSidebar,
    mobileMembersOpen,
    setMobileMembersOpen,
    setMobileNavOpen,
    mutedChannels,
    toggleMuteChannel,
    setHelpModalOpen,
    voiceStates,
    activeVoiceChannelId,
    watchedStreamUserId,
    isCameraOn,
    isScreenSharing,
    mediaVersion,
    bookmarkedIds,
    toggleBookmark,
    readStates,
    markChannelAsRead,
    markChannelUnreadFrom,
    unreadDividerAt,
    clearUnreadDivider,
    slowmodeUntil,
    setSlowmodeCooldown,
    setActiveServer,
    setActiveDm,
    setUserPopout,
    setProfileModalUserId,
    setChannelDraft
  } = useAppStore();

  const [inputValue, setInputValue] = useState('');
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; messageId: string } | null>(null);
  const [inputEmojiOpen, setInputEmojiOpen] = useState(false);
  const [stickerOpen, setStickerOpen] = useState(false);

  // Pending file attachments
  const [pendingFiles, setPendingFiles] = useState<Array<{ file: File; previewUrl?: string; spoiler?: boolean }>>([]);
  const [uploadingFiles, setUploadingFiles] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  // Pins popover
  const [pinsOpen, setPinsOpen] = useState(false);
  const [pinnedList, setPinnedList] = useState<Message[]>([]);
  const [pinsLoading, setPinsLoading] = useState(false);

  // Bookmarks / Inbox popover
  const [bookmarksOpen, setBookmarksOpen] = useState(false);
  const [inboxTab, setInboxTab] = useState<'mentions' | 'unread' | 'bookmarks'>('mentions');
  const [bookmarksList, setBookmarksList] = useState<BookmarkedMessage[]>([]);
  const [bookmarksLoading, setBookmarksLoading] = useState(false);

  // Media / Files / Links drawer
  const [mediaOpen, setMediaOpen] = useState(false);
  const [mediaTab, setMediaTab] = useState<'media' | 'files' | 'links'>('media');
  const [slowmodeNow, setSlowmodeNow] = useState(() => Date.now());
  const [gifPickerOpen, setGifPickerOpen] = useState(false);
  const [forwardingMessage, setForwardingMessage] = useState<Message | null>(null);
  const [forwardSearch, setForwardSearch] = useState('');
  const [forwardComment, setForwardComment] = useState('');
  const [forwardedTargets, setForwardedTargets] = useState<Record<string, boolean>>({});

  // Search panel
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchScope, setSearchScope] = useState<'channel' | 'server' | 'global'>('server');
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchResults, setSearchResults] = useState<Message[]>([]);
  const [purgeOpen, setPurgeOpen] = useState(false);
  const [purgeCount, setPurgeCount] = useState(10);
  const [purging, setPurging] = useState(false);

  // Pagination
  const [loadingOlder, setLoadingOlder] = useState(false);

  // Mentions & emoji & channel & slash autocomplete
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [channelQuery, setChannelQuery] = useState<string | null>(null);
  const [slashQuery, setSlashQuery] = useState<string | null>(null);
  const [emojiQuery, setEmojiQuery] = useState<string | null>(null);

  // Voice message recording (hybrid hold-to-record + lock + live waveform)
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [isRecordLocked, setIsRecordLocked] = useState(false);
  const [recordSlideX, setRecordSlideX] = useState(0);
  const [recordSlideY, setRecordSlideY] = useState(0);
  const [waveformBars, setWaveformBars] = useState<number[]>(() => Array(18).fill(0.18));
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordCanceledRef = useRef(false);
  const recordTouchRef = useRef<{ startX: number; startY: number; startAt: number; locked: boolean } | null>(null);
  const recordAudioCtxRef = useRef<AudioContext | null>(null);
  const recordRafRef = useRef<number | null>(null);
  const skipNextMicClickRef = useRef(false);

  // Scroll-to-bottom FAB state
  const [isScrolledUp, setIsScrolledUp] = useState(false);
  const [unreadBelowCount, setUnreadBelowCount] = useState(0);
  const isScrolledUpRef = useRef(false);
  const lastSeenMsgIdRef = useRef<string | undefined>(undefined);

  // Poll modal
  const [pollOpen, setPollOpen] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);
  const [pollAllowMultiple, setPollAllowMultiple] = useState(false);

  // Threads drawer
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [threadsBrowserOpen, setThreadsBrowserOpen] = useState(false);
  const [threadsSearch, setThreadsSearch] = useState('');
  const [threadMentionQuery, setThreadMentionQuery] = useState<string | null>(null);
  const [threadInput, setThreadInput] = useState('');

  // Focused DM call video/screen share
  const [focusedCallUserId, setFocusedCallUserId] = useState<string | null>(null);
  const [headerMoreOpen, setHeaderMoreOpen] = useState(false);
  const [dmShareModalOpen, setDmShareModalOpen] = useState(false);
  const [mobileSheetMessageId, setMobileSheetMessageId] = useState<string | null>(null);

  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const mobileSearchInputRef = useRef<HTMLInputElement>(null);
  const lastTypingSentRef = useRef<number>(0);
  const prevChannelRef = useRef<string | null>(null);

  const scrollMessagesToBottom = (smooth = false) => {
    const el = messagesContainerRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  };

  const messages = activeChannelId && messagesByChannel[activeChannelId] ? messagesByChannel[activeChannelId] : [];
  const activeServer = servers.find((s) => s.id === activeServerId);
  const activeDm = activeServerId === 'home' && activeDmId ? dms.find((d) => d.id === activeDmId) : undefined;
  const currentChannel = activeServer?.channels.find((c) => c.id === activeChannelId);
  const canModerate = activeDm
    ? false
    : hasServerPermission(activeServer, currentUser?.id, 'MANAGE_MESSAGES') || Boolean(currentUser?.isAdmin);

  const messagesById = useMemo(() => {
    const map = new Map<string, Message>();
    for (const m of messages) map.set(m.id, m);
    return map;
  }, [messages]);

  const emojiCandidates = useMemo(() => {
    if (emojiQuery === null) return [];
    const results: Array<{ key: string; label: string; insert: string; iconUrl?: string }> = [];
    for (const s of servers) {
      for (const em of s.emojis || []) {
        if (em.name.toLowerCase().includes(emojiQuery)) {
          results.push({
            key: `custom-${em.id}`,
            label: `:${em.name}:`,
            insert: `:${em.name}: `,
            iconUrl: resolveAssetUrl(em.imageUrl)
          });
        }
      }
    }
    for (const st of STANDARD_EMOJI_SHORTCODES) {
      if (st.code.includes(emojiQuery)) {
        results.push({
          key: `std-${st.code}`,
          label: `:${st.code}: ${st.value}`,
          insert: `${st.value} `
        });
      }
    }
    return results.slice(0, 8);
  }, [emojiQuery, servers]);

  const inboxStats = useMemo(() => {
    const mentions: Array<{ msg: Message; channelId: string; channelLabel: string; serverId?: string }> = [];
    const unreadChannels: Array<{ channelId: string; label: string; count: number; serverId?: string; isDm?: boolean }> = [];
    const uname = currentUser?.username?.toLowerCase();
    const userRegex = uname
      ? new RegExp(`@${uname.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![a-zA-Z0-9_.-])`, 'i')
      : null;

    const channelLookup = new Map<string, { label: string; serverId?: string; isDm?: boolean }>();
    for (const s of servers) {
      for (const ch of s.channels) {
        channelLookup.set(ch.id, { label: `${s.name} • #${ch.name}`, serverId: s.id });
      }
    }
    for (const d of dms) {
      const otherId = d.memberIds.find((id) => id !== currentUser?.id);
      const other = users.find((u) => u.id === otherId) || d.members?.find((m) => m.id === otherId);
      channelLookup.set(d.id, { label: d.name || other?.displayName || 'Личные сообщения', isDm: true });
    }

    for (const [chId, list] of Object.entries(messagesByChannel)) {
      const meta = channelLookup.get(chId);
      if (!meta) continue;
      const lastRead = readStates[chId] || 0;
      let unreadCount = 0;

      for (const m of list) {
        if (m.type === 'divider') continue;
        const isOther = !m.authorId || m.authorId !== currentUser?.id;
        if (isOther && (m.createdAt || 0) > lastRead && chId !== activeChannelId) {
          unreadCount++;
        }
        const txt = m.content || '';
        if (isOther && (txt.toLowerCase().includes('@everyone') || (userRegex && userRegex.test(txt)))) {
          mentions.push({ msg: m, channelId: chId, channelLabel: meta.label, serverId: meta.serverId });
        }
      }
      if (unreadCount > 0) {
        unreadChannels.push({ channelId: chId, label: meta.label, count: unreadCount, serverId: meta.serverId, isDm: meta.isDm });
      }
    }

    mentions.sort((a, b) => (b.msg.createdAt || 0) - (a.msg.createdAt || 0));
    return {
      mentions: mentions.slice(0, 30),
      unreadChannels
    };
  }, [messagesByChannel, servers, dms, users, currentUser?.id, currentUser?.username, readStates, activeChannelId]);

  // Reset per-channel states on channel change
  useEffect(() => {
    if (prevChannelRef.current !== activeChannelId) {
      prevChannelRef.current = activeChannelId;
      setInputValue(activeChannelId ? (useAppStore.getState().draftsByChannel[activeChannelId] || '') : '');
      setReplyTo(null);
      setEditingMessageId(null);
      setPinsOpen(false);
      setMentionQuery(null);
      setChannelQuery(null);
      setSlashQuery(null);
      setActiveThreadId(null);
      setThreadInput('');
      setIsScrolledUp(false);
      isScrolledUpRef.current = false;
      setUnreadBelowCount(0);
      lastSeenMsgIdRef.current = undefined;
      setTimeout(() => scrollMessagesToBottom(false), 0);
    }
  }, [activeChannelId]);

  // Auto-scroll when a new message arrives at bottom (or bump FAB badge if user scrolled up)
  const lastMsgId = messages[messages.length - 1]?.id;
  useEffect(() => {
    if (!loadingOlder && lastMsgId) {
      const prevLast = lastSeenMsgIdRef.current;
      lastSeenMsgIdRef.current = lastMsgId;
      if (isScrolledUpRef.current && prevLast && prevLast !== lastMsgId) {
        setUnreadBelowCount((c) => c + 1);
      } else {
        scrollMessagesToBottom(true);
      }
    }
  }, [lastMsgId, loadingOlder]);

  // Prune expired typing indicators & tick slowmode timer
  useEffect(() => {
    const timer = setInterval(() => {
      pruneTypingUsers();
      setSlowmodeNow(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [pruneTypingUsers]);

  // Close menus on outside click
  useEffect(() => {
    const handleClick = () => {
      setContextMenu(null);
      setInputEmojiOpen(false);
      setStickerOpen(false);
      setPinsOpen(false);
      setBookmarksOpen(false);
      setHeaderMoreOpen(false);
    };
    window.addEventListener('click', handleClick);
    return () => window.removeEventListener('click', handleClick);
  }, []);

  if (activeServerId === 'home' && !activeDm) {
    return <HomeUsersView />;
  }

  if (activeServerId !== 'home' && (!activeServer || !currentChannel)) {
    return (
      <div className="flex-1 bg-discord-gray-600 flex items-center justify-center text-discord-gray-400 text-lg font-medium">
        Выберите или создайте канал
      </div>
    );
  }

  const isDm = Boolean(activeDm);
  const otherDmId = activeDm && activeDm.type === 'direct'
    ? activeDm.memberIds.find((id) => id !== currentUser?.id)
    : undefined;
  const otherDmUser = otherDmId
    ? users.find((u) => u.id === otherDmId) || activeDm?.members?.find((m) => m.id === otherDmId)
    : undefined;

  const channelName = activeDm
    ? (activeDm.type === 'group'
        ? (
            activeDm.name ||
            activeDm.memberIds
              .filter((id) => id !== currentUser?.id)
              .map((id) => users.find((u) => u.id === id)?.displayName || activeDm.members?.find((m) => m.id === id)?.displayName)
              .filter(Boolean)
              .join(', ') ||
            'Групповой чат'
          )
        : (otherDmUser?.displayName || 'Личный чат'))
    : (currentChannel?.name || 'Канал');

  if (!isDm && currentChannel?.type === 'voice') {
    return <VoiceRoomView channelId={currentChannel.id} channelName={channelName} />;
  }

  if (!isDm && activeServer && currentChannel?.type === 'forum') {
    return <ForumChannelView server={activeServer} channel={currentChannel} />;
  }

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setInputValue(val);
    if (activeChannelId) {
      setChannelDraft(activeChannelId, val);
    }

    // Check mention token at end of input (supports Cyrillic for role names)
    const m = val.match(/@([a-zA-Z0-9а-яА-ЯёЁ_.-]*)$/);
    setMentionQuery(m ? m[1].toLowerCase() : null);

    // Check #channel mention token at end of input (servers only)
    if (!isDm && activeServer) {
      const chMatch = val.match(/(?:^|\s)#([a-zA-Z0-9а-яА-ЯёЁ_-]*)$/);
      setChannelQuery(chMatch ? chMatch[1].toLowerCase() : null);
    } else {
      setChannelQuery(null);
    }

    // Check /slash command token at start of input
    const slMatch = val.match(/^\/([a-zA-Z0-9_-]*)$/);
    setSlashQuery(slMatch ? slMatch[1].toLowerCase() : null);

    // Check :emoji: token at end of input
    const emMatch = val.match(/(?:^|\s):([a-zA-Z0-9_]{2,32})$/);
    setEmojiQuery(emMatch ? emMatch[1].toLowerCase() : null);

    // Send typing indicator throttled
    const now = Date.now();
    if (activeChannelId && val.trim() && now - lastTypingSentRef.current > 2500) {
      lastTypingSentRef.current = now;
      socketClient.sendTyping(activeChannelId);
    }
  };

  const insertMention = (username: string) => {
    setInputValue((prev) => prev.replace(/@([a-zA-Z0-9а-яА-ЯёЁ_.-]*)$/, `@${username} `));
    setMentionQuery(null);
    inputRef.current?.focus();
  };

  const botSlashCommands = !isDm && activeServer?.bots
    ? activeServer.bots.flatMap((bot) =>
        bot.commands.map((c) => ({
          name: c.name,
          usage: `/${c.name}`,
          desc: c.description || `Команда бота ${bot.name}`,
          botId: bot.id,
          botName: bot.name
        }))
      )
    : [];

  const SLASH_COMMANDS: Array<{ name: string; usage: string; desc: string; botId?: string; botName?: string }> = [
    { name: 'shrug', usage: '/shrug [текст]', desc: 'Добавить ¯\\_(ツ)_/¯' },
    { name: 'tableflip', usage: '/tableflip [текст]', desc: 'Добавить (╯°□°)╯︵ ┻━┻' },
    { name: 'unflip', usage: '/unflip [текст]', desc: 'Добавить ┬─┬ノ( º _ ºノ)' },
    { name: 'me', usage: '/me <текст>', desc: 'Действие курсивом' },
    { name: 'spoiler', usage: '/spoiler <текст>', desc: 'Скрыть текст под спойлер' },
    { name: 'coin', usage: '/coin', desc: 'Подбросить монетку' },
    { name: 'roll', usage: '/roll [макс]', desc: 'Случайное число (1..100)' },
    { name: 'poll', usage: '/poll', desc: 'Открыть создание опроса' },
    { name: 'remind', usage: '/remind <мин> <текст>', desc: 'Напоминание через N минут' },
    ...(isDm ? [] : [{ name: 'nick', usage: '/nick [ник]', desc: 'Сменить ник на сервере' }]),
    ...(!isDm && canModerate ? [{ name: 'clear', usage: '/clear <кол-во>', desc: 'Удалить последние N сообщений' }] : []),
    ...botSlashCommands
  ];

  const slashCandidates = slashQuery === null
    ? []
    : SLASH_COMMANDS.filter((c) => c.name.includes(slashQuery));

  const insertSlashCommand = (name: string) => {
    setInputValue(`/${name} `);
    setSlashQuery(null);
    inputRef.current?.focus();
  };

  const insertChannelMention = (name: string) => {
    setInputValue((prev) => prev.replace(/#([a-zA-Z0-9а-яА-ЯёЁ_-]*)$/, `#${name} `));
    setChannelQuery(null);
    inputRef.current?.focus();
  };

  const insertEmojiCode = (insertText: string) => {
    setInputValue((prev) => prev.replace(/:([a-zA-Z0-9_]{2,32})$/, insertText));
    setEmojiQuery(null);
    inputRef.current?.focus();
  };

  const channelCandidates = (() => {
    if (channelQuery === null || isDm || !activeServer) return [];
    const catById = new Map((activeServer.categories || []).map((c) => [c.id, c.name]));
    return activeServer.channels
      .filter((ch) => ch.name.toLowerCase().includes(channelQuery))
      .slice(0, 6)
      .map((ch) => ({
        id: ch.id,
        name: ch.name,
        type: ch.type,
        isPrivate: ch.isPrivate,
        categoryName: ch.categoryId ? catById.get(ch.categoryId) || '' : ''
      }));
  })();

  const mentionCandidates = (() => {
    if (mentionQuery === null) return [];
    const memberIds = activeServer
      ? new Set(activeServer.members.map((m) => m.userId))
      : activeDm
        ? new Set(activeDm.memberIds)
        : new Set<string>();
    const list: Array<{
      key: string;
      username: string;
      displayName: string;
      avatarUrl?: string | null;
      roleColor?: string;
      isRole?: boolean;
      isSpecial?: boolean;
    }> = [
      { key: 'everyone', username: 'everyone', displayName: 'Уведомить всех', isSpecial: true }
    ];
    if (activeServer && !isDm) {
      for (const r of activeServer.roles || []) {
        if (!r.name || r.name.toLowerCase() === 'everyone' || r.name.toLowerCase() === '@everyone') continue;
        list.push({
          key: `role:${r.id}`,
          username: r.name,
          displayName: 'Роль',
          roleColor: r.color || '#5865f2',
          isRole: true
        });
      }
    }
    const seen = new Set<string>();
    const userPool = currentUser ? [...users, currentUser] : users;
    for (const u of userPool) {
      if (!memberIds.has(u.id) || seen.has(u.id)) continue;
      seen.add(u.id);
      list.push({
        key: u.id,
        username: u.username,
        displayName: u.displayName,
        avatarUrl: u.avatarUrl
      });
    }
    return list
      .filter(
        (c) =>
          c.username.toLowerCase().includes(mentionQuery) ||
          c.displayName.toLowerCase().includes(mentionQuery)
      )
      .slice(0, 8);
  })();

  const searchFromMatch = searchQuery.match(/(?:^|\s)(?:от|from):\s*@?([^\s]*)$/i);
  const searchFromCandidates = (() => {
    if (!searchFromMatch) return [];
    const q = (searchFromMatch[1] || '').toLowerCase();
    const memberIds = activeServer
      ? new Set(activeServer.members.map((m) => m.userId))
      : activeDm
        ? new Set(activeDm.memberIds)
        : null;
    const seen = new Set<string>();
    const userPool = currentUser ? [...users, currentUser] : users;
    const out: Array<{ id: string; username: string; displayName: string; avatarUrl?: string | null }> = [];
    for (const u of userPool) {
      if (seen.has(u.id)) continue;
      if (memberIds && !memberIds.has(u.id)) continue;
      seen.add(u.id);
      if (
        !q ||
        u.username.toLowerCase().includes(q) ||
        u.displayName.toLowerCase().includes(q)
      ) {
        out.push({
          id: u.id,
          username: u.username,
          displayName: u.displayName,
          avatarUrl: u.avatarUrl
        });
      }
    }
    return out.slice(0, 8);
  })();

  const selectSearchAuthor = (username: string) => {
    const next = searchQuery.replace(/(?:^|\s)(?:от|from):\s*@?([^\s]*)$/i, (match) => {
      const lead = match.startsWith(' ') ? ' ' : '';
      return `${lead}от:${username} `;
    });
    setSearchQuery(next);
    runSearch(next);
  };

  const addPendingFiles = (files: FileList | File[]) => {
    const incoming = Array.from(files).slice(0, 5 - pendingFiles.length);
    if (incoming.length === 0) return;
    const mapped = incoming.map((file) => ({
      file,
      previewUrl: file.type.startsWith('image/') ? URL.createObjectURL(file) : undefined
    }));
    setPendingFiles((prev) => [...prev, ...mapped].slice(0, 5));
  };

  const removePendingFile = (idx: number) => {
    setPendingFiles((prev) => {
      const target = prev[idx];
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((_, i) => i !== idx);
    });
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const files = e.clipboardData?.files;
    if (files && files.length > 0) {
      e.preventDefault();
      addPendingFiles(files);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
      addPendingFiles(e.dataTransfer.files);
    }
  };

  const handleSendSticker = (sticker: ServerSticker) => {
    if (!activeChannelId) return;
    setStickerOpen(false);
    const attachment = {
      id: sticker.id,
      url: sticker.imageUrl,
      name: `${sticker.name}.png`,
      size: 0,
      mimeType: 'image/png'
    };
    addMessage(activeChannelId, '', null, [attachment]);
    socketClient.sendMessage(activeChannelId, '', null, [attachment]);
  };

  const canSendInChannel =
    isDm || hasChannelPermissionClient(activeServer, currentChannel, currentUser?.id, 'SEND_MESSAGES');
  const canAttachInChannel =
    isDm || hasChannelPermissionClient(activeServer, currentChannel, currentUser?.id, 'ATTACH_FILES');

  const canBypassSlowmode =
    isDm ||
    hasServerPermission(activeServer, currentUser?.id, 'MANAGE_MESSAGES') ||
    hasServerPermission(activeServer, currentUser?.id, 'MANAGE_CHANNELS');
  const channelSlowmodeSec = !isDm ? (currentChannel?.slowmodeSeconds || 0) : 0;
  const slowmodeExpiresAt = activeChannelId ? (slowmodeUntil[activeChannelId] || 0) : 0;
  const slowmodeRemainingSec =
    !canBypassSlowmode && slowmodeExpiresAt > slowmodeNow
      ? Math.ceil((slowmodeExpiresAt - slowmodeNow) / 1000)
      : 0;

  const myServerMember = !isDm && activeServer && currentUser?.id
    ? activeServer.members.find((m) => m.userId === currentUser.id)
    : undefined;
  const timeoutRemainingMin =
    myServerMember?.timeoutUntil && myServerMember.timeoutUntil > slowmodeNow
      ? Math.max(1, Math.ceil((myServerMember.timeoutUntil - slowmodeNow) / 60000))
      : 0;

  const handleSendCurrent = async () => {
    if (!activeChannelId || uploadingFiles || !canSendInChannel || slowmodeRemainingSec > 0 || timeoutRemainingMin > 0) return;
    let text = inputValue.trim();
    if (!text && pendingFiles.length === 0) return;

    // Intercept Slash Commands (/)
    if (text.startsWith('/') && pendingFiles.length === 0) {
      const sp = text.match(/^\/([a-zA-Z0-9_-]+)(?:\s+([\s\S]*))?$/);
      if (sp) {
        const cmd = sp[1].toLowerCase();
        const arg = (sp[2] || '').trim();
        const store = useAppStore.getState();

        if (cmd === 'shrug') {
          text = arg ? `${arg} ¯\\_(ツ)_/¯` : '¯\\_(ツ)_/¯';
        } else if (cmd === 'tableflip') {
          text = arg ? `${arg} (╯°□°)╯︵ ┻━┻` : '(╯°□°)╯︵ ┻━┻';
        } else if (cmd === 'unflip') {
          text = arg ? `${arg} ┬─┬ノ( º _ ºノ)` : '┬─┬ノ( º _ ºノ)';
        } else if (cmd === 'me' && arg) {
          text = `*${arg}*`;
        } else if (cmd === 'spoiler' && arg) {
          text = `||${arg}||`;
        } else if (cmd === 'coin') {
          text = `Подбросил монетку: **${Math.random() < 0.5 ? 'Орёл' : 'Решка'}**`;
        } else if (cmd === 'roll') {
          const max = Math.max(2, Math.min(1_000_000, parseInt(arg, 10) || 100));
          const val = Math.floor(Math.random() * max) + 1;
          text = `Бросил кубик (1–${max}): **${val}**`;
        } else if (cmd === 'poll') {
          setInputValue('');
          setChannelDraft(activeChannelId, '');
          setSlashQuery(null);
          setPollOpen(true);
          return;
        } else if (cmd === 'nick' && !isDm && activeServer) {
          setInputValue('');
          setChannelDraft(activeChannelId, '');
          setSlashQuery(null);
          try {
            const res = await api.setMyServerNickname(activeServer.id, arg);
            store.upsertServer(res.server);
            store.showSystemToast(arg ? `Ник на сервере изменён на «${arg}»` : 'Ник на сервере сброшен', 'info');
          } catch (err: any) {
            store.showSystemToast(err?.message || 'Не удалось сменить ник', 'error');
          }
          return;
        } else if (cmd === 'clear' && !isDm && activeServer && canModerate) {
          const count = Math.max(1, Math.min(100, parseInt(arg, 10) || 10));
          setInputValue('');
          setChannelDraft(activeChannelId, '');
          setSlashQuery(null);
          try {
            const res = await api.purgeChannelMessages(activeServer.id, activeChannelId, count);
            store.deleteMessagesBulk(activeChannelId, res.deletedIds);
            store.showSystemToast(`Удалено сообщений: ${res.deletedIds.length}`, 'info');
          } catch (err: any) {
            store.showSystemToast(err?.message || 'Ошибка очистки канала', 'error');
          }
          return;
        } else if (!isDm && activeServer?.bots?.length) {
          const matchedBot = activeServer.bots.find((b) =>
            b.commands.some((c) => c.name === cmd)
          );
          if (matchedBot) {
            setInputValue('');
            setChannelDraft(activeChannelId, '');
            setSlashQuery(null);
            socketClient.sendBotCommand(activeChannelId, matchedBot.id, cmd, arg);
            return;
          }
        } else if (cmd === 'remind') {
          const rm = arg.match(/^(\d+)\s+([\s\S]+)$/);
          if (rm) {
            const mins = Math.max(1, Math.min(10080, parseInt(rm[1], 10)));
            store.addReminder({
              messageId: `cmd-${Date.now()}`,
              channelId: activeChannelId,
              serverId: activeServerId && activeServerId !== 'home' ? activeServerId : null,
              authorName: 'Напоминание',
              preview: rm[2].trim().slice(0, 120),
              remindAt: Date.now() + mins * 60_000
            });
            setInputValue('');
            setChannelDraft(activeChannelId, '');
            setSlashQuery(null);
            store.showSystemToast(`Напомню через ${mins} мин.`, 'info');
            return;
          }
        }
      }
    }

    const targetReplyId = replyTo?.id || null;
    let uploadedAttachments: any[] = [];

    if (pendingFiles.length > 0) {
      setUploadingFiles(true);
      setUploadProgress(0);
      try {
        const res = await api.uploadAttachments(
          activeChannelId,
          pendingFiles.map((p) =>
            p.spoiler && !p.file.name.startsWith('SPOILER_')
              ? new File([p.file], `SPOILER_${p.file.name}`, { type: p.file.type })
              : p.file
          ),
          (pct) => setUploadProgress(pct)
        );
        uploadedAttachments = res.attachments;
        for (const p of pendingFiles) {
          if (p.previewUrl) URL.revokeObjectURL(p.previewUrl);
        }
        setPendingFiles([]);
      } catch (err) {
        console.error('Failed to upload attachments:', err);
        setUploadingFiles(false);
        setUploadProgress(null);
        return;
      } finally {
        setUploadingFiles(false);
        setUploadProgress(null);
      }
    }

    addMessage(activeChannelId, text, targetReplyId, uploadedAttachments);
    socketClient.sendMessage(activeChannelId, text, targetReplyId, uploadedAttachments);
    if (!canBypassSlowmode && channelSlowmodeSec > 0) {
      setSlowmodeCooldown(activeChannelId, channelSlowmodeSec);
      setSlowmodeNow(Date.now());
    }
    setInputValue('');
    if (activeChannelId) {
      setChannelDraft(activeChannelId, '');
    }
    setReplyTo(null);
    setMentionQuery(null);
    setChannelQuery(null);
    setSlashQuery(null);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (slashQuery !== null && slashCandidates.length > 0 && e.key === 'Tab') {
      e.preventDefault();
      insertSlashCommand(slashCandidates[0].name);
      return;
    }
    if (emojiQuery !== null && emojiCandidates.length > 0 && (e.key === 'Tab' || e.key === 'Enter')) {
      e.preventDefault();
      insertEmojiCode(emojiCandidates[0].insert);
      return;
    }
    if (mentionQuery !== null && mentionCandidates.length > 0 && e.key === 'Tab') {
      e.preventDefault();
      insertMention(mentionCandidates[0].username);
      return;
    }
    if (channelQuery !== null && channelCandidates.length > 0 && e.key === 'Tab') {
      e.preventDefault();
      insertChannelMention(channelCandidates[0].name);
      return;
    }
    if (e.key === 'ArrowUp' && !inputValue.trim() && currentUser) {
      const lastOwn = [...messages].reverse().find((m) => m.type !== 'divider' && m.authorId === currentUser.id);
      if (lastOwn) {
        e.preventDefault();
        setEditingMessageId(lastOwn.id);
      }
      return;
    }
    if (e.key === 'Escape' && replyTo) {
      setReplyTo(null);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      handleSendCurrent();
    }
  };

  const copyMessageText = () => {
    if (!contextMenu) return;
    const msg = messagesById.get(contextMenu.messageId);
    if (msg?.content) navigator.clipboard.writeText(msg.content);
  };

  const handleDeleteMessage = (messageId: string) => {
    if (!activeChannelId) return;
    deleteMessage(activeChannelId, messageId);
    socketClient.deleteMessage(activeChannelId, messageId);
  };

  const handleSaveEdit = (messageId: string, content: string) => {
    if (!activeChannelId) return;
    socketClient.editMessage(activeChannelId, messageId, content);
    setEditingMessageId(null);
  };

  const handleTogglePin = (msg: Message) => {
    if (!activeChannelId) return;
    socketClient.pinMessage(activeChannelId, msg.id, !msg.pinned);
    if (pinsOpen) {
      setPinnedList((prev) =>
        msg.pinned ? prev.filter((p) => p.id !== msg.id) : [{ ...msg, pinned: true }, ...prev]
      );
    }
  };

  const handleToggleReaction = (messageId: string, emoji: string) => {
    if (!activeChannelId) return;
    socketClient.toggleReaction(activeChannelId, messageId, emoji);
  };

  const handleVotePoll = (messageId: string, optionId: string) => {
    if (!activeChannelId) return;
    socketClient.votePoll(activeChannelId, messageId, optionId);
  };

  const cleanupRecordAudio = () => {
    if (recordRafRef.current !== null) {
      cancelAnimationFrame(recordRafRef.current);
      recordRafRef.current = null;
    }
    if (recordAudioCtxRef.current) {
      recordAudioCtxRef.current.close().catch(() => {});
      recordAudioCtxRef.current = null;
    }
    setWaveformBars(Array(18).fill(0.18));
  };

  const startVoiceRecording = async (startLocked = true) => {
    if (!activeChannelId || isRecording) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      const mimeType = candidates.find((m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m));
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);

      recordCanceledRef.current = false;
      recordChunksRef.current = [];
      mediaRecorderRef.current = recorder;

      // Live waveform analyser
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          recordAudioCtxRef.current = ctx;
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 64;
          src.connect(analyser);
          const data = new Uint8Array(analyser.frequencyBinCount);
          const tick = () => {
            if (!mediaRecorderRef.current || mediaRecorderRef.current.state === 'inactive') return;
            analyser.getByteFrequencyData(data);
            const bars: number[] = [];
            for (let i = 0; i < 18; i++) {
              const v = data[i % data.length] / 255;
              bars.push(Math.max(0.15, Math.min(1, v * 1.15)));
            }
            setWaveformBars(bars);
            recordRafRef.current = requestAnimationFrame(tick);
          };
          recordRafRef.current = requestAnimationFrame(tick);
        }
      } catch {
        // ignore waveform errors
      }

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        cleanupRecordAudio();
        if (recordTimerRef.current) {
          clearInterval(recordTimerRef.current);
          recordTimerRef.current = null;
        }
        setIsRecording(false);
        setIsRecordLocked(false);
        setRecordSeconds(0);
        setRecordSlideX(0);
        setRecordSlideY(0);
        recordTouchRef.current = null;

        if (recordCanceledRef.current || recordChunksRef.current.length === 0) {
          recordChunksRef.current = [];
          return;
        }

        const type = recorder.mimeType || 'audio/webm';
        const ext = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm';
        const blob = new Blob(recordChunksRef.current, { type });
        recordChunksRef.current = [];
        const file = new File([blob], `voice-${Date.now()}.${ext}`, { type });

        setUploadingFiles(true);
        try {
          const res = await api.uploadAttachments(activeChannelId, [file]);
          addMessage(activeChannelId, '', null, res.attachments);
          socketClient.sendMessage(activeChannelId, '', null, res.attachments);
        } catch (err) {
          console.error('Failed to upload voice message:', err);
        } finally {
          setUploadingFiles(false);
        }
      };

      recorder.start();
      setIsRecording(true);
      setIsRecordLocked(startLocked);
      setRecordSeconds(0);
      setRecordSlideX(0);
      setRecordSlideY(0);
      recordTimerRef.current = setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch (err) {
      cleanupRecordAudio();
      console.warn('Microphone unavailable for voice message:', err);
    }
  };

  const stopVoiceRecording = (cancel: boolean) => {
    recordCanceledRef.current = cancel;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      cleanupRecordAudio();
      setIsRecording(false);
      setIsRecordLocked(false);
      setRecordSlideX(0);
      setRecordSlideY(0);
      recordTouchRef.current = null;
    }
  };

  const handleMicTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    if (!t) return;
    skipNextMicClickRef.current = true;
    recordTouchRef.current = { startX: t.clientX, startY: t.clientY, startAt: Date.now(), locked: false };
    if (!isRecording) {
      startVoiceRecording(false);
    }
  };

  const handleMicTouchMove = (e: React.TouchEvent) => {
    const tr = recordTouchRef.current;
    if (!tr || tr.locked || isRecordLocked) return;
    const t = e.touches[0];
    if (!t) return;
    const dx = Math.min(0, t.clientX - tr.startX);
    const dy = Math.min(0, t.clientY - tr.startY);
    setRecordSlideX(dx);
    setRecordSlideY(dy);
    if (dx < -95) {
      navigator.vibrate?.(15);
      tr.locked = true;
      stopVoiceRecording(true);
    } else if (dy < -70) {
      navigator.vibrate?.(12);
      tr.locked = true;
      setIsRecordLocked(true);
      setRecordSlideX(0);
      setRecordSlideY(0);
    }
  };

  const handleMicTouchEnd = () => {
    const tr = recordTouchRef.current;
    if (!tr) return;
    if (tr.locked || isRecordLocked) {
      recordTouchRef.current = null;
      return;
    }
    const heldMs = Date.now() - tr.startAt;
    recordTouchRef.current = null;
    if (heldMs < 300) {
      // Quick tap switches to locked recording mode
      setIsRecordLocked(true);
      setRecordSlideX(0);
      setRecordSlideY(0);
    } else if (isRecording) {
      stopVoiceRecording(false);
    }
  };

  const handleCreatePoll = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChannelId) return;
    const question = pollQuestion.trim();
    const opts = pollOptions.map((o) => o.trim()).filter(Boolean);
    if (!question || opts.length < 2) return;
    socketClient.sendMessage(activeChannelId, '', null, [], {
      question,
      options: opts,
      allowMultiple: pollAllowMultiple
    });
    setPollQuestion('');
    setPollOptions(['', '']);
    setPollAllowMultiple(false);
    setPollOpen(false);
  };

  const handleSendThreadMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThreadId || !threadInput.trim()) return;
    const threadChannelId = `thread:${activeThreadId}`;
    const text = threadInput.trim();
    addMessage(threadChannelId, text);
    socketClient.sendMessage(threadChannelId, text);
    setThreadInput('');
  };

  const jumpToMessage = (messageId: string, targetChannelId?: string) => {
    const doScroll = () => {
      const el = document.querySelector(`[data-message-id="${messageId}"]`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setHighlightedId(messageId);
        setTimeout(() => setHighlightedId(null), 1800);
      }
    };

    if (targetChannelId && targetChannelId !== activeChannelId) {
      setActiveChannel(targetChannelId);
      setTimeout(doScroll, 150);
    } else {
      doScroll();
    }
  };

  const openPins = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!activeChannelId) return;
    setBookmarksOpen(false);
    const nextOpen = !pinsOpen;
    setPinsOpen(nextOpen);
    if (nextOpen) {
      setPinsLoading(true);
      try {
        const res = await api.getPinnedMessages(activeChannelId);
        setPinnedList(res.messages);
      } catch (err) {
        console.error('Failed to load pins:', err);
      } finally {
        setPinsLoading(false);
      }
    }
  };

  const openBookmarks = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setPinsOpen(false);
    const nextOpen = !bookmarksOpen;
    setBookmarksOpen(nextOpen);
    if (nextOpen) {
      setBookmarksLoading(true);
      try {
        const res = await api.getBookmarks();
        setBookmarksList(res.bookmarks);
      } catch (err) {
        console.error('Failed to load bookmarks:', err);
      } finally {
        setBookmarksLoading(false);
      }
    }
  };

  const parseSearchFilters = (raw: string) => {
    let text = raw;
    let from: string | undefined;
    let mentions: string | undefined;
    let inChannel: string | undefined;
    let has: 'file' | 'image' | 'link' | undefined;
    let before: number | undefined;
    let after: number | undefined;

    text = text.replace(/(?:от|from):\s*@?([^\s]+)/gi, (_, u) => {
      from = u;
      return '';
    });
    text = text.replace(/(?:упоминает|mentions):\s*@?([^\s]+)/gi, (_, u) => {
      mentions = u;
      return '';
    });
    text = text.replace(/(?:в|in):\s*#?([^\s]+)/gi, (_, ch) => {
      inChannel = ch;
      return '';
    });
    text = text.replace(/(?:есть|has):\s*(файл|file|картинка|изображение|image|ссылка|link)/gi, (_, kind) => {
      const k = String(kind).toLowerCase();
      if (k === 'файл' || k === 'file') has = 'file';
      else if (k === 'картинка' || k === 'изображение' || k === 'image') has = 'image';
      else if (k === 'ссылка' || k === 'link') has = 'link';
      return '';
    });
    text = text.replace(/(?:до|before):\s*(\d{4}-\d{2}-\d{2})/gi, (_, d) => {
      const ts = Date.parse(`${d}T23:59:59.999Z`);
      if (Number.isFinite(ts)) before = ts;
      return '';
    });
    text = text.replace(/(?:после|after):\s*(\d{4}-\d{2}-\d{2})/gi, (_, d) => {
      const ts = Date.parse(`${d}T00:00:00.000Z`);
      if (Number.isFinite(ts)) after = ts;
      return '';
    });

    return { q: text.replace(/\s+/g, ' ').trim(), from, mentions, inChannel, has, before, after };
  };

  const renderHighlightedSnippet = (text: string, query: string) => {
    const cleanQ = query.trim();
    if (!cleanQ) return text;
    const escaped = cleanQ.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const parts = text.split(new RegExp(`(${escaped})`, 'gi'));
    return parts.map((part, idx) =>
      part.toLowerCase() === cleanQ.toLowerCase() ? (
        <mark key={idx} className="bg-amber-400/35 text-amber-200 rounded px-0.5">
          {part}
        </mark>
      ) : (
        <React.Fragment key={idx}>{part}</React.Fragment>
      )
    );
  };

  const runSearch = async (rawQuery: string, overrideScope?: 'channel' | 'server' | 'global') => {
    if (!rawQuery.trim() || (!activeServerId && !activeChannelId)) return;
    const effectiveScope = overrideScope || (isDm && searchScope === 'server' ? 'channel' : searchScope);
    setSearchOpen(true);
    setSearchLoading(true);
    try {
      const parsed = parseSearchFilters(rawQuery);
      const res =
        effectiveScope === 'global'
          ? await api.searchGlobalMessages(parsed.q, {
              from: parsed.from,
              mentions: parsed.mentions,
              inChannel: parsed.inChannel,
              has: parsed.has,
              before: parsed.before,
              after: parsed.after
            })
          : effectiveScope === 'server' && activeServerId && activeServerId !== 'home'
            ? await api.searchServerMessages(activeServerId, parsed.q, {
                from: parsed.from,
                mentions: parsed.mentions,
                inChannel: parsed.inChannel,
                has: parsed.has,
                before: parsed.before,
                after: parsed.after
              })
            : await api.searchChannelMessages(activeChannelId!, parsed.q, {
                from: parsed.from,
                mentions: parsed.mentions,
                has: parsed.has,
                before: parsed.before,
                after: parsed.after
              });
      setSearchResults(res.messages);
    } catch (err) {
      console.error('Search error:', err);
    } finally {
      setSearchLoading(false);
    }
  };

  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await runSearch(searchQuery);
  };

  const handleLoadOlder = async () => {
    if (!activeChannelId || loadingOlder || messages.length === 0) return;
    const oldestTs = messages.find((m) => m.createdAt)?.createdAt;
    if (!oldestTs) return;
    setLoadingOlder(true);
    try {
      const res = await api.getChannelMessages(activeChannelId, oldestTs, 50);
      prependMessages(activeChannelId, res.messages, res.hasMore);
    } catch (err) {
      console.error('Failed to load older messages:', err);
    } finally {
      setLoadingOlder(false);
    }
  };

  const ctxMessage = contextMenu ? messagesById.get(contextMenu.messageId) : undefined;
  const ctxIsOwn = Boolean(ctxMessage?.authorId && ctxMessage.authorId === currentUser?.id);
  const ctxCanDelete = ctxIsOwn || canModerate || !ctxMessage?.authorId;
  const ctxCanPin = ctxIsOwn || canModerate;

  const typingList = (activeChannelId && typingByChannel[activeChannelId]) || [];
  const typingText =
    typingList.length === 1
      ? `${typingList[0].displayName} печатает...`
      : typingList.length === 2
        ? `${typingList[0].displayName} и ${typingList[1].displayName} печатают...`
        : typingList.length > 2
          ? 'Несколько человек печатают...'
          : '';

  const hasMore = Boolean(activeChannelId && hasMoreByChannel[activeChannelId]);

  return (
    <div
      className="flex-1 flex min-w-0 overflow-hidden bg-[var(--bg-primary)] relative"
      onDragOver={(e) => {
        e.preventDefault();
        if (!dragOver) setDragOver(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragOver(false);
      }}
      onDrop={handleDrop}
    >
      {dragOver && (
        <div className="absolute inset-0 z-50 bg-discord-blue/30 backdrop-blur-xs border-4 border-dashed border-discord-blue flex flex-col items-center justify-center pointer-events-none">
          <Upload className="w-12 h-12 text-white mb-2" />
          <div className="text-xl font-bold text-white">Перетащите файлы, чтобы отправить в #{channelName}</div>
        </div>
      )}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Header */}
        <div className="pt-safe md:pt-0 bg-[var(--bg-primary)] shadow-[var(--header-shadow)] flex-shrink-0 z-10 relative">
        <div className="h-[52px] md:h-12 flex items-center justify-between px-2.5 md:px-4 gap-2 md:gap-3 min-w-0">
          <div className="flex items-center gap-1.5 md:gap-2 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Назад к списку каналов"
              className="md:hidden text-gray-200 hover:text-white active:bg-white/10 rounded-full cursor-pointer flex-shrink-0 p-1.5"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            {isDm && otherDmUser ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setUserPopout({
                    rect: e.currentTarget.getBoundingClientRect(),
                    member: otherDmUser,
                    position: 'right'
                  });
                }}
                title="Открыть профиль"
                className="flex items-center gap-2 min-w-0 hover:bg-[var(--bg-modifier-hover)] px-1 py-1 rounded cursor-pointer transition-colors"
              >
                <div className="w-7 h-7 md:w-6 md:h-6 rounded-full bg-discord-blue flex items-center justify-center text-white text-xs font-bold overflow-hidden flex-shrink-0">
                  {otherDmUser.avatarUrl ? (
                    <img src={resolveAssetUrl(otherDmUser.avatarUrl)} alt={channelName} className="w-full h-full object-cover" />
                  ) : (
                    channelName.charAt(0).toUpperCase()
                  )}
                </div>
                <div className="min-w-0 text-left">
                  <div className="font-bold text-gray-100 truncate max-w-[200px] md:max-w-[240px] leading-tight">{channelName}</div>
                </div>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (window.innerWidth < 1024) {
                    setMobileMembersOpen(!mobileMembersOpen);
                  }
                }}
                className="flex items-center gap-1.5 min-w-0 text-left lg:cursor-default cursor-pointer"
              >
                {currentChannel?.isPrivate ? (
                  <Lock className="w-5 h-5 text-discord-gray-400 flex-shrink-0" />
                ) : (
                  <Hash className="w-5 h-5 text-discord-gray-400 flex-shrink-0" />
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-0.5">
                    <span className="font-bold text-gray-100 truncate max-w-[180px] md:max-w-[260px] leading-tight">{channelName}</span>
                    <ChevronRight className="w-3.5 h-3.5 text-discord-gray-400 md:hidden flex-shrink-0" />
                  </div>
                  {activeServer && (
                    <div className="md:hidden text-[11px] text-discord-gray-400 flex items-center gap-1 leading-tight">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block flex-shrink-0" />
                      <span>
                        {
                          activeServer.members.filter((m) => {
                            const u = users.find((x) => x.id === m.userId) || (currentUser?.id === m.userId ? currentUser : undefined);
                            return u && u.status !== 'offline' && u.status !== 'invisible';
                          }).length
                        }{' '}
                        в сети
                      </span>
                    </div>
                  )}
                </div>
              </button>
            )}
            {!isDm && currentChannel?.topic && (
              <>
                <span className="w-[1px] h-5 bg-white/[0.1] flex-shrink-0 hidden sm:block" />
                <span
                  className="text-xs text-discord-gray-400 truncate min-w-0 hidden sm:block"
                  title={currentChannel.topic}
                >
                  {currentChannel.topic}
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2.5 text-discord-gray-400 flex-shrink-0">
            {isDm && activeDm && (
              <>
                <button
                  type="button"
                  onClick={async () => {
                    const ongoing = (voiceStates[activeDm.id] || []).length > 0;
                    await voiceManager.joinChannel(activeDm.id);
                    if (!ongoing) {
                      socketClient.ringCall(activeDm.id, false);
                    }
                  }}
                  title={(voiceStates[activeDm.id] || []).length > 0 ? 'Присоединиться к звонку' : 'Начать голосовой звонок'}
                  className="flex items-center hover:text-emerald-400 cursor-pointer transition-colors active:scale-95"
                >
                  <PhoneCall className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const ongoing = (voiceStates[activeDm.id] || []).length > 0;
                    await voiceManager.joinChannel(activeDm.id);
                    if (!ongoing) {
                      socketClient.ringCall(activeDm.id, true);
                    }
                    if (!useAppStore.getState().isCameraOn) {
                      await voiceManager.toggleCamera();
                    }
                  }}
                  title="Начать видеозвонок"
                  className="flex items-center hover:text-emerald-400 cursor-pointer transition-colors active:scale-95"
                >
                  <Video className="w-5 h-5" />
                </button>
                {otherDmUser && (
                  <button
                    type="button"
                    onClick={() => setProfileModalUserId(otherDmUser.id, 'about')}
                    title="Полный профиль пользователя"
                    className="hidden md:flex items-center hover:text-white cursor-pointer transition-colors active:scale-95"
                  >
                    <UserIcon className="w-5 h-5" />
                  </button>
                )}
              </>
            )}
            <div className="relative hidden md:block">
              <button
                type="button"
                onClick={openPins}
                title="Закреплённые сообщения"
                className={cn(
                  'flex items-center hover:text-gray-200 cursor-pointer transition-colors',
                  pinsOpen && 'text-white'
                )}
              >
                <Pin className="w-5 h-5" />
              </button>

              {pinsOpen && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="absolute right-0 top-9 w-[380px] max-w-[calc(100vw-24px)] max-h-[420px] bg-[#1a1b1f] border border-white/[0.08] rounded-xl shadow-[0_16px_48px_rgba(0,0,0,0.65)] overflow-hidden flex flex-col z-50 animate-popout-in"
                >
                  <div className="px-4 py-3 bg-[#232428] border-b border-[#1e1f22] font-bold text-white text-sm flex items-center justify-between">
                    <span>Закреплённые сообщения</span>
                    <button type="button" onClick={() => setPinsOpen(false)} className="text-discord-gray-400 hover:text-white cursor-pointer">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-2 scrollbar-thin">
                    {pinsLoading ? (
                      <div className="text-sm text-discord-gray-400 text-center py-6">Загрузка...</div>
                    ) : pinnedList.length === 0 ? (
                      <div className="text-sm text-discord-gray-400 text-center py-6">
                        В этом канале пока нет закреплённых сообщений.
                      </div>
                    ) : (
                      pinnedList.map((pm) => (
                        <div
                          key={pm.id}
                          onClick={() => {
                            setPinsOpen(false);
                            jumpToMessage(pm.id);
                          }}
                          className="p-3 rounded bg-[#313338] hover:bg-[#383a40] cursor-pointer border border-[#1e1f22]"
                        >
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span className="font-semibold text-white text-xs">{pm.author?.name}</span>
                            <span className="text-[11px] text-discord-gray-400">
                              {formatMessageTimestamp(pm.createdAt, pm.timestamp)}
                            </span>
                          </div>
                          <div className="text-sm text-gray-200 line-clamp-3 break-words">{pm.content}</div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
            {!isDm && (
              <div className="relative hidden md:block">
                <button
                  type="button"
                  onClick={openBookmarks}
                  title="Входящие (Упоминания, Непрочитанные, Закладки)"
                  className={cn(
                    'relative flex items-center hover:text-gray-200 cursor-pointer transition-colors',
                    bookmarksOpen && 'text-white'
                  )}
                >
                  <Inbox className="w-5 h-5" />
                  {inboxStats.unreadChannels.length > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-[#f23f43]" />
                  )}
                </button>

                {bookmarksOpen && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="absolute right-0 top-9 w-[410px] max-w-[calc(100vw-24px)] max-h-[470px] bg-[#1a1b1f] border border-white/[0.08] rounded-xl shadow-[0_16px_48px_rgba(0,0,0,0.65)] overflow-hidden flex flex-col z-50 animate-popout-in"
                >
                  <div className="px-4 py-2.5 bg-[#15161a] border-b border-white/[0.06] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      {(
                        [
                          { id: 'mentions', label: `Упоминания (${inboxStats.mentions.length})` },
                          { id: 'unread', label: `Непрочитанные (${inboxStats.unreadChannels.length})` },
                          { id: 'bookmarks', label: 'Закладки' }
                        ] as const
                      ).map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setInboxTab(t.id)}
                          className={cn(
                            'px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer transition-colors',
                            inboxTab === t.id
                              ? 'bg-discord-blue text-white'
                              : 'text-discord-gray-400 hover:text-white hover:bg-white/[0.06]'
                          )}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                    <button type="button" onClick={() => setBookmarksOpen(false)} className="text-discord-gray-400 hover:text-white cursor-pointer">
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-2 scrollbar-thin">
                    {inboxTab === 'mentions' ? (
                      inboxStats.mentions.length === 0 ? (
                        <div className="text-sm text-discord-gray-400 text-center py-8">
                          Упоминаний пока нет.
                        </div>
                      ) : (
                        inboxStats.mentions.map(({ msg, channelId, channelLabel, serverId }) => (
                          <div
                            key={msg.id}
                            onClick={() => {
                              setBookmarksOpen(false);
                              if (serverId) setActiveServer(serverId);
                              else setActiveDm(channelId);
                              setTimeout(() => jumpToMessage(msg.id, channelId), 80);
                            }}
                            className="p-3 rounded-lg bg-[#222328] hover:bg-[#2a2c34] cursor-pointer border border-white/[0.06]"
                          >
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <span className="text-[11px] font-medium text-[#99a5ff] truncate">{channelLabel}</span>
                              <span className="text-[10px] text-discord-gray-400">
                                {formatMessageTimestamp(msg.createdAt, msg.timestamp)}
                              </span>
                            </div>
                            <div className="text-xs font-semibold text-white mb-0.5">{msg.author?.name}</div>
                            <div className="text-sm text-gray-200 line-clamp-2 break-words">{msg.content}</div>
                          </div>
                        ))
                      )
                    ) : inboxTab === 'unread' ? (
                      inboxStats.unreadChannels.length === 0 ? (
                        <div className="text-sm text-discord-gray-400 text-center py-8">
                          Всё прочитано!
                        </div>
                      ) : (
                        <>
                          <div className="flex justify-end mb-1">
                            <button
                              type="button"
                              onClick={() => {
                                for (const uc of inboxStats.unreadChannels) {
                                  markChannelAsRead(uc.channelId);
                                }
                              }}
                              className="text-xs text-[#00a8fc] hover:underline cursor-pointer"
                            >
                              Прочитать все
                            </button>
                          </div>
                          {inboxStats.unreadChannels.map((uc) => (
                            <div
                              key={uc.channelId}
                              onClick={() => {
                                setBookmarksOpen(false);
                                if (uc.isDm) setActiveDm(uc.channelId);
                                else if (uc.serverId) {
                                  setActiveServer(uc.serverId);
                                  setActiveChannel(uc.channelId);
                                }
                              }}
                              className="p-3 rounded-lg bg-[#222328] hover:bg-[#2a2c34] cursor-pointer border border-white/[0.06] flex items-center justify-between gap-2"
                            >
                              <span className="text-sm font-medium text-white truncate">{uc.label}</span>
                              <span className="px-2 py-0.5 rounded-full bg-[#f23f43] text-[11px] font-bold text-white tabular-nums">
                                {uc.count}
                              </span>
                            </div>
                          ))}
                        </>
                      )
                    ) : bookmarksLoading ? (
                      <div className="text-sm text-discord-gray-400 text-center py-6">Загрузка...</div>
                    ) : bookmarksList.length === 0 ? (
                      <div className="text-sm text-discord-gray-400 text-center py-6">
                        У вас пока нет сохранённых сообщений.
                      </div>
                    ) : (
                      bookmarksList.map((bm) => (
                        <div
                          key={bm.message.id}
                          onClick={() => {
                            setBookmarksOpen(false);
                            if (bm.isDm) {
                              setActiveDm(bm.channelId);
                            } else if (bm.serverId) {
                              setActiveServer(bm.serverId);
                              setActiveChannel(bm.channelId);
                            }
                            setTimeout(() => jumpToMessage(bm.message.id, bm.channelId), 80);
                          }}
                          className="p-3 rounded-lg bg-[#222328] hover:bg-[#2a2c34] cursor-pointer border border-white/[0.06] group"
                        >
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span className="text-[11px] font-medium text-[#99a5ff] truncate">
                              {bm.isDm ? 'Личные сообщения' : `${bm.serverName || 'Сервер'} • #${bm.channelName}`}
                            </span>
                            <button
                              type="button"
                              title="Убрать из избранного"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleBookmark(bm.message.id);
                                setBookmarksList((prev) => prev.filter((x) => x.message.id !== bm.message.id));
                              }}
                              className="text-discord-gray-400 hover:text-red-400 opacity-0 group-hover:opacity-100 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <div className="flex items-center justify-between gap-2 mb-0.5">
                            <span className="font-semibold text-white text-xs">{bm.message.author?.name}</span>
                            <span className="text-[10px] text-discord-gray-400">
                              {formatMessageTimestamp(bm.message.createdAt, bm.message.timestamp)}
                            </span>
                          </div>
                          <div className="text-sm text-gray-200 line-clamp-3 break-words">
                            {bm.message.content || 'Медиа / опрос'}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
              </div>
            )}
            {!isDm && (
              <button
                type="button"
                onClick={() => {
                  if (window.innerWidth < 1024) {
                    setMobileMembersOpen(!mobileMembersOpen);
                  } else {
                    toggleMembersSidebar();
                  }
                }}
                title={showMembersSidebar ? 'Скрыть список участников' : 'Показать список участников'}
                className={cn(
                  'hidden md:flex items-center hover:text-gray-200 cursor-pointer transition-colors active:scale-95',
                  (showMembersSidebar || mobileMembersOpen) && 'text-white'
                )}
              >
                <Users className="w-5 h-5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setSearchOpen((v) => !v)}
              aria-label="Поиск"
              className="md:hidden flex items-center hover:text-white cursor-pointer p-1"
            >
              <Search className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => {
                setThreadsBrowserOpen((v) => !v);
                setHeaderMoreOpen(false);
              }}
              title="Активные ветки канала"
              className={cn(
                'relative hidden sm:flex items-center hover:text-gray-200 cursor-pointer transition-colors active:scale-95 p-1 rounded hover:bg-white/[0.06]',
                threadsBrowserOpen && 'text-white bg-white/[0.06]'
              )}
            >
              <GitBranch className="w-4.5 h-4.5" />
              {(() => {
                const count = messages.filter(
                  (m) => m.type !== 'divider' && (messagesByChannel[`thread:${m.id}`] || []).length > 0
                ).length;
                return count > 0 ? (
                  <span className="ml-1 text-[10px] font-bold px-1 rounded bg-discord-blue/30 text-[#c9d1ff] tabular-nums">
                    {count}
                  </span>
                ) : null;
              })()}
            </button>

            <form onSubmit={handleSearchSubmit} className="relative hidden sm:block">
              <>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Поиск"
                  className="bg-[var(--bg-tertiary)] text-xs text-[var(--text-normal)] pl-2.5 pr-7 py-1 rounded-[4px] w-36 focus:w-52 transition-all outline-none"
                />
                <button type="submit" className="absolute right-1.5 top-1 text-discord-gray-400 hover:text-white cursor-pointer">
                  <Search className="w-3.5 h-3.5" />
                </button>
                {!searchOpen && searchFromCandidates.length > 0 && (
                  <div className="absolute right-0 top-8 w-64 bg-[#1e1f22] border border-white/[0.08] rounded-xl shadow-[0_16px_48px_rgba(0,0,0,0.65)] p-1.5 z-50 flex flex-col gap-0.5">
                    <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-discord-gray-400">
                      Пользователи
                    </div>
                    {searchFromCandidates.map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        onMouseDown={(ev) => {
                          ev.preventDefault();
                          selectSearchAuthor(u.username);
                        }}
                        className="flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-[#35373c] text-left cursor-pointer transition-colors"
                      >
                        <div className="w-7 h-7 rounded-full bg-discord-blue flex items-center justify-center text-white text-xs font-bold overflow-hidden flex-shrink-0">
                          {u.avatarUrl ? (
                            <img src={resolveAssetUrl(u.avatarUrl)} alt={u.displayName} className="w-full h-full object-cover" />
                          ) : (
                            (u.displayName || u.username).charAt(0).toUpperCase()
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-white truncate">{u.displayName}</div>
                          <div className="text-[11px] text-discord-gray-400 truncate">@{u.username}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </>
            </form>

            <div className="relative" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={() => setHeaderMoreOpen((v) => !v)}
                title="Дополнительные действия"
                className={cn(
                  'flex items-center hover:text-gray-200 cursor-pointer transition-colors active:scale-95 p-1 rounded hover:bg-white/[0.06]',
                  headerMoreOpen && 'text-white bg-white/[0.06]'
                )}
              >
                <MoreHorizontal className="w-5 h-5" />
              </button>

              {headerMoreOpen && (
                <div className="absolute right-0 top-9 w-60 bg-[#1a1b1f] border border-white/[0.08] rounded-xl shadow-[0_16px_48px_rgba(0,0,0,0.65)] p-1.5 flex flex-col gap-0.5 text-sm z-50 animate-popout-in">
                  {activeChannelId && (
                    <button
                      type="button"
                      onClick={() => {
                        toggleMuteChannel(activeChannelId);
                        setHeaderMoreOpen(false);
                      }}
                      className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-gray-200 hover:bg-white/[0.07] text-left cursor-pointer"
                    >
                      {mutedChannels[activeChannelId] ? (
                        <Bell className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <BellOff className="w-4 h-4 text-discord-gray-400" />
                      )}
                      <span>
                        {mutedChannels[activeChannelId] ? 'Включить уведомления' : 'Отключить уведомления'}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setHeaderMoreOpen(false);
                      setSearchOpen(false);
                      setActiveThreadId(null);
                      setMediaOpen((v) => !v);
                    }}
                    className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-gray-200 hover:bg-white/[0.07] text-left cursor-pointer"
                  >
                    <ImageIcon className="w-4 h-4 text-discord-gray-400" />
                    <span>Медиа, файлы и ссылки</span>
                  </button>

                  {!isDm && canModerate && (
                    <button
                      type="button"
                      onClick={() => {
                        setHeaderMoreOpen(false);
                        setPurgeOpen(true);
                      }}
                      className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-red-400 hover:bg-red-500/15 text-left cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Очистить сообщения (Purge)</span>
                    </button>
                  )}

                  {activeChannelId && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setHeaderMoreOpen(false);
                          const rows = messages.filter((m) => m.type !== 'divider');
                          const lines = rows.map((m) => {
                            const dt = m.createdAt ? new Date(m.createdAt).toLocaleString('ru-RU') : m.timestamp;
                            const att = (m.attachments || []).map((a) => ` [${a.name}: ${a.url}]`).join('');
                            return `[${dt}] ${m.author?.name || 'Пользователь'}: ${m.content}${att}`;
                          });
                          const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement('a');
                          a.href = url;
                          a.download = `discovod-${channelName}-${new Date().toISOString().slice(0, 10)}.txt`;
                          a.click();
                          URL.revokeObjectURL(url);
                        }}
                        className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-gray-200 hover:bg-white/[0.07] text-left cursor-pointer"
                      >
                        <Download className="w-4 h-4 text-discord-gray-400" />
                        <span>Экспорт истории (.txt)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setHeaderMoreOpen(false);
                          const rows = messages
                            .filter((m) => m.type !== 'divider')
                            .map((m) => ({
                              id: m.id,
                              author: m.author?.name || 'Пользователь',
                              content: m.content,
                              createdAt: m.createdAt,
                              attachments: m.attachments || []
                            }));
                          const blob = new Blob([JSON.stringify({ channel: channelName, messages: rows }, null, 2)], {
                            type: 'application/json;charset=utf-8'
                          });
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement('a');
                          a.href = url;
                          a.download = `discovod-${channelName}-${new Date().toISOString().slice(0, 10)}.json`;
                          a.click();
                          URL.revokeObjectURL(url);
                        }}
                        className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-gray-200 hover:bg-white/[0.07] text-left cursor-pointer"
                      >
                        <Download className="w-4 h-4 text-discord-gray-400" />
                        <span>Экспорт истории (.json)</span>
                      </button>
                    </>
                  )}

                  {isDm && (
                    <button
                      type="button"
                      onClick={(e) => {
                        setHeaderMoreOpen(false);
                        openBookmarks(e);
                      }}
                      className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-gray-200 hover:bg-white/[0.07] text-left cursor-pointer"
                    >
                      <Inbox className="w-4 h-4 text-discord-gray-400" />
                      <span>Входящие и закладки</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setHeaderMoreOpen(false);
                      setHelpModalOpen(true);
                    }}
                    className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-gray-200 hover:bg-white/[0.07] text-left cursor-pointer"
                  >
                    <HelpCircle className="w-4 h-4 text-discord-gray-400" />
                    <span>Горячие клавиши и помощь</span>
                  </button>

                  {activeDm && activeDm.type === 'group' && (
                    <>
                      <div className="my-1 border-b border-white/[0.06]" />
                      <button
                        type="button"
                        onClick={async () => {
                          setHeaderMoreOpen(false);
                          const next = window.prompt('Новое название группы:', activeDm.name || '');
                          if (next === null) return;
                          try {
                            const res = await api.renameGroupDm(activeDm.id, next.trim() || null);
                            upsertDm(res.dm);
                          } catch (err) {
                            console.error(err);
                          }
                        }}
                        className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-gray-200 hover:bg-white/[0.07] text-left cursor-pointer"
                      >
                        <Pencil className="w-4 h-4 text-discord-gray-400" />
                        <span>Переименовать группу</span>
                      </button>
                      {currentUser && (
                        <button
                          type="button"
                          onClick={async () => {
                            setHeaderMoreOpen(false);
                            try {
                              await api.removeDmMember(activeDm.id, currentUser.id);
                              removeDm(activeDm.id);
                            } catch (err) {
                              console.error(err);
                            }
                          }}
                          className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-red-400 hover:bg-red-500/20 text-left cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                          <span>Покинуть группу</span>
                        </button>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
        </div>

        {/* Active DM Call Panel */}
        {isDm && activeDm && (voiceStates[activeDm.id] || []).length > 0 && (() => {
          const callParticipants = voiceStates[activeDm.id] || [];
          const inThisCall = activeVoiceChannelId === activeDm.id;
          const focusedCallP = focusedCallUserId
            ? callParticipants.find((p) => p.userId === focusedCallUserId)
            : undefined;
          const focusedScreenStream =
            focusedCallP && mediaVersion >= 0
              ? voiceManager.getScreenStreamForUser(focusedCallP.userId)
              : null;
          const focusedCameraStream =
            focusedCallP && mediaVersion >= 0
              ? voiceManager.getCameraStreamForUser(focusedCallP.userId)
              : null;
          const isWatchingFocused =
            Boolean(focusedCallP) &&
            focusedCallP?.userId !== currentUser?.id &&
            Boolean(focusedCallP?.screen) &&
            watchedStreamUserId === focusedCallP?.userId;
          const focusedStream =
            focusedCallP &&
            ((focusedCallP.userId === currentUser?.id && focusedScreenStream) || isWatchingFocused
              ? focusedScreenStream
              : focusedCameraStream);

          const toggleFullscreen = (container: HTMLElement | null) => {
            if (!container) return;
            if (document.fullscreenElement) {
              document.exitFullscreen().catch(() => {});
            } else {
              container.requestFullscreen?.().catch(() => {});
            }
          };

          return (
            <div className="bg-[#121317] border-b border-white/[0.06] px-4 py-3 flex flex-col gap-3 flex-shrink-0">
              {focusedCallP && focusedStream && (
                <div
                  onDoubleClick={(e) => toggleFullscreen(e.currentTarget)}
                  className="relative w-full max-w-4xl mx-auto h-[46vh] min-h-[220px] rounded-xl overflow-hidden bg-black border border-white/[0.1] group"
                >
                  <StreamVideo
                    stream={focusedStream}
                    muted={focusedCallP.userId === currentUser?.id}
                    className={focusedCallP.screen ? 'object-contain' : 'object-cover'}
                  />
                  {focusedCallP.screen && (
                    <span className="absolute top-2.5 left-2.5 px-1.5 py-0.5 rounded bg-red-600 text-[10px] font-bold uppercase text-white">
                      LIVE
                    </span>
                  )}
                  <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
                    {isWatchingFocused && (
                      <button
                        type="button"
                        onClick={() => {
                          voiceManager.stopWatchingStream();
                          setFocusedCallUserId(null);
                        }}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-red-600/85 hover:bg-red-600 text-xs text-white font-medium cursor-pointer"
                      >
                        <EyeOff className="w-3.5 h-3.5" />
                        Прекратить просмотр
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => toggleFullscreen(e.currentTarget.parentElement?.parentElement || null)}
                      title="Во весь экран"
                      className="p-1.5 rounded-md bg-black/65 hover:bg-black/85 text-white cursor-pointer"
                    >
                      <Maximize2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setFocusedCallUserId(null)}
                      title="Свернуть"
                      className="p-1.5 rounded-md bg-black/65 hover:bg-black/85 text-white cursor-pointer"
                    >
                      <Minimize2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-center gap-3 flex-wrap">
                {callParticipants.map((p) => (
                  <DmCallParticipantTile
                    key={p.userId}
                    participant={p}
                    inThisCall={inThisCall}
                    isFocused={focusedCallUserId === p.userId}
                    onToggleFocus={(hasStream) => {
                      if (hasStream) setFocusedCallUserId((prev) => (prev === p.userId ? null : p.userId));
                    }}
                    onWatchStream={() => {
                      voiceManager.watchStream(p.userId);
                      setFocusedCallUserId(p.userId);
                    }}
                    onStopWatchStream={() => {
                      voiceManager.stopWatchingStream();
                      if (focusedCallUserId === p.userId) setFocusedCallUserId(null);
                    }}
                    onToggleFullscreen={toggleFullscreen}
                  />
                ))}
              </div>
              <div className="flex items-center justify-center gap-2">
                {inThisCall ? (
                  <>
                    <button
                      type="button"
                      onClick={() => voiceManager.toggleCamera()}
                      title={isCameraOn ? 'Выключить камеру' : 'Включить камеру'}
                      className={cn(
                        'w-10 h-10 rounded-full flex items-center justify-center cursor-pointer transition-all active:scale-95',
                        isCameraOn ? 'bg-white text-black' : 'bg-[#222328] text-gray-200 hover:bg-[#353740]'
                      )}
                    >
                      {isCameraOn ? <VideoOff className="w-4 h-4" /> : <Video className="w-4 h-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        isScreenSharing ? voiceManager.stopScreenShare() : setDmShareModalOpen(true)
                      }
                      title={isScreenSharing ? 'Остановить трансляцию экрана' : 'Демонстрация экрана'}
                      className={cn(
                        'w-10 h-10 rounded-full flex items-center justify-center cursor-pointer transition-all active:scale-95',
                        isScreenSharing ? 'bg-discord-blue text-white' : 'bg-[#222328] text-gray-200 hover:bg-[#353740]'
                      )}
                    >
                      {isScreenSharing ? <MonitorOff className="w-4 h-4" /> : <MonitorUp className="w-4 h-4" />}
                    </button>
                    <ScreenShareModal
                      isOpen={dmShareModalOpen && !isScreenSharing}
                      channelName={`Звонок с ${channelName}`}
                      onClose={() => setDmShareModalOpen(false)}
                    />
                    <button
                      type="button"
                      onClick={() => voiceManager.leaveChannel()}
                      title="Завершить звонок"
                      className="w-10 h-10 rounded-full bg-red-500 hover:bg-red-600 text-white flex items-center justify-center cursor-pointer transition-all active:scale-95"
                    >
                      <PhoneOff className="w-4 h-4" />
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => voiceManager.joinChannel(activeDm.id)}
                    className="px-4 py-1.5 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold cursor-pointer transition-all active:scale-95 flex items-center gap-1.5"
                  >
                    <PhoneCall className="w-4 h-4" />
                    Присоединиться к звонку
                  </button>
                )}
              </div>
            </div>
          );
        })()}

        {/* Messages */}
        <div className="flex-1 min-h-0 relative flex flex-col">
        <div
          ref={messagesContainerRef}
          onScroll={(e) => {
            const el = e.currentTarget;
            const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
            const up = distFromBottom > 220;
            if (up !== isScrolledUpRef.current) {
              isScrolledUpRef.current = up;
              setIsScrolledUp(up);
              if (!up) setUnreadBelowCount(0);
            }
          }}
          className="flex-1 overflow-y-auto flex flex-col pt-4 scrollbar-thin"
        >
          {hasMore && (
            <div className="flex justify-center mb-3">
              <button
                type="button"
                disabled={loadingOlder}
                onClick={handleLoadOlder}
                className="px-3 py-1.5 rounded bg-discord-gray-700 hover:bg-discord-gray-500 text-xs text-gray-200 cursor-pointer flex items-center gap-1.5"
              >
                {loadingOlder && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Загрузить более ранние сообщения
              </button>
            </div>
          )}

          {/* Welcome Header */}
          <div className="mt-4 mb-4 px-4">
            <div className="w-[68px] h-[68px] bg-discord-gray-500 rounded-full flex items-center justify-center mb-4">
              <Hash className="w-10 h-10 text-white" />
            </div>
            <h1 className="text-3xl font-bold text-white mb-2">Добро пожаловать в #{channelName}!</h1>
            <p className="text-discord-gray-400 text-[15px]">
              Это начало истории канала <span className="font-medium text-discord-gray-300">#{channelName}</span>.
            </p>
          </div>

          {(() => {
            const dividerCutoff = activeChannelId ? (unreadDividerAt[activeChannelId] || 0) : 0;
            const firstUnread = dividerCutoff > 0
              ? messages.find(
                  (m) =>
                    m.type !== 'divider' &&
                    (m.createdAt || 0) > dividerCutoff &&
                    (!m.authorId || m.authorId !== currentUser?.id)
                )
              : undefined;
            const firstUnreadId = firstUnread?.id;

            return (
              <>
                {firstUnreadId && activeChannelId && (
                  <div className="sticky top-0 z-20 mx-3 mb-2 px-3 py-1.5 rounded-lg bg-[#5865f2] text-white text-xs font-medium flex items-center justify-between gap-3 shadow-lg">
                    <button
                      type="button"
                      onClick={() => {
                        const el = document.getElementById('unread-divider');
                        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                      }}
                      className="hover:underline cursor-pointer truncate"
                    >
                      Есть непрочитанные сообщения — перейти к новым
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        clearUnreadDivider(activeChannelId);
                        markChannelAsRead(activeChannelId);
                      }}
                      className="px-2 py-0.5 rounded bg-white/20 hover:bg-white/30 text-[11px] font-semibold cursor-pointer flex-shrink-0"
                    >
                      Прочитано
                    </button>
                  </div>
                )}
                {messages.map((msg, idx) => {
                  if (msg.type === 'divider') {
                    return <DateDivider key={msg.id} date={msg.date!} />;
                  }
                  const prevMsg = idx > 0 ? messages[idx - 1] : undefined;
                  const showUnreadHere = msg.id === firstUnreadId;
                  const computedGroupStart = shouldStartMessageGroup(msg, prevMsg, showUnreadHere);
                  const threadMsgs = messagesByChannel[`thread:${msg.id}`] || [];
                  return (
                    <React.Fragment key={msg.id}>
                      {showUnreadHere && (
                        <div id="unread-divider" className="flex items-center gap-2 px-4 my-2 select-none">
                          <div className="flex-1 h-[1px] bg-[#f23f43]" />
                          <span className="px-1.5 py-0.5 rounded bg-[#f23f43] text-[10px] font-bold uppercase text-white leading-none tracking-wider">
                            НОВОЕ
                          </span>
                        </div>
                      )}
                  <MessageItem
                    message={msg}
                    repliedMessage={msg.replyToId ? messagesById.get(msg.replyToId) : undefined}
                    isHighlighted={highlightedId === msg.id}
                    isEditing={editingMessageId === msg.id}
                    isGroupStart={computedGroupStart}
                    canModerate={canModerate}
                    onStartEdit={(id) => setEditingMessageId(id)}
                    onCancelEdit={() => setEditingMessageId(null)}
                    onSaveEdit={handleSaveEdit}
                    onReply={(m) => {
                      setReplyTo(m);
                      inputRef.current?.focus();
                    }}
                    onForward={(m) => {
                      setForwardingMessage(m);
                      setForwardSearch('');
                      setForwardComment('');
                      setForwardedTargets({});
                    }}
                    onTogglePin={handleTogglePin}
                    onToggleReaction={handleToggleReaction}
                    onVotePoll={handleVotePoll}
                    onOpenThread={(m) => {
                      setSearchOpen(false);
                      setActiveThreadId(m.id);
                    }}
                    threadCount={threadMsgs.length}
                    onDelete={handleDeleteMessage}
                    onJumpToMessage={(id) => jumpToMessage(id)}
                    onLongPress={(m) => setMobileSheetMessageId(m.id)}
                  />
                </React.Fragment>
              );
            })}
              </>
            );
          })()}

          <div ref={messagesEndRef} className="h-4 flex-shrink-0"></div>
        </div>
        {isScrolledUp && (
          <button
            type="button"
            onClick={() => {
              setUnreadBelowCount(0);
              isScrolledUpRef.current = false;
              setIsScrolledUp(false);
              scrollMessagesToBottom(true);
            }}
            aria-label="Прокрутить вниз"
            className="absolute bottom-3 right-3 md:right-5 z-20 h-9 px-3 rounded-full bg-[#1e1f22]/95 hover:bg-[#2b2d31] border border-white/[0.12] shadow-[0_8px_24px_rgba(0,0,0,0.55)] text-gray-100 flex items-center gap-1.5 text-xs font-semibold cursor-pointer active:scale-95 transition-all animate-popout-in"
          >
            {unreadBelowCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-[#f23f43] text-white text-[10px] font-bold leading-none tabular-nums">
                {unreadBelowCount}
              </span>
            )}
            <ArrowDown className="w-4 h-4" />
          </button>
        )}
        </div>

        {/* Input area */}
        <div className="px-2.5 md:px-4 pb-[max(12px,env(safe-area-inset-bottom))] md:pb-6 pt-1.5 flex-shrink-0 relative chat-input-bar">
          {/* Emoji autocomplete */}
          {emojiQuery !== null && emojiCandidates.length > 0 && (
            <div className="mb-1.5 bg-[#2b2d31] border border-[#1e1f22] rounded-lg shadow-xl p-1.5 flex flex-col gap-0.5 max-w-md animate-popout-in">
              <div className="px-2 py-0.5 text-[10px] font-bold uppercase text-discord-gray-400">
                Эмодзи
              </div>
              {emojiCandidates.map((em) => (
                <button
                  key={em.key}
                  type="button"
                  onClick={() => insertEmojiCode(em.insert)}
                  className="flex items-center gap-2 px-2.5 py-1.5 rounded text-sm text-gray-200 hover:bg-[#3f4147] text-left cursor-pointer"
                >
                  {em.iconUrl && (
                    <img src={em.iconUrl} alt={em.label} className="w-5 h-5 object-contain flex-shrink-0" />
                  )}
                  <span className="font-medium truncate">{em.label}</span>
                </button>
              ))}
            </div>
          )}

          {/* /Slash commands autocomplete */}
          {slashQuery !== null && slashCandidates.length > 0 && (
            <div className="mb-1.5 bg-[#2b2d31] border border-[#1e1f22] rounded-lg shadow-xl p-1.5 flex flex-col gap-0.5 max-w-md max-h-[260px] overflow-y-auto scrollbar-thin animate-popout-in">
              <div className="px-2 py-0.5 text-[10px] font-bold uppercase text-discord-gray-400">
                Команды
              </div>
              {slashCandidates.map((cmd) => (
                <button
                  key={`${cmd.botId || 'sys'}:${cmd.name}`}
                  type="button"
                  onClick={() => insertSlashCommand(cmd.name)}
                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-sm text-gray-200 hover:bg-[#3f4147] text-left cursor-pointer transition-colors"
                >
                  <span className="flex items-center gap-1.5 flex-shrink-0">
                    <span className="font-mono font-semibold text-[#99a5ff]">{cmd.usage}</span>
                    {cmd.botId && (
                      <span className="bg-[#5865f2] text-white text-[9px] font-bold px-1 py-[1px] rounded uppercase">
                        БОТ
                      </span>
                    )}
                  </span>
                  <span className="text-xs text-discord-gray-400 truncate">{cmd.desc}</span>
                </button>
              ))}
            </div>
          )}

          {/* #Channel autocomplete */}
          {channelQuery !== null && channelCandidates.length > 0 && (
            <div className="mb-1.5 bg-[#2b2d31] border border-[#1e1f22] rounded-lg shadow-xl p-1.5 flex flex-col gap-0.5 max-w-md animate-popout-in">
              <div className="px-2 py-0.5 text-[10px] font-bold uppercase text-discord-gray-400">
                Каналы
              </div>
              {channelCandidates.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => insertChannelMention(ch.name)}
                  className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-sm text-gray-200 hover:bg-[#3f4147] text-left cursor-pointer transition-colors"
                >
                  {ch.type === 'voice' ? (
                    <Volume2 className="w-4 h-4 text-discord-gray-400 flex-shrink-0" />
                  ) : ch.isPrivate ? (
                    <Lock className="w-4 h-4 text-discord-gray-400 flex-shrink-0" />
                  ) : (
                    <Hash className="w-4 h-4 text-discord-gray-400 flex-shrink-0" />
                  )}
                  <span className="font-medium text-white truncate">{ch.name}</span>
                  {ch.categoryName && (
                    <span className="text-[11px] text-discord-gray-400 uppercase tracking-wide truncate ml-auto pl-2">
                      {ch.categoryName}
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}

          {/* Mention autocomplete */}
          {mentionQuery !== null && mentionCandidates.length > 0 && (
            <div className="mb-1.5 bg-[#2b2d31] border border-[#1e1f22] rounded-lg shadow-xl p-1.5 flex flex-col gap-0.5 max-w-md">
              <div className="px-2 py-0.5 text-[10px] font-bold uppercase text-discord-gray-400">
                Участники и роли
              </div>
              {mentionCandidates.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => insertMention(c.username)}
                  className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-sm text-gray-200 hover:bg-[#3f4147] text-left cursor-pointer transition-colors"
                >
                  {c.isSpecial ? (
                    <div className="w-7 h-7 rounded-full bg-discord-blue/25 text-discord-blue flex items-center justify-center text-sm font-bold flex-shrink-0">
                      @
                    </div>
                  ) : c.isRole ? (
                    <div
                      style={{ backgroundColor: `${c.roleColor || '#5865f2'}33` }}
                      className="w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0"
                    >
                      <span
                        style={{ backgroundColor: c.roleColor || '#5865f2' }}
                        className="w-3 h-3 rounded-full"
                      />
                    </div>
                  ) : (
                    <div className="w-7 h-7 rounded-full bg-discord-blue flex items-center justify-center text-white text-xs font-bold overflow-hidden flex-shrink-0">
                      {c.avatarUrl ? (
                        <img src={resolveAssetUrl(c.avatarUrl)} alt={c.displayName} className="w-full h-full object-cover" />
                      ) : (
                        (c.displayName || c.username).charAt(0).toUpperCase()
                      )}
                    </div>
                  )}
                  <span
                    style={c.isRole && c.roleColor ? { color: c.roleColor } : undefined}
                    className="font-semibold text-white truncate"
                  >
                    {c.isSpecial ? '@everyone' : c.isRole ? `@${c.username}` : c.displayName}
                  </span>
                  <span className="text-xs text-discord-gray-400 truncate ml-auto pl-2">
                    {c.isSpecial || c.isRole ? c.displayName : `@${c.username}`}
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* Pending attachments preview */}
          {pendingFiles.length > 0 && (
            <div className="mb-2 bg-[var(--bg-secondary)] rounded-[8px] p-3 flex flex-col gap-2 border border-[var(--border-subtle)]">
              <div className="flex items-center justify-between text-[11px] text-discord-gray-400 px-0.5">
                <span className="font-semibold text-gray-200">Выбрано файлов: {pendingFiles.length}</span>
                <span className="truncate ml-2">Нажмите 👁 чтобы скрыть под спойлер</span>
              </div>
              <div className="flex gap-3 overflow-x-auto">
                {pendingFiles.map((item, idx) => (
                  <div key={`${item.file.name}-${idx}`} className="relative w-28 flex-shrink-0 bg-[var(--bg-tertiary)] rounded-md p-2 flex flex-col items-center">
                    <button
                      type="button"
                      onClick={() =>
                        setPendingFiles((prev) =>
                          prev.map((p, i) => (i === idx ? { ...p, spoiler: !p.spoiler } : p))
                        )
                      }
                      title={item.spoiler ? 'Убрать спойлер' : 'Пометить как спойлер'}
                      className={cn(
                        'absolute -top-1.5 -left-1.5 w-5 h-5 rounded-full flex items-center justify-center cursor-pointer z-10 transition-colors',
                        item.spoiler
                          ? 'bg-amber-500 text-black'
                          : 'bg-[#1e1f22] text-gray-200 hover:bg-[#35373c] border border-white/15'
                      )}
                    >
                      {item.spoiler ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => removePendingFile(idx)}
                      className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-red-500 hover:bg-red-600 text-white flex items-center justify-center cursor-pointer z-10"
                    >
                      <X className="w-3 h-3" />
                    </button>
                    <div className="relative w-full h-16 mb-1 overflow-hidden rounded flex items-center justify-center">
                      {item.previewUrl ? (
                        <img
                          src={item.previewUrl}
                          alt={item.file.name}
                          className={cn(
                            'w-full h-full object-cover rounded transition-all',
                            item.spoiler && 'blur-md brightness-50 scale-110'
                          )}
                        />
                      ) : (
                        <FileText className={cn('w-8 h-8 text-discord-blue', item.spoiler && 'opacity-40')} />
                      )}
                      {item.spoiler && (
                        <span className="absolute px-1.5 py-0.5 rounded bg-black/85 text-[9px] font-bold uppercase tracking-wider text-white">
                          СПОЙЛЕР
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-gray-300 truncate w-full text-center">{item.file.name}</div>
                  </div>
                ))}
              </div>
              {uploadProgress !== null && (
                <div className="flex items-center gap-2">
                  <div className="flex-1 h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-discord-blue transition-all duration-150"
                      style={{ width: `${Math.min(100, Math.max(0, uploadProgress))}%` }}
                    />
                  </div>
                  <span className="text-[11px] text-discord-gray-300 tabular-nums w-9 text-right">
                    {Math.round(uploadProgress)}%
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Reply bar */}
          {replyTo && (
            <div className="bg-[var(--bg-secondary)] rounded-t-[8px] px-4 py-1.5 flex items-center justify-between text-xs text-discord-gray-300 border-b border-[var(--border-subtle)]">
              <div className="flex items-center gap-1.5 min-w-0">
                <MessageSquareReply className="w-3.5 h-3.5 text-discord-gray-400 flex-shrink-0" />
                <span>Ответ пользователю</span>
                <span className="font-bold text-white flex-shrink-0">{replyTo.author?.name}</span>
              </div>
              <button
                type="button"
                onClick={() => setReplyTo(null)}
                className="text-discord-gray-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          <div className={cn('bg-[#232428] md:bg-[var(--bg-input)] border border-white/[0.06] md:border-0 min-h-[44px] flex items-center px-3 md:px-4 gap-2.5 md:gap-3 relative', replyTo ? 'rounded-b-[20px] md:rounded-b-[8px]' : 'rounded-full md:rounded-[8px]')}>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files) addPendingFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <input
              ref={galleryInputRef}
              type="file"
              accept="image/*,video/*"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files) addPendingFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              disabled={!canAttachInChannel || !canSendInChannel}
              onClick={() => fileInputRef.current?.click()}
              title={canAttachInChannel ? 'Прикрепить файл' : 'Нет прав прикреплять файлы в этом канале'}
              className="w-6 h-6 bg-discord-gray-400 text-discord-gray-700 rounded-full flex items-center justify-center hover:text-white hover:bg-discord-blue transition-colors flex-shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={!canAttachInChannel || !canSendInChannel}
              onClick={() => galleryInputRef.current?.click()}
              title="Выбрать фото или видео"
              aria-label="Галерея"
              className="md:hidden w-6 h-6 text-discord-gray-300 hover:text-white flex items-center justify-center flex-shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ImageIcon className="w-5 h-5" />
            </button>
            {isRecording ? (
              <div className="flex-1 flex items-center justify-between gap-2.5 min-w-0 relative">
                {!isRecordLocked && (
                  <div
                    style={{ transform: `translate3d(0, ${Math.max(-64, recordSlideY * 0.6)}px, 0)` }}
                    className="md:hidden absolute right-0 -top-14 flex flex-col items-center gap-1 pointer-events-none"
                  >
                    <div
                      className={cn(
                        'w-9 h-9 rounded-full border flex items-center justify-center shadow-lg transition-colors',
                        recordSlideY < -45
                          ? 'bg-discord-blue border-discord-blue text-white'
                          : 'bg-[#1e1f22] border-white/15 text-gray-200'
                      )}
                    >
                      <Lock className="w-4 h-4" />
                    </div>
                  </div>
                )}
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse flex-shrink-0" />
                  <span className="tabular-nums text-xs font-semibold text-gray-100 flex-shrink-0">
                    {Math.floor(recordSeconds / 60)}:{(recordSeconds % 60).toString().padStart(2, '0')}
                  </span>
                  <div className="flex items-center gap-[2px] h-5 flex-1 max-w-[120px] min-w-[48px] overflow-hidden">
                    {waveformBars.map((lvl, idx) => (
                      <span
                        key={idx}
                        style={{ height: `${Math.round(lvl * 18)}px` }}
                        className="w-[3px] rounded-full bg-red-400/90 transition-[height] duration-75"
                      />
                    ))}
                  </div>
                  {!isRecordLocked && (
                    <span
                      style={{ transform: `translateX(${Math.max(-48, recordSlideX * 0.4)}px)` }}
                      className={cn(
                        'md:hidden text-[11px] font-medium truncate ml-auto transition-colors',
                        recordSlideX < -60 ? 'text-red-400' : 'text-discord-gray-400'
                      )}
                    >
                      ← Отмена
                    </span>
                  )}
                </div>
                {isRecordLocked && (
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <button
                      type="button"
                      onClick={() => stopVoiceRecording(true)}
                      title="Отменить запись"
                      className="p-1.5 rounded-md hover:bg-red-500/20 text-discord-gray-300 hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => stopVoiceRecording(false)}
                      title="Отправить голосовое"
                      className="px-2.5 py-1 rounded-md bg-discord-blue hover:bg-discord-blue-hover text-white text-xs font-semibold flex items-center gap-1 cursor-pointer active:scale-95"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Отправить</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <>
                <input
                  ref={inputRef}
                  type="text"
                  value={inputValue}
                  onChange={handleInputChange}
                  onPaste={handlePaste}
                  onKeyDown={handleKeyDown}
                  onFocus={() => {
                    if (window.innerWidth < 768) {
                      setTimeout(() => scrollMessagesToBottom(false), 120);
                    }
                  }}
                  disabled={uploadingFiles || !canSendInChannel || slowmodeRemainingSec > 0 || timeoutRemainingMin > 0}
                  placeholder={
                    !canSendInChannel
                      ? 'У вас нет прав писать в этом канале'
                      : uploadingFiles
                        ? 'Загрузка файлов...'
                        : timeoutRemainingMin > 0
                          ? `Вы в тайм-ауте на этом сервере ещё ${timeoutRemainingMin} мин.`
                          : slowmodeRemainingSec > 0
                            ? `Медленный режим: подождите ${slowmodeRemainingSec} с...`
                            : `Написать в #${channelName}`
                  }
                  className="bg-transparent border-none outline-none text-[16px] md:text-sm text-gray-200 w-full placeholder-discord-gray-400 disabled:opacity-60"
                />
                <button
                  type="button"
                  onClick={() => setPollOpen(true)}
                  className="hidden md:flex text-discord-gray-300 hover:text-white cursor-pointer items-center flex-shrink-0"
                  title="Создать опрос"
                >
                  <BarChart2 className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => startVoiceRecording(true)}
                  className="hidden md:flex text-discord-gray-300 hover:text-white cursor-pointer items-center flex-shrink-0"
                  title="Записать голосовое сообщение"
                >
                  <Mic className="w-5 h-5" />
                </button>
              </>
            )}
            {/* Sticker picker */}
            {activeServer?.stickers && activeServer.stickers.length > 0 && (
              <div className="relative flex-shrink-0 hidden md:block">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setInputEmojiOpen(false);
                    setStickerOpen((v) => !v);
                  }}
                  className="text-discord-gray-300 hover:text-white cursor-pointer flex items-center"
                  title="Стикеры сервера"
                >
                  <Sticker className="w-5 h-5" />
                </button>
                {stickerOpen && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="absolute right-0 bottom-10 w-[280px] max-w-[calc(100vw-24px)] bg-[#1a1b1f] border border-white/[0.08] rounded-xl shadow-[0_16px_48px_rgba(0,0,0,0.65)] p-3 z-[220] animate-popout-in"
                  >
                    <div className="text-xs font-bold uppercase text-discord-gray-400 mb-2">Стикеры сервера</div>
                    <div className="grid grid-cols-3 gap-2 max-h-[220px] overflow-y-auto scrollbar-thin">
                      {activeServer.stickers.map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => handleSendSticker(st)}
                          className="p-1.5 rounded bg-[#1e1f22] hover:bg-[#3f4147] flex flex-col items-center cursor-pointer transition-colors"
                          title={st.name}
                        >
                          <img src={resolveAssetUrl(st.imageUrl)} alt={st.name} className="w-16 h-16 object-contain" />
                          <span className="text-[10px] text-gray-300 truncate w-full text-center mt-1">{st.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
            {/* GIF picker */}
            <div className="relative flex-shrink-0 hidden md:block">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setInputEmojiOpen(false);
                  setStickerOpen(false);
                  setGifPickerOpen((v) => !v);
                }}
                className={cn(
                  'px-1.5 py-0.5 rounded border text-[11px] font-bold tracking-wide cursor-pointer transition-colors',
                  gifPickerOpen
                    ? 'bg-discord-blue border-discord-blue text-white'
                    : 'border-discord-gray-400/60 text-discord-gray-300 hover:text-white hover:border-white'
                )}
                title="Отправить GIF"
              >
                GIF
              </button>
              {gifPickerOpen && activeChannelId && (
                <div className="absolute right-0 bottom-10 max-w-[calc(100vw-24px)] z-[220] animate-popout-in">
                  <GifPicker
                    onSelect={(gif) => {
                      const att = {
                        id: `gif-${Date.now()}`,
                        url: gif.url,
                        name: gif.title || 'gif.gif',
                        size: 0,
                        mimeType: 'image/gif'
                      };
                      addMessage(activeChannelId, '', null, [att]);
                      socketClient.sendMessage(activeChannelId, '', null, [att]);
                      setGifPickerOpen(false);
                    }}
                    onClose={() => setGifPickerOpen(false)}
                  />
                </div>
              )}
            </div>
            <div className="relative flex-shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setStickerOpen(false);
                  setGifPickerOpen(false);
                  setInputEmojiOpen((v) => !v);
                }}
                className="text-discord-gray-300 hover:text-white cursor-pointer flex items-center"
                title="Эмодзи"
              >
                <Smile className="w-5 h-5" />
              </button>
              {inputEmojiOpen && (
                <div className="absolute right-0 bottom-10 max-w-[calc(100vw-24px)] animate-popout-in">
                  <EmojiPicker
                    onSelect={(em) => {
                      setInputValue((prev) => prev + em);
                      inputRef.current?.focus();
                    }}
                    onClose={() => setInputEmojiOpen(false)}
                  />
                </div>
              )}
            </div>
            {!(isRecording && isRecordLocked) && (
              inputValue.trim() || pendingFiles.length > 0 ? (
                <button
                  type="button"
                  onClick={handleSendCurrent}
                  aria-label="Отправить"
                  className="md:hidden w-8 h-8 rounded-full bg-discord-blue text-white flex items-center justify-center flex-shrink-0 cursor-pointer active:scale-95"
                >
                  <Send className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onTouchStart={handleMicTouchStart}
                  onTouchMove={handleMicTouchMove}
                  onTouchEnd={handleMicTouchEnd}
                  onTouchCancel={handleMicTouchEnd}
                  onClick={() => {
                    if (skipNextMicClickRef.current) {
                      skipNextMicClickRef.current = false;
                      return;
                    }
                    startVoiceRecording(true);
                  }}
                  aria-label="Записать голосовое"
                  className={cn(
                    'md:hidden flex items-center justify-center flex-shrink-0 cursor-pointer p-1.5 rounded-full touch-none select-none transition-all',
                    isRecording ? 'bg-red-500 text-white scale-125 shadow-lg' : 'text-discord-gray-300 hover:text-white'
                  )}
                >
                  <Mic className="w-5 h-5" />
                </button>
              )
            )}
          </div>

          {/* Typing indicator & Slowmode status */}
          <div className="h-5 flex items-center justify-between px-1 text-[11px] text-discord-gray-300 gap-2">
            <div className="min-w-0 truncate">
              {typingText && (
                <span className="flex items-center gap-1.5">
                  <span className="flex items-end gap-0.5 h-3 pb-0.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-gray-300 animate-bounce" style={{ animationDelay: '0ms' }} />
                    <span className="w-1.5 h-1.5 rounded-full bg-gray-300 animate-bounce" style={{ animationDelay: '150ms' }} />
                    <span className="w-1.5 h-1.5 rounded-full bg-gray-300 animate-bounce" style={{ animationDelay: '300ms' }} />
                  </span>
                  <span className="font-medium">{typingText}</span>
                </span>
              )}
            </div>
            {channelSlowmodeSec > 0 && (
              <span
                className={cn(
                  'flex items-center gap-1 flex-shrink-0 tabular-nums',
                  slowmodeRemainingSec > 0 ? 'text-amber-400 font-medium' : 'text-discord-gray-400'
                )}
              >
                <Clock className="w-3 h-3" />
                {canBypassSlowmode
                  ? `Медленный режим (${channelSlowmodeSec} с) • обход`
                  : slowmodeRemainingSec > 0
                    ? `Подождите ${slowmodeRemainingSec} с`
                    : `Медленный режим: ${channelSlowmodeSec} с`}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Moderator Purge Modal */}
      {purgeOpen && activeServer && activeChannelId && (
        <div
          onClick={() => setPurgeOpen(false)}
          className="fixed inset-0 z-[270] bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-4 animate-backdrop-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[380px] rounded-xl bg-[#222328] border border-white/[0.08] shadow-2xl p-5 animate-modal-in"
          >
            <h3 className="text-lg font-bold text-white mb-1">Очистить сообщения</h3>
            <p className="text-xs text-discord-gray-400 mb-4">
              Будут удалены последние сообщения в канале #{channelName} для всех участников. Действие запишется в журнал аудита.
            </p>
            <div className="flex gap-1.5 mb-3">
              {[10, 25, 50, 100].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setPurgeCount(n)}
                  className={cn(
                    'flex-1 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors',
                    purgeCount === n ? 'bg-red-600 text-white' : 'bg-[#16171d] text-gray-300 hover:text-white'
                  )}
                >
                  {n}
                </button>
              ))}
            </div>
            <input
              type="number"
              min={1}
              max={100}
              value={purgeCount}
              onChange={(e) => setPurgeCount(Math.max(1, Math.min(100, Number(e.target.value) || 1)))}
              className="w-full h-10 px-3 mb-4 rounded-lg bg-[#121317] border border-white/[0.06] text-sm text-white outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPurgeOpen(false)}
                className="px-4 py-2 text-sm text-gray-300 hover:underline cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="button"
                disabled={purging}
                onClick={async () => {
                  setPurging(true);
                  try {
                    const res = await api.purgeChannelMessages(activeServer.id, activeChannelId, purgeCount);
                    useAppStore.getState().deleteMessagesBulk(activeChannelId, res.deletedIds);
                    setPurgeOpen(false);
                  } catch (err) {
                    console.error('Purge failed:', err);
                  } finally {
                    setPurging(false);
                  }
                }}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                {purging ? 'Удаление...' : `Удалить ${purgeCount}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Search Results Sidebar */}
      {searchOpen && (
        <div className="fixed inset-0 z-[230] bg-[#16171d] pt-safe flex flex-col animate-drawer-right md:static md:z-auto md:w-[320px] md:bg-[#2b2d31] md:border-l md:border-[#1e1f22] md:pt-0 md:flex-shrink-0 md:animate-none">
          <div className="h-12 px-3 md:px-4 border-b border-white/[0.06] md:border-[#1e1f22] flex items-center justify-between flex-shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                aria-label="Назад"
                className="md:hidden p-1.5 -ml-1 rounded-full text-gray-200 hover:text-white active:bg-white/10 cursor-pointer"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <span className="text-sm font-bold text-white truncate">
                {searchResults.length > 0 ? `Поиск: ${searchResults.length}` : 'Поиск'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSearchOpen(false)}
              className="hidden md:block text-discord-gray-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <form
            onSubmit={handleSearchSubmit}
            className="md:hidden px-3 py-2.5 border-b border-white/[0.06] flex items-center gap-2 flex-shrink-0"
          >
            <div className="flex-1 flex items-center gap-2 bg-[#101116] border border-white/[0.08] rounded-xl px-3 py-2">
              <Search className="w-4 h-4 text-discord-gray-400 flex-shrink-0" />
              <input
                ref={mobileSearchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Поиск по сообщениям..."
                autoFocus
                className="flex-1 bg-transparent text-sm text-white placeholder-discord-gray-400 outline-none min-w-0"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-discord-gray-400 hover:text-white cursor-pointer flex-shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="px-3 py-2 rounded-xl bg-discord-blue text-white text-xs font-semibold cursor-pointer active:scale-95 flex-shrink-0"
            >
              Найти
            </button>
          </form>
          <div className="px-3 pt-2 pb-1.5 border-b border-white/[0.06] md:border-[#1e1f22] flex gap-1 flex-shrink-0">
            {([
              { id: 'channel' as const, label: 'Канал' },
              ...(!isDm ? [{ id: 'server' as const, label: 'Сервер' }] : []),
              { id: 'global' as const, label: 'Везде' }
            ]).map((sc) => {
              const active = (isDm && searchScope === 'server' ? 'channel' : searchScope) === sc.id;
              return (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => {
                    setSearchScope(sc.id);
                    if (searchQuery.trim()) runSearch(searchQuery, sc.id);
                  }}
                  className={cn(
                    'flex-1 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors',
                    active ? 'bg-discord-blue text-white' : 'bg-[#1e1f22] text-discord-gray-300 hover:text-white'
                  )}
                >
                  {sc.label}
                </button>
              );
            })}
          </div>
          <div className="px-3 py-2 border-b border-white/[0.06] md:border-[#1e1f22] flex flex-wrap gap-1.5 flex-shrink-0">
            {['от:', 'упоминает:', 'в:#', 'есть:картинка', 'есть:файл', 'есть:ссылка'].map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => {
                  const next = searchQuery.includes(chip)
                    ? searchQuery
                    : `${searchQuery.trim()} ${chip}`.trim();
                  setSearchQuery(next);
                  if (!chip.endsWith(':') && !chip.endsWith('#')) {
                    runSearch(next);
                  } else {
                    mobileSearchInputRef.current?.focus();
                  }
                }}
                className="px-2.5 py-1 text-xs md:px-2 md:py-0.5 md:text-[11px] rounded bg-[#1e1f22] hover:bg-discord-blue/30 border border-white/[0.06] text-discord-gray-300 hover:text-white cursor-pointer transition-colors"
              >
                {chip}
              </button>
            ))}
          </div>
          {searchFromCandidates.length > 0 && (
            <div className="px-2.5 py-2 border-b border-white/[0.06] md:border-[#1e1f22] bg-[#1a1b22] md:bg-[#232428] flex flex-col gap-0.5 flex-shrink-0 max-h-56 overflow-y-auto scrollbar-thin">
              <div className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-discord-gray-400">
                Пользователи
              </div>
              {searchFromCandidates.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => selectSearchAuthor(u.username)}
                  className="flex items-center gap-2.5 px-2.5 py-2 md:py-1.5 rounded-lg hover:bg-white/[0.08] active:bg-white/[0.12] text-left cursor-pointer transition-colors"
                >
                  <div className="w-7 h-7 rounded-full bg-discord-blue flex items-center justify-center text-white text-xs font-bold overflow-hidden flex-shrink-0">
                    {u.avatarUrl ? (
                      <img src={resolveAssetUrl(u.avatarUrl)} alt={u.displayName} className="w-full h-full object-cover" />
                    ) : (
                      (u.displayName || u.username).charAt(0).toUpperCase()
                    )}
                  </div>
                  <span className="text-sm md:text-xs font-semibold text-white truncate">
                    {u.displayName}
                  </span>
                  <span className="text-xs text-discord-gray-400 truncate ml-auto pl-2">
                    @{u.username}
                  </span>
                </button>
              ))}
            </div>
          )}
          <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-2 scrollbar-thin">
            {searchLoading ? (
              <div className="text-sm text-discord-gray-400 text-center py-8">Поиск...</div>
            ) : searchResults.length === 0 ? (
              <div className="text-sm text-discord-gray-400 text-center py-8">Ничего не найдено</div>
            ) : (
              searchResults.map((res) => {
                const ownerSrv = servers.find((s) => s.channels.some((c) => c.id === res.channelId));
                const ch = ownerSrv?.channels.find((c) => c.id === res.channelId);
                const ownerDm = !ownerSrv ? dms.find((d) => d.id === res.channelId) : undefined;
                const label = ownerSrv && ch
                  ? (ownerSrv.id === activeServerId ? `#${ch.name}` : `${ownerSrv.name} • #${ch.name}`)
                  : ownerDm
                    ? `ЛС • ${ownerDm.name || 'Личный чат'}`
                    : `#${res.channelId}`;
                const parsedQ = parseSearchFilters(searchQuery).q;
                return (
                  <div
                    key={res.id}
                    onClick={() => {
                      if (ownerSrv && ownerSrv.id !== activeServerId) {
                        setActiveServer(ownerSrv.id);
                      } else if (ownerDm && ownerDm.id !== activeDmId) {
                        setActiveDm(ownerDm.id);
                      }
                      setTimeout(() => jumpToMessage(res.id, res.channelId), 60);
                      if (window.innerWidth < 768) setSearchOpen(false);
                    }}
                    className="p-2.5 rounded bg-[#313338] hover:bg-[#383a40] cursor-pointer border border-[#1e1f22]"
                  >
                    <div className="flex items-center justify-between text-[11px] text-discord-gray-400 mb-1 gap-2">
                      <span className="font-medium text-gray-300 truncate">{label}</span>
                      <span className="flex-shrink-0">{formatMessageTimestamp(res.createdAt, res.timestamp)}</span>
                    </div>
                    <div className="text-xs font-semibold text-white mb-0.5">{res.author?.name}</div>
                    <div className="text-xs text-gray-200 line-clamp-3 break-words">
                      {renderHighlightedSnippet(res.content || '', parsedQ)}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Media / Files / Links Drawer */}
      {mediaOpen && (() => {
        const mediaItems: Array<{ url: string; name: string; mime: string; msgId: string }> = [];
        const fileItems: Array<{ url: string; name: string; size: number; msgId: string }> = [];
        const linkItems: Array<{ url: string; author: string; ts: string; msgId: string }> = [];

        for (const m of messages) {
          if (m.type === 'divider') continue;
          for (const att of m.attachments || []) {
            const url = resolveAssetUrl(att.url) || att.url;
            if (att.mimeType?.startsWith('image/') || att.mimeType?.startsWith('video/')) {
              mediaItems.push({ url, name: att.name, mime: att.mimeType, msgId: m.id });
            } else {
              fileItems.push({ url, name: att.name, size: att.size, msgId: m.id });
            }
          }
          const urls = (m.content || '').match(/https?:\/\/[^\s<]+/g);
          if (urls) {
            for (const u of urls) {
              linkItems.push({ url: u, author: m.author?.name || 'Пользователь', ts: formatMessageTimestamp(m.createdAt, m.timestamp), msgId: m.id });
            }
          }
        }

        return (
          <div className="fixed inset-0 z-[230] bg-[#16171d] pt-safe flex flex-col animate-drawer-right md:static md:z-auto md:w-[330px] md:bg-[#1a1b1f] md:border-l md:border-white/[0.06] md:pt-0 md:flex-shrink-0 md:animate-none">
            <div className="h-12 px-4 border-b border-white/[0.06] flex items-center justify-between flex-shrink-0">
              <span className="text-sm font-bold text-white">Материалы канала</span>
              <button type="button" onClick={() => setMediaOpen(false)} className="text-discord-gray-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="px-3 py-2 border-b border-white/[0.06] flex gap-1.5">
              {(
                [
                  { id: 'media', label: `Медиа (${mediaItems.length})` },
                  { id: 'files', label: `Файлы (${fileItems.length})` },
                  { id: 'links', label: `Ссылки (${linkItems.length})` }
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setMediaTab(t.id)}
                  className={cn(
                    'flex-1 py-1 rounded text-xs font-semibold cursor-pointer transition-colors',
                    mediaTab === t.id ? 'bg-discord-blue text-white' : 'text-discord-gray-400 hover:text-white hover:bg-white/[0.06]'
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div className="flex-1 overflow-y-auto p-3 scrollbar-thin">
              {mediaTab === 'media' ? (
                mediaItems.length === 0 ? (
                  <div className="text-xs text-discord-gray-400 text-center py-8">В этом канале пока нет фото и видео.</div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    {mediaItems.map((it, i) => (
                      <button
                        key={`${it.msgId}-${i}`}
                        type="button"
                        onClick={() => {
                          jumpToMessage(it.msgId);
                          if (window.innerWidth < 768) setMediaOpen(false);
                        }}
                        className="aspect-square rounded-lg overflow-hidden bg-[#111214] border border-white/[0.06] cursor-pointer hover:opacity-90"
                      >
                        {it.mime.startsWith('video/') ? (
                          <video src={it.url} className="w-full h-full object-cover" />
                        ) : (
                          <img src={it.url} alt={it.name} className="w-full h-full object-cover" />
                        )}
                      </button>
                    ))}
                  </div>
                )
              ) : mediaTab === 'files' ? (
                fileItems.length === 0 ? (
                  <div className="text-xs text-discord-gray-400 text-center py-8">В этом канале пока нет файлов.</div>
                ) : (
                  <div className="flex flex-col gap-2">
                    {fileItems.map((f, i) => (
                      <a
                        key={`${f.msgId}-${i}`}
                        href={f.url}
                        download={f.name}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-2.5 p-2.5 rounded-lg bg-[#222328] hover:bg-[#2a2c34] border border-white/[0.06]"
                      >
                        <FileText className="w-5 h-5 text-discord-blue flex-shrink-0" />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-medium text-[#00a8fc] truncate">{f.name}</div>
                          <div className="text-[10px] text-discord-gray-400">{Math.max(1, Math.round(f.size / 1024))} КБ</div>
                        </div>
                      </a>
                    ))}
                  </div>
                )
              ) : linkItems.length === 0 ? (
                <div className="text-xs text-discord-gray-400 text-center py-8">В этом канале пока нет ссылок.</div>
              ) : (
                <div className="flex flex-col gap-2">
                  {linkItems.map((l, i) => (
                    <a
                      key={`${l.msgId}-${i}`}
                      href={l.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-2.5 rounded-lg bg-[#222328] hover:bg-[#2a2c34] border border-white/[0.06] block"
                    >
                      <div className="flex items-center gap-1.5 text-xs text-[#00a8fc] truncate">
                        <Link2 className="w-3.5 h-3.5 flex-shrink-0" />
                        <span className="truncate">{l.url}</span>
                      </div>
                      <div className="text-[10px] text-discord-gray-400 mt-1">{l.author} • {l.ts}</div>
                    </a>
                  ))}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* Thread Drawer */}
      {activeThreadId && (() => {
        const rootMsg = messagesById.get(activeThreadId);
        const threadMsgs = messagesByChannel[`thread:${activeThreadId}`] || [];
        return (
          <div className="fixed inset-0 z-[230] bg-[#16171d] pt-safe pb-safe flex flex-col animate-drawer-right md:static md:z-auto md:w-[340px] md:bg-[#1a1b1f] md:border-l md:border-white/[0.06] md:pt-0 md:pb-0 md:flex-shrink-0 md:animate-none">
            <div className="h-12 px-4 border-b border-white/[0.06] flex items-center justify-between flex-shrink-0">
              <div className="flex items-center gap-2 text-sm font-bold text-white min-w-0">
                <MessageSquare className="w-4 h-4 text-discord-blue flex-shrink-0" />
                <span className="truncate">Ветка</span>
              </div>
              <button
                type="button"
                onClick={() => setActiveThreadId(null)}
                className="text-discord-gray-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-3 scrollbar-thin">
              {rootMsg && (
                <div className="p-3 rounded-lg bg-[#222328] border border-white/[0.06]">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-xs font-bold text-white truncate">{rootMsg.author?.name}</span>
                    <span className="text-[10px] text-discord-gray-400 flex-shrink-0">
                      {formatMessageTimestamp(rootMsg.createdAt, rootMsg.timestamp)}
                    </span>
                  </div>
                  <div className="text-xs text-gray-200 break-words whitespace-pre-wrap">
                    {rootMsg.content || (rootMsg.poll ? `Опрос: ${rootMsg.poll.question}` : 'Вложение')}
                  </div>
                </div>
              )}

              {threadMsgs.length === 0 ? (
                <div className="text-xs text-discord-gray-400 text-center py-6">
                  В этой ветке пока нет ответов. Напишите первым!
                </div>
              ) : (
                threadMsgs.map((tm) => (
                  <div key={tm.id} className="flex flex-col gap-0.5 px-1">
                    <div className="flex items-baseline gap-2">
                      <span className="text-xs font-bold text-white truncate">{tm.author?.name}</span>
                      <span className="text-[10px] text-discord-gray-400 flex-shrink-0">
                        {formatMessageTimestamp(tm.createdAt, tm.timestamp)}
                      </span>
                    </div>
                    <div className="text-sm text-gray-200 break-words whitespace-pre-wrap">{tm.content}</div>
                  </div>
                ))
              )}
            </div>

            <form onSubmit={handleSendThreadMessage} className="p-3 border-t border-white/[0.06] flex items-center gap-2 flex-shrink-0 relative">
              {threadMentionQuery !== null && (() => {
                const q = threadMentionQuery.toLowerCase();
                const candidates = users
                  .filter(
                    (u) =>
                      !q ||
                      u.username.toLowerCase().includes(q) ||
                      u.displayName.toLowerCase().includes(q)
                  )
                  .slice(0, 6);
                if (candidates.length === 0) return null;
                return (
                  <div className="absolute bottom-14 left-3 right-3 bg-[#1e1f22] border border-white/[0.1] rounded-xl shadow-2xl p-1 flex flex-col gap-0.5 z-30">
                    {candidates.map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => {
                          setThreadInput((prev) => prev.replace(/@([a-zA-Z0-9а-яА-ЯёЁ._-]*)$/, `@${u.username} `));
                          setThreadMentionQuery(null);
                        }}
                        className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-white/[0.08] text-left cursor-pointer"
                      >
                        <span className="text-xs font-semibold text-white truncate">{u.displayName}</span>
                        <span className="text-[11px] text-discord-gray-400 truncate">@{u.username}</span>
                      </button>
                    ))}
                  </div>
                );
              })()}
              <input
                type="text"
                value={threadInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setThreadInput(val);
                  const m = val.match(/@([a-zA-Z0-9а-яА-ЯёЁ._-]*)$/);
                  setThreadMentionQuery(m ? m[1] : null);
                }}
                placeholder="Ответить в ветке..."
                className="flex-1 h-9 px-3 rounded-lg bg-[#121317] border border-white/[0.06] text-sm text-gray-100 placeholder-discord-gray-400 outline-none focus:ring-2 focus:ring-discord-blue/60"
              />
              <button
                type="submit"
                disabled={!threadInput.trim()}
                className="w-9 h-9 rounded-lg bg-discord-blue hover:bg-discord-blue-hover disabled:opacity-40 text-white flex items-center justify-center cursor-pointer flex-shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        );
      })()}

      {/* Threads Browser Modal */}
      {threadsBrowserOpen && (() => {
        const q = threadsSearch.trim().toLowerCase();
        const threads = messages
          .filter((m) => m.type !== 'divider')
          .map((m) => {
            const list = messagesByChannel[`thread:${m.id}`] || [];
            const lastTs = list.length > 0 ? list[list.length - 1].createdAt || 0 : 0;
            return { root: m, count: list.length, lastTs };
          })
          .filter((t) => t.count > 0)
          .filter((t) => !q || (t.root.content || '').toLowerCase().includes(q) || (t.root.author?.name || '').toLowerCase().includes(q))
          .sort((a, b) => b.lastTs - a.lastTs);

        return (
          <div
            onClick={() => setThreadsBrowserOpen(false)}
            className="fixed inset-0 z-[275] flex items-center justify-center bg-black/65 backdrop-blur-[2px] p-4 animate-backdrop-in"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[480px] max-h-[75vh] bg-[#1e1f24] border border-white/[0.08] rounded-2xl shadow-2xl flex flex-col overflow-hidden animate-modal-in"
            >
              <div className="px-4 py-3 border-b border-white/[0.06] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold text-white text-sm">
                  <GitBranch className="w-4 h-4 text-discord-blue" />
                  <span>Активные ветки — #{channelName}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setThreadsBrowserOpen(false)}
                  className="text-discord-gray-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-3 border-b border-white/[0.06]">
                <input
                  type="text"
                  value={threadsSearch}
                  onChange={(e) => setThreadsSearch(e.target.value)}
                  placeholder="Поиск по веткам..."
                  className="w-full h-9 px-3 rounded-lg bg-[#121317] border border-white/[0.06] text-xs text-white outline-none focus:border-discord-blue"
                />
              </div>
              <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-2">
                {threads.length === 0 ? (
                  <div className="py-10 text-center text-sm text-discord-gray-400">
                    В этом канале пока нет активных веток.
                  </div>
                ) : (
                  threads.map((t) => (
                    <button
                      key={t.root.id}
                      type="button"
                      onClick={() => {
                        setThreadsBrowserOpen(false);
                        setSearchOpen(false);
                        setActiveThreadId(t.root.id);
                      }}
                      className="text-left p-3 rounded-xl bg-[#25262d] hover:bg-[#2f313a] border border-white/[0.06] transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-xs font-bold text-white truncate">{t.root.author?.name || 'Участник'}</span>
                        <span className="text-[11px] font-semibold text-[#99a5ff] flex-shrink-0">
                          {t.count} отв.
                        </span>
                      </div>
                      <div className="text-xs text-discord-gray-300 line-clamp-2">
                        {t.root.content || 'Вложение / Опрос'}
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Poll Create Modal */}
      {pollOpen && (
        <div
          className="fixed inset-0 z-[270] flex items-center justify-center bg-black/70 backdrop-blur-[2px] p-4 animate-backdrop-in"
          onClick={() => setPollOpen(false)}
        >
          <form
            onSubmit={handleCreatePoll}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[440px] bg-[#222328] rounded-xl p-6 shadow-[0_24px_64px_rgba(0,0,0,0.75)] border border-white/[0.08] animate-modal-in"
          >
            <h3 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
              <BarChart2 className="w-5 h-5 text-discord-blue" />
              Создать опрос
            </h3>
            <div className="mb-4">
              <label className="block text-xs font-bold uppercase text-discord-gray-400 mb-1.5">Вопрос</label>
              <input
                type="text"
                required
                maxLength={200}
                value={pollQuestion}
                onChange={(e) => setPollQuestion(e.target.value)}
                placeholder="Например: Во что играем сегодня?"
                className="w-full h-10 px-3 rounded bg-[#121317] border border-white/[0.06] text-gray-100 text-sm outline-none focus:ring-2 focus:ring-discord-blue/60"
              />
            </div>

            <div className="mb-4">
              <label className="block text-xs font-bold uppercase text-discord-gray-400 mb-1.5">Варианты ответа</label>
              <div className="flex flex-col gap-2">
                {pollOptions.map((opt, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="text"
                      required={idx < 2}
                      maxLength={80}
                      value={opt}
                      onChange={(e) =>
                        setPollOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                      }
                      placeholder={`Вариант ${idx + 1}`}
                      className="flex-1 h-9 px-3 rounded bg-[#121317] border border-white/[0.06] text-gray-100 text-sm outline-none focus:ring-2 focus:ring-discord-blue/60"
                    />
                    {pollOptions.length > 2 && (
                      <button
                        type="button"
                        onClick={() => setPollOptions((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-discord-gray-400 hover:text-red-400 cursor-pointer p-1"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {pollOptions.length < 6 && (
                <button
                  type="button"
                  onClick={() => setPollOptions((prev) => [...prev, ''])}
                  className="mt-2 text-xs text-discord-blue hover:underline font-medium cursor-pointer flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Добавить вариант
                </button>
              )}
            </div>

            <label className="flex items-center gap-2 text-sm text-gray-200 mb-5 cursor-pointer">
              <input
                type="checkbox"
                checked={pollAllowMultiple}
                onChange={(e) => setPollAllowMultiple(e.target.checked)}
                className="accent-discord-blue cursor-pointer"
              />
              <span>Разрешить несколько вариантов</span>
            </label>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPollOpen(false)}
                className="px-4 py-2 text-sm text-gray-300 hover:underline cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded bg-discord-blue hover:bg-discord-blue-hover text-white text-sm font-medium cursor-pointer"
              >
                Опубликовать
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Context Menu Overlay */}
      {contextMenu && ctxMessage && (
        <div
          className="fixed z-[260] w-52 bg-[var(--bg-floating)] rounded-md shadow-[0_12px_36px_rgba(0,0,0,0.65)] border border-[var(--border-subtle)] p-1.5 flex flex-col gap-0.5 animate-popout-in"
          style={{ top: contextMenu.y, left: contextMenu.x }}
          onClick={(e) => e.stopPropagation()}
        >
          <div
            className="flex items-center justify-between px-2 py-1.5 rounded text-sm text-discord-gray-300 hover:bg-discord-blue hover:text-white cursor-pointer transition-colors"
            onClick={() => {
              setReplyTo(ctxMessage);
              setContextMenu(null);
              inputRef.current?.focus();
            }}
          >
            <span className="font-medium">Ответить</span>
            <MessageSquareReply className="w-4 h-4" />
          </div>
          <div
            className="flex items-center justify-between px-2 py-1.5 rounded text-sm text-discord-gray-300 hover:bg-discord-blue hover:text-white cursor-pointer transition-colors"
            onClick={() => {
              setForwardingMessage(ctxMessage);
              setForwardSearch('');
              setForwardComment('');
              setForwardedTargets({});
              setContextMenu(null);
            }}
          >
            <span className="font-medium">Переслать</span>
            <Forward className="w-4 h-4" />
          </div>
          <div
            className="flex items-center justify-between px-2 py-1.5 rounded text-sm text-discord-gray-300 hover:bg-discord-blue hover:text-white cursor-pointer transition-colors"
            onClick={() => {
              setSearchOpen(false);
              setActiveThreadId(ctxMessage.id);
              setContextMenu(null);
            }}
          >
            <span className="font-medium">Открыть ветку</span>
            <MessageSquare className="w-4 h-4" />
          </div>
          {activeChannelId && ctxMessage.createdAt && (
            <div
              className="flex items-center justify-between px-2 py-1.5 rounded text-sm text-discord-gray-300 hover:bg-discord-blue hover:text-white cursor-pointer transition-colors"
              onClick={() => {
                markChannelUnreadFrom(activeChannelId, ctxMessage.createdAt!);
                setContextMenu(null);
              }}
            >
              <span className="font-medium">Пометить как непрочитанное</span>
              <Mail className="w-4 h-4" />
            </div>
          )}
          <div
            className="flex items-center justify-between px-2 py-1.5 rounded text-sm text-discord-gray-300 hover:bg-discord-blue hover:text-white cursor-pointer transition-colors"
            onClick={() => {
              copyMessageText();
              setContextMenu(null);
            }}
          >
            <span className="font-medium">Копировать текст</span>
            <Copy className="w-4 h-4" />
          </div>
          {ctxIsOwn && (
            <div
              className="flex items-center justify-between px-2 py-1.5 rounded text-sm text-discord-gray-300 hover:bg-discord-blue hover:text-white cursor-pointer transition-colors"
              onClick={() => {
                setEditingMessageId(ctxMessage.id);
                setContextMenu(null);
              }}
            >
              <span className="font-medium">Изменить</span>
              <Pencil className="w-4 h-4" />
            </div>
          )}
          {ctxCanPin && (
            <div
              className="flex items-center justify-between px-2 py-1.5 rounded text-sm text-discord-gray-300 hover:bg-discord-blue hover:text-white cursor-pointer transition-colors"
              onClick={() => {
                handleTogglePin(ctxMessage);
                setContextMenu(null);
              }}
            >
              <span className="font-medium">{ctxMessage.pinned ? 'Открепить' : 'Закрепить'}</span>
              <Pin className="w-4 h-4" />
            </div>
          )}
          <div
            className="flex items-center justify-between px-2 py-1.5 rounded text-sm text-discord-gray-300 hover:bg-discord-blue hover:text-white cursor-pointer transition-colors"
            onClick={() => {
              toggleBookmark(ctxMessage.id);
              setContextMenu(null);
            }}
          >
            <span className="font-medium">{bookmarkedIds[ctxMessage.id] ? 'Убрать из избранного' : 'В избранное'}</span>
            <Bookmark className="w-4 h-4" />
          </div>
          {ctxCanDelete && (
            <>
              <div className="my-0.5 border-b border-[#2b2d31]"></div>
              <div
                className="flex items-center justify-between px-2 py-1.5 rounded text-sm text-red-400 hover:bg-red-500 hover:text-white cursor-pointer transition-colors"
                onClick={() => {
                  handleDeleteMessage(ctxMessage.id);
                  setContextMenu(null);
                }}
              >
                <span className="font-medium">Удалить сообщение</span>
                <Trash2 className="w-4 h-4" />
              </div>
            </>
          )}
        </div>
      )}

      {/* Forward Message Modal */}
      {forwardingMessage && (
        <div
          className="fixed inset-0 z-[270] flex items-center justify-center bg-black/70 backdrop-blur-[2px] p-4 animate-backdrop-in"
          onClick={() => setForwardingMessage(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[460px] bg-[#222328] rounded-xl p-5 shadow-[0_24px_64px_rgba(0,0,0,0.75)] border border-white/[0.08] flex flex-col max-h-[82vh] animate-modal-in"
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Forward className="w-4 h-4 text-discord-blue" />
                Переслать сообщение
              </h3>
              <button
                type="button"
                onClick={() => setForwardingMessage(null)}
                className="text-discord-gray-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mb-3 p-2.5 rounded bg-[#18191c] border border-white/[0.06] text-xs text-gray-300">
              <div className="font-semibold text-white mb-0.5">{forwardingMessage.author?.name || 'Пользователь'}</div>
              <div className="line-clamp-2 break-words">
                {forwardingMessage.content || (forwardingMessage.attachments?.length ? '[Вложение]' : '[Сообщение]')}
              </div>
            </div>

            <input
              type="text"
              value={forwardComment}
              onChange={(e) => setForwardComment(e.target.value)}
              placeholder="Добавить комментарий (необязательно)"
              className="w-full h-9 px-3 mb-2 rounded bg-[#121317] border border-white/[0.06] text-sm text-gray-100 placeholder-[#6d6f78] outline-none focus:ring-2 focus:ring-discord-blue/60"
            />

            <input
              type="text"
              value={forwardSearch}
              onChange={(e) => setForwardSearch(e.target.value)}
              placeholder="Поиск канала или личного чата..."
              className="w-full h-9 px-3 mb-3 rounded bg-[#121317] border border-white/[0.06] text-sm text-gray-100 placeholder-[#6d6f78] outline-none focus:ring-2 focus:ring-discord-blue/60"
            />

            <div className="flex-1 overflow-y-auto divide-y divide-white/[0.05] pr-1">
              {(() => {
                const q = forwardSearch.trim().toLowerCase();
                const targets: Array<{ id: string; label: string; sub: string }> = [];
                for (const s of servers) {
                  for (const ch of s.channels) {
                    if (ch.type !== 'text') continue;
                    targets.push({ id: ch.id, label: `#${ch.name}`, sub: s.name });
                  }
                }
                for (const d of dms) {
                  const otherId = d.memberIds.find((id) => id !== currentUser?.id);
                  const other = users.find((u) => u.id === otherId) || d.members?.find((m) => m.id === otherId);
                  const label = d.type === 'group' ? (d.name || 'Групповой чат') : (other?.displayName || 'Личный чат');
                  targets.push({ id: d.id, label, sub: 'Личные сообщения' });
                }
                const filtered = q
                  ? targets.filter((t) => t.label.toLowerCase().includes(q) || t.sub.toLowerCase().includes(q))
                  : targets;

                return filtered.map((t) => {
                  const sent = Boolean(forwardedTargets[t.id]);
                  return (
                    <div key={t.id} className="flex items-center justify-between py-2 gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-gray-100 truncate">{t.label}</div>
                        <div className="text-[11px] text-discord-gray-400 truncate">{t.sub}</div>
                      </div>
                      <button
                        type="button"
                        disabled={sent}
                        onClick={() => {
                          const fwd = {
                            authorName: forwardingMessage.author?.name || 'Пользователь',
                            authorAvatar: forwardingMessage.author?.avatarUrl || null,
                            channelName: isDm ? channelName : `#${channelName}`,
                            originalTimestamp: formatMessageTimestamp(forwardingMessage.createdAt, forwardingMessage.timestamp) || null,
                            content: forwardingMessage.content || '',
                            attachments: forwardingMessage.attachments || []
                          };
                          socketClient.sendMessage(t.id, forwardComment.trim(), null, [], null, fwd);
                          setForwardedTargets((prev) => ({ ...prev, [t.id]: true }));
                        }}
                        className={cn(
                          'px-3 py-1 rounded text-xs font-medium transition-colors flex-shrink-0 cursor-pointer',
                          sent
                            ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/40 cursor-default'
                            : 'bg-discord-blue hover:bg-[#4752C4] text-white'
                        )}
                      >
                        {sent ? 'Отправлено' : 'Отправить'}
                      </button>
                    </div>
                  );
                });
              })()}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Long-Press Action Sheet */}
      {(() => {
        const sheetMsg = mobileSheetMessageId ? messagesById.get(mobileSheetMessageId) || null : null;
        const sheetIsOwn = Boolean(sheetMsg?.authorId && sheetMsg.authorId === currentUser?.id);
        const sheetCanDelete = sheetIsOwn || canModerate || !sheetMsg?.authorId;
        const sheetCanPin = sheetIsOwn || canModerate;
        return (
          <MobileMessageSheet
            message={sheetMsg}
            isOwn={sheetIsOwn}
            canDelete={sheetCanDelete}
            canPin={sheetCanPin}
            isBookmarked={Boolean(sheetMsg && bookmarkedIds[sheetMsg.id])}
            onClose={() => setMobileSheetMessageId(null)}
            onReact={(emoji) => sheetMsg && handleToggleReaction(sheetMsg.id, emoji)}
            onReply={() => {
              if (!sheetMsg) return;
              setReplyTo(sheetMsg);
              inputRef.current?.focus();
            }}
            onCopy={() => {
              if (sheetMsg?.content) {
                navigator.clipboard.writeText(sheetMsg.content).catch(() => {});
              }
            }}
            onToggleBookmark={() => sheetMsg && toggleBookmark(sheetMsg.id)}
            onForward={() => {
              if (!sheetMsg) return;
              setForwardingMessage(sheetMsg);
              setForwardSearch('');
              setForwardComment('');
              setForwardedTargets({});
            }}
            onEdit={() => sheetMsg && setEditingMessageId(sheetMsg.id)}
            onTogglePin={() => sheetMsg && handleTogglePin(sheetMsg)}
            onDelete={() => sheetMsg && handleDeleteMessage(sheetMsg.id)}
          />
        );
      })()}
    </div>
  );
}
