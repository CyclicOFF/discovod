export type UserStatus = 'online' | 'idle' | 'dnd' | 'invisible' | 'offline';
export type NameEffect = 'solid' | 'gradient' | 'neon' | 'toon' | 'pop' | 'gummy' | 'prism';
export type ClientTheme =
  | 'ash'
  | 'onyx'
  | 'midnight'
  | 'twilight'
  | 'sunset'
  | 'cyberpunk'
  | 'ocean'
  | 'emerald'
  | 'sakura'
  | 'custom';
export type RelationshipStatus = 'friend' | 'pending_in' | 'pending_out' | 'blocked';
export type ConnectionPlatform = 'steam' | 'github' | 'telegram' | 'spotify' | 'twitch';

export interface UserConnection {
  platform: ConnectionPlatform;
  handle: string;
  url: string;
}

export interface RelationshipRecord {
  userId: string;
  status: RelationshipStatus;
  createdAt: number;
}

export interface ServerFolderRecord {
  id: string;
  name: string;
  color: string;
  serverIds: string[];
  collapsed?: boolean;
}

export type Permission =
  | 'ADMINISTRATOR'
  | 'MANAGE_SERVER'
  | 'MANAGE_CHANNELS'
  | 'MANAGE_ROLES'
  | 'MANAGE_MESSAGES'
  | 'KICK_MEMBERS'
  | 'BAN_MEMBERS'
  | 'CREATE_INVITE';

export interface UserRow {
  id: string;
  username: string;
  display_name: string;
  email: string | null;
  password_hash: string;
  avatar_url: string | null;
  banner_color: string;
  banner_url: string | null;
  bio: string;
  pronouns: string;
  status: UserStatus;
  custom_status: string;
  is_admin: number;
  is_bot?: number;
  created_at: number;
  totp_secret?: string | null;
  totp_enabled?: number;
  totp_backup_codes?: string | null;
  profile_theme_primary?: string | null;
  profile_theme_accent?: string | null;
  profile_tag_emoji?: string | null;
  profile_tag_text?: string | null;
  name_effect?: NameEffect | null;
  name_color_primary?: string | null;
  name_color_secondary?: string | null;
  custom_status_expires_at?: number | null;
  client_theme?: ClientTheme | null;
  client_theme_color1?: string | null;
  client_theme_color2?: string | null;
  client_theme_angle?: number | null;
  server_folders_json?: string | null;
  avatar_decoration?: string | null;
  profile_effect?: string | null;
  connections_json?: string | null;
}

export interface UserPublic {
  id: string;
  username: string;
  displayName: string;
  email: string | null;
  avatarUrl: string | null;
  bannerColor: string;
  bannerUrl: string | null;
  bio: string;
  pronouns: string;
  status: UserStatus;
  customStatus: string;
  isAdmin: boolean;
  isBot?: boolean;
  createdAt: number;
  totpEnabled?: boolean;
  backupCodesRemaining?: number;
  has2fa?: boolean;
  profileThemePrimary?: string | null;
  profileThemeAccent?: string | null;
  profileTagEmoji?: string | null;
  profileTagText?: string | null;
  nameEffect?: NameEffect | null;
  nameColorPrimary?: string | null;
  nameColorSecondary?: string | null;
  customStatusExpiresAt?: number | null;
  clientTheme?: ClientTheme | null;
  clientThemeColor1?: string | null;
  clientThemeColor2?: string | null;
  clientThemeAngle?: number | null;
  serverFolders?: ServerFolderRecord[];
  avatarDecoration?: string | null;
  profileEffect?: string | null;
  connections?: UserConnection[];
}

export interface UserSessionRow {
  id: string;
  user_id: string;
  user_agent: string;
  device_label: string;
  ip_address: string;
  created_at: number;
  last_active_at: number;
  revoked_at: number | null;
}

export interface UserSessionPublic {
  id: string;
  deviceLabel: string;
  userAgent: string;
  ipAddress: string;
  createdAt: number;
  lastActiveAt: number;
  isCurrent: boolean;
}

