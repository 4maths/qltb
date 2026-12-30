import type { Queryable } from '../db/database';
import type { User, UserCredentials } from '../domain/user';

export interface UserRepository {
  findById(id: number): Promise<User | null>;
  findByPhone(phone: string): Promise<User | null>;
  listActive(tx: Queryable): Promise<User[]>;
  findCredentials(username: string): Promise<UserCredentials | null>;
}

const COLUMNS = `id, full_name AS "fullName", role, is_active AS "isActive", department_id AS "departmentId"`;

export class PgUserRepository implements UserRepository {
  constructor(private readonly db: Queryable) {}

  async findById(id: number): Promise<User | null> {
    const { rows } = await this.db.query<User>(`SELECT ${COLUMNS} FROM users WHERE id = $1`, [id]);
    return rows[0] ?? null;
  }

  async findByPhone(phone: string): Promise<User | null> {
    const { rows } = await this.db.query<User>(`SELECT ${COLUMNS} FROM users WHERE phone = $1`, [phone]);
    return rows[0] ?? null;
  }

  async listActive(tx: Queryable): Promise<User[]> {
    const { rows } = await tx.query<User>(`SELECT ${COLUMNS} FROM users WHERE is_active ORDER BY id`);
    return rows;
  }

  async findCredentials(username: string): Promise<UserCredentials | null> {
    const { rows } = await this.db.query<UserCredentials>(
      `SELECT ${COLUMNS}, password_hash AS "passwordHash" FROM users
       WHERE username = $1 AND role = 'CBQL'`, [username]);
    return rows[0] ?? null;
  }
}
