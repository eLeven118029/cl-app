import type { Status } from '@/lib/types';

const LABEL: Record<Status, string> = {
  open: 'Đang mở',
  locked: 'Đã chốt DS',
  closed: 'Đã tính tiền',
  cancelled: 'Đã hủy',
};
const COLOR: Record<Status, string> = {
  open: 'bg-green-600/12 text-green-800',
  locked: 'bg-primary/12 text-primary',
  closed: 'bg-black/6 text-black/60',
  cancelled: 'bg-red-600/10 text-red-700',
};

/** Small tinted capsule, like iOS status labels. */
export default function StatusChip({ status }: { status: Status }) {
  return <span className={`inline-flex items-center h-6 px-2.5 rounded-full text-[13px] font-semibold whitespace-nowrap ${COLOR[status]}`}>{LABEL[status]}</span>;
}
