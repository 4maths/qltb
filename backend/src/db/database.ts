import { Pool, types, type PoolClient, type QueryResult, type QueryResultRow } from 'pg';
import type { DbConfig } from '../config';

// BIGINT -> number (id của hệ thống luôn nằm trong khoảng số nguyên an toàn).
types.setTypeParser(types.builtins.INT8, Number);
// DATE giữ nguyên dạng 'YYYY-MM-DD', tránh lệch ngày do múi giờ.
types.setTypeParser(types.builtins.DATE, (value) => value);

/** Nơi chạy câu lệnh SQL: kết nối thường hoặc một giao dịch đang mở. */
export interface Queryable {
  query<R extends QueryResultRow>(sql: string, params?: unknown[]): Promise<QueryResult<R>>;
}

export interface TransactionManager {
  transaction<T>(work: (tx: Queryable) => Promise<T>): Promise<T>;
}

export class Database implements Queryable, TransactionManager {
  readonly pool: Pool;

  constructor(config: DbConfig) {
    this.pool = new Pool({ ...config, max: 20 });
    // Kết nối rỗi bị ngắt (ví dụ khởi động lại PostgreSQL) không được làm dừng tiến trình.
    this.pool.on('error', (error) => console.error('Mất một kết nối cơ sở dữ liệu:', error.message));
  }

  query<R extends QueryResultRow>(sql: string, params: unknown[] = []): Promise<QueryResult<R>> {
    return this.pool.query<R>(sql, params);
  }

  async transaction<T>(work: (tx: Queryable) => Promise<T>): Promise<T> {
    const client: PoolClient = await this.pool.connect();
    let broken: Error | undefined;
    try {
      await client.query('BEGIN');
      const result = await work({ query: (sql, params = []) => client.query(sql, params) });
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        broken = rollbackError as Error;
      }
      throw error;
    } finally {
      client.release(broken);
    }
  }

  close(): Promise<void> {
    return this.pool.end();
  }
}
