import type { RequestHandler } from 'express';
import multer from 'multer';
import { MAX_IMAGE_BYTES } from '../domain/image';
import { AppError, MESSAGES, validationError } from '../errors';

const receive = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES, files: 1, fields: 20, fieldSize: 20_000 },
}).single('image');

/** Đọc biểu mẫu kèm tối đa một ảnh ở trường "image". Dùng sau bước kiểm tra đăng nhập. */
export const receiveImage: RequestHandler = (req, res, next) => {
  receive(req, res, (error: unknown) => {
    if (!error) return next();
    if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
      return next(validationError({ image: MESSAGES.imageInvalid }, MESSAGES.imageInvalid));
    }
    // Biểu mẫu hỏng, bị ngắt giữa chừng, hoặc gửi nhiều hơn một ảnh.
    return next(new AppError(400, 'BAD_REQUEST', 'Dữ liệu gửi lên không hợp lệ.'));
  });
};
