'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Block, Button, Checkbox, Glass, Link, List, ListInput, ListItem, Navbar, Page, Preloader, Stepper, Toggle } from 'konsta/react';
import { BackButton } from '@/components/Glass';
import { ActionRow, AiNote, AppSheet, ChoiceButton, Confirm, FieldError, Footnote, IconButton, SectionTitle, SheetAction, TimeSelect } from '@/components/Sections';
import { IconClose, IconPersonPlus, IconPlus } from '@/components/Icons';
import { nameTakenMsg, parseNames } from '@/lib/names';
import { takeDraft } from '@/lib/ai';
import { useApp } from '@/lib/app-context';
import { logAction } from '@/lib/share';
import { supabase } from '@/lib/supabase';
import { useLoad } from '@/lib/useLoad';
import { courtPrice, fmt, splitBy } from '@/lib/money';
import { fromHHMM, parseK, toHHMM, toK } from '@/lib/format';
import { choiceFromSession, closeSession, loadSession, regName, sortRegs, type SessionBankChoice } from '@/lib/session';
import BankPicker from '@/components/BankPicker';
import { shuttleImg } from '@/lib/venue';
import type { Shuttle } from '@/lib/types';

/** isNew: typed here, not one of the team's shuttle types (admin may save it to the team, else admins get a suggestion). */
type Line = { shuttle_id: string | null; name: string; tube_price: number; qty: string; image: string | null; isNew?: boolean };
const field = 'ios-field tabular text-right';
/** 90 → "1 giờ 30 phút" */
const dur = (m: number) => [Math.floor(m / 60) && `${Math.floor(m / 60)} giờ`, m % 60 && `${m % 60} phút`].filter(Boolean).join(' ');

/** − 12 + : Konsta's large Stepper with a typeable number in the middle. */
function QtyStepper({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const n = Number(value) || 0;
  const ref = useRef<HTMLElement>(null);
  // Konsta renders − and + as bare <span role="button">: name them (and the number) for screen readers.
  useEffect(() => {
    const [minus, plus] = ref.current?.querySelectorAll('[role="button"]') ?? [];
    minus?.setAttribute('aria-label', `Bớt ${label}`);
    plus?.setAttribute('aria-label', `Thêm ${label}`);
    ref.current?.querySelector('input')?.setAttribute('aria-label', `Số quả ${label}`);
  }, [label]);
  return (
    <Stepper ref={ref} large rounded outline input inputType="text" inputPlaceholder="0" value={value === '' ? undefined : n}
      colors={{
        textIos: 'text-black dark:text-white/92', outlineBorderIos: 'border-black/10 dark:border-white/15', outlineBgIos: 'bg-black/[0.04] active:bg-black/10 dark:bg-white/10 dark:active:bg-white/20',
        textMaterial: 'text-black dark:text-white/92', outlineBorderMaterial: 'border-black/10 dark:border-white/15', outlineBgMaterial: 'bg-black/[0.04] active:bg-black/10 dark:bg-white/10 dark:active:bg-white/20',
      }}
      onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange(e.target.value.replace(/\D/g, ''))}
      onMinus={() => onChange(String(Math.max(0, n - 1)))} onPlus={() => onChange(String(n + 1))} />
  );
}

/** "Hùng, Lan và 3 người khác" */
const names = (xs: string[]) => (xs.length <= 2 ? xs.join(', ') : `${xs.slice(0, 2).join(', ')} và ${xs.length - 2} người khác`);

/** Close the session in under 30 s: type shuttle counts, prices are prefilled, summary updates live.
 *  Also: courts booked longer at the court (+30 phút / +1 giờ), a shuttle type the team does not have,
 *  and some people covering the court or shuttle cost for everyone. */
