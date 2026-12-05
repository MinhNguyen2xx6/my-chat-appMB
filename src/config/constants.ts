import DeviceInfo from 'react-native-device-info';

let Config: {SERVER_URL?: string} | undefined;
try {
  Config = require('react-native-config').default;
} catch {
  Config = undefined;
}

const isStaging = DeviceInfo.getBundleId().endsWith('.staging');

// Dev (adb reverse): http://localhost:5001
// Staging APK (.staging): Render | Prod APK: K3s self-host
const DEFAULT_SERVER_URL = __DEV__
  ? 'http://localhost:5001'
  : isStaging
    ? 'https://my-chat-yknz.onrender.com'
    : 'https://api.minhng.id.vn';

const rawServerUrl = Config?.SERVER_URL?.trim() || DEFAULT_SERVER_URL;

export const APP_ENV = __DEV__ ? 'dev' : isStaging ? 'staging' : 'prod';
export const SERVER_URL = rawServerUrl.replace(/\/+$/, '');
export const API_URL = `${SERVER_URL}/api`;