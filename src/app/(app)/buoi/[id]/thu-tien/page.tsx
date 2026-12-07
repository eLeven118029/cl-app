'use client';

import { useState } from 'react';
import PullToRefresh from '@/components/PullToRefresh';
import { useParams, useRouter } from 'next/navigation';
import { Actions, ActionsButton, ActionsGroup, ActionsLabel, Block, Button, List, ListItem, Navbar, Page, Preloader, Progressbar } from 'konsta/react';
import { BackButton } from '@/components/Glass';
import { Avatar, ChoiceButton, Confirm, SectionTitle } from '@/components/Sections';
import QrSheet from '@/components/QrSheet';
import { IconCheck } from '@/components/Icons';
import { canHost, useApp } from '@/lib/app-context';
import { supabase } from '@/lib/supabase';
import { useLoad } from '@/lib/useLoad';
import { fmt, unclaimed } from '@/lib/money';
import { fmtDay, parseK } from '@/lib/format';
import { logAction } from '@/lib/share';
import { ShareSheet } from '@/components/LinkManager';
import { canCollect, loadSession, payeeId, regBalance, regName, regPayments, sessionBank, sortRegs } from '@/lib/session';
import type { PaymentRow, Registration } from '@/lib/types';

/** Host view: who reported a transfer, who still owes, who has paid. The host's own share is not listed. */
export default function Collect() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user, team } = useApp();
  const { data: d, reload, loading } = useLoad(() => loadSession(id), [id]);
  const [menuFor, setMenuFor] = useState<Registration | null>(null);
  const [qrFor, setQrFor] = useState<Registration | null>(null);
  const [partFor, setPartFor] = useState<Registration | null>(null);
  const [part, setPart] = useState('');
  const [rejectAsk, setRejectAsk] = useState<{ p: PaymentRow; r: Registration } | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const back = () => router.push(`/buoi/${id}`);
  if (!d) return <Page><Navbar title="Thu tiền" left={<BackButton onClick={back} />} /><Block className="text-center">{loading ? <Preloader /> : 'Không tìm thấy buổi này.'}</Block></Page>;

  const canManage = canCollect(d, user!.id, team?.role === 'admin');
  const pid = payeeId(d.session);
  const people = sortRegs(d.regs, d.session.host_id, d.cohosts).filter((r) => !pid || r.user_id !== pid);
  const total = (r: Registration) => d.charges.find((c) => c.registration_id === r.id)?.total ?? 0;
  const claimedOf = (r: Registration) => regPayments(d, r.id).filter((p) => p.status === 'claimed');
  const rest = (r: Registration) => unclaimed(total(r), regPayments(d, r.id));
  const waiting = people.filter((r) => claimedOf(r).length > 0);
  const unpaid = people.filter((r) => rest(r) !== 0);
  const done = people.filter((r) => !claimedOf(r).length && regBalance(d, r.id) === 0);
  // Everyone pays the same unless some people covered the court or shuttles.
  const totals = d.charges.map((c) => c.total);
  const per = totals[0] ?? 0;
  const same = !totals.length || Math.min(...totals) === Math.max(...totals);
  const others = people.map(total); // the host's own share is not collected
  const sum = others.reduce((a, b) => a + b, 0);
  const name = (r: Registration) => regName(r, d.members);
  const label = (r: Registration) => (r.user_id === user!.id ? `${name(r)} (bạn)` : name(r));
  const photo = (r: Registration) => (r.user_id ? d.members.find((m) => m.user_id === r.user_id)?.profiles.avatar_url : null);
  const avatar = (r: Registration) => <Avatar name={name(r)} guest={!r.user_id} src={photo(r)} />;
  const log = (action: string, r: Registration, amount: number) =>
    logAction(d.session.team_id, d.session.id, action, { name: name(r), amount });
  const sBank = sessionBank(d);
  const bank = { bin: sBank.bin, acc: sBank.acc, holder: sBank.holder, hostName: sBank.receiverName };

  const confirm = async (p: PaymentRow, r: Registration) => {
    await supabase.from('payments').update({ status: 'confirmed', confirmed_by: user!.id }).eq('id', p.id);
    await log('confirm_paid', r, p.amount);
    reload();
  };
  // Kept as "rejected" (not deleted), so the payer sees that the host has not found the money yet.
  const reject = async (p: PaymentRow, r: Registration) => {
    await supabase.from('payments').update({ status: 'rejected', confirmed_by: user!.id }).eq('id', p.id);
    await log('reject_claim', r, p.amount);
    reload();
  };
  const received = async (r: Registration, amount: number, method: 'cash' | 'transfer', action = 'cash_received') => {
    const refund = amount < 0;
    await supabase.from('payments').insert({
      session_id: d.session.id, registration_id: r.id, amount: Math.abs(amount), kind: refund ? 'refund' : 'pay',
      method, status: 'confirmed', confirmed_by: user!.id,
    });
    await log(refund ? 'refunded' : action, r, Math.abs(amount));
    reload();
  };
  const lines = unpaid.filter((r) => rest(r) > 0).map((r) => `- ${name(r)}: ${fmt(rest(r))}`).join('\n');
  const remindText = `${d.session.title} · ${fmtDay(d.session.play_date)}\n${same ? `Mỗi người ${fmt(per)}. ` : ''}Còn chưa trả:\n${lines}\nBấm vào tên mình trong link để quét QR trả:`;
  const remind = () => setShareOpen(true);
  const menuRest = menuFor ? rest(menuFor) : 0;

  return (
    <Page className="pb-28">
      <PullToRefresh onRefresh={reload} />
      <Navbar title="Thu tiền" left={<BackButton onClick={back} />} />

      <Block strong inset className="!mt-2 !mb-0">
        <p className="text-[15px] text-black/60 dark:text-white/60">{d.session.title} · {fmtDay(d.session.play_date)}</p>
        {sBank.isOther && (
          <p className="inline-flex mt-1.5 mb-1 px-2.5 py-0.5 rounded-full bg-black/[0.06] text-[13px] font-medium text-black/75 tabular">
            Tiền về {sBank.receiverName ? `TK ${sBank.receiverName}` : 'TK khác'}{sBank.tag ? ` · ${sBank.tag}` : ''}
          </p>
        )}
        {same ? <p className="text-[34px] leading-tight font-bold tabular">{fmt(per)}<span className="text-[17px] font-normal text-black/60 dark:text-white/60">/người</span></p>
          : <><p className="text-[34px] leading-tight font-bold tabular"><span className="text-[17px] font-normal text-black/60 dark:text-white/60">Cần thu </span>{fmt(sum)}</p>
            <p className="text-[15px] text-black/60 dark:text-white/60 tabular">Có người bao: từ {fmt(Math.min(...totals))} đến {fmt(Math.max(...totals))}/người</p></>}
        <Progressbar className="mt-3" progress={done.length / Math.max(people.length, 1)} />
        <p className="mt-1.5 text-[15px] font-medium tabular">{done.length}/{people.length} người đã trả</p>
        {unpaid.some((r) => rest(r) > 0) && <Button large rounded tonal className="mt-3" onClick={remind}>Nhắc trả tiền</Button>}
      </Block>

      {waiting.length > 0 && (
        <>
          <SectionTitle count={waiting.length}>Chờ xác nhận</SectionTitle>
          <List strong inset dividers className="!mt-0">
            {waiting.map((r) => claimedOf(r).map((p) => (
              <ListItem key={p.id} media={avatar(r)} mediaClassName="self-start" strongTitle={false} title={name(r)}
                subtitle={<span className="text-black/60 dark:text-white/60 tabular">Báo đã chuyển {fmt(p.amount)}{p.kind === 'prepay' ? ' (trả trước)' : ''}</span>}
                innerChildren={canManage && (
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <ChoiceButton onClick={() => setRejectAsk({ p, r })}>Chưa nhận</ChoiceButton>
                    <ChoiceButton on onClick={() => confirm(p, r)}>Đã nhận</ChoiceButton>
                  </div>
                )} />
            )))}
          </List>
        </>
      )}

      {unpaid.length > 0 && (
        <>
          <SectionTitle count={unpaid.length}>Chưa trả</SectionTitle>
          <List strong inset dividers className="!mt-0">
            {unpaid.map((r) => {
              const left = rest(r);
              return (
                <ListItem key={r.id} link={canManage} onClick={canManage ? () => setMenuFor(r) : undefined} media={avatar(r)} title={label(r)} strongTitle={false}
                  after={<span className={`tabular ${left > 0 ? 'font-semibold text-black dark:text-white/92' : 'text-amber-800 dark:text-amber-400'}`}>{left > 0 ? fmt(left) : `Trả lại ${fmt(-left)}`}</span>} />
              );
            })}
          </List>
        </>
      )}

      {done.length > 0 && (
        <>
          <SectionTitle count={done.length}>Đã trả</SectionTitle>
          <List strong inset dividers className="!mt-0">
            {done.map((r) => <ListItem key={r.id} media={avatar(r)} title={label(r)} strongTitle={false} after={<IconCheck className="w-5 h-5 text-primary" />} />)}
          </List>
        </>
      )}
      {unpaid.length === 0 && waiting.length === 0 && <p className="mt-6 text-center text-[17px] font-semibold text-primary">Đã thu đủ tiền buổi này</p>}

      <Actions opened={!!menuFor} onBackdropClick={() => setMenuFor(null)}>
        <ActionsGroup>
          <ActionsLabel>{menuFor ? name(menuFor) : ''}</ActionsLabel>
          {menuRest > 0 && <ActionsButton onClick={() => { setQrFor(menuFor); setMenuFor(null); }}>Hiện mã QR để quét</ActionsButton>}
          <ActionsButton bold onClick={() => { const r = menuFor!; setMenuFor(null); received(r, menuRest, 'cash'); }}>
            {menuRest > 0 ? `Đã nhận tiền mặt ${fmt(menuRest)}` : `Đã trả lại ${fmt(-menuRest)}`}
          </ActionsButton>
          {menuRest > 0 && <ActionsButton onClick={() => { setPartFor(menuFor); setPart(''); setMenuFor(null); }}>Nhận tiền mặt một phần…</ActionsButton>}
        </ActionsGroup>
        <ActionsGroup><ActionsButton onClick={() => setMenuFor(null)}>Hủy</ActionsButton></ActionsGroup>
      </Actions>

      {qrFor && (
        <QrSheet opened onClose={() => setQrFor(null)} amount={rest(qrFor)} bank={bank} payer={name(qrFor)}
          note={`${name(qrFor)} ${d.session.title}`} claimLabel="Đã nhận tiền"
          onClaim={async () => { const r = qrFor; setQrFor(null); await received(r, rest(r), 'transfer', 'confirm_paid'); }} />
      )}

      <Confirm opened={!!partFor} onClose={() => setPartFor(null)} title={`Tiền mặt của ${partFor ? name(partFor) : ''}`} cancelLabel="Hủy" confirmLabel="Lưu"
        text={<span className="flex items-center justify-center gap-2 mt-2">
          <input inputMode="numeric" autoFocus aria-label="Số tiền đã nhận, nghìn đồng" placeholder="50" value={part}
            onChange={(e) => setPart(e.target.value.replace(/\D/g, ''))} className="ios-field w-24 text-right tabular" />
          <span>nghìn</span>
        </span>}
        onConfirm={() => { const amt = Math.min(parseK(part), partFor ? rest(partFor) : 0); if (partFor && amt > 0) received(partFor, amt, 'cash', 'cash_partial'); }} />

      <Confirm opened={!!rejectAsk} onClose={() => setRejectAsk(null)} danger confirmLabel="Chưa nhận"
        title={`Chưa nhận được tiền từ ${rejectAsk ? name(rejectAsk.r) : ''}?`}
        text={rejectAsk ? `Khoản ${fmt(rejectAsk.p.amount)} sẽ hiện "host chưa thấy tiền" để người đó kiểm tra và báo lại.` : ''}
        onConfirm={() => { if (rejectAsk) reject(rejectAsk.p, rejectAsk.r); }} />
      <ShareSheet opened={shareOpen} onClose={() => setShareOpen(false)} kind="b" target={d.session.id} mainToken={d.session.public_token}
        title={d.session.title} text={remindText} canInvite={canHost(team?.role)} onChanged={reload} />
    </Page>
  );
}
