import { MESSAGES, notFound } from '../errors';
import type { EquipmentRepository, PublicEquipment } from '../repositories/equipmentRepository';
import { isUuidV4 } from '../validation/common';

export class PublicLookupService {
  constructor(private readonly equipment: EquipmentRepository) {}

  async getByQr(uuid: string): Promise<PublicEquipment> {
    const found = isUuidV4(uuid) ? await this.equipment.findPublicByQr(uuid) : null;
    if (!found) throw notFound(MESSAGES.qrInvalid);
    // Liệt kê từng trường: chỉ bốn trường công khai được ra ngoài.
    return {
      name: found.name,
      departmentName: found.departmentName,
      location: found.location,
      status: found.status,
    };
  }
}
