'use client';

import { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Actions, ActionsButton, ActionsGroup, ActionsLabel, Block, Button, List, ListItem, Navbar, Page, Preloader } from 'konsta/react';
import { BackButton } from '@/components/Glass';
import { Avatar, SectionTitle } from '@/components/Sections';
import { IconCheck } from '@/components/Icons';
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
  const [cashFor, setCashFor] = useState<Registration | null>(null);
  if (!d) return <Page><Navbar title="Thu tiền" /><Block className="text-center"><Preloader /></Block></Page>;

  const canManage = manages(d, user!.id, team?.role === 'admin');
  const regs = sortRegs(d.regs);
  const claimedOf = (r: Registration) => regPayments(d, r.id).filter((p) => p.status === 'claimed');
  const waiting = regs.filter((r) => claimedOf(r).length > 0);
  const unpaid = regs.filter((r) => !claimedOf(r).length && regBalance(d, r.id) !== 0);
  const done = regs.filter((r) => !claimedOf(r).length && regBalance(d, r.id) === 0);
  const per = d.charges[0]?.total ?? 0;
  const name = (r: Registration) => regName(r, d.members);
  const log = (action: string, r: Registration, amount: number) =>
    logAction(d.session.team_id, d.session.id, action, { name: name(r), amount });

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
    const lines = regs.map((r) => `- ${name(r)}: ${fmt(Math.max(regBalance(d, r.id), 0))}`).join('\n');
    shareLink(d.session.title, `${d.session.title} · ${fmtDate(d.session.play_date)}\nMỗi người ${fmt(per)}\n${lines}\nVào link để quét QR trả:`, `${location.origin}/b/${d.session.public_token}`);
  };
  const avatar = (r: Registration) => <Avatar name={name(r)} guest={!r.user_id} />;
  const cashBal = cashFor ? regBalance(d, cashFor.id) : 0;

  return (
    <Page className="pb-28">
      <Navbar title="Thu tiền" left={<BackButton onClick={() => router.push(`/buoi/${id}`)} />} />

      <div className="mx-4 mt-2 rounded-2xl bg-white p-4">
        <p className="text-[15px] text-black/50">{d.session.title} · {fmtDate(d.session.play_date)}</p>
        <p className="text-[34px] leading-tight font-bold tabular">{fmt(per)}<span className="text-[17px] font-normal text-black/50">/người</span></p>
        <div className="mt-3 h-2 rounded-full bg-black/6 overflow-hidden">
          <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${(done.length / Math.max(d.regs.length, 1)) * 100}%` }} />
        </div>
        <p className="mt-1.5 text-[13px] text-black/50 tabular">{done.length}/{d.regs.length} người đã xong</p>
        <Button large rounded tonal className="mt-3" onClick={shareSummary}>Gửi bảng tiền vào Zalo</Button>
      </div>

      {waiting.length > 0 && (
        <>
          <SectionTitle action={<span className="text-[17px] text-black/40">{waiting.length}</span>}>Chờ xác nhận</SectionTitle>
          <List strong inset dividers className="!mt-0">
            {waiting.map((r) => claimedOf(r).map((p) => (
              <ListItem key={p.id} media={avatar(r)} title={name(r)}
                subtitle={`Báo đã chuyển ${fmt(p.amount)}${p.kind === 'prepay' ? ' (trả trước)' : ''}`}
                after={canManage ? (
                  <span className="flex gap-2">
                    <button type="button" className="h-8 px-3 rounded-full bg-black/6 text-[15px] text-black/70" onClick={() => reject(p, r)}>Chưa nhận</button>
                    <button type="button" className="h-8 px-3 rounded-full bg-primary text-[15px] font-semibold text-white" onClick={() => confirm(p, r)}>Đã nhận</button>
                  </span>
                ) : undefined} />
            )))}
          </List>
        </>
      )}

      {unpaid.length > 0 && (
        <>
          <SectionTitle action={<span className="text-[17px] text-black/40">{unpaid.length}</span>}>Chưa xong</SectionTitle>
          <List strong inset dividers className="!mt-0">
            {unpaid.map((r) => {
              const bal = regBalance(d, r.id);
              return (
                <ListItem key={r.id} link={canManage} onClick={canManage ? () => setCashFor(r) : undefined} media={avatar(r)} title={name(r)}
                  after={<span className={`tabular ${bal > 0 ? 'text-black/60' : 'text-amber-600'}`}>{bal > 0 ? fmt(bal) : `Trả lại ${fmt(-bal)}`}</span>} />
              );
            })}
          </List>
        </>
      )}

      {done.length > 0 && (
        <>
          <SectionTitle action={<span className="text-[17px] text-black/40">{done.length}</span>}>Đã xong</SectionTitle>
          <List strong inset dividers className="!mt-0">
            {done.map((r) => <ListItem key={r.id} media={avatar(r)} title={name(r)} after={<IconCheck className="w-5 h-5 text-green-600" />} />)}
          </List>
        </>
      )}
      {unpaid.length === 0 && waiting.length === 0 && <p className="mt-6 text-center text-[17px] font-semibold text-green-700">Đã thu đủ tiền buổi này</p>}

      <Actions opened={!!cashFor} onBackdropClick={() => setCashFor(null)}>
        <ActionsGroup>
          <ActionsLabel>{cashFor ? name(cashFor) : ''}</ActionsLabel>
          <ActionsButton bold onClick={() => { const r = cashFor!; setCashFor(null); cash(r); }}>
            {cashBal > 0 ? `Đã nhận tiền mặt ${fmt(cashBal)}` : `Đã trả lại ${fmt(-cashBal)}`}
          </ActionsButton>
        </ActionsGroup>
        <ActionsGroup><ActionsButton onClick={() => setCashFor(null)}>Hủy</ActionsButton></ActionsGroup>
      </Actions>
    </Page>
  );
}
