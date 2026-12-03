'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { List, ListInput, Navbar, Page } from 'konsta/react';
import { useApp } from '@/lib/app-context';
import { supabase } from '@/lib/supabase';
import { BANKS } from '@/lib/vietqr';
import { BackButton, GlassButton } from '@/components/Glass';
import { AiNote, FieldError, Footnote } from '@/components/Sections';
import { takeDraft } from '@/lib/ai';
import PickerRow from '@/components/PickerRow';

/** Bank account used to build the VietQR when this person hosts. */
export default function BankAccount() {
  const { user, profile, reload } = useApp();
  const router = useRouter();
  const [ai] = useState(() => takeDraft('bank'));
  const [bin, setBin] = useState(ai?.bin || profile?.bank_bin || '');
  const [acc, setAcc] = useState(ai?.acc || profile?.bank_acc || '');
  const [holder, setHolder] = useState(ai?.holder || profile?.bank_holder || '');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const number = acc.replace(/\s/g, '');
    if (number && !/^\d{6,19}$/.test(number)) return setErr('Số tài khoản chỉ gồm chữ số.');
    if (number && !bin) return setErr('Chọn ngân hàng.');
    setBusy(true);
    const { error } = await supabase.from('profiles')
      .update({ bank_bin: bin || null, bank_acc: number || null, bank_holder: holder.trim().toUpperCase() || null })
      .eq('id', user!.id);
    if (error) { setErr('Không lưu được, thử lại nhé.'); setBusy(false); return; }
    await reload();
    router.back();
  };

  return (
    <Page>
      <Navbar title="Tài khoản nhận tiền" left={<BackButton onClick={() => router.back()} />}
        right={<GlassButton prominent className="mr-2" disabled={busy} onClick={save}>Lưu</GlassButton>} />
      {ai && <AiNote verb="Lưu" />}
      <List strong inset dividers>
        <PickerRow label="Ngân hàng" value={bin} placeholder="Chọn" onChange={setBin}
          options={BANKS.map(([value, label]) => ({ value, label }))} />
        <ListInput label="Số tài khoản" inputMode="numeric" value={acc} onChange={(e) => { setAcc(e.target.value); setErr(''); }} />
        <ListInput label="Tên chủ tài khoản" placeholder="NGUYEN VAN A" value={holder} onChange={(e) => setHolder(e.target.value)} />
      </List>
      <FieldError>{err}</FieldError>
      <Footnote>Khi bạn làm host, mọi người quét mã QR tạo từ tài khoản này để trả tiền sân và cầu.</Footnote>
    </Page>
  );
}
