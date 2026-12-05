import { Chip } from 'konsta/react';
import type { Status } from '@/lib/types';

const LABEL: Record<Status, string> = {
  open: 'Đang mở',
  locked: 'Đã chốt DS',
  closed: 'Đã tính tiền',
  cancelled: 'Đã hủy',
};
/** [background, text] per status. */
const COLOR: Record<Status, [string, string]> = {
  open: ['bg-green-600/12', 'text-green-800'],
  locked: ['bg-orange-500/12', 'text-orange-800'],
  closed: ['bg-black/6', 'text-black/60'],
  cancelled: ['bg-red-600/10', 'text-red-700'],
};

/** Small tinted capsule, like iOS status labels: Konsta Chip. */
export default function StatusChip({ status }: { status: Status }) {
  const [bg, text] = COLOR[status];
  return (
    <Chip colors={{ fillBgIos: bg, fillTextIos: text, fillBgMaterial: bg, fillTextMaterial: text }}
      className="!text-[13px] font-semibold whitespace-nowrap">{LABEL[status]}</Chip>
  );
}
