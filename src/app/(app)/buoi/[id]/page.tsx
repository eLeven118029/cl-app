'use client';

import { useState } from 'react';
import Link from 'next/link';
import NavListItem from '@/components/NavListItem';
import { useParams, useRouter } from 'next/navigation';
import {
  Block, BlockTitle, Button, Dialog, DialogButton, List, ListInput, ListItem, Navbar, Page, Preloader, Sheet,
} from 'konsta/react';
import { BackButton, GlassButton } from '@/components/Glass';
import { useApp } from '@/lib/app-context';
import { supabase } from '@/lib/supabase';
import { useLoad } from '@/lib/useLoad';
import { fmt } from '@/lib/money';
import { fmtDate, fmtTime, fromHHMM, isFullName, toHHMM } from '@/lib/format';
import { logAction, shareLink } from '@/lib/share';
import { mapsLink } from '@/lib/venue';
import { myLines, type MyLine } from '@/lib/debts';
import {
  courtTotal, estimatePerPerson, loadSession, manages, memberName, regBalance, regName, regPayments, sortRegs, type SessionData,
} from '@/lib/session';
import type { Registration } from '@/lib/types';
import StatusChip from '@/components/StatusChip';
import QrSheet from '@/components/QrSheet';
import CourtsEditor, { draftPrice, toDraft, type CourtDraft } from '@/components/CourtsEditor';
import { IconMap, IconShare } from '@/components/Icons';

export default function SessionDetail() {
  const { id } = useParams<{ id: string }>();
  const { user, team } = useApp();
  const { data: d, reload, loading } = useLoad(() => loadSession(id), [id]);
  if (!d) return <Page><Navbar title="Buổi chơi" /><Block className="text-center">{loading ? <Preloader /> : 'Không tìm thấy buổi này.'}</Block></Page>;
  return <Detail d={d} reload={reload} userId={user!.id} isAdmin={team?.role === 'admin'} />;
}

