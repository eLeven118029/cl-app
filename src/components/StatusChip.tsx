import { Chip } from 'konsta/react';
import type { Status } from '@/lib/types';
import type { PollBadge } from '@/lib/poll';

const LABEL: Record<Status, string> = {
  open: 'Đang mở',
  locked: 'Đã chốt DS',
  closed: 'Đã tính tiền',
  cancelled: 'Đã hủy',
};
/** [background, text] per status. */
const COLOR: Record<Status, [string, string]> = {
  open: ['bg-primary/12 dark:bg-primary/25', 'text-[#0062cc] dark:text-primary'],
  locked: ['bg-orange-500/12 dark:bg-orange-400/20', 'text-orange-800 dark:text-orange-300'],
  closed: ['bg-black/6 dark:bg-white/12', 'text-black/60 dark:text-white/70'],
  cancelled: ['bg-red-600/10 dark:bg-red-500/20', 'text-red-700 dark:text-red-300'],
};

const POLL_LABEL: Record<PollBadge, string> = {
  open: 'Đang mở',
  created: 'Đã tạo buổi',
  closed: 'Đã đóng',
  expired: 'Đã qua',
};
const POLL_COLOR: Record<PollBadge, [string, string]> = {
  open: ['bg-primary/12 dark:bg-primary/25', 'text-[#0062cc] dark:text-primary'],
  created: ['bg-indigo-500/12 dark:bg-indigo-400/20', 'text-indigo-700 dark:text-indigo-300'],
  closed: ['bg-black/6 dark:bg-white/12', 'text-black/60 dark:text-white/70'],
  expired: ['bg-black/6 dark:bg-white/12', 'text-black/60 dark:text-white/70'],
};

/** Small tinted capsule, like iOS status labels: Konsta Chip. */
export default function StatusChip({ status }: { status: Status }) {
  const [bg, text] = COLOR[status];
  return (
    <Chip colors={{ fillBgIos: bg, fillTextIos: text, fillBgMaterial: bg, fillTextMaterial: text }}
      className="!text-[13px] font-semibold whitespace-nowrap">{LABEL[status]}</Chip>
  );
}

/** Small tinted capsule for a poll row in the Vote lịch list. */
export function PollStatusChip({ status }: { status: PollBadge }) {
  const [bg, text] = POLL_COLOR[status];
  return (
    <Chip colors={{ fillBgIos: bg, fillTextIos: text, fillBgMaterial: bg, fillTextMaterial: text }}
      className="!text-[13px] font-semibold whitespace-nowrap">{POLL_LABEL[status]}</Chip>
  );
}
