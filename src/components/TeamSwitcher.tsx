'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Link, List, ListItem } from 'konsta/react';
import { useApp } from '@/lib/app-context';
import { IconCheck, IconUpDown } from './Icons';
import { ActionRow, AppSheet } from './Sections';
import { shuttleImg } from '@/lib/venue';

/** Team photo, or its first letter on green. */
export function TeamTile({ team, size = 'w-8 h-8', text = 'text-[15px]' }: { team?: { name: string; avatar_path?: string | null } | null; size?: string; text?: string }) {
  const src = shuttleImg(team?.avatar_path ?? null);
  return src
    ? <img src={src} alt="" className={`${size} shrink-0 rounded-full object-cover`} />
    : <span className={`${size} shrink-0 rounded-full bg-primary text-white grid place-items-center ${text} font-semibold`}>
        {(team?.name ?? '?').trim().charAt(0).toUpperCase()}
      </span>;
}

/** Navbar title showing the current team; tap to switch or create a team. */
export default function TeamSwitcher() {
  const { team, teams, setTeamId } = useApp();
  const [open, setOpen] = useState(false);
  const router = useRouter();

  return (
    <>
      {/* Like the account switcher at the top-left of iOS 27 apps: tile + up/down chevrons. */}
      <Link component="button" type="button" onClick={() => setOpen(true)} aria-label={`Đổi team, đang xem ${team?.name ?? ''}`}
        colors={{ textIos: 'text-black dark:text-white/92', textMaterial: 'text-black dark:text-white/92' }} className="!gap-2 h-11 pl-1.5 pr-3 max-w-full min-w-0">
        <TeamTile team={team} />
        <span className="font-semibold text-[15px] truncate">{team?.name ?? 'Chọn team'}</span>
        <IconUpDown className="w-4 h-4 shrink-0 text-black/60 dark:text-white/60" />
      </Link>
      {/* AppSheet renders at app level, not inside the navbar title, or the navbar squeezes it. */}
      <AppSheet opened={open} onClose={() => setOpen(false)} title="Team của bạn">
        <List strong inset dividers>
          {teams.map((t) => (
            <ListItem key={t.id} link chevron={false} title={t.name} media={<TeamTile team={t} />}
              after={t.id === team?.id ? <IconCheck className="w-5 h-5 text-primary" /> : undefined}
              onClick={() => { setTeamId(t.id); setOpen(false); }} />
          ))}
          <ActionRow onClick={() => { setOpen(false); router.push('/team/tao'); }}>Tạo team mới</ActionRow>
        </List>
      </AppSheet>
    </>
  );
}
