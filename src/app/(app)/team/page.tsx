'use client';

import { useEffect, useState } from 'react';
import PullToRefresh from '@/components/PullToRefresh';
import { useRouter } from 'next/navigation';
import { Block, List, ListInput, ListItem, Navbar, Page, Preloader, Segmented, SegmentedButton } from 'konsta/react';
import { GlassButton } from '@/components/Glass';
import { AppSheet, Avatar, Confirm, DangerRow, IconButton, SectionTitle, SheetAction } from '@/components/Sections';
import { canHost, useApp } from '@/lib/app-context';
import { supabase } from '@/lib/supabase';
import { must, useLoad } from '@/lib/useLoad';
import { loadVenues, mapsLink, shuttleImg } from '@/lib/venue';
import { fmt, round100 } from '@/lib/money';
import { toHHMM } from '@/lib/format';
import { logAction } from '@/lib/share';
import type { Member, Role, Shuttle } from '@/lib/types';
import TeamSwitcher from '@/components/TeamSwitcher';
import TeamEdit from '@/components/TeamEdit';
import TeamExit from '@/components/TeamExit';
import Suggestions from '@/components/Suggestions';
import { IconCheck, IconMap, IconPencil, IconPersonPlus, IconPlus } from '@/components/Icons';

const ROLE: Record<Role, string> = { admin: 'Quản trị', host: 'Tạo buổi', member: 'Thành viên' };

