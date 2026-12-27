import { create } from 'zustand';
import api, {
  ensureAccessToken,
  isAuthError,
  setOnLoggedOut,
  setOnTokenRefreshed,
} from '../services/api/client';
import * as authApi from '../services/api/auth';
import * as usersApi from '../services/api/users';
import { unregisterFcmOnSignOut } from '../services/fcm';
import { disconnectSocket } from '../services/socket';
import { useBackupStore } from './useBackupStore';
import { useChatStore } from './useChatStore';
import {
  getRefreshToken,
  clearTokens,
  getOrCreateCacheEncryptionKey,
} from '../utils/storage';
import {
  clearAllCache,
  clearCachedChatData,
  clearCachedUser,
  enableCacheEncryption,
  getCachedUser,
  saveCachedUser,
} from '../utils/cache';

export interface User {
  _id: string;
  username: string;
  email: string;
  displayName: string;
  avatarUrl?: string;
  bio?: string;
  phone?: string;
}

interface AuthState {
  user: User | null;
  loading: boolean; // true chỉ lúc kiểm tra phiên cục bộ khi mới mở app
  isSessionReady: boolean; // true khi đã có accessToken hợp lệ để gọi API & kết nối socket
  isSyncing: boolean;
  isOffline: boolean;
  init: () => Promise<void>;
  syncSession: () => Promise<boolean>;
  signIn: (username: string, password: string) => Promise<void>;
  signUp: (payload: authApi.SignUpPayload) => Promise<void>;
  signOut: () => Promise<void>;
  updateProfile: (payload: {
    displayName?: string;
    bio?: string;
    phone?: string;
  }) => Promise<User>;
  updateAvatar: (
    uri: string,
    type?: string,
    fileName?: string,
  ) => Promise<User>;
  changePassword: (
    currentPassword: string,
    newPassword: string,
  ) => Promise<void>;
}

let syncSessionPromise: Promise<boolean> | null = null;
const initialCachedUser = getCachedUser();

