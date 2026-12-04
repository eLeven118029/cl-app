'use client';

// iOS-style building blocks that Konsta doesn't ship. Two text tones only: primary (black) and
// secondary (text-black/60, 4.5:1 or better on white and on the grey page).

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Dialog, DialogButton, ListItem, Sheet } from 'konsta/react';
import { TIME_OPTIONS } from '@/lib/format';

/** Bold section header like "Gần đây" in iOS 27 apps. The one header style in the app. */
export function SectionTitle({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex items-end justify-between px-4 mt-7 mb-2">
      <h2 className="text-[20px] font-bold tracking-tight">{children}</h2>
      {action}
    </div>
  );
}

/** Icon-only action (edit, add): 44px tap target, tinted, named for screen readers. Negative margin keeps the row height. */
export function IconButton({ label, onClick, children, danger, disabled }: { label: string; onClick: () => void; children: React.ReactNode; danger?: boolean; disabled?: boolean }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} disabled={disabled}
      className={`shrink-0 w-11 h-11 -my-2 -mr-2 grid place-items-center ${danger ? 'text-red-600' : 'text-primary'} active:opacity-40 disabled:opacity-30 [&>svg]:w-[22px] [&>svg]:h-[22px]`}>{children}</button>
  );
}

/** Count shown next to a section title. */
export const Count = ({ n }: { n: number }) => <span className="text-[17px] text-black/60 tabular">{n}</span>;

/** Destructive action as its own grouped row with centered red text (iOS "Delete Contact" style). */
export function DangerRow({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <div className="mx-4 mt-8 rounded-xl bg-white overflow-hidden">
      <button type="button" onClick={onClick} className="w-full h-11 text-[17px] text-red-600 active:bg-black/5">{children}</button>
    </div>
  );
}

/** Small helper text: under a group (default) or right under a SectionTitle (under="title"). */
export const Footnote = ({ children, under }: { children: React.ReactNode; under?: 'title' }) => (
  <p className={`px-8 text-[13px] leading-snug text-black/60 ${under === 'title' ? 'mb-3' : '-mt-2 mb-4'}`}>{children}</p>
);

/** Under every "Đăng nhập bằng Google" button. Matches /chinh-sach. */
export const GoogleNote = ({ className = '' }: { className?: string }) => (
  <p className={`px-4 text-center text-[13px] leading-snug text-black/60 ${className}`}>CL chỉ lấy tên, email và ảnh đại diện Google, không đọc dữ liệu riêng tư nào khác.</p>
);

/** Error text right under a field group. */
export const FieldError = ({ children }: { children?: React.ReactNode }) =>
  children ? <p role="alert" className="px-8 -mt-2 mb-4 text-[15px] text-red-600">{children}</p> : null;

/** A row that does something (opens a sheet, adds, copies): blue text, no chevron, like iOS. */
export function ActionRow({ children, onClick, disabled }: { children: React.ReactNode; onClick: () => void; disabled?: boolean }) {
  return <ListItem link chevron={false} onClick={disabled ? undefined : onClick}
    title={<span className={disabled ? 'text-black/30' : 'text-primary'}>{children}</span>} />;
}

/** iOS sheet top bar: grabber, Hủy on the left, title, confirm action on the right. 44px tap targets. */
export function SheetHeader({ title, onCancel, cancelLabel = 'Hủy', action }: {
  title: string; onCancel: () => void; cancelLabel?: string; action?: React.ReactNode;
}) {
  return (
    <div className="sticky top-0 z-20 bg-[#f2f2f7]/90 backdrop-blur-xl px-2 pt-2">
      <div className="mx-auto mb-1 h-[5px] w-9 rounded-full bg-black/15" />
      <div className="grid grid-cols-[1fr_auto_1fr] items-center h-11">
        {cancelLabel ? <button type="button" onClick={onCancel} className="justify-self-start h-11 min-w-11 px-2 text-[17px] text-primary active:opacity-40">{cancelLabel}</button> : <span />}
        <h2 className="text-[17px] font-semibold truncate">{title}</h2>
        <div className="justify-self-end">{action}</div>
      </div>
    </div>
  );
}

/** Confirm button for the right side of SheetHeader: the same green capsule as the navbar's Lưu/Tạo. */
export const SheetAction = ({ children, onClick, disabled }: { children: React.ReactNode; onClick: () => void; disabled?: boolean }) => (
  <button type="button" onClick={onClick} disabled={disabled} className="group h-11 px-1 flex items-center disabled:opacity-40">
    <span className="h-8 px-4 rounded-full bg-primary text-white text-[15px] font-semibold grid place-items-center group-active:opacity-70">{children}</span>
  </button>
);

