'use client';

import { AppSheet } from './Sections';
import { iosBrowser } from '@/lib/platform';

export const ShareIcon = () => (
  <svg viewBox="0 0 24 24" className="inline w-5 h-5 -mt-1 text-primary" fill="none" stroke="currentColor" strokeWidth="2" role="img" aria-label="Chia sẻ">
    <path d="M12 3v12M8 7l4-4 4 4M5 11v8a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export function Steps({ items }: { items: React.ReactNode[] }) {
  return (
    <ol className="mx-4 mb-6 rounded-xl bg-white">
      {items.map((t, i) => (
        <li key={i} className="flex gap-3 px-4 py-3 [&:not(:first-child)]:border-t border-black/10 text-[17px]">
          <span className="shrink-0 w-7 h-7 rounded-full bg-primary/12 text-primary text-[15px] font-semibold grid place-items-center">{i + 1}</span>
          <span className="pt-0.5">{t}</span>
        </li>
      ))}
    </ol>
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
