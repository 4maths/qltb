export type UserRole = 'NHAN_VIEN' | 'CBQL';

export interface User {
  id: number;
  fullName: string;
  role: UserRole;
  isActive: boolean;
  departmentId: number;
}

export interface UserCredentials extends User {
  passwordHash: string;
}
