import React, { useMemo, useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import HeaderSearchBar from '../../components/common/HeaderSearchBar';
import { Theme } from '../../config/theme';
import { MainStackParamList } from '../../types';

type NavProp = NativeStackNavigationProp<MainStackParamList>;

interface MiniAppItem {
  id: string;
  title: string;
  subtitle: string;
  icon: string;
  bg: string;
  action: 'qr' | 'calls' | 'backup' | 'group' | 'security' | 'storage' | 'weather' | 'news';
}

const MINI_APPS: MiniAppItem[] = [
  {
    id: 'qr',
    title: 'Quét mã QR',
    subtitle: 'Kết bạn siêu nhanh',
    icon: '📷',
    bg: '#E0F2FE',
    action: 'qr',
  },
  {
    id: 'group',
    title: 'Tạo nhóm',
    subtitle: 'Chat nhóm đến 100 người',
    icon: '👥',
    bg: '#EDE9FE',
    action: 'group',
  },
  {
    id: 'calls',
    title: 'Cuộc gọi 1-1',
    subtitle: 'Lịch sử thoại & video',
    icon: '📞',
    bg: '#DCFCE7',
    action: 'calls',
  },
  {
    id: 'backup',
    title: 'Sao lưu Cloud',
    subtitle: 'Google Drive & cục bộ',
    icon: '☁️',
    bg: '#DBEAFE',
    action: 'backup',
  },
  {
    id: 'security',
    title: 'Bảo mật',
    subtitle: 'Quản lý phiên thiết bị',
    icon: '🛡️',
    bg: '#FEE2E2',
    action: 'security',
  },
  {
    id: 'storage',
    title: 'Bộ nhớ đệm',
    subtitle: 'Dọn dẹp cache MMKV',
    icon: '💾',
    bg: '#FEF3C7',
    action: 'storage',
  },
  {
    id: 'weather',
    title: 'Thời tiết',
    subtitle: 'Dự báo hằng ngày',
    icon: '🌤️',
    bg: '#E0F2FE',
    action: 'weather',
  },
  {
    id: 'news',
    title: 'Tin tức',
    subtitle: 'Điểm tin nổi bật',
    icon: '📰',
    bg: '#FCE7F3',
    action: 'news',
  },
];

export default function DiscoverScreen() {
  const navigation = useNavigation<NavProp>();
  const [query, setQuery] = useState('');

  const filteredApps = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return MINI_APPS;
    return MINI_APPS.filter(
      (a) =>
        a.title.toLowerCase().includes(q) ||
        a.subtitle.toLowerCase().includes(q),
    );
  }, [query]);

  const handleOpenApp = (app: MiniAppItem) => {
    switch (app.action) {
      case 'qr':
        navigation.navigate('AddFriend', { initialTab: 'qr' });
        break;
      case 'group':
        navigation.navigate('CreateGroup');
        break;
      case 'calls':
        navigation.navigate('CallHistory');
        break;
      case 'backup':
        navigation.navigate('BackupRestore');
        break;
      case 'security':
        navigation.navigate('AccountSecurity');
        break;
      case 'storage':
        navigation.navigate('StorageData');
        break;
      case 'weather':
        Alert.alert(
          'Thời tiết hôm nay',
          'TP. Hồ Chí Minh: 31°C • Có mây, gió nhẹ.\nĐộ ẩm: 68% • Khả năng mưa: 20%.',
        );
        break;
      case 'news':
        Alert.alert(
          'MyChat Tin tức',
          'Cập nhật mới: MyChat đã hỗ trợ gọi Video 1-1 WebRTC, Sao lưu Google Drive và tương tác tin nhắn thời gian thực!',
        );
        break;
    }
  };

  return (
    <View style={styles.root}>
      <HeaderSearchBar
        value={query}
        onChangeText={setQuery}
        placeholder="Tìm tiện ích, Mini Apps..."
        showQrButton
        onPressQr={() => navigation.navigate('AddFriend', { initialTab: 'qr' })}
      />

      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.heroCard}>
          <Text style={styles.heroBadge}>MINI APPS</Text>
          <Text style={styles.heroTitle}>Khám phá tiện ích MyChat</Text>
          <Text style={styles.heroSub}>
            Truy cập nhanh 8 tiện ích nổi bật ngay trong ứng dụng mà không cần
            cài thêm.
          </Text>
        </View>

        <View style={styles.grid}>
          {filteredApps.map((app) => (
            <TouchableOpacity
              key={app.id}
              style={styles.appCard}
              activeOpacity={0.8}
              onPress={() => handleOpenApp(app)}
            >
              <View style={[styles.iconCircle, { backgroundColor: app.bg }]}>
                <Text style={styles.iconText}>{app.icon}</Text>
              </View>
              <Text style={styles.appTitle} numberOfLines={1}>
                {app.title}
              </Text>
              <Text style={styles.appSub} numberOfLines={2}>
                {app.subtitle}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Theme.colors.background,
  },
  scroll: {
    padding: 14,
    gap: 14,
  },
  heroCard: {
    backgroundColor: Theme.colors.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: Theme.colors.border,
  },
  heroBadge: {
    alignSelf: 'flex-start',
    fontSize: 10.5,
    fontWeight: '800',
    color: Theme.colors.primaryDark,
    backgroundColor: Theme.colors.primaryTint,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: Theme.radius.pill,
    marginBottom: 8,
  },
  heroTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: Theme.colors.textPrimary,
  },
  heroSub: {
    fontSize: 13,
    color: Theme.colors.textSecondary,
    marginTop: 4,
    lineHeight: 19,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  appCard: {
    width: '48%',
    backgroundColor: Theme.colors.surface,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    gap: 6,
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 2,
  },
  iconText: {
    fontSize: 22,
  },
  appTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    color: Theme.colors.textPrimary,
  },
  appSub: {
    fontSize: 12,
    color: Theme.colors.textSecondary,
    lineHeight: 16,
  },
});
