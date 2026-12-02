'use client';

import { useEffect, useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Block, Button, List, ListItem, Navbar, Page, Preloader, Toggle } from 'konsta/react';
import { BackButton } from '@/components/Glass';
import { Footnote, SectionTitle } from '@/components/Sections';
import { supabase } from '@/lib/supabase';
import { useLoad } from '@/lib/useLoad';
import { fmt, split } from '@/lib/money';
import { parseK, toHHMM } from '@/lib/format';
import { closeSession, loadSession } from '@/lib/session';
import { shuttleImg } from '@/lib/venue';
import type { Shuttle } from '@/lib/types';

type Line = { shuttle_id: string | null; name: string; tube_price: number; qty: string; image: string | null };
const field = 'ios-field tabular text-right';

/** − 12 + : iOS stepper with a typeable number in the middle. */
function Stepper({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const n = Number(value) || 0;
  const btn = 'w-9 h-8 grid place-items-center text-[22px] leading-none text-black/70 active:bg-black/10 disabled:opacity-30';
  return (
    <span className="inline-flex items-center rounded-lg bg-[rgb(118_118_128/0.12)] overflow-hidden">
      <button type="button" aria-label={`Bớt ${label}`} className={btn} disabled={n === 0} onClick={() => onChange(String(Math.max(0, n - 1)))}>−</button>
      <input inputMode="numeric" aria-label={`Số quả ${label}`} placeholder="0" value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, ''))}
        className="w-10 h-8 bg-transparent text-center text-[17px] font-semibold tabular outline-none border-x border-black/10" />
      <button type="button" aria-label={`Thêm ${label}`} className={btn} onClick={() => onChange(String(n + 1))}>+</button>
    </span>
  );
}

/** Close the session in under 30 s: type shuttle counts, prices are prefilled, summary updates live. */
export default function CloseSession() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data: d } = useLoad(() => loadSession(id), [id]);
  const [lines, setLines] = useState<Line[]>([]);
  const [courtActual, setCourtActual] = useState<Record<string, string>>({});
  const [editPrices, setEditPrices] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!d) return;
    supabase.from('shuttles').select('*').eq('team_id', d.session.team_id).eq('active', true).order('name').then(({ data }) => {
      const team = (data as Shuttle[]) ?? [];
      // Reopened session keeps its own snapshot; otherwise start from team prices.
      setLines(team.map((s) => {
        const prev = d.shuttlesUsed.find((u) => u.shuttle_id === s.id);
        return { shuttle_id: s.id, name: s.name, tube_price: prev?.tube_price ?? s.tube_price, qty: prev ? String(prev.qty) : '', image: shuttleImg(s.image_path) };
      }));
    });
    setCourtActual(Object.fromEntries(d.courts.map((c) => [c.id!, String(c.actual_price ?? c.est_price)])));
  }, [d]);

  const courtSum = useMemo(() => d?.courts.reduce((t, c) => t + (Number(courtActual[c.id!]) || 0), 0) ?? 0, [d, courtActual]);
  const share = split(d?.regs.length ?? 0, lines.map((l) => ({ tube_price: l.tube_price, qty: Number(l.qty) || 0 })), courtSum);
  const totalQty = lines.reduce((t, l) => t + (Number(l.qty) || 0), 0);

  if (!d) return <Page><Navbar title="Chốt buổi" /><Block className="text-center"><Preloader /></Block></Page>;

  const save = async () => {
    setBusy(true);
    await closeSession(d,
      lines.map((l) => ({ shuttle_id: l.shuttle_id, name: l.name, tube_price: l.tube_price, qty: Number(l.qty) || 0 })),
      Object.fromEntries(Object.entries(courtActual).map(([k, v]) => [k, Number(v) || 0])));
    router.replace(`/buoi/${id}/thu-tien`);
  };
  const setLine = (i: number, patch: Partial<Line>) => setLines(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  return (
    <Page className="pb-56">
      <Navbar title="Chốt buổi" left={<BackButton onClick={() => router.back()} />} />

      <SectionTitle>Số quả đã dùng</SectionTitle>
      {lines.length === 0 && <p className="px-4 text-[15px] text-amber-600">Team chưa có loại cầu nào. Nhờ quản trị thêm ở tab Team.</p>}
      <List strong inset dividers className="!mt-0">
        {lines.map((l, i) => (
          <ListItem key={l.name}
            media={l.image ? <img src={l.image} alt="" className="w-10 h-10 rounded-lg object-cover" /> : <span className="w-10 h-10 rounded-lg bg-black/5" />}
            title={l.name} subtitle={<span className="tabular">{fmt(l.tube_price)}/lốc</span>}
            after={<Stepper label={l.name} value={l.qty} onChange={(qty) => setLine(i, { qty })} />} />
        ))}
      </List>

      <List strong inset dividers>
        <ListItem title="Sửa giá cho buổi này" after={<Toggle checked={editPrices} onChange={() => setEditPrices(!editPrices)} />} />
        {editPrices && lines.map((l, i) => (
          <ListItem key={l.name} title={`${l.name} · giá lốc`}
            after={<input inputMode="numeric" aria-label={`Giá lốc ${l.name}`} defaultValue={l.tube_price}
              onBlur={(e) => setLine(i, { tube_price: parseK(e.target.value) })} className={`${field} w-28`} />} />
        ))}
        {editPrices && d.courts.map((c) => (
          <ListItem key={c.id} title={c.label} subtitle={`${toHHMM(c.start_min)}–${toHHMM(c.end_min)}`}
            after={<input inputMode="numeric" aria-label={`Tiền ${c.label}`} value={courtActual[c.id!] ?? ''}
              onChange={(e) => setCourtActual({ ...courtActual, [c.id!]: e.target.value.replace(/\D/g, '') })} className={`${field} w-28`} />} />
        ))}
      </List>
      <Footnote>{editPrices
        ? 'Chỉ đổi cho buổi này, không đổi giá chung của team. Ví dụ buổi này vẫn đánh nốt lốc cũ giá cũ.'
        : `${d.regs.length} người chia tiền: mọi người trong danh sách đã chốt và người thêm sau, có mặt hay vắng đều chia như nhau.`}</Footnote>

      {/* Live summary, pinned above the tab bar */}
      <div className="fixed left-3 right-3 bottom-[calc(env(safe-area-inset-bottom)+84px)] z-20 glass rounded-[28px] p-4 space-y-3">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-[13px] text-black/50 tabular">{d.regs.length} người · {totalQty} quả · sân {fmt(courtSum)}</p>
            <p className="text-[13px] text-black/50 tabular">cầu {fmt(share.shuttle)} + sân {fmt(share.court)}</p>
          </div>
          <p className="text-right"><span className="text-[28px] font-bold tabular leading-none">{fmt(share.total)}</span><span className="text-[15px] text-black/50">/người</span></p>
        </div>
        <Button large rounded disabled={busy || !d.regs.length} onClick={save}>Chốt buổi</Button>
      </div>
    </Page>
  );
}
