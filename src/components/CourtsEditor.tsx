'use client';

import { courtPrice, fmt, type PriceSlot } from '@/lib/money';
import { fromHHMM, parseK, toHHMM } from '@/lib/format';
import { IconTrash } from './Icons';
import { TimeSelect } from './Sections';

/** price: typed by the host (in thousands) when the venue's table has no price for that time, or no venue is set. */
export type CourtDraft = { id?: string; label: string; start: string; end: string; price?: string };

/** Price of a draft court: the venue's slot table, else what the host typed; null = unknown. */
export const draftPrice = (slots: PriceSlot[], c: CourtDraft) =>
  courtPrice(slots, fromHHMM(c.start), fromHHMM(c.end)) ?? (c.price && parseK(c.price) ? parseK(c.price) : null);

export const toDraft = (c: { id?: string; label: string; start_min: number; end_min: number; est_price?: number }): CourtDraft =>
  ({ id: c.id, label: c.label, start: toHHMM(c.start_min), end: toHHMM(c.end_min), price: c.est_price ? String(c.est_price / 1000) : '' });

const QUICK = ['17:00', '18:00', '19:00', '20:00', '21:00'];

/** Courts for a session: name + time; price comes from the venue's time-slot table, or is typed in. */
export default function CourtsEditor({ courts, onChange, slots, defaultTime }: {
  courts: CourtDraft[]; onChange: (c: CourtDraft[]) => void; slots: PriceSlot[]; defaultTime?: { start: string; end: string };
}) {
  const set = (i: number, patch: Partial<CourtDraft>) => onChange(courts.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  const add = () => {
    const last = courts.at(-1);
    onChange([...courts, { label: `Sân ${courts.length + 1}`, start: last?.start ?? defaultTime?.start ?? '19:00', end: last?.end ?? defaultTime?.end ?? '21:00', price: last?.price }]);
  };
  return (
    <div className="space-y-3">
      {courts.map((c, i) => {
        const fromTable = courtPrice(slots, fromHHMM(c.start), fromHHMM(c.end));
        const price = draftPrice(slots, c);
        return (
          <div key={i} className="space-y-3 rounded-2xl p-3 bg-white">
            <div className="flex items-center gap-2">
              <input aria-label="Tên sân" value={c.label} onChange={(e) => set(i, { label: e.target.value })} className="ios-field flex-1 font-semibold" />
              {fromTable !== null && <span className="text-[17px] tabular shrink-0">{fmt(fromTable)}</span>}
              <button type="button" aria-label={`Xóa ${c.label}`} onClick={() => onChange(courts.filter((_, j) => j !== i))}
                className="w-11 h-11 -mr-1 grid place-items-center text-red-600 active:opacity-40 shrink-0"><IconTrash className="w-5 h-5" /></button>
            </div>
            <div className="flex items-center gap-2">
              <TimeSelect label="Bắt đầu" value={c.start} onChange={(v) => set(i, { start: v })} className="flex-1" />
              <span className="text-black/60">–</span>
              <TimeSelect label="Kết thúc" value={c.end} onChange={(v) => set(i, { end: v })} className="flex-1" />
            </div>
            <div className="flex flex-wrap gap-2">
              {QUICK.map((t) => (
                <button type="button" key={t} onClick={() => set(i, { start: t, end: toHHMM(fromHHMM(t) + 120) })}
                  className="h-8 px-3 rounded-full bg-black/[0.06] text-[15px] font-medium tabular active:bg-black/10">
                  {t.slice(0, 2)}h–{toHHMM(fromHHMM(t) + 120).slice(0, 2)}h
                </button>
              ))}
            </div>
            {fromHHMM(c.end) <= fromHHMM(c.start) ? (
              <p className="text-[15px] text-red-600">Giờ kết thúc phải sau giờ bắt đầu.</p>
            ) : defaultTime && (fromHHMM(c.start) < fromHHMM(defaultTime.start) || fromHHMM(c.end) > fromHHMM(defaultTime.end)) && (
              <p className="rounded-xl bg-amber-100 px-3 py-2 text-[15px] text-amber-900">
                Giờ sân lệch giờ chơi ({defaultTime.start}–{defaultTime.end}). Kiểm tra lại nếu đặt nhầm.
              </p>
            )}
            {fromTable === null && (
              <label className="flex items-center gap-2 text-[15px]">
                <span className="flex-1">{slots.length ? 'Giờ này chưa có trong bảng giá. Giá sân:' : 'Giá sân:'}</span>
                <input inputMode="numeric" placeholder="240" value={c.price ?? ''} onChange={(e) => set(i, { price: e.target.value.replace(/\D/g, '') })}
                  className="ios-field w-24 text-right tabular" />
                <span className="text-black/60">nghìn</span>
              </label>
            )}
            {fromTable === null && price !== null && <p className="text-[15px] text-black/60 tabular text-right">= {fmt(price)}</p>}
            {fromTable === null && price !== null && slots.length > 0 && <p className="text-[13px] text-black/60">Quản trị sẽ thấy gợi ý thêm giá giờ này vào bảng giá sân.</p>}
          </div>
        );
      })}
      <button type="button" onClick={add} className="w-full h-11 rounded-2xl bg-white text-[17px] text-primary active:bg-black/5">Thêm sân</button>
    </div>
  );
}
