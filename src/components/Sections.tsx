// iOS-style building blocks that Konsta doesn't ship.

/** Bold section header like "Gần đây" in iOS 27 apps. */
export function SectionTitle({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex items-end justify-between px-4 mt-7 mb-2">
      <h2 className="text-[22px] font-bold tracking-tight">{children}</h2>
      {action}
    </div>
  );
}

/** Destructive action as its own grouped row with centered red text (iOS "Delete Contact" style). */
export function DangerRow({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <div className="mx-4 mt-8 rounded-xl bg-white overflow-hidden">
      <button type="button" onClick={onClick} className="w-full py-3 text-[17px] text-red-600 active:bg-black/5">{children}</button>
    </div>
  );
}

/** Small grey helper text under a group (iOS section footer). */
export const Footnote = ({ children }: { children: React.ReactNode }) => (
  <p className="px-8 -mt-2 mb-4 text-[13px] leading-snug text-black/45">{children}</p>
);

/** iOS sheet top bar: grabber, Hủy on the left, title, confirm action on the right. */
export function SheetHeader({ title, onCancel, cancelLabel = 'Hủy', action }: {
  title: string; onCancel: () => void; cancelLabel?: string; action?: React.ReactNode;
}) {
  return (
    <div className="sticky top-0 z-10 bg-[#f2f2f7]/90 backdrop-blur-xl px-2 pt-2">
      <div className="mx-auto mb-1 h-[5px] w-9 rounded-full bg-black/15" />
      <div className="grid grid-cols-[1fr_auto_1fr] items-center h-11">
        <button type="button" onClick={onCancel} className="justify-self-start px-2 text-[17px] text-primary">{cancelLabel}</button>
        <h2 className="text-[17px] font-semibold truncate">{title}</h2>
        <div className="justify-self-end">{action}</div>
      </div>
    </div>
  );
}

/** Text button for the right side of SheetHeader. */
export const SheetAction = ({ children, onClick, disabled }: { children: React.ReactNode; onClick: () => void; disabled?: boolean }) => (
  <button type="button" onClick={onClick} disabled={disabled} className="px-2 text-[17px] font-semibold text-primary disabled:opacity-40">{children}</button>
);

/** Round initial avatar (photo when there is one). Guests get a dashed ring. */
export function Avatar({ name, src, guest, size = 'w-9 h-9' }: { name: string; src?: string | null; guest?: boolean; size?: string }) {
  if (src) return <img src={src} alt="" className={`${size} rounded-full object-cover`} />;
  return (
    <span className={`${size} shrink-0 rounded-full grid place-items-center text-[15px] font-semibold ${guest ? 'border border-dashed border-black/25 text-black/45' : 'bg-primary/15 text-primary'}`}>
      {name.trim().split(/\s+/).pop()?.charAt(0).toUpperCase()}
    </span>
  );
}

/** ContentUnavailableView: centered icon, title, one line of help, optional action. */
export function EmptyState({ icon, title, text, action }: {
  icon: React.ReactNode; title: string; text: string; action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center text-center px-8 py-12 gap-2">
      <div className="text-black/25 mb-1 [&>svg]:w-12 [&>svg]:h-12">{icon}</div>
      <p className="text-[20px] font-semibold">{title}</p>
      <p className="text-[15px] text-black/50 leading-snug">{text}</p>
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}