function Detail({ d, reload, userId, isAdmin }: { d: SessionData; reload: () => Promise<void>; userId: string; isAdmin: boolean }) {
  const router = useRouter();
  const s = d.session;
  const canManage = manages(d, userId, isAdmin);
  const mine = d.regs.find((r) => r.user_id === userId);
  const regs = sortRegs(d.regs);
  const est = estimatePerPerson(d);
  const hostName = memberName(d.members, s.host_id);
  const bank = { bin: d.host.bank_bin, acc: d.host.bank_acc, holder: d.host.bank_holder, hostName };

  const [qr, setQr] = useState<null | { amount: number; kind: 'prepay' | 'pay' }>(null);
  const [confirmLock, setConfirmLock] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [courtsOpen, setCourtsOpen] = useState(false);
  const [rename, setRename] = useState<Registration | null>(null);
  const [debts, setDebts] = useState<MyLine[]>([]);
  const [msg, setMsg] = useState('');
  const act = async (fn: () => Promise<unknown>) => { await fn(); await reload(); };

  const register = () => act(async () => {
    await supabase.from('registrations').insert({ session_id: s.id, user_id: userId, added_by: userId });
    await logAction(s.team_id, s.id, 'register');
    const owed = (await myLines(userId, s.team_id)).filter((l) => l.balance > 0 && !l.claimed);
    setDebts(owed);
  });
  const cancel = () => act(async () => {
    await supabase.from('registrations').delete().eq('id', mine!.id);
    await logAction(s.team_id, s.id, 'cancel');
  });
  const setStatus = (status: 'open' | 'locked' | 'cancelled', action: string) => act(async () => {
    await supabase.from('sessions').update({ status }).eq('id', s.id);
    await logAction(s.team_id, s.id, action);
  });
  const removeReg = (r: Registration) => act(async () => {
    await supabase.from('registrations').delete().eq('id', r.id);
    await logAction(s.team_id, s.id, 'remove_person', { name: regName(r, d.members) });
  });
  const claim = (amount: number, kind: 'prepay' | 'pay') => act(async () => {
    await supabase.from('payments').insert({ session_id: s.id, registration_id: mine!.id, amount, kind, method: 'transfer' });
    await logAction(s.team_id, s.id, 'claim_paid', { amount, kind });
    setQr(null);
  });
  const share = async () => {
    const r = await shareLink(s.title, `${s.title} · ${fmtDate(s.play_date)}. Bấm vào để đăng ký:`, `${location.origin}/b/${s.public_token}`);
    if (r === 'copied') setMsg('Đã copy link, dán vào Zalo nhé.');
  };

  const myBal = mine ? regBalance(d, mine.id) : 0;
  const myPays = mine ? regPayments(d, mine.id) : [];
  const myClaim = myPays.some((p) => p.status === 'claimed');

  return (
    <Page className="pb-24">
      <Navbar title={s.title} left={<BackButton onClick={() => router.push('/buoi')} />}
        right={<GlassButton onClick={share} label="Chia sẻ" className="mr-2 !px-0 w-11"><IconShare /></GlassButton>} />

      <Block strong inset className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <p className="font-semibold">{fmtDate(s.play_date)}</p>
          <StatusChip status={s.status} />
        </div>
        <p className="text-sm opacity-70">Host: {hostName}{d.cohosts.length ? ` · Co-host: ${d.cohosts.map((c) => memberName(d.members, c)).join(', ')}` : ''}</p>
        {d.venue ? (
          <a href={mapsLink(d.venue)} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-primary text-sm">
            <IconMap className="w-4 h-4" /> {d.venue.name}
          </a>
        ) : <p className="text-sm opacity-70">Chưa chốt sân</p>}
        {d.courts.map((c) => (
          <div key={c.id} className="flex justify-between text-sm tabular">
            <span>{c.label} · {toHHMM(c.start_min)}–{toHHMM(c.end_min)}</span><span>{fmt(c.actual_price ?? c.est_price)}</span>
          </div>
        ))}
        {d.courts.length > 0 && s.status !== 'closed' && (
          <p className="text-sm font-medium">Tạm tính tiền sân ~{fmt(est)}/người · {d.regs.length} người</p>
        )}
        {canManage && s.status !== 'closed' && s.status !== 'cancelled' && (
          <Button small clear onClick={() => setCourtsOpen(true)}>{d.courts.length ? 'Sửa sân' : 'Nhập sân đã đặt'}</Button>
        )}
      </Block>

      {/* My money */}
      {mine && s.status === 'closed' && (
        <Block strong inset className="space-y-2">
          {myBal > 0 && <p className="text-lg font-semibold">{myPays.length ? 'Bạn còn thiếu' : 'Bạn cần trả'} {fmt(myBal)}</p>}
          {myBal < 0 && <p className="text-lg font-semibold text-green-700">Host trả lại bạn {fmt(-myBal)}</p>}
          {myBal === 0 && <p className="font-semibold text-green-700">Bạn đã trả đủ</p>}
          {myClaim && <p className="text-sm text-amber-600">Đã báo chuyển, chờ host xác nhận</p>}
          {myBal > 0 && !myClaim && s.host_id !== userId && <Button rounded onClick={() => setQr({ amount: myBal, kind: 'pay' })}>Mở mã QR để trả</Button>}
        </Block>
      )}
      {mine && (s.status === 'open' || s.status === 'locked') && est > 0 && s.host_id !== userId && !myPays.length && (
        <Block><Button outline rounded onClick={() => setQr({ amount: est, kind: 'prepay' })}>Trả trước tiền sân ~{fmt(est)}</Button></Block>
      )}

      <BlockTitle>Danh sách ({d.regs.length})</BlockTitle>
      <List strong inset dividers>
        {regs.map((r) => (
          <ListItem
            key={r.id}
            title={regName(r, d.members)}
            subtitle={r.user_id ? undefined : `${r.is_walkin ? 'Vãng lai' : 'Khách'}${r.device_label ? ' · ' + r.device_label : ''} · ${fmtTime(r.created_at)}`}
            after={
              <span className="flex items-center gap-3">
                {s.status === 'closed' && <PayBadge d={d} r={r} />}
                {isAdmin && <button className="text-primary text-sm" onClick={() => setRename(r)}>Đổi tên</button>}
                {canManage && s.status !== 'closed' && <button className="text-red-600 text-sm" onClick={() => removeReg(r)}>Xóa</button>}
              </span>
            }
          />
        ))}
      </List>

      <Block className="space-y-2">
        {msg && <p className="text-sm text-center">{msg}</p>}
        {s.status === 'open' && !mine && <Button large rounded onClick={register}>Đăng ký</Button>}
        {s.status === 'open' && mine && s.host_id !== userId && <Button large rounded outline onClick={cancel}>Hủy đăng ký</Button>}
        {s.status === 'locked' && mine && <p className="text-sm text-center opacity-70">Danh sách đã chốt, buổi này bạn vẫn chia tiền dù vắng.</p>}

        {canManage && s.status !== 'closed' && s.status !== 'cancelled' && <Button rounded outline onClick={() => setAddOpen(true)}>+ Thêm người</Button>}
        {canManage && s.status === 'open' && <Button large rounded onClick={() => setConfirmLock(true)}>Chốt danh sách</Button>}
        {canManage && s.status === 'locked' && (
          <Button large rounded disabled={!d.courts.length} onClick={() => router.push(`/buoi/${s.id}/chot`)}>
            {d.courts.length ? 'Chốt buổi, tính tiền' : 'Nhập sân trước khi chốt buổi'}
          </Button>
        )}
        {canManage && s.status === 'locked' && <Button clear small onClick={() => setStatus('open', 'reopen_signup')}>Mở lại đăng ký</Button>}
        {canManage && s.status === 'closed' && <Button large rounded component={Link} href={`/buoi/${s.id}/thu-tien`}>Thu tiền</Button>}
        {canManage && s.status === 'closed' && <Button clear small onClick={() => setStatus('locked', 'reopen_session')}>Mở lại buổi để sửa</Button>}
        {canManage && (s.status === 'open' || s.status === 'locked') && <Button clear small className="text-red-600" onClick={() => setConfirmCancel(true)}>Hủy buổi</Button>}
        <Button clear small component={Link} href={`/buoi/${s.id}/nhat-ky`}>Nhật ký thay đổi</Button>
      </Block>

      {qr && mine && (
        <QrSheet opened onClose={() => setQr(null)} amount={qr.amount} bank={bank}
          note={`${memberName(d.members, userId)} ${s.title}`} onClaim={() => claim(qr.amount, qr.kind)} />
      )}

      <Dialog opened={confirmLock} onBackdropClick={() => setConfirmLock(false)} title="Chốt danh sách?"
        content="Sau khi chốt, không ai hủy được nữa. Người đăng ký mà vắng vẫn chia tiền sân và cầu. Bạn vẫn thêm được người đến thêm."
        buttons={<><DialogButton onClick={() => setConfirmLock(false)}>Để sau</DialogButton>
          <DialogButton strong onClick={() => { setConfirmLock(false); setStatus('locked', 'lock'); }}>Chốt</DialogButton></>} />
      <Dialog opened={confirmCancel} onBackdropClick={() => setConfirmCancel(false)} title="Hủy buổi này?"
        content="Không ai phải trả tiền cho buổi bị hủy."
        buttons={<><DialogButton onClick={() => setConfirmCancel(false)}>Không</DialogButton>
          <DialogButton strong onClick={() => { setConfirmCancel(false); setStatus('cancelled', 'cancel_session'); }}>Hủy buổi</DialogButton></>} />

      <AddPersonSheet opened={addOpen} onClose={() => setAddOpen(false)} d={d} onDone={() => { setAddOpen(false); reload(); }} />
      <CourtsSheet opened={courtsOpen} onClose={() => setCourtsOpen(false)} d={d} onDone={() => { setCourtsOpen(false); reload(); }} />
      <RenameSheet reg={rename} d={d} onClose={() => setRename(null)} onDone={() => { setRename(null); reload(); }} />

      <Sheet opened={debts.length > 0} onBackdropClick={() => setDebts([])} className="pb-safe w-full">
        <BlockTitle>Đã đăng ký. Bạn còn khoản chưa trả</BlockTitle>
        <List strong inset dividers>
          {debts.map((l) => (
            <NavListItem key={l.registration_id} href={`/buoi/${l.session.id}`}
              title={l.session.title} after={<span className="font-semibold tabular">{fmt(l.balance)}</span>} />
          ))}
        </List>
        <Block><Button clear onClick={() => setDebts([])}>Để sau</Button></Block>
      </Sheet>
    </Page>
  );
}

