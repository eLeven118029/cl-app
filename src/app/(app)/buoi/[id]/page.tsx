'use client';

import { useState } from 'react';
import NavListItem from '@/components/NavListItem';
import { useParams, useRouter } from 'next/navigation';
import {
  Actions, ActionsButton, ActionsGroup, ActionsLabel, Block, Button, Dialog, DialogButton, List, ListInput, ListItem,
  Navbar, Page, Preloader, Sheet,
} from 'konsta/react';
import { BackButton, GlassButton } from '@/components/Glass';
import { Avatar, DangerRow, Footnote, SectionTitle, SheetAction, SheetHeader } from '@/components/Sections';
import PickerRow from '@/components/PickerRow';
import { useApp } from '@/lib/app-context';
import { supabase } from '@/lib/supabase';
import { useLoad } from '@/lib/useLoad';
import { fmt } from '@/lib/money';
import { fmtDate, fmtTime, fromHHMM, isFullName, toHHMM } from '@/lib/format';
import { logAction, shareLink } from '@/lib/share';
import { loadVenues, mapsLink } from '@/lib/venue';
import { myLines, type MyLine } from '@/lib/debts';
import {
  courtTotal, estimatePerPerson, loadSession, manages, memberName, regBalance, regName, regPayments, sortRegs, type SessionData,
} from '@/lib/session';
import type { Registration } from '@/lib/types';
import StatusChip from '@/components/StatusChip';
import QrSheet from '@/components/QrSheet';
import CourtsEditor, { draftPrice, toDraft, type CourtDraft } from '@/components/CourtsEditor';
import { IconMap, IconShare } from '@/components/Icons';

