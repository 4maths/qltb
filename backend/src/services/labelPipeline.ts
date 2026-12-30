import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { qrUrlOf, type Equipment } from '../domain/equipment';
import { notFound } from '../errors';
import { createLabelLayout, REGULAR_FONT, type LabelRecord, type LabelSize } from '../labels/labelLayout';
import type { EquipmentRepository } from '../repositories/equipmentRepository';

/** Xuất tem: đọc thiết bị → tạo đường dẫn → tạo ảnh QR → dàn trang → PDF. Chỉ đọc mã hiện có, không cấp mã mới. */
export class LabelPipeline {
  constructor(
    private readonly equipment: Pick<EquipmentRepository, 'findByIds'>,
    private readonly qrDomain: string,
  ) {}

  async export(ids: number[], size: LabelSize): Promise<Buffer> {
    const machines = await this.read(ids);
    const labels = await Promise.all(machines.map((machine) => this.withQrImage(this.withUrl(machine))));
    return this.toPdf(labels, size);
  }

  /** Giữ đúng thứ tự được chọn, máy chọn trùng chỉ in một tem. */
  private async read(ids: number[]): Promise<Equipment[]> {
    const found = new Map((await this.equipment.findByIds(ids)).map((machine) => [machine.props.id, machine]));
    return [...new Set(ids)].map((id) => {
      const machine = found.get(id);
      if (!machine) throw notFound('Có thiết bị được chọn không còn trong danh mục. Vui lòng chọn lại.');
      return machine;
    });
  }

  private withUrl({ props }: Equipment): Omit<LabelRecord, 'qrImage'> {
    return { equipmentId: props.id, name: props.name, departmentName: props.departmentName, qrUrl: qrUrlOf(this.qrDomain, props.qrCodeUuid) };
  }

  private async withQrImage(label: Omit<LabelRecord, 'qrImage'>): Promise<LabelRecord> {
    // Lề trắng 4 ô quanh mã để máy quét nhận được. Ảnh xám để tệp nhẹ.
    const qrImage = await QRCode.toBuffer(label.qrUrl, {
      errorCorrectionLevel: 'M', margin: 4, scale: 10, rendererOpts: { colorType: 0 } as QRCode.QRCodeToBufferOptions['rendererOpts'],
    });
    return { ...label, qrImage };
  }

  private toPdf(labels: LabelRecord[], size: LabelSize): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ autoFirstPage: false, font: REGULAR_FONT, info: { Title: 'Tem QR thiết bị' } });
      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
      createLabelLayout(size).render(doc, labels);
      doc.end();
    });
  }
}
