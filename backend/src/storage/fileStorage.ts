import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { ImageMimeType } from '../domain/image';

/** Nơi cất ảnh của phiếu. Đổi nơi lưu bằng cách thêm một lớp cài đặt và chọn qua FILE_STORAGE. */
export interface FileStorage {
  /** Lưu tệp và trả về khóa để tìm lại. */
  save(data: Buffer, mimeType: ImageMimeType): Promise<string>;
  /** Trả về null nếu không còn tệp. */
  read(key: string): Promise<Buffer | null>;
  delete(key: string): Promise<void>;
}

export interface FileStorageConfig {
  kind: 'disk';
  directory: string;
}

const EXTENSIONS: Record<ImageMimeType, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** Lưu trên ổ đĩa của máy chủ, trong thư mục không công khai. */
export class DiskFileStorage implements FileStorage {
  constructor(private readonly directory: string) {}

  async save(data: Buffer, mimeType: ImageMimeType): Promise<string> {
    // Tên do hệ thống sinh, không dùng tên tệp của người gửi.
    const key = `${randomUUID()}.${EXTENSIONS[mimeType]}`;
    await mkdir(this.directory, { recursive: true });
    const file = path.join(this.directory, key);
    try {
      await writeFile(file, data, { flag: 'wx' });
    } catch (error) {
      await rm(file, { force: true });
      throw error;
    }
    return key;
  }

  async read(key: string): Promise<Buffer | null> {
    try {
      return await readFile(path.join(this.directory, path.basename(key)));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    await rm(path.join(this.directory, path.basename(key)), { force: true });
  }
}

export function createFileStorage(config: FileStorageConfig): FileStorage {
  switch (config.kind) {
    case 'disk': return new DiskFileStorage(config.directory);
  }
}
