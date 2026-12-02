'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Block, BlockTitle, List, ListInput, Navbar, Page } from 'konsta/react';
import { BackButton, GlassButton } from '@/components/Glass';
import { DangerRow, Footnote } from '@/components/Sections';
import { useApp } from '@/lib/app-context';
import { supabase } from '@/lib/supabase';
import { fromHHMM, parseK, toHHMM } from '@/lib/format';
import { logAction } from '@/lib/share';
import { IconTrash } from '@/components/Icons';

type Row = { start: string; end: string; price: string };
const SAMPLE: Row[] = [{ start: '05:00', end: '16:00', price: '' }, { start: '16:00', end: '22:00', price: '' }];

/** Admin: venue with time-slot price table. id = "moi" creates a new one. */
export default function VenueEdit() {
  const { id } = useParams<{ id: string }>();
  const isNew = id === 'moi';
  const { team } = useApp();
  const router = useRouter();
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [maps, setMaps] = useState('');
  const [rows, setRows] = useState<Row[]>(SAMPLE);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (isNew) return;
    supabase.from('venues').select('*, venue_prices(*)').eq('id', id).single().then(({ data }) => {
      if (!data) return;
      setName(data.name); setAddress(data.address ?? ''); setMaps(data.maps_url ?? '');
      setRows([...data.venue_prices].sort((a, b) => a.start_min - b.start_min)
        .map((p) => ({ start: toHHMM(p.start_min), end: toHHMM(p.end_min), price: String(p.price_per_hour) })));
    });
  }, [id, isNew]);

  const validate = () => {
    if (!name.trim()) return 'Nhập tên sân.';
    const parsed = rows.map((r) => ({ s: fromHHMM(r.start), e: fromHHMM(r.end), p: parseK(r.price) }));
    if (parsed.some((r) => !(r.e > r.s))) return 'Giờ kết thúc phải sau giờ bắt đầu.';
    if (parsed.some((r) => !r.p)) return 'Nhập giá cho từng khung giờ.';
    const sorted = [...parsed].sort((a, b) => a.s - b.s);
    for (let i = 1; i < sorted.length; i++) if (sorted[i].s < sorted[i - 1].e) return 'Các khung giờ đang chồng lên nhau.';
    return '';
  };

  const save = async () => {
    const e = validate();
    if (e) return setErr(e);
    setBusy(true);
    const body = { team_id: team!.id, name: name.trim(), address: address.trim() || null, maps_url: maps.trim() || null };
    const { data: v, error } = isNew
      ? await supabase.from('venues').insert(body).select().single()
      : await supabase.from('venues').update(body).eq('id', id).select().single();
    if (error || !v) { setErr('Không lưu được, thử lại nhé.'); setBusy(false); return; }
    await supabase.from('venue_prices').delete().eq('venue_id', v.id);
    await supabase.from('venue_prices').insert(rows.map((r) => ({
      venue_id: v.id, start_min: fromHHMM(r.start), end_min: fromHHMM(r.end), price_per_hour: parseK(r.price),
    })));
    await logAction(team!.id, null, isNew ? 'venue_create' : 'venue_update', { name: body.name });
    router.replace('/team');
  };

  const remove = async () => {
    await supabase.from('venues').delete().eq('id', id);
    await logAction(team!.id, null, 'venue_delete', { name });
    router.replace('/team');
  };

  const set = (i: number, k: keyof Row, val: string) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: val } : r)));

  return (
    <Page>
      <Navbar title={isNew ? 'Thêm địa điểm' : 'Sửa địa điểm'} left={<BackButton onClick={() => router.back()} />}
        right={<GlassButton prominent className="mr-2" disabled={busy} onClick={save}>Lưu</GlassButton>} />
      <List strongIos insetIos>
        <ListInput label="Tên sân" placeholder="Sân cầu lông Hoàng Mai" value={name} onChange={(e) => setName(e.target.value)} />
        <ListInput label="Địa chỉ" placeholder="Số nhà, đường, quận" value={address} onChange={(e) => setAddress(e.target.value)} />
        <ListInput label="Link Google Maps (không bắt buộc)" placeholder="Để trống thì app tự tìm theo địa chỉ" value={maps} onChange={(e) => setMaps(e.target.value)} />
      </List>
      <BlockTitle>Bảng giá theo khung giờ</BlockTitle>
      <Block strong inset className="space-y-2">
        {rows.map((r, i) => (
          <div key={i} className="space-y-2 pb-3 border-b border-black/5 last:border-0">
            <div className="flex items-center gap-2">
              <input type="time" aria-label="Từ giờ" value={r.start} onChange={(e) => set(i, 'start', e.target.value)} className="flex-1 min-w-0 ios-field !px-2.5" />
              <span className="text-black/40">–</span>
              <input type="time" aria-label="Đến giờ" value={r.end} onChange={(e) => set(i, 'end', e.target.value)} className="flex-1 min-w-0 ios-field !px-2.5" />
              <button aria-label="Xóa khung giờ" onClick={() => setRows(rows.filter((_, j) => j !== i))} className="p-1 text-red-600/80"><IconTrash className="w-5 h-5" /></button>
            </div>
            <label className="flex items-center gap-2 text-[15px] text-black/50">
              Giá
              <input inputMode="numeric" placeholder="60" value={r.price} onChange={(e) => set(i, 'price', e.target.value)} className="flex-1 ios-field !px-2.5 text-right text-black tabular" />
              nghìn/giờ
            </label>
          </div>
        ))}
        <button type="button" className="text-primary text-[17px] py-1" onClick={() => setRows([...rows, { start: rows.at(-1)?.end ?? '05:00', end: '23:00', price: '' }])}>Thêm khung giờ</button>
      </Block>
      <Footnote>Gõ giá theo nghìn: 60 = 60.000đ/giờ. Giờ chơi rơi vào khung chưa có giá thì host không tạo buổi được.</Footnote>
      {err && <p className="px-8 text-red-600 text-[15px]">{err}</p>}
      {!isNew && <DangerRow onClick={remove}>Xóa địa điểm</DangerRow>}
    </Page>
  );
}