export interface InviteCodeRow {
  code: string;
  created_by: string | null;
  creator_username?: string | null;
  creator_display_name?: string | null;
  max_uses: number | null;
  uses: number;
  expires_at: number | null;
  grants_admin: number;
  created_at: number;
}

export interface InviteCodePublic {
  code: string;
  createdBy: string | null;
  creatorName: string | null;
  maxUses: number | null;
  uses: number;
  expiresAt: number | null;
  grantsAdmin: boolean;
  createdAt: number;
}

export interface ServerCategory {
  id: string;
  serverId: string;
  name: string;
  position: number;
}

export type ChannelPermissionKey =
  | 'VIEW_CHANNEL'
  | 'SEND_MESSAGES'
  | 'ATTACH_FILES'
  | 'CONNECT_VOICE';

export interface ChannelPermissionOverride {
  targetType: 'role' | 'user';
  targetId: string;
  allow: ChannelPermissionKey[];
  deny: ChannelPermissionKey[];
}

export interface ServerChannel {
  id: string;
  serverId: string;
  categoryId: string | null;
  name: string;
  type: 'text' | 'voice' | 'forum';
  position: number;
  topic?: string;
  isPrivate?: boolean;
  allowedRoleIds?: string[];
  permissionOverrides?: ChannelPermissionOverride[];
  isForum?: boolean;
  isStage?: boolean;
  slowmodeSeconds?: number;
  userLimit?: number;
  createdAt: number;
}

export interface ServerRole {
  id: string;
  serverId: string;
  name: string;
  color: string;
  position: number;
  hoist: boolean;
  permissions: Permission[];
}

export interface ServerMember {
  userId: string;
  joinedAt: number;
  roleIds: string[];
  timeoutUntil?: number | null;
  onboardingCompleted?: boolean;
  nickname?: string | null;
  avatarUrl?: string | null;
  bannerUrl?: string | null;
  bio?: string | null;
}

export interface ChannelWebhook {
  id: string;
  serverId: string;
  channelId: string;
  name: string;
  avatarUrl: string | null;
  token: string;
  createdBy: string | null;
  createdAt: number;
}

export interface ServerEmoji {
  id: string;
  serverId: string;
  name: string;
  imageUrl: string;
  uploadedBy: string | null;
  createdAt: number;
}

export interface ServerSticker {
  id: string;
  serverId: string;
  name: string;
  imageUrl: string;
  uploadedBy: string | null;
  createdAt: number;
}

export interface ServerSound {
  id: string;
  serverId: string;
  name: string;
  emoji: string;
  audioUrl: string;
  uploadedBy: string | null;
  createdAt: number;
}

export interface ServerScheduledEvent {
  id: string;
  serverId: string;
  creatorId: string;
  title: string;
  description: string;
  location: string;
  channelId: string | null;
  startsAt: number;
  status: 'scheduled' | 'active' | 'ended';
  interestedUserIds: string[];
  createdAt: number;
}

export interface ForumPost {
  id: string;
  channelId: string;
  serverId: string;
  authorId: string;
  authorName: string;
  authorAvatar: string | null;
  title: string;
  content: string;
  tags: string[];
  pinned: boolean;
  locked: boolean;
  replyCount: number;
  createdAt: number;
  lastActivityAt: number;
}

export interface ServerAutoModConfig {
  enabled: boolean;
  bannedWords: string[];
  blockLinks: boolean;
  maxMentions: number;
  action: 'block' | 'timeout';
}

export interface BotSlashCommand {
  name: string;
  description: string;
  replyTemplate: string;
}

export interface ServerBotPublic {
  id: string;
  serverId: string;
  userId: string;
  name: string;
  avatarUrl: string | null;
  commands: BotSlashCommand[];
  createdAt: number;
}

export interface ServerBotWithToken extends ServerBotPublic {
  token: string;
}

export interface ServerOnboardingConfig {
  enabled: boolean;
  welcomeMessage: string;
  rules: string[];
  selectableRoleIds: string[];
}

