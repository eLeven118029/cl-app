'use client';

import { useState } from 'react';
import { List, ListItem } from 'konsta/react';
import { Count, Footnote, SectionTitle } from '@/components/Sections';
import { supabase } from '@/lib/supabase';
import { useLoad } from '@/lib/useLoad';
import { openSuggestions, type Suggestion } from '@/lib/suggest';
import { fmt } from '@/lib/money';
import { fmtDay, toHHMM } from '@/lib/format';

/** Admins only: court prices and shuttle types hosts used that "Sân và cầu" does not have yet.
 *  Thêm = add to the venue's price table / the team's shuttles; Bỏ qua = hide it. */
export default function Suggestions({ teamId, onAdded }: { teamId: string; onAdded: () => void }) {
  const list = useLoad(() => openSuggestions(teamId), [teamId]);
  const [busy, setBusy] = useState<string | null>(null);
  const items = list.data ?? [];
  if (!items.length) return null;

  const finish = async (s: Suggestion, add: boolean) => {
    setBusy(s.id);
    let ok = true;
    if (add && s.kind === 'price') {
      ok = !(await supabase.from('venue_prices').insert({ venue_id: s.venue_id, start_min: s.start_min, end_min: s.end_min, price_per_hour: s.price_per_hour })).error;
    } else if (add) {
      ok = !(await supabase.from('shuttles').insert({ team_id: teamId, name: s.name, tube_price: s.tube_price, active: true })).error;
    }
    if (ok) await supabase.from('team_suggestions').update({ done_at: new Date().toISOString() }).eq('id', s.id);
    setBusy(null);
    await list.reload();
    if (add && ok) onAdded();
  };
  const btn = 'h-11 px-3 rounded-full text-[15px] font-semibold active:opacity-60 disabled:opacity-30';

  return (
    <>
      <SectionTitle action={<Count n={items.length} />}>Gợi ý thêm vào sân và cầu</SectionTitle>
      <Footnote under="title">Host đã dùng giá hoặc loại cầu team chưa có. Thêm vào để lần sau tự điền.</Footnote>
      <List strong inset dividers className="!mt-0">
        {items.map((s) => (
          <ListItem key={s.id} strongTitle={false}
            title={s.kind === 'price'
              ? <span className="tabular">{s.venues?.name ?? 'Sân'} · {toHHMM(s.start_min ?? 0)}–{toHHMM(s.end_min ?? 0)} · {fmt(s.price_per_hour ?? 0)}/giờ</span>
              : <span className="tabular">Cầu {s.name} · {fmt(s.tube_price ?? 0)}/lốc</span>}
            subtitle={<span className="text-black/60">{[s.profiles?.display_name, s.sessions?.title, fmtDay(s.created_at.slice(0, 10))].filter(Boolean).join(' · ')}</span>}
            after={<span className="flex items-center gap-1">
              <button type="button" disabled={!!busy} onClick={() => finish(s, false)} className={`${btn} text-black/60`}>Bỏ qua</button>
              <button type="button" disabled={!!busy} onClick={() => finish(s, true)} className={`${btn} bg-primary text-white`}>Thêm</button>
            </span>} />
        ))}
      </List>
    </>
  );
}
