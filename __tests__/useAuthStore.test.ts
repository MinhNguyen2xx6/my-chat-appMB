import axios from 'axios';
import * as Keychain from 'react-native-keychain';
import { MMKV } from 'react-native-mmkv';
import api, { ensureAccessToken, isAuthError } from '../src/services/api/client';
import { disconnectSocket } from '../src/services/socket';
import { useAuthStore } from '../src/store/useAuthStore';
import { useChatStore } from '../src/store/useChatStore';
import {
  resetCacheInstanceForTest,
  saveCachedUser,
} from '../src/utils/cache';
import { clearTokens } from '../src/utils/storage';

jest.mock('../src/services/socket', () => ({
  connectSocket: jest.fn(),
  disconnectSocket: jest.fn(),
  refreshSocketAuth: jest.fn(),
  getSocket: jest.fn(() => null),
  emitTyping: jest.fn(),
}));

jest.mock('../src/services/fcm', () => ({
  unregisterFcmOnSignOut: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../src/services/api/client', () => {
  const actual = jest.requireActual('../src/services/api/client');
  return {
    ...actual,
    __esModule: true,
    default: {
      get: jest.fn(),
      post: jest.fn(),
      patch: jest.fn(),
      delete: jest.fn(),
      interceptors: {
        request: { use: jest.fn() },
        response: { use: jest.fn() },
      },
    },
    ensureAccessToken: jest.fn(),
  };
});

jest.mock('../src/utils/storage', () => {
  const actual = jest.requireActual('../src/utils/storage');
  return {
    ...actual,
    clearTokens: jest.fn().mockResolvedValue(undefined),
  };
});

const mockedApi = api as jest.Mocked<typeof api>;
const mockedEnsureAccessToken = ensureAccessToken as jest.Mock;
const mockedDisconnectSocket = disconnectSocket as jest.Mock;
const mockedClearTokens = clearTokens as jest.Mock;
const mockedKeychain = Keychain as jest.Mocked<typeof Keychain>;
const mockedMMKV = MMKV as unknown as jest.Mock;

const makeAxiosError = (status?: number, data?: any) => {
  const err: any = new Error(status ? `Request failed with ${status}` : 'Network Error');
  err.isAxiosError = true;
  if (status !== undefined) {
    err.response = { status, data };
  }
  return err;
};

describe('useAuthStore session & encrypted cache behavior', () => {
  const mockUser = {
    _id: 'user_auth_1',
    username: 'phuc',
    email: 'phuc@example.com',
    displayName: 'Vo Thanh Phuc',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    resetCacheInstanceForTest();
    useChatStore.getState().reset();
    useAuthStore.setState({
      user: mockUser,
      loading: false,
      isSessionReady: false,
      isSyncing: false,
      isOffline: false,
    });
  });

  test('syncSession does NOT log out on business 403 error', async () => {
    const biz403 = makeAxiosError(403, {
      code: 'USER_BLOCKED',
      message: 'Bạn không thể thực hiện thao tác này',
    });
    expect(axios.isAxiosError(biz403)).toBe(true);
    expect(isAuthError(biz403)).toBe(false);

    mockedEnsureAccessToken.mockResolvedValueOnce('valid-token');
    mockedApi.get.mockRejectedValueOnce(biz403);

    const ok = await useAuthStore.getState().syncSession();

    expect(ok).toBe(false);
    expect(useAuthStore.getState().user).toEqual(mockUser);
    expect(useAuthStore.getState().isOffline).toBe(true);
    expect(mockedClearTokens).not.toHaveBeenCalled();
    expect(mockedDisconnectSocket).not.toHaveBeenCalled();
  });

  test('syncSession keeps cached user and marks offline on network failure', async () => {
    const netErr = makeAxiosError(undefined);
    expect(isAuthError(netErr)).toBe(false);

    mockedEnsureAccessToken.mockRejectedValueOnce(netErr);

    const ok = await useAuthStore.getState().syncSession();

    expect(ok).toBe(false);
    expect(useAuthStore.getState().user).toEqual(mockUser);
    expect(useAuthStore.getState().isOffline).toBe(true);
    expect(mockedClearTokens).not.toHaveBeenCalled();
  });

  test('syncSession logs out cleanly on 401 Unauthorized', async () => {
    const err401 = makeAxiosError(401, { message: 'Token expired' });
    expect(isAuthError(err401)).toBe(true);

    mockedEnsureAccessToken.mockRejectedValueOnce(err401);

    const ok = await useAuthStore.getState().syncSession();

    expect(ok).toBe(false);
    expect(useAuthStore.getState().user).toBeNull();
    expect(useAuthStore.getState().isSessionReady).toBe(false);
    expect(mockedDisconnectSocket).toHaveBeenCalledTimes(1);
    expect(mockedClearTokens).toHaveBeenCalledTimes(1);
  });

  test('syncSession logs out cleanly on 403 SESSION_REVOKED and REFRESH_TOKEN_REUSED', async () => {
    for (const code of ['SESSION_REVOKED', 'REFRESH_TOKEN_REUSED']) {
      jest.clearAllMocks();
      useAuthStore.setState({ user: mockUser, isSessionReady: true, isOffline: false });

      const revokedErr = makeAxiosError(403, { code });
      expect(isAuthError(revokedErr)).toBe(true);
      mockedEnsureAccessToken.mockRejectedValueOnce(revokedErr);

      const ok = await useAuthStore.getState().syncSession();

      expect(ok).toBe(false);
      expect(useAuthStore.getState().user).toBeNull();
      expect(mockedDisconnectSocket).toHaveBeenCalledTimes(1);
      expect(mockedClearTokens).toHaveBeenCalledTimes(1);
    }
  });

  test('init opens MMKV with Keychain encryptionKey before reading offline cache across cold starts', async () => {
    // Giả lập đĩa MMKV bền vững theo (id + encryptionKey): sai key sẽ không đọc được dữ liệu
    const diskByKey = new Map<string, Map<string, string>>();
    mockedMMKV.mockImplementation((opts?: { id?: string; encryptionKey?: string }) => {
      const bucketKey = `${opts?.id || 'default'}::${opts?.encryptionKey || 'plain'}`;
      if (!diskByKey.has(bucketKey)) {
        diskByKey.set(bucketKey, new Map<string, string>());
      }
      const store = diskByKey.get(bucketKey)!;
      return {
        getString: (k: string) => store.get(k),
        set: (k: string, v: string) => store.set(k, v),
        delete: (k: string) => store.delete(k),
        clearAll: () => store.clear(),
        recrypt: jest.fn(),
      };
    });

    mockedKeychain.getGenericPassword.mockImplementation(async (opts?: any) => {
      if (opts?.service === 'mychat-cache-key') {
        return { username: 'cacheKey', password: 'secret-32-char-encryption-key', service: 'mychat-cache-key' } as any;
      }
      if (opts?.service === 'refresh') {
        return { username: 'refreshToken', password: 'valid-refresh-token', service: 'refresh' } as any;
      }
      return false;
    });

    // Lần chạy 1: khởi tạo cache mã hóa & lưu user vào MMKV
    mockedEnsureAccessToken.mockRejectedValue(makeAxiosError(undefined));
    await useAuthStore.getState().init();
    saveCachedUser(mockUser);

    // Giả lập tắt hẳn app (Force Stop / Cold Start #2) trong chế độ máy bay
    resetCacheInstanceForTest();
    useAuthStore.setState({ user: null, loading: true, isOffline: false });

    await useAuthStore.getState().init();

    // Đảm bảo MMKV luôn được mở kèm encryptionKey từ Keychain và đọc lại đúng user offline
    expect(mockedMMKV).toHaveBeenLastCalledWith({
      id: 'mychat-cache',
      encryptionKey: 'secret-32-char-encryption-key',
    });
    expect(useAuthStore.getState().user).toEqual(mockUser);
    expect(useAuthStore.getState().loading).toBe(false);
  });
});
