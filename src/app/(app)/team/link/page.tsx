'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Block, Navbar, Page } from 'konsta/react';
import { BackButton } from '@/components/Glass';
import { useApp } from '@/lib/app-context';
import { supabase } from '@/lib/supabase';
import LinkManager from '@/components/LinkManager';

/** The team's invite links: one per group chat if wanted, each with its click count, revoked one by one. */
export default function InviteLinkPage() {
  const { team } = useApp();
  const router = useRouter();
  const [old, setOld] = useState<string>();
  // Before migration 0010 the list is not there: show the current invite link as before.
  useEffect(() => {
    supabase.from('team_invites').select('token').eq('team_id', team!.id).eq('revoked', false)
      .order('created_at', { ascending: false }).limit(1).maybeSingle().then(({ data }) => setOld(data?.token));
  }, [team]);
  return (
    <Page className="pb-10">
      <Navbar title="Mời vào team" left={<BackButton onClick={() => router.back()} />} />
      <Block className="!mb-0">
        <p className="text-[15px] text-black/60">Ai có link mời đều vào được team {team!.name}. Hủy link khi lỡ gửi nhầm chỗ; người đã vào team vẫn ở trong team.</p>
      </Block>
      <LinkManager key={old} kind="moi" target={team!.id} mainToken={old} canInvite
        title={`Vào team ${team!.name}`} text={`Vào team ${team!.name} trên CL để đăng ký đánh cầu:`} />
    </Page>
  );
}
