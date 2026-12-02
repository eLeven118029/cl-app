'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Block, BlockTitle, Button, List, ListInput, ListItem, Navbar, Page, Preloader } from 'konsta/react';
import { supabase, errorText } from '@/lib/supabase';
import { useApp } from '@/lib/app-context';
import { balance, courtEstimate, fmt } from '@/lib/money';
import { fmtDate, fmtTime, isFullName, toHHMM } from '@/lib/format';
import { deviceLabel, guestDeviceId } from '@/lib/device';
import { mapsLink } from '@/lib/venue';
import QrSheet from '@/components/QrSheet';
import StatusChip from '@/components/StatusChip';
import { IconMap } from '@/components/Icons';
import type { Status } from '@/lib/types';

type Pub = {
  session: { id: string; team_id: string; title: string; play_date: string; status: Status };
  team_name: string;
  venue: { name: string; address: string | null; maps_url: string | null } | null;
  host: { name: string; bank_bin: string | null; bank_acc: string | null; bank_holder: string | null };
  courts: { id: string; label: string; start_min: number; end_min: number; est_price: number; actual_price: number | null }[];
  regs: { id: string; is_guest: boolean; name: string; device_label: string | null; created_at: string }[];
  charges: { registration_id: string; total: number }[];
  payments: { registration_id: string; amount: number; kind: 'prepay' | 'pay' | 'refund'; status: 'claimed' | 'confirmed' }[];
};

