import { PermissionsAndroid, Platform } from 'react-native';

export const requestCallPermissions = async (
  mediaType: 'audio' | 'video',
): Promise<boolean> => {
  if (Platform.OS !== 'android') {
    return true;
  }

  try {
    const permissions = [PermissionsAndroid.PERMISSIONS.RECORD_AUDIO];
    if (mediaType === 'video') {
      permissions.push(PermissionsAndroid.PERMISSIONS.CAMERA);
    }

    const granted = await PermissionsAndroid.requestMultiple(permissions);
    return permissions.every(
      (p) => granted[p] === PermissionsAndroid.RESULTS.GRANTED,
    );
  } catch (err) {
    if (__DEV__) {
      console.warn('[permissions] Lỗi xin quyền cuộc gọi:', err);
    }
    return false;
  }
};
