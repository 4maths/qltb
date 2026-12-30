import type { Queryable } from '../db/database';

export interface Department {
  id: number;
  name: string;
}

export interface DepartmentRepository {
  list(): Promise<Department[]>;
  findById(id: number): Promise<Department | null>;
}

export class PgDepartmentRepository implements DepartmentRepository {
  constructor(private readonly db: Queryable) {}

  async list(): Promise<Department[]> {
    return (await this.db.query<Department>('SELECT id, name FROM departments ORDER BY id')).rows;
  }

  async findById(id: number): Promise<Department | null> {
    return (await this.db.query<Department>('SELECT id, name FROM departments WHERE id = $1', [id])).rows[0] ?? null;
  }
}
