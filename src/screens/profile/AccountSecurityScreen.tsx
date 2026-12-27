import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Theme } from '../../config/theme';
import * as authApi from '../../services/api/auth';
import { useAuthStore } from '../../store/useAuthStore';
import { DeviceSession } from '../../types';
import { formatConversationTime } from '../../utils/formatDate';

const formatSessionTime = (iso?: string): string => {
  if (!iso) return 'Không rõ thời gian';
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return 'Không rõ thời gian';
  return formatConversationTime(ts);
};

export default function AccountSecurityScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const changePassword = useAuthStore((s) => s.changePassword);

  // Password form state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPwd, setChangingPwd] = useState(false);

  // Sessions state
  const [sessions, setSessions] = useState<DeviceSession[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const loadSessions = useCallback(async () => {
    try {
      const { data } = await authApi.getSessions();
      const list = Array.isArray(data?.sessions)
        ? data.sessions
        : Array.isArray(data)
          ? data
          : [];
      setSessions(list);
    } catch (err: any) {
      if (__DEV__) {
        console.warn('[Security] Lỗi tải danh sách phiên:', err);
      }
    } finally {
      setLoadingSessions(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  const handleRefresh = () => {
    setRefreshing(true);
    loadSessions();
  };

  const handleSubmitPassword = () => {
    if (changingPwd) return;
    if (!currentPassword || !newPassword || !confirmPassword) {
      Alert.alert('Thiếu thông tin', 'Vui lòng nhập đầy đủ các trường mật khẩu.');
      return;
    }
    if (newPassword.length < 6) {
      Alert.alert(
        'Mật khẩu quá ngắn',
        'Mật khẩu mới phải có ít nhất 6 ký tự.',
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      Alert.alert(
        'Mật khẩu không khớp',
        'Xác nhận mật khẩu mới không trùng khớp.',
      );
      return;
    }
    if (currentPassword === newPassword) {
      Alert.alert(
        'Mật khẩu trùng lặp',
        'Mật khẩu mới phải khác mật khẩu hiện tại.',
      );
      return;
    }

    Alert.alert(
      'Xác nhận đổi mật khẩu',
      'Sau khi đổi mật khẩu, tất cả thiết bị đang đăng nhập (bao gồm thiết bị này) sẽ bị đăng xuất để bảo mật. Bạn muốn tiếp tục?',
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Đổi mật khẩu',
          style: 'destructive',
          onPress: async () => {
            try {
              setChangingPwd(true);
              await changePassword(currentPassword, newPassword);
              Alert.alert(
                'Đổi mật khẩu thành công',
                'Vui lòng đăng nhập lại bằng mật khẩu mới.',
              );
            } catch (err: any) {
              Alert.alert(
                'Không thể đổi mật khẩu',
                err?.response?.data?.message ||
                  'Mật khẩu hiện tại không đúng hoặc có lỗi xảy ra.',
              );
            } finally {
              setChangingPwd(false);
            }
          },
        },
      ],
    );
  };

  const handleRevokeSession = (session: DeviceSession) => {
    const sid = String(session._id || session.id || '');
    if (!sid || revokingId) return;

    Alert.alert(
      'Đăng xuất thiết bị',
      'Bạn có chắc muốn thu hồi phiên đăng nhập của thiết bị này?',
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Đăng xuất',
          style: 'destructive',
          onPress: async () => {
            try {
              setRevokingId(sid);
              await authApi.revokeSession(sid);
              setSessions((prev) =>
                prev.filter((item) => String(item._id || item.id) !== sid),
              );
            } catch (err: any) {
              Alert.alert(
                'Lỗi',
                err?.response?.data?.message ||
                  'Không thể thu hồi phiên đăng nhập này.',
              );
            } finally {
              setRevokingId(null);
            }
          },
        },
      ],
    );
  };

  return (
    <View style={styles.root}>
      {/* Header */}
      <View
        style={[
          styles.header,
          { paddingTop: Math.max(insets.top, 10) + 6 },
        ]}
      >
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => navigation.goBack()}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityLabel="Quay lại"
        >
          <Text style={styles.backArrow}>←</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Tài khoản và bảo mật</Text>
        <View style={styles.headerSpacer} />
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              colors={[Theme.colors.primary]}
            />
          }
        >
          {/* Change Password Card */}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Đổi mật khẩu</Text>
            <Text style={styles.cardSubtitle}>
              Đổi mật khẩu sẽ tự động đăng xuất toàn bộ thiết bị đang đăng nhập.
            </Text>

            <View style={styles.field}>
              <Text style={styles.label}>Mật khẩu hiện tại</Text>
              <TextInput
                style={styles.input}
                value={currentPassword}
                onChangeText={setCurrentPassword}
                placeholder="Nhập mật khẩu hiện tại"
                placeholderTextColor={Theme.colors.textMuted}
                secureTextEntry
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Mật khẩu mới</Text>
              <TextInput
                style={styles.input}
                value={newPassword}
                onChangeText={setNewPassword}
                placeholder="Tối thiểu 6 ký tự"
                placeholderTextColor={Theme.colors.textMuted}
                secureTextEntry
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Xác nhận mật khẩu mới</Text>
              <TextInput
                style={styles.input}
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                placeholder="Nhập lại mật khẩu mới"
                placeholderTextColor={Theme.colors.textMuted}
                secureTextEntry
              />
            </View>

            <TouchableOpacity
              style={[styles.primaryBtn, changingPwd && styles.btnDisabled]}
              onPress={handleSubmitPassword}
              disabled={changingPwd}
            >
              {changingPwd ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.primaryBtnText}>Cập nhật mật khẩu</Text>
              )}
            </TouchableOpacity>
          </View>

          {/* Active Sessions Card */}
          <View style={styles.card}>
            <View style={styles.sectionHeader}>
              <Text style={styles.cardTitle}>Thiết bị đang đăng nhập</Text>
              <Text style={styles.countBadge}>{sessions.length}</Text>
            </View>

            {loadingSessions ? (
              <View style={styles.centerBox}>
                <ActivityIndicator size="small" color={Theme.colors.primary} />
                <Text style={styles.mutedText}>Đang tải danh sách thiết bị...</Text>
              </View>
            ) : sessions.length === 0 ? (
              <View style={styles.centerBox}>
                <Text style={styles.mutedText}>
                  Không có phiên đăng nhập nào.
                </Text>
              </View>
            ) : (
              sessions.map((session, idx) => {
                const sid = String(session._id || session.id || idx);
                const label =
                  session.deviceName ||
                  session.userAgent ||
                  'Thiết bị MyChat';
                const isBusy = revokingId === sid;
                return (
                  <View
                    key={sid}
                    style={[
                      styles.sessionRow,
                      idx < sessions.length - 1 && styles.rowDivider,
                    ]}
                  >
                    <View style={styles.deviceIconWrap}>
                      <Text style={styles.deviceIcon}>📱</Text>
                    </View>
                    <View style={styles.sessionBody}>
                      <View style={styles.sessionTitleRow}>
                        <Text style={styles.sessionName} numberOfLines={1}>
                          {label}
                        </Text>
                        {session.isCurrent && (
                          <View style={styles.currentPill}>
                            <Text style={styles.currentPillText}>Hiện tại</Text>
                          </View>
                        )}
                      </View>
                      <Text style={styles.sessionMeta} numberOfLines={1}>
                        {session.ip ? `IP: ${session.ip} • ` : ''}
                        {formatSessionTime(
                          session.updatedAt || session.createdAt,
                        )}
                      </Text>
                    </View>
                    {!session.isCurrent && (
                      <TouchableOpacity
                        style={styles.revokeBtn}
                        onPress={() => handleRevokeSession(session)}
                        disabled={isBusy}
                      >
                        {isBusy ? (
                          <ActivityIndicator
                            size="small"
                            color={Theme.colors.danger}
                          />
                        ) : (
                          <Text style={styles.revokeBtnText}>Thu hồi</Text>
                        )}
                      </TouchableOpacity>
                    )}
                  </View>
                );
              })
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Theme.colors.background,
  },
  flex: {
    flex: 1,
  },
  header: {
    backgroundColor: Theme.colors.headerBg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingBottom: 12,
  },
  backBtn: {
    width: 36,
    height: 36,
    justifyContent: 'center',
    alignItems: 'center',
  },
  backArrow: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '700',
  },
  headerTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '700',
  },
  headerSpacer: {
    width: 36,
  },
  scroll: {
    padding: 14,
    gap: 14,
  },
  card: {
    backgroundColor: Theme.colors.surface,
    borderRadius: 16,
    padding: 16,
    gap: 12,
    borderWidth: 1,
    borderColor: Theme.colors.border,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardTitle: {
    fontSize: 15.5,
    fontWeight: '700',
    color: Theme.colors.textPrimary,
  },
  cardSubtitle: {
    fontSize: 12.5,
    color: Theme.colors.textSecondary,
    lineHeight: 18,
  },
  countBadge: {
    fontSize: 12,
    fontWeight: '700',
    color: Theme.colors.primaryDark,
    backgroundColor: Theme.colors.primaryTint,
    paddingHorizontal: 9,
    paddingVertical: 2,
    borderRadius: Theme.radius.pill,
  },
  field: {
    gap: 5,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: Theme.colors.textSecondary,
  },
  input: {
    backgroundColor: Theme.colors.background,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    paddingHorizontal: 13,
    paddingVertical: 10,
    fontSize: 14.5,
    color: Theme.colors.textPrimary,
  },
  primaryBtn: {
    marginTop: 4,
    backgroundColor: Theme.colors.primaryDark,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  btnDisabled: {
    opacity: 0.65,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  centerBox: {
    alignItems: 'center',
    paddingVertical: 18,
    gap: 8,
  },
  mutedText: {
    fontSize: 13,
    color: Theme.colors.textSecondary,
  },
  sessionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    gap: 10,
  },
  rowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.colors.divider,
  },
  deviceIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: Theme.colors.primaryTint,
    justifyContent: 'center',
    alignItems: 'center',
  },
  deviceIcon: {
    fontSize: 18,
  },
  sessionBody: {
    flex: 1,
    gap: 2,
  },
  sessionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sessionName: {
    flexShrink: 1,
    fontSize: 14,
    fontWeight: '600',
    color: Theme.colors.textPrimary,
  },
  currentPill: {
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Theme.radius.pill,
  },
  currentPillText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#15803D',
  },
  sessionMeta: {
    fontSize: 12,
    color: Theme.colors.textSecondary,
  },
  revokeBtn: {
    backgroundColor: '#FFF5F5',
    borderWidth: 1,
    borderColor: '#FECACA',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Theme.radius.pill,
  },
  revokeBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: Theme.colors.danger,
  },
});
