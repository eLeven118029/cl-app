'use client';

import { Button } from 'konsta/react';
import { courtPrice, fmt, type PriceSlot } from '@/lib/money';
import { fromHHMM, toHHMM } from '@/lib/format';
import { IconTrash } from './Icons';

export type CourtDraft = { id?: string; label: string; start: string; end: string };

/** Price of a draft court from the venue's slot table; null = some time has no price. */
export const draftPrice = (slots: PriceSlot[], c: CourtDraft) => courtPrice(slots, fromHHMM(c.start), fromHHMM(c.end));

export const toDraft = (c: { id?: string; label: string; start_min: number; end_min: number }): CourtDraft =>
  ({ id: c.id, label: c.label, start: toHHMM(c.start_min), end: toHHMM(c.end_min) });

const QUICK = ['17:00', '18:00', '19:00', '20:00', '21:00'];

/** Courts for a session: name + time; price is computed from the venue's time-slot table. */
export default function CourtsEditor({ courts, onChange, slots }: {
  courts: CourtDraft[]; onChange: (c: CourtDraft[]) => void; slots: PriceSlot[];
}) {
  const set = (i: number, patch: Partial<CourtDraft>) => onChange(courts.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  const input = 'min-w-0 rounded-lg border border-black/10 dark:border-white/20 bg-transparent px-2 py-2';
  return (
    <div className="space-y-3">
      {courts.map((c, i) => {
        const price = draftPrice(slots, c);
        return (
          <div key={i} className="space-y-2 rounded-xl p-3 bg-black/[0.03] dark:bg-white/[0.06]">
            <div className="flex items-center gap-2">
              <input aria-label="Tên sân" value={c.label} onChange={(e) => set(i, { label: e.target.value })} className={`${input} flex-1`} />
              <input type="time" aria-label="Bắt đầu" value={c.start} onChange={(e) => set(i, { start: e.target.value })} className={`${input} w-24`} />
              <input type="time" aria-label="Kết thúc" value={c.end} onChange={(e) => set(i, { end: e.target.value })} className={`${input} w-24`} />
              <button aria-label="Xóa sân" onClick={() => onChange(courts.filter((_, j) => j !== i))} className="p-1 opacity-60"><IconTrash className="w-5 h-5" /></button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {QUICK.map((t) => (
                <button key={t} onClick={() => set(i, { start: t, end: toHHMM(fromHHMM(t) + 120) })} className="text-xs px-2 py-1 rounded-full border border-black/10 dark:border-white/20">
                  {t.slice(0, 2)}h–{toHHMM(fromHHMM(t) + 120).slice(0, 2)}h
                </button>
              ))}
            </div>
            <p className={`text-sm tabular ${price === null ? 'text-red-600' : 'opacity-80'}`}>
              {price === null ? 'Khung giờ này chưa có giá, nhờ quản trị thêm vào bảng giá sân.' : fmt(price)}
            </p>
          </div>
        );
      })}
      <Button clear small onClick={() => onChange([...courts, { label: `Sân ${courts.length + 1}`, start: courts.at(-1)?.start ?? '19:00', end: courts.at(-1)?.end ?? '21:00' }])}>
        + Thêm sân
      </Button>
    </div>
  );
}