/** iOS-style bottom sheet: grey grouped background, scrolls when tall. */
const SHEET = 'pb-safe w-full max-h-[90%] overflow-auto !bg-[#f2f2f7] rounded-t-[14px]';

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
  const isHost = s.host_id === userId;
  const live = s.status === 'open' || s.status === 'locked';
  const canEditPeople = canManage && live;

  const [qr, setQr] = useState<null | { amount: number; kind: 'prepay' | 'pay' }>(null);
  const [confirmLock, setConfirmLock] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [courtsOpen, setCourtsOpen] = useState(false);
  const [rename, setRename] = useState<Registration | null>(null);
  const [rowMenu, setRowMenu] = useState<Registration | null>(null);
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
    <Page className="pb-28">
      <Navbar left={<BackButton onClick={() => router.push('/buoi')} />}
        right={<GlassButton onClick={share} label="Chia sẻ" className="mr-2 !px-0 w-11"><IconShare /></GlassButton>} />

      {/* Title block, like the top of an iOS Calendar event */}
      <div className="px-4 pt-1 pb-2">
        <StatusChip status={s.status} />
        <h1 className="mt-2 text-[28px] leading-tight font-bold tracking-tight">{s.title}</h1>
        <p className="text-[17px] text-black/50">{fmtDate(s.play_date)}</p>
      </div>

      <List strong inset dividers>
        <ListItem title="Địa điểm" link={!!d.venue} onClick={d.venue ? () => window.open(mapsLink(d.venue!), '_blank') : undefined}
          after={d.venue
            ? <span className="flex items-center gap-1 text-primary"><IconMap className="w-4 h-4" />{d.venue.name}</span>
            : <span className="text-black/40">Chưa chốt</span>} />
        <ListItem title="Host" after={<span className="text-black/50">{hostName}</span>} />
        {d.cohosts.length > 0 && (
          <ListItem title="Co-host" after={<span className="text-black/50">{d.cohosts.map((c) => memberName(d.members, c)).join(', ')}</span>} />
        )}
        {d.courts.map((c) => (
          <ListItem key={c.id} title={c.label} subtitle={`${toHHMM(c.start_min)}–${toHHMM(c.end_min)}`}
            after={<span className="tabular text-black/70">{fmt(c.actual_price ?? c.est_price)}</span>} />
        ))}
        {canEditPeople && (
          <ListItem link title={<span className="text-primary">{d.courts.length ? 'Sửa sân' : 'Nhập sân đã đặt'}</span>} onClick={() => setCourtsOpen(true)} />
        )}
      </List>
      {d.courts.length > 0 && live && (
        <Footnote>Tạm tính tiền sân khoảng {fmt(est)}/người với {d.regs.length} người. Tiền cầu tính khi chốt buổi.</Footnote>
      )}

      {/* My money */}
      {mine && s.status === 'closed' && (
        <div className="mx-4 mt-4 rounded-2xl bg-white p-4">
          {myBal > 0 && (
            <>
              <p className="text-[15px] text-black/50">{myPays.length ? 'Bạn còn thiếu' : 'Bạn cần trả'}</p>
              <p className="text-[34px] leading-tight font-bold tabular">{fmt(myBal)}</p>
            </>
          )}
          {myBal < 0 && (
            <>
              <p className="text-[15px] text-black/50">Host trả lại bạn</p>
              <p className="text-[34px] leading-tight font-bold tabular text-green-700">{fmt(-myBal)}</p>
            </>
          )}
          {myBal === 0 && <p className="text-[20px] font-semibold text-green-700">Bạn đã trả đủ</p>}
          {myClaim && <p className="mt-1 text-[15px] text-amber-600">Đã báo chuyển, chờ host xác nhận</p>}
          {myBal > 0 && !myClaim && !isHost && (
            <Button large rounded className="mt-3" onClick={() => setQr({ amount: myBal, kind: 'pay' })}>Mở mã QR để trả</Button>
          )}
        </div>
      )}

      {/* The one main action for this state */}
      <Block className="space-y-3">
        {msg && <p className="text-[15px] text-center text-black/60">{msg}</p>}
        {s.status === 'open' && !mine && <Button large rounded onClick={register}>Đăng ký</Button>}
        {canManage && s.status === 'open' && <Button large rounded onClick={() => setConfirmLock(true)}>Chốt danh sách</Button>}
        {canManage && s.status === 'locked' && (
          <Button large rounded disabled={!d.courts.length} onClick={() => router.push(`/buoi/${s.id}/chot`)}>
            {d.courts.length ? 'Chốt buổi, tính tiền' : 'Nhập sân trước khi chốt buổi'}
          </Button>
        )}
        {canManage && s.status === 'closed' && <Button large rounded tonal={!isHost} onClick={() => router.push(`/buoi/${s.id}/thu-tien`)}>Thu tiền</Button>}
        {mine && live && est > 0 && !isHost && !myPays.length && (
          <Button large rounded tonal onClick={() => setQr({ amount: est, kind: 'prepay' })}>Trả trước tiền sân ~{fmt(est)}</Button>
        )}
        {s.status === 'locked' && mine && <p className="text-[13px] text-center text-black/45">Danh sách đã chốt. Bạn vẫn chia tiền dù vắng.</p>}
      </Block>

      <SectionTitle action={<span className="text-[17px] text-black/40 tabular">{d.regs.length} người</span>}>Danh sách</SectionTitle>
      <List strong inset dividers className="!mt-0">
        {regs.map((r) => {
          const name = regName(r, d.members);
          const tappable = isAdmin || canEditPeople;
          const photo = r.user_id ? d.members.find((m) => m.user_id === r.user_id)?.profiles.avatar_url : null;
          return (
            <ListItem key={r.id} link={tappable} onClick={tappable ? () => setRowMenu(r) : undefined}
              media={<Avatar name={name} guest={!r.user_id} src={photo} />}
              title={name}
              subtitle={r.user_id
                ? (r.user_id === s.host_id ? 'Host' : undefined)
                : `${r.is_walkin ? 'Vãng lai' : 'Khách'}${r.device_label ? ' · ' + r.device_label : ''} · ${fmtTime(r.created_at)}`}
              after={s.status === 'closed' ? <PayBadge d={d} r={r} /> : undefined} />
          );
        })}
      </List>

      <List strong inset dividers>
        {canEditPeople && <ListItem link title={<span className="text-primary">Thêm người</span>} onClick={() => setAddOpen(true)} />}
        {s.status === 'open' && mine && !isHost && <ListItem link title="Hủy đăng ký" onClick={cancel} />}
        {canManage && s.status === 'locked' && <ListItem link title="Mở lại đăng ký" onClick={() => setStatus('open', 'reopen_signup')} />}
        {canManage && s.status === 'closed' && <ListItem link title="Mở lại buổi để sửa" onClick={() => setStatus('locked', 'reopen_session')} />}
        <NavListItem href={`/buoi/${s.id}/nhat-ky`} title="Nhật ký thay đổi" />
      </List>
      {canManage && live && <DangerRow onClick={() => setConfirmCancel(true)}>Hủy buổi</DangerRow>}

      {qr && mine && (
        <QrSheet opened onClose={() => setQr(null)} amount={qr.amount} bank={bank}
          note={`${memberName(d.members, userId)} ${s.title}`} onClaim={() => claim(qr.amount, qr.kind)} />
      )}

      {/* iOS action sheet for one person in the list */}
      <Actions opened={!!rowMenu} onBackdropClick={() => setRowMenu(null)}>
        <ActionsGroup>
          <ActionsLabel>{rowMenu ? regName(rowMenu, d.members) : ''}</ActionsLabel>
          {isAdmin && <ActionsButton onClick={() => { setRename(rowMenu); setRowMenu(null); }}>Đổi tên trong buổi này</ActionsButton>}
          {canEditPeople && (
            <ActionsButton colors={{ textIos: 'text-red-600', textMaterial: 'text-red-600' }}
              onClick={() => { const r = rowMenu!; setRowMenu(null); removeReg(r); }}>Xóa khỏi buổi</ActionsButton>
          )}
        </ActionsGroup>
        <ActionsGroup><ActionsButton bold onClick={() => setRowMenu(null)}>Hủy</ActionsButton></ActionsGroup>
      </Actions>

      <Dialog opened={confirmLock} onBackdropClick={() => setConfirmLock(false)} title="Chốt danh sách?"
        content="Sau khi chốt, không ai hủy được nữa. Người đăng ký mà vắng vẫn chia tiền sân và cầu. Bạn vẫn thêm được người đến thêm."
        buttons={<><DialogButton onClick={() => setConfirmLock(false)}>Để sau</DialogButton>
          <DialogButton strong onClick={() => { setConfirmLock(false); setStatus('locked', 'lock'); }}>Chốt</DialogButton></>} />
      <Dialog opened={confirmCancel} onBackdropClick={() => setConfirmCancel(false)} title="Hủy buổi này?"
        content="Không ai phải trả tiền cho buổi bị hủy."
        buttons={<><DialogButton onClick={() => setConfirmCancel(false)}>Không</DialogButton>
          <DialogButton strong className="!text-red-600" onClick={() => { setConfirmCancel(false); setStatus('cancelled', 'cancel_session'); }}>Hủy buổi</DialogButton></>} />

      <AddPersonSheet opened={addOpen} onClose={() => setAddOpen(false)} d={d} onDone={() => { setAddOpen(false); reload(); }} />
      <CourtsSheet opened={courtsOpen} onClose={() => setCourtsOpen(false)} d={d} onDone={() => { setCourtsOpen(false); reload(); }} />
      <RenameSheet reg={rename} d={d} onClose={() => setRename(null)} onDone={() => { setRename(null); reload(); }} />

      <Sheet opened={debts.length > 0} onBackdropClick={() => setDebts([])} className={SHEET}>
        <SheetHeader title="Đã đăng ký" cancelLabel="Đóng" onCancel={() => setDebts([])} />
        <p className="px-8 pt-3 text-[15px] text-black/60">Bạn còn khoản chưa trả ở các buổi trước:</p>
        <List strong inset dividers>
          {debts.map((l) => (
            <NavListItem key={l.registration_id} href={`/buoi/${l.session.id}`}
              title={l.session.title} after={<span className="font-semibold tabular">{fmt(l.balance)}</span>} />
          ))}
        </List>
      </Sheet>
    </Page>
  );
}

