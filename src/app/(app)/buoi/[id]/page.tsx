'use client';

import { suggestPrices } from '@/lib/suggest';
import { useEffect, useState } from 'react';
import PullToRefresh from '@/components/PullToRefresh';
import NavListItem from '@/components/NavListItem';
import { useParams, useRouter } from 'next/navigation';
import { Actions, ActionsButton, ActionsGroup, ActionsLabel, Block, Button, Chip, List, ListInput, ListItem, Navbar, Page, Preloader } from 'konsta/react';
import { BackButton, GlassButton } from '@/components/Glass';
import {
  ActionRow, AppSheet, Avatar, Confirm, DangerRow, FieldError, Footnote, IconButton, SectionTitle, SheetAction,
} from '@/components/Sections';
import VenuePicker from '@/components/VenuePicker';
import { canHost, useApp } from '@/lib/app-context';
import { ShareSheet } from '@/components/LinkManager';
import { supabase } from '@/lib/supabase';
import { useLoad } from '@/lib/useLoad';
import { fmt, unclaimed } from '@/lib/money';
import { cancelRule, fmtTime, fmtWhen, fromHHMM, sessionTime, toHHMM } from '@/lib/format';
import { COPIED_MSG, logAction, shareLink } from '@/lib/share';
import { loadVenues, mapsLink } from '@/lib/venue';
import { myLines, type MyLine } from '@/lib/debts';
import {
  courtTotal, estimatePerPerson, loadSession, manages, memberName, payeeId, regBalance, regName, regPayments, runs, sessionBank, sortRegs, transferToText, type SessionData,
} from '@/lib/session';
import type { Registration, Venue } from '@/lib/types';
import StatusChip from '@/components/StatusChip';
import QrSheet from '@/components/QrSheet';
import CourtsEditor, { draftPrice, toDraft, type CourtDraft } from '@/components/CourtsEditor';
import { IconCheck, IconMap, IconPencil, IconPersonPlus, IconPlus, IconShare } from '@/components/Icons';
import { vnToday } from '@/lib/play';
import { nameTakenMsg, parseNames } from '@/lib/names';

export default function SessionDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user, team } = useApp();
  const { data: d, reload, loading } = useLoad(() => loadSession(id), [id]);
  if (!d) {
    return (
      <Page>
        <Navbar title="Buổi chơi" left={<BackButton onClick={() => router.push('/buoi')} />} />
        <Block className="text-center">{loading ? <Preloader /> : 'Không tìm thấy buổi này.'}</Block>
      </Page>
    );
  }
  return <Detail d={d} reload={reload} userId={user!.id} isAdmin={team?.role === 'admin'} />;
}

