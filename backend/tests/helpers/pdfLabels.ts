import { crc32 } from 'node:zlib';
import jsQR from 'jsqr';
import { PNG } from 'pngjs';

export const pageCount = (pdf: Buffer): number => pdf.toString('latin1').match(/\/Type \/Page\b/g)?.length ?? 0;

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

/** Lấy từng ảnh trong tệp PDF ra và giải mã QR, theo thứ tự tem. */
export function decodeQrCodes(pdf: Buffer): string[] {
  const text = pdf.toString('latin1');
  return [...text.matchAll(/<<(?:(?!endobj)[\s\S])*?\/Subtype \/Image(?:(?!endobj)[\s\S])*?stream\n/g)].map((match) => {
    const read = (key: string) => Number(new RegExp(`/${key} (\\d+)`).exec(match[0])![1]);
    const start = match.index + match[0].length;
    const header = Buffer.alloc(13);
    header.writeUInt32BE(read('Width'), 0);
    header.writeUInt32BE(read('Height'), 4);
    // Ảnh xám 8 bit: PDF giữ nguyên dữ liệu nén của PNG nên ghép lại phần đầu là đọc được.
    header[8] = read('BitsPerComponent');
    const png = PNG.sync.read(Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', header), chunk('IDAT', pdf.subarray(start, start + read('Length'))), chunk('IEND', Buffer.alloc(0)),
    ]));
    return jsQR(new Uint8ClampedArray(png.data), png.width, png.height)?.data ?? 'không đọc được';
  });
}
