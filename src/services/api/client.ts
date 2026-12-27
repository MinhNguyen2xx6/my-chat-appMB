import axios, { InternalAxiosRequestConfig } from 'axios';
import { API_URL } from '../../config/constants';
import { refreshSocketAuth } from '../socket';
import {
  getAccessToken,
  setAccessToken,
  getRefreshToken,
  saveRefreshToken,
  clearTokens,
} from '../../utils/storage';

// --------------------
// 1. Tạo Axios instance
// --------------------
export const api = axios.create({
  baseURL: API_URL,
  timeout: 60000, // 60 giây, đủ cho cold-start
  headers: { 'x-client': 'mobile' },
});

// --------------------
// 2. Refresh token logic
// --------------------
const REVOKED_SESSION_CODES = new Set([
  'SESSION_REVOKED',
  'REFRESH_TOKEN_INVALID',
  'REFRESH_TOKEN_REUSED',
  'TOKEN_REVOKED',
]);

export const isAuthError = (err: unknown): boolean => {
  if (axios.isAxiosError(err)) {
    const status = err.response?.status;
    // Chỉ đăng xuất khi 401; KHÔNG đăng xuất khi 403 nghiệp vụ (bị chặn, hủy kết bạn, bị kick nhóm)
    if (status === 401) {
      return true;
    }
    if (status === 403) {
      const code = String(
        (err.response?.data as any)?.code || '',
      ).toUpperCase();
      return REVOKED_SESSION_CODES.has(code);
    }
    return false;
  }
  if (err instanceof Error && err.message === 'no refresh token') {
    return true;
  }
  return false;
};

let refreshPromise: Promise<string> | null = null;
let logoutTriggered = false;
let onLoggedOut: () => void = () => {};
let onTokenRefreshed: () => void = () => {};

export const setOnLoggedOut = (fn: () => void) => {
  onLoggedOut = fn;
};

export const setOnTokenRefreshed = (fn: () => void) => {
  onTokenRefreshed = fn;
};

const triggerLogoutOnce = async () => {
  if (logoutTriggered) {
    return;
  }
  logoutTriggered = true;
  await clearTokens();
  onLoggedOut();
  setTimeout(() => {
    logoutTriggered = false;
  }, 1000);
};

export const refreshAccessToken = async (): Promise<string> => {
  const rt = await getRefreshToken();
  if (!rt) {
    throw new Error('no refresh token');
  }

  const { data } = await axios.post(
    `${API_URL}/auth/refresh`,
    { refreshToken: rt },
    { headers: { 'x-client': 'mobile' }, timeout: 30000 },
  );

  if (!data?.accessToken) {
    throw new Error('invalid refresh response');
  }

  setAccessToken(data.accessToken);
  // Hỗ trợ Refresh Token Rotation nếu server cấp refresh token mới
  if (data.refreshToken) {
    await saveRefreshToken(data.refreshToken);
  }
  refreshSocketAuth();
  onTokenRefreshed();
  return data.accessToken;
};

// Single-flight: nhiều request gọi đồng thời chỉ phát sinh đúng 1 lần /auth/refresh
export const ensureAccessToken = async (): Promise<string> => {
  const existing = getAccessToken();
  if (existing) {
    return existing;
  }
  refreshPromise ??= refreshAccessToken().finally(() => {
    refreshPromise = null;
  });
  return refreshPromise;
};

const isAuthEndpoint = (url?: string): boolean => {
  if (!url) {
    return false;
  }
  return /^\/?auth\//.test(url);
};

// --------------------
// 3. Request interceptor – đưa token vào mỗi request
// --------------------
api.interceptors.request.use(async (config) => {
  let token = getAccessToken();
  if (!token && !isAuthEndpoint(config.url)) {
    const rt = await getRefreshToken();
    if (rt) {
      try {
        token = await ensureAccessToken();
      } catch (err) {
        if (isAuthError(err)) {
          await triggerLogoutOnce();
        }
        return Promise.reject(err);
      }
    }
  }
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// --------------------
// 4. Response interceptor – tự động refresh khi 401
// --------------------
api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config as
      | (InternalAxiosRequestConfig & { _retry?: boolean })
      | undefined;

    if (
      error.response?.status === 401 &&
      original &&
      !original._retry &&
      !isAuthEndpoint(original.url)
    ) {
      original._retry = true;
      try {
        // Không cho nhiều request refresh đồng thời
        refreshPromise ??= refreshAccessToken().finally(() => {
          refreshPromise = null;
        });
        const newToken = await refreshPromise;
        logoutTriggered = false;
        original.headers.Authorization = `Bearer ${newToken}`;
        return api(original);
      } catch (refreshErr) {
        // Chỉ đăng xuất khi server từ chối token (401/403), KHÔNG đăng xuất khi mất mạng
        if (isAuthError(refreshErr)) {
          await triggerLogoutOnce();
        }
      }
    }
    return Promise.reject(error);
  },
);

export default api;