function PayBadge({ d, r }: { d: SessionData; r: Registration }) {
  const bal = regBalance(d, r.id);
  const claimed = regPayments(d, r.id).some((p) => p.status === 'claimed');
  if (bal < 0) return <span className="text-xs text-amber-600">Trả lại {fmt(-bal)}</span>;
  if (bal === 0) return <span className="text-xs text-green-700">Đã trả</span>;
  return <span className={`text-xs ${claimed ? 'text-amber-600' : 'opacity-70'}`}>{claimed ? 'Chờ xác nhận' : fmt(bal)}</span>;
}

function AddPersonSheet({ opened, onClose, d, onDone }: { opened: boolean; onClose: () => void; d: SessionData; onDone: () => void }) {
  const { user } = useApp();
  const [name, setName] = useState('');
  const [err, setErr] = useState('');
  const notIn = d.members.filter((m) => !d.regs.some((r) => r.user_id === m.user_id));
  const walkin = d.session.status !== 'open';
  const add = async (row: { user_id?: string; guest_name?: string }) => {
    await supabase.from('registrations').insert({ ...row, session_id: d.session.id, added_by: user!.id, is_walkin: walkin });
    await logAction(d.session.team_id, d.session.id, 'add_person', { name: row.guest_name ?? memberName(d.members, row.user_id ?? null) });
    setName('');
    onDone();
  };
  return (
    <Sheet opened={opened} onBackdropClick={onClose} className="pb-safe w-full max-h-[80vh] overflow-auto">
      <BlockTitle>Thêm khách vãng lai</BlockTitle>
      <List strongIos insetIos>
        <ListInput label="Họ và tên" placeholder="Nguyễn Văn Tuấn" value={name} onChange={(e) => { setName(e.target.value); setErr(''); }} error={err} />
      </List>
      <Block><Button rounded onClick={() => (isFullName(name) ? add({ guest_name: name.trim() }) : setErr('Nhập đầy đủ họ và tên.'))}>Thêm khách</Button></Block>
      {notIn.length > 0 && (
        <>
          <BlockTitle>Hoặc chọn thành viên team</BlockTitle>
          <List strong inset dividers>
            {notIn.map((m) => <ListItem key={m.user_id} link title={m.nickname || m.profiles.display_name} onClick={() => add({ user_id: m.user_id })} />)}
          </List>
        </>
      )}
      <Block><Button clear onClick={onClose}>Đóng</Button></Block>
    </Sheet>
  );
}

