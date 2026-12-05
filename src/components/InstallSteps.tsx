'use client';

import { List, ListItem } from 'konsta/react';
import { AppSheet } from './Sections';
import { IconShare } from './Icons';
import { iosBrowser } from '@/lib/platform';

const ShareIcon = () => <IconShare className="inline w-5 h-5 -mt-1 text-primary" />;

export function Steps({ items }: { items: React.ReactNode[] }) {
  return (
    <List strong inset dividers>
      {items.map((t, i) => (
        <ListItem key={i} strongTitle={false} title={t}
          media={<span className="w-7 h-7 rounded-full bg-primary/12 text-primary text-[15px] font-semibold grid place-items-center">{i + 1}</span>} />
      ))}
    </List>
  );
}

/** iPhone: add CL to the home screen. `last` is an extra step after opening it (e.g. turn on notifications). */
export function InstallSteps({ opened, onClose, last }: { opened: boolean; onClose: () => void; last?: React.ReactNode }) {
  const share = iosBrowser() === 'chrome'
    ? <>Bấm nút <b>Chia sẻ</b> <ShareIcon /> ở góc trên bên phải</>
    : <>Bấm <b>•••</b> ở thanh dưới, chọn <b>Chia sẻ</b> <ShareIcon /> (thấy sẵn <ShareIcon /> thì bấm luôn)</>;
  return (
    <AppSheet opened={opened} onClose={onClose} title="Cài app CL" cancelLabel="Đóng">
      <Steps items={[
        share,
        <>Kéo xuống (hoặc bấm <b>Xem thêm</b>), chọn <b>Thêm vào MH chính</b>, rồi bấm <b>Thêm</b></>,
        ...(last ? [<>Mở <b>CL</b> từ màn hình chính, {last}</>] : []),
      ]} />
    </AppSheet>
  );
}

/** Android browser that gave no install prompt: install from its menu. */
export function AndroidSteps({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  return (
    <AppSheet opened={opened} onClose={onClose} title="Cài app CL" cancelLabel="Đóng">
      <Steps items={[
        <>Bấm <b>⋮</b> ở góc trên bên phải (trình duyệt Samsung: <b className="text-[20px] leading-none">≡</b> ở thanh dưới)</>,
        <>Chọn <b>Cài đặt ứng dụng</b> hoặc <b>Thêm vào màn hình chính</b></>,
        <>Bấm <b>Cài đặt</b> / <b>Thêm</b>, rồi mở <b>CL</b> từ màn hình chính</>,
      ]} />
    </AppSheet>
  );
}
