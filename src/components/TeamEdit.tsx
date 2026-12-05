'use client';

import { useEffect, useState } from 'react';
import { List, ListInput } from 'konsta/react';
import { useApp } from '@/lib/app-context';
import { supabase } from '@/lib/supabase';
import { shrink } from '@/lib/image';
import { AppSheet, FieldError, SheetAction } from './Sections';
import { TeamTile } from './TeamSwitcher';

/** Admin: team photo and name in one sheet. Nothing is saved until Lưu. */
export default function TeamEdit({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const { team, reload } = useApp();
  const [name, setName] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => { if (opened) { setName(team?.name ?? ''); setFile(null); setErr(''); } }, [opened, team?.name]);
  useEffect(() => {
    if (!file) return setPreview('');
    const u = URL.createObjectURL(file);
    setPreview(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  if (!team) return null;

  const n = name.trim();
  const save = async () => {
    if (!n) return setErr('Nhập tên team.');
    if (!file && n === team.name) return onClose();
    setErr(''); setBusy(true);
    const patch: { name?: string; avatar_path?: string } = {};
    if (n !== team.name) patch.name = n;
    if (file) {
      const path = `${team.id}/team-${Date.now()}.jpg`;
      const up = await supabase.storage.from('shuttles').upload(path, await shrink(file, 256, true), { contentType: 'image/jpeg' });
      if (up.error) { setBusy(false); return setErr('Không tải được ảnh, thử lại nhé.'); }
      patch.avatar_path = path;
    }
    const { error } = await supabase.from('teams').update(patch).eq('id', team.id);
    setBusy(false);
    if (error) {
      if (patch.avatar_path) supabase.storage.from('shuttles').remove([patch.avatar_path]);
      return setErr('Không lưu được, thử lại nhé.');
    }
    if (patch.avatar_path && team.avatar_path) supabase.storage.from('shuttles').remove([team.avatar_path]);
    reload();
    onClose();
  };

  return (
    <AppSheet opened={opened} onClose={onClose} title="Sửa team"
      action={<SheetAction onClick={save} disabled={busy || !n}>{busy ? 'Đang lưu…' : 'Lưu'}</SheetAction>}>
      <label className="mx-auto mt-2 mb-4 w-fit flex flex-col items-center gap-2 cursor-pointer active:opacity-60">
        {preview
          ? <img src={preview} alt="" className="w-20 h-20 rounded-full object-cover" />
          : <TeamTile team={team} size="w-20 h-20" text="text-[34px]" />}
        <span className="h-11 -my-2 grid place-items-center text-[17px] text-primary">Đổi ảnh</span>
        <input type="file" accept="image/*" className="sr-only" disabled={busy}
          onChange={(e) => { const f = e.target.files?.[0]; if (f) setFile(f); e.target.value = ''; }} />
      </label>
      <List strong inset className="!mt-0">
        <ListInput label="Tên team" value={name} maxLength={60} onChange={(e) => { setName(e.target.value); setErr(''); }}
          onKeyDown={(e) => e.key === 'Enter' && save()} />
      </List>
      <FieldError>{err}</FieldError>
    </AppSheet>
  );
}
