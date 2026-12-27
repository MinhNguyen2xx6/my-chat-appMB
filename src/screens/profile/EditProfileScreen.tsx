import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { launchImageLibrary } from 'react-native-image-picker';
import Avatar from '../../components/common/Avatar';
import { Theme } from '../../config/theme';
import { useAuthStore } from '../../store/useAuthStore';
import { resolveMediaUrl } from '../../utils/url';

export default function EditProfileScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const user = useAuthStore((s) => s.user);
  const updateProfile = useAuthStore((s) => s.updateProfile);
  const updateAvatar = useAuthStore((s) => s.updateAvatar);

  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [bio, setBio] = useState(user?.bio ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const handlePickAvatar = async () => {
    if (uploadingAvatar) return;
    try {
      const res = await launchImageLibrary({
        mediaType: 'photo',
        selectionLimit: 1,
        quality: 0.8,
      });
      if (res.didCancel) return;
      if (res.errorCode) {
        Alert.alert(
          'Không thể chọn ảnh',
          res.errorMessage || 'Vui lòng cấp quyền truy cập thư viện ảnh.',
        );
        return;
      }
      const asset = res.assets?.[0];
      if (!asset?.uri) return;

      setUploadingAvatar(true);
      await updateAvatar(asset.uri, asset.type, asset.fileName);
      Alert.alert('Thành công', 'Đã cập nhật ảnh đại diện mới.');
    } catch (err: any) {
      Alert.alert(
        'Lỗi',
        err?.response?.data?.message ||
          'Không thể tải lên ảnh đại diện. Vui lòng thử lại.',
      );
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSave = async () => {
    if (saving) return;
    const trimmedName = displayName.trim();
    const trimmedBio = bio.trim();
    const trimmedPhone = phone.trim();

    if (!trimmedName) {
      Alert.alert('Thiếu thông tin', 'Tên hiển thị không được để trống.');
      return;
    }

    try {
      setSaving(true);
      await updateProfile({
        displayName: trimmedName,
        bio: trimmedBio,
        phone: trimmedPhone,
      });
      Alert.alert('Thành công', 'Đã lưu thông tin hồ sơ cá nhân.', [
        { text: 'OK', onPress: () => navigation.goBack() },
      ]);
    } catch (err: any) {
      const status = err?.response?.status;
      if (status === 409) {
        Alert.alert(
          'Số điện thoại đã tồn tại',
          err?.response?.data?.message ||
            'Số điện thoại này đã được sử dụng bởi tài khoản khác.',
        );
      } else {
        Alert.alert(
          'Lỗi',
          err?.response?.data?.message ||
            'Không thể cập nhật hồ sơ. Vui lòng thử lại.',
        );
      }
    } finally {
      setSaving(false);
    }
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
        <Text style={styles.headerTitle}>Chỉnh sửa hồ sơ</Text>
        <TouchableOpacity
          style={[styles.saveBtn, saving && styles.saveBtnDisabled]}
          onPress={handleSave}
          disabled={saving}
        >
          {saving ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Text style={styles.saveText}>Lưu</Text>
          )}
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          {/* Avatar Section */}
          <View style={styles.avatarCard}>
            <TouchableOpacity
              onPress={handlePickAvatar}
              disabled={uploadingAvatar}
              activeOpacity={0.8}
              style={styles.avatarWrap}
            >
              <Avatar
                name={displayName || user?.displayName || 'MyChat'}
                uri={resolveMediaUrl(user?.avatarUrl)}
                size={88}
              />
              {uploadingAvatar && (
                <View style={styles.avatarOverlay}>
                  <ActivityIndicator size="small" color="#FFFFFF" />
                </View>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.changeAvatarBtn}
              onPress={handlePickAvatar}
              disabled={uploadingAvatar}
            >
              <Text style={styles.changeAvatarText}>
                {uploadingAvatar ? 'Đang tải ảnh lên...' : 'Đổi ảnh đại diện'}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Editable Form */}
          <View style={styles.formCard}>
            <View style={styles.field}>
              <Text style={styles.label}>Tên hiển thị *</Text>
              <TextInput
                style={styles.input}
                value={displayName}
                onChangeText={setDisplayName}
                placeholder="Nhập tên hiển thị"
                placeholderTextColor={Theme.colors.textMuted}
                maxLength={80}
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Giới thiệu (Bio)</Text>
              <TextInput
                style={[styles.input, styles.bioInput]}
                value={bio}
                onChangeText={setBio}
                placeholder="Viết vài dòng về bản thân..."
                placeholderTextColor={Theme.colors.textMuted}
                multiline
                maxLength={200}
                textAlignVertical="top"
              />
              <Text style={styles.charCount}>{bio.length}/200</Text>
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Số điện thoại</Text>
              <TextInput
                style={styles.input}
                value={phone}
                onChangeText={setPhone}
                placeholder="Nhập số điện thoại (tùy chọn)"
                placeholderTextColor={Theme.colors.textMuted}
                keyboardType="phone-pad"
                maxLength={20}
              />
            </View>
          </View>

          {/* Read-only account info */}
          <View style={styles.infoCard}>
            <Text style={styles.infoTitle}>Thông tin tài khoản</Text>
            <View style={[styles.infoRow, styles.infoDivider]}>
              <Text style={styles.infoLabel}>Tên đăng nhập</Text>
              <Text style={styles.infoValue}>
                {user?.username ? `@${user.username}` : '—'}
              </Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Email</Text>
              <Text style={styles.infoValue}>{user?.email || '—'}</Text>
            </View>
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
  saveBtn: {
    backgroundColor: 'rgba(255,255,255,0.22)',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: Theme.radius.pill,
    minWidth: 56,
    alignItems: 'center',
  },
  saveBtnDisabled: {
    opacity: 0.6,
  },
  saveText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  scroll: {
    padding: 14,
    gap: 14,
  },
  avatarCard: {
    backgroundColor: Theme.colors.surface,
    borderRadius: 16,
    paddingVertical: 20,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Theme.colors.border,
  },
  avatarWrap: {
    position: 'relative',
  },
  avatarOverlay: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 44,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  changeAvatarBtn: {
    marginTop: 12,
    backgroundColor: Theme.colors.primaryTint,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: Theme.radius.pill,
    borderWidth: 1,
    borderColor: Theme.colors.primarySoft,
  },
  changeAvatarText: {
    color: Theme.colors.primaryDark,
    fontSize: 13.5,
    fontWeight: '700',
  },
  formCard: {
    backgroundColor: Theme.colors.surface,
    borderRadius: 16,
    padding: 16,
    gap: 14,
    borderWidth: 1,
    borderColor: Theme.colors.border,
  },
  field: {
    gap: 6,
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
    fontSize: 15,
    color: Theme.colors.textPrimary,
  },
  bioInput: {
    minHeight: 84,
  },
  charCount: {
    alignSelf: 'flex-end',
    fontSize: 11.5,
    color: Theme.colors.textMuted,
  },
  infoCard: {
    backgroundColor: Theme.colors.surface,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: Theme.colors.border,
  },
  infoTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: Theme.colors.textPrimary,
    marginBottom: 8,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
  },
  infoDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.colors.divider,
  },
  infoLabel: {
    fontSize: 13.5,
    color: Theme.colors.textSecondary,
  },
  infoValue: {
    fontSize: 14,
    fontWeight: '600',
    color: Theme.colors.textPrimary,
  },
});
