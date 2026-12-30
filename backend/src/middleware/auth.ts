import type { RequestHandler } from 'express';
import { forbidden, unauthorized } from '../errors';
import type { AuthService, Session, TokenAudience } from '../services/authService';

function requireSession(auth: AuthService, audience: TokenAudience, allows: (session: Session) => boolean): RequestHandler {
  return async (req, res, next) => {
    const token = /^Bearer (\S+)$/i.exec(req.headers.authorization ?? '')?.[1];
    if (!token) throw unauthorized('Vui lòng đăng nhập để tiếp tục.');
    const session = await auth.authenticate(token);
    if (session.audience !== audience || !allows(session)) throw forbidden();
    res.locals.user = session.user;
    next();
  };
}

/** Chỉ cho cán bộ quản lý có phiên đăng nhập web đi tiếp. */
export const requireAdmin = (auth: AuthService): RequestHandler =>
  requireSession(auth, 'admin', ({ user }) => user.role === 'CBQL');

/** Cho mọi nhân viên có phiên đăng nhập app đi tiếp, kể cả cán bộ quản lý dùng app. */
export const requireApp = (auth: AuthService): RequestHandler => requireSession(auth, 'app', () => true);
