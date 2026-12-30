import type { ErrorRequestHandler, RequestHandler } from 'express';
import { AppError, notFound } from '../errors';

export const unknownRoute: RequestHandler = () => {
  throw notFound('Không tìm thấy đường dẫn này.');
};

function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  // Lỗi do Express phát hiện khi đọc yêu cầu: JSON hỏng, nội dung quá lớn, đường dẫn mã hóa sai.
  const status = (error as { status?: unknown } | null)?.status;
  if (typeof status === 'number' && status >= 400 && status < 500) {
    return new AppError(status, 'BAD_REQUEST', 'Dữ liệu gửi lên không hợp lệ.');
  }
  return new AppError(500, 'INTERNAL_ERROR', 'Hệ thống gặp lỗi. Vui lòng thử lại sau.');
}

export const errorHandler: ErrorRequestHandler = (error, req, res, next) => {
  if (res.headersSent) return next(error);
  const appError = toAppError(error);
  if (appError.status >= 500) console.error(`${req.method} ${req.path}`, error);
  const { code, message, fields } = appError;
  res.status(appError.status).json({ error: { code, message, ...(fields && { fields }) } });
};
