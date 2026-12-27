# Cơ chế Cache cục bộ (MMKV) & Tự động đồng bộ nền

Tài liệu mô tả kiến trúc khởi động nhanh (instant startup), lưu trữ cục bộ bằng `react-native-mmkv` và đồng bộ lại dữ liệu khi có kết nối mạng trong **MyChat**.

---

## 1. Mục tiêu & Tổng quan luồng hoạt động

Trước đây, ứng dụng chặn toàn bộ giao diện bằng màn hình loading cho đến khi gọi xong `POST /auth/refresh` và `GET /users/me`, sau đó mới tải danh sách hội thoại và tin nhắn từ backend. Khi mạng yếu, backend cold-start hoặc mất mạng, app mở chậm hoặc tự đăng xuất.

Với cơ chế mới:
1. **Khởi động tức thì từ cache cục bộ**: Đọc đồng bộ thông tin người dùng (`user`) và dữ liệu chat đã lưu từ MMKV ngay khi khởi tạo store, bỏ qua màn hình chờ nếu đã có phiên đăng nhập trước đó.
2. **Đồng bộ phiên & dữ liệu ở nền**: Làm mới `accessToken`, cập nhật `/users/me`, đồng bộ hội thoại, tin nhắn, danh bạ và lời mời kết bạn ở nền mà không chặn thao tác xem tin nhắn cũ.
3. **Chịu lỗi mạng & tự đồng bộ lại**: Phân biệt lỗi xác thực (`401`/`403`) với lỗi mạng; khi mất mạng vẫn giữ nguyên dữ liệu cache và tự động kết nối/đồng bộ lại ngay khi có mạng.

```text
Mở app
  ├── Đọc đồng bộ MMKV (user + conversations + messages) ──► Hiển thị UI ngay lập tức
  └── Kiểm tra Refresh Token (Keychain, async)
        ├── Không có token ──► Xóa cache, chuyển màn Đăng nhập
        └── Có token ──► syncSession() ở nền
              ├── Có mạng & hợp lệ ──► isSessionReady = true ──► Kết nối Socket + syncAll()
              ├── Lỗi 401/403      ──► Xóa token & cache, đăng xuất
              └── Lỗi mạng         ──► isOffline = true, retry theo backoff & khi AppState active
```

---

## 2. Thành phần & Trách nhiệm

### 2.1. Tầng lưu trữ MMKV — `src/utils/cache.ts`
- Khởi tạo instance `new MMKV({ id: 'mychat-cache' })` (chuẩn `react-native-mmkv` v2 `^2.12.2`, có fallback in-memory nếu môi trường test không nạp được native module).
- **Bảo mật dữ liệu cục bộ**: Tự động kích hoạt mã hóa at-rest bằng `instance.recrypt(key)` với khóa lưu trong Keychain/Keystore (`getOrCreateCacheEncryptionKey`), kết hợp `android:allowBackup="false"` trong `AndroidManifest.xml`.
- **Auth cache** (`auth_user`):
  - `getCachedUser()`, `saveCachedUser(user)`, `clearCachedUser()`.
- **Chat cache tách key theo `conversationId`** (`chat_meta:<userId>` + `chat_msgs:<userId>:<convId>`, `CACHE_VERSION = 2`, tự migrate từ v1):
  - Metadata lưu danh sách hội thoại, `friends`, `friendRequests`, `hasMoreMessages`, `nextCursorByConversation`; tin nhắn mỗi hội thoại lưu riêng theo key `chat_msgs:<userId>:<convId>` và chỉ ghi lại các hội thoại có thay đổi tham chiếu mảng để tránh giật JS thread.
  - Giới hạn dung lượng: tối đa **`100` hội thoại gần nhất** (`MAX_CACHED_CONVERSATIONS`) và **`50` tin nhắn mới nhất mỗi hội thoại** (`MAX_CACHED_MESSAGES_PER_CONV`).
  - Ghi cache có debounce **`250ms`** (`schedulePersistChatCache`); hỗ trợ `flushChatCache()` khi ẩn app và `clearAllCache()` xóa sạch MMKV khi đăng xuất.
  - Tự chuyển các tin nhắn đang ở trạng thái `'sending'` từ phiên trước sang `'failed'` khi đọc lại cache, đồng thời giữ nguyên `clientMessageId` khi bấm gửi lại.

