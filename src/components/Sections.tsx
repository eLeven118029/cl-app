'use client';

// App-level names for Konsta parts (BlockTitle, BlockFooter, Link, ListButton, Navbar, Sheet, Dialog), plus the few
// pieces Konsta doesn't ship (avatar, empty state, time select, AI note).

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Block, BlockFooter, BlockHeader, BlockTitle, Button, Dialog, DialogButton, Link, List, ListButton, ListItem, Navbar, Sheet } from 'konsta/react';
import { TIME_OPTIONS } from '@/lib/format';
import { IconChevron, IconClose } from './Icons';

/** Grey tonal fill + label colour (iOS secondary buttons, alert cancel). */
const NEUTRAL = {
  tonalBgIos: 'bg-black/[0.06] active:bg-black/10 dark:bg-white/10 dark:active:bg-white/20', tonalTextIos: 'text-black dark:text-white/92',
  tonalBgMaterial: 'bg-black/[0.06] active:bg-black/10 dark:bg-white/10 dark:active:bg-white/20', tonalTextMaterial: 'text-black dark:text-white/92',
};

/** Section header: Konsta's medium BlockTitle, an optional count right after the text, an optional action on the right. */
export function SectionTitle({ children, action, count }: { children: React.ReactNode; action?: React.ReactNode; count?: number }) {
  return (
    <BlockTitle medium component="h2" className="!mb-2 !mt-7">
      {count === undefined ? children : <span className="flex items-baseline gap-2">{children}<span className="font-normal"><Count n={count} /></span></span>}
      {action}
    </BlockTitle>
  );
}

/** Icon-only action (edit, add): 44px tap target, tinted, named for screen readers. Negative margin keeps the row height. */
export function IconButton({ label, onClick, children, danger, disabled }: { label: string; onClick: () => void; children: React.ReactNode; danger?: boolean; disabled?: boolean }) {
  return (
    <Link iconOnly component="button" type="button" aria-label={label} title={label} onClick={onClick} {...{ disabled }}
      colors={danger ? { textIos: 'text-red-600 dark:text-red-400', textMaterial: 'text-red-600 dark:text-red-400' } : undefined}
      className="shrink-0 w-11 h-11 -my-2 -ml-1 -mr-[11px] disabled:opacity-30 [&>svg]:w-[22px] [&>svg]:h-[22px]">{children}</Link>
  );
}

/** Selectable pill (chips, radios): Konsta Button, filled when on, neutral tonal when off. 44px tall. */
export function ChoiceButton({ on, className = '', ...rest }: React.ComponentProps<typeof Button> & { on?: boolean }) {
  return <Button rounded tonal={!on} colors={NEUTRAL}
    className={`!h-11 text-[15px] ${className}`} {...rest} />;
}

/** Count shown next to a section title. */
export const Count = ({ n }: { n: number }) => <span className="text-[17px] text-black/60 dark:text-white/60 tabular">{n}</span>;

/** Destructive action as its own grouped row with centered red text (iOS "Delete Contact" style). */
export function DangerRow({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <List strong inset>
      <ListButton onClick={onClick} colors={{ textIos: 'text-red-600 dark:text-red-400', textMaterial: 'text-red-600 dark:text-red-400' }}>{children}</ListButton>
    </List>
  );
}

/** Small helper text: under a group (default; Konsta pulls it up under a list, else it sits 8px below) or right under a SectionTitle (under="title"). */
export const Footnote = ({ children, under }: { children: React.ReactNode; under?: 'title' }) => (
  under === 'title' ? <BlockHeader inset className="!mt-2">{children}</BlockHeader> : <BlockFooter inset className="[:not(.k-list)+&]:mt-2 [:not(.k-list)+&]:mb-4">{children}</BlockFooter>
);

/** Under every "Đăng nhập bằng Google" button. Matches /chinh-sach. */
export const GoogleNote = ({ className = '' }: { className?: string }) => (
  <p className={`px-4 text-center text-[13px] leading-snug text-black/60 dark:text-white/60 ${className}`}>CL chỉ lấy tên, email và ảnh đại diện Google, không đọc dữ liệu riêng tư nào khác.</p>
);

/** Error text right under a field group. */
export const FieldError = ({ children }: { children?: React.ReactNode }) =>
  children ? <p role="alert" className="px-8 -mt-2 mb-4 text-[15px] text-red-600 dark:text-red-400">{children}</p> : null;

/** A row that does something (opens a sheet, adds, copies): blue text, no chevron, like iOS. */
export function ActionRow({ children, onClick, disabled }: { children: React.ReactNode; onClick: () => void; disabled?: boolean }) {
  return <ListItem link chevron={false} onClick={disabled ? undefined : onClick}
    title={<span className={disabled ? 'text-black/30 dark:text-white/30' : 'text-primary'}>{children}</span>} />;
}

