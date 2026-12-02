import { Chip } from 'konsta/react';
import type { Status } from '@/lib/types';

const LABEL: Record<Status, string> = {
  open: 'Đang mở đăng ký',
  locked: 'Đã chốt danh sách',
  closed: 'Đã chốt tiền',
  cancelled: 'Đã hủy',
};
const COLOR: Record<Status, string> = {
  open: 'text-green-700',
  locked: 'text-primary',
  closed: '',
  cancelled: 'text-red-600',
};

export default function StatusChip({ status }: { status: Status }) {
  return <Chip outline className={`text-xs ${COLOR[status]}`}>{LABEL[status]}</Chip>;
}
