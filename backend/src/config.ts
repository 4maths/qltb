import path from 'node:path';
import { isIP } from 'node:net';
import dotenv from 'dotenv';
import type { AppLinksConfig } from './controllers/appLinksController';
import type { GatewayConfig } from './notifications/notificationGateway';
import type { FileStorageConfig } from './storage/fileStorage';

// Tệp .env nằm ở thư mục gốc của dự án, dùng chung cho API và Docker Compose.
dotenv.config({ path: path.resolve(__dirname, '../../.env'), quiet: true });

export interface DbConfig {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
}

export interface AppConfig {
  port: number;
  jwtSecret: string;
  adminSessionHours: number;
  appSessionDays: number;
  loginMaxFailures: number;
  trustProxy: number;
  qrDomain: string;
  /** Nơi tải app, hiện ở trang /qr/{uuid}. null: hướng dẫn liên hệ Văn phòng Cục. */
  appDownloadLinks: { android: string | null; ios: string | null };
  appLinks: AppLinksConfig;
  fileStorage: FileStorageConfig;
}

export interface WorkerConfig {
  gateway: GatewayConfig;
  pollSeconds: number;
}

type Env = Record<string, string | undefined>;

function required(env: Env, name: string): string {
  const value = env[name]?.trim();
  if (!value) throw new Error(`Thiếu biến môi trường ${name}. Xem giải thích trong .env.example.`);
  return value;
}

function integer(env: Env, name: string, fallback: number, min: number): number {
  const raw = env[name]?.trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min) {
    throw new Error(`Biến môi trường ${name} phải là số nguyên từ ${min} trở lên.`);
  }
  return value;
}

function optionalHttpsUrl(env: Env, name: string): string | null {
  const value = env[name]?.trim();
  if (!value) return null;
  if (!URL.canParse(value) || new URL(value).protocol !== 'https:') {
    throw new Error(`Biến môi trường ${name} phải là đường dẫn https:// hoặc để trống.`);
  }
  return value;
}

/** Đường dẫn tương đối tính từ thư mục gốc của dự án. */
const projectPath = (value: string): string => path.resolve(__dirname, '../..', value);

function loadAppLinksConfig(env: Env): AppLinksConfig {
  const androidCertificates = (env.ANDROID_CERT_SHA256 ?? '').split(',').map((item) => item.trim().toUpperCase()).filter(Boolean);
  if (!androidCertificates.every((item) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(item))) {
    throw new Error('ANDROID_CERT_SHA256 phải gồm 32 cặp ký tự cách nhau bằng dấu hai chấm, nhiều khóa thì cách nhau bằng dấu phẩy.');
  }
  const appleTeamId = env.APPLE_TEAM_ID?.trim() || null;
  if (appleTeamId && !/^[A-Z0-9]{10}$/.test(appleTeamId)) throw new Error('APPLE_TEAM_ID phải gồm 10 chữ in hoa hoặc số.');
  return { appId: env.APP_ID?.trim() || 'vn.qltb.mobile', androidCertificates, appleTeamId };
}

function loadFileStorageConfig(env: Env): FileStorageConfig {
  const kind = env.FILE_STORAGE?.trim() || 'disk';
  if (kind !== 'disk') throw new Error('FILE_STORAGE hiện chỉ nhận giá trị disk.');
  return { kind, directory: projectPath(env.UPLOAD_DIR?.trim() || 'uploads') };
}

export function loadDbConfig(env: Env = process.env): DbConfig {
  return {
    host: env.DB_HOST?.trim() || 'localhost',
    port: integer(env, 'DB_PORT', 5432, 1),
    database: env.DB_NAME?.trim() || 'qltb',
    user: env.DB_USER?.trim() || 'qltb',
    password: required(env, 'DB_PASSWORD'),
  };
}

export function loadAppConfig(env: Env = process.env): AppConfig {
  const jwtSecret = required(env, 'JWT_SECRET');
  if (jwtSecret.length < 32) throw new Error('JWT_SECRET phải có ít nhất 32 ký tự.');

  const qrDomain = required(env, 'QR_DOMAIN').toLowerCase();
  // Cho phép tên ngắn như "qltb" khi chỉ quét bằng app; mở bằng trình duyệt thì cần tên miền thật.
  if (isIP(qrDomain) || qrDomain === 'localhost' || !/^(?!-)[a-z0-9-]+(\.[a-z0-9-]+)*$/.test(qrDomain)) {
    throw new Error('QR_DOMAIN phải là tên miền, ví dụ qltb hoặc qltb.example.vn. Không ghi https:// và không dùng địa chỉ IP.');
  }

  return {
    port: integer(env, 'PORT', 3000, 1),
    jwtSecret,
    adminSessionHours: integer(env, 'ADMIN_SESSION_HOURS', 8, 1),
    appSessionDays: integer(env, 'APP_SESSION_DAYS', 90, 1),
    loginMaxFailures: integer(env, 'LOGIN_MAX_FAILURES', 10, 1),
    trustProxy: integer(env, 'TRUST_PROXY', 0, 0),
    qrDomain,
    appDownloadLinks: {
      android: optionalHttpsUrl(env, 'ANDROID_APP_URL'),
      ios: optionalHttpsUrl(env, 'IOS_APP_URL'),
    },
    appLinks: loadAppLinksConfig(env),
    fileStorage: loadFileStorageConfig(env),
  };
}

export function loadWorkerConfig(env: Env = process.env): WorkerConfig {
  const kind = env.NOTIFICATION_GATEWAY?.trim() || 'mock';
  if (kind !== 'mock' && kind !== 'fcm') throw new Error('NOTIFICATION_GATEWAY chỉ nhận giá trị mock hoặc fcm.');
  return {
    gateway: kind === 'fcm' ? { kind, serviceAccountFile: projectPath(required(env, 'FCM_SERVICE_ACCOUNT_FILE')) } : { kind },
    pollSeconds: integer(env, 'WORKER_POLL_SECONDS', 2, 1),
  };
}
