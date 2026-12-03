'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Block, List, ListInput, Navbar, Page } from 'konsta/react';
import { BackButton, GlassButton } from '@/components/Glass';
import { AiNote, Confirm, DangerRow, FieldError, Footnote, SectionTitle, TimeSelect } from '@/components/Sections';
import { takeDraft } from '@/lib/ai';
import { useApp } from '@/lib/app-context';
import { supabase } from '@/lib/supabase';
import { fromHHMM, parseK, toHHMM, toK } from '@/lib/format';
import { logAction } from '@/lib/share';
import { IconPhoto, IconTrash } from '@/components/Icons';
import { shrink, toDataUrl } from '@/lib/image';
import type { AiResult } from '@/lib/ai';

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
  const [askDelete, setAskDelete] = useState(false);
  const [reading, setReading] = useState(false);
  const [readMsg, setReadMsg] = useState('');
  const [readFail, setReadFail] = useState(false);
  const [prevRows, setPrevRows] = useState<Row[] | null>(null);
  const [ai] = useState(() => takeDraft('venue'));
  const aiRows = ai?.prices.map((p) => ({ start: p.start, end: p.end, price: toK(p.price) }));

  useEffect(() => {
    if (aiRows) setRows(aiRows);
    if (ai?.name) setName(ai.name);
    if (ai?.address) setAddress(ai.address);
    if (isNew) return;
    supabase.from('venues').select('*, venue_prices(*)').eq('id', id).single().then(({ data }) => {
      if (!data) return;
      setName(data.name); setAddress(data.address ?? ''); setMaps(data.maps_url ?? '');
      setRows([...data.venue_prices].sort((a, b) => a.start_min - b.start_min)
        .map((p) => ({ start: toHHMM(p.start_min), end: toHHMM(p.end_min), price: toK(p.price_per_hour) })));
      if (aiRows) setRows(aiRows); // the price table read from the photo replaces the saved one
    });
  }, [id, isNew]); // eslint-disable-line react-hooks/exhaustive-deps -- ai is read once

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

  // Photo of the venue's price board → the assistant reads time slots and prices into the table (one assistant turn).
  const readPhoto = async (f?: File) => {
    if (!f) return;
    setReading(true); setReadMsg(''); setErr('');
    let r: AiResult;
    try {
      const image = await toDataUrl(await shrink(f, 1280));
      const token = (await supabase.auth.getSession()).data.session?.access_token;
      const res = await fetch('/api/ai', {
        method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({ teamId: team!.id, image, messages: [{ role: 'user', text: `Nhập bảng giá sân trong ảnh này${name.trim() ? ` cho sân ${name.trim()}` : ''}` }] }),
      });
      r = await res.json();
    } catch {
      r = { reply: 'Không kết nối được, thử lại nhé.' };
    }
    setReading(false);
    const d = r.nav?.draft;
    if (d?.kind !== 'venue' || !d.prices.length) { setReadFail(true); return setReadMsg(r.reply || 'Không đọc được bảng giá trong ảnh này.'); }
    setReadFail(false);
    setPrevRows(rows.some((x) => x.price.trim()) ? rows : null); // the table it replaced, for "Hoàn tác"
    setRows(d.prices.map((p) => ({ start: p.start, end: p.end, price: toK(p.price) })));
    if (!name.trim() && d.name) setName(d.name);
    if (!address.trim() && d.address) setAddress(d.address);
    setReadMsg(`Đã điền ${d.prices.length} khung giờ từ ảnh. Kiểm tra lại rồi bấm Lưu.`);
  };

  const set = (i: number, k: keyof Row, val: string) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: val } : r)));

  return (
    <Page className="pb-10">
      <Navbar title={isNew ? 'Thêm địa điểm' : 'Sửa địa điểm'} left={<BackButton onClick={() => router.back()} />}
        right={<GlassButton prominent className="mr-2" disabled={busy} onClick={save}>Lưu</GlassButton>} />
      {ai && <AiNote verb="Lưu" />}
      <List strong inset>
        <ListInput label="Tên sân" placeholder="Sân cầu lông Hoàng Mai" value={name} onChange={(e) => setName(e.target.value)} />
        <ListInput label="Địa chỉ" placeholder="Số nhà, đường, quận" value={address} onChange={(e) => setAddress(e.target.value)} />
        <ListInput label="Link Google Maps (không bắt buộc)" placeholder="Để trống thì app tự tìm theo địa chỉ" value={maps} onChange={(e) => setMaps(e.target.value)} />
      </List>
      <SectionTitle>Bảng giá theo khung giờ</SectionTitle>
      <label className={`mx-4 mb-2 h-11 rounded-xl bg-white flex items-center justify-center gap-2 text-[17px] text-primary active:bg-black/5 focus-within:ring-2 focus-within:ring-primary ${reading ? 'opacity-60' : 'cursor-pointer'}`}>
        <IconPhoto className="w-5 h-5" />{reading ? 'Đang đọc ảnh…' : 'Điền từ ảnh bảng giá'}
        <input type="file" accept="image/*" className="sr-only" disabled={reading} onChange={(e) => { readPhoto(e.target.files?.[0]); e.target.value = ''; }} />
      </label>
      {readMsg && (
        <div role={readFail ? 'alert' : 'status'} className={`px-8 pb-2 flex items-center gap-2 text-[15px] ${readFail ? 'text-amber-800' : 'text-black/60'}`}>
          <p className="flex-1">{readMsg}</p>
          {prevRows && !readFail && <button type="button" onClick={() => { setRows(prevRows); setPrevRows(null); setReadMsg('Đã trả lại bảng giá cũ.'); }}
            className="h-11 shrink-0 text-primary font-medium active:opacity-60">Hoàn tác</button>}
        </div>
      )}
      <Block strong inset className="space-y-2 !mt-0">
        {rows.map((r, i) => (
          <div key={i} className="space-y-2 pb-3 border-b border-black/5 last:border-0">
            <div className="flex items-center gap-2">
              <TimeSelect label="Từ giờ" value={r.start} onChange={(v) => set(i, 'start', v)} className="flex-1 min-w-0" />
              <span className="text-black/60">–</span>
              <TimeSelect label="Đến giờ" value={r.end} onChange={(v) => set(i, 'end', v)} className="flex-1 min-w-0" />
              <button type="button" aria-label="Xóa khung giờ" onClick={() => setRows(rows.filter((_, j) => j !== i))} className="w-11 h-11 -mr-2 grid place-items-center text-red-600 active:opacity-40"><IconTrash className="w-5 h-5" /></button>
            </div>
            <label className="flex items-center gap-2 text-[15px] text-black/60">
              Giá
              <input inputMode="numeric" placeholder="60" value={r.price} onChange={(e) => set(i, 'price', e.target.value)} className="flex-1 ios-field !px-2.5 text-right text-black tabular" />
              nghìn/giờ
            </label>
          </div>
        ))}
        <button type="button" className="w-full h-11 text-left text-primary text-[17px] active:opacity-40" onClick={() => setRows([...rows, { start: rows.at(-1)?.end ?? '05:00', end: '23:00', price: '' }])}>Thêm khung giờ</button>
      </Block>
      <Footnote>Gõ giá theo nghìn: 60 = 60.000đ/giờ. Giờ chơi rơi vào khung chưa có giá thì host tự nhập giá sân, quản trị sẽ thấy gợi ý thêm giá vào đây.</Footnote>
      <FieldError>{err}</FieldError>
      {!isNew && <DangerRow onClick={() => setAskDelete(true)}>Xóa địa điểm</DangerRow>}
      <Confirm opened={askDelete} onClose={() => setAskDelete(false)} danger title={`Xóa ${name || 'địa điểm này'}?`} confirmLabel="Xóa"
        text="Buổi cũ vẫn giữ giá sân đã tính. Buổi mới sẽ không chọn được sân này nữa." onConfirm={remove} />
    </Page>
  );
}
