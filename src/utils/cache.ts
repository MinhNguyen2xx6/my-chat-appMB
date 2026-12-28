import { MMKV } from 'react-native-mmkv';
import type { User } from '../store/useAuthStore';
import type {
  Conversation,
  Friend,
  FriendRequest,
  Message,
} from '../types';

const CACHE_VERSION = 2;
const LEGACY_CACHE_VERSION = 1;
const AUTH_USER_KEY = 'auth_user';
const LEGACY_CHAT_CACHE_PREFIX = 'chat_cache:';
const CHAT_META_PREFIX = 'chat_meta:';
const CHAT_MSGS_PREFIX = 'chat_msgs:';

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

interface StoredChatMeta {
  version: number;
  updatedAt: number;
  conversations: Conversation[];
  friends: Friend[];
  friendRequests: FriendRequest[];
  hasMoreMessages: Record<string, boolean>;
  nextCursorByConversation: Record<string, string | undefined>;
  cachedConvIds: string[];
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
let cacheEncrypted = false;
let activeEncryptionKey: string | null = null;

const createMMKVWrapper = (encryptionKey?: string): SimpleStorage => {
  const instance = new MMKV(
    encryptionKey
      ? { id: 'mychat-cache', encryptionKey }
      : { id: 'mychat-cache' },
  );
  return {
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
};

const getStorage = (): SimpleStorage => {
  if (mmkvInstance) {
    return mmkvInstance;
  }
  try {
    mmkvInstance = createMMKVWrapper(activeEncryptionKey ?? undefined);
    if (activeEncryptionKey) {
      cacheEncrypted = true;
    }
  } catch (err) {
    if (__DEV__) {
      console.warn('[Cache] Không thể khởi tạo MMKV, dùng fallback RAM:', err);
    }
    mmkvInstance = createFallbackStorage();
  }
  return mmkvInstance;
};

const legacyChatCacheKey = (userId: string) =>
  `${LEGACY_CHAT_CACHE_PREFIX}${userId}`;
const chatMetaKey = (userId: string) => `${CHAT_META_PREFIX}${userId}`;
const chatMsgsKey = (userId: string, convId: string) =>
  `${CHAT_MSGS_PREFIX}${userId}:${convId}`;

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
// Chat Data Cache (tách key MMKV theo từng conversationId)
// --------------------
const normalizeSendingToFailed = (list: Message[]): Message[] =>
  list.map((m) => (m.status === 'sending' ? { ...m, status: 'failed' } : m));

export const getCachedChatData = (userId: string): CachedChatData | null => {
  if (!userId) {
    return null;
  }
  const storage = getStorage();
  try {
    const rawMeta = storage.getString(chatMetaKey(userId));
    if (rawMeta) {
      const meta = JSON.parse(rawMeta) as StoredChatMeta;
      if (meta && meta.version === CACHE_VERSION) {
        const messagesByConversation: Record<string, Message[]> = {};
        const convIds = Array.isArray(meta.cachedConvIds)
          ? meta.cachedConvIds
          : [];
        for (const convId of convIds) {
          const rawMsgs = storage.getString(chatMsgsKey(userId, convId));
          if (!rawMsgs) continue;
          try {
            const parsedMsgs = JSON.parse(rawMsgs);
            if (Array.isArray(parsedMsgs)) {
              messagesByConversation[convId] =
                normalizeSendingToFailed(parsedMsgs);
            }
          } catch {
            // Bỏ qua hội thoại lỗi JSON đơn lẻ
          }
        }
        return {
          version: meta.version,
          updatedAt: typeof meta.updatedAt === 'number' ? meta.updatedAt : 0,
          conversations: Array.isArray(meta.conversations)
            ? meta.conversations
            : [],
          messagesByConversation,
          friends: Array.isArray(meta.friends) ? meta.friends : [],
          friendRequests: Array.isArray(meta.friendRequests)
            ? meta.friendRequests
            : [],
          hasMoreMessages:
            meta.hasMoreMessages && typeof meta.hasMoreMessages === 'object'
              ? meta.hasMoreMessages
              : {},
          nextCursorByConversation:
            meta.nextCursorByConversation &&
            typeof meta.nextCursorByConversation === 'object'
              ? meta.nextCursorByConversation
              : {},
        };
      }
    }

    // Fallback đọc cache v1 (1 khối JSON cũ) và tự động migrate sang v2
    const rawLegacy = storage.getString(legacyChatCacheKey(userId));
    if (!rawLegacy) {
      return null;
    }
    const parsed = JSON.parse(rawLegacy) as CachedChatData;
    if (!parsed || parsed.version !== LEGACY_CACHE_VERSION) {
      return null;
    }
    const normalizedMessages: Record<string, Message[]> = {};
    if (
      parsed.messagesByConversation &&
      typeof parsed.messagesByConversation === 'object'
    ) {
      for (const [convId, list] of Object.entries(
        parsed.messagesByConversation,
      )) {
        if (Array.isArray(list)) {
          normalizedMessages[convId] = normalizeSendingToFailed(list);
        }
      }
    }
    const migrated: CachedChatData = {
      version: CACHE_VERSION,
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
    writeChatCacheNow(userId, migrated);
    storage.remove(legacyChatCacheKey(userId));
    return migrated;
  } catch {
    return null;
  }
};

let pendingTimer: ReturnType<typeof setTimeout> | null = null;
let pendingWrite: { userId: string; payload: ChatCachePayload } | null = null;
// Theo dõi tham chiếu mảng tin nhắn đã ghi để chỉ stringify các hội thoại thực sự thay đổi
let lastWrittenUserId: string | null = null;
let lastWrittenMsgRefs: Record<string, Message[]> = {};
let lastWrittenConvIds: Set<string> = new Set();

const writeChatCacheNow = (userId: string, payload: ChatCachePayload): void => {
  try {
    const storage = getStorage();
    if (lastWrittenUserId !== userId) {
      lastWrittenUserId = userId;
      lastWrittenMsgRefs = {};
      lastWrittenConvIds = new Set();
    }

    const sortedConvs = [...payload.conversations]
      .sort((a, b) => b.lastMessageTime - a.lastMessageTime)
      .slice(0, MAX_CACHED_CONVERSATIONS);

    const allowedConvIds = new Set(sortedConvs.map((c) => c.id));
    const trimmedHasMore: Record<string, boolean> = {};
    const trimmedCursors: Record<string, string | undefined> = {};
    const activeCachedConvIds: string[] = [];

    for (const [convId, msgs] of Object.entries(payload.messagesByConversation)) {
      if (!allowedConvIds.has(convId)) {
        continue;
      }
      if (Array.isArray(msgs) && msgs.length > 0) {
        activeCachedConvIds.push(convId);
        // Chỉ ghi lại key MMKV của hội thoại có thay đổi tham chiếu mảng tin nhắn
        if (lastWrittenMsgRefs[convId] !== msgs) {
          const trimmed = msgs.slice(-MAX_CACHED_MESSAGES_PER_CONV);
          storage.set(chatMsgsKey(userId, convId), JSON.stringify(trimmed));
          lastWrittenMsgRefs[convId] = msgs;
        }
        if (convId in payload.hasMoreMessages) {
          trimmedHasMore[convId] = payload.hasMoreMessages[convId];
        }
        if (convId in payload.nextCursorByConversation) {
          trimmedCursors[convId] = payload.nextCursorByConversation[convId];
        }
      }
    }

    // Dọn các key tin nhắn của hội thoại đã bị xóa hoặc vượt quá giới hạn 100
    const nextConvIdSet = new Set(activeCachedConvIds);
    for (const prevConvId of lastWrittenConvIds) {
      if (!nextConvIdSet.has(prevConvId)) {
        storage.remove(chatMsgsKey(userId, prevConvId));
        delete lastWrittenMsgRefs[prevConvId];
      }
    }
    lastWrittenConvIds = nextConvIdSet;

    const meta: StoredChatMeta = {
      version: CACHE_VERSION,
      updatedAt: Date.now(),
      conversations: sortedConvs,
      friends: payload.friends,
      friendRequests: payload.friendRequests,
      hasMoreMessages: trimmedHasMore,
      nextCursorByConversation: trimmedCursors,
      cachedConvIds: activeCachedConvIds,
    };
    storage.set(chatMetaKey(userId), JSON.stringify(meta));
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
      const storage = getStorage();
      const rawMeta = storage.getString(chatMetaKey(userId));
      if (rawMeta) {
        try {
          const meta = JSON.parse(rawMeta) as StoredChatMeta;
          if (Array.isArray(meta?.cachedConvIds)) {
            for (const convId of meta.cachedConvIds) {
              storage.remove(chatMsgsKey(userId, convId));
            }
          }
        } catch {
          // ignore
        }
      }
      storage.remove(chatMetaKey(userId));
      storage.remove(legacyChatCacheKey(userId));
    }
    lastWrittenUserId = null;
    lastWrittenMsgRefs = {};
    lastWrittenConvIds = new Set();
  } catch {
    // ignore
  }
};

/**
 * Khởi tạo MMKV với encryptionKey ngay từ đầu (trước mọi thao tác đọc/ghi cache)
 * để tránh mở file đã mã hóa mà thiếu key ở lần khởi động lạnh (cold start) tiếp theo.
 */
export const initEncryptedCache = (key: string | null): void => {
  if (!key) {
    return;
  }
  if (cacheEncrypted && activeEncryptionKey === key && mmkvInstance) {
    return;
  }
  activeEncryptionKey = key;
  try {
    if (!mmkvInstance) {
      mmkvInstance = createMMKVWrapper(key);
      cacheEncrypted = true;
      return;
    }
    // Trường hợp hiếm gặp khi instance đã được mở trước (ví dụ môi trường test)
    mmkvInstance.recrypt?.(key);
    cacheEncrypted = true;
  } catch {
    // Bỏ qua nếu môi trường test dùng fallback RAM
  }
};

export const enableCacheEncryption = (key: string | null): void => {
  initEncryptedCache(key);
};

export const resetCacheInstanceForTest = (): void => {
  cancelPendingChatCache();
  mmkvInstance = null;
  cacheEncrypted = false;
  activeEncryptionKey = null;
  lastWrittenUserId = null;
  lastWrittenMsgRefs = {};
  lastWrittenConvIds = new Set();
};

export const clearAllCache = (): void => {
  cancelPendingChatCache();
  lastWrittenUserId = null;
  lastWrittenMsgRefs = {};
  lastWrittenConvIds = new Set();
  try {
    getStorage().clearAll();
  } catch {
    // ignore
  }
};
