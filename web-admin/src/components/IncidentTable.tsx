import { Link } from 'react-router';
import type { IncidentSummary } from '../api/types';
import { ISSUE_TYPE_LABELS, formatDateTime } from '../lib/format';
import { IncidentBadge } from './ui';

export const IncidentTable = ({ items, showEquipment = true }: { items: IncidentSummary[]; showEquipment?: boolean }) => (
  <div className="table-wrap">
    <table>
      <thead>
        <tr>
          <th>Mã phiếu</th>
          {showEquipment && <><th>Thiết bị</th><th>Đơn vị</th></>}
          <th>Loại sự cố</th><th>Người báo</th><th>Gửi lúc</th><th>Người tiếp nhận</th><th>Trạng thái</th>
        </tr>
      </thead>
      <tbody>
        {items.map((item) => (
          <tr key={item.id}>
            <td className="nowrap"><Link to={`/incidents/${item.id}`}>{item.code}</Link></td>
            {showEquipment && <><td>{item.equipment.name}</td><td>{item.equipment.departmentName}</td></>}
            <td>{ISSUE_TYPE_LABELS[item.issueType]}</td>
            <td>{item.reporterName}</td>
            <td className="nowrap">{formatDateTime(item.createdAt)}</td>
            <td>{item.handlerName ?? '—'}</td>
            <td className="nowrap"><IncidentBadge status={item.status} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);
