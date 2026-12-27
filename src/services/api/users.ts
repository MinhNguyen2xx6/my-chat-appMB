// src/services/api/users.ts
import api from './client';

// Lấy thông tin bản thân
export const getMyProfile = () => api.get('/users/me');

// Lấy mã QR kết bạn của bản thân (tự sinh cho cả tài khoản cũ lẫn mới)
export const getMyQrCode = () => api.get('/users/me/qr');

// Tìm người dùng bằng mã QR
export const findUserByQr = (code: string) =>
  api.get('/users/by-qr', { params: { code } });

// Quét mã QR từ hình ảnh tải lên từ thư viện
export const scanQrImage = (uri: string, type?: string, fileName?: string) => {
  const formData = new FormData();
  formData.append('image', {
    uri,
    type: type || 'image/jpeg',
    name: fileName || `qr_${Date.now()}.jpg`,
  } as any);
  return api.post('/users/scan-qr-image', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
};

// Tìm kiếm người dùng theo tên (hỗ trợ kết bạn)
export const searchUsersByName = (query: string) =>
  api.get('/users/search', { params: { q: query } });

// Cập nhật hồ sơ cá nhân (displayName, bio, phone)
export const updateMyProfile = (payload: {
  displayName?: string;
  bio?: string;
  phone?: string;
}) => api.patch('/users/me', payload);

// Tải lên và đổi ảnh đại diện cá nhân
export const updateMyAvatar = (
  uri: string,
  type?: string,
  fileName?: string,
) => {
  const formData = new FormData();
  formData.append('image', {
    uri,
    type: type || 'image/jpeg',
    name: fileName || `avatar_${Date.now()}.jpg`,
  } as any);
  return api.post('/users/me/avatar', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
};

// Đổi mật khẩu khi đang đăng nhập (server sẽ thu hồi toàn bộ phiên)
export const changePassword = (payload: {
  currentPassword: string;
  newPassword: string;
}) => api.patch('/users/me/password', payload);

// Lấy danh sách người dùng đã chặn
export const getBlockedUsers = () => api.get('/users/me/blocked');

// Chặn một người dùng (tự hủy kết bạn, chặn gửi tin/gọi/kết bạn)
export const blockUser = (userId: string) =>
  api.post('/users/me/blocked', { userId });

// Bỏ chặn một người dùng
export const unblockUser = (userId: string) =>
  api.delete(`/users/me/blocked/${userId}`);

// Đăng ký FCM device token (tối đa 5 thiết bị/user)
export const registerFcmToken = (token: string, platform: 'android' | 'ios') =>
  api.post('/users/me/fcm-token', { token, platform });

// Hủy FCM device token khi đăng xuất
export const unregisterFcmToken = (token: string) =>
  api.delete('/users/me/fcm-token', { data: { token } });
