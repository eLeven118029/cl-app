'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Block, Button, List, ListItem, Navbar, Page, Preloader, Toggle } from 'konsta/react';
import { BackButton } from '@/components/Glass';
import { ActionRow, AiNote, Confirm, Footnote, SectionTitle } from '@/components/Sections';
import { takeDraft } from '@/lib/ai';
import { logAction } from '@/lib/share';
import { supabase } from '@/lib/supabase';
import { useLoad } from '@/lib/useLoad';
import { fmt, split } from '@/lib/money';
import { parseK, toHHMM, toK } from '@/lib/format';
import { closeSession, loadSession } from '@/lib/session';
import { shuttleImg } from '@/lib/venue';
import type { Shuttle } from '@/lib/types';

type Line = { shuttle_id: string | null; name: string; tube_price: number; qty: string; image: string | null };
const field = 'ios-field tabular text-right';

/** − 12 + : iOS stepper with a typeable number in the middle, plus "+1 lốc" because people count tubes at the court. */
function Stepper({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const n = Number(value) || 0;
  const btn = 'w-11 h-9 grid place-items-center text-[22px] leading-none text-black/70 active:bg-black/10 disabled:opacity-30';
  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" aria-label={`Thêm một lốc ${label}`} onClick={() => onChange(String(n + 12))}
        className="h-9 px-2.5 rounded-lg bg-primary/12 text-[15px] font-semibold text-primary active:opacity-60">+1 lốc</button>
      <span className="inline-flex items-center rounded-lg bg-[rgb(118_118_128/0.12)] overflow-hidden">
        <button type="button" aria-label={`Bớt ${label}`} className={btn} disabled={n === 0} onClick={() => onChange(String(Math.max(0, n - 1)))}>−</button>
        <input inputMode="numeric" aria-label={`Số quả ${label}`} placeholder="0" value={value}
          onChange={(e) => onChange(e.target.value.replace(/\D/g, ''))}
          className="w-12 h-9 bg-transparent text-center text-[17px] font-semibold tabular outline-none border-x border-black/10" />
        <button type="button" aria-label={`Thêm ${label}`} className={btn} onClick={() => onChange(String(n + 1))}>+</button>
      </span>
    </span>
  );
}