export interface ServerFull {
  id: string;
  name: string;
  iconUrl: string | null;
  bannerUrl?: string | null;
  ownerId: string;
  autoMod?: ServerAutoModConfig;
  onboarding?: ServerOnboardingConfig;
  bots?: ServerBotPublic[];
  events?: ServerScheduledEvent[];
  createdAt: number;
  categories: ServerCategory[];
  channels: ServerChannel[];
  roles: ServerRole[];
  members: ServerMember[];
  emojis: ServerEmoji[];
  stickers: ServerSticker[];
  sounds: ServerSound[];
}

export interface DmChannelMember {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
}

export interface DmChannel {
  id: string;
  type: 'direct' | 'group';
  name: string | null;
  ownerId: string | null;
  memberIds: string[];
  members?: DmChannelMember[];
  createdAt: number;
}

export interface ServerInvitePublic {
  code: string;
  serverId: string;
  createdBy: string | null;
  creatorName: string | null;
  maxUses: number | null;
  uses: number;
  expiresAt: number | null;
  createdAt: number;
}

export interface ServerBanPublic {
  serverId: string;
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  reason: string | null;
  createdAt: number;
}

export interface AuditLogEntry {
  id: string;
  serverId: string;
  actorId: string | null;
  actorName: string;
  actorAvatarUrl: string | null;
  action: string;
  targetName: string | null;
  details: string | null;
  createdAt: number;
}

export interface BookmarkedMessage {
  message: Message;
  bookmarkedAt: number;
  channelId: string;
  channelName: string;
  serverId: string | null;
  serverName: string | null;
  isDm: boolean;
}

export interface MessageAttachment {
  id: string;
  url: string;
  name: string;
  size: number;
  mimeType: string;
  spoiler?: boolean;
}

export interface MessageEmbed {
  url: string;
  title?: string;
  description?: string;
  image?: string;
  siteName?: string;
}

export interface MessageReaction {
  emoji: string;
  userIds: string[];
}

export interface PollOption {
  id: string;
  text: string;
  voterIds: string[];
}

export interface MessagePoll {
  question: string;
  options: PollOption[];
  allowMultiple?: boolean;
}

export interface MessageCallInfo {
  status: 'active' | 'ended' | 'missed';
  startedAt: number;
  endedAt?: number | null;
  callerId: string;
  callerName: string;
}

export interface MessageSystemInfo {
  type: 'member_join' | 'message_pin';
  actorName: string;
  targetMessageId?: string;
}

export interface MessageForwardedFrom {
  authorName: string;
  authorAvatar?: string | null;
  channelName?: string | null;
  originalTimestamp?: string | null;
  content: string;
  attachments?: MessageAttachment[];
}

export interface FavoriteGif {
  url: string;
  previewUrl: string;
  title: string;
  createdAt: number;
}

export interface MessageRow {
  id: string;
  channel_id: string;
  author_id: string | null;
  author_name: string;
  author_color: string | null;
  author_avatar: string | null;
  content: string;
  timestamp: string;
  created_at: number;
  is_group_start: number;
  edited_at: number | null;
  reply_to_id: string | null;
  pinned: number;
  attachments: string | null;
  embeds: string | null;
  poll?: string | null;
  call_info?: string | null;
  system_info?: string | null;
  forwarded_from?: string | null;
}

export interface Message {
  id: string;
  channelId: string;
  type?: 'message' | 'divider';
  date?: string;
  authorId?: string;
  author: {
    id?: string;
    name: string;
    avatarUrl?: string;
    color?: string;
  };
  content: string;
  timestamp: string;
  isGroupStart?: boolean;
  createdAt: number;
  editedAt?: number | null;
  replyToId?: string | null;
  pinned?: boolean;
  reactions?: MessageReaction[];
  attachments?: MessageAttachment[];
  embeds?: MessageEmbed[];
  poll?: MessagePoll | null;
  callInfo?: MessageCallInfo | null;
  systemInfo?: MessageSystemInfo | null;
  forwardedFrom?: MessageForwardedFrom | null;
}

