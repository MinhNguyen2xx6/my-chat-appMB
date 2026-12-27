import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Avatar from '../../components/common/Avatar';
import { Theme } from '../../config/theme';
import { useChatStore } from '../../store/useChatStore';
import { MainStackParamList } from '../../types';

type NavProp = NativeStackNavigationProp<MainStackParamList>;

export default function CreateGroupScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NavProp>();
  const friends = useChatStore((s) => s.friends);
  const createGroup = useChatStore((s) => s.createGroup);

  const [groupName, setGroupName] = useState('');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [allowMemberInvite, setAllowMemberInvite] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const filteredFriends = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return friends;
    return friends.filter(
      (f) =>
        f.name.toLowerCase().includes(q) ||
        (f.phone && f.phone.toLowerCase().includes(q)),
    );
  }, [friends, search]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleCreate = async () => {
    if (submitting) return;
    if (selectedIds.length < 2) {
      Alert.alert(
        'Chọn thêm thành viên',
        'Nhóm phải có ít nhất 3 thành viên (bạn và ít nhất 2 bạn bè).',
      );
      return;
    }

    const finalName =
      groupName.trim() || `Nhóm ${selectedIds.length + 1} người`;

    try {
      setSubmitting(true);
      const conv = await createGroup(finalName, selectedIds, allowMemberInvite);
      if (conv?.id) {
        navigation.replace('ChatDetail', { conversationId: conv.id });
      }
    } catch (err: any) {
      Alert.alert(
        'Không thể tạo nhóm',
        err?.response?.data?.message ||
          'Vui lòng kiểm tra kết nối và thử lại.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.root}>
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
        <Text style={styles.headerTitle}>Tạo nhóm mới</Text>
        <TouchableOpacity
          onPress={handleCreate}
          disabled={submitting || selectedIds.length < 2}
          style={[
            styles.createBtn,
            (submitting || selectedIds.length < 2) && styles.createBtnDisabled,
          ]}
        >
          {submitting ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Text style={styles.createAction}>Tạo ({selectedIds.length})</Text>
          )}
        </TouchableOpacity>
      </View>

      <View style={styles.nameCard}>
        <View style={styles.groupAvatarPlaceholder}>
          <Text style={{ fontSize: 24 }}>👥</Text>
        </View>
        <TextInput
          style={styles.nameInput}
          value={groupName}
          onChangeText={setGroupName}
          placeholder="Đặt tên nhóm..."
          placeholderTextColor={Theme.colors.textMuted}
          maxLength={100}
        />
      </View>

      <View style={styles.optionRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.optionTitle}>Cho phép thành viên mời bạn bè</Text>
          <Text style={styles.optionSub}>
            Nếu tắt, chỉ trưởng nhóm và quản trị viên được thêm người mới
          </Text>
        </View>
        <Switch
          value={allowMemberInvite}
          onValueChange={setAllowMemberInvite}
          trackColor={{ false: '#CBD5E1', true: Theme.colors.primaryLight }}
          thumbColor={allowMemberInvite ? Theme.colors.primaryDark : '#FFFFFF'}
        />
      </View>

      <View style={styles.searchWrap}>
        <TextInput
          style={styles.searchInput}
          value={search}
          onChangeText={setSearch}
          placeholder="🔍 Tìm bạn bè để thêm vào nhóm..."
          placeholderTextColor={Theme.colors.textMuted}
        />
      </View>

      <Text style={styles.sectionLabel}>
        Chọn ít nhất 2 bạn bè ({selectedIds.length} đã chọn)
      </Text>

      <FlatList
        data={filteredFriends}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => {
          const checked = selectedIds.includes(item.id);
          return (
            <TouchableOpacity
              style={styles.row}
              activeOpacity={0.7}
              onPress={() => toggleSelect(item.id)}
            >
              <View style={[styles.checkbox, checked && styles.checkboxChecked]}>
                {checked && <Text style={styles.checkMark}>✓</Text>}
              </View>
              <Avatar
                name={item.name}
                uri={item.avatarUrl}
                size={44}
                isOnline={item.isOnline}
              />
              <View style={styles.info}>
                <Text style={styles.name}>{item.name}</Text>
                <Text style={styles.sub}>
                  {item.bio || item.lastActiveText}
                </Text>
              </View>
            </TouchableOpacity>
          );
        }}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Text style={styles.emptyText}>
              {friends.length === 0
                ? 'Bạn chưa có bạn bè nào để thêm vào nhóm.'
                : 'Không tìm thấy bạn bè phù hợp.'}
            </Text>
          </View>
        }
      />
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
    width: 34,
    height: 34,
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
  createBtn: {
    backgroundColor: 'rgba(255,255,255,0.22)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Theme.radius.pill,
    minWidth: 68,
    alignItems: 'center',
  },
  createBtnDisabled: {
    opacity: 0.5,
  },
  createAction: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  nameCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Theme.colors.surface,
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: Theme.colors.border,
    gap: 12,
  },
  groupAvatarPlaceholder: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: Theme.colors.primaryTint,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Theme.colors.primarySoft,
  },
  nameInput: {
    flex: 1,
    fontSize: 15.5,
    color: Theme.colors.textPrimary,
    paddingVertical: 6,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Theme.colors.surface,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: Theme.colors.border,
    gap: 10,
  },
  optionTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: Theme.colors.textPrimary,
  },
  optionSub: {
    fontSize: 12,
    color: Theme.colors.textSecondary,
    marginTop: 2,
  },
  searchWrap: {
    paddingHorizontal: 14,
    paddingTop: 10,
  },
  searchInput: {
    backgroundColor: Theme.colors.surface,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 40,
    fontSize: 14,
    color: Theme.colors.textPrimary,
    borderWidth: 1,
    borderColor: Theme.colors.border,
  },
  sectionLabel: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 13,
    fontWeight: '700',
    color: Theme.colors.textSecondary,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Theme.colors.surface,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.colors.divider,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: Theme.colors.primaryLight,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  checkboxChecked: {
    backgroundColor: Theme.colors.primary,
    borderColor: Theme.colors.primary,
  },
  checkMark: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  info: {
    flex: 1,
    marginLeft: 12,
  },
  name: {
    fontSize: 15,
    fontWeight: '600',
    color: Theme.colors.textPrimary,
  },
  sub: {
    fontSize: 12.5,
    color: Theme.colors.textSecondary,
    marginTop: 2,
  },
  emptyBox: {
    padding: 32,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 14,
    color: Theme.colors.textSecondary,
    textAlign: 'center',
  },
});