/** Close the session in under 30 s: type shuttle counts, prices are prefilled, summary updates live. */
export default function CloseSession() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data: d, loading, reload } = useLoad(() => loadSession(id), [id]);
  const [ai] = useState(() => takeDraft('close'));
  const [toAdd, setToAdd] = useState<string[]>(ai?.addPeople ?? []);
  const inited = useRef(false);
  const [lines, setLines] = useState<Line[]>([]);
  const [courtK, setCourtK] = useState<Record<string, string>>({}); // court prices in thousands, as typed
  const [editPrices, setEditPrices] = useState(false);
  const [busy, setBusy] = useState(false);
  const [askZero, setAskZero] = useState(false);

  useEffect(() => {
    if (!d || inited.current) return; // set up once: a reload after adding someone keeps what was typed
    inited.current = true;
    supabase.from('shuttles').select('*').eq('team_id', d.session.team_id).eq('active', true).order('name').then(({ data }) => {
      const team = (data as Shuttle[]) ?? [];
      // Reopened session keeps its own snapshot; otherwise start from team prices.
      setLines(team.map((s) => {
        const prev = d.shuttlesUsed.find((u) => u.shuttle_id === s.id);
        const aiQty = ai?.qty[s.id];
        return { shuttle_id: s.id, name: s.name, tube_price: prev?.tube_price ?? s.tube_price, qty: aiQty ? String(aiQty) : prev ? String(prev.qty) : '', image: shuttleImg(s.image_path) };
      }));
    });
    const base = d.courts.map((c) => c.actual_price ?? c.est_price);
    const total = ai?.courtTotal;
    // Court total said to the assistant: split over the courts in proportion to their estimates, in whole thousands.
    let prices = base;
    if (total && d.courts.length) {
      const sum = base.reduce((a, b) => a + b, 0);
      prices = base.map((b) => Math.round((sum ? (total * b) / sum : total / base.length) / 1000) * 1000);
      prices[prices.length - 1] += total - prices.reduce((a, b) => a + b, 0);
      setEditPrices(true);
    }
    setCourtK(Object.fromEntries(d.courts.map((c, i) => [c.id!, toK(prices[i])])));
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

  const courtSum = useMemo(() => d?.courts.reduce((t, c) => t + parseK(courtK[c.id!] ?? ''), 0) ?? 0, [d, courtK]);
  const share = split(d?.regs.length ?? 0, lines.map((l) => ({ tube_price: l.tube_price, qty: Number(l.qty) || 0 })), courtSum);
  const totalQty = lines.reduce((t, l) => t + (Number(l.qty) || 0), 0);
  const back = () => router.push(`/buoi/${id}`);

  if (!d) return <Page><Navbar title="Tính tiền" left={<BackButton onClick={back} />} /><Block className="text-center">{loading ? <Preloader /> : 'Không tìm thấy buổi này.'}</Block></Page>;

  const save = async () => {
    setBusy(true);
    await closeSession(d,
      lines.map((l) => ({ shuttle_id: l.shuttle_id, name: l.name, tube_price: l.tube_price, qty: Number(l.qty) || 0 })),
      Object.fromEntries(Object.entries(courtK).map(([k, v]) => [k, parseK(v)])));
    router.replace(`/buoi/${id}/thu-tien`);
  };
  const setLine = (i: number, patch: Partial<Line>) => setLines(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  return (
    <Page className="pb-[calc(env(safe-area-inset-bottom)+230px)]">
      <Navbar title="Tính tiền" left={<BackButton onClick={back} />} />
      {ai && <AiNote verb="Tính tiền" />}
      {ai?.courtTotal && !d.courts.length && <p className="mx-4 mt-2 text-[15px] text-amber-800">Buổi này chưa có sân nên chưa ghi được tiền sân {fmt(ai.courtTotal)}. Thêm sân ở trang buổi trước nhé.</p>}
      {toAdd.length > 0 && (
        <List strong inset dividers>
          {toAdd.map((n) => <ActionRow key={n} onClick={() => addGuest(n)}>Thêm {n} vào danh sách</ActionRow>)}
        </List>
      )}

      <SectionTitle>Số quả đã dùng</SectionTitle>
      {lines.length === 0 && <p className="px-4 text-[15px] text-amber-800">Team chưa có loại cầu nào. Nhờ quản trị thêm ở tab Team, mục Sân và cầu.</p>}
      <List strong inset dividers className="!mt-0">
        {lines.map((l, i) => (
          <ListItem key={l.name} strongTitle={false}
            media={l.image ? <img src={l.image} alt="" className="w-10 h-10 rounded-lg object-cover" /> : undefined}
            title={l.name} subtitle={<span className="tabular text-black/60">{fmt(l.tube_price)}/lốc</span>}
            after={<Stepper label={l.name} value={l.qty} onChange={(qty) => setLine(i, { qty })} />} />
        ))}
      </List>

      <List strong inset dividers>
        <ListItem title={`${d.regs.length} người chia tiền`} />
        <ActionRow onClick={() => router.push(`/buoi/${id}?add=1`)}>Thêm người đến thêm</ActionRow>
      </List>
      <Footnote>Mọi người trong danh sách và người thêm sau, có mặt hay vắng đều chia như nhau.</Footnote>

      <List strong inset dividers>
        <ListItem title="Sửa giá cho buổi này" after={<Toggle checked={editPrices} onChange={() => setEditPrices(!editPrices)} />} />
        {editPrices && lines.map((l, i) => (
          <ListItem key={l.name} title={`${l.name} · giá lốc`}
            after={<span className="flex items-center gap-2"><input inputMode="numeric" aria-label={`Giá lốc ${l.name}, nghìn đồng`} defaultValue={toK(l.tube_price)}
              onBlur={(e) => setLine(i, { tube_price: parseK(e.target.value) })} className={`${field} w-20`} /><span className="text-black/60">nghìn</span></span>} />
        ))}
        {editPrices && d.courts.map((c) => (
          <ListItem key={c.id} strongTitle={false} title={c.label} subtitle={<span className="text-black/60 tabular">{toHHMM(c.start_min)}–{toHHMM(c.end_min)}</span>}
            after={<span className="flex items-center gap-2"><input inputMode="numeric" aria-label={`Tiền ${c.label}, nghìn đồng`} value={courtK[c.id!] ?? ''}
              onChange={(e) => setCourtK({ ...courtK, [c.id!]: e.target.value.replace(/\D/g, '') })} className={`${field} w-20`} /><span className="text-black/60">nghìn</span></span>} />
        ))}
      </List>
      {editPrices && <Footnote>Chỉ đổi cho buổi này, không đổi giá chung của team. Ví dụ buổi này vẫn đánh nốt lốc cũ giá cũ.</Footnote>}

      {/* Live summary, pinned at the bottom (the tab bar is hidden on this screen) */}
      <div className="fixed left-3 right-3 bottom-[calc(env(safe-area-inset-bottom)+12px)] z-20 glass rounded-[28px] p-4 space-y-3">
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[15px] text-black/60 tabular">{d.regs.length} người · {totalQty} quả cầu · sân {fmt(courtSum)}</p>
            <p className="text-[15px] text-black/60 tabular">Mỗi người: cầu {fmt(share.shuttle)} + sân {fmt(share.court)}</p>
          </div>
          <p className="text-right shrink-0"><span className="text-[28px] font-bold tabular leading-none">{fmt(share.total)}</span><span className="text-[15px] text-black/60">/người</span></p>
        </div>
        <Button large rounded disabled={busy || !d.regs.length} onClick={() => (totalQty === 0 && lines.length ? setAskZero(true) : save())}>Tính tiền</Button>
      </div>

      <Confirm opened={askZero} onClose={() => setAskZero(false)} title="Chưa có quả cầu nào" cancelLabel="Nhập số quả" confirmLabel="Vẫn tính"
        text="Buổi này không dùng quả nào? Tính tiền bây giờ thì mọi người chỉ trả tiền sân." onConfirm={save} />
    </Page>
  );
}
