import { isAuthError } from '../src/services/api/client';
import { useAuthStore } from '../src/store/useAuthStore';
import { useChatStore } from '../src/store/useChatStore';
import * as convApi from '../src/services/api/conversations';

jest.mock('react-native-mmkv', () => ({
  MMKV: jest.fn().mockImplementation(() => {
    const store = new Map<string, string>();
    return {
      getString: (k: string) => store.get(k),
      set: (k: string, v: string) => store.set(k, v),
      delete: (k: string) => store.delete(k),
      clearAll: () => store.clear(),
      recrypt: jest.fn(),
    };
  }),
}));

jest.mock('react-native-keychain', () => ({
  ACCESSIBLE: { WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'WHEN_UNLOCKED_THIS_DEVICE_ONLY' },
  getGenericPassword: jest.fn().mockResolvedValue(false),
  setGenericPassword: jest.fn().mockResolvedValue(true),
  resetGenericPassword: jest.fn().mockResolvedValue(true),
}));

jest.mock('../src/services/socket', () => ({
  connectSocket: jest.fn(),
  disconnectSocket: jest.fn(),
  refreshSocketAuth: jest.fn(),
  getSocket: jest.fn(() => null),
  emitTyping: jest.fn(),
}));

jest.mock('../src/services/api/conversations', () => ({
  sendTextMessage: jest.fn(),
  getMessages: jest.fn(),
  getMessagesAfter: jest.fn(),
  markConversationAsRead: jest.fn().mockResolvedValue({ data: {} }),
  updateConversationPreferences: jest.fn().mockResolvedValue({ data: {} }),
  editMessage: jest.fn(),
  recallMessage: jest.fn(),
  toggleMessageReaction: jest.fn(),
}));

const mockedConvApi = convApi as jest.Mocked<typeof convApi>;