/** Public session page for guests: full info and list first, then the sign-up box at the bottom. */
export default function GuestSession() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const { ready, user, teams } = useApp();
  const [p, setP] = useState<Pub | null | undefined>(undefined);
  const [myRegId, setMyRegId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [err, setErr] = useState('');
  const [qr, setQr] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data } = await supabase.rpc('public_session', { p_token: token });
    setP((data as Pub) ?? null);
    // Which registration belongs to this phone? Stored locally at sign-up.
    try { setMyRegId(localStorage.getItem(`cl.reg.${token}`)); } catch {}
  }, [token]);
  useEffect(() => { load(); }, [load]);

  // Team members are sent to the full in-app page.
  useEffect(() => {
    if (ready && user && p && teams.some((t) => t.id === p.session.team_id)) router.replace(`/buoi/${p.session.id}`);
  }, [ready, user, p, teams, router]);

  if (p === undefined) return <Page><Block className="text-center mt-24"><Preloader /></Block></Page>;
  if (p === null) return <Page><Block strong inset className="mt-24 text-center">Không tìm thấy buổi này. Có thể buổi đã bị xóa.</Block></Page>;

  const s = p.session;
  const regs = [...p.regs.filter((r) => r.is_guest).reverse(), ...p.regs.filter((r) => !r.is_guest)];
  const mine = p.regs.find((r) => r.id === myRegId);
  const courtSum = p.courts.reduce((t, c) => t + (c.actual_price ?? c.est_price), 0);
  const est = courtEstimate(courtSum, p.regs.length);
  const myPays = p.payments.filter((x) => x.registration_id === mine?.id);
  const myBal = mine && s.status === 'closed' ? balance(p.charges.find((c) => c.registration_id === mine.id)?.total ?? 0, myPays) : 0;
  const claimed = myPays.some((x) => x.status === 'claimed');

  const register = async () => {
    if (!isFullName(name)) return setErr('Nhập đầy đủ họ và tên, ví dụ Nguyễn Văn Tuấn.');
    setBusy(true);
    const { data, error } = await supabase.rpc('guest_register', { p_token: token, p_name: name, p_device: guestDeviceId(), p_label: deviceLabel() });
    setBusy(false);
    if (error) return setErr(errorText(error));
    try { localStorage.setItem(`cl.reg.${token}`, data as string); } catch {}
    await load();
  };
  const cancel = async () => {
    const { error } = await supabase.rpc('guest_cancel', { p_token: token, p_device: guestDeviceId() });
    if (error) return setErr(errorText(error));
    try { localStorage.removeItem(`cl.reg.${token}`); } catch {}
    await load();
  };
  const claim = async (amount: number, kind: 'pay' | 'prepay') => {
    const { error } = await supabase.rpc('guest_claim_paid', { p_token: token, p_device: guestDeviceId(), p_amount: amount, p_kind: kind });
    if (error) return setErr(errorText(error));
    setQr(false);
    await load();
  };
  const qrAmount = s.status === 'closed' ? myBal : est;

  return (
    <Page className="pb-10">
      <Navbar title={s.title} subtitle={p.team_name} />
      <Block strong inset className="space-y-2">
        <div className="flex items-center justify-between"><p className="font-semibold">{fmtDate(s.play_date)}</p><StatusChip status={s.status} /></div>
        <p className="text-sm opacity-70">Host: {p.host.name}</p>
        {p.venue ? (
          <a href={mapsLink(p.venue)} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-primary text-sm"><IconMap className="w-4 h-4" />{p.venue.name}</a>
        ) : <p className="text-sm opacity-70">Chưa chốt sân</p>}
        {p.courts.map((c) => (
          <div key={c.id} className="flex justify-between text-sm tabular"><span>{c.label} · {toHHMM(c.start_min)}–{toHHMM(c.end_min)}</span><span>{fmt(c.actual_price ?? c.est_price)}</span></div>
        ))}
        {est > 0 && s.status !== 'closed' && <p className="text-sm font-medium">Tạm tính tiền sân ~{fmt(est)}/người</p>}
      </Block>

      <BlockTitle>Đã đăng ký ({p.regs.length})</BlockTitle>
      <List strong inset dividers>
        {regs.map((r) => (
          <ListItem key={r.id} title={r.name}
            subtitle={r.is_guest ? `${r.device_label ?? 'Khách'} · ${fmtTime(r.created_at)}` : undefined}
            after={r.id === myRegId ? <span className="text-xs text-primary font-semibold">Bạn</span> : undefined} />
        ))}
      </List>

      <Block className="space-y-3">
        {mine ? (
          <>
            <p className="text-center">Bạn đã đăng ký là <b>{mine.name}</b></p>
            {s.status === 'closed' && myBal > 0 && <p className="text-center text-lg font-semibold">Bạn cần trả {fmt(myBal)}</p>}
            {s.status === 'closed' && myBal === 0 && <p className="text-center font-semibold text-green-700">Bạn đã trả đủ</p>}
            {claimed && <p className="text-center text-sm text-amber-600">Đã báo chuyển, chờ host xác nhận</p>}
            {!claimed && qrAmount > 0 && !(s.status !== 'closed' && myPays.length) && (
              <Button large rounded onClick={() => setQr(true)}>{s.status === 'closed' ? 'Mở mã QR để trả' : `Trả trước tiền sân ~${fmt(est)}`}</Button>
            )}
            {s.status === 'open' && <Button rounded outline onClick={cancel}>Hủy đăng ký</Button>}
            {s.status === 'locked' && <p className="text-center text-sm opacity-70">Danh sách đã chốt, buổi này bạn vẫn chia tiền dù vắng.</p>}
          </>
        ) : s.status === 'open' ? (
          <>
            <p className="text-sm opacity-70">Xem danh sách ở trên trước nhé. Có tên mình rồi thì không cần đăng ký lại.</p>
            <List strongIos insetIos className="!m-0">
              <ListInput label="Họ và tên" placeholder="Nguyễn Văn Tuấn" value={name} onChange={(e) => { setName(e.target.value); setErr(''); }} />
            </List>
            <Button large rounded disabled={busy} onClick={register}>Đăng ký</Button>
          </>
        ) : (
          <p className="text-center opacity-70">{s.status === 'cancelled' ? 'Buổi này đã hủy.' : 'Danh sách đã chốt, nhờ host thêm bạn nhé.'}</p>
        )}
        {err && <p className="text-red-600 text-sm text-center">{err}</p>}
      </Block>

      {mine && (
        <QrSheet opened={qr} onClose={() => setQr(false)} amount={qrAmount} note={`${mine.name} ${s.title}`}
          bank={{ bin: p.host.bank_bin, acc: p.host.bank_acc, holder: p.host.bank_holder, hostName: p.host.name }}
          onClaim={() => claim(qrAmount, s.status === 'closed' ? 'pay' : 'prepay')} />
      )}
    </Page>
  );
}