function Detail({ d, reload, userId, isAdmin }: { d: SessionData; reload: () => Promise<void>; userId: string; isAdmin: boolean }) {
  const router = useRouter();
  const s = d.session;
  const canManage = manages(d, userId, isAdmin);
  const runner = runs(d, userId);
  const mine = d.regs.find((r) => r.user_id === userId);
  const regs = sortRegs(d.regs, s.host_id, d.cohosts);
  const est = estimatePerPerson(d);
  const sBank = sessionBank(d);
  const bank = { bin: sBank.bin, acc: sBank.acc, holder: sBank.holder, hostName: sBank.receiverName };
  const isHost = s.host_id === userId;
  const isPayee = payeeId(s) === userId;
  const live = s.status === 'open' || s.status === 'locked';
  const canEditPeople = canManage && live;
  const time = sessionTime(s, d.courts);

  const [qr, setQr] = useState<null | { amount: number; kind: 'pay' }>(null);
  const [ask, setAsk] = useState<null | 'lock' | 'cancel' | 'leave' | 'reopen'>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [courtsOpen, setCourtsOpen] = useState(false);
  const [rename, setRename] = useState<Registration | null>(null);
  const [merge, setMerge] = useState<Registration | null>(null);
  const [rowMenu, setRowMenu] = useState<Registration | null>(null);
  const [debts, setDebts] = useState<MyLine[]>([]);
  const [msg, setMsg] = useState('');
  const [shareOpen, setShareOpen] = useState(false);
  const { team } = useApp();
  const act = async (fn: () => Promise<unknown>) => { await fn(); await reload(); };

  // "Thêm người" from the close screen lands here with ?add=1.
  // Back from "Sửa thông tin buổi" (?sua=1): people are not told by the app, so remind to share again.
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    if (q.get('add')) setAddOpen(true);
    if (q.get('sua')) { setMsg('Đã lưu. Người đã đăng ký không tự nhận thông báo, chia sẻ lại link nhé.'); history.replaceState(null, '', location.pathname); }
  }, []);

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
  const claim = (amount: number, kind: 'pay') => act(async () => {
    await supabase.from('payments').insert({ session_id: s.id, registration_id: mine!.id, amount, kind, method: 'transfer' });
    await logAction(s.team_id, s.id, 'claim_paid', { amount, kind });
    setQr(null);
  });
  const where = d.venue ? ` · ${d.venue.name}` : '';
  const money = est ? `\nTạm tính tiền sân ~${fmt(est)}/người.` : '';
  const shareText = `${s.title} · ${fmtWhen(s.play_date, time)}${where}${money}\nBấm vào để đăng ký:`;
  // Hosts pick or make a link (named, counted, revocable); everyone else shares the session's own link.
  const share = async () => {
    if (canManage) return setShareOpen(true);
    const r = await shareLink(s.title, shareText, `${location.origin}/b/${s.public_token}`);
    if (r === 'copied') setMsg(COPIED_MSG);
  };

  const myBal = mine ? regBalance(d, mine.id) : 0;
  const myPays = mine ? regPayments(d, mine.id) : [];
  const myTotal = mine ? d.charges.find((c) => c.registration_id === mine.id)?.total ?? 0 : 0;
  const myRest = mine ? unclaimed(myTotal, myPays) : 0;
  const claimedSum = myPays.filter((p) => p.status === 'claimed').reduce((t, p) => t + p.amount, 0);
  const last = myPays.at(-1);
  const rejected = last?.status === 'rejected' ? last : null;

  return (
    <Page className="pb-28">
      <PullToRefresh onRefresh={reload} />
      {/* Transparent until scrolled; then a blurred bar with the title, so the buttons never sit on content. */}
      <Navbar transparent title={s.title} left={<BackButton onClick={() => router.push('/buoi')} />}
        right={<GlassButton onClick={share} label="Chia sẻ"><IconShare /></GlassButton>} />

      <div className="px-4 pt-1 pb-2">
        <StatusChip status={s.status} />
        <div className="mt-2 flex items-start gap-2">
          <h1 className="flex-1 min-w-0 text-[28px] leading-tight font-bold tracking-tight">{s.title}</h1>
          {canManage && <span className="pt-0.5"><IconButton label="Sửa thông tin buổi" onClick={() => router.push(`/buoi/${s.id}/sua`)}><IconPencil /></IconButton></span>}
        </div>
        <p className="text-[17px] text-black/60 dark:text-white/60 tabular">{fmtWhen(s.play_date, time)}</p>
      </div>

      <List strong inset dividers>
        <ListItem title="Địa điểm" link={!!d.venue} onClick={d.venue ? () => window.open(mapsLink(d.venue!), '_blank') : undefined}
          after={d.venue
            ? <span className="flex items-center gap-1 text-primary min-w-0"><IconMap className="w-4 h-4 shrink-0" /><span className="truncate max-w-[45vw]">{d.venue.name}</span></span>
            : <span className="text-black/60 dark:text-white/60">Chưa chốt</span>} />
        {d.poll && canManage && (
          <ListItem title="Vote lịch" link onClick={() => router.push(`/v/${d.poll!.public_token}`)}
            after={<span className="truncate max-w-[60vw] text-black/60 dark:text-white/60">{d.poll.title}</span>} />
        )}
        {(canEditPeople || d.courts.length > 0) && (
          <ListItem title="Sân" strongTitle={false} link={canEditPeople} chevron={false} onClick={canEditPeople ? () => setCourtsOpen(true) : undefined}
            subtitle={d.courts.length > 0 && live && est > 0 ? <span className="text-black/60 dark:text-white/60 tabular">Khoảng {fmt(est)}/người</span> : undefined}
            after={<span className="flex items-center gap-1 min-w-0">
              <span className="truncate max-w-[45vw] text-black/60 dark:text-white/60 tabular">{d.courts.length === 0 ? 'Chưa nhập'
                : d.courts.length === 1 ? `${d.courts[0].label} · ${fmt(courtTotal(d.courts, true))}` : `${d.courts.length} sân · ${fmt(courtTotal(d.courts, true))}`}</span>
              {canEditPeople && <IconButton label={d.courts.length ? 'Sửa sân' : 'Nhập sân đã đặt'} onClick={() => setCourtsOpen(true)}>{d.courts.length ? <IconPencil /> : <IconPlus />}</IconButton>}
            </span>} />
        )}
      </List>

      {/* My money (the payee's own share is counted as paid, so they have nothing to see here) */}
      {mine && s.status === 'closed' && !isPayee && (
        <Block strong inset className="!mt-4 !mb-0">
          {myBal > 0 && (
            <>
              <p className="text-[15px] text-black/60 dark:text-white/60">{myPays.some((p) => p.status === 'confirmed') ? 'Bạn còn thiếu' : 'Bạn cần trả'}</p>
              <p className="text-[34px] leading-tight font-bold tabular">{fmt(myBal)}</p>
              {sBank.isOther && <p className="mt-1.5 text-[13px] font-medium text-black/70 dark:text-white/70">{transferToText(sBank)}</p>}
            </>
          )}
          {myBal < 0 && (
            <>
              <p className="text-[15px] text-black/60 dark:text-white/60">Host trả lại bạn</p>
              <p className="text-[34px] leading-tight font-bold tabular text-primary">{fmt(-myBal)}</p>
            </>
          )}
          {myBal === 0 && <p className="text-[20px] font-semibold text-primary">Bạn đã trả đủ</p>}
          {claimedSum > 0 && <p className="mt-1 text-[15px] text-amber-800 dark:text-amber-400">Đã báo chuyển {fmt(claimedSum)}, chờ host xác nhận</p>}
          {rejected && !claimedSum && <p className="mt-1 text-[15px] text-red-700 dark:text-red-400">Host chưa thấy khoản {fmt(rejected.amount)} bạn báo. Kiểm tra lại rồi báo lại nhé.</p>}
          {myRest > 0 && (
            <div className="mt-3 space-y-2">
              <Button large rounded onClick={() => setQr({ amount: myRest, kind: 'pay' })}>Mở mã QR để trả {fmt(myRest)}</Button>
              <Button large rounded tonal onClick={() => claim(myRest, 'pay')}>Tôi đã chuyển khoản</Button>
            </div>
          )}
        </Block>
      )}

      {/* The one main action for this state */}
      <Block className="space-y-3">
        {msg && <p className="text-[15px] text-center text-black/60 dark:text-white/60">{msg}</p>}
        {/* Sân đấu: all of the play day, whether or not the list is locked. */}
        {s.status !== 'cancelled' && s.play_date === vnToday() && (
          <Button large rounded tonal={s.status !== 'locked'} onClick={() => router.push(`/san/${s.public_token}`)}>Vào sân đấu</Button>
        )}
        {s.status === 'open' && !mine && (
          <>
            <Button large rounded onClick={register}>Đăng ký</Button>
            <p className="text-[13px] text-center text-black/60 dark:text-white/60">{cancelRule(s.lock_at)}</p>
          </>
        )}
        {canManage && s.status === 'open' && <Button large rounded tonal={d.regs.length <= 1} onClick={() => setAsk('lock')}>Chốt danh sách</Button>}
        {canManage && s.status === 'locked' && (
          d.courts.length
            ? <Button large rounded tonal={s.play_date === vnToday()} onClick={() => router.push(`/buoi/${s.id}/chot`)}>Tính tiền</Button>
            : <Button large rounded onClick={() => setCourtsOpen(true)}>Nhập sân đã đặt để tính tiền</Button>
        )}
        {(runner || isPayee) && s.status === 'closed' && <Button large rounded tonal={(!isHost && !isPayee) || (!!mine && !isPayee && myRest > 0)} onClick={() => router.push(`/buoi/${s.id}/thu-tien`)}>Thu tiền</Button>}
        {s.status === 'open' && mine && !isHost && <p className="text-[13px] text-center text-black/60 dark:text-white/60">{cancelRule(s.lock_at)}</p>}
        {s.status === 'locked' && mine && <p className="text-[13px] text-center text-black/60 dark:text-white/60">Danh sách đã chốt. Ai có tên vẫn chia tiền dù vắng.</p>}
      </Block>

      <SectionTitle count={d.regs.length} action={canEditPeople && <IconButton label="Thêm người" onClick={() => setAddOpen(true)}><IconPersonPlus /></IconButton>}>Danh sách</SectionTitle>
      <List strong inset dividers className="!mt-0">
        {regs.map((r) => {
          const name = regName(r, d.members);
          const tappable = isAdmin || canEditPeople;
          const photo = r.user_id ? d.members.find((m) => m.user_id === r.user_id)?.profiles.avatar_url : null;
          return (
            <ListItem key={r.id} link={tappable} onClick={tappable ? () => setRowMenu(r) : undefined} strongTitle={false}
              media={<Avatar name={name} guest={!r.user_id} src={photo} />}
              title={name}
              subtitle={r.user_id
                ? (r.user_id === s.host_id ? <span className="text-black/60 dark:text-white/60">Host</span>
                  : d.cohosts.includes(r.user_id) ? <span className="text-black/60 dark:text-white/60">Co-host</span> : undefined)
                : <span className="text-black/60 dark:text-white/60">Khách · {fmtTime(r.created_at)}</span>}
              after={s.status === 'closed' ? <PayBadge d={d} r={r} /> : undefined} />
          );
        })}
      </List>

      <List strong inset dividers>
        {s.status === 'open' && mine && !isHost && (
          <ListItem link chevron={false} title={<span className="text-red-600 dark:text-red-400">Hủy đăng ký</span>} onClick={() => setAsk('leave')} />
        )}
        {canManage && s.status === 'locked' && <ActionRow onClick={() => setStatus('open', 'reopen_signup')}>Mở lại đăng ký</ActionRow>}
        {runner && s.status === 'closed' && <ActionRow onClick={() => setAsk('reopen')}>Mở lại buổi để sửa</ActionRow>}
        {!runner && !isPayee && isAdmin && s.status === 'closed' && <ActionRow onClick={() => router.push(`/buoi/${s.id}/thu-tien`)}>Thu tiền thay host</ActionRow>}
        <NavListItem href={`/buoi/${s.id}/nhat-ky`} title="Nhật ký thay đổi" />
      </List>
      {canManage && live && <DangerRow onClick={() => setAsk('cancel')}>Hủy buổi</DangerRow>}

      {qr && mine && (
        <QrSheet opened onClose={() => setQr(null)} amount={qr.amount} bank={bank}
          note={`${memberName(d.members, userId)} ${s.title}`} onClaim={() => claim(qr.amount, qr.kind)} />
      )}

      {/* iOS action sheet for one person in the list */}
      <Actions opened={!!rowMenu} onBackdropClick={() => setRowMenu(null)}>
        <ActionsGroup>
          <ActionsLabel>{rowMenu ? regName(rowMenu, d.members) : ''}</ActionsLabel>
          {isAdmin && <ActionsButton onClick={() => { setRename(rowMenu); setRowMenu(null); }}>Đổi tên trong buổi này</ActionsButton>}
          {canManage && rowMenu && !rowMenu.user_id && (
            <ActionsButton onClick={() => { setMerge(rowMenu); setRowMenu(null); }}>Đây là thành viên team…</ActionsButton>
          )}
          {canEditPeople && (
            <ActionsButton colors={{ textIos: 'text-red-600 dark:text-red-400', textMaterial: 'text-red-600 dark:text-red-400' }}
              onClick={() => { const r = rowMenu!; setRowMenu(null); removeReg(r); }}>Xóa khỏi buổi</ActionsButton>
          )}
        </ActionsGroup>
        <ActionsGroup><ActionsButton bold onClick={() => setRowMenu(null)}>Hủy</ActionsButton></ActionsGroup>
      </Actions>

      <Confirm opened={ask === 'lock'} onClose={() => setAsk(null)} title="Chốt danh sách?" cancelLabel="Để sau" confirmLabel="Chốt"
        text="Sau khi chốt, không ai hủy được nữa. Ai có tên mà vắng vẫn chia tiền sân và cầu. Bạn vẫn thêm được người đến thêm."
        onConfirm={() => setStatus('locked', 'lock')} />
      <Confirm opened={ask === 'cancel'} onClose={() => setAsk(null)} title="Hủy buổi này?" danger confirmLabel="Hủy buổi"
        text="Không ai phải trả tiền cho buổi bị hủy." onConfirm={() => setStatus('cancelled', 'cancel_session')} />
      <Confirm opened={ask === 'leave'} onClose={() => setAsk(null)} title="Hủy đăng ký?" danger confirmLabel="Hủy đăng ký"
        text="Tên bạn sẽ bị xóa khỏi danh sách buổi này." onConfirm={cancel} />
      <Confirm opened={ask === 'reopen'} onClose={() => setAsk(null)} title="Mở lại buổi để sửa?" confirmLabel="Mở lại"
        text="Sửa xong bấm Tính tiền để tính lại. Thêm người thì tiền mỗi người giảm; ai đã trả nhiều hơn sẽ hiện khoản trả lại."
        onConfirm={() => setStatus('locked', 'reopen_session')} />

      <AddPersonSheet opened={addOpen} onClose={() => setAddOpen(false)} d={d} onDone={() => { setAddOpen(false); reload(); }} />
      <ShareSheet opened={shareOpen} onClose={() => setShareOpen(false)} kind="b" target={s.id} mainToken={s.public_token}
        title={s.title} text={shareText} canInvite={canHost(team?.role)} onChanged={reload} />
      <CourtsSheet opened={courtsOpen} onClose={() => setCourtsOpen(false)} d={d} onDone={() => { setCourtsOpen(false); reload(); }} />
      <RenameSheet reg={rename} d={d} onClose={() => setRename(null)} onDone={() => { setRename(null); reload(); }} />
      <MergeSheet reg={merge} d={d} onClose={() => setMerge(null)} onDone={() => { setMerge(null); reload(); }} />

      <AppSheet opened={debts.length > 0} onClose={() => setDebts([])} title="Đã đăng ký" cancelLabel="Đóng">
        <p className="px-8 pt-3 text-[15px] text-black/60 dark:text-white/60">Bạn còn khoản chưa trả ở các buổi trước:</p>
        <List strong inset dividers>
          {debts.map((l) => (
            <NavListItem key={l.registration_id} href={`/buoi/${l.session.id}`}
              title={l.session.title} after={<span className="font-semibold text-black dark:text-white/92 tabular">{fmt(l.balance)}</span>} />
          ))}
        </List>
      </AppSheet>
    </Page>
  );
}

