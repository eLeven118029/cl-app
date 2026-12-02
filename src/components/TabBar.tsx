'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Tabbar, TabbarLink } from 'konsta/react';
import { IconCalendar, IconTeam, IconUser } from './Icons';

const TABS = [
  { href: '/buoi', label: 'Buổi', Icon: IconCalendar },
  { href: '/team', label: 'Team', Icon: IconTeam },
  { href: '/toi', label: 'Của tôi', Icon: IconUser },
];

export default function TabBar() {
  const path = usePathname();
  return (
    <Tabbar labels icons className="left-0 bottom-0 fixed">
      {TABS.map(({ href, label, Icon }) => (
        <TabbarLink
          key={href}
          active={path.startsWith(href)}
          component={Link}
          linkProps={{ href }}
          icon={<Icon />}
          label={label}
        />
      ))}
    </Tabbar>
  );
}
