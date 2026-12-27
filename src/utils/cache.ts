import { MMKV } from 'react-native-mmkv';
import type { User } from '../store/useAuthStore';
import type {
  Conversation,
  Friend,
  FriendRequest,
  Message,
} from '../types';

const CACHE_VERSION = 1;
const AUTH_USER_KEY = 'auth_user';
const CHAT_CACHE_PREFIX = 'chat_cache:';

// Giới hạn số lượng bản ghi lưu cache để đọc/ghi MMKV luôn nhanh (< 5ms)
const MAX_CACHED_CONVERSATIONS = 100;
const MAX_CACHED_MESSAGES_PER_CONV = 50;
const PERSIST_DEBOUNCE_MS = 250;

export interface CachedChatData {
  version: number;
  updatedAt: number;
  conversations: Conversation[];
  messagesByConversation: Record<string, Message[]>;
  friends: Friend[];
  friendRequests: FriendRequest[];
  hasMoreMessages: Record<string, boolean>;
  nextCursorByConversation: Record<string, string | undefined>;
}

export type ChatCachePayload = Omit<CachedChatData, 'version' | 'updatedAt'>;

interface SimpleStorage {
  getString: (key: string) => string | undefined;
  set: (key: string, value: string) => void;
  remove: (key: string) => void;
  clearAll: () => void;
  recrypt?: (key: string | undefined) => void;
}

const createFallbackStorage = (): SimpleStorage => {
  const map = new Map<string, string>();
  return {
    getString: (key) => map.get(key),
    set: (key, value) => {
      map.set(key, value);
    },
    remove: (key) => {
      map.delete(key);
    },
    clearAll: () => {
      map.clear();
    },
  };
};

let mmkvInstance: SimpleStorage | null = null;

const getStorage = (): SimpleStorage => {
  if (mmkvInstance) {
    return mmkvInstance;
  }
  try {
    const instance = new MMKV({ id: 'mychat-cache' });
    mmkvInstance = {
      getString: (key) => instance.getString(key),
      set: (key, value) => instance.set(key, value),
      remove: (key) => {
        instance.delete(key);
      },
      clearAll: () => {
        instance.clearAll();
      },
      recrypt: (key) => {
        instance.recrypt(key);
      },
    };
  } catch (err) {
    if (__DEV__) {
      console.warn('[Cache] Không thể khởi tạo MMKV, dùng fallback RAM:', err);
    }
    mmkvInstance = createFallbackStorage();
  }
  return mmkvInstance;
};

const chatCacheKey = (userId: string) => `${CHAT_CACHE_PREFIX}${userId}`;