describe('useChatStore core messaging logic', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useAuthStore.setState({
      user: {
        _id: 'user_me',
        username: 'me',
        email: 'me@example.com',
        displayName: 'Me',
      },
      isSessionReady: true,
      isOffline: false,
      loading: false,
    });
    useChatStore.getState().reset();
    useChatStore.setState({
      conversations: [
        {
          id: 'conv_1',
          name: 'Alice',
          isGroup: false,
          members: [{ id: 'user_alice', name: 'Alice', isOnline: true }],
          lastMessageText: 'Hi',
          lastMessageTime: 1000,
          unreadCount: 0,
          isPinned: false,
          isMuted: false,
        },
      ],
    });
  });

  test('sendMessage -> fails -> retryMessage preserves clientMessageId & succeeds without duplicates', async () => {
    mockedConvApi.sendTextMessage.mockRejectedValueOnce(new Error('Network error'));

    await useChatStore.getState().sendMessage({
      conversationId: 'conv_1',
      type: 'text',
      content: 'Hello retry',
      clientMessageId: 'cmsg_fixed_1',
    });

    let list = useChatStore.getState().messagesByConversation.conv_1;
    expect(list).toHaveLength(1);
    expect(list[0].status).toBe('failed');
    expect(list[0].clientMessageId).toBe('cmsg_fixed_1');

    mockedConvApi.sendTextMessage.mockResolvedValueOnce({
      data: {
        message: {
          _id: 'srv_msg_1',
          clientMessageId: 'cmsg_fixed_1',
          conversation: 'conv_1',
          sender: 'user_me',
          type: 'text',
          text: 'Hello retry',
          createdAt: new Date().toISOString(),
        },
      },
    } as any);

    await useChatStore.getState().retryMessage('conv_1', list[0].id);

    expect(mockedConvApi.sendTextMessage).toHaveBeenLastCalledWith(
      'conv_1',
      'Hello retry',
      undefined,
      'cmsg_fixed_1',
    );
    list = useChatStore.getState().messagesByConversation.conv_1;
    expect(list).toHaveLength(1);
    expect(list[0].id).toBe('srv_msg_1');
    expect(list[0].status).toBe('sent');
  });

  test('handleIncomingMessage dedupes by server id and clientMessageId', () => {
    const incoming = {
      _id: 'srv_msg_2',
      clientMessageId: 'cmsg_2',
      conversation: 'conv_1',
      sender: 'user_alice',
      type: 'text',
      text: 'Ping',
      createdAt: new Date().toISOString(),
    };

    useChatStore.getState().handleIncomingMessage('conv_1', incoming);
    useChatStore.getState().handleIncomingMessage('conv_1', incoming);
    useChatStore.getState().handleIncomingMessage('conv_1', {
      ...incoming,
      _id: 'srv_msg_2_dup',
    });

    const list = useChatStore.getState().messagesByConversation.conv_1;
    expect(list).toHaveLength(1);
    expect(list[0].id).toBe('srv_msg_2');
  });

  test('fetchMessages preserves unsent local failed messages not yet on server', async () => {
    useChatStore.setState({
      messagesByConversation: {
        conv_1: [
          {
            id: 'temp_failed_1',
            clientMessageId: 'cmsg_local_only',
            conversationId: 'conv_1',
            senderId: 'user_me',
            senderName: 'Bạn',
            type: 'text',
            content: 'Offline draft',
            createdAt: 2000,
            status: 'failed',
          },
        ],
      },
    });

    mockedConvApi.getMessages.mockResolvedValueOnce({
      data: {
        messages: [
          {
            _id: 'srv_old_1',
            conversation: 'conv_1',
            sender: 'user_alice',
            type: 'text',
            text: 'Server msg',
            createdAt: new Date(1500).toISOString(),
          },
        ],
        hasMore: false,
      },
    } as any);

    await useChatStore.getState().fetchMessages('conv_1');

    const list = useChatStore.getState().messagesByConversation.conv_1;
    expect(list).toHaveLength(2);
    expect(list[0].id).toBe('srv_old_1');
    expect(list[1].id).toBe('temp_failed_1');
    expect(list[1].status).toBe('failed');
  });

  test('handleMessageUpdated, handleMessageRecalled, and handleMessageReaction update state', () => {
    useChatStore.setState({
      messagesByConversation: {
        conv_1: [
          {
            id: 'm1',
            conversationId: 'conv_1',
            senderId: 'user_me',
            senderName: 'Bạn',
            type: 'text',
            content: 'Original',
            createdAt: 1000,
            status: 'sent',
          },
        ],
      },
    });

    useChatStore.getState().handleMessageUpdated('conv_1', {
      _id: 'm1',
      text: 'Edited',
      editedAt: new Date(2000).toISOString(),
    });
    expect(useChatStore.getState().messagesByConversation.conv_1[0].content).toBe(
      'Edited',
    );

    useChatStore
      .getState()
      .handleMessageReaction('conv_1', 'm1', [{ emoji: '👍', userId: 'user_alice' }]);
    expect(
      useChatStore.getState().messagesByConversation.conv_1[0].reactions,
    ).toEqual([{ emoji: '👍', userIds: ['user_alice'] }]);

    useChatStore.getState().handleMessageRecalled('conv_1', 'm1');
    const recalled = useChatStore.getState().messagesByConversation.conv_1[0];
    expect(recalled.isRecalled).toBe(true);
    expect(recalled.content).toBe('Tin nhắn đã được thu hồi');
    expect(recalled.reactions).toEqual([]);
  });

  test('syncMessagesDelta merges new messages without overwriting existing ones', async () => {
    useChatStore.setState({
      messagesByConversation: {
        conv_1: [
          {
            id: 'm1',
            conversationId: 'conv_1',
            senderId: 'user_alice',
            senderName: 'Alice',
            type: 'text',
            content: 'First',
            createdAt: 1000,
            status: 'seen',
          },
        ],
      },
    });

    mockedConvApi.getMessagesAfter.mockResolvedValueOnce({
      data: {
        messages: [
          {
            _id: 'm2',
            conversation: 'conv_1',
            sender: 'user_alice',
            type: 'text',
            text: 'Second',
            createdAt: new Date(2000).toISOString(),
          },
        ],
        hasGap: false,
      },
    } as any);

    await useChatStore.getState().syncMessagesDelta('conv_1');

    expect(mockedConvApi.getMessagesAfter).toHaveBeenCalledWith('conv_1', 'm1', 50);
    const list = useChatStore.getState().messagesByConversation.conv_1;
    expect(list.map((m) => m.id)).toEqual(['m1', 'm2']);
  });

  test('isAuthError distinguishes 401/revoked from business 403', () => {
    const mkAxiosErr = (status: number, code?: string) => ({
      isAxiosError: true,
      response: { status, data: code ? { code } : {} },
    });

    expect(isAuthError(mkAxiosErr(401))).toBe(true);
    expect(isAuthError(mkAxiosErr(403))).toBe(false);
    expect(isAuthError(mkAxiosErr(403, 'SESSION_REVOKED'))).toBe(true);
    expect(isAuthError(new Error('no refresh token'))).toBe(true);
    expect(isAuthError(new Error('Network Error'))).toBe(false);
  });
});