function CourtsSheet({ opened, onClose, d, onDone }: { opened: boolean; onClose: () => void; d: SessionData; onDone: () => void }) {
  const [venues, setVenues] = useState<{ id: string; name: string; venue_prices: { start_min: number; end_min: number; price_per_hour: number }[] }[]>([]);
  const [venueId, setVenueId] = useState(d.session.venue_id ?? '');
  const [courts, setCourts] = useState<CourtDraft[]>(d.courts.map(toDraft));
  const [err, setErr] = useState('');
  const [loaded, setLoaded] = useState(false);
  if (opened && !loaded) {
    setLoaded(true);
    import('@/lib/venue').then(({ loadVenues }) => loadVenues(d.session.team_id).then(setVenues));
  }
  const slots = venues.find((v) => v.id === venueId)?.venue_prices ?? [];
  const save = async () => {
    if (!venueId) return setErr('Chọn địa điểm.');
    if (courts.some((c) => draftPrice(slots, c) === null)) return setErr('Có sân rơi vào khung giờ chưa có giá.');
    await supabase.from('sessions').update({ venue_id: venueId }).eq('id', d.session.id);
    await supabase.from('session_courts').delete().eq('session_id', d.session.id);
    if (courts.length) await supabase.from('session_courts').insert(courts.map((c) => ({
      session_id: d.session.id, label: c.label, start_min: fromHHMM(c.start), end_min: fromHHMM(c.end), est_price: draftPrice(slots, c) ?? 0,
    })));
    await logAction(d.session.team_id, d.session.id, 'courts_update', {
      courts: courts.map((c) => `${c.label} ${c.start}-${c.end}`),
      total: courts.reduce((t, c) => t + (draftPrice(slots, c) ?? 0), 0),
    });
    onDone();
  };
  return (
    <Sheet opened={opened} onBackdropClick={onClose} className="pb-safe w-full max-h-[85vh] overflow-auto">
      <BlockTitle>Sân đã đặt</BlockTitle>
      <List strongIos insetIos>
        <ListInput label="Địa điểm" type="select" dropdown value={venueId} onChange={(e) => setVenueId(e.target.value)}>
          <option value="">Chọn địa điểm</option>
          {venues.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
        </ListInput>
      </List>
      {venueId && <Block><CourtsEditor courts={courts} onChange={setCourts} slots={slots} /></Block>}
      <Block className="space-y-2">
        {err && <p className="text-red-600 text-sm">{err}</p>}
        <p className="text-sm opacity-70 tabular">Tổng tiền sân: {fmt(courts.reduce((t, c) => t + (draftPrice(slots, c) ?? 0), 0))} · đang có {fmt(courtTotal(d.courts))}</p>
        <Button large rounded onClick={save}>Lưu</Button>
        <Button clear onClick={onClose}>Đóng</Button>
      </Block>
    </Sheet>
  );
}

function RenameSheet({ reg, d, onClose, onDone }: { reg: Registration | null; d: SessionData; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState('');
  const [lastId, setLastId] = useState<string | null>(null);
  if (reg && reg.id !== lastId) { setLastId(reg.id); setName(regName(reg, d.members)); }
  const save = async () => {
    await supabase.from('registrations').update({ name_override: name.trim() || null }).eq('id', reg!.id);
    await logAction(d.session.team_id, d.session.id, 'rename', { from: regName(reg!, d.members), to: name.trim() });
    onDone();
  };
  return (
    <Sheet opened={!!reg} onBackdropClick={onClose} className="pb-safe w-full">
      <BlockTitle>Đổi tên trong buổi này</BlockTitle>
      <List strongIos insetIos><ListInput label="Tên hiển thị" value={name} onChange={(e) => setName(e.target.value)} /></List>
      <Block className="space-y-2"><Button large rounded onClick={save}>Lưu</Button><Button clear onClick={onClose}>Đóng</Button></Block>
    </Sheet>
  );
}
