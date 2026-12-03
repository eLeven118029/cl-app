'use client';

import { useState } from 'react';
import { List, ListInput } from 'konsta/react';
import { supabase } from '@/lib/supabase';
import { logAction } from '@/lib/share';
import type { Venue } from '@/lib/types';
import PickerRow from './PickerRow';
import { AppSheet, Footnote, SheetAction } from './Sections';

/** "Địa điểm" row: the team's venues, plus "Thêm sân mới" for a place the team has not played at yet.
 *  The new venue is saved to the team (name + address; the price table can be added later in Team). */
export default function VenuePicker({ teamId, venues, value, onChange, onAdded, placeholder = 'Chưa chọn' }: {
  teamId: string; venues: Venue[]; value: string; onChange: (id: string) => void; onAdded: (v: Venue) => void; placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const close = () => { setOpen(false); setName(''); setAddress(''); setErr(''); };

  const save = async () => {
    const n = name.trim().replace(/\s+/g, ' ');
    if (!n) return setErr('Nhập tên sân.');
    const same = venues.find((v) => v.name.trim().toLowerCase() === n.toLowerCase());
    if (same) return setErr(`Team đã có ${same.name}. Chọn trong danh sách nhé.`);
    setBusy(true);
    const { data, error } = await supabase.from('venues').insert({ team_id: teamId, name: n, address: address.trim() || null }).select().single();
    setBusy(false);
    if (error || !data) return setErr('Không lưu được sân. Chỉ quản trị và host thêm được sân mới.');
    await logAction(teamId, null, 'venue_add', { name: n });
    onAdded({ ...(data as Venue), venue_prices: [] });
    onChange(data.id);
    close();
  };

  return (
    <>
      <PickerRow label="Địa điểm" value={value} placeholder={placeholder} onChange={onChange}
        options={venues.map((v) => ({ value: v.id, label: v.name }))} add={{ label: 'Thêm sân mới', onClick: () => setOpen(true) }} />
      <AppSheet opened={open} onClose={close} title="Sân mới" action={<SheetAction onClick={save} disabled={busy || !name.trim()}>Lưu</SheetAction>}>
        <List strong inset>
          <ListInput label="Tên sân" placeholder="VD: Sân Thành Công" value={name} onChange={(e) => { setName(e.target.value); setErr(''); }} error={err} />
          <ListInput label="Địa chỉ" placeholder="Không bắt buộc" value={address} onChange={(e) => setAddress(e.target.value)} />
        </List>
        <Footnote>Sân được lưu vào sân quen của team. Giá sân nhập ở phần Sân đã đặt; bảng giá theo giờ thêm sau ở tab Team.</Footnote>
      </AppSheet>
    </>
  );
}
