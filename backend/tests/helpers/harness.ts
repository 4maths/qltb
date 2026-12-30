import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Express } from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { createApp } from '../../src/app';
import type { AppConfig } from '../../src/config';
import type { Database } from '../../src/db/database';
import { ADMIN_PASSWORD, freshDatabase, testDbConfig } from './testDatabase';

export const CONFIG: AppConfig = {
  port: 0,
  jwtSecret: 'khoa-chi-dung-cho-kiem-thu-0123456789',
  adminSessionHours: 8,
  appSessionDays: 90,
  loginMaxFailures: 3,
  trustProxy: 1,
  qrDomain: 'qltb.example.vn',
  appDownloadLinks: { android: null, ios: null },
  appLinks: { appId: 'vn.qltb.mobile', androidCertificates: [], appleTeamId: null },
  fileStorage: { kind: 'disk', directory: mkdtempSync(path.join(tmpdir(), 'qltb-test-')) },
};

export interface Harness {
  db: Database;
  app: Express;
  adminToken: string;
  userId(employeeCode: string): Promise<number>;
  departmentId(name: string): Promise<number>;
}

export async function startHarness(): Promise<Harness> {
  const db = await freshDatabase(testDbConfig(process.env.JEST_WORKER_ID ?? '1'));
  const app = createApp(db, CONFIG);
  const login = await request(app).post('/api/auth/login').send({ username: 'vpc.quanly', password: ADMIN_PASSWORD });
  const findId = async (sql: string, value: string): Promise<number> =>
    (await db.query<{ id: number }>(sql, [value])).rows[0]!.id;
  return {
    db,
    app,
    adminToken: login.body.token,
    userId: (code) => findId('SELECT id FROM users WHERE employee_code = $1', code),
    departmentId: (name) => findId('SELECT id FROM departments WHERE name = $1', name),
  };
}

export const signToken = (userId: number, audience: string, expiresIn = 3600, secret = CONFIG.jwtSecret): string =>
  jwt.sign({}, secret, { subject: String(userId), audience, expiresIn });

export const bearer = (token: string): [string, string] => ['Authorization', `Bearer ${token}`];