/** Money column after closing: what is still owed in bold, a check when paid, nothing for the payee. */
function PayBadge({ d, r }: { d: SessionData; r: Registration }) {
  if (r.user_id && r.user_id === payeeId(d.session)) return null;
  const bal = regBalance(d, r.id);
  const claimed = regPayments(d, r.id).some((p) => p.status === 'claimed');
  if (bal < 0) return <span className="text-[15px] text-amber-800 dark:text-amber-400 tabular">Trả lại {fmt(-bal)}</span>;
  if (bal === 0) return <span className="text-primary" aria-label="Đã trả"><IconCheck className="w-5 h-5" /></span>;
  if (claimed) return <span className="text-[15px] text-amber-800 dark:text-amber-400">Chờ xác nhận</span>;
  return <span className="text-[15px] font-semibold text-black dark:text-white/92 tabular">{fmt(bal)}</span>;
}

const NAME_CHIP = { fillBgIos: 'bg-white dark:bg-ios-dark-surface-1', fillBgMaterial: 'bg-white dark:bg-md-dark-surface-2', fillTextIos: 'text-black dark:text-white/92', fillTextMaterial: 'text-black dark:text-white/92' };
const DUPE_CHIP = { fillBgIos: 'bg-amber-100 dark:bg-amber-950/60', fillBgMaterial: 'bg-amber-100 dark:bg-amber-950/60', fillTextIos: 'text-amber-900 dark:text-amber-200', fillTextMaterial: 'text-amber-900 dark:text-amber-200' };

