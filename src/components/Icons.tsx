// Minimal icons so we don't ship an icon library.
// Stroke icons for inline use; filled icons (SF Symbols style) for the tab bar, as iOS does.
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
const filled = (d: React.ReactNode) =>
  function Icon({ className }: P) {
    return <svg viewBox="0 0 24 24" fill="currentColor" className={className ?? base} aria-hidden>{d}</svg>;
  };

export const IconCalendar = svg(<><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M9 3v4M15 3v4" /></>);
export const IconPlus = svg(<path d="M12 5v14M5 12h14" />);
export const IconChevron = svg(<path d="m9 6 6 6-6 6" />);
export const IconUpDown = svg(<path d="m8 9 4-4 4 4M8 15l4 4 4-4" />);
export const IconMap = svg(<><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21Z" /><circle cx="12" cy="9.5" r="2.5" /></>);
export const IconShare = svg(<><path d="M12 3v12M7 8l5-5 5 5" /><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" /></>);
export const IconLock = svg(<><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>);
export const IconCheck = svg(<path d="m5 12 5 5 9-10" />);
export const IconTrash = svg(<><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></>);
export const IconCopy = svg(<><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h9" /></>);
export const IconDownload = svg(<><path d="M12 4v11M7 10l5 5 5-5" /><path d="M5 20h14" /></>);

/** calendar.fill */
export const IconCalendarFill = filled(<>
  <rect x="3" y="4.5" width="18" height="16.5" rx="3.5" />
  <rect x="6.5" y="2" width="2" height="4.5" rx="1" /><rect x="15.5" y="2" width="2" height="4.5" rx="1" />
  <g fill="#fff"><rect x="6.5" y="11" width="2.6" height="2.6" rx=".6" /><rect x="10.7" y="11" width="2.6" height="2.6" rx=".6" /><rect x="14.9" y="11" width="2.6" height="2.6" rx=".6" /><rect x="6.5" y="15.2" width="2.6" height="2.6" rx=".6" /><rect x="10.7" y="15.2" width="2.6" height="2.6" rx=".6" /></g>
</>);
/** person.2.fill */
export const IconTeamFill = filled(<>
  <circle cx="16.5" cy="8.3" r="3" />
  <path d="M15.6 13.5c3.4 0 6.1 1.8 6.1 4.9 0 .7-.5 1.1-1.1 1.1h-3.4c.2-.4.3-.9.3-1.4 0-1.8-.7-3.4-1.9-4.6Z" />
  <circle cx="9" cy="7.8" r="3.6" />
  <path d="M2.3 19.1c0-3.6 3-5.7 6.7-5.7s6.7 2.1 6.7 5.7c0 .7-.5 1.2-1.2 1.2H3.5c-.7 0-1.2-.5-1.2-1.2Z" />
</>);
/** person.crop.circle.fill */
export const IconUserFill = filled(<>
  <circle cx="12" cy="12" r="10" />
  <g fill="#fff"><circle cx="12" cy="9.6" r="3.5" /><path d="M5.9 18.3c1.3-2.2 3.5-3.5 6.1-3.5s4.8 1.3 6.1 3.5A8.9 8.9 0 0 1 12 21a8.9 8.9 0 0 1-6.1-2.7Z" /></g>
</>);

/** sparkles: AI assistant */
export const IconSparkle = filled(<><path d="M10 2.5c.3 0 .5.2.6.5l1 3.4a5 5 0 0 0 3.4 3.4l3.4 1c.3.1.5.3.5.6s-.2.5-.5.6l-3.4 1a5 5 0 0 0-3.4 3.4l-1 3.4a.6.6 0 0 1-1.2 0l-1-3.4a5 5 0 0 0-3.4-3.4l-3.4-1a.6.6 0 0 1 0-1.2l3.4-1a5 5 0 0 0 3.4-3.4l1-3.4c.1-.3.3-.5.6-.5Z" /><path d="M18.5 1.5c.2 0 .3.1.4.3l.4 1.3c.2.6.6 1 1.2 1.2l1.3.4a.4.4 0 0 1 0 .8l-1.3.4c-.6.2-1 .6-1.2 1.2l-.4 1.3a.4.4 0 0 1-.8 0l-.4-1.3c-.2-.6-.6-1-1.2-1.2l-1.3-.4a.4.4 0 0 1 0-.8l1.3-.4c.6-.2 1-.6 1.2-1.2l.4-1.3c.1-.2.2-.3.4-.3Z" /></>);
export const IconPhoto = svg(<><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="8.5" cy="10" r="1.5" /><path d="m21 16-5-5-8 8" /></>);
export const IconArrowUp = svg(<path d="M12 19V5M6 11l6-6 6 6" />);
export const IconClose = svg(<path d="M6 6l12 12M18 6 6 18" />);
export const IconLinkOff = svg(<><path d="M9 15l-2 2a3.5 3.5 0 0 1-5-5l2-2M15 9l2-2a3.5 3.5 0 0 1 5 5l-2 2" /><path d="M4 4l16 16" /></>);
/** SF Symbols "pencil". */
export const IconPencil = svg(<><path d="M3.5 20.5l1.2-4.8L16.2 4.2a2.3 2.3 0 0 1 3.3 3.3L8 19z" /><path d="M14 6.4l3.4 3.4" /></>);
/** SF Symbols "person.badge.plus". */
export const IconPersonPlus = svg(<><circle cx="9.5" cy="8" r="3.5" /><path d="M3 19.5c.6-3.3 3.2-5.5 6.5-5.5s5.9 2.2 6.5 5.5" /><path d="M19 7v6M16 10h6" /></>);
/** SF Symbols "ellipsis". */
export const IconEllipsis = filled(<><circle cx="5.5" cy="12" r="1.7" /><circle cx="12" cy="12" r="1.7" /><circle cx="18.5" cy="12" r="1.7" /></>);
