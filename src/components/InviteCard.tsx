'use client';

import { useRouter } from 'next/navigation';
import { Block, Button } from 'konsta/react';
import { useApp } from '@/lib/app-context';
import { shuttleImg } from '@/lib/venue';
import type { InviteTeam } from '@/lib/links';
import { Avatar } from './Sections';

/** Shown on a session / poll link that also invites to the team, to people not in it yet. */
export default function InviteCard({ invite, token, back }: { invite?: InviteTeam | null; token: string; back: string }) {
  const { teams } = useApp();
  const router = useRouter();
  if (!invite || teams.some((t) => t.id === invite.team_id)) return null;
  return (
    <Block strong inset className="!mt-3 !mb-0">
      <div className="flex items-center gap-3">
        <Avatar name={invite.team_name} src={shuttleImg(invite.avatar_path)} size="w-12 h-12" text="text-[20px]" />
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-primary">Bạn được mời vào team</p>
          <p className="text-[17px] font-semibold truncate">{invite.team_name}</p>
          <p className="text-[13px] text-black/60 dark:text-white/60 truncate">{invite.count} thành viên{invite.names.length ? ` · ${invite.names.slice(0, 3).join(', ')}` : ''}</p>
        </div>
      </div>
      <Button rounded tonal className="mt-3 !h-11 text-[17px] font-semibold" onClick={() => router.push(`/moi/${token}?next=${encodeURIComponent(back)}`)}>Vào team</Button>
    </Block>
  );
}
