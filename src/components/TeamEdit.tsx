'use client';

import { useEffect, useState } from 'react';
import { List, ListInput } from 'konsta/react';
import { useApp } from '@/lib/app-context';
import { supabase } from '@/lib/supabase';
import { shrink } from '@/lib/image';
import { AppSheet, FieldError, SheetAction } from './Sections';
import { TeamTile } from './TeamSwitcher';

/** Admin: team photo and name in one sheet. The photo saves as soon as it is picked. */
export default function TeamEdit({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const { team, reload } = useApp();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => { if (opened) { setName(team?.name ?? ''); setErr(''); } }, [opened, team?.name]);
  if (!team) return null;

  const savePhoto = async (file?: File) => {
    if (!file) return;
    setErr(''); setBusy(true);
    const path = `${team.id}/team-${Date.now()}.jpg`;
    const up = await supabase.storage.from('shuttles').upload(path, await shrink(file, 256, true), { contentType: 'image/jpeg' });
    const { error } = up.error ? up : await supabase.from('teams').update({ avatar_path: path }).eq('id', team.id);
    setBusy(false);
    if (error) return setErr('Không đổi được ảnh, thử lại nhé.');
    if (team.avatar_path) supabase.storage.from('shuttles').remove([team.avatar_path]);
    reload();
  };

  const save = async () => {
    const n = name.trim();
    if (!n) return setErr('Nhập tên team.');
    if (n === team.name) return onClose();
    setBusy(true);
    const { error } = await supabase.from('teams').update({ name: n }).eq('id', team.id);
    setBusy(false);
    if (error) return setErr('Không đổi được tên, thử lại nhé.');
    reload();
    onClose();
  };

  return (
    <AppSheet opened={opened} onClose={onClose} title="Sửa team"
      action={<SheetAction onClick={save} disabled={busy || !name.trim()}>Lưu</SheetAction>}>
      <label className="mx-auto mt-2 mb-4 w-fit flex flex-col items-center gap-2 cursor-pointer active:opacity-60">
        <TeamTile team={team} size="w-20 h-20" />
        <span className="h-11 -my-2 grid place-items-center text-[17px] text-primary">{busy ? 'Đang tải ảnh…' : 'Đổi ảnh'}</span>
        <input type="file" accept="image/*" className="sr-only" disabled={busy}
          onChange={(e) => { savePhoto(e.target.files?.[0]); e.target.value = ''; }} />
      </label>
      <List strong inset className="!mt-0">
        <ListInput label="Tên team" value={name} maxLength={60} onChange={(e) => { setName(e.target.value); setErr(''); }}
          onKeyDown={(e) => e.key === 'Enter' && save()} />
      </List>
      <FieldError>{err}</FieldError>
    </AppSheet>
  );
}
