'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Block, Button, Page, Preloader } from 'konsta/react';
import { supabase, errorText } from '@/lib/supabase';
import { useApp } from '@/lib/app-context';
import { isInAppBrowser } from '@/lib/device';
import InAppBrowserNotice from '@/components/InAppBrowserNotice';

type Info = { team_id: string; team_name: string; inviter: string; valid: boolean };

/** Team invite: shows team, signs in with Google, joins without approval. */
export default function InvitePage() {
  const { token } = useParams<{ token: string }>();
  const { ready, user, teams, reload, setTeamId } = useApp();
  const router = useRouter();
  const [info, setInfo] = useState<Info | null | undefined>(undefined);
  const [err, setErr] = useState('');
  const [inApp, setInApp] = useState(false);

  useEffect(() => {
    setInApp(isInAppBrowser());
    supabase.rpc('invite_info', { p_token: token }).then(({ data }) => setInfo((data as Info[])?.[0] ?? null));
  }, [token]);

  useEffect(() => {
    if (!ready || !user || !info?.valid) return;
    if (teams.some((t) => t.id === info.team_id)) {
      setTeamId(info.team_id);
      router.replace('/buoi');
      return;
    }
    supabase.rpc('join_team', { p_token: token }).then(async ({ error }) => {
      if (error) return setErr(errorText(error));
      setTeamId(info.team_id);
      await reload();
      router.replace('/buoi');
    });
  }, [ready, user, info, teams, token, router, reload, setTeamId]);

  if (info === undefined || (user && info?.valid && !err)) {
    return <Page><Block className="text-center mt-24"><Preloader /></Block></Page>;
  }
  if (!info || !info.valid) {
    return (
      <Page>
        <Block strong inset className="mt-24 text-center space-y-2">
          <p className="font-semibold">Link này hết hạn rồi</p>
          <p className="opacity-70">Nhắn host gửi link mới nhé.</p>
        </Block>
      </Page>
    );
  }
  const signIn = () =>
    supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${location.origin}/auth/callback?next=${encodeURIComponent(`/moi/${token}`)}` },
    });

  return (
    <Page className="flex flex-col justify-center">
      <Block className="text-center space-y-2">
        <img src="/icon.svg" alt="" className="w-16 h-16 mx-auto rounded-2xl" />
        <p className="opacity-70">{info.inviter} mời bạn vào team</p>
        <h1 className="text-2xl font-bold">{info.team_name}</h1>
      </Block>
      {err && <Block className="text-red-600 text-center">{err}</Block>}
      {inApp ? <InAppBrowserNotice /> : <Block><Button large rounded onClick={signIn}>Tiếp tục với Google</Button></Block>}
    </Page>
  );
}