// --------------------
// Auth User Cache
// --------------------
export const getCachedUser = (): User | null => {
  try {
    const raw = getStorage().getString(AUTH_USER_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as User;
    return parsed && typeof parsed._id === 'string' ? parsed : null;
  } catch {
    return null;
  }
};

export const saveCachedUser = (user: User): void => {
  try {
    getStorage().set(AUTH_USER_KEY, JSON.stringify(user));
  } catch {
    // Bỏ qua lỗi ghi cache để không ảnh hưởng luồng chính
  }
};

export const clearCachedUser = (): void => {
  try {
    getStorage().remove(AUTH_USER_KEY);
  } catch {
    // ignore
  }
};

// --------------------
// Chat Data Cache (theo userId)
// --------------------
const trimChatPayload = (payload: ChatCachePayload): CachedChatData => {
  const sortedConvs = [...payload.conversations]
    .sort((a, b) => b.lastMessageTime - a.lastMessageTime)
    .slice(0, MAX_CACHED_CONVERSATIONS);

  const allowedConvIds = new Set(sortedConvs.map((c) => c.id));
  const trimmedMessages: Record<string, Message[]> = {};
  const trimmedHasMore: Record<string, boolean> = {};
  const trimmedCursors: Record<string, string | undefined> = {};

  for (const [convId, msgs] of Object.entries(payload.messagesByConversation)) {
    if (!allowedConvIds.has(convId)) {
      continue;
    }
    if (Array.isArray(msgs) && msgs.length > 0) {
      trimmedMessages[convId] = msgs.slice(-MAX_CACHED_MESSAGES_PER_CONV);
      if (convId in payload.hasMoreMessages) {
        trimmedHasMore[convId] = payload.hasMoreMessages[convId];
      }
      if (convId in payload.nextCursorByConversation) {
        trimmedCursors[convId] = payload.nextCursorByConversation[convId];
      }
    }
  }

  return {
    version: CACHE_VERSION,
    updatedAt: Date.now(),
    conversations: sortedConvs,
    messagesByConversation: trimmedMessages,
    friends: payload.friends,
    friendRequests: payload.friendRequests,
    hasMoreMessages: trimmedHasMore,
    nextCursorByConversation: trimmedCursors,
  };
};

export const getCachedChatData = (userId: string): CachedChatData | null => {
  if (!userId) {
    return null;
  }
  try {
    const raw = getStorage().getString(chatCacheKey(userId));
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as CachedChatData;
    if (!parsed || parsed.version !== CACHE_VERSION) {
      return null;
    }

    // Tin nhắn còn ở trạng thái 'sending' từ phiên trước (app bị đóng đột ngột)
    // chuyển sang 'failed' để người dùng có thể bấm gửi lại
    const normalizedMessages: Record<string, Message[]> = {};
    if (
      parsed.messagesByConversation &&
      typeof parsed.messagesByConversation === 'object'
    ) {
      for (const [convId, list] of Object.entries(
        parsed.messagesByConversation,
      )) {
        if (Array.isArray(list)) {
          normalizedMessages[convId] = list.map((m) =>
            m.status === 'sending' ? { ...m, status: 'failed' } : m,
          );
        }
      }
    }

    return {
      version: parsed.version,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0,
      conversations: Array.isArray(parsed.conversations)
        ? parsed.conversations
        : [],
      messagesByConversation: normalizedMessages,
      friends: Array.isArray(parsed.friends) ? parsed.friends : [],
      friendRequests: Array.isArray(parsed.friendRequests)
        ? parsed.friendRequests
        : [],
      hasMoreMessages:
        parsed.hasMoreMessages && typeof parsed.hasMoreMessages === 'object'
          ? parsed.hasMoreMessages
          : {},
      nextCursorByConversation:
        parsed.nextCursorByConversation &&
        typeof parsed.nextCursorByConversation === 'object'
          ? parsed.nextCursorByConversation
          : {},
    };
  } catch {
    return null;
  }
};

let pendingTimer: ReturnType<typeof setTimeout> | null = null;
let pendingWrite: { userId: string; payload: ChatCachePayload } | null = null;

const writeChatCacheNow = (userId: string, payload: ChatCachePayload): void => {
  try {
    const data = trimChatPayload(payload);
    getStorage().set(chatCacheKey(userId), JSON.stringify(data));
  } catch {
    // Bỏ qua lỗi ghi cache
  }
};

export const schedulePersistChatCache = (
  userId: string,
  payload: ChatCachePayload,
): void => {
  if (!userId) {
    return;
  }
  pendingWrite = { userId, payload };
  if (pendingTimer) {
    clearTimeout(pendingTimer);
  }
  pendingTimer = setTimeout(() => {
    pendingTimer = null;
    if (pendingWrite) {
      const { userId: uid, payload: data } = pendingWrite;
      pendingWrite = null;
      writeChatCacheNow(uid, data);
    }
  }, PERSIST_DEBOUNCE_MS);
};

export const flushChatCache = (): void => {
  if (pendingTimer) {
    clearTimeout(pendingTimer);
    pendingTimer = null;
  }
  if (pendingWrite) {
    const { userId, payload } = pendingWrite;
    pendingWrite = null;
    writeChatCacheNow(userId, payload);
  }
};

export const cancelPendingChatCache = (): void => {
  if (pendingTimer) {
    clearTimeout(pendingTimer);
    pendingTimer = null;
  }
  pendingWrite = null;
};

export const clearCachedChatData = (userId?: string): void => {
  cancelPendingChatCache();
  try {
    if (userId) {
      getStorage().remove(chatCacheKey(userId));
    }
  } catch {
    // ignore
  }
};

let cacheEncrypted = false;

export const enableCacheEncryption = (key: string | null): void => {
  if (!key || cacheEncrypted) {
    return;
  }
  try {
    getStorage().recrypt?.(key);
    cacheEncrypted = true;
  } catch {
    // Bỏ qua nếu môi trường test dùng fallback RAM
  }
};

export const clearAllCache = (): void => {
  cancelPendingChatCache();
  try {
    getStorage().clearAll();
  } catch {
    // ignore
  }
};