export default function TeamPage() {
  const { team, user, profile } = useApp();
  const [tab, setTab] = useState<'members' | 'courts'>('members');
  // The assistant links here with ?tab=courts.
  useEffect(() => { if (new URLSearchParams(location.search).get('tab') === 'courts') setTab('courts'); }, []);
  const isAdmin = team?.role === 'admin';
  const router = useRouter();
  const teamId = team!.id;

  const members = useLoad(async () => must<Member[]>(await supabase
    .from('team_members').select('*, profiles(*)').eq('team_id', teamId).order('joined_at')), [teamId]);
  const venues = useLoad(() => loadVenues(teamId), [teamId]);
  const shuttles = useLoad(async () => must<Shuttle[]>(await supabase
    .from('shuttles').select('*').eq('team_id', teamId).eq('active', true).order('name')), [teamId]);
  const [edit, setEdit] = useState<Member | null>(null);
  const [editTeam, setEditTeam] = useState(false);

  const list = [...(members.data ?? [])].sort((a, b) => Number(b.user_id === user!.id) - Number(a.user_id === user!.id));
  const steps = [
    { done: !!venues.data?.length, label: 'Thêm sân quen', href: '/team/san/moi' },
    { done: !!shuttles.data?.length, label: 'Thêm loại cầu', href: '/team/cau/moi' },
    { done: !!profile?.bank_acc, label: 'Nhập tài khoản nhận tiền', href: '/toi/ngan-hang' },
    { done: (members.data?.length ?? 0) > 1, label: 'Mời mọi người vào team', href: '/team/link' },
  ];
  const loaded = members.data && venues.data && shuttles.data;
  const setupLeft = isAdmin && loaded && steps.some((s) => !s.done);

  return (
    <Page className="pb-28">
      <PullToRefresh onRefresh={() => Promise.all([members.reload(), venues.reload(), shuttles.reload()])} />
      <Navbar large transparent title="Team" titleClassName="!hidden" left={<TeamSwitcher />} right={<span className="flex items-center gap-2 mr-2">
          {isAdmin && <GlassButton onClick={() => setEditTeam(true)} label="Sửa team" className="!px-0 w-11"><IconPencil /></GlassButton>}
          {canHost(team?.role) && <GlassButton href="/team/link" label="Mời vào team" className="!px-0 w-11"><IconPersonPlus /></GlassButton>}
        </span>} />
      <TeamEdit opened={editTeam} onClose={() => setEditTeam(false)} />

      {setupLeft && (
        <>
          <SectionTitle>Chuẩn bị team</SectionTitle>
          <List strong inset dividers className="!mt-0">
            {steps.map((s) => (
              <ListItem key={s.href} link={!s.done} chevron={!s.done} strongTitle={false} onClick={s.done ? undefined : () => router.push(s.href)}
                media={<span className={`w-[22px] h-[22px] rounded-full grid place-items-center ${s.done ? 'bg-primary text-white' : 'border-2 border-black/20'}`}>
                  {s.done && <IconCheck className="w-3.5 h-3.5" />}
                </span>}
                title={<span className={s.done ? 'text-black/60 line-through' : ''}>{s.label}</span>} />
            ))}
          </List>
        </>
      )}

      {isAdmin && <Suggestions teamId={teamId} onAdded={() => { venues.reload(); shuttles.reload(); }} />}

      <Block>
        <Segmented strong>
          <SegmentedButton active={tab === 'members'} onClick={() => setTab('members')}>Thành viên</SegmentedButton>
          <SegmentedButton active={tab === 'courts'} onClick={() => setTab('courts')}>Sân và cầu</SegmentedButton>
        </Segmented>
      </Block>

      {tab === 'members' && (members.loading && !members.data ? <Block className="text-center"><Preloader /></Block> : (
        <List strong inset dividers>
          {list.map((m) => {
            const nm = m.nickname || m.profiles.display_name;
            const me = m.user_id === user!.id;
            return (
              <ListItem
                key={m.user_id}
                link={isAdmin}
                chevron={isAdmin}
                strongTitle={false}
                media={<Avatar name={nm} src={m.profiles.avatar_url} size="w-10 h-10" />}
                title={nm}
                subtitle={<span className="text-black/60">{me ? 'Bạn' : m.nickname ? m.profiles.display_name : ''}</span>}
                after={<span className="text-[15px] text-black/60">{ROLE[m.role]}</span>}
                onClick={isAdmin ? () => setEdit(m) : undefined}
              />
            );
          })}
        </List>
      ))}
      {tab === 'members' && members.data && <TeamExit members={members.data} />}

      {tab === 'courts' && (
        <>
          <SectionTitle action={isAdmin && <IconButton label="Thêm địa điểm" onClick={() => router.push('/team/san/moi')}><IconPlus /></IconButton>}>Địa điểm</SectionTitle>
          {venues.data?.length === 0 && <p className="px-4 text-[15px] text-black/60">{isAdmin ? 'Thêm sân quen của team để tạo buổi nhanh.' : 'Quản trị chưa thêm sân nào.'}</p>}
          {venues.data?.map((v) => (
            <div key={v.id} className="mx-4 mb-3 rounded-xl bg-white px-4 pt-3">
              <div className="flex items-start gap-2">
                <p className="flex-1 min-w-0 text-[17px] font-semibold">{v.name}</p>
                {isAdmin && <IconButton label={`Sửa ${v.name}`} onClick={() => router.push(`/team/san/${v.id}`)}><IconPencil /></IconButton>}
              </div>
              {v.address && <p className="text-[15px] text-black/60">{v.address}</p>}
              <table className="mt-2 w-full text-[15px] tabular">
                <tbody>
                  {v.venue_prices.map((p) => (
                    <tr key={p.id}><td className="py-0.5 text-black/60">{toHHMM(p.start_min)}–{toHHMM(p.end_min)}</td><td className="text-right">{fmt(p.price_per_hour)}/giờ</td></tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-1 flex -mx-2 border-t border-black/8">
                <a href={mapsLink(v)} target="_blank" rel="noreferrer" className="h-11 px-2 inline-flex items-center gap-1 text-primary text-[15px] font-medium active:opacity-40">
                  <IconMap className="w-4 h-4" /> Chỉ đường
                </a>
              </div>
            </div>
          ))}

          <SectionTitle action={isAdmin && <IconButton label="Thêm loại cầu" onClick={() => router.push('/team/cau/moi')}><IconPlus /></IconButton>}>Loại cầu</SectionTitle>
          {shuttles.data?.length === 0 && <p className="px-4 text-[15px] text-black/60">{isAdmin ? 'Thêm các loại cầu team hay dùng.' : 'Quản trị chưa thêm loại cầu nào.'}</p>}
          {!!shuttles.data?.length && <List strong inset dividers className="!mt-0">
            {shuttles.data?.map((s) => {
              const img = shuttleImg(s.image_path);
              return (
                <ListItem
                  key={s.id}
                  link={isAdmin}
                  chevron={isAdmin}
                  strongTitle={false}
                  onClick={isAdmin ? () => router.push(`/team/cau/${s.id}`) : undefined}
                  media={img ? <img src={img} alt="" className="w-12 h-12 rounded-lg object-cover" /> : undefined}
                  title={s.name}
                  subtitle={<span className="text-black/60 tabular">{fmt(s.tube_price)}/lốc · ~{fmt(round100(s.tube_price / 12))}/quả</span>}
                />
              );
            })}
          </List>}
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
  const [askRemove, setAskRemove] = useState(false);
  const [lastId, setLastId] = useState<string | null>(null);
  if (member && member.user_id !== lastId) {
    setLastId(member.user_id);
    setNick(member.nickname ?? '');
    setRole(member.role);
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
  const name = member?.profiles.display_name ?? '';
  return (
    <>
      <AppSheet opened={!!member} onClose={onClose} title={name} action={<SheetAction onClick={save}>Lưu</SheetAction>}>
        <List strong inset>
          <ListInput label="Biệt danh trong team" placeholder="Ví dụ: Hùng C3" value={nick} onChange={(e) => setNick(e.target.value)} />
        </List>
        <SectionTitle>Quyền</SectionTitle>
        <Block className="!mt-0">
          <Segmented strong>
            {(['member', 'host', 'admin'] as Role[]).map((r) => (
              <SegmentedButton key={r} active={role === r} onClick={() => setRole(r)} disabled={member?.user_id === self && r !== 'admin'}>{ROLE[r]}</SegmentedButton>
            ))}
          </Segmented>
        </Block>
        {member?.user_id !== self && <DangerRow onClick={() => setAskRemove(true)}>Xóa khỏi team</DangerRow>}
      </AppSheet>
      <Confirm opened={askRemove} onClose={() => setAskRemove(false)} danger title={`Xóa ${name} khỏi team?`} confirmLabel="Xóa"
        text="Người này không xem được buổi của team nữa. Tiền các buổi cũ vẫn giữ nguyên." onConfirm={remove} />
    </>
  );
}