/** Sheet top bar: Konsta Navbar. With a confirm action: Hủy on the left, action on the right.
 *  Without one (read-only sheets, pickers): an xmark close button, like iOS. cancelLabel="" hides the left button. */
export function SheetHeader({ title, onCancel, cancelLabel, action }: {
  title: string; onCancel: () => void; cancelLabel?: string; action?: React.ReactNode;
}) {
  const left = cancelLabel === '' ? undefined
    : cancelLabel === 'Quay lại' ? <Link iconOnly component="button" type="button" onClick={onCancel} aria-label="Quay lại" title="Quay lại"><IconChevron className="w-5 h-5 rotate-180" /></Link>
    : action ? <Link component="button" type="button" onClick={onCancel}>{cancelLabel ?? 'Hủy'}</Link>
    : <Link iconOnly component="button" type="button" onClick={onCancel} aria-label={cancelLabel ?? 'Đóng'} title={cancelLabel ?? 'Đóng'}><IconClose /></Link>;
  return <Navbar className="sticky top-0 z-20" title={title} left={left} right={action} />;
}

/** Confirm button for the right side of SheetHeader: same accent-tinted glass capsule as the navbar's Lưu/Tạo. */
export const SheetAction = ({ children, onClick, disabled }: { children: React.ReactNode; onClick: () => void; disabled?: boolean }) => (
  <Link component="button" type="button" onClick={onClick} {...{ disabled }}
    colors={{
      textIos: disabled ? 'text-black/30 dark:text-white/30' : 'text-white',
      navbarTextIos: disabled ? 'text-black/30 dark:text-white/30' : 'text-white',
      textMaterial: disabled ? 'text-black/30 dark:text-white/30' : 'text-white',
      navbarTextMaterial: disabled ? 'text-black/30 dark:text-white/30' : 'text-white',
    }} className="nav-prominent px-4 font-semibold">{children}</Link>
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
    <Sheet opened={opened} onBackdropClick={onClose} colors={{ bgIos: 'bg-ios-light-surface dark:bg-ios-dark-surface', bgMaterial: 'bg-[#f4f6fa] dark:bg-md-dark-surface' }} className={`pb-safe w-full ${className} overflow-auto overscroll-contain`}>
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
        <DialogButton onClick={onClose} {...{ colors: { ...NEUTRAL, textMaterial: 'text-black/70 dark:text-white/70' } }}>{cancelLabel}</DialogButton>
        {/* iOS: a destructive action is red text on the grey button, not a filled one. */}
        <DialogButton strong={!danger} {...{ colors: danger ? { ...NEUTRAL, tonalTextIos: 'text-red-600 dark:text-[#ff6961]', textMaterial: 'text-red-600 dark:text-[#ff6961]' } : undefined }}
          onClick={() => { onClose(); onConfirm(); }}>{confirmLabel}</DialogButton>
      </>} />
    </TopLayer>
  );
}

/** Round initial avatar (photo when there is one). Guests get a dashed ring. Same look everywhere. */
export function Avatar({ name, src, guest, size = 'w-9 h-9', text = 'text-[15px]' }: { name: string; src?: string | null; guest?: boolean; size?: string; text?: string }) {
  if (src) return <img src={src} alt="" className={`${size} shrink-0 rounded-full object-cover`} />;
  return (
    <span className={`${size} ${text} shrink-0 rounded-full grid place-items-center font-semibold ${guest ? 'border border-dashed border-black/30 dark:border-white/30 text-black/60 dark:text-white/60' : 'bg-primary/15 text-primary'}`}>
      {name.trim().charAt(0).toUpperCase()}
    </span>
  );
}

/** 24-hour time picker (native wheel on phones). */
export function TimeSelect({ value, onChange, label, className = '' }: { value: string; onChange: (v: string) => void; label: string; className?: string }) {
  const opts = TIME_OPTIONS.includes(value) || !value ? TIME_OPTIONS : [...TIME_OPTIONS, value].sort();
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}
      className={`ios-field tabular text-center appearance-none ${className}`}>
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
      <div className="text-black/30 dark:text-white/30 mb-1 [&>svg]:w-12 [&>svg]:h-12">{icon}</div>
      <p className="text-[20px] font-semibold">{title}</p>
      <p className="text-[15px] text-black/60 dark:text-white/60 leading-snug">{text}</p>
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

/** Shown on a screen the AI assistant opened with fields filled in: nothing is saved until the user taps the button. */
export const AiNote = ({ verb }: { verb: string }) => (
  <Block strong inset colors={{ strongBgIos: 'bg-primary/10', strongBgMaterial: 'bg-primary/10' }} className="!my-3 !py-2.5 text-[15px]">Trợ lý đã điền sẵn. Kiểm tra lại rồi bấm <b>{verb}</b>.</Block>
);
