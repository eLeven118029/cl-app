'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Dialog, DialogButton, List, ListItem } from 'konsta/react';
import { useApp } from '@/lib/app-context';
import { supabase } from '@/lib/supabase';
import { teamOpenMoney, type OpenMoney } from '@/lib/debts';
import { fmt } from '@/lib/money';
import { fmtDay } from '@/lib/format';
import type { Member } from '@/lib/types';
import { AppSheet, Avatar, Confirm } from './Sections';

type Notice = { title: string; text: React.ReactNode; action?: { label: string; run: () => void } };

const listOf = (rows: string[]) => <span className="block mt-2 text-left">{rows.map((r) => <span key={r} className="block">• {r}</span>)}</span>;

/** Leave the team, or (admin) dissolve it. Blocked while money in the team is still open. */
export default function TeamExit({ members }: { members: Member[] }) {
  const { team, user, reload } = useApp();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [askLeave, setAskLeave] = useState(false);
  const [pickAdmin, setPickAdmin] = useState(false);
  const [heir, setHeir] = useState<Member | null>(null);
  const [askDissolve, setAskDissolve] = useState(false);
  const [typed, setTyped] = useState('');
  const me = user!.id;
  const teamId = team!.id;
  const others = members.filter((m) => m.user_id !== me);
  const lastAdmin = team!.role === 'admin' && !others.some((m) => m.role === 'admin');
  const name = (o: { user_id: string | null; guest_name: string | null }) => {
    if (o.user_id === me) return 'Bạn';
    const m = members.find((x) => x.user_id === o.user_id);
    return m ? m.nickname || m.profiles.display_name : o.guest_name || 'Khách';
  };
  const when = (s: OpenMoney) => `${s.title} · ${fmtDay(s.play_date)}`;

  const done = async () => {
    await reload();
    router.replace('/buoi');
  };

  const startLeave = async () => {
    setBusy(true);
    const open = await teamOpenMoney(teamId);
    setBusy(false);
    const owe = open.flatMap((s) => s.owers.filter((o) => o.user_id === me && o.amount > 0).map((o) => `${when(s)}: ${fmt(o.amount)}`));
    if (owe.length) return setNotice({ title: 'Chưa rời được team', text: <>Bạn còn nợ tiền các buổi này. Trả xong và host xác nhận thì rời được.{listOf(owe)}</> });
    const mine = open.filter((s) => s.host_id === me).map((s) => `${when(s)}: ${s.owers.length} người`);
    if (mine.length) return setNotice({ title: 'Chưa rời được team', text: <>Bạn làm host các buổi còn chưa thu đủ tiền. Thu xong thì rời được.{listOf(mine)}</> });
    if (lastAdmin && !others.length) {
      return setNotice({ title: 'Team chỉ còn mình bạn', text: 'Rời đi thì team không còn ai. Giải tán team thay vì rời nhé.', action: { label: 'Giải tán', run: startDissolve } });
    }
    if (lastAdmin) return setPickAdmin(true);
    setAskLeave(true);
  };

  const leave = async () => {
    setBusy(true);
    if (heir) await supabase.from('team_members').update({ role: 'admin' }).eq('team_id', teamId).eq('user_id', heir.user_id);
    await supabase.from('team_members').delete().eq('team_id', teamId).eq('user_id', me);
    await done();
  };

  async function startDissolve() {
    setBusy(true);
    const open = await teamOpenMoney(teamId);
    setBusy(false);
    if (open.length) {
      return setNotice({ title: 'Chưa giải tán được', text: <>Các buổi này còn tiền chưa thu hoặc chưa trả lại. Xong hết thì giải tán được.{listOf(open.map((s) => `${when(s)}: ${s.owers.map(name).join(', ')}`))}</> });
    }
    setTyped('');
    setAskDissolve(true);
  }

  const dissolve = async () => {
    setBusy(true);
    const { error } = await supabase.from('teams').delete().eq('id', teamId);
    if (error) { setBusy(false); setAskDissolve(false); return setNotice({ title: 'Không giải tán được', text: 'Thử lại sau nhé.' }); }
    await done();
  };

  const teamName = team!.name;
  return (
    <>
      <div className="mx-4 mt-8 rounded-xl bg-white overflow-hidden divide-y divide-black/10">
        <button type="button" onClick={() => !busy && startLeave()} className="w-full h-11 text-[17px] text-red-600 active:bg-black/5">Rời team</button>
        {team!.role === 'admin' && (
          <button type="button" onClick={() => !busy && startDissolve()} className="w-full h-11 text-[17px] text-red-600 active:bg-black/5">Giải tán team</button>
        )}
      </div>
      {team!.role === 'admin' && <p className="px-8 mt-2 text-[13px] leading-snug text-black/60">Giải tán xóa vĩnh viễn mọi buổi, tiền và vote của team.</p>}

      <Dialog opened={!!notice} onBackdropClick={() => setNotice(null)} title={notice?.title} content={notice?.text}
        buttons={<>
          <DialogButton strong={!notice?.action} onClick={() => setNotice(null)}>{notice?.action ? 'Không' : 'Đã hiểu'}</DialogButton>
          {notice?.action && <DialogButton strong className="!bg-red-600 !text-white" onClick={() => { const a = notice.action!; setNotice(null); a.run(); }}>{notice.action.label}</DialogButton>}
        </>} />

      <Confirm opened={askLeave} onClose={() => setAskLeave(false)} danger title={`Rời ${teamName}?`} confirmLabel="Rời team"
        text="Bạn không xem được buổi của team nữa. Muốn vào lại cần link mời mới." onConfirm={leave} />

      <AppSheet opened={pickAdmin} onClose={() => setPickAdmin(false)} title="Chọn quản trị mới">
        <p className="px-8 pt-2 pb-1 text-[15px] text-black/60">Bạn là quản trị duy nhất. Chọn người thay bạn trước khi rời.</p>
        <List strong inset dividers>
          {others.map((m) => {
            const nm = m.nickname || m.profiles.display_name;
            return <ListItem key={m.user_id} link chevron={false} strongTitle={false} title={nm}
              media={<Avatar name={nm} src={m.profiles.avatar_url} />} onClick={() => { setHeir(m); setPickAdmin(false); }} />;
          })}
        </List>
      </AppSheet>
      <Confirm opened={!!heir} onClose={() => setHeir(null)} danger title={`Giao quyền cho ${heir ? heir.nickname || heir.profiles.display_name : ''}?`}
        confirmLabel="Giao và rời" text="Người này thành quản trị, rồi bạn rời team." onConfirm={leave} />

      <Dialog opened={askDissolve} onBackdropClick={() => setAskDissolve(false)} title={`Giải tán ${teamName}?`}
        content={<span className="block">
          Mọi buổi, tiền, vote, sân và cầu của team bị xóa vĩnh viễn, không lấy lại được. Gõ tên team để xác nhận.
          <input aria-label="Tên team" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={teamName}
            className="ios-field mt-3 w-full text-left text-black" />
        </span>}
        buttons={<>
          <DialogButton onClick={() => setAskDissolve(false)}>Không</DialogButton>
          <DialogButton strong className={typed.trim() === teamName ? '!bg-red-600 !text-white' : '!bg-red-600 !text-white opacity-30 pointer-events-none'}
            onClick={() => typed.trim() === teamName && !busy && dissolve()}>Giải tán</DialogButton>
        </>} />
    </>
  );
}
