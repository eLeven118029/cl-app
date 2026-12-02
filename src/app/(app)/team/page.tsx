'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Block, BlockTitle, Button, List, ListInput, ListItem, Navbar, Page, Preloader, Segmented, SegmentedButton, Sheet,
} from 'konsta/react';
import { GlassButton } from '@/components/Glass';
import { canHost, useApp } from '@/lib/app-context';
import { supabase } from '@/lib/supabase';
import { must, useLoad } from '@/lib/useLoad';
import { loadVenues, mapsLink, shuttleImg } from '@/lib/venue';
import { fmt } from '@/lib/money';
import { toHHMM } from '@/lib/format';
import { logAction } from '@/lib/share';
import type { Member, Role, Shuttle } from '@/lib/types';
import TeamSwitcher from '@/components/TeamSwitcher';
import { IconMap } from '@/components/Icons';

const ROLE: Record<Role, string> = { admin: 'Quản trị', host: 'Host', member: 'Thành viên' };

export default function TeamPage() {
  const { team, user } = useApp();
  const [tab, setTab] = useState<'members' | 'courts'>('members');
  const isAdmin = team?.role === 'admin';
  const router = useRouter();
  const teamId = team!.id;

  const members = useLoad(async () => must<Member[]>(await supabase
    .from('team_members').select('*, profiles(*)').eq('team_id', teamId).order('joined_at')), [teamId]);
  const venues = useLoad(() => loadVenues(teamId), [teamId]);
  const shuttles = useLoad(async () => must<Shuttle[]>(await supabase
    .from('shuttles').select('*').eq('team_id', teamId).eq('active', true).order('name')), [teamId]);
  const [edit, setEdit] = useState<Member | null>(null);

  return (
    <Page className="pb-28">
      <Navbar large transparent title="Team" left={<TeamSwitcher />} right={canHost(team?.role) ? <GlassButton href="/team/link" className="mr-2">Mời</GlassButton> : undefined} />
      <Block>
        <Segmented strong>
          <SegmentedButton active={tab === 'members'} onClick={() => setTab('members')}>Thành viên</SegmentedButton>
          <SegmentedButton active={tab === 'courts'} onClick={() => setTab('courts')}>Sân và cầu</SegmentedButton>
        </Segmented>
      </Block>

      {tab === 'members' && (members.loading && !members.data ? <Block className="text-center"><Preloader /></Block> : (
        <List strong inset dividers>
          {members.data?.map((m) => (
            <ListItem
              key={m.user_id}
              link={isAdmin}
              media={m.profiles.avatar_url ? <img src={m.profiles.avatar_url} alt="" className="w-10 h-10 rounded-full" /> : <span className="w-10 h-10 rounded-full bg-black/10 grid place-items-center font-semibold text-black/60">{(m.nickname || m.profiles.display_name).charAt(0)}</span>}
              title={m.nickname || m.profiles.display_name}
              subtitle={m.nickname ? m.profiles.display_name : undefined}
              after={<span className="text-[15px] text-black/45">{ROLE[m.role]}</span>}
              onClick={isAdmin ? () => setEdit(m) : undefined}
            />
          ))}
        </List>
      ))}

      {tab === 'courts' && (
        <>
          <BlockTitle>Địa điểm</BlockTitle>
          {venues.data?.length === 0 && <Block className="opacity-70">{isAdmin ? 'Thêm sân quen của team để host tạo buổi nhanh.' : 'Quản trị chưa thêm sân nào.'}</Block>}
          {venues.data?.map((v) => (
            <Block strong inset key={v.id} className="space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold">{v.name}</p>
                  {v.address && <p className="text-sm opacity-70">{v.address}</p>}
                </div>
                {isAdmin && <Link href={`/team/san/${v.id}`} className="text-primary text-sm shrink-0">Sửa</Link>}
              </div>
              <table className="w-full text-sm tabular">
                <tbody>
                  {v.venue_prices.map((p) => (
                    <tr key={p.id}><td className="py-0.5 opacity-80">{toHHMM(p.start_min)} – {toHHMM(p.end_min)}</td><td className="text-right">{fmt(p.price_per_hour)}/giờ</td></tr>
                  ))}
                </tbody>
              </table>
              <a href={mapsLink(v)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary text-sm font-medium">
                <IconMap className="w-4 h-4" /> Chỉ đường
              </a>
            </Block>
          ))}
          {isAdmin && <Block><Button outline rounded component={Link} href="/team/san/moi">+ Thêm địa điểm</Button></Block>}

          <BlockTitle>Loại cầu</BlockTitle>
          {shuttles.data?.length === 0 && <Block className="opacity-70">{isAdmin ? 'Thêm các loại cầu team hay dùng.' : 'Quản trị chưa thêm loại cầu nào.'}</Block>}
          <List strong inset dividers>
            {shuttles.data?.map((s) => (
              <ListItem
                key={s.id}
                link={isAdmin}
                onClick={isAdmin ? () => router.push(`/team/cau/${s.id}`) : undefined}
                media={shuttleImg(s.image_path) ? <img src={shuttleImg(s.image_path)!} alt="" className="w-12 h-12 rounded-lg object-cover" /> : <div className="w-12 h-12 rounded-lg bg-black/5" />}
                title={s.name}
                subtitle={`${fmt(s.tube_price)}/lốc · ${fmt(Math.round(s.tube_price / 12))}/quả`}
              />
            ))}
          </List>
          {isAdmin && <Block><Button outline rounded component={Link} href="/team/cau/moi">+ Thêm loại cầu</Button></Block>}
        </>
      )}

      <MemberSheet member={edit} self={user!.id} teamId={teamId} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); members.reload(); }} />
    </Page>
  );
}

