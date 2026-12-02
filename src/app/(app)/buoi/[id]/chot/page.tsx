'use client';

import { useEffect, useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Block, BlockTitle, Button, Navbar, NavbarBackLink, Page, Preloader } from 'konsta/react';
import { supabase } from '@/lib/supabase';
import { useLoad } from '@/lib/useLoad';
import { fmt, split } from '@/lib/money';
import { parseK, toHHMM } from '@/lib/format';
import { closeSession, loadSession } from '@/lib/session';
import { shuttleImg } from '@/lib/venue';
import type { Shuttle } from '@/lib/types';

type Line = { shuttle_id: string | null; name: string; tube_price: number; qty: string; image: string | null };
const field = 'rounded-lg border border-black/10 dark:border-white/20 bg-transparent px-2 py-2 tabular';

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
    <Page className="pb-40">
      <Navbar title="Chốt buổi" left={<NavbarBackLink onClick={() => router.back()} />} />
      <BlockTitle>Số quả đã dùng</BlockTitle>
      {lines.length === 0 && <Block className="text-amber-600">Team chưa có loại cầu nào. Nhờ quản trị thêm ở tab Team.</Block>}
      <Block className="space-y-3">
        {lines.map((l, i) => (
          <div key={l.name} className="flex items-center gap-3">
            {l.image ? <img src={l.image} alt="" className="w-10 h-10 rounded-lg object-cover" /> : <div className="w-10 h-10 rounded-lg bg-black/5 dark:bg-white/10" />}
            <div className="flex-1 min-w-0">
              <p className="font-medium">{l.name}</p>
              <p className="text-xs opacity-60 tabular">{fmt(l.tube_price)}/lốc</p>
            </div>
            <input inputMode="numeric" aria-label={`Số quả ${l.name}`} placeholder="0" value={l.qty}
              onChange={(e) => setLine(i, { qty: e.target.value.replace(/\D/g, '') })} className={`${field} w-20 text-right text-lg`} />
            <span className="text-sm opacity-60 w-6">quả</span>
          </div>
        ))}
      </Block>

      <Block>
        <Button clear small onClick={() => setEditPrices(!editPrices)}>{editPrices ? 'Ẩn phần sửa giá' : 'Sửa giá cho buổi này'}</Button>
      </Block>
      {editPrices && (
        <Block strong inset className="space-y-3">
          <p className="text-xs opacity-60">Chỉ đổi cho buổi này, không đổi giá chung của team. Ví dụ buổi này vẫn đánh nốt lốc cũ giá cũ.</p>
          {lines.map((l, i) => (
            <label key={l.name} className="flex items-center justify-between gap-2 text-sm">
              <span>{l.name} (giá lốc)</span>
              <input inputMode="numeric" defaultValue={l.tube_price} onBlur={(e) => setLine(i, { tube_price: parseK(e.target.value) })} className={`${field} w-28 text-right`} />
            </label>
          ))}
          {d.courts.map((c) => (
            <label key={c.id} className="flex items-center justify-between gap-2 text-sm">
              <span>{c.label} {toHHMM(c.start_min)}–{toHHMM(c.end_min)}</span>
              <input inputMode="numeric" value={courtActual[c.id!] ?? ''} onChange={(e) => setCourtActual({ ...courtActual, [c.id!]: e.target.value.replace(/\D/g, '') })} className={`${field} w-28 text-right`} />
            </label>
          ))}
        </Block>
      )}

      <BlockTitle>Người chia tiền ({d.regs.length})</BlockTitle>
      <Block className="text-sm opacity-80">Gồm mọi người trong danh sách đã chốt và người thêm sau, có mặt hay vắng đều chia như nhau.</Block>

      <div className="fixed left-0 right-0 bottom-0 z-20 bg-white/95 dark:bg-neutral-900/95 backdrop-blur border-t border-black/10 dark:border-white/10 px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+12px)] space-y-2">
        <div className="flex justify-between text-sm tabular">
          <span>{d.regs.length} người · {totalQty} quả · sân {fmt(courtSum)}</span>
          <span className="opacity-70">cầu {fmt(share.shuttle)} + sân {fmt(share.court)}</span>
        </div>
        <Button large rounded disabled={busy || !d.regs.length} onClick={save}>Chốt · {fmt(share.total)}/người</Button>
      </div>
    </Page>
  );
}
