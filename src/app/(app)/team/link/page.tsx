'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Block, Button, List, ListItem, Navbar, Page, Preloader } from 'konsta/react';
import { BackButton } from '@/components/Glass';
import { ActionRow, Confirm, FieldError, Footnote } from '@/components/Sections';
import { useApp } from '@/lib/app-context';
import { supabase, errorText } from '@/lib/supabase';
import { COPIED_MSG, copyText, fresh, shareLink } from '@/lib/share';
import { fmtDeadline } from '@/lib/format';

/** The team's invite link, ready to share. Made automatically the first time; never expires unless changed. */
export default function InviteLinkPage() {
  const { team } = useApp();
  const router = useRouter();
  const [inv, setInv] = useState<{ token: string; expires_at: string | null } | null>(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [askNew, setAskNew] = useState(false);
  const teamId = team!.id;

  const make = useCallback(async () => {
    const { data, error } = await supabase.rpc('new_invite', { p_team: teamId, p_minutes: null });
    if (error) return setErr(errorText(error));
    setInv({ token: data as string, expires_at: null });
  }, [teamId]);

  useEffect(() => {
    supabase.from('team_invites').select('token, expires_at').eq('team_id', teamId).eq('revoked', false)
      .order('created_at', { ascending: false }).limit(1).maybeSingle()
      .then(({ data }) => (data && (!data.expires_at || new Date(data.expires_at) > new Date()) ? setInv(data) : make()));
  }, [teamId, make]);

  const url = inv ? `${location.origin}/moi/${inv.token}` : '';
  const share = async () => {
    const r = await shareLink(`Vào team ${team!.name}`, `Vào team ${team!.name} trên CL để đăng ký đánh cầu:`, url);
    if (r === 'copied') setMsg(COPIED_MSG);
  };
  const copy = async () => { if (await copyText(fresh(url)) === 'copied') setMsg(COPIED_MSG); };

  return (
    <Page className="pb-10">
      <Navbar title="Mời vào team" left={<BackButton onClick={() => router.back()} />} />
      {!inv ? (
        <Block className="text-center">{err ? <FieldError>{err}</FieldError> : <Preloader />}</Block>
      ) : (
        <>
          <Block className="space-y-1">
            <p className="text-[15px] text-black/60">Ai có link này đều vào được team {team!.name}.</p>
          </Block>
          <List strong inset>
            <ListItem title={<span className="break-all text-[15px] text-black/60">{url}</span>} />
          </List>
          <Block className="space-y-2 !mt-0">
            <Button large rounded onClick={share}>Chia sẻ</Button>
            <Button large rounded tonal onClick={copy}>Chép link</Button>
          </Block>
          {msg && <p className="px-8 text-center text-[15px] text-black/60">{msg}</p>}
          {inv.expires_at && <Footnote>Hết hạn lúc {fmtDeadline(inv.expires_at)}.</Footnote>}

          <List strong inset>
            <ActionRow onClick={() => setAskNew(true)}>Đổi link mới</ActionRow>
          </List>
          <Footnote>Dùng khi link lỡ gửi nhầm chỗ. Link cũ sẽ không vào được nữa.</Footnote>
        </>
      )}
      <Confirm opened={askNew} onClose={() => setAskNew(false)} danger title="Đổi link mời?" confirmLabel="Đổi link"
        text="Link cũ không dùng được nữa. Người đã vào team vẫn ở trong team." onConfirm={() => { setMsg(''); make(); }} />
    </Page>
  );
}
