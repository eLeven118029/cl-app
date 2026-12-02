'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { List, ListInput, Navbar, Page } from 'konsta/react';
import { BackButton, GlassButton } from '@/components/Glass';
import { Footnote } from '@/components/Sections';
import { supabase, errorText } from '@/lib/supabase';
import { useApp } from '@/lib/app-context';

export default function CreateTeam() {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const { reload, setTeamId } = useApp();
  const router = useRouter();

  const create = async () => {
    setBusy(true);
    const { data, error } = await supabase.rpc('create_team', { p_name: name });
    if (error) { setErr(errorText(error)); setBusy(false); return; }
    setTeamId(data as string);
    await reload();
    router.replace('/team?setup=1');
  };

  return (
    <Page>
      <Navbar title="Tạo team" left={<BackButton onClick={() => router.back()} />}
        right={<GlassButton prominent className="mr-2" disabled={!name.trim() || busy} onClick={create}>Tạo</GlassButton>} />
      <List strongIos insetIos>
        <ListInput label="Tên team" placeholder="Ví dụ: Hội C3" value={name} onChange={(e) => setName(e.target.value)} error={err} />
      </List>
      <Footnote>Bạn sẽ là quản trị của team này: thêm sân, loại cầu và cấp quyền host cho người khác.</Footnote>
    </Page>
  );
}