function AddPersonSheet({ opened, onClose, d, onDone }: { opened: boolean; onClose: () => void; d: SessionData; onDone: () => void }) {
  const { user } = useApp();
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const notIn = d.members.filter((m) => !d.regs.some((r) => r.user_id === m.user_id));
  const walkin = d.session.status !== 'open';
  const { names, dupes } = parseNames(text, d.regs.map((r) => regName(r, d.members)));
  // One add at a time: a quick double tap must not add the same people twice.
  const add = async (rows: { user_id?: string; guest_name?: string }[]) => {
    if (busy) return;
    setBusy(true);
    const { error } = await supabase.from('registrations').insert(rows.map((row) => ({ ...row, session_id: d.session.id, added_by: user!.id, is_walkin: walkin })));
    if (error) { setErr('Không thêm được, thử lại nhé.'); setBusy(false); return; }
    for (const row of rows) await logAction(d.session.team_id, d.session.id, 'add_person', { name: row.guest_name ?? memberName(d.members, row.user_id ?? null) });
    setText('');
    setBusy(false);
    onDone();
  };
  return (
    <AppSheet opened={opened} onClose={onClose} title="Thêm người">
      <SectionTitle>Khách</SectionTitle>
      <List strong inset className="!mt-0">
        <ListInput type="textarea" label="Tên khách" placeholder="VD: Tuấn, Hùng, Lan" value={text} inputClassName="!h-16 resize-none"
          onChange={(e) => { setText(e.target.value); setErr(''); }} error={err} />
      </List>
      <Footnote>Nhiều khách thì cách nhau bằng dấu phẩy hoặc xuống dòng.</Footnote>
      {(names.length > 0 || dupes.length > 0) && (
        <div className="px-4 flex flex-wrap gap-2">
          {names.map((n) => <Chip key={n} colors={NAME_CHIP} className="!text-[15px]">{n}</Chip>)}
          {dupes.map((n, i) => <Chip key={`d${i}`} colors={DUPE_CHIP} className="!text-[15px] line-through">{n}</Chip>)}
        </div>
      )}
      {dupes.length > 0 && <p className="px-8 mt-2 text-[13px] text-amber-800 dark:text-amber-400">{dupes.length === 1 ? nameTakenMsg(dupes[0]) : `Tên ${dupes.join(', ')} đã có trong danh sách. Thêm họ hoặc đặc điểm để phân biệt.`}</p>}
      <Block className="!my-3">
        <Button large rounded disabled={!names.length || busy} onClick={() => add(names.map((n) => ({ guest_name: n })))}>
          {names.length > 1 ? `Thêm ${names.length} khách` : 'Thêm khách'}
        </Button>
      </Block>
      {notIn.length > 0 && (
        <>
          <SectionTitle>Hoặc thành viên team</SectionTitle>
          <List strong inset dividers className={`!mt-0 ${busy ? 'opacity-50 pointer-events-none' : ''}`}>
            {notIn.map((m) => {
              const n = m.nickname || m.profiles.display_name;
              return <ListItem key={m.user_id} link chevron={false} media={<Avatar name={n} src={m.profiles.avatar_url} />} title={n}
                after={<IconPlus className="w-5 h-5 text-primary" />} onClick={() => add([{ user_id: m.user_id }])} />;
            })}
          </List>
        </>
      )}
    </AppSheet>
  );
}

