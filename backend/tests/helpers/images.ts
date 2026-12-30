const pad = (head: Buffer, size: number): Buffer => Buffer.concat([head, Buffer.alloc(Math.max(0, size - head.length))]);

/** Tệp có phần đầu đúng định dạng, đủ để kiểm tra nhận dạng loại ảnh. */
export const jpeg = (size = 2000) => pad(Buffer.from([0xff, 0xd8, 0xff, 0xe0]), size);
export const png = (size = 2000) =>
  pad(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]), size);
export const webp = (size = 2000) => pad(Buffer.from('RIFF\0\0\0\0WEBPVP8 ', 'latin1'), size);
export const exe = (size = 2000) => pad(Buffer.from('MZ\x90\0', 'latin1'), size);

export const MB = 1024 * 1024;
