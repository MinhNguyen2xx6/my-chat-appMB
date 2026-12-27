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

// Delta sync: lấy các tin nhắn mới hơn afterId (sau khi reconnect/offline)
export const getMessagesAfter = (
  convId: string,
  after: string,
  limit: number = 50,
) =>
  api.get(`/conversations/${convId}/messages`, {
    params: { after, limit },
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

// Đồng bộ ghim hội thoại & tắt thông báo (mutedUntil)
export const updateConversationPreferences = (
  convId: string,
  payload: { isPinned?: boolean; mutedUntil?: string | null },
) => api.patch(`/conversations/${convId}/preferences`, payload);

// Gửi tin nhắn văn bản (có hỗ trợ replyTo & clientMessageId chống gửi trùng)
export const sendTextMessage = (
  convId: string,
  text: string,
  replyTo?: string,
  clientMessageId?: string,
) =>
  api.post(`/conversations/${convId}/messages`, {
    text,
    ...(replyTo ? { replyTo } : {}),
    ...(clientMessageId ? { clientMessageId } : {}),
  });

// Lấy danh sách 8 bộ sticker hợp lệ từ server
export const getStickers = () => api.get('/stickers');

// Gửi tin nhắn sticker (dùng stickerId hợp lệ từ catalog server)
export const sendStickerMessage = (
  convId: string,
  payload: {
    stickerId?: string;
    packId?: string;
    emoji?: string;
    label?: string;
    clientMessageId?: string;
  },
) =>
  api.post(`/conversations/${convId}/messages`, {
    type: 'sticker',
    text: payload.label || payload.emoji || '[Sticker]',
    sticker: {
      id: payload.stickerId,
      packId: payload.packId,
      emoji: payload.emoji,
      label: payload.label,
    },
    stickerId: payload.stickerId,
    ...(payload.clientMessageId
      ? { clientMessageId: payload.clientMessageId }
      : {}),
  });

// Gửi tin nhắn vị trí
export const sendLocationMessage = (
  convId: string,
  payload: { name: string; address: string; clientMessageId?: string },
) =>
  api.post(`/conversations/${convId}/messages`, {
    type: 'location',
    text: `📍 ${payload.name} — ${payload.address}`,
    location: { name: payload.name, address: payload.address },
    ...(payload.clientMessageId
      ? { clientMessageId: payload.clientMessageId }
      : {}),
  });

// Sửa tin nhắn văn bản (trong vòng 15 phút)
export const editMessage = (convId: string, messageId: string, text: string) =>
  api.patch(`/conversations/${convId}/messages/${messageId}`, { text });

// Thu hồi tin nhắn
export const recallMessage = (convId: string, messageId: string) =>
  api.delete(`/conversations/${convId}/messages/${messageId}`);

// Thả / đổi / gỡ cảm xúc (reaction toggle)
export const toggleMessageReaction = (
  convId: string,
  messageId: string,
  emoji: string,
) =>
  api.post(`/conversations/${convId}/messages/${messageId}/reactions`, {
    emoji,
  });

// Tìm kiếm tin nhắn trong hội thoại
export const searchConversationMessages = (
  convId: string,
  query: string,
  limit: number = 30,
) =>
  api.get(`/conversations/${convId}/messages/search`, {
    params: { q: query, limit },
  });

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
