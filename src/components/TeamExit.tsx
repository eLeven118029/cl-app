'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Dialog, DialogButton, List, ListButton, ListInput, ListItem } from 'konsta/react';
import { useApp } from '@/lib/app-context';
import { supabase } from '@/lib/supabase';
import { teamOpenMoney, type OpenMoney } from '@/lib/debts';
import { fmt } from '@/lib/money';
import { fmtDay } from '@/lib/format';
import type { Member } from '@/lib/types';
import { AppSheet, Avatar, Confirm, Footnote, TopLayer } from './Sections';

const RED = { textIos: 'text-red-600 dark:text-red-400', textMaterial: 'text-red-600 dark:text-red-400' };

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
    const mine = open.filter((s) => s.host_id === me || s.payee_id === me).map((s) => `${when(s)}: ${s.owers.length} người`);
    if (mine.length) return setNotice({ title: 'Chưa rời được team', text: <>Bạn đang thu tiền các buổi còn chưa thu đủ. Thu xong thì rời được.{listOf(mine)}</> });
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

  function startDissolve() {
    setTyped('');
    setAskDissolve(true);
  }

  const dissolve = async () => {
    setBusy(true);
    // Photos (team photo, shuttle photos) live under <team_id>/ and the delete rights need the team: remove them first.
    const { data: files } = await supabase.storage.from('shuttles').list(teamId, { limit: 1000 });
    if (files?.length) await supabase.storage.from('shuttles').remove(files.map((f) => `${teamId}/${f.name}`));
    const { error } = await supabase.from('teams').delete().eq('id', teamId);
    if (error) { setBusy(false); setAskDissolve(false); return setNotice({ title: 'Không giải tán được', text: 'Thử lại sau nhé.' }); }
    await done();
  };

  const teamName = team!.name;
  return (
    <>
      <List strong inset dividers>
        <ListButton onClick={() => !busy && startLeave()} colors={RED}>Rời team</ListButton>
        {team!.role === 'admin' && <ListButton onClick={startDissolve} colors={RED}>Giải tán team</ListButton>}
      </List>
      {team!.role === 'admin' && <Footnote>Giải tán xóa vĩnh viễn mọi dữ liệu của team, kể cả các khoản nợ chưa trả.</Footnote>}

      <TopLayer>
      <Dialog opened={!!notice} onBackdropClick={() => setNotice(null)} title={notice?.title} content={notice?.text}
        buttons={<>
          <DialogButton strong={!notice?.action} onClick={() => setNotice(null)}>{notice?.action ? 'Không' : 'Đã hiểu'}</DialogButton>
          {notice?.action && <DialogButton strong className="!bg-red-600 !text-white" onClick={() => { const a = notice.action!; setNotice(null); a.run(); }}>{notice.action.label}</DialogButton>}
        </>} />
      </TopLayer>

      <Confirm opened={askLeave} onClose={() => setAskLeave(false)} danger title={`Rời ${teamName}?`} confirmLabel="Rời team"
        text="Bạn không xem được buổi của team nữa. Muốn vào lại cần link mời mới." onConfirm={leave} />

      <AppSheet opened={pickAdmin} onClose={() => setPickAdmin(false)} title="Chọn quản trị mới">
        <p className="px-8 pt-2 pb-1 text-[15px] text-black/60 dark:text-white/60">Bạn là quản trị duy nhất. Chọn người thay bạn trước khi rời.</p>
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

      <TopLayer>
      <Dialog opened={askDissolve} onBackdropClick={() => setAskDissolve(false)} title={`Giải tán ${teamName}?`}
        content={<div>
          Mọi buổi, tiền (kể cả nợ chưa trả), vote, sân và cầu của team bị xóa vĩnh viễn, không lấy lại được. Gõ tên team để xác nhận.
          <label htmlFor="dissolve-name" className="sr-only">Tên team</label>
          <List strong inset colors={{ strongBgIos: 'bg-black/[0.06]', strongBgMaterial: 'bg-black/[0.06]' }} className="!mx-0 !mt-3 !mb-0 text-left">
            <ListInput inputId="dissolve-name" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={teamName} inputClassName="text-black dark:text-white/92" />
          </List>
        </div>}
        buttons={<>
          <DialogButton onClick={() => setAskDissolve(false)}>Không</DialogButton>
          <DialogButton strong className={typed.trim() === teamName ? '!bg-red-600 !text-white' : '!bg-red-600 !text-white opacity-30 pointer-events-none'}
            onClick={() => typed.trim() === teamName && !busy && dissolve()}>Giải tán</DialogButton>
        </>} />
      </TopLayer>
    </>
  );
}
