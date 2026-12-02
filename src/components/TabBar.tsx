'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Tabbar, TabbarLink } from 'konsta/react';
import { IconCalendarFill, IconTeamFill, IconUserFill } from './Icons';
import { usePlatform } from './KonstaRoot';

const TABS = [
  { href: '/buoi', label: 'Buổi', Icon: IconCalendarFill },
  { href: '/team', label: 'Team', Icon: IconTeamFill },
  { href: '/toi', label: 'Của tôi', Icon: IconUserFill },
];

/** iOS: floating glass capsule (iOS 27). Android: standard Material tab bar. */
export default function TabBar() {
  const path = usePathname();
  const ios = usePlatform() === 'ios';

  if (!ios) {
    return (
      <Tabbar labels icons className="left-0 bottom-0 fixed">
        {TABS.map(({ href, label, Icon }) => (
          <TabbarLink key={href} active={path.startsWith(href)} component={Link} linkProps={{ href }} icon={<Icon />} label={label} />
        ))}
      </Tabbar>
    );
  }

  return (
    <nav aria-label="Điều hướng chính" className="fixed z-30 left-4 right-4 bottom-[calc(env(safe-area-inset-bottom)+8px)]">
      <div className="glass flex h-16 rounded-full p-1">
        {TABS.map(({ href, label, Icon }) => {
          const active = path.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? 'page' : undefined}
              className={`flex-1 flex flex-col items-center justify-center gap-0.5 rounded-full transition-colors ${active ? 'bg-black/[0.06] text-primary' : 'text-black'}`}
            >
              <Icon className="w-7 h-7" />
              <span className="text-[11px] font-medium leading-none tracking-tight">{label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