export const useAuthStore = create<AuthState>((set, get) => ({
  user: initialCachedUser,
  loading: !initialCachedUser,
  isSessionReady: false,
  isSyncing: false,
  isOffline: false,

  // Đồng bộ phiên đăng nhập với backend (không chặn UI nếu đã có cache)
  syncSession: async () => {
    if (syncSessionPromise) {
      return syncSessionPromise;
    }

    syncSessionPromise = (async () => {
      set({ isSyncing: true });
      try {
        await ensureAccessToken();
        set({ isSessionReady: true, isOffline: false });

        const { data } = await api.get('/users/me');
        if (data?.user) {
          saveCachedUser(data.user);
          useChatStore.getState().hydrateFromCache(data.user._id);
          set({ user: data.user, isOffline: false });
        }
        return true;
      } catch (err) {
        if (isAuthError(err)) {
          // Refresh token không hợp lệ hoặc đã bị thu hồi -> đăng xuất
          disconnectSocket();
          await clearTokens();
          clearAllCache();
          useChatStore.getState().reset();
          set({ user: null, isSessionReady: false, isOffline: false });
        } else {
          // Mất mạng / server cold-start -> giữ nguyên phiên cache, sẽ tự đồng bộ lại khi có mạng
          set({ isOffline: true });
        }
        return false;
      } finally {
        set({ isSyncing: false });
        syncSessionPromise = null;
      }
    })();

    return syncSessionPromise;
  },

  // Gọi 1 lần khi mở app: ưu tiên mở tức thì từ cache cục bộ rồi đồng bộ nền
  init: async () => {
    try {
      const cachedUser = getCachedUser();
      if (cachedUser) {
        // Hydrate ngay lập tức trước khi đọc Keychain (async) để không chặn render
        useChatStore.getState().hydrateFromCache(cachedUser._id);
      }

      // Kích hoạt mã hóa MMKV at-rest bằng khóa từ Keychain ở nền
      getOrCreateCacheEncryptionKey()
        .then(enableCacheEncryption)
        .catch(() => {});

      const rt = await getRefreshToken();

      if (!rt) {
        if (cachedUser) {
          clearAllCache();
          useChatStore.getState().reset();
        }
        set({
          user: null,
          loading: false,
          isSessionReady: false,
          isOffline: false,
        });
        return;
      }

      if (cachedUser) {
        set({
          user: cachedUser,
          loading: false,
          isSessionReady: false,
          isOffline: false,
        });
        // Đồng bộ token & thông tin mới nhất ở nền, không chặn màn hình mở app
        get().syncSession();
        return;
      }

      // Lần đầu mở sau khi cập nhật (chưa có user cache nhưng đã có refresh token)
      await get().syncSession();
    } catch {
      set({ isOffline: true });
    } finally {
      set({ loading: false });
    }
  },

  signIn: async (username, password) => {
    await authApi.signIn(username, password);
    const me = await api.get('/users/me');
    const user: User = me.data.user;
    saveCachedUser(user);
    useChatStore.getState().hydrateFromCache(user._id);
    set({
      user,
      isSessionReady: true,
      isOffline: false,
      loading: false,
    });
  },

  signUp: async (payload) => {
    await authApi.signUp(payload); // trả 204
  },

  signOut: async () => {
    const prevUserId = get().user?._id;
    await unregisterFcmOnSignOut();
    disconnectSocket();
    await authApi.signOut();
    clearCachedUser();
    clearCachedChatData(prevUserId);
    useChatStore.getState().reset();
    useBackupStore.getState().reset();
    set({
      user: null,
      isSessionReady: false,
      isSyncing: false,
      isOffline: false,
    });
  },

  updateProfile: async (payload) => {
    const { data } = await usersApi.updateMyProfile(payload);
    const current = get().user;
    const updatedUser: User = data?.user
      ? { ...(current ?? {}), ...data.user }
      : { ...(current as User), ...payload };
    saveCachedUser(updatedUser);
    set({ user: updatedUser });
    return updatedUser;
  },

  updateAvatar: async (uri, type, fileName) => {
    const { data } = await usersApi.updateMyAvatar(uri, type, fileName);
    const current = get().user;
    const updatedUser: User = data?.user
      ? { ...(current ?? {}), ...data.user }
      : {
          ...(current as User),
          avatarUrl: data?.avatarUrl ?? current?.avatarUrl,
        };
    saveCachedUser(updatedUser);
    set({ user: updatedUser });
    return updatedUser;
  },

  changePassword: async (currentPassword, newPassword) => {
    await usersApi.changePassword({ currentPassword, newPassword });
    // Backend thu hồi toàn bộ phiên sau khi đổi mật khẩu -> đăng xuất cục bộ
    const prevUserId = get().user?._id;
    disconnectSocket();
    await clearTokens();
    clearCachedUser();
    clearCachedChatData(prevUserId);
    useChatStore.getState().reset();
    useBackupStore.getState().reset();
    set({
      user: null,
      isSessionReady: false,
      isSyncing: false,
      isOffline: false,
    });
  },
}));

// Khi client.ts tự động refresh access token thành công (ví dụ khi người dùng kéo làm mới lúc vừa có mạng lại)
setOnTokenRefreshed(() => {
  const state = useAuthStore.getState();
  if (state.user && (!state.isSessionReady || state.isOffline)) {
    useAuthStore.setState({ isSessionReady: true, isOffline: false });
  }
});

// Khi refresh thất bại do lỗi xác thực (401/403), client.ts gọi hàm này để đẩy về màn đăng nhập
setOnLoggedOut(() => {
  disconnectSocket();
  clearAllCache();
  useChatStore.getState().reset();
  useAuthStore.setState({
    user: null,
    isSessionReady: false,
    isSyncing: false,
    isOffline: false,
  });
});
