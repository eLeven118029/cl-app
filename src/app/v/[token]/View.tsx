'use client';

import { useCallback, useEffect, useState } from 'react';
import PullToRefresh from '@/components/PullToRefresh';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { Block, Button, Dialog, DialogButton, List, ListInput, ListItem, Navbar, Page, Preloader, Toggle } from 'konsta/react';
import { BackButton, GlassButton } from '@/components/Glass';
import { AppSheet, Confirm, DangerRow, FieldError, Footnote, SectionTitle, SheetAction, TopLayer } from '@/components/Sections';
import PollDayPicker, { ALLOW_ADD_NOTE, pickBadTime, pickOptions, type PollPick } from '@/components/PollDayPicker';
import { IconCheck, IconShare } from '@/components/Icons';
import { supabase, errorText } from '@/lib/supabase';
import { canHost, useApp } from '@/lib/app-context';
import { fmtDate, optTime } from '@/lib/format';
import { nameTakenMsg } from '@/lib/names';
import { guestDeviceId } from '@/lib/device';
import { COPIED_MSG, shareLink } from '@/lib/share';
import { useLinkOpen } from '@/lib/links';
import LinkGone from '@/components/LinkGone';
import InviteCard from '@/components/InviteCard';
import { ShareSheet } from '@/components/LinkManager';

type Opt = { id: string; day: string; part: string | null; start_min?: number | null; end_min?: number | null; added_by?: string | null; added_name?: string | null; session_token: string | null; votes: { name: string; is_guest: boolean }[] };
type PubPoll = { poll: { id: string; team_id: string; title: string; closed_at: string | null; allow_add?: boolean }; team_name: string; options: Opt[] };

/** "Hùng, Lan, Tuấn và 5 người khác"; tap to see everyone. */
function Voters({ names }: { names: string[] }) {
  const [all, setAll] = useState(false);
  if (!names.length) return null;
  const shown = all ? names : names.slice(0, 3);
  const more = names.length - shown.length;
  return (
    <p className="ml-9 text-[13px] text-black/60">
      {shown.join(', ')}
      {more > 0 && <> và <button type="button" onClick={() => setAll(true)} className="text-primary font-medium">{more} người khác</button></>}
    </p>
  );
}