function CourtsSheet({ opened, onClose, d, onDone }: { opened: boolean; onClose: () => void; d: SessionData; onDone: () => void }) {
  const [venues, setVenues] = useState<Venue[]>([]);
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
  const before = courtTotal(d.courts);
  const s = d.session;
  const defaultTime = s.start_min != null && s.end_min != null ? { start: toHHMM(s.start_min), end: toHHMM(s.end_min) } : undefined;
  const save = async () => {
    if (courts.some((c) => fromHHMM(c.end) <= fromHHMM(c.start))) return setErr('Có sân giờ kết thúc trước giờ bắt đầu.');
    if (courts.some((c) => draftPrice(slots, c) === null)) return setErr('Nhập giá cho sân chưa có giá.');
    await supabase.from('sessions').update({ venue_id: venueId || null }).eq('id', s.id);
    await supabase.from('session_courts').delete().eq('session_id', s.id);
    if (courts.length) await supabase.from('session_courts').insert(courts.map((c) => ({
      session_id: s.id, label: c.label, start_min: fromHHMM(c.start), end_min: fromHHMM(c.end), est_price: draftPrice(slots, c) ?? 0,
    })));
    await suggestPrices(s.team_id, venueId || null, s.id, courts.map((c) => ({ start_min: fromHHMM(c.start), end_min: fromHHMM(c.end), price: draftPrice(slots, c) ?? 0 })), slots);
    await logAction(s.team_id, s.id, 'courts_update', { courts: courts.map((c) => `${c.label} ${c.start}-${c.end}`), total });
    onDone();
  };
  return (
    <AppSheet opened={opened} onClose={onClose} title="Sân đã đặt" action={<SheetAction onClick={save}>Lưu</SheetAction>}>
      <List strong inset dividers>
        <VenuePicker teamId={d.session.team_id} venues={venues} value={venueId} placeholder="Sân khác" onChange={setVenueId}
          onAdded={(v) => setVenues([...venues, v])} />
      </List>
      <CourtsEditor courts={courts} onChange={setCourts} slots={slots} defaultTime={defaultTime} />
      <List strong inset className="!mt-8 !mb-0">
        <ListItem title="Tổng tiền sân" after={<span className="font-semibold text-black dark:text-white/92 tabular">{fmt(total)}</span>} />
      </List>
      {before > 0 && before !== total && <p className="px-8 mt-2 text-[13px] text-black/60 dark:text-white/60 tabular">Trước khi sửa: {fmt(before)}</p>}
      {err && <p role="alert" className="px-8 mt-3 text-red-600 dark:text-red-400 text-[15px]">{err}</p>}
    </AppSheet>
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
    <AppSheet opened={!!reg} onClose={onClose} title="Đổi tên" action={<SheetAction onClick={save}>Lưu</SheetAction>}>
      <List strong inset><ListInput label="Tên hiển thị trong buổi này" value={name} onChange={(e) => setName(e.target.value)} /></List>
    </AppSheet>
  );
}