export default function CloseSession() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { team, user } = useApp();
  const isAdmin = team?.role === 'admin';
  const { data: d, loading, reload } = useLoad(() => loadSession(id), [id]);
  const [ai] = useState(() => takeDraft('close'));
  const [toAdd, setToAdd] = useState<string[]>(ai?.addPeople ?? []);
  const inited = useRef(false);
  const [lines, setLines] = useState<Line[]>([]);
  const [courtK, setCourtK] = useState<Record<string, string>>({}); // court prices in thousands, as typed
  const [courtEnd, setCourtEnd] = useState<Record<string, number>>({}); // end time, when booked longer or shorter
  const [noPrice, setNoPrice] = useState<Record<string, boolean>>({}); // added hours the venue's table has no price for
  const [editPrices, setEditPrices] = useState(false);
  const [courtPayers, setCourtPayers] = useState<string[]>([]);
  const [shuttlePayers, setShuttlePayers] = useState<string[]>([]);
  const [bankChoice, setBankChoice] = useState<SessionBankChoice | null>(null);
  const [payFor, setPayFor] = useState<'court' | 'shuttle' | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [newOpen, setNewOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPrice, setNewPrice] = useState('');
  const [newSave, setNewSave] = useState(true);
  const [newErr, setNewErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [askZero, setAskZero] = useState(false);
  const [saveErr, setSaveErr] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [addText, setAddText] = useState('');
  const [addErr, setAddErr] = useState('');

  useEffect(() => {
    if (!d || inited.current) return; // set up once: a reload after adding someone keeps what was typed
    inited.current = true;
    supabase.from('shuttles').select('*').eq('team_id', d.session.team_id).eq('active', true).order('name').then(({ data }) => {
      const team = (data as Shuttle[]) ?? [];
      // Reopened session keeps its own snapshot; otherwise start from team prices.
      const fromTeam: Line[] = team.map((s) => {
        const prev = d.shuttlesUsed.find((u) => u.shuttle_id === s.id);
        const aiQty = ai?.qty[s.id];
        return { shuttle_id: s.id, name: s.name, tube_price: prev?.tube_price ?? s.tube_price, qty: aiQty ? String(aiQty) : prev ? String(prev.qty) : '', image: shuttleImg(s.image_path) };
      });
      // Used last time but not (or no longer) a team type: keep it so reopening loses nothing.
      const extra: Line[] = d.shuttlesUsed.filter((u) => !team.some((s) => s.id === u.shuttle_id))
        .map((u) => ({ shuttle_id: null, name: u.name, tube_price: u.tube_price, qty: String(u.qty), image: null }));
      setLines([...fromTeam, ...extra]);
    });
    const base = d.courts.map((c) => c.actual_price ?? c.est_price);
    const total = ai?.courtTotal;
    // Court total said to the assistant: split over the courts in proportion to their estimates, in whole thousands.
    let prices = base;
    if (total && d.courts.length) {
      const sum = base.reduce((a, b) => a + b, 0);
      prices = base.map((b) => Math.round((sum ? (total * b) / sum : total / base.length) / 1000) * 1000);
      prices[prices.length - 1] += total - prices.reduce((a, b) => a + b, 0);
    }
    setCourtK(Object.fromEntries(d.courts.map((c, i) => [c.id!, toK(prices[i])])));
    setCourtPayers(d.session.court_payers ?? []);
    setShuttlePayers(d.session.shuttle_payers ?? []);
    setBankChoice(choiceFromSession(d.session));
  }, [d, ai]);

  const addGuest = async (name: string) => {
    if (!d) return;
    const { data: { user } } = await supabase.auth.getUser();
    const { error } = await supabase.from('registrations').insert({ guest_name: name, session_id: d.session.id, added_by: user!.id, is_walkin: d.session.status !== 'open' });
    if (error) return;
    await logAction(d.session.team_id, d.session.id, 'add_person', { name });
    setToAdd((xs) => xs.filter((x) => x !== name));
    reload();
  };

  // Walk-ins added right here (going to the session page would lose what was typed on this screen).
  const addPeople = async () => {
    if (!d) return;
    const { names: guests, dupes } = parseNames(addText, d.regs.map((r) => regName(r, d.members)));
    if (dupes.length) return setAddErr(nameTakenMsg(dupes[0]));
    if (!guests.length) return setAddErr('Nhập tên người đến thêm.');
    const { data: { user } } = await supabase.auth.getUser();
    const { error } = await supabase.from('registrations').insert(guests.map((name) => ({ guest_name: name, session_id: d.session.id, added_by: user!.id, is_walkin: true })));
    if (error) return setAddErr('Chưa thêm được, thử lại nhé.');
    for (const name of guests) await logAction(d.session.team_id, d.session.id, 'add_person', { name });
    setAddText(''); setAddOpen(false); reload();
  };
  const addMember = async (userId: string, name: string) => {
    if (!d) return;
    const { data: { user } } = await supabase.auth.getUser();
    const { error } = await supabase.from('registrations').insert({ user_id: userId, session_id: d.session.id, added_by: user!.id, is_walkin: true });
    if (error) return setAddErr('Chưa thêm được, thử lại nhé.');
    await logAction(d.session.team_id, d.session.id, 'add_person', { name });
    setAddOpen(false); reload();
  };

  const courtSum = useMemo(() => d?.courts.reduce((t, c) => t + parseK(courtK[c.id!] ?? ''), 0) ?? 0, [d, courtK]);
  const used = lines.map((l) => ({ tube_price: l.tube_price, qty: Number(l.qty) || 0 }));
  const regIds = d?.regs.map((r) => r.id) ?? [];
  const shares = splitBy(regIds, used, courtSum, { court: courtPayers, shuttle: shuttlePayers });
  const totalQty = lines.reduce((t, l) => t + (Number(l.qty) || 0), 0);
  const back = () => router.push(`/buoi/${id}`);

  if (!d) return <Page><Navbar title="Tính tiền" left={<BackButton onClick={back} />} /><Block className="text-center">{loading ? <Preloader /> : 'Không tìm thấy buổi này.'}</Block></Page>;

  const slots = d.venue?.venue_prices ?? [];
  const regsSorted = sortRegs(d.regs, d.session.host_id, d.cohosts);
  const nameOf = (rid: string) => { const r = d.regs.find((x) => x.id === rid); return r ? regName(r, d.members) : '?'; };
  const livePayers = (p: string[]) => p.filter((x) => regIds.includes(x));
  // People grouped by what they pay: one group = everyone pays the same.
  const groups = [...new Set([...shares.values()].map((s) => s.total))].sort((a, b) => b - a)
    .map((total) => ({ total, ids: regsSorted.map((r) => r.id).filter((rid) => shares.get(rid)?.total === total) }));
  const one = groups.length <= 1 ? shares.get(regIds[0]) : null;

  const endOf = (c: (typeof d.courts)[number]) => courtEnd[c.id!] ?? c.end_min;
  // Booked longer or shorter at the court: add (or take off) what the venue's table charges for that time.
  const setEnd = (c: (typeof d.courts)[number], end: number) => {
    const old = endOf(c);
    if (end <= c.start_min || end === old) return;
    const diff = end > old ? courtPrice(slots, old, end) : courtPrice(slots, end, old);
    setCourtEnd({ ...courtEnd, [c.id!]: end });
    if (diff === null) { setNoPrice({ ...noPrice, [c.id!]: end !== c.end_min }); return; }
    setNoPrice({ ...noPrice, [c.id!]: false });
    setCourtK({ ...courtK, [c.id!]: toK(Math.max(0, parseK(courtK[c.id!] ?? '') + (end > old ? diff : -diff))) });
  };

  const addShuttle = () => {
    const name = newName.trim();
    const price = parseK(newPrice);
    if (!name || !price) return setNewErr('Nhập tên và giá một lốc.');
    if (lines.some((l) => l.name.trim().toLowerCase() === name.toLowerCase())) return setNewErr('Loại cầu này đã có ở trên, nhập số quả ở đó nhé.');
    setLines([...lines, { shuttle_id: null, name, tube_price: price, qty: '', image: null, isNew: true }]);
    setNewOpen(false); setNewName(''); setNewPrice(''); setNewErr('');
  };

  const save = async () => {
    setBusy(true);
    setSaveErr('');
    try {
    // New shuttle types: an admin may add them to the team now; otherwise admins get a suggestion.
    const final = [...lines];
    for (const [i, l] of final.entries()) {
      if (!l.isNew || !(Number(l.qty) > 0) || !(isAdmin && newSave)) continue;
      const { data } = await supabase.from('shuttles').insert({ team_id: d.session.team_id, name: l.name, tube_price: l.tube_price, active: true }).select('id').single();
      if (data) final[i] = { ...l, shuttle_id: data.id, isNew: false };
    }
    await closeSession(d,
      final.map((l) => ({ shuttle_id: l.shuttle_id, name: l.name, tube_price: l.tube_price, qty: Number(l.qty) || 0 })),
      Object.fromEntries(Object.entries(courtK).map(([k, v]) => [k, parseK(v)])),
      { courtEnd, payers: { court: livePayers(courtPayers), shuttle: livePayers(shuttlePayers) }, newShuttles: final.filter((l) => l.isNew && Number(l.qty) > 0), bank: bankChoice ?? undefined });
    router.replace(`/buoi/${id}/thu-tien`);
    } catch {
      setSaveErr('Chưa lưu được, kiểm tra mạng rồi bấm lại.');
      setBusy(false);
    }
  };
  const setLine = (i: number, patch: Partial<Line>) => setLines(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const openPayers = (k: 'court' | 'shuttle') => { setPicked(livePayers(k === 'court' ? courtPayers : shuttlePayers)); setPayFor(k); };
  const donePayers = () => { (payFor === 'court' ? setCourtPayers : setShuttlePayers)(picked); setPayFor(null); };
  const payersLabel = (p: string[]) => (livePayers(p).length ? names(livePayers(p).map(nameOf)) : 'Mọi người chia đều');

  return (
    <Page className="pb-[calc(env(safe-area-inset-bottom)+260px)]">
      <Navbar title="Tính tiền" left={<BackButton onClick={back} />} />
      {ai && <AiNote verb="Tính tiền" />}
      {ai?.courtTotal && !d.courts.length && <p className="mx-4 mt-2 text-[15px] text-amber-800 dark:text-amber-400">Buổi này chưa có sân nên chưa ghi được tiền sân {fmt(ai.courtTotal)}. Thêm sân ở trang buổi trước nhé.</p>}
      {toAdd.length > 0 && (
        <List strong inset dividers>
          {toAdd.map((n) => <ActionRow key={n} onClick={() => addGuest(n)}>Thêm {n} vào danh sách</ActionRow>)}
        </List>
      )}

      <SectionTitle action={<IconButton label="Thêm loại cầu khác" onClick={() => { setNewOpen(true); setNewErr(''); }}><IconPlus /></IconButton>}>Số quả đã dùng</SectionTitle>
      <List strong inset dividers className="!mt-0">
        {lines.map((l, i) => (
          <ListItem key={l.name} strongTitle={false}
            media={l.image ? <img src={l.image} alt="" className="w-10 h-10 rounded-lg object-cover" /> : undefined}
            // Konsta's title column does not shrink: cap it so a long name ends in "…" and the stepper stays on screen.
            title={<span className={`flex items-center gap-2 ${l.image ? 'max-w-[calc(100vw-280px)]' : 'max-w-[calc(100vw-224px)]'}`}><span className="truncate">{l.name}</span>
              {l.isNew && <Link iconOnly component="button" type="button" aria-label={`Bỏ loại ${l.name}`} onClick={() => setLines(lines.filter((_, j) => j !== i))}
                colors={{ textIos: 'text-black/60 dark:text-white/60', textMaterial: 'text-black/60 dark:text-white/60' }} className="w-11 h-11 -my-3 shrink-0"><IconClose className="w-5 h-5" /></Link>}</span>}
            subtitle={<span className="flex items-center gap-3 tabular text-black/60 dark:text-white/60">{fmt(l.tube_price)}/lốc
              <Button clear inline rounded aria-label={`Thêm một lốc ${l.name}`} onClick={() => setLine(i, { qty: String((Number(l.qty) || 0) + 12) })}
                className="!h-11 -my-3 !px-1 font-semibold">+1 lốc</Button></span>}
            after={<QtyStepper label={l.name} value={l.qty} onChange={(qty) => setLine(i, { qty })} />} />
        ))}
      </List>

      {d.courts.length > 0 && (
        <>
          <SectionTitle>Tiền sân</SectionTitle>
          <List strong inset className="!mt-0">
            {d.courts.map((c) => {
              const end = endOf(c);
              const delta = end - c.end_min;
              return (
                <ListItem key={c.id} title={c.label} strongTitle={false}
                  subtitle={<span className="tabular text-black/60 dark:text-white/60 whitespace-nowrap">{toHHMM(c.start_min)}–{toHHMM(end)}</span>}
                  after={
                    <label className="shrink-0 flex items-center gap-1.5">
                      <input inputMode="numeric" aria-label={`Tiền ${c.label}, nghìn đồng`} value={courtK[c.id!] ?? ''}
                        onChange={(e) => { setCourtK({ ...courtK, [c.id!]: e.target.value.replace(/\D/g, '') }); setNoPrice({ ...noPrice, [c.id!]: false }); }}
                        className={`${field} w-24`} />
                      <span className="text-[15px] text-black/60 dark:text-white/60">nghìn</span>
                    </label>}
                  innerChildren={<div className="mt-3 space-y-3">
                  <div className="grid grid-cols-3 gap-2">
                    <ChoiceButton onClick={() => setEnd(c, end + 30)}>+30 phút</ChoiceButton>
                    <ChoiceButton onClick={() => setEnd(c, end + 60)}>+1 giờ</ChoiceButton>
                    {/* Native time wheel under a chip that reads "Đến 21:30" */}
                    <ChoiceButton component="div" className="tabular whitespace-nowrap">
                      Đến {toHHMM(end)}
                      <TimeSelect label={`Giờ kết thúc ${c.label}`} value={toHHMM(end)} onChange={(v) => setEnd(c, fromHHMM(v))} className="absolute inset-0 w-full h-full opacity-0" />
                    </ChoiceButton>
                  </div>
                  {delta !== 0 && (
                    <div className="flex items-center justify-between gap-2 -mt-1">
                      <p className="text-[15px] font-medium text-primary">{delta > 0 ? 'Đặt thêm' : 'Bớt'} {dur(Math.abs(delta))}</p>
                      <Button clear inline rounded className="!h-11 -mr-2 px-2" onClick={() => setEnd(c, c.end_min)}>Về giờ cũ</Button>
                    </div>
                  )}
                  {noPrice[c.id!] && (
                    <Block strong nested colors={{ strongBgIos: 'bg-amber-100 dark:bg-amber-950/60', strongBgMaterial: 'bg-amber-100 dark:bg-amber-950/60' }} className="rounded-xl !px-3 !py-2 text-[15px] text-amber-900 dark:text-amber-200">
                      Bảng giá sân chưa có giờ này nên tiền sân chưa tự cộng. Sửa ở ô tiền bên trên nhé.
                    </Block>
                  )}
                  </div>} />
              );
            })}
          </List>
        </>
      )}

      <SectionTitle>Ai trả</SectionTitle>
      <List strong inset dividers className="!mt-0">
        <ListItem title={`${d.regs.length} người chia tiền`}
          after={<IconButton label="Thêm người" onClick={() => { setAddOpen(true); setAddErr(''); }}><IconPersonPlus /></IconButton>} />
        <ListItem link chevron title="Tiền sân" onClick={() => openPayers('court')}
          after={<span className={`truncate max-w-[55vw] ${livePayers(courtPayers).length ? 'text-primary font-medium' : 'text-black/60 dark:text-white/60'}`}>{payersLabel(courtPayers)}</span>} />
        <ListItem link chevron title="Tiền cầu" onClick={() => openPayers('shuttle')}
          after={<span className={`truncate max-w-[55vw] ${livePayers(shuttlePayers).length ? 'text-primary font-medium' : 'text-black/60 dark:text-white/60'}`}>{payersLabel(shuttlePayers)}</span>} />
      </List>

      {bankChoice && (
        <List strong inset>
          <BankPicker value={bankChoice} onChange={setBankChoice} members={d.members} hostId={d.session.host_id}
            currentUserId={user!.id} hostProfile={d.host} />
        </List>
      )}

      {lines.length > 0 && (
        <List strong inset dividers>
          <ListItem title="Sửa giá cầu cho buổi này" after={<Toggle checked={editPrices} onChange={() => setEditPrices(!editPrices)} />} />
          {editPrices && lines.map((l, i) => (
            <ListItem key={l.name} title={`${l.name} · giá lốc`}
              after={<span className="flex items-center gap-2"><input inputMode="numeric" aria-label={`Giá lốc ${l.name}, nghìn đồng`} defaultValue={toK(l.tube_price)}
                onBlur={(e) => setLine(i, { tube_price: parseK(e.target.value) })} className={`${field} w-20`} /><span className="text-black/60 dark:text-white/60">nghìn</span></span>} />
          ))}
        </List>
      )}

      {/* Live summary, pinned at the bottom (the tab bar is hidden on this screen) */}
      <Glass highlight={false} className="fixed left-4 right-4 bottom-[calc(env(safe-area-inset-bottom)+12px)] z-20 rounded-[28px] p-4 space-y-3">
        {one ? (
          <div>
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-[17px] font-semibold">Mỗi người</p>
              <p className="tabular"><span className="text-[28px] font-bold leading-none">{fmt(one.total)}</span></p>
            </div>
            <p className="text-[13px] text-black/60 dark:text-white/60 tabular truncate">Cầu {fmt(one.shuttle)} + sân {fmt(one.court)} · {d.regs.length} người · {totalQty} quả</p>
          </div>
        ) : (
          <div className="space-y-0.5">
            <p className="text-[13px] text-black/60 dark:text-white/60 tabular truncate">{d.regs.length} người · {totalQty} quả · sân {fmt(courtSum)} · có người bao</p>
            {groups.slice(0, 4).map((g) => (
              <div key={g.total} className="flex items-baseline justify-between gap-3">
                <p className="text-[15px] text-black/60 dark:text-white/60 truncate">{names(g.ids.map(nameOf))}</p>
                <p className="text-[17px] font-semibold tabular shrink-0">{fmt(g.total)}</p>
              </div>
            ))}
          </div>
        )}
        {saveErr && <p role="alert" className="text-[15px] text-red-700 dark:text-red-400">{saveErr}</p>}
        <Button large rounded disabled={busy || !d.regs.length} onClick={() => (totalQty === 0 && lines.length ? setAskZero(true) : save())}>{busy ? 'Đang tính…' : 'Tính tiền'}</Button>
      </Glass>

      <Confirm opened={askZero} onClose={() => setAskZero(false)} title="Chưa có quả cầu nào" cancelLabel="Nhập số quả" confirmLabel="Vẫn tính"
        text="Buổi này không dùng quả nào? Tính tiền bây giờ thì mọi người chỉ trả tiền sân." onConfirm={save} />

      <AppSheet opened={newOpen} onClose={() => setNewOpen(false)} title="Loại cầu khác" action={<SheetAction onClick={addShuttle}>Thêm</SheetAction>}>
        <List strong inset>
          <ListInput label="Tên cầu" placeholder="VD: Thành Công xanh" value={newName} onChange={(e) => { setNewName(e.target.value); setNewErr(''); }} />
          <ListInput label="Giá một lốc (nghìn)" inputMode="numeric" placeholder="240" value={newPrice} onChange={(e) => { setNewPrice(e.target.value.replace(/\D/g, '')); setNewErr(''); }} />
          {isAdmin && <ListItem title="Lưu vào cầu quen của team" after={<Toggle checked={newSave} onChange={() => setNewSave(!newSave)} />} />}
        </List>
        <FieldError>{newErr}</FieldError>
      </AppSheet>

      <AppSheet opened={!!payFor} onClose={() => setPayFor(null)} title={payFor === 'court' ? 'Ai bao tiền sân?' : 'Ai bao tiền cầu?'} action={<SheetAction onClick={donePayers}>Xong</SheetAction>}>
        <List strong inset dividers>
          <ListItem link chevron={false} onClick={() => setPicked([])}
            title={<>Mọi người chia đều<span className="sr-only">{!picked.length ? ', đang chọn' : ''}</span></>}
            media={<Checkbox component="span" aria-hidden checked={!picked.length} readOnly />} />
        </List>
        <List strong inset dividers className="!mt-0">
          {regsSorted.map((r) => {
            const on = picked.includes(r.id);
            return (
              <ListItem key={r.id} link chevron={false} strongTitle={false} title={<>{regName(r, d.members)}<span className="sr-only">{on ? ', đã chọn' : ''}</span></>}
                onClick={() => setPicked(on ? picked.filter((x) => x !== r.id) : [...picked, r.id])}
                media={<Checkbox component="span" aria-hidden checked={on} readOnly />} />
            );
          })}
        </List>
      </AppSheet>

      <AppSheet opened={addOpen} onClose={() => setAddOpen(false)} title="Thêm người" action={<SheetAction onClick={addPeople}>Thêm</SheetAction>}>
        <List strong inset>
          <ListInput type="textarea" label="Khách" placeholder="VD: Tuấn, Hùng, Lan" value={addText}
            onChange={(e) => { setAddText(e.target.value); setAddErr(''); }} inputClassName="!h-20 resize-none" />
        </List>
        <FieldError>{addErr}</FieldError>
        <Footnote>Nhiều người thì cách nhau bằng dấu phẩy.</Footnote>
        {d.members.some((m) => !d.regs.some((r) => r.user_id === m.user_id)) && (
          <>
            <SectionTitle>Thành viên team</SectionTitle>
            <List strong inset dividers className="!mt-0">
              {d.members.filter((m) => !d.regs.some((r) => r.user_id === m.user_id)).map((m) => {
                const nm = m.nickname || m.profiles.display_name;
                return <ActionRow key={m.user_id} onClick={() => addMember(m.user_id, nm)}>Thêm {nm}</ActionRow>;
              })}
            </List>
          </>
        )}
      </AppSheet>
    </Page>
  );
}
