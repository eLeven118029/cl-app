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
