import path from 'node:path';

export const LABEL_SIZES = ['SMALL', 'LARGE'] as const;
export type LabelSize = (typeof LABEL_SIZES)[number];

/** Dữ liệu một tem sau khi đi qua các bộ lọc. */
export interface LabelRecord {
  equipmentId: number;
  name: string;
  departmentName: string;
  qrUrl: string;
  qrImage: Buffer;
}

const FONTS = path.join(__dirname, '../../assets/fonts');
export const REGULAR_FONT = path.join(FONTS, 'BeVietnamPro_400Regular.ttf');
export const BOLD_FONT = path.join(FONTS, 'BeVietnamPro_700Bold.ttf');

const A4 = { width: 210, height: 297 };
const mm = (value: number): number => (value * 72) / 25.4;

/** Khổ tem. Thêm khổ mới: thêm một lớp cài đặt và khai báo trong createLabelLayout. */
export interface LabelLayout {
  render(doc: PDFKit.PDFDocument, labels: LabelRecord[]): void;
}

interface Grid {
  columns: number;
  rows: number;
  width: number;
  height: number;
  columnGap: number;
}

/** Dàn tem theo lưới, căn giữa trang A4. Kích thước tính bằng mm. */
abstract class GridLabel implements LabelLayout {
  protected abstract readonly grid: Grid;

  /** Vẽ nội dung trong ô tem có góc trên bên trái ở (x, y), đơn vị mm. */
  protected abstract draw(doc: PDFKit.PDFDocument, label: LabelRecord, x: number, y: number): void;

  render(doc: PDFKit.PDFDocument, labels: LabelRecord[]): void {
    const { columns, rows, width, height, columnGap } = this.grid;
    const left = (A4.width - columns * width - (columns - 1) * columnGap) / 2;
    const top = (A4.height - rows * height) / 2;
    labels.forEach((label, index) => {
      const cell = index % (columns * rows);
      if (cell === 0) doc.addPage({ size: 'A4', margin: 0 });
      const x = left + (cell % columns) * (width + columnGap);
      const y = top + Math.floor(cell / columns) * height;
      // Viền mảnh để cắt khi in trên giấy thường.
      doc.rect(mm(x), mm(y), mm(width), mm(height)).lineWidth(0.4).stroke('#b6bec9');
      this.draw(doc, label, x, y);
    });
  }
}

interface TextBox { x: number; y: number; width: number; height: number; align: 'left' | 'center' }

/** Thu nhỏ chữ cho vừa ô. Tới cỡ nhỏ nhất vẫn dài thì cắt bớt bằng dấu ba chấm. Trả về chiều cao đã dùng (mm). */
function fitText(doc: PDFKit.PDFDocument, text: string, font: string, maxSize: number, minSize: number, box: TextBox): number {
  const options = { width: mm(box.width), align: box.align, lineGap: 0 };
  let size = maxSize;
  doc.font(font).fontSize(size);
  while (size > minSize && doc.heightOfString(text, options) > mm(box.height)) doc.fontSize(size -= 0.5);
  const used = Math.min(doc.heightOfString(text, options), mm(box.height));
  doc.fillColor('#000000').text(text, mm(box.x), mm(box.y), { ...options, height: mm(box.height), ellipsis: true });
  return (used * 25.4) / 72;
}

/** Tem nhỏ 63,5 × 38,1 mm, 21 tem một trang: mã bên trái, chữ bên phải. */
export class SmallLabel extends GridLabel {
  protected readonly grid = { columns: 3, rows: 7, width: 63.5, height: 38.1, columnGap: 2.5 };

  protected draw(doc: PDFKit.PDFDocument, label: LabelRecord, x: number, y: number): void {
    doc.image(label.qrImage, mm(x + 1), mm(y + 1.55), { width: mm(35) });
    const box = { x: x + 36, width: 25.5, align: 'left' as const };
    const used = fitText(doc, label.name, BOLD_FONT, 10, 6, { ...box, y: y + 4.5, height: 18 });
    fitText(doc, label.departmentName, REGULAR_FONT, 8, 6, { ...box, y: y + 6 + used, height: 27 - used });
  }
}

/** Tem lớn 99,1 × 67,7 mm, 8 tem một trang: mã ở trên, chữ ở dưới. */
export class LargeLabel extends GridLabel {
  protected readonly grid = { columns: 2, rows: 4, width: 99.1, height: 67.7, columnGap: 2.5 };

  protected draw(doc: PDFKit.PDFDocument, label: LabelRecord, x: number, y: number): void {
    doc.image(label.qrImage, mm(x + 26.55), mm(y + 0.5), { width: mm(46) });
    const box = { x: x + 5, width: 89.1, align: 'center' as const };
    const used = fitText(doc, label.name, BOLD_FONT, 14, 8, { ...box, y: y + 46, height: 12 });
    fitText(doc, label.departmentName, REGULAR_FONT, 11, 7, { ...box, y: y + 46.5 + used, height: 18.5 - used });
  }
}

export function createLabelLayout(size: LabelSize): LabelLayout {
  switch (size) {
    case 'SMALL': return new SmallLabel();
    case 'LARGE': return new LargeLabel();
  }
}
