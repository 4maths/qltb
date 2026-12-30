import type { Queryable } from '../db/database';

export type DevicePlatform = 'ANDROID' | 'IOS';

export interface DeviceTokenRepository {
  /** Một điện thoại chỉ thuộc về người đăng nhập gần nhất. */
  register(userId: number, token: string, platform: DevicePlatform): Promise<void>;
  unregister(userId: number, token: string): Promise<void>;
  deleteInvalid(tokens: string[]): Promise<void>;
}

export class PgDeviceTokenRepository implements DeviceTokenRepository {
  constructor(private readonly db: Queryable) {}

  async register(userId: number, token: string, platform: DevicePlatform): Promise<void> {
    await this.db.query(
      `INSERT INTO device_tokens (user_id, token, platform) VALUES ($1, $2, $3)
       ON CONFLICT (token) DO UPDATE SET user_id = EXCLUDED.user_id, platform = EXCLUDED.platform, updated_at = now()`,
      [userId, token, platform]);
  }

  async unregister(userId: number, token: string): Promise<void> {
    await this.db.query('DELETE FROM device_tokens WHERE user_id = $1 AND token = $2', [userId, token]);
  }

  async deleteInvalid(tokens: string[]): Promise<void> {
    await this.db.query('DELETE FROM device_tokens WHERE token = ANY($1::text[])', [tokens]);
  }
}
