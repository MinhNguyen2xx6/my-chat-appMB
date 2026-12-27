import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import DocumentPicker from 'react-native-document-picker';
import { Theme } from '../../config/theme';
import { getLocalBackupDownloadUrl } from '../../services/api/backups';
import { useBackupStore } from '../../store/useBackupStore';
import { BackupDriveFile, BackupJob } from '../../types';
import { formatConversationTime } from '../../utils/formatDate';

const formatBytes = (bytes?: number): string => {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const formatIso = (iso?: string): string => {
  if (!iso) return '';
  const ts = new Date(iso).getTime();
  return Number.isFinite(ts) ? formatConversationTime(ts) : '';
};

const jobStatusLabel = (status: BackupJob['status']): string => {
  switch (status) {
    case 'queued':
      return 'Đang chờ';
    case 'running':
      return 'Đang xử lý';
    case 'completed':
      return 'Hoàn tất';
    case 'failed':
      return 'Thất bại';
    case 'cancelled':
      return 'Đã hủy';
    default:
      return status;
  }
};

export default function BackupRestoreScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const {
    driveConnected,
    driveEmail,
    driveFiles,
    activeJob,
    jobs,
    loading,
    loadOverview,
    connectGoogleDrive,
    disconnectGoogleDrive,
    deleteDriveFile,
    runBackup,
    restoreFromGoogleDrive,
    restoreFromLocalFile,
    cancelActiveJob,
  } = useBackupStore();

  const [provider, setProvider] = useState<'google_drive' | 'local'>('local');
  const [includeMedia, setIncludeMedia] = useState(true);
  const [passphrase, setPassphrase] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Modal nhập mật khẩu khi khôi phục
  const [restorePrompt, setRestorePrompt] = useState<{
    mode: 'google_drive' | 'local';
    fileId?: string;
    fileName?: string;
    localUri?: string;
    localMime?: string;
  } | null>(null);
  const [restorePassphrase, setRestorePassphrase] = useState('');

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (driveConnected) {
      setProvider('google_drive');
    }
  }, [driveConnected]);

  const handleConnectDrive = async () => {
    try {
      await connectGoogleDrive();
      Alert.alert(
        'Đang mở Google Drive',
        'Hoàn tất xác thực trên trình duyệt, sau đó quay lại và kéo xuống để làm mới trạng thái.',
      );
    } catch (err: any) {
      Alert.alert(
        'Lỗi',
        err?.response?.data?.message ||
          err?.message ||
          'Không thể mở liên kết kết nối Google Drive.',
      );
    }
  };

  const handleDisconnectDrive = () => {
    Alert.alert(
      'Ngắt kết nối Google Drive',
      'Bạn có chắc muốn ngắt kết nối Google Drive? Các bản sao lưu đã tạo trên Drive vẫn được giữ nguyên.',
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Ngắt kết nối',
          style: 'destructive',
          onPress: async () => {
            try {
              await disconnectGoogleDrive();
              setProvider('local');
            } catch (err: any) {
              Alert.alert(
                'Lỗi',
                err?.response?.data?.message ||
                  'Không thể ngắt kết nối Google Drive.',
              );
            }
          },
        },
      ],
    );
  };

  const handleRunBackup = async () => {
    if (submitting || activeJob) return;
    if (provider === 'google_drive' && !driveConnected) {
      Alert.alert(
        'Chưa kết nối Google Drive',
        'Vui lòng kết nối Google Drive trước hoặc chọn sao lưu Cục bộ (.mcbackup).',
      );
      return;
    }

    try {
      setSubmitting(true);
      await runBackup({
        provider,
        includeMedia,
        ...(passphrase.trim() ? { passphrase: passphrase.trim() } : {}),
      });
      setPassphrase('');
    } catch (err: any) {
      const status = err?.response?.status;
      Alert.alert(
        status === 409 ? 'Đang có tiến trình chạy' : 'Không thể sao lưu',
        err?.response?.data?.message ||
          'Vui lòng thử lại sau ít phút.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handlePickLocalRestore = async () => {
    if (activeJob) {
      Alert.alert('Đang xử lý', 'Vui lòng chờ tiến trình hiện tại hoàn tất.');
      return;
    }
    try {
      const picked = await DocumentPicker.pickSingle({
        type: [DocumentPicker.types.allFiles],
        copyTo: 'cachesDirectory',
      });
      const uri = picked.fileCopyUri || picked.uri;
      if (!uri) return;
      setRestorePassphrase('');
      setRestorePrompt({
        mode: 'local',
        fileName: picked.name || 'backup.mcbackup',
        localUri: uri,
        localMime: picked.type || 'application/octet-stream',
      });
    } catch (err: any) {
      if (DocumentPicker.isCancel(err)) return;
      Alert.alert('Lỗi', 'Không thể chọn tệp sao lưu từ thiết bị.');
    }
  };

  const handleConfirmRestore = async () => {
    if (!restorePrompt || submitting) return;
    const target = restorePrompt;
    const pass = restorePassphrase.trim() || undefined;
    setRestorePrompt(null);
    setRestorePassphrase('');

    try {
      setSubmitting(true);
      if (target.mode === 'google_drive' && target.fileId) {
        await restoreFromGoogleDrive(target.fileId, pass);
      } else if (target.mode === 'local' && target.localUri) {
        await restoreFromLocalFile(
          target.localUri,
          target.fileName || 'backup.mcbackup',
          target.localMime,
          pass,
        );
      }
    } catch (err: any) {
      Alert.alert(
        'Khôi phục thất bại',
        err?.response?.data?.message ||
          'Tệp sao lưu không hợp lệ hoặc mật khẩu mã hóa không đúng.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteDriveFile = (file: BackupDriveFile) => {
    Alert.alert(
      'Xóa bản sao lưu',
      `Bạn có chắc muốn xóa "${file.name}" khỏi Google Drive?`,
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Xóa',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteDriveFile(file.id);
            } catch (err: any) {
              Alert.alert(
                'Lỗi',
                err?.response?.data?.message || 'Không thể xóa tệp sao lưu.',
              );
            }
          },
        },
      ],
    );
  };

  const handleDownloadLocal = (jobId: string) => {
    const url = getLocalBackupDownloadUrl(jobId);
    Linking.openURL(url).catch(() =>
      Alert.alert('Lỗi', 'Không thể mở liên kết tải tệp sao lưu.'),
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
        <Text style={styles.headerTitle}>Sao lưu & Khôi phục</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={loadOverview}
            colors={[Theme.colors.primary]}
          />
        }
      >
        {/* Active Job Progress */}
        {activeJob && (
          <View style={[styles.card, styles.activeCard]}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardTitle}>
                {activeJob.type === 'restore'
                  ? 'Đang khôi phục dữ liệu...'
                  : 'Đang sao lưu dữ liệu...'}
              </Text>
              <Text style={styles.progressPct}>{activeJob.progress}%</Text>
            </View>
            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  { width: `${activeJob.progress}%` },
                ]}
              />
            </View>
            <Text style={styles.mutedText}>
              {activeJob.message || activeJob.stage || 'Đang xử lý...'}
            </Text>
            <TouchableOpacity
              style={styles.cancelJobBtn}
              onPress={() =>
                cancelActiveJob().catch(() =>
                  Alert.alert('Lỗi', 'Không thể hủy tiến trình.'),
                )
              }
            >
              <Text style={styles.cancelJobText}>Hủy tiến trình</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Google Drive Connection */}
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardTitle}>Google Drive</Text>
            <View
              style={[
                styles.statusPill,
                driveConnected ? styles.pillSuccess : styles.pillMuted,
              ]}
            >
              <Text
                style={[
                  styles.statusPillText,
                  driveConnected ? styles.pillSuccessText : styles.pillMutedText,
                ]}
              >
                {driveConnected ? 'Đã kết nối' : 'Chưa kết nối'}
              </Text>
            </View>
          </View>

          <Text style={styles.mutedText}>
            {driveConnected
              ? `Tài khoản: ${driveEmail || 'Google Drive đã liên kết'}`
              : 'Liên kết Google Drive để sao lưu và khôi phục tin nhắn an toàn lên đám mây.'}
          </Text>

          {driveConnected ? (
            <TouchableOpacity
              style={styles.secondaryDangerBtn}
              onPress={handleDisconnectDrive}
            >
              <Text style={styles.secondaryDangerText}>
                Ngắt kết nối Google Drive
              </Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={handleConnectDrive}
            >
              <Text style={styles.primaryBtnText}>Kết nối Google Drive</Text>
            </TouchableOpacity>
          )}

          {driveConnected && driveFiles.length > 0 && (
            <View style={styles.subList}>
              <Text style={styles.subListTitle}>
                Bản sao lưu trên Google Drive ({driveFiles.length})
              </Text>
              {driveFiles.map((file) => (
                <View key={file.id} style={styles.fileItem}>
                  <View style={styles.fileMeta}>
                    <Text style={styles.fileName} numberOfLines={1}>
                      {file.name}
                    </Text>
                    <Text style={styles.fileSub}>
                      {formatBytes(file.sizeBytes)}
                      {file.sizeBytes && file.createdTime ? ' • ' : ''}
                      {formatIso(file.modifiedTime || file.createdTime)}
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={styles.smallPrimaryBtn}
                    onPress={() => {
                      setRestorePassphrase('');
                      setRestorePrompt({
                        mode: 'google_drive',
                        fileId: file.id,
                        fileName: file.name,
                      });
                    }}
                  >
                    <Text style={styles.smallPrimaryText}>Khôi phục</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.smallDangerBtn}
                    onPress={() => handleDeleteDriveFile(file)}
                  >
                    <Text style={styles.smallDangerText}>Xóa</Text>
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          )}
        </View>

        {/* Create New Backup */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Tạo bản sao lưu mới</Text>
          <Text style={styles.mutedText}>
            Dung lượng tối đa 80 MiB mỗi bản sao lưu (mã hóa an toàn).
          </Text>

          <View style={styles.providerRow}>
            <TouchableOpacity
              style={[
                styles.providerPill,
                provider === 'google_drive' && styles.providerPillActive,
              ]}
              onPress={() => setProvider('google_drive')}
            >
              <Text
                style={[
                  styles.providerText,
                  provider === 'google_drive' && styles.providerTextActive,
                ]}
              >
                ☁️ Google Drive
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.providerPill,
                provider === 'local' && styles.providerPillActive,
              ]}
              onPress={() => setProvider('local')}
            >
              <Text
                style={[
                  styles.providerText,
                  provider === 'local' && styles.providerTextActive,
                ]}
              >
                💾 Tệp cục bộ (.mcbackup)
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.switchTitle}>Bao gồm ảnh & tệp đính kèm</Text>
              <Text style={styles.mutedText}>
                Tắt để chỉ sao lưu tin nhắn văn bản nhanh và nhẹ hơn
              </Text>
            </View>
            <Switch
              value={includeMedia}
              onValueChange={setIncludeMedia}
              trackColor={{ false: '#CBD5E1', true: Theme.colors.primaryLight }}
              thumbColor={includeMedia ? Theme.colors.primaryDark : '#FFFFFF'}
            />
          </View>

          <TextInput
            style={styles.input}
            value={passphrase}
            onChangeText={setPassphrase}
            placeholder="Mật khẩu mã hóa (tùy chọn)"
            placeholderTextColor={Theme.colors.textMuted}
            secureTextEntry
          />

          <TouchableOpacity
            style={[
              styles.primaryBtn,
              (submitting || Boolean(activeJob)) && styles.btnDisabled,
            ]}
            disabled={submitting || Boolean(activeJob)}
            onPress={handleRunBackup}
          >
            {submitting ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={styles.primaryBtnText}>Sao lưu ngay</Text>
            )}
          </TouchableOpacity>
        </View>

        {/* Restore from Local File */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Khôi phục từ tệp cục bộ</Text>
          <Text style={styles.mutedText}>
            Chọn tệp .mcbackup đã tải về máy để khôi phục tin nhắn và media.
          </Text>
          <TouchableOpacity
            style={[
              styles.outlineBtn,
              (submitting || Boolean(activeJob)) && styles.btnDisabled,
            ]}
            disabled={submitting || Boolean(activeJob)}
            onPress={handlePickLocalRestore}
          >
            <Text style={styles.outlineBtnText}>
              📂 Chọn tệp .mcbackup để khôi phục
            </Text>
          </TouchableOpacity>
        </View>

        {/* Recent Jobs */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Lịch sử sao lưu & khôi phục</Text>
          {jobs.length === 0 ? (
            <Text style={styles.mutedText}>
              Chưa có lịch sử sao lưu hoặc khôi phục nào.
            </Text>
          ) : (
            jobs.slice(0, 10).map((job) => (
              <View key={job.id} style={styles.jobRow}>
                <View style={styles.fileMeta}>
                  <Text style={styles.fileName} numberOfLines={1}>
                    {job.type === 'restore' ? 'Khôi phục' : 'Sao lưu'} •{' '}
                    {job.provider === 'local' ? 'Cục bộ' : 'Google Drive'}
                  </Text>
                  <Text style={styles.fileSub}>
                    {jobStatusLabel(job.status)}
                    {job.sizeBytes ? ` • ${formatBytes(job.sizeBytes)}` : ''}
                    {job.createdAt ? ` • ${formatIso(job.createdAt)}` : ''}
                  </Text>
                  {job.error ? (
                    <Text style={styles.errorText} numberOfLines={2}>
                      {job.error}
                    </Text>
                  ) : null}
                </View>
                {job.type === 'backup' &&
                  job.provider === 'local' &&
                  job.status === 'completed' && (
                    <TouchableOpacity
                      style={styles.smallPrimaryBtn}
                      onPress={() => handleDownloadLocal(job.id)}
                    >
                      <Text style={styles.smallPrimaryText}>Tải về</Text>
                    </TouchableOpacity>
                  )}
              </View>
            ))
          )}
        </View>
      </ScrollView>

      {/* Restore Passphrase Modal */}
      <Modal
        visible={restorePrompt !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setRestorePrompt(null)}
      >
        <Pressable
          style={styles.modalOverlay}
          onPress={() => setRestorePrompt(null)}
        >
          <Pressable style={styles.modalCard} onPress={() => {}}>
            <Text style={styles.modalTitle}>Khôi phục bản sao lưu</Text>
            <Text style={styles.mutedText}>
              Tệp: {restorePrompt?.fileName || 'backup.mcbackup'}
            </Text>
            <TextInput
              style={styles.input}
              value={restorePassphrase}
              onChangeText={setRestorePassphrase}
              placeholder="Nhập mật khẩu mã hóa (để trống nếu không đặt)"
              placeholderTextColor={Theme.colors.textMuted}
              secureTextEntry
            />
            <View style={styles.modalBtnRow}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => setRestorePrompt(null)}
              >
                <Text style={styles.modalCancelText}>Hủy</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modalOkBtn}
                onPress={handleConfirmRestore}
              >
                <Text style={styles.modalOkText}>Khôi phục</Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Theme.colors.background,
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
    gap: 10,
    borderWidth: 1,
    borderColor: Theme.colors.border,
  },
  activeCard: {
    borderColor: Theme.colors.primary,
    backgroundColor: Theme.colors.primaryTint,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardTitle: {
    fontSize: 15.5,
    fontWeight: '700',
    color: Theme.colors.textPrimary,
  },
  mutedText: {
    fontSize: 12.5,
    color: Theme.colors.textSecondary,
    lineHeight: 18,
  },
  progressPct: {
    fontSize: 14,
    fontWeight: '700',
    color: Theme.colors.primaryDark,
  },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: Theme.colors.primaryDark,
    borderRadius: 4,
  },
  cancelJobBtn: {
    alignSelf: 'flex-end',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Theme.radius.pill,
    backgroundColor: '#FFF5F5',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  cancelJobText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: Theme.colors.danger,
  },
  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: Theme.radius.pill,
  },
  pillSuccess: {
    backgroundColor: '#DCFCE7',
  },
  pillMuted: {
    backgroundColor: Theme.colors.background,
  },
  statusPillText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  pillSuccessText: {
    color: '#15803D',
  },
  pillMutedText: {
    color: Theme.colors.textSecondary,
  },
  providerRow: {
    flexDirection: 'row',
    gap: 8,
  },
  providerPill: {
    flex: 1,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    backgroundColor: Theme.colors.background,
    alignItems: 'center',
  },
  providerPillActive: {
    borderColor: Theme.colors.primaryDark,
    backgroundColor: Theme.colors.primaryTint,
  },
  providerText: {
    fontSize: 13,
    fontWeight: '600',
    color: Theme.colors.textSecondary,
  },
  providerTextActive: {
    color: Theme.colors.primaryDark,
    fontWeight: '700',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 4,
  },
  switchTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: Theme.colors.textPrimary,
  },
  input: {
    backgroundColor: Theme.colors.background,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    paddingHorizontal: 13,
    paddingVertical: 10,
    fontSize: 14,
    color: Theme.colors.textPrimary,
  },
  primaryBtn: {
    backgroundColor: Theme.colors.primaryDark,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '700',
  },
  outlineBtn: {
    backgroundColor: Theme.colors.primaryTint,
    borderWidth: 1,
    borderColor: Theme.colors.primarySoft,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  outlineBtnText: {
    color: Theme.colors.primaryDark,
    fontSize: 14,
    fontWeight: '700',
  },
  secondaryDangerBtn: {
    backgroundColor: '#FFF5F5',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
  },
  secondaryDangerText: {
    color: Theme.colors.danger,
    fontSize: 13.5,
    fontWeight: '700',
  },
  btnDisabled: {
    opacity: 0.6,
  },
  subList: {
    marginTop: 4,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Theme.colors.divider,
    gap: 8,
  },
  subListTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: Theme.colors.textPrimary,
  },
  fileItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.colors.divider,
  },
  jobRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.colors.divider,
  },
  fileMeta: {
    flex: 1,
  },
  fileName: {
    fontSize: 13.5,
    fontWeight: '600',
    color: Theme.colors.textPrimary,
  },
  fileSub: {
    fontSize: 12,
    color: Theme.colors.textSecondary,
    marginTop: 2,
  },
  errorText: {
    fontSize: 11.5,
    color: Theme.colors.danger,
    marginTop: 2,
  },
  smallPrimaryBtn: {
    backgroundColor: Theme.colors.primaryTint,
    borderWidth: 1,
    borderColor: Theme.colors.primarySoft,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Theme.radius.pill,
  },
  smallPrimaryText: {
    fontSize: 12,
    fontWeight: '700',
    color: Theme.colors.primaryDark,
  },
  smallDangerBtn: {
    backgroundColor: '#FFF5F5',
    borderWidth: 1,
    borderColor: '#FECACA',
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: Theme.radius.pill,
  },
  smallDangerText: {
    fontSize: 12,
    fontWeight: '700',
    color: Theme.colors.danger,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.4)',
    justifyContent: 'center',
    paddingHorizontal: 22,
  },
  modalCard: {
    backgroundColor: Theme.colors.surface,
    borderRadius: 18,
    padding: 18,
    gap: 12,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: Theme.colors.textPrimary,
  },
  modalBtnRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 4,
  },
  modalCancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: Theme.colors.background,
  },
  modalCancelText: {
    fontSize: 14,
    fontWeight: '600',
    color: Theme.colors.textSecondary,
  },
  modalOkBtn: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: Theme.colors.primaryDark,
  },
  modalOkText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
