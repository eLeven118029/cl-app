'use client';

import { useParams, useRouter } from 'next/navigation';
import { Block, List, ListItem, Navbar, Page, Preloader } from 'konsta/react';
import { BackButton } from '@/components/Glass';
import { supabase } from '@/lib/supabase';
import { must, useLoad } from '@/lib/useLoad';
import { fmtTime } from '@/lib/format';
import { describe } from '@/lib/log-text';

type Row = { id: number; action: string; detail: Record<string, unknown> | null; created_at: string; actor_guest: string | null; profiles: { display_name: string } | null };

export default function SessionLog() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data, loading } = useLoad(async () => must<Row[]>((await supabase.from('audit_log')
    .select('id, action, detail, created_at, actor_guest, profiles(display_name)').eq('session_id', id).order('created_at', { ascending: false })) as unknown as { data: Row[] | null; error: unknown }), [id]);
  return (
    <Page>
      <Navbar title="Nhật ký thay đổi" left={<BackButton onClick={() => router.push(`/buoi/${id}`)} />} />
      {loading && !data && <Block className="text-center"><Preloader /></Block>}
      {data?.length === 0 && <p className="px-4 pt-4 text-center text-[15px] text-black/60">Chưa có thay đổi nào. Mọi lần thêm người, tính tiền, xác nhận trả tiền đều được ghi ở đây.</p>}
      {!!data?.length && <List strong inset dividers>
        {data?.map((l) => (

          <ListItem key={l.id} strongTitle={false} title={describe(l.action, l.detail)}
            subtitle={<span className="text-black/60">{l.profiles?.display_name ?? l.actor_guest ?? 'Ai đó'} · {fmtTime(l.created_at)}</span>} />
        ))}
      </List>}
    </Page>
  );
}
