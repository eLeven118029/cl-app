'use client';

import { useParams, useRouter } from 'next/navigation';
import { Block, List, ListItem, Navbar, Page } from 'konsta/react';
import { BackButton } from '@/components/Glass';
import { supabase } from '@/lib/supabase';
import { must, useLoad } from '@/lib/useLoad';
import { fmtTime } from '@/lib/format';
import { describe } from '@/lib/log-text';

type Row = { id: number; action: string; detail: Record<string, unknown> | null; created_at: string; actor_guest: string | null; profiles: { display_name: string } | null };

export default function SessionLog() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data } = useLoad(async () => must<Row[]>((await supabase.from('audit_log')
    .select('id, action, detail, created_at, actor_guest, profiles(display_name)').eq('session_id', id).order('created_at', { ascending: false })) as unknown as { data: Row[] | null; error: unknown }), [id]);
  return (
    <Page>
      <Navbar title="Nhật ký thay đổi" left={<BackButton onClick={() => router.back()} />} />
      {data?.length === 0 && <Block className="opacity-70">Chưa có thay đổi nào.</Block>}
      <List strong inset dividers>
        {data?.map((l) => (
          <ListItem key={l.id} title={describe(l.action, l.detail)}
            subtitle={`${l.profiles?.display_name ?? l.actor_guest ?? 'Ai đó'} · ${fmtTime(l.created_at)}`} />
        ))}
      </List>
    </Page>
  );
}