/** Poll page for both team members (vote as themselves) and guests (vote with full name). */
export default function PollPage() {
  const { token } = useParams<{ token: string }>();
  const { ready, user, teams } = useApp();
  const router = useRouter();
  const [p, setP] = useState<PubPoll | null | undefined>(undefined);
  const [mine, setMine] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [nameErr, setNameErr] = useState('');
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [fresh, setFresh] = useState(false);
  const [askClose, setAskClose] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [addPick, setAddPick] = useState<PollPick>({});
  const [addErr, setAddErr] = useState('');
  const [adding, setAdding] = useState(false);
  const [delAsk, setDelAsk] = useState<Opt | null>(null);
  const [editing, setEditing] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [titleErr, setTitleErr] = useState('');
  const [askDelete, setAskDelete] = useState(false);
  const link = useLinkOpen(token);

  const team = p ? teams.find((t) => t.id === p.poll.team_id) : undefined;
  const asMember = !!user && !!team;
  const host = canHost(team?.role);
  const key = p ? `cl.vote.${p.poll.id}` : '';

  const load = useCallback(async () => {
    const { data } = await supabase.rpc('public_poll', { p_token: token });
    setP((data as PubPoll) ?? null);
  }, [token]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => setFresh(new URLSearchParams(location.search).has('new')), []);

  useEffect(() => {
    if (!p || !ready) return;
    if (asMember) {
      supabase.from('poll_votes').select('option_id').eq('user_id', user!.id).in('option_id', p.options.map((o) => o.id))
        .then(({ data }) => setMine((data ?? []).map((v) => v.option_id)));
    } else {
      try {
        const saved = JSON.parse(localStorage.getItem(key) ?? localStorage.getItem(`cl.vote.${token}`) ?? '{}');
        setMine(saved.options ?? []);
        if (saved.name) setName(saved.name);
      } catch {}
    }
  }, [p, ready, asMember, user, key, token]);

  if (link?.state === 'revoked') return <LinkGone revoked expired={link.expired} />;
  if (p === undefined) return <Page><Block className="text-center mt-24"><Preloader /></Block></Page>;
  if (p === null) return <LinkGone />;

  const closed = !!p.poll.closed_at;
  const setClosed = async (on: boolean) => {
    setAskClose(false);
    const { error } = await supabase.from('polls').update({ closed_at: on ? new Date().toISOString() : null }).eq('id', p.poll.id);
    if (error) return setErr(errorText(error));
    load();
  };

  const toggle = async (o: Opt) => {
    if (closed) return;
    const on = !mine.includes(o.id);
    setErr(''); setNameErr('');
    if (asMember) {
      const { error } = on
        ? await supabase.from('poll_votes').insert({ option_id: o.id, user_id: user!.id })
        : await supabase.from('poll_votes').delete().eq('option_id', o.id).eq('user_id', user!.id);
      if (error) return setErr(errorText(error));
    } else {
      if (on && !name.trim()) {
        document.querySelector<HTMLInputElement>('input[name="guest-name"]')?.focus(); // scrolls it into view on phones
        return setNameErr('Nhập tên trước khi chọn ngày, để host biết ai đi.');
      }
      const { error } = await supabase.rpc('guest_vote', { p_token: token, p_option: o.id, p_name: name, p_device: guestDeviceId(), p_on: on });
      if (error?.message.includes('name_taken')) return setNameErr(nameTakenMsg(name));
      if (error) return setErr(errorText(error));
    }
    const next = on ? [...mine, o.id] : mine.filter((x) => x !== o.id);
    setMine(next);
    if (!asMember) try { localStorage.setItem(key, JSON.stringify({ name, options: next })); } catch {}
    load();
  };

  const share = async () => {
    if (host) return setShareOpen(true);
    const r = await shareLink(p.poll.title, `${p.poll.title} Chọn ngày bạn đi được ở đây:`, `${location.origin}/v/${token}`);
    if (r === 'copied') setMsg(COPIED_MSG);
  };
  const max = Math.max(0, ...p.options.map((o) => o.votes.length));
  // A bare date next to "CN · Chiều" reads like missing info, so say "Cả ngày" when the poll mixes them.
  const mixed = p.options.some((o) => optTime(o));
  const label = (o: Opt) => `${fmtDate(o.day)}${optTime(o) ? ` · ${optTime(o)}` : mixed ? ' · Cả ngày' : ''}`;
  const isTop = (o: Opt) => max >= 2 && o.votes.length === max;
  // What each day already has, shown in the add sheet.
  const taken = p.options.reduce<Record<string, string[]>>((m, o) => ({ ...m, [o.day]: [...(m[o.day] ?? []), optTime(o) || 'Cả ngày'] }), {});
  // The host adds any time; members add up to 2 options each when the host allows it. Guests only vote.
  const canAdd = !closed && asMember && (host || !!p.poll.allow_add);
  const addLeft = host ? Infinity : Math.max(0, 2 - p.options.filter((o) => o.added_by === user?.id).length);
  const addCount = pickOptions(addPick).length;
  const openAdd = () => { setAddPick({}); setAddErr(''); setAddOpen(true); };
  const addDays = async () => {
    if (pickBadTime(addPick)) return setAddErr('Có khung giờ kết thúc trước giờ bắt đầu.');
    if (addCount > addLeft) return setAddErr(`Bạn chỉ thêm được ${addLeft} lựa chọn nữa.`);
    setAdding(true);
    const { data, error } = await supabase.rpc('poll_add_options', { p_poll: p.poll.id, p_items: pickOptions(addPick) });
    setAdding(false);
    if (error) return setAddErr(error.message.includes('add_limit') ? 'Bạn đã thêm đủ 2 lựa chọn.' : error.message.includes('poll_closed') ? 'Vote đã đóng.' : errorText(error));
    setAddOpen(false);
    setMsg(data ? '' : 'Các lựa chọn này đã có trong vote.');
    load();
  };
  const removeOption = async (o: Opt) => {
    const { error } = await supabase.from('poll_options').delete().eq('id', o.id);
    if (error) return setErr(errorText(error));
    load();
  };
  // Host edit mode: rename the poll and delete any option.
  const cancelEdit = () => { setEditing(false); setTitleErr(''); };
  const startEdit = () => { setTitleDraft(p.poll.title); setTitleErr(''); setErr(''); setEditing(true); };
  const finishEdit = async () => {
    const t = titleDraft.trim();
    if (!t) return setTitleErr('Nhập tên vote.');
    if (t !== p.poll.title) {
      const { error } = await supabase.from('polls').update({ title: t }).eq('id', p.poll.id);
      if (error) return setTitleErr(errorText(error));
    }
    setEditing(false);
    load();
  };
  // Options and votes go with it (cascade); sessions made from it stay. Its links then open "Không tìm thấy trang".
  const deletePoll = async () => {
    const { error } = await supabase.from('polls').delete().eq('id', p.poll.id);
    if (error) return setTitleErr(errorText(error));
    router.replace('/buoi?tab=polls');
  };
  const setAllowAdd = async (on: boolean) => {
    const { error } = await supabase.from('polls').update({ allow_add: on }).eq('id', p.poll.id);
    if (error) return setErr(errorText(error));
    load();
  };

  return (
    <Page className="pb-[calc(env(safe-area-inset-bottom)+32px)]">
      <PullToRefresh onRefresh={load} />
      <Navbar left={editing ? <GlassButton onClick={cancelEdit} className="ml-2">Hủy</GlassButton> : asMember ? <BackButton onClick={() => router.push('/buoi')} /> : undefined}
        right={editing ? <GlassButton prominent onClick={finishEdit} className="mr-2">Xong</GlassButton>
          : <span className="flex items-center gap-2 mr-2">
            {host && <GlassButton onClick={startEdit}>Sửa</GlassButton>}
            <GlassButton onClick={share} label="Chia sẻ" className="!px-0 w-11"><IconShare /></GlassButton>
          </span>} />
      <div className="px-4 pt-1 pb-2">
        <p className="text-[15px] text-black/60">{p.team_name} · Vote lịch</p>
        {editing
          ? <input aria-label="Tên vote" value={titleDraft} maxLength={80} onChange={(e) => { setTitleDraft(e.target.value); setTitleErr(''); }}
            className="ios-field mt-1 w-full h-12 !bg-white text-[22px] font-bold" />
          : <h1 className="text-[28px] leading-tight font-bold tracking-tight">{p.poll.title}</h1>}
      </div>
      {editing && <FieldError>{titleErr}</FieldError>}
      {editing && <p className="px-4 pb-1 text-[15px] text-black/60">Xóa lựa chọn có hiệu lực ngay. Tên vote lưu khi bấm Xong.</p>}

      <InviteCard invite={link?.invite} token={token} back={`/v/${token}`} what="vote" />
      {closed && (
        <p className="mx-4 mt-2 rounded-xl bg-black/5 px-4 py-3 text-[15px] text-black/60">Vote đã đóng. Kết quả bên dưới là chốt cuối.</p>
      )}
      {fresh && host && !closed && !editing && (
        <div className="mx-4 mt-2 rounded-2xl bg-white p-4">
          <p className="text-[17px] font-semibold">Đã tạo vote</p>
          <p className="mt-1 text-[15px] text-black/60">Gửi link vào nhóm chat để mọi người chọn ngày đi được.</p>
          <Button large rounded className="mt-3" onClick={share}>Chia sẻ link vote</Button>
        </div>
      )}
      {msg && <p className="px-8 pt-2 text-[15px] text-black/60">{msg}</p>}

      {!asMember && !closed && (
        <>
          {!user && (
            <p className="px-8 mt-3 -mb-4 text-[15px] text-black/60">
              Đã ở trong team? <Link href={`/login?next=${encodeURIComponent(`/v/${token}`)}`} className="text-primary font-medium">Đăng nhập</Link> để không phải nhập tên.
            </p>
          )}
          <List strong inset>
            <ListInput name="guest-name" label="Tên của bạn" placeholder="VD: Tuấn" value={name} onChange={(e) => { setName(e.target.value); setNameErr(''); }} />
          </List>
          <FieldError>{nameErr}</FieldError>
          {!user && <p className="px-8 -mt-6 text-[13px] text-black/60">Người gửi link thấy tên bạn, loại máy và giờ bạn mở link.</p>}
        </>
      )}

      <SectionTitle>{editing ? 'Các lựa chọn' : closed ? 'Kết quả' : 'Bạn đi được hôm nào?'}</SectionTitle>
      {!closed && !editing && <Footnote under="title">{host ? 'Chọn được nhiều ngày, bấm là lưu.' : 'Chọn được nhiều ngày, bấm là lưu. Vote chưa phải đăng ký buổi.'}</Footnote>}
      {editing ? (
        <List strong inset className="!mt-0">
          {p.options.map((o) => (
            <li key={o.id} className="px-4 py-1.5 min-h-11 flex items-center gap-3 [&:not(:first-child)]:border-t border-black/10">
              <span className="flex-1 min-w-0">
                <span className="block text-[17px]">{label(o)}</span>
                <span className="block text-[13px] text-black/60">{o.votes.length} người chọn{o.session_token ? ' · đã tạo buổi' : ''}{o.added_name ? ` · ${o.added_name} thêm` : ''}</span>
              </span>
              <button type="button" disabled={p.options.length === 1} onClick={() => setDelAsk(o)}
                className="h-11 px-3 text-[15px] font-medium text-red-700 active:opacity-60 disabled:opacity-30">Xóa</button>
            </li>
          ))}
        </List>
      ) : (
      <List strong inset className="!mt-0">
        {p.options.map((o) => {
          const on = mine.includes(o.id);
          const top = isTop(o);
          return (
            <li key={o.id} className="px-4 py-3 space-y-2 [&:not(:first-child)]:border-t border-black/10">
              <button type="button" onClick={() => toggle(o)} aria-pressed={on} disabled={closed} className="w-full min-h-11 flex items-center gap-3 text-left disabled:cursor-default">
                <span className={`w-6 h-6 shrink-0 rounded-full grid place-items-center ${on ? 'bg-primary text-white' : 'border-[1.5px] border-black/25'}`}>
                  {on && <IconCheck className="w-4 h-4" />}
                </span>
                <span className="flex-1 text-[17px]">
                  {label(o)}
                  {top && <span className="ml-2 align-middle inline-block rounded-full bg-primary/12 px-2 py-0.5 text-[13px] font-semibold text-primary">Đông nhất</span>}
                </span>
                <span className={`tabular text-[17px] ${top ? 'font-semibold' : 'text-black/60'}`}>{o.votes.length}<span className="sr-only"> người chọn</span></span>
              </button>
              <div className="ml-9 h-1.5 rounded-full bg-black/6 overflow-hidden">
                <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${max ? (o.votes.length / max) * 100 : 0}%` }} />
              </div>
              {host && !o.session_token && !top && o.votes.length > 0 ? (
                <div className="flex items-start justify-between gap-2">
                  <Voters names={o.votes.map((v) => v.name)} />
                  <button type="button" onClick={() => router.push(`/buoi/moi?from=${o.id}`)} className="shrink-0 h-11 -my-3 px-2 text-[15px] font-medium text-primary active:opacity-60">Tạo buổi</button>
                </div>
              ) : <Voters names={o.votes.map((v) => v.name)} />}
              {o.added_by && (
                <div className="ml-9 flex items-center justify-between gap-2">
                  <span className="text-[13px] text-black/60 truncate">{o.added_name ?? 'Thành viên'} thêm</span>
                  {!closed && (host || o.added_by === user?.id) && (
                    <button type="button" onClick={() => setDelAsk(o)} className="h-11 -my-2 px-2 text-[15px] text-red-700 active:opacity-60">Xóa</button>
                  )}
                </div>
              )}
              {o.session_token ? (
                <Link href={`/b/${o.session_token}`}
                  className="ml-9 flex h-11 items-center justify-center rounded-xl bg-primary/12 text-[15px] font-semibold text-primary active:opacity-60">Xem buổi đã tạo</Link>
              ) : host && top && (
                <button type="button" onClick={() => router.push(`/buoi/moi?from=${o.id}`)}
                  className="ml-9 w-[calc(100%-36px)] h-11 rounded-xl bg-primary/12 text-[15px] font-semibold text-primary active:opacity-60">Tạo buổi từ ngày này</button>
              )}
            </li>
          );
        })}
      </List>
      )}
      {editing && p.options.length === 1 && <Footnote>Vote cần ít nhất 1 lựa chọn.</Footnote>}
      {canAdd && !editing && (addLeft > 0
        ? <button type="button" onClick={openAdd} className="block mx-4 -mt-4 mb-6 w-[calc(100%-32px)] h-11 rounded-xl bg-white text-[17px] font-medium text-primary active:bg-black/5">{host ? '+ Thêm ngày' : '+ Thêm ngày khác'}</button>
        : <p className="px-8 -mt-4 mb-6 text-[13px] text-black/60">Bạn đã thêm đủ 2 lựa chọn. Xóa bớt nếu muốn thêm ngày khác.</p>)}
      <FieldError>{err}</FieldError>
      {canAdd && <AppSheet opened={addOpen} onClose={() => setAddOpen(false)} title={host ? 'Thêm ngày' : 'Thêm ngày khác'}
        action={<SheetAction onClick={addDays} disabled={adding || !addCount || addCount > addLeft || pickBadTime(addPick)}>Thêm</SheetAction>}>
        <p className="px-8 pt-2 pb-3 text-[15px] text-black/60">
          {host ? 'Bấm ngày để thêm. Lựa chọn đã có sẽ được bỏ qua.'
            : <><span className={`tabular ${addCount > addLeft ? 'text-red-700 font-medium' : ''}`}>Đã chọn {addCount}/{addLeft}.</span> Bạn được tính là đi được ngày mình thêm.</>}
        </p>
        {addErr && <p role="alert" className="px-8 pb-3 text-[15px] text-red-700">{addErr}</p>}
        <PollDayPicker value={addPick} taken={taken} onChange={(v) => { setAddPick(v); setAddErr(''); }} />
      </AppSheet>}
      <Confirm opened={!!delAsk} onClose={() => setDelAsk(null)} danger confirmLabel="Xóa"
        title="Xóa lựa chọn này?"
        text={delAsk ? `${label(delAsk)}${delAsk.votes.length
          ? ` đang có ${delAsk.votes.length} người chọn: ${delAsk.votes.slice(0, 3).map((v) => v.name).join(', ')}${delAsk.votes.length > 3 ? '…' : ''}. Xóa thì các lượt chọn này mất.`
          : '.'}${delAsk.session_token ? ' Buổi đã tạo từ ngày này vẫn giữ nguyên.' : ''}` : ''}
        onConfirm={() => { if (delAsk) removeOption(delAsk); }} />
      <TopLayer>
        <Dialog opened={askClose} onBackdropClick={() => setAskClose(false)} title="Đóng vote?"
          content="Mọi người không chọn hay bỏ chọn được nữa. Bạn vẫn tạo buổi từ ngày đã vote được, và mở lại được."
          buttons={<>
            <DialogButton onClick={() => setAskClose(false)}>Không</DialogButton>
            <DialogButton strong onClick={() => setClosed(true)}>Đóng vote</DialogButton>
          </>} />
      </TopLayer>
      {!closed && !editing && !host && <Footnote>Host tạo buổi từ ngày bạn chọn thì bạn có tên sẵn. Không đi được thì vào buổi bấm Hủy trước hạn.</Footnote>}
      {editing && !closed && (
        <>
          <List strong inset className="!mb-2">
            <ListItem title="Cho thành viên thêm ngày" after={<Toggle checked={!!p.poll.allow_add} onChange={() => setAllowAdd(!p.poll.allow_add)} />} />
          </List>
          <Footnote>{ALLOW_ADD_NOTE}</Footnote>
        </>
      )}
      {editing && <DangerRow onClick={() => setAskDelete(true)}>Xóa vote</DangerRow>}
      <Confirm opened={askDelete} onClose={() => setAskDelete(false)} danger confirmLabel="Xóa vote"
        title="Xóa vote này?"
        text={`Mọi lựa chọn và lượt vote sẽ mất, link vote không mở được nữa.${p.options.some((o) => o.session_token) ? ' Buổi đã tạo từ vote vẫn giữ nguyên.' : ''} Không hoàn tác được.`}
        onConfirm={deletePoll} />
      {host && !editing && (
        <button type="button" onClick={() => (closed ? setClosed(false) : setAskClose(true))}
          className={`block mx-4 mt-6 w-[calc(100%-32px)] h-11 rounded-xl bg-white text-[17px] active:bg-black/5 ${closed ? 'text-primary' : 'text-black'}`}>{closed ? 'Mở lại vote' : 'Đóng vote'}</button>
      )}
      {host && (
        <ShareSheet opened={shareOpen} onClose={() => setShareOpen(false)} kind="v" target={p.poll.id}
          title={p.poll.title} text={`${p.poll.title} Chọn ngày bạn đi được ở đây:`} canInvite onChanged={() => router.refresh()} />
      )}
    </Page>
  );
}