export interface VoiceParticipant {
  userId: string;
  channelId: string;
  muted: boolean;
  deafened: boolean;
  camera: boolean;
  screen: boolean;
  serverMuted?: boolean;
  serverDeafened?: boolean;
  stageSpeaker?: boolean;
  handRaised?: boolean;
}

export interface WatchTogetherState {
  channelId: string;
  videoId: string;
  title?: string;
  playing: boolean;
  positionSec: number;
  updatedAt: number;
  hostUserId: string;
  hostName: string;
}

export interface WebRtcSignalPayload {
  type: 'offer' | 'answer' | 'ice' | 'stream-watch' | 'stream-unwatch';
  sdp?: any;
  candidate?: any;
  streamKinds?: Record<string, 'camera' | 'screen'>;
}

export interface UserActivity {
  name: string;
  type?: 'playing' | 'listening';
  startedAt: number;
}

export type ClientAction =
  | {
      action: 'SEND_MESSAGE';
      payload: {
        channelId: string;
        content: string;
        replyToId?: string | null;
        attachments?: MessageAttachment[];
        poll?: {
          question: string;
          options: string[];
          allowMultiple?: boolean;
        } | null;
        forwardedFrom?: MessageForwardedFrom | null;
      };
    }
  | {
      action: 'POLL_VOTE';
      payload: {
        channelId: string;
        messageId: string;
        optionId: string;
      };
    }
  | {
      action: 'EDIT_MESSAGE';
      payload: {
        channelId: string;
        messageId: string;
        content: string;
      };
    }
  | {
      action: 'DELETE_MESSAGE';
      payload: {
        channelId: string;
        messageId: string;
      };
    }
  | {
      action: 'PIN_MESSAGE';
      payload: {
        channelId: string;
        messageId: string;
        pinned: boolean;
      };
    }
  | {
      action: 'REACTION_TOGGLE';
      payload: {
        channelId: string;
        messageId: string;
        emoji: string;
      };
    }
  | {
      action: 'TYPING_START';
      payload: {
        channelId: string;
      };
    }
  | {
      action: 'SET_STATUS';
      payload: {
        status: 'online' | 'offline' | 'idle' | 'dnd' | 'invisible';
      };
    }
  | {
      action: 'VOICE_JOIN';
      payload: {
        channelId: string;
      };
    }
  | {
      action: 'VOICE_LEAVE';
      payload?: Record<string, never>;
    }
  | {
      action: 'VOICE_STATE_UPDATE';
      payload: {
        muted: boolean;
        deafened: boolean;
        camera?: boolean;
        screen?: boolean;
      };
    }
  | {
      action: 'WEBRTC_SIGNAL';
      payload: {
        targetUserId: string;
        channelId: string;
        signal: WebRtcSignalPayload;
      };
    }
  | {
      action: 'CALL_RING';
      payload: {
        dmId: string;
        withVideo?: boolean;
      };
    }
  | {
      action: 'CALL_DECLINE';
      payload: {
        dmId: string;
      };
    }
  | {
      action: 'SOUNDBOARD_PLAY';
      payload: {
        serverId: string;
        soundId: string;
      };
    }
  | {
      action: 'SET_ACTIVITY';
      payload: {
        activity: UserActivity | null;
      };
    }
  | {
      action: 'CLIENT_VISIBILITY';
      payload: {
        visible: boolean;
      };
    }
  | {
      action: 'VOICE_MOD_ACTION';
      payload: {
        serverId: string;
        targetUserId: string;
        kind: 'mute' | 'unmute' | 'deafen' | 'undeafen' | 'disconnect' | 'move';
        targetChannelId?: string;
      };
    }
  | {
      action: 'VOICE_REACTION';
      payload: {
        channelId: string;
        emoji: string;
      };
    }
  | {
      action: 'STAGE_ACTION';
      payload: {
        channelId: string;
        type: 'raise_hand' | 'lower_hand' | 'invite_speaker' | 'move_to_audience';
        targetUserId?: string;
      };
    }
  | {
      action: 'WATCH_TOGETHER_UPDATE';
      payload: {
        channelId: string;
        type: 'start' | 'play' | 'pause' | 'seek' | 'stop';
        videoId?: string;
        title?: string;
        positionSec?: number;
      };
    }
  | {
      action: 'BOT_COMMAND';
      payload: {
        channelId: string;
        botId: string;
        commandName: string;
        args?: string;
      };
    };

