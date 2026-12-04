'use client';

import { useCallback, useEffect, useState } from 'react';
import PullToRefresh from '@/components/PullToRefresh';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { Block, Button, Dialog, DialogButton, List, ListInput, ListItem, Navbar, Page, Preloader, Toggle } from 'konsta/react';
import { BackButton, GlassButton } from '@/components/Glass';
import { AppSheet, GoogleNote, Confirm, DangerRow, FieldError, Footnote, IconButton, SectionTitle, SheetAction, TopLayer } from '@/components/Sections';
import PollDayPicker, { pickBadTime, pickOptions, type PollPick } from '@/components/PollDayPicker';
import { IconCheck, IconPencil, IconPlus, IconShare } from '@/components/Icons';
import { supabase, errorText } from '@/lib/supabase';
import { canHost, useApp } from '@/lib/app-context';
import { fmtDate, optTime } from '@/lib/format';
import { nameTakenMsg, normName, sameName } from '@/lib/names';
import { guestDeviceId, isInAppBrowser } from '@/lib/device';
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
  const { ready, user, profile, teams } = useApp();
  const router = useRouter();
  const [p, setP] = useState<PubPoll | null | undefined>(undefined);
  const [mine, setMine] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [nameErr, setNameErr] = useState('');
  // A guest's first pick opens the name sheet; the pick is saved once they give a name.
  const [pending, setPending] = useState<Opt | null>(null);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [voterBusy, setVoterBusy] = useState(false);
  const [rename, setRename] = useState<{ old: string; self: boolean } | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [renameErr, setRenameErr] = useState('');
  const [dropVoter, setDropVoter] = useState<string | null>(null);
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

  // Back from Google sign-in started in the name sheet: the day they tapped comes back as ?pick=.
  useEffect(() => {
    if (!p || !ready || !user || p.poll.closed_at) return;
    const o = p.options.find((x) => x.id === new URLSearchParams(location.search).get('pick'));
    if (!o) return;
    history.replaceState(null, '', `/v/${token}`);
    if (asMember) {
      supabase.from('poll_votes').insert({ option_id: o.id, user_id: user.id })
        .then(() => { setMine((m) => (m.includes(o.id) ? m : [...m, o.id])); load(); });
    } else { setDraft(profile?.display_name ?? ''); setPending(o); }
  }, [p, ready, user, asMember, profile, token, load]);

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
      if (on && !name.trim()) { setDraft(''); setPending(o); return; }
      if (!(await guestVote(o, on, name))) return;
    }
    saved(o, on, name);
  };
  const guestVote = async (o: Opt, on: boolean, n: string) => {
    const { error } = await supabase.rpc('guest_vote', { p_token: token, p_option: o.id, p_name: n, p_device: guestDeviceId(), p_on: on });
    if (error?.message.includes('name_taken')) { setDraft(n); setNameErr(nameTakenMsg(n)); setPending(o); return false; }
    if (error) { setErr(errorText(error)); return false; }
    return true;
  };
  const saved = (o: Opt, on: boolean, n: string) => {
    const next = on ? [...mine, o.id] : mine.filter((x) => x !== o.id);
    setMine(next);
    if (!asMember) try { localStorage.setItem(key, JSON.stringify({ name: n, options: next })); } catch {}
    load();
  };
  const submitName = async () => {
    const n = draft.trim();
    if (!n) return setNameErr('Nhập tên của bạn.');
    if (!pending) return;
    setSaving(true);
    const ok = await guestVote(pending, true, n);
    setSaving(false);
    if (!ok) return;
    setName(n); setPending(null); setNameErr('');
    saved(pending, true, n);
  };

  // Everyone who voted, once each, with how many days they picked.
  const voters = [...new Map(p.options.flatMap((o) => o.votes).map((v) => [v.name.toLowerCase(), v])).values()]
    .map((v) => ({ ...v, days: p.options.filter((o) => o.votes.some((x) => x.name.toLowerCase() === v.name.toLowerCase())).length }));
  const openRename = (old: string, self: boolean) => { setRename({ old, self }); setRenameDraft(old); setRenameErr(''); };
  const doRename = async () => {
    if (!rename) return;
    const n = normName(renameDraft);
    if (!n) return setRenameErr('Nhập tên.');
    if (n === rename.old) return setRename(null);
    const clash = voters.find((v) => sameName(v.name, n) && !sameName(v.name, rename.old));
    if (clash) return setRenameErr(nameTakenMsg(clash.name));
    if (voterBusy) return;
    setVoterBusy(true);
    const { error } = rename.self
      ? await supabase.rpc('guest_rename', { p_token: token, p_device: guestDeviceId(), p_name: n })
      : await supabase.rpc('poll_voter_edit', { p_poll: p.poll.id, p_name: rename.old, p_new: n });
    setVoterBusy(false);
    if (error) return setRenameErr(error.message.includes('name_taken') ? nameTakenMsg(n) : errorText(error));
    if (rename.self) { setName(n); try { localStorage.setItem(key, JSON.stringify({ name: n, options: mine })); } catch {} }
    setRename(null);
    load();
  };
  const removeVoter = async (n: string) => {
    if (voterBusy) return;
    setVoterBusy(true);
    const { error } = await supabase.rpc('poll_voter_edit', { p_poll: p.poll.id, p_name: n });
    if (error) { setVoterBusy(false); return setErr(errorText(error)); }
    await load();
    setVoterBusy(false);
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
            {host && <GlassButton onClick={startEdit} label="Sửa vote" className="!px-0 w-11"><IconPencil /></GlassButton>}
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

      <InviteCard invite={link?.invite} token={token} back={`/v/${token}`} />
      {closed && (
        <p className="mx-4 mt-2 rounded-xl bg-black/5 px-4 py-3 text-[15px] text-black/60">Vote đã đóng.</p>
      )}
      {fresh && host && !closed && !editing && (
        <div className="mx-4 mt-2 rounded-2xl bg-white p-4">
          <p className="text-[17px] font-semibold">Đã tạo vote</p>
          <Button large rounded className="mt-3" onClick={share}>Chia sẻ link vote</Button>
        </div>
      )}
      {msg && <p className="px-8 pt-2 text-[15px] text-black/60">{msg}</p>}

      <SectionTitle action={canAdd && !editing && addLeft > 0 && (host
        ? <IconButton label="Thêm ngày" onClick={openAdd}><IconPlus /></IconButton>
        : <button type="button" onClick={openAdd} className="h-11 -my-2 -mr-1 px-1 inline-flex items-center gap-1 text-[17px] text-primary active:opacity-40"><IconPlus className="w-5 h-5" />Thêm ngày</button>)}>
        {editing ? 'Các lựa chọn' : closed ? 'Kết quả' : 'Bạn đi được hôm nào?'}</SectionTitle>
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
              {host && o.session_token ? (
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
      {editing && voters.length > 0 && (
        <>
          <SectionTitle>Người vote</SectionTitle>
          <List strong inset className="!mt-0">
            {voters.map((v) => (
              <li key={v.name} className="px-4 py-1.5 min-h-11 flex items-center gap-3 [&:not(:first-child)]:border-t border-black/10">
                <span className="flex-1 min-w-0">
                  <span className="block text-[17px] truncate">{v.name}</span>
                  <span className="block text-[13px] text-black/60">{v.days} ngày{v.is_guest ? ' · khách' : ''}</span>
                </span>
                {v.is_guest && <button type="button" onClick={() => openRename(v.name, false)} className="h-11 px-3 text-[15px] font-medium text-primary active:opacity-60">Đổi tên</button>}
                <button type="button" onClick={() => setDropVoter(v.name)} className="h-11 px-3 text-[15px] font-medium text-red-700 active:opacity-60">Xóa</button>
              </li>
            ))}
          </List>
        </>
      )}
      {!asMember && !closed && !editing && name && mine.length > 0 && (
        <div className="mx-4 -mt-4 mb-6 pl-4 pr-2 min-h-11 flex items-center justify-between gap-2 rounded-xl bg-white">
          <span className="text-[17px] truncate">Bạn: <span className="font-medium">{name}</span></span>
          <button type="button" onClick={() => openRename(name, true)} className="shrink-0 h-11 px-3 text-[15px] font-medium text-primary active:opacity-60">Đổi tên</button>
        </div>
      )}
      {canAdd && !editing && addLeft <= 0 && <p className="px-8 -mt-4 mb-6 text-[13px] text-black/60">Bạn đã thêm đủ 2 lựa chọn.</p>}
      <FieldError>{err}</FieldError>
      <AppSheet opened={!!pending} onClose={() => { setPending(null); setNameErr(''); }} title={pending ? label(pending) : ''}>
        <List strong inset>
          <ListInput label="Tên của bạn" placeholder="VD: Tuấn" value={draft} autoFocus
            onChange={(e) => { setDraft(e.target.value); setNameErr(''); }} onKeyDown={(e) => e.key === 'Enter' && submitName()} />
        </List>
        <FieldError>{nameErr}</FieldError>
        <Block className="!mt-0 space-y-1">
          <Button large rounded disabled={saving} onClick={submitName}>Đi được ngày này</Button>
          {!user && !isInAppBrowser() && (
            <><Link href={`/login?next=${encodeURIComponent(`/v/${token}?pick=${pending?.id ?? ''}`)}`}
              className="flex h-11 items-center justify-center text-[17px] text-primary active:opacity-50">Tiếp tục với Google</Link><GoogleNote /></>
          )}
        </Block>
      </AppSheet>

      <AppSheet opened={!!rename} onClose={() => setRename(null)} title="Đổi tên"
        action={<SheetAction onClick={doRename} disabled={voterBusy || !renameDraft.trim()}>Lưu</SheetAction>}>
        <List strong inset>
          <ListInput label="Tên" value={renameDraft} autoFocus onFocus={(e) => e.target.select()}
            onChange={(e) => { setRenameDraft(e.target.value); setRenameErr(''); }} onKeyDown={(e) => e.key === 'Enter' && doRename()} />
        </List>
        <FieldError>{renameErr}</FieldError>
      </AppSheet>
      <Confirm opened={!!dropVoter} onClose={() => setDropVoter(null)} danger confirmLabel="Xóa"
        title={`Xóa ${dropVoter ?? ''} khỏi vote?`}
        text={`Các ngày ${dropVoter ?? ''} đã chọn sẽ bị bỏ${p.options.some((o) => o.session_token && o.votes.some((v) => sameName(v.name, dropVoter ?? ''))) ? ', và rời khỏi buổi đã tạo' : ''}.`}
        onConfirm={() => { if (dropVoter) removeVoter(dropVoter); }} />

      {canAdd && <AppSheet opened={addOpen} onClose={() => setAddOpen(false)} title={host ? 'Thêm ngày' : 'Thêm ngày khác'}
        action={<SheetAction onClick={addDays} disabled={adding || !addCount || addCount > addLeft || pickBadTime(addPick)}>Thêm</SheetAction>}>
        {!host && <p className={`px-8 pt-2 pb-3 text-[15px] tabular ${addCount > addLeft ? 'text-red-700 font-medium' : 'text-black/60'}`}>Đã chọn {addCount}/{addLeft}.</p>}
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
          content="Mọi người không chọn hay bỏ chọn được nữa. Mở lại được."
          buttons={<>
            <DialogButton onClick={() => setAskClose(false)}>Không</DialogButton>
            <DialogButton strong onClick={() => setClosed(true)}>Đóng vote</DialogButton>
          </>} />
      </TopLayer>
      {editing && !closed && (
        <>
          <List strong inset className="!mb-2">
            <ListItem title="Cho thành viên thêm ngày" after={<Toggle checked={!!p.poll.allow_add} onChange={() => setAllowAdd(!p.poll.allow_add)} />} />
          </List>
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
