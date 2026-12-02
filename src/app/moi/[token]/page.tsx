'use client';

import { useCallback, useEffect, useState } from 'react';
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

  // Land on the team's next open session: that is why the link was sent.
  const goNext = useCallback(async (teamId: string) => {
    const today = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
    const { data } = await supabase.from('sessions').select('id').eq('team_id', teamId).eq('status', 'open')
      .gte('play_date', today).order('play_date').limit(1).maybeSingle();
    router.replace(data ? `/buoi/${data.id}` : '/buoi');
  }, [router]);

  useEffect(() => {
    if (!ready || !user || !info?.valid) return;
    if (teams.some((t) => t.id === info.team_id)) {
      setTeamId(info.team_id);
      goNext(info.team_id);
      return;
    }
    supabase.rpc('join_team', { p_token: token }).then(async ({ error }) => {
      if (error) return setErr(errorText(error));
      setTeamId(info.team_id);
      await reload();
      goNext(info.team_id);
    });
  }, [ready, user, info, teams, token, goNext, reload, setTeamId]);

  if (info === undefined || (user && info?.valid && !err)) {
    return <Page><Block className="text-center mt-24"><Preloader /></Block></Page>;
  }
  if (!info || !info.valid) {
    return (
      <Page>
        <Block strong inset className="mt-24 text-center space-y-2">
          <p className="font-semibold">Link này hết hạn rồi</p>
          <p className="text-[15px] text-black/60">Nhắn người mời gửi link mới nhé.</p>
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
        <img src="/icon.svg" alt="" className="w-20 h-20 mx-auto rounded-2xl" />
        <p className="text-[17px] text-black/60">{info.inviter} mời bạn vào team</p>
        <h1 className="text-[28px] leading-tight font-bold">{info.team_name}</h1>
      </Block>
      {err && <p role="alert" className="px-8 text-red-600 text-[15px] text-center">{err}</p>}
      {inApp ? <InAppBrowserNotice /> : <Block><Button large rounded onClick={signIn}>Tiếp tục với Google</Button></Block>}
    </Page>
  );
}
