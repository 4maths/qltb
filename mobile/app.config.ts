import { existsSync } from 'node:fs';
import path from 'node:path';
import type { ExpoConfig } from 'expo/config';

const qrDomain = process.env.EXPO_PUBLIC_QR_DOMAIN?.trim() || 'qltb';

/** Tệp cấu hình Firebase. Chưa có thì app vẫn dựng và chạy được, chỉ không nhận thông báo đẩy. */
const firebaseFile = (name: string): string | undefined => (existsSync(path.join(__dirname, name)) ? `./${name}` : undefined);
const androidFirebase = firebaseFile('google-services.json');
const iosFirebase = firebaseFile('GoogleService-Info.plist');

const CAMERA_REASON = 'App dùng camera để quét mã QR dán trên thiết bị và chụp ảnh khi báo hỏng.';

const NOTIFICATION = { icon: './assets/notification-icon.png', color: '#1E40AF' };
const firebasePlugins: NonNullable<ExpoConfig['plugins']> = [
  '@react-native-firebase/app',
  ['@react-native-firebase/messaging', { android: { notificationIcon: NOTIFICATION.icon, notificationColor: NOTIFICATION.color } }],
  ['./plugins/withNotificationIcon', NOTIFICATION],
];

const config: ExpoConfig = {
  name: 'Quản lý thiết bị',
  slug: 'qltb',
  version: '0.1.0',
  platforms: ['android', 'ios'],
  orientation: 'portrait',
  userInterfaceStyle: 'light',
  // Mở app bằng qltb://qr/{uuid} khi chưa có tên miền thật.
  scheme: 'qltb',
  icon: './assets/icon.png',
  ios: {
    bundleIdentifier: 'vn.qltb.mobile',
    associatedDomains: [`applinks:${qrDomain}`],
    infoPlist: { ITSAppUsesNonExemptEncryption: false, ...(iosFirebase && { UIBackgroundModes: ['remote-notification'] }) },
    ...(iosFirebase && { googleServicesFile: iosFirebase, entitlements: { 'aps-environment': 'production' } }),
  },
  android: {
    package: 'vn.qltb.mobile',
    adaptiveIcon: { backgroundColor: '#1E40AF', foregroundImage: './assets/adaptive-icon.png', monochromeImage: './assets/adaptive-icon.png' },
    googleServicesFile: androidFirebase,
    intentFilters: [{
      action: 'VIEW',
      autoVerify: true,
      data: [{ scheme: 'https', host: qrDomain, pathPrefix: '/qr/' }],
      category: ['BROWSABLE', 'DEFAULT'],
    }],
  },
  plugins: [
    ['expo-router', { sitemap: false }],
    ['expo-camera', {
      cameraPermission: CAMERA_REASON,
      recordAudioAndroid: false,
      microphonePermission: false,
    }],
    ['expo-image-picker', {
      cameraPermission: CAMERA_REASON,
      photosPermission: 'App mở thư viện để bạn chọn ảnh gửi kèm phiếu báo hỏng.',
      microphonePermission: false,
    }],
    ['expo-secure-store', { faceIDPermission: false }],
    '@react-native-community/datetimepicker',
    ['expo-splash-screen', { backgroundColor: '#1E40AF', image: './assets/splash.png', imageWidth: 160 }],
    // React Native Firebase cần framework động trên iOS, kể cả khi chưa có tệp cấu hình.
    ['expo-build-properties', { ios: { useFrameworks: 'dynamic' } }],
    ...(androidFirebase || iosFirebase ? firebasePlugins : []),
  ],
  // Mã dự án trên dịch vụ dựng app của Expo, có sau khi chạy "eas init".
  extra: { eas: { projectId: process.env.EAS_PROJECT_ID?.trim() || undefined } },
};

export default config;
