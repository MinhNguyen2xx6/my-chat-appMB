export type MainTabKey =
  | 'messages'
  | 'contacts'
  | 'discover'
  | 'timeline'
  | 'profile';

export type MessageType =
  | 'text'
  | 'image'
  | 'video'
  | 'audio'
  | 'file'
  | 'sticker'
  | 'voice'
  | 'location'
  | 'call'
  | 'system';

export type MessageStatus = 'sending' | 'sent' | 'seen' | 'failed';

export interface Member {
  id: string;
  name: string;
  avatarUrl?: string;
  isOnline: boolean;
  lastActiveText?: string;
  role?: 'owner' | 'admin' | 'member';
  phone?: string;
}

export interface CallInfo {
  callId?: string;
  mediaType: 'audio' | 'video';
  status: 'ended' | 'missed' | 'rejected' | 'cancelled' | 'busy';
  durationSec: number;
}

export interface MessageReaction {
  emoji: string;
  userIds: string[];
}

export interface ReplyPreview {
  id: string;
  senderName?: string;
  content: string;
  type?: MessageType;
}

export interface TypingUser {
  userId: string;
  displayName?: string;
}

export interface Message {
  id: string;
  clientMessageId?: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  type: MessageType;
  content: string;
  createdAt: number; // epoch ms
  status: MessageStatus;
  editedAt?: number;
  isRecalled?: boolean;
  reactions?: MessageReaction[];
  replyTo?: ReplyPreview;
  // Optional payloads by type
  imageUrl?: string;
  imageType?: string;
  imageFileName?: string;
  fileUrl?: string;
  fileKey?: string;
  mimeType?: string;
  fileName?: string;
  fileSize?: string;
  fileSizeBytes?: number;
  fileExt?: string;
  stickerId?: string;
  stickerPackId?: string;
  stickerUrl?: string;
  stickerEmoji?: string;
  stickerLabel?: string;
  voiceDurationSec?: number;
  locationName?: string;
  locationAddress?: string;
  callInfo?: CallInfo;
}

export interface Conversation {
  id: string;
  name: string;
  isGroup: boolean;
  avatarUrl?: string;
  members: Member[];
  createdBy?: string;
  admins?: string[];
  allowMemberInvite?: boolean;
  lastMessageText: string;
  lastMessageSender?: string;
  lastMessageTime: number;
  unreadCount: number;
  isPinned: boolean;
  isMuted: boolean;
  isBlocked?: boolean;
  isOnline?: boolean;
  lastActiveText?: string;
}

export interface Friend {
  id: string;
  friendshipId?: string;
  name: string;
  phone: string;
  avatarUrl?: string;
  isOnline: boolean;
  lastActiveText: string;
  bio?: string;
  conversationId?: string;
}

export interface FriendRequest {
  id: string;
  userId: string;
  name: string;
  phone: string;
  avatarUrl?: string;
  message: string;
  createdAt: number;
  mutualFriends: number;
}

export interface FriendSuggestion {
  id: string;
  name: string;
  username: string;
  avatarUrl?: string;
  mutualFriendsCount: number;
}

export interface OfficialAccount {
  id: string;
  name: string;
  category: string;
  description: string;
  verified: boolean;
  avatarEmoji: string;
  followersText: string;
}

export interface TimelinePost {
  id: string;
  authorId: string;
  authorName: string;
  createdAt: number;
  content: string;
  imageUrl?: string;
  likes: number;
  isLiked: boolean;
  commentsCount: number;
}

export interface DeviceSession {
  _id: string;
  id?: string;
  userAgent?: string;
  deviceName?: string;
  ip?: string;
  createdAt?: string;
  updatedAt?: string;
  expiresAt?: string;
  isCurrent?: boolean;
}

export interface BlockedUser {
  _id: string;
  id?: string;
  displayName?: string;
  username?: string;
  avatarUrl?: string;
  blockedAt?: string;
}

export interface CallHistoryItem {
  id: string;
  conversationId: string;
  mediaType: 'audio' | 'video';
  status: 'ended' | 'missed' | 'rejected' | 'cancelled' | 'busy' | 'ringing';
  direction: 'outgoing' | 'incoming';
  durationSec: number;
  createdAt: number;
  peer: {
    id: string;
    name: string;
    username?: string;
    avatarUrl?: string;
  };
}

export interface BackupDriveFile {
  id: string;
  name: string;
  sizeBytes?: number;
  createdTime?: string;
  modifiedTime?: string;
}

export interface BackupJob {
  id: string;
  type: 'backup' | 'restore';
  provider: 'google_drive' | 'local';
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
  progress: number; // 0..100
  stage?: string;
  message?: string;
  error?: string;
  fileName?: string;
  sizeBytes?: number;
  createdAt?: string;
  completedAt?: string;
}

export type MainStackParamList = {
  MainShell: undefined;
  ChatDetail: { conversationId: string };
  ConversationInfo: { conversationId: string };
  FriendRequests: undefined;
  AddFriend: { initialTab?: 'phone' | 'qr' } | undefined;
  CreateGroup: undefined;
  IncomingCall: undefined;
  VideoCall: undefined;
  CallHistory: undefined;
  EditProfile: undefined;
  AccountSecurity: undefined;
  BlockedUsers: undefined;
  BackupRestore: undefined;
  StorageData: undefined;
};