export type ServerEvent =
  | {
      type: 'INIT_STATE';
      payload: {
        messagesByChannel: Record<string, Message[]>;
        users: UserPublic[];
        servers: ServerFull[];
        dms: DmChannel[];
        readStates: Record<string, number>;
        voiceStates: Record<string, VoiceParticipant[]>;
        activities?: Record<string, UserActivity>;
        bookmarkedIds?: string[];
        favoriteGifs?: FavoriteGif[];
        watchTogether?: Record<string, WatchTogetherState>;
      };
    }
  | {
      type: 'VOICE_STATES_SYNC';
      payload: {
        voiceStates: Record<string, VoiceParticipant[]>;
      };
    }
  | {
      type: 'WEBRTC_SIGNAL';
      payload: {
        fromUserId: string;
        channelId: string;
        signal: WebRtcSignalPayload;
      };
    }
  | {
      type: 'USER_UPDATE';
      payload: {
        user: UserPublic;
      };
    }
  | {
      type: 'DM_UPDATE';
      payload: {
        dm: DmChannel;
      };
    }
  | {
      type: 'DM_DELETE';
      payload: {
        dmId: string;
      };
    }
  | {
      type: 'SERVER_UPDATE';
      payload: {
        server: ServerFull;
      };
    }
  | {
      type: 'SERVER_DELETE';
      payload: {
        serverId: string;
      };
    }
  | {
      type: 'MESSAGE_CREATE';
      payload: {
        channelId: string;
        message: Message;
      };
    }
  | {
      type: 'MESSAGE_UPDATE';
      payload: {
        channelId: string;
        message: Message;
      };
    }
  | {
      type: 'MESSAGE_DELETE';
      payload: {
        channelId: string;
        messageId: string;
      };
    }
  | {
      type: 'MESSAGES_PURGED';
      payload: {
        channelId: string;
        messageIds: string[];
      };
    }
  | {
      type: 'TYPING_START';
      payload: {
        channelId: string;
        userId: string;
        displayName: string;
      };
    }
  | {
      type: 'PRESENCE_UPDATE';
      payload: {
        userId: string;
        status: UserStatus;
      };
    }
  | {
      type: 'ACTIVITY_UPDATE';
      payload: {
        userId: string;
        activity: UserActivity | null;
      };
    }
  | {
      type: 'CALL_INCOMING';
      payload: {
        dmId: string;
        fromUserId: string;
        fromName: string;
        fromAvatarUrl: string | null;
        withVideo: boolean;
        dmName: string | null;
        isGroup: boolean;
      };
    }
  | {
      type: 'CALL_DECLINED';
      payload: {
        dmId: string;
        userId: string;
      };
    }
  | {
      type: 'SOUNDBOARD_PLAYED';
      payload: {
        channelId: string;
        serverId: string;
        sound: ServerSound;
        playedBy: string;
        playedByName: string;
      };
    }
  | {
      type: 'SLOWMODE_REJECT';
      payload: {
        channelId: string;
        retryAfterSec: number;
      };
    }
  | {
      type: 'RELATIONSHIP_UPDATE';
      payload: {
        userId: string;
        relationship: RelationshipRecord | null;
      };
    }
  | {
      type: 'VOICE_MOD_ENFORCE';
      payload: {
        action: 'mute' | 'unmute' | 'deafen' | 'undeafen' | 'disconnect' | 'move';
        targetChannelId?: string;
        byName: string;
      };
    }
  | {
      type: 'VOICE_REACTION';
      payload: {
        channelId: string;
        userId: string;
        emoji: string;
        ts: number;
      };
    }
  | {
      type: 'WATCH_TOGETHER_SYNC';
      payload: {
        channelId: string;
        state: WatchTogetherState | null;
      };
    };
