'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Block, Button, List, ListInput, ListItem, Page, Preloader } from 'konsta/react';
import { Avatar, Footnote, SectionTitle } from '@/components/Sections';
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
      {/* No account here: a plain large title instead of a navbar with buttons */}
      <div className="px-4 pt-[calc(env(safe-area-inset-top)+20px)] pb-2">
        <p className="text-[15px] text-black/50">{p.team_name}</p>
        <h1 className="text-[34px] leading-tight font-bold tracking-tight">{s.title}</h1>
        <div className="mt-1 flex items-center gap-2"><span className="text-[17px] text-black/50">{fmtDate(s.play_date)}</span><StatusChip status={s.status} /></div>
      </div>

      <List strong inset dividers>
        <ListItem title="Địa điểm" link={!!p.venue} onClick={p.venue ? () => window.open(mapsLink(p.venue!), '_blank') : undefined}
          after={p.venue
            ? <span className="flex items-center gap-1 text-primary"><IconMap className="w-4 h-4" />{p.venue.name}</span>
            : <span className="text-black/40">Chưa chốt</span>} />
        <ListItem title="Host" after={<span className="text-black/50">{p.host.name}</span>} />
        {p.courts.map((c) => (
          <ListItem key={c.id} title={c.label} subtitle={`${toHHMM(c.start_min)}–${toHHMM(c.end_min)}`}
            after={<span className="tabular text-black/70">{fmt(c.actual_price ?? c.est_price)}</span>} />
        ))}
      </List>
      {est > 0 && s.status !== 'closed' && <Footnote>Tạm tính tiền sân khoảng {fmt(est)}/người. Tiền cầu tính khi chốt buổi.</Footnote>}

      {mine && (
        <div className="mx-4 mt-4 rounded-2xl bg-white p-4 space-y-1">
          <p className="text-[15px] text-black/50">Bạn đã đăng ký là</p>
          <p className="text-[20px] font-semibold">{mine.name}</p>
          {s.status === 'closed' && myBal > 0 && <p className="pt-2 text-[34px] leading-tight font-bold tabular">{fmt(myBal)}</p>}
          {s.status === 'closed' && myBal === 0 && <p className="pt-1 font-semibold text-green-700">Bạn đã trả đủ</p>}
          {claimed && <p className="text-[15px] text-amber-600">Đã báo chuyển, chờ host xác nhận</p>}
          {s.status === 'locked' && <p className="text-[13px] text-black/45">Danh sách đã chốt. Bạn vẫn chia tiền dù vắng.</p>}
          {!claimed && qrAmount > 0 && !(s.status !== 'closed' && myPays.length) && (
            <Button large rounded className="!mt-3" tonal={s.status !== 'closed'} onClick={() => setQr(true)}>
              {s.status === 'closed' ? 'Mở mã QR để trả' : `Trả trước tiền sân ~${fmt(est)}`}
            </Button>
          )}
        </div>
      )}

      <SectionTitle action={<span className="text-[17px] text-black/40 tabular">{p.regs.length} người</span>}>Đã đăng ký</SectionTitle>
      <List strong inset dividers className="!mt-0">
        {regs.map((r) => (
          <ListItem key={r.id} media={<Avatar name={r.name} guest={r.is_guest} />} title={r.name}
            subtitle={r.is_guest ? `${r.device_label ?? 'Khách'} · ${fmtTime(r.created_at)}` : undefined}
            after={r.id === myRegId ? <span className="text-[15px] text-primary font-semibold">Bạn</span> : undefined} />
        ))}
      </List>

      {!mine && s.status === 'open' && (
        <>
          <SectionTitle>Đăng ký chơi</SectionTitle>
          <Footnote>Xem danh sách ở trên trước nhé. Có tên mình rồi thì không cần đăng ký lại.</Footnote>
          <List strongIos insetIos className="!mt-0">
            <ListInput label="Họ và tên" placeholder="Nguyễn Văn Tuấn" value={name} onChange={(e) => { setName(e.target.value); setErr(''); }} />
          </List>
          <Block><Button large rounded disabled={busy} onClick={register}>Đăng ký</Button></Block>
        </>
      )}
      {!mine && s.status !== 'open' && (
        <p className="mt-6 px-8 text-center text-[15px] text-black/50">{s.status === 'cancelled' ? 'Buổi này đã hủy.' : 'Danh sách đã chốt, nhờ host thêm bạn nhé.'}</p>
      )}
      {mine && s.status === 'open' && (
        <div className="mx-4 mt-8 rounded-xl bg-white overflow-hidden">
          <button type="button" onClick={cancel} className="w-full py-3 text-[17px] text-red-600 active:bg-black/5">Hủy đăng ký</button>
        </div>
      )}
      {err && <p className="mt-3 px-8 text-red-600 text-[15px] text-center">{err}</p>}

      {mine && (
        <QrSheet opened={qr} onClose={() => setQr(false)} amount={qrAmount} note={`${mine.name} ${s.title}`}
          bank={{ bin: p.host.bank_bin, acc: p.host.bank_acc, holder: p.host.bank_holder, hostName: p.host.name }}
          onClaim={() => claim(qrAmount, s.status === 'closed' ? 'pay' : 'prepay')} />
      )}
    </Page>
  );
}