function MemberSheet({ member, self, teamId, onClose, onSaved }: {
  member: Member | null; self: string; teamId: string; onClose: () => void; onSaved: () => void;
}) {
  const [nick, setNick] = useState('');
  const [role, setRole] = useState<Role>('member');
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [lastId, setLastId] = useState<string | null>(null);
  if (member && member.user_id !== lastId) {
    setLastId(member.user_id);
    setNick(member.nickname ?? '');
    setRole(member.role);
    setConfirmRemove(false);
  }
  const save = async () => {
    await supabase.from('team_members').update({ nickname: nick.trim() || null, role }).eq('team_id', teamId).eq('user_id', member!.user_id);
    await logAction(teamId, null, 'member_update', { user: member!.profiles.display_name, nickname: nick, role });
    onSaved();
  };
  const remove = async () => {
    await supabase.from('team_members').delete().eq('team_id', teamId).eq('user_id', member!.user_id);
    await logAction(teamId, null, 'member_remove', { user: member!.profiles.display_name });
    onSaved();
  };
  return (
    <Sheet opened={!!member} onBackdropClick={onClose} className="pb-safe w-full">
      <BlockTitle>{member?.profiles.display_name}</BlockTitle>
      <List strongIos insetIos>
        <ListInput label="Biệt danh trong team" placeholder="Ví dụ: Hùng C3" value={nick} onChange={(e) => setNick(e.target.value)} />
      </List>
      <Block>
        <Segmented strong>
          {(['member', 'host', 'admin'] as Role[]).map((r) => (
            <SegmentedButton key={r} active={role === r} onClick={() => setRole(r)} disabled={member?.user_id === self && r !== 'admin'}>{ROLE[r]}</SegmentedButton>
          ))}
        </Segmented>
        <p className="text-xs opacity-60 mt-2">Host tạo được buổi và nhận tiền. Quản trị sửa được sân, cầu và quyền của mọi người.</p>
      </Block>
      <Block className="space-y-2">
        <Button large rounded onClick={save}>Lưu</Button>
        {member?.user_id !== self && (confirmRemove
          ? <Button large rounded className="text-red-600" onClick={remove}>Chắc chắn xóa khỏi team</Button>
          : <Button clear className="text-red-600" onClick={() => setConfirmRemove(true)}>Xóa khỏi team</Button>)}
      </Block>
    </Sheet>
  );
}
