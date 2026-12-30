export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export type ImageMimeType = 'image/jpeg' | 'image/png' | 'image/webp';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Nhận loại ảnh từ nội dung tệp, không dựa vào tên hay kiểu do người gửi khai. */
function detectImageType(data: Buffer): ImageMimeType | null {
  if (data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
  if (data.subarray(0, 8).equals(PNG_SIGNATURE) && data.toString('latin1', 12, 16) === 'IHDR') return 'image/png';
  if (data.toString('latin1', 0, 4) === 'RIFF' && data.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

/** Loại của ảnh hợp lệ; null nếu sai loại hoặc quá 5 MB. */
export const checkImage = (data: Buffer): ImageMimeType | null =>
  data.length > MAX_IMAGE_BYTES ? null : detectImageType(data);