function PayBadge({ d, r }: { d: SessionData; r: Registration }) {
  const bal = regBalance(d, r.id);
  const claimed = regPayments(d, r.id).some((p) => p.status === 'claimed');
  if (bal < 0) return <span className="text-[15px] text-amber-600">Trả lại {fmt(-bal)}</span>;
  if (bal === 0) return <span className="text-[15px] text-green-700">Đã trả</span>;
  return <span className={`text-[15px] tabular ${claimed ? 'text-amber-600' : 'text-black/50'}`}>{claimed ? 'Chờ xác nhận' : fmt(bal)}</span>;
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
  const addGuest = () => (isFullName(name) ? add({ guest_name: name.trim() }) : setErr('Nhập đầy đủ họ và tên.'));
  return (
    <Sheet opened={opened} onBackdropClick={onClose} className={SHEET}>
      <SheetHeader title="Thêm người" onCancel={onClose} action={<SheetAction onClick={addGuest} disabled={!name.trim()}>Thêm</SheetAction>} />
      <SectionTitle>Khách vãng lai</SectionTitle>
      <List strongIos insetIos className="!mt-0">
        <ListInput label="Họ và tên" placeholder="Nguyễn Văn Tuấn" value={name} onChange={(e) => { setName(e.target.value); setErr(''); }} error={err} />
      </List>
      {notIn.length > 0 && (
        <>
          <SectionTitle>Hoặc thành viên team</SectionTitle>
          <List strong inset dividers className="!mt-0">
            {notIn.map((m) => {
              const n = m.nickname || m.profiles.display_name;
              return <ListItem key={m.user_id} link media={<Avatar name={n} src={m.profiles.avatar_url} />} title={n} onClick={() => add({ user_id: m.user_id })} />;
            })}
          </List>
        </>
      )}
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
    loadVenues(d.session.team_id).then(setVenues);
  }
  const slots = venues.find((v) => v.id === venueId)?.venue_prices ?? [];
  const total = courts.reduce((t, c) => t + (draftPrice(slots, c) ?? 0), 0);
  const save = async () => {
    if (!venueId) return setErr('Chọn địa điểm.');
    if (courts.some((c) => draftPrice(slots, c) === null)) return setErr('Có sân rơi vào khung giờ chưa có giá.');
    await supabase.from('sessions').update({ venue_id: venueId }).eq('id', d.session.id);
    await supabase.from('session_courts').delete().eq('session_id', d.session.id);
    if (courts.length) await supabase.from('session_courts').insert(courts.map((c) => ({
      session_id: d.session.id, label: c.label, start_min: fromHHMM(c.start), end_min: fromHHMM(c.end), est_price: draftPrice(slots, c) ?? 0,
    })));
    await logAction(d.session.team_id, d.session.id, 'courts_update', {
      courts: courts.map((c) => `${c.label} ${c.start}-${c.end}`), total,
    });
    onDone();
  };
  return (
    <Sheet opened={opened} onBackdropClick={onClose} className={SHEET}>
      <SheetHeader title="Sân đã đặt" onCancel={onClose} action={<SheetAction onClick={save}>Lưu</SheetAction>} />
      <List strong inset dividers>
        <PickerRow label="Địa điểm" value={venueId} placeholder="Chọn" onChange={setVenueId}
          options={venues.map((v) => ({ value: v.id, label: v.name }))} />
      </List>
      {venueId && <div className="px-4"><CourtsEditor courts={courts} onChange={setCourts} slots={slots} /></div>}
      {err && <p className="px-8 mt-3 text-red-600 text-[15px]">{err}</p>}
      <p className="px-8 mt-3 mb-6 text-[13px] text-black/45 tabular">Tổng tiền sân {fmt(total)} · trước đó {fmt(courtTotal(d.courts))}</p>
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
    <Sheet opened={!!reg} onBackdropClick={onClose} className={SHEET}>
      <SheetHeader title="Đổi tên" onCancel={onClose} action={<SheetAction onClick={save}>Lưu</SheetAction>} />
      <List strongIos insetIos><ListInput label="Tên hiển thị trong buổi này" value={name} onChange={(e) => setName(e.target.value)} /></List>
      <div className="h-6" />
    </Sheet>
  );
}
