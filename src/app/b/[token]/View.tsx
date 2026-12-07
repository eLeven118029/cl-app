'use client';

import { useCallback, useEffect, useState } from 'react';
import PullToRefresh from '@/components/PullToRefresh';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { Block, Button, List, ListInput, ListItem, Page, Preloader } from 'konsta/react';
import { AppSheet, GoogleNote, Avatar, Confirm, DangerRow, FieldError, Footnote, SectionTitle } from '@/components/Sections';
import { supabase, errorText } from '@/lib/supabase';
import { useApp } from '@/lib/app-context';
import { balance, courtEstimate, fmt, unclaimed, type Payment } from '@/lib/money';
import { cancelRule, fmtTime, fmtWhen, sessionTime, toHHMM } from '@/lib/format';
import { nameTakenMsg, sameName } from '@/lib/names';
import { deviceLabel, guestDeviceId, isInAppBrowser } from '@/lib/device';
import { mapsLink } from '@/lib/venue';
import { bankTag } from '@/lib/vietqr';
import { transferToText } from '@/lib/session';
import QrSheet from '@/components/QrSheet';
import StatusChip from '@/components/StatusChip';
import { IconMap } from '@/components/Icons';
import type { Status } from '@/lib/types';
import { vnToday } from '@/lib/play';
import { useLinkOpen } from '@/lib/links';
import LinkGone from '@/components/LinkGone';
import InviteCard from '@/components/InviteCard';

type Pub = {
  session: { id: string; team_id: string; title: string; play_date: string; status: Status; start_min: number | null; end_min: number | null; lock_at: string | null };
  team_name: string;
  venue: { name: string; address: string | null; maps_url: string | null } | null;
  host: { name: string; bank_bin: string | null; bank_acc: string | null; bank_holder: string | null; receiver_name?: string | null; is_other?: boolean };
  courts: { id: string; label: string; start_min: number; end_min: number; est_price: number; actual_price: number | null }[];
  regs: { id: string; is_guest: boolean; name: string; device_label: string | null; created_at: string }[];
  charges: { registration_id: string; total: number }[];
  payments: (Payment & { registration_id: string })[];
  me: string | null;
};

