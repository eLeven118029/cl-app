'use client';

import { useRouter } from 'next/navigation';
import { useApp } from '@/lib/app-context';
import { shuttleImg } from '@/lib/venue';
import type { InviteTeam } from '@/lib/links';
import { Avatar } from './Sections';

/** Shown on a session / poll link that also invites to the team, to people not in it yet. */
export default function InviteCard({ invite, token, back, what = 'đăng ký' }: { invite?: InviteTeam | null; token: string; back: string; what?: string }) {
  const { teams } = useApp();
  const router = useRouter();
  if (!invite || teams.some((t) => t.id === invite.team_id)) return null;
  return (
    <div className="mx-4 mt-3 rounded-2xl bg-white p-4">
      <div className="flex items-center gap-3">
        <Avatar name={invite.team_name} src={shuttleImg(invite.avatar_path)} size="w-12 h-12" text="text-[20px]" />
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-primary">Bạn được mời vào team</p>
          <p className="text-[17px] font-semibold truncate">{invite.team_name}</p>
          <p className="text-[13px] text-black/60 truncate">{invite.count} thành viên{invite.names.length ? ` · ${invite.names.slice(0, 3).join(', ')}` : ''}</p>
        </div>
      </div>
      <p className="mt-2 text-[13px] text-black/60">Vào team để thấy các buổi sau. Không vào team vẫn {what} ở đây được.</p>
      <button type="button" onClick={() => router.push(`/moi/${token}?next=${encodeURIComponent(back)}`)}
        className="mt-3 w-full h-11 rounded-full bg-primary/10 text-primary text-[17px] font-semibold active:opacity-60">Vào team</button>
    </div>
  );
}
