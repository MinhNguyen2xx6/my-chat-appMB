// src/services/api/conversations.ts
import api from './client';

// Mở hoặc tạo hội thoại 1-1 với 1 người bạn bằng userId
export const openConversation = (userId: string) =>
  api.post('/conversations', { userId });

// Tạo nhóm chat mới (tối thiểu 3 thành viên: bản thân + >=2 bạn bè)
export const createGroup = (payload: {
  name: string;
  memberIds: string[];
  allowMemberInvite?: boolean;
}) => api.post('/conversations/group', payload);

// Cập nhật tên nhóm hoặc quyền mời thành viên
export const updateGroup = (
  convId: string,
  payload: { name?: string; allowMemberInvite?: boolean },
) => api.patch(`/conversations/${convId}/group`, payload);

// Cập nhật ảnh đại diện nhóm
export const updateGroupAvatar = (convId: string, formData: FormData) =>
  api.post(`/conversations/${convId}/group/avatar`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });

// Thêm thành viên vào nhóm
export const addGroupMembers = (convId: string, memberIds: string[]) =>
  api.post(`/conversations/${convId}/members`, { memberIds });

// Xóa thành viên khỏi nhóm
export const removeGroupMember = (convId: string, userId: string) =>
  api.delete(`/conversations/${convId}/members/${userId}`);

// Rời khỏi nhóm
export const leaveGroup = (convId: string) =>
  api.post(`/conversations/${convId}/leave`);

// Phong hoặc gỡ quyền quản trị viên
export const updateGroupAdmin = (
  convId: string,
  userId: string,
  isAdmin: boolean,
) => api.patch(`/conversations/${convId}/admins`, { userId, isAdmin });

// Đánh dấu đã đọc
export const markConversationAsRead = (convId: string) =>
  api.post(`/conversations/${convId}/read`);

// Lấy danh sách hội thoại có tin nhắn
export const getConversations = () => api.get('/conversations');

// Lấy tin nhắn của một hội thoại (mới nhất trước)
export const getMessages = (
  convId: string,
  before?: string,
  limit: number = 30,
) =>
  api.get(`/conversations/${convId}/messages`, {
    params: { before, limit },
  });

// Lấy kho Ảnh / Video / Tệp của hội thoại
export const getConversationMedia = (
  convId: string,
  type?: 'image' | 'video' | 'audio' | 'file',
) =>
  api.get(`/conversations/${convId}/media`, {
    params: type ? { type } : undefined,
  });

// Lấy thông tin 1 cuộc trò chuyện
export const getConversationById = (convId: string) =>
  api.get(`/conversations/${convId}`);

// Xóa hoàn toàn một cuộc trò chuyện
export const deleteConversation = (convId: string) =>
  api.delete(`/conversations/${convId}`);

// Xóa lịch sử tin nhắn của một cuộc trò chuyện
export const clearMessages = (convId: string) =>
  api.delete(`/conversations/${convId}/messages`);

// Gửi tin nhắn văn bản
export const sendTextMessage = (convId: string, text: string) =>
  api.post(`/conversations/${convId}/messages`, { text });

// Gửi tin nhắn ảnh (FormData, field "image")
export const sendImageMessage = (convId: string, formData: FormData) =>
  api.post(`/conversations/${convId}/messages/image`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });

// Gửi tin nhắn tệp đa phương tiện các loại (FormData, field "file")
export const sendFileMessage = (convId: string, formData: FormData) =>
  api.post(`/conversations/${convId}/messages/file`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 120000,
  });
