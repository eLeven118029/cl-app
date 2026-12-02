// Minimal stroke icons so we don't ship an icon library.
type P = { className?: string };
const base = 'w-6 h-6';
const svg = (d: React.ReactNode) =>
  function Icon({ className }: P) {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className ?? base} aria-hidden>
        {d}
      </svg>
    );
  };

export const IconCalendar = svg(<><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M9 3v4M15 3v4" /></>);
export const IconTeam = svg(<><circle cx="9" cy="8" r="3.2" /><path d="M3 20c.8-3.5 3.3-5 6-5s5.2 1.5 6 5" /><circle cx="17" cy="9" r="2.4" /><path d="M16 14.5c2.4 0 4.3 1.3 5 4" /></>);
export const IconUser = svg(<><circle cx="12" cy="8" r="4" /><path d="M4 21c1-4 4.5-6 8-6s7 2 8 6" /></>);
export const IconPlus = svg(<path d="M12 5v14M5 12h14" />);
export const IconChevron = svg(<path d="m9 6 6 6-6 6" />);
export const IconMap = svg(<><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21Z" /><circle cx="12" cy="9.5" r="2.5" /></>);
export const IconShare = svg(<><path d="M12 3v12M7 8l5-5 5 5" /><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" /></>);
export const IconLock = svg(<><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>);
export const IconCheck = svg(<path d="m5 12 5 5 9-10" />);
export const IconTrash = svg(<><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></>);
