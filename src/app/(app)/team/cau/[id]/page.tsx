'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Block, List, ListInput, Navbar, Page } from 'konsta/react';
import { BackButton, GlassButton } from '@/components/Glass';
import { Confirm, DangerRow, FieldError } from '@/components/Sections';
import { useApp } from '@/lib/app-context';
import { supabase } from '@/lib/supabase';
import { parseK, toK } from '@/lib/format';
import { fmt, round100 } from '@/lib/money';
import { logAction } from '@/lib/share';
import { shuttleImg } from '@/lib/venue';
import { shrink } from '@/lib/image';
import { IconPlus } from '@/components/Icons';

export default function ShuttleEdit() {
  const { id } = useParams<{ id: string }>();
  const isNew = id === 'moi';
  const { team } = useApp();
  const router = useRouter();
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [imagePath, setImagePath] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [askHide, setAskHide] = useState(false);

  useEffect(() => {
    if (isNew) return;
    supabase.from('shuttles').select('*').eq('id', id).single().then(({ data }) => {
      if (!data) return;
      setName(data.name); setPrice(toK(data.tube_price)); setImagePath(data.image_path);
    });
  }, [id, isNew]);

  const preview = file ? URL.createObjectURL(file) : shuttleImg(imagePath);

  const save = async () => {
    const tube = parseK(price);
    if (!name.trim() || !tube) return setErr('Nhập tên và giá một lốc.');
    setBusy(true);
    let path = imagePath;
    if (file) {
      path = `${team!.id}/${crypto.randomUUID()}.jpg`;
      const { error } = await supabase.storage.from('shuttles').upload(path, await shrink(file, 384, true), { contentType: 'image/jpeg' });
      if (error) { path = imagePath; setErr('Tải ảnh lỗi, đã lưu không kèm ảnh mới.'); }
      else if (imagePath) supabase.storage.from('shuttles').remove([imagePath]);
    }
    const body = { team_id: team!.id, name: name.trim(), tube_price: tube, image_path: path };
    const { error } = isNew ? await supabase.from('shuttles').insert(body) : await supabase.from('shuttles').update(body).eq('id', id);
    if (error) { setErr('Không lưu được, thử lại nhé.'); setBusy(false); return; }
    await logAction(team!.id, null, isNew ? 'shuttle_create' : 'shuttle_update', { name: body.name, tube_price: tube });
    router.replace('/team');
  };

  // Old sessions keep their own price snapshot, so hiding a shuttle is safe.
  const hide = async () => {
    await supabase.from('shuttles').update({ active: false }).eq('id', id);
    await logAction(team!.id, null, 'shuttle_hide', { name });
    router.replace('/team');
  };

  return (
    <Page className="pb-10">
      <Navbar title={isNew ? 'Thêm loại cầu' : 'Sửa loại cầu'} left={<BackButton onClick={() => router.back()} />}
        right={<GlassButton prominent disabled={busy} onClick={save}>Lưu</GlassButton>} />
      <Block className="text-center">
        <label className="inline-block cursor-pointer">
          {preview
            ? <img src={preview} alt="Ảnh lốc cầu" className="w-32 h-32 rounded-3xl object-cover mx-auto" />
            : <div className="w-32 h-32 rounded-3xl bg-white dark:bg-ios-dark-surface-1 flex flex-col items-center justify-center gap-1 text-[15px] text-primary mx-auto"><IconPlus className="w-8 h-8" />Thêm ảnh lốc</div>}
          <input type="file" accept="image/*" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </label>
      </Block>
      <List strong inset>
        <ListInput label="Tên loại cầu" placeholder="VB, Pro X, TC77..." value={name} onChange={(e) => setName(e.target.value)} />
        <ListInput label="Giá một lốc (12 quả)" inputMode="numeric" placeholder="200 = 200.000đ" value={price} onChange={(e) => setPrice(e.target.value)}
          info={parseK(price) ? `${fmt(parseK(price))}/lốc · ~${fmt(round100(parseK(price) / 12))}/quả` : 'Mua lốc mới giá khác thì sửa ở đây.'} />
      </List>
      <FieldError>{err}</FieldError>
      {!isNew && <DangerRow onClick={() => setAskHide(true)}>Không dùng loại cầu này nữa</DangerRow>}
      <Confirm opened={askHide} onClose={() => setAskHide(false)} danger title={`Ẩn ${name || 'loại cầu này'}?`} confirmLabel="Ẩn"
        text="Loại cầu này không hiện khi tính tiền nữa. Buổi cũ vẫn giữ giá đã tính." onConfirm={hide} />
    </Page>
  );
}
