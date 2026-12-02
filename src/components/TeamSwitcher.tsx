'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { Block, BlockTitle, List, ListItem, Sheet, Toolbar, Link as KLink } from 'konsta/react';
import { useApp } from '@/lib/app-context';
import { IconCheck, IconUpDown } from './Icons';

/** Navbar title showing the current team; tap to switch or create a team. */
export default function TeamSwitcher() {
  const { team, teams, setTeamId } = useApp();
  const [open, setOpen] = useState(false);
  const [root, setRoot] = useState<HTMLElement | null>(null);
  const router = useRouter();
  // The sheet must live at app level, not inside the navbar title, or the navbar squeezes it.
  useEffect(() => setRoot(document.getElementById('app-root')), []);

  const sheet = (
    <Sheet opened={open} onBackdropClick={() => setOpen(false)} className="pb-safe w-full">
      <Toolbar top>
        <div className="left" />
        <div className="right"><KLink onClick={() => setOpen(false)}>Xong</KLink></div>
      </Toolbar>
      <BlockTitle>Team của bạn</BlockTitle>
      <List strong inset>
        {teams.map((t) => (
          <ListItem
            key={t.id}
            link
            title={t.name}
            after={t.id === team?.id ? <IconCheck className="w-5 h-5 text-primary" /> : undefined}
            onClick={() => { setTeamId(t.id); setOpen(false); }}
          />
        ))}
        <ListItem link title="+ Tạo team mới" onClick={() => { setOpen(false); router.push('/team/tao'); }} />
      </List>
      <Block />
    </Sheet>
  );

  return (
    <>
      {/* Like the account switcher at the top-left of iOS 27 apps: tile + up/down chevrons. */}
      <button onClick={() => setOpen(true)} aria-label={`Đổi team, đang xem ${team?.name ?? ''}`}
        className="glass ml-2 inline-flex items-center gap-2 h-11 rounded-full pl-1.5 pr-2.5 max-w-[60vw]">
        <span className="w-8 h-8 shrink-0 rounded-full bg-primary text-white grid place-items-center text-[15px] font-semibold">
          {(team?.name ?? '?').trim().charAt(0).toUpperCase()}
        </span>
        <span className="font-semibold text-[15px] truncate">{team?.name ?? 'Chọn team'}</span>
        <IconUpDown className="w-4 h-4 shrink-0 text-black/40" />
      </button>
      {root && createPortal(sheet, root)}
    </>
  );
}