/** A member who signed up as a guest (opened the link in a chat app's browser): attach the row to their account. */
function MergeSheet({ reg, d, onClose, onDone }: { reg: Registration | null; d: SessionData; onClose: () => void; onDone: () => void }) {
  const [err, setErr] = useState('');
  const notIn = d.members.filter((m) => !d.regs.some((r) => r.user_id === m.user_id));
  const pick = async (userId: string) => {
    const { error } = await supabase.from('registrations')
      .update({ user_id: userId, guest_name: null, guest_device: null, device_label: null }).eq('id', reg!.id);
    if (error) return setErr('Không gắn được, thử lại nhé.');
    await logAction(d.session.team_id, d.session.id, 'merge_guest', { from: reg!.guest_name, to: memberName(d.members, userId) });
    setErr('');
    onDone();
  };
  return (
    <AppSheet opened={!!reg} onClose={onClose} title={reg?.guest_name ?? ''}>
      <p className="px-8 pt-3 text-[15px] text-black/60 dark:text-white/60">Người này là ai trong team?</p>
      <List strong inset dividers>
        {notIn.map((m) => {
          const n = m.nickname || m.profiles.display_name;
          return <ListItem key={m.user_id} link chevron={false} media={<Avatar name={n} src={m.profiles.avatar_url} />} title={n} onClick={() => pick(m.user_id)} />;
        })}
      </List>
      {notIn.length === 0 && <Footnote>Mọi thành viên team đều đã có tên trong buổi này.</Footnote>}
      <FieldError>{err}</FieldError>
    </AppSheet>
  );
}