/** The one bottom sheet of the app: grey grouped background, header with grabber, rendered at app
 *  level so a sheet opened from inside another sheet covers it fully. */
export function AppSheet({ opened, onClose, title, cancelLabel, action, children, className = 'max-h-[90%]' }: {
  opened: boolean; onClose: () => void; title: string; cancelLabel?: string; action?: React.ReactNode; children: React.ReactNode;
  /** Height; the chat sheet uses a fixed height so its input stays at the bottom. */
  className?: string;
}) {
  const [root, setRoot] = useState<HTMLElement | null>(null);
  useEffect(() => setRoot(document.getElementById('app-root')), []);
  const sheet = (
    <Sheet opened={opened} onBackdropClick={onClose} className={`pb-safe w-full ${className} overflow-auto overscroll-contain !bg-[#f2f2f7] rounded-t-[14px]`}>
      <SheetHeader title={title} onCancel={onClose} cancelLabel={cancelLabel} action={action} />
      {children}
      <div className="h-4" />
    </Sheet>
  );
  return root ? createPortal(sheet, root) : null;
}

/** Renders above every sheet: alerts opened from inside a sheet must cover it. Konsta gives dialogs,
 *  sheets and action sheets the same z-40, so without this the later one in the DOM wins and
 *  AppSheet (portalled to the end of #app-root) hid alerts opened from it. */
export function TopLayer({ children }: { children: React.ReactNode }) {
  const [root, setRoot] = useState<HTMLElement | null>(null);
  useEffect(() => setRoot(document.getElementById('app-root')), []);
  return root ? createPortal(<div className="relative z-50">{children}</div>, root) : null;
}

/** iOS alert with a cancel and a confirm button. */
export function Confirm({ opened, title, text, confirmLabel, danger, onConfirm, onClose, cancelLabel = 'Không' }: {
  opened: boolean; title: string; text?: React.ReactNode; confirmLabel: string; danger?: boolean;
  onConfirm: () => void; onClose: () => void; cancelLabel?: string;
}) {
  return (
    <TopLayer>
    <Dialog opened={opened} onBackdropClick={onClose} title={title} content={text}
      buttons={<>
        <DialogButton onClick={onClose}>{cancelLabel}</DialogButton>
        <DialogButton strong className={danger ? '!bg-red-600 !text-white' : ''} onClick={() => { onClose(); onConfirm(); }}>{confirmLabel}</DialogButton>
      </>} />
    </TopLayer>
  );
}

/** Round initial avatar (photo when there is one). Guests get a dashed ring. Same look everywhere. */
export function Avatar({ name, src, guest, size = 'w-9 h-9', text = 'text-[15px]' }: { name: string; src?: string | null; guest?: boolean; size?: string; text?: string }) {
  if (src) return <img src={src} alt="" className={`${size} shrink-0 rounded-full object-cover`} />;
  return (
    <span className={`${size} ${text} shrink-0 rounded-full grid place-items-center font-semibold ${guest ? 'border border-dashed border-black/30 text-black/60' : 'bg-primary/15 text-primary'}`}>
      {name.trim().charAt(0).toUpperCase()}
    </span>
  );
}

/** 24-hour time picker (native wheel on phones). */
export function TimeSelect({ value, onChange, label, className = '' }: { value: string; onChange: (v: string) => void; label: string; className?: string }) {
  const opts = TIME_OPTIONS.includes(value) || !value ? TIME_OPTIONS : [...TIME_OPTIONS, value].sort();
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}
      className={`ios-field tabular text-center text-black appearance-none ${className}`}>
      {opts.map((t) => <option key={t} value={t}>{t}</option>)}
    </select>
  );
}

/** ContentUnavailableView: centered icon, title, one line of help, optional action. */
export function EmptyState({ icon, title, text, action }: {
  icon: React.ReactNode; title: string; text: string; action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center text-center px-8 py-12 gap-2">
      <div className="text-black/30 mb-1 [&>svg]:w-12 [&>svg]:h-12">{icon}</div>
      <p className="text-[20px] font-semibold">{title}</p>
      <p className="text-[15px] text-black/60 leading-snug">{text}</p>
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

/** Shown on a screen the AI assistant opened with fields filled in: nothing is saved until the user taps the button. */
export const AiNote = ({ verb }: { verb: string }) => (
  <p className="mx-4 mt-3 rounded-xl bg-primary/10 px-4 py-2.5 text-[15px]">Trợ lý đã điền sẵn. Kiểm tra lại rồi bấm <b>{verb}</b>.</p>
);