### 2.2. Quản lý phiên — `src/store/useAuthStore.ts` & `src/services/api/client.ts`
- **Hydrate đồng bộ khi nạp module**: `useAuthStore` đọc `getCachedUser()` ngay lúc tạo store (`user: initialCachedUser`, `loading: !initialCachedUser`), tránh chờ đọc Keychain bất đồng bộ trước khi render.
- **`init()`**: Kiểm tra `getRefreshToken()` từ Keychain ở nền. Nếu không có refresh token thì xóa cache và reset store; nếu có thì gọi `syncSession()`.
- **`syncSession()`** & **`ensureAccessToken()`** (single-flight): Đảm bảo nhiều request gọi đồng thời chỉ phát sinh đúng 1 lần `POST /auth/refresh`.
- **`isAuthError(err)`**: Chỉ xóa token, xóa toàn bộ cache (`clearAllCache()`) và đăng xuất khi server trả `401` (hoặc `403` kèm mã lỗi thu hồi phiên chuyên biệt như `SESSION_REVOKED`) hoặc thiếu refresh token; không đăng xuất nhầm khi gặp `403` nghiệp vụ (bị chặn/hủy kết bạn/bị kick nhóm) hay lỗi mạng/timeout (`isOffline = true`).

### 2.3. Store dữ liệu chat — `src/store/useChatStore.ts`
- **Hydrate đồng bộ khi nạp module**: Đọc `getCachedChatData(initialCachedUser._id)` ngay khi tạo store để danh sách hội thoại và tin nhắn có sẵn ở frame đầu tiên.
- **Tự động lưu cache**: `useChatStore.subscribe(...)` theo dõi thay đổi của `conversations`, `messagesByConversation`, `friends`, `friendRequests`, `hasMoreMessages`, `nextCursorByConversation` và gọi `schedulePersistChatCache`.
- **`syncAll()`**: Đồng bộ song song `fetchConversations()`, `fetchFriends()`, `fetchFriendRequests()` và `fetchMessages(activeConversationId)` (nếu đang mở một cuộc trò chuyện).
- **`fetchMessages(convId)`**: Khi có dữ liệu mới từ server sẽ giữ lại các tin nhắn cục bộ đang `'sending'` hoặc `'failed'` chưa có trên server; nếu mất mạng sẽ giữ nguyên tin nhắn đã cache.

### 2.4. Tự động đồng bộ khi có mạng & theo vòng đời app — `src/hooks/useSocketEvents.ts` & `src/services/socket.ts`
- **Socket reconnect**: `socket.ts` cấu hình `reconnectionAttempts: Infinity`, `reconnectionDelay: 1000`, `reconnectionDelayMax: 15000`.
- **Khi socket `connect` (bao gồm lúc mới kết nối và reconnect sau khi có mạng)**: tự động đặt `isOffline = false` và gọi `useChatStore.getState().syncAll()` để lấy các tin nhắn bị lỡ.
- **Theo dõi `AppState`**:
  - Khi app chuyển `background` / `inactive`: gọi `flushChatCache()` để lưu ngay dữ liệu chưa kịp ghi.
  - Khi app quay lại `active`: gọi `syncSession()` (nếu chưa sẵn sàng) hoặc `refreshSocketAuth()` + `syncAll()`.
- **Retry khi mở app lúc mất mạng**: Nếu đã có `user` từ cache nhưng `isSessionReady` chưa sẵn sàng, tự thử lại `syncSession()` theo backoff `[4s, 8s, 15s, 20s]` khi app đang ở trạng thái `active`.

### 2.5. Hiển thị trên UI
- **`MainShellScreen.tsx`**: Chỉ gọi `syncAll()` khi `isSessionReady === true`.
- **`ConversationListScreen.tsx`**: Hiển thị banner `"Đang ngoại tuyến • Hiển thị tin nhắn đã lưu"` kèm nút **`Thử lại`** khi `isOffline` hoặc `syncStatus === 'offline'`, hỗ trợ kéo xuống để đồng bộ lại (`syncAll()`).
- **`ChatDetailScreen.tsx`**: Hiển thị ngay tin nhắn từ cache, chỉ gọi `fetchMessages(conversationId)` đồng bộ nền khi `isSessionReady === true`.