/** Public session page for guests: info and list first, sign-up in a sheet from a button pinned at the bottom. */
export default function GuestSession() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const { ready, user, profile, teams } = useApp();
  const [p, setP] = useState<Pub | null | undefined>(undefined);
  const [myRegId, setMyRegId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [nameErr, setNameErr] = useState('');
  const [err, setErr] = useState('');
  const [signUp, setSignUp] = useState(false);
  const [askCancel, setAskCancel] = useState(false);
  const [pick, setPick] = useState<Pub['regs'][number] | null>(null);
  const [qr, setQr] = useState(false);
  const [busy, setBusy] = useState(false);
  // Saved per session, not per link: the same guest may open another link of this session, or a new main link.
  const key = p ? `cl.reg.${p.session.id}` : '';
  const link = useLinkOpen(token);

  const load = useCallback(async () => {
    const { data } = await supabase.rpc('public_session', { p_token: token, p_device: guestDeviceId() });
    const pub = (data as Pub) ?? null;
    setP(pub);
    // This phone's registration: recognised by device on the server, else the one picked or saved here.
    let saved: string | null = null;
    try { if (pub) saved = localStorage.getItem(`cl.reg.${pub.session.id}`) ?? localStorage.getItem(`cl.reg.${token}`); } catch {}
    setMyRegId(pub?.me ?? saved);
  }, [token]);
  useEffect(() => { load(); }, [load]);

  // Team members are sent to the full in-app page.
  useEffect(() => {
    if (ready && user && p && teams.some((t) => t.id === p.session.team_id)) router.replace(`/buoi/${p.session.id}`);
  }, [ready, user, p, teams, router]);

  // Back from Google sign-in started in the sign-up sheet, not in the team: reopen it with their name.
  useEffect(() => {
    if (!ready || !user || !p || !new URLSearchParams(location.search).has('dk')) return;
    history.replaceState(null, '', `/b/${token}`);
    if (!teams.some((t) => t.id === p.session.team_id)) { setName(profile?.display_name ?? ''); setSignUp(true); }
  }, [ready, user, p, teams, profile, token]);

  if (link?.state === 'revoked') return <LinkGone revoked expired={link.expired} />;
  if (p === undefined) return <Page><Block className="text-center mt-24"><Preloader /></Block></Page>;
  if (p === null) return <LinkGone />;

  const s = p.session;
  // Members in sign-up order, then guests oldest first: the same order as in the app.
  const regs = [...p.regs.filter((r) => !r.is_guest), ...p.regs.filter((r) => r.is_guest)];
  const mine = p.regs.find((r) => r.id === myRegId);
  const courtSum = p.courts.reduce((t, c) => t + (c.actual_price ?? c.est_price), 0);
  const est = courtEstimate(courtSum, p.regs.length);
  const myPays = p.payments.filter((x) => x.registration_id === mine?.id);
  const myTotal = mine ? p.charges.find((c) => c.registration_id === mine.id)?.total ?? 0 : 0;
  const closed = s.status === 'closed';
  const myRest = mine && closed ? unclaimed(myTotal, myPays) : 0;
  const myBal = mine && closed ? balance(myTotal, myPays) : 0;
  const claimedSum = myPays.filter((x) => x.status === 'claimed').reduce((t, x) => t + x.amount, 0);
  const last = myPays[myPays.length - 1];
  const rejected = last?.status === 'rejected' ? last : null;
  const lockPassed = !!s.lock_at && new Date(s.lock_at) < new Date();
  const time = sessionTime(s, p.courts);

  const register = async () => {
    if (!name.trim()) return setNameErr('Nhập tên của bạn.');
    if (p.regs.some((r) => sameName(r.name, name))) return setNameErr(nameTakenMsg(name));
    setBusy(true);
    const { data, error } = await supabase.rpc('guest_register', { p_token: token, p_name: name, p_device: guestDeviceId(), p_label: deviceLabel() });
    setBusy(false);
    if (error) return setNameErr(error.message.includes('name_taken') ? nameTakenMsg(name) : errorText(error));
    try { localStorage.setItem(key, data as string); } catch {}
    setSignUp(false);
    await load();
  };
  const cancel = async () => {
    const { error } = await supabase.rpc('guest_cancel', { p_token: token, p_device: guestDeviceId() });
    if (error) return setErr(errorText(error));
    try { localStorage.removeItem(key); } catch {}
    await load();
  };
  const claim = async (amount: number, kind: 'pay') => {
    const { error } = await supabase.rpc('claim_for_reg', { p_token: token, p_reg: mine!.id, p_amount: amount, p_kind: kind });
    if (error) return setErr(errorText(error));
    setQr(false);
    await load();
  };
  // Opened the link in another browser (or the host added you): pick your name to pay.
  const pickMe = (r: Pub['regs'][number]) => {
    try { localStorage.setItem(key, r.id); } catch {}
    setMyRegId(r.id);
    setPick(null);
  };

  const showSignUp = !mine && s.status === 'open';

  return (
    <Page className={showSignUp ? 'pb-[calc(env(safe-area-inset-bottom)+96px)]' : 'pb-[calc(env(safe-area-inset-bottom)+32px)]'}>
      <PullToRefresh onRefresh={load} />
      {/* No account here: a plain large title instead of a navbar with buttons */}
      <div className="px-4 pt-[calc(env(safe-area-inset-top)+20px)] pb-2">
        <p className="text-[15px] text-black/60 dark:text-white/60">{p.team_name}</p>
        <h1 className="text-[34px] leading-tight font-bold tracking-tight">{s.title}</h1>
        <div className="mt-1 flex items-center gap-2 min-w-0">
          <span className="text-[17px] text-black/60 dark:text-white/60 tabular truncate">{fmtWhen(s.play_date, time)}</span>
          <StatusChip status={s.status} />
        </div>
      </div>

      <InviteCard invite={link?.invite} token={token} back={`/b/${token}`} />
      <List strong inset dividers>
        <ListItem title="Địa điểm" link={!!p.venue} chevron={false} onClick={p.venue ? () => window.open(mapsLink(p.venue!), '_blank') : undefined}
          after={p.venue
            ? <span className="flex items-center gap-1 text-primary truncate max-w-[60vw]"><IconMap className="w-4 h-4 shrink-0" /><span className="truncate">{p.venue.name}</span></span>
            : <span className="text-black/60 dark:text-white/60">Chưa chốt</span>} />
        <ListItem title="Host" after={<span className="text-black/60 dark:text-white/60 truncate">{p.host.name}</span>} />
        {p.courts.map((c) => (
          <ListItem key={c.id} strongTitle={false} title={c.label} subtitle={<span className="tabular text-black/60 dark:text-white/60">{toHHMM(c.start_min)}–{toHHMM(c.end_min)}</span>}
            after={<span className="tabular text-black dark:text-white/92">{fmt(c.actual_price ?? c.est_price)}</span>} />
        ))}
      </List>
      {est > 0 && !closed && <Footnote>Tạm tính tiền sân khoảng {fmt(est)}/người.</Footnote>}

      {mine && (
        <Block strong inset className="!mt-4 !mb-0">
          <p className="text-[15px] text-black/60 dark:text-white/60">{closed ? 'Phần của' : 'Bạn đã đăng ký là'}</p>
          <p className="text-[20px] font-semibold">{mine.name}</p>
          {closed && myRest > 0 && (
            <>
              <p className="pt-2 text-[34px] leading-tight font-bold tabular">{fmt(myRest)}</p>
              {p.host.is_other && (
                <p className="mt-1.5 mb-1 text-[13px] font-medium text-black/70 dark:text-white/70">
                  {transferToText({ receiverName: p.host.receiver_name ?? null, tag: bankTag(p.host.bank_bin, p.host.bank_acc) })}
                </p>
              )}
            </>
          )}
          {closed && myBal <= 0 && <p className="pt-1 text-[17px] font-semibold text-primary">{myBal < 0 ? `Host trả lại bạn ${fmt(-myBal)}` : 'Bạn đã trả đủ'}</p>}
          {claimedSum > 0 && <p className="mt-1 text-[15px] text-amber-800 dark:text-amber-400">Đã báo chuyển {fmt(claimedSum)}, chờ host xác nhận</p>}
          {rejected && !claimedSum && <p className="mt-1 text-[15px] text-red-700 dark:text-red-400">Host chưa thấy khoản {fmt(rejected.amount)} bạn báo. Kiểm tra lại rồi báo lại nhé.</p>}
          {s.status === 'locked' && <p className="mt-1 text-[15px] text-black/60 dark:text-white/60">Danh sách đã chốt. Bạn vẫn chia tiền dù vắng.</p>}
          {s.status === 'open' && <p className="mt-1 text-[13px] text-black/60 dark:text-white/60">{lockPassed ? 'Đã qua hạn hủy. Bạn vẫn chia tiền dù vắng.' : cancelRule(s.lock_at)}</p>}
          {closed && myRest > 0 && (
            <div className="mt-3 space-y-2">
              <Button large rounded onClick={() => setQr(true)}>Mở mã QR để trả {fmt(myRest)}</Button>
              <Button large rounded tonal onClick={() => claim(myRest, 'pay')}>Tôi đã chuyển khoản</Button>
            </div>
          )}
          {closed && !p.me && (
            <Button clear inline rounded onClick={() => { try { localStorage.removeItem(key); } catch {} setMyRegId(null); }}
              className="mt-2 -ms-2 !h-11 px-2 !font-normal">Không phải bạn? Chọn lại tên</Button>
          )}
        </Block>
      )}

      <SectionTitle count={p.regs.length}>Danh sách</SectionTitle>
      {closed && !mine && <Footnote under="title">Chạm vào tên bạn để xem số tiền và trả.</Footnote>}
      <List strong inset dividers className="!mt-0">
        {regs.map((r) => (
          <ListItem key={r.id} strongTitle={false} media={<Avatar name={r.name} guest={r.is_guest} />} title={r.name}
            link={closed && !mine} chevron={false} onClick={closed && !mine ? () => setPick(r) : undefined}
            subtitle={r.is_guest ? <span className="text-black/60 dark:text-white/60">Khách · {fmtTime(r.created_at)}</span> : undefined}
            after={r.id === myRegId ? <span className="text-[15px] text-primary font-semibold">Bạn</span> : undefined} />
        ))}
      </List>

      {s.status !== 'cancelled' && s.play_date === vnToday() && (
        <Block className="!mt-4"><Button large rounded tonal component={Link} href={`/san/${token}`}>Xem sân đấu</Button></Block>
      )}
      {!mine && s.status === 'locked' && (
        <p className="mt-6 px-8 text-center text-[15px] text-black/60 dark:text-white/60">Danh sách đã chốt. Muốn chơi thì nhắn host {p.host.name} thêm bạn vào.</p>
      )}
      {s.status === 'cancelled' && <p className="mt-6 px-8 text-center text-[15px] text-black/60 dark:text-white/60">Buổi này đã hủy.</p>}
      {mine && s.status === 'open' && !lockPassed && <DangerRow onClick={() => setAskCancel(true)}>Hủy đăng ký</DangerRow>}
      {err && <p role="alert" className="mt-3 px-8 text-red-600 dark:text-red-400 text-[15px] text-center">{err}</p>}

      {showSignUp && (
        <div className="fixed left-4 right-4 bottom-[calc(env(safe-area-inset-bottom)+12px)] z-20">
          <Button large rounded onClick={() => setSignUp(true)}>Đăng ký chơi</Button>
        </div>
      )}

      <AppSheet opened={signUp} onClose={() => setSignUp(false)} title="Đăng ký chơi">
        <List strong inset>
          <ListInput label="Tên của bạn" placeholder="VD: Tuấn" value={name} autoFocus onChange={(e) => { setName(e.target.value); setNameErr(''); }} />
        </List>
        <FieldError>{nameErr}</FieldError>
        <Block className="!mt-0 space-y-2">
          <p className="text-[13px] text-center text-black/60 dark:text-white/60">{cancelRule(s.lock_at)}</p>
          <Button large rounded disabled={busy} onClick={register}>Đăng ký</Button>
          {!user && !isInAppBrowser() && (
            <><Button clear rounded component={Link} href={`/login?next=${encodeURIComponent(`/b/${token}?dk=1`)}`}
              className="!h-11 !text-[17px] !font-normal">Tiếp tục với Google</Button><GoogleNote /></>
          )}
        </Block>
      </AppSheet>

      <Confirm opened={askCancel} onClose={() => setAskCancel(false)} danger title="Hủy đăng ký?" confirmLabel="Hủy đăng ký"
        text={`Tên ${mine?.name ?? ''} sẽ bị xóa khỏi danh sách.`} onConfirm={cancel} />
      <Confirm opened={!!pick} onClose={() => setPick(null)} title={`Bạn là ${pick?.name ?? ''}?`} confirmLabel="Đúng, là tôi"
        text="Máy này sẽ nhớ tên bạn để mở mã QR và báo đã chuyển." onConfirm={() => pick && pickMe(pick)} />

      {mine && (
        <QrSheet opened={qr} onClose={() => setQr(false)} amount={myRest} note={`${mine.name} ${s.title}`}
          bank={{ bin: p.host.bank_bin, acc: p.host.bank_acc, holder: p.host.bank_holder, hostName: p.host.is_other ? (p.host.receiver_name ?? null) : p.host.name }}
          onClaim={() => claim(myRest, 'pay')} />
      )}
    </Page>
  );
}
