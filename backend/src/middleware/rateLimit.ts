import type { RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { AppError } from '../errors';

/** Đếm số lần đăng nhập sai theo địa chỉ IP trong 15 phút. Lần đăng nhập đúng không bị tính. */
export function loginRateLimit(maxFailures: number): RequestHandler {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: maxFailures,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    requestWasSuccessful: (_req, res) => res.statusCode !== 401,
    handler: (_req, _res, next) => next(new AppError(429, 'TOO_MANY_LOGIN_ATTEMPTS',
      'Bạn đã đăng nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút.')),
  });
}
