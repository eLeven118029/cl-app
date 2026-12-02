'use client';

import { useParams, useRouter } from 'next/navigation';
import { Block, BlockTitle, Button, List, ListItem, Navbar, Page, Preloader } from 'konsta/react';
import { BackButton } from '@/components/Glass';
import { useApp } from '@/lib/app-context';
import { supabase } from '@/lib/supabase';
import { useLoad } from '@/lib/useLoad';
import { fmt } from '@/lib/money';
import { fmtDate } from '@/lib/format';
import { logAction, shareLink } from '@/lib/share';
import { loadSession, manages, regBalance, regName, regPayments, sortRegs } from '@/lib/session';
import type { PaymentRow, Registration } from '@/lib/types';

/** Host view: who claimed a transfer, who hasn't paid, who is done. */
export default function Collect() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user, team } = useApp();
  const { data: d, reload } = useLoad(() => loadSession(id), [id]);
  if (!d) return <Page><Navbar title="Thu tiền" /><Block className="text-center"><Preloader /></Block></Page>;

  const canManage = manages(d, user!.id, team?.role === 'admin');
  const regs = sortRegs(d.regs);
  const claimedOf = (r: Registration) => regPayments(d, r.id).filter((p) => p.status === 'claimed');
  const waiting = regs.filter((r) => claimedOf(r).length > 0);
  const unpaid = regs.filter((r) => !claimedOf(r).length && regBalance(d, r.id) !== 0);
  const done = regs.filter((r) => !claimedOf(r).length && regBalance(d, r.id) === 0);
  const per = d.charges[0]?.total ?? 0;
  const log = (action: string, r: Registration, amount: number) =>
    logAction(d.session.team_id, d.session.id, action, { name: regName(r, d.members), amount });

  const confirm = async (p: PaymentRow, r: Registration) => {
    await supabase.from('payments').update({ status: 'confirmed', confirmed_by: user!.id }).eq('id', p.id);
    await log('confirm_paid', r, p.amount);
    reload();
  };
  const reject = async (p: PaymentRow, r: Registration) => {
    await supabase.from('payments').delete().eq('id', p.id);
    await log('reject_claim', r, p.amount);
    reload();
  };
  const cash = async (r: Registration) => {
    const bal = regBalance(d, r.id);
    await supabase.from('payments').insert({
      session_id: d.session.id, registration_id: r.id, amount: Math.abs(bal), kind: bal > 0 ? 'pay' : 'refund',
      method: 'cash', status: 'confirmed', confirmed_by: user!.id,
    });
    await log(bal > 0 ? 'cash_received' : 'refunded', r, Math.abs(bal));
    reload();
  };
  const shareSummary = () => {
    const lines = regs.map((r) => `- ${regName(r, d.members)}: ${fmt(Math.max(regBalance(d, r.id), 0))}`).join('\n');
    shareLink(d.session.title, `${d.session.title} · ${fmtDate(d.session.play_date)}\nMỗi người ${fmt(per)}\n${lines}\nVào link để quét QR trả:`, `${location.origin}/b/${d.session.public_token}`);
  };

  return (
    <Page>
      <Navbar title="Thu tiền" left={<BackButton onClick={() => router.push(`/buoi/${id}`)} />} />
      <Block strong inset className="space-y-1">
        <p className="text-lg font-semibold tabular">{fmt(per)}/người · {d.regs.length} người</p>
        <p className="text-sm opacity-70">{done.length}/{d.regs.length} người đã xong</p>
        <Button rounded outline className="mt-2" onClick={shareSummary}>Gửi bảng tiền vào Zalo</Button>
      </Block>

      {waiting.length > 0 && <BlockTitle>Chờ xác nhận ({waiting.length})</BlockTitle>}
      <List strong inset dividers>
        {waiting.map((r) => claimedOf(r).map((p) => (
          <ListItem key={p.id} title={regName(r, d.members)} subtitle={`Báo đã chuyển ${fmt(p.amount)}${p.kind === 'prepay' ? ' (trả trước)' : ''}`}
            after={canManage ? (
              <span className="flex gap-3">
                <button className="text-sm opacity-70" onClick={() => reject(p, r)}>Chưa nhận</button>
                <button className="text-sm text-primary font-semibold" onClick={() => confirm(p, r)}>Đã nhận</button>
              </span>
            ) : undefined} />
        )))}
      </List>

      {unpaid.length > 0 && <BlockTitle>Chưa xong ({unpaid.length})</BlockTitle>}
      <List strong inset dividers>
        {unpaid.map((r) => {
          const bal = regBalance(d, r.id);
          return (
            <ListItem key={r.id} title={regName(r, d.members)}
              subtitle={bal > 0 ? `Còn ${fmt(bal)}` : `Host cần trả lại ${fmt(-bal)}`}
              after={canManage ? <button className="text-sm text-primary" onClick={() => cash(r)}>{bal > 0 ? 'Đã nhận tiền mặt' : 'Đã trả lại'}</button> : undefined} />
          );
        })}
      </List>

      {done.length > 0 && <BlockTitle>Đã xong ({done.length})</BlockTitle>}
      <List strong inset dividers>
        {done.map((r) => <ListItem key={r.id} title={regName(r, d.members)} after={<span className="text-xs text-green-700">Đã trả</span>} />)}
      </List>
      {unpaid.length === 0 && waiting.length === 0 && <Block className="text-center font-medium text-green-700">Đã thu đủ tiền buổi này</Block>}
    </Page>
  );
}
