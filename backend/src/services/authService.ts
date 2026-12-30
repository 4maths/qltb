import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { User } from '../domain/user';
import { AppError, MESSAGES, unauthorized } from '../errors';
import type { UserRepository } from '../repositories/userRepository';

export type TokenAudience = 'admin' | 'app';

export interface Session {
  user: User;
  audience: TokenAudience;
}

// So sánh với chuỗi băm này khi không có tài khoản, để thời gian trả lời không lộ tài khoản nào tồn tại.
const DUMMY_HASH = bcrypt.hashSync('khong-co-tai-khoan', 10);

export class AuthService {
  constructor(
    private readonly users: UserRepository,
    private readonly options: { jwtSecret: string; adminSessionHours: number; appSessionDays: number },
  ) {}

  async loginAdmin(username: string, password: string): Promise<{ token: string; user: { fullName: string } }> {
    const user = await this.users.findCredentials(username);
    const matches = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !matches || !user.isActive) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Tài khoản hoặc mật khẩu không đúng.');
    }
    return { token: this.sign(user.id, 'admin', this.options.adminSessionHours * 3600), user: { fullName: user.fullName } };
  }

  /** Nhân viên đăng nhập app chỉ bằng số điện thoại có trong danh sách. */
  async loginByPhone(phone: string): Promise<{ token: string; user: { fullName: string } }> {
    const user = await this.users.findByPhone(phone);
    if (!user?.isActive) throw new AppError(401, 'PHONE_UNKNOWN', MESSAGES.phoneUnknown);
    return { token: this.sign(user.id, 'app', this.options.appSessionDays * 86_400), user: { fullName: user.fullName } };
  }

  /** Đọc token và kiểm tra lại người dùng còn hoạt động. */
  async authenticate(token: string): Promise<Session> {
    let subject: number;
    let audience: unknown;
    try {
      const payload = jwt.verify(token, this.options.jwtSecret, { algorithms: ['HS256'] });
      if (typeof payload === 'string') throw new Error('payload');
      subject = Number(payload.sub);
      audience = payload.aud;
    } catch {
      throw unauthorized();
    }
    if (!Number.isSafeInteger(subject) || (audience !== 'admin' && audience !== 'app')) throw unauthorized();

    const user = await this.users.findById(subject);
    if (!user?.isActive) throw unauthorized();
    return { user, audience };
  }

  private sign(userId: number, audience: TokenAudience, expiresIn: number): string {
    return jwt.sign({}, this.options.jwtSecret, { algorithm: 'HS256', subject: String(userId), audience, expiresIn });
  }
}
