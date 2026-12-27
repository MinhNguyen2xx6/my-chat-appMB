import * as Keychain from 'react-native-keychain';

// Giữ access token trong RAM, lưu mã hóa refresh token trong Keychain/Keystore
let accessToken: string | null = null;

export const getAccessToken = () => accessToken;
export const setAccessToken = (t: string | null) => {
  accessToken = t;
};

export const saveRefreshToken = (t: string) =>
  Keychain.setGenericPassword('refreshToken', t, {
    service: 'refresh',
    accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });

export const getRefreshToken = async (): Promise<string | null> => {
  const c = await Keychain.getGenericPassword({ service: 'refresh' });
  return c ? c.password : null;
};

export const clearTokens = async () => {
  accessToken = null;
  await Keychain.resetGenericPassword({ service: 'refresh' });
};

const CACHE_KEY_SERVICE = 'mychat-cache-key';

const generateRandomKey = (): string => {
  const chars =
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let out = '';
  for (let i = 0; i < 32; i++) {
    out += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return out;
};

// Lấy hoặc tạo khóa mã hóa MMKV lưu an toàn trong Keychain/Keystore
export const getOrCreateCacheEncryptionKey = async (): Promise<
  string | null
> => {
  try {
    const existing = await Keychain.getGenericPassword({
      service: CACHE_KEY_SERVICE,
    });
    if (existing && existing.password) {
      return existing.password;
    }
    const newKey = generateRandomKey();
    await Keychain.setGenericPassword('cacheKey', newKey, {
      service: CACHE_KEY_SERVICE,
      accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
    return newKey;
  } catch {
    return null;
  }
};
