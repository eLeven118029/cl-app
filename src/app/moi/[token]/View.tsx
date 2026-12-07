'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Block, Button, Page, Preloader } from 'konsta/react';
import { GoogleNote } from '@/components/Sections';
import { supabase, errorText } from '@/lib/supabase';
import { useApp } from '@/lib/app-context';
import { isInAppBrowser } from '@/lib/device';
import InAppBrowserNotice from '@/components/InAppBrowserNotice';
import LinkGone from '@/components/LinkGone';
import { useLinkOpen } from '@/lib/links';

type Info = { team_id: string; team_name: string; inviter: string; valid: boolean };

/** Team invite: shows team, signs in with Google, joins without approval. */
export default function InvitePage({ next: rawNext }: { next?: string }) {
  const { token } = useParams<{ token: string }>();
  const { ready, user, teams, reload, setTeamId } = useApp();
  const router = useRouter();
  const [info, setInfo] = useState<Info | null | undefined>(undefined);
  const [err, setErr] = useState('');
  const [inApp, setInApp] = useState(false);
  // Came from "Vào team" on a session / poll link: go back there after joining (that click was already counted).
  const next = rawNext && rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : null;
  const link = useLinkOpen(token, !next);

  useEffect(() => {
    setInApp(isInAppBrowser());
    supabase.rpc('invite_info', { p_token: token }).then(({ data }) => setInfo((data as Info[])?.[0] ?? null));
  }, [token]);

  // Land on the team's next open session: that is why the link was sent.
  const goNext = useCallback(async (teamId: string) => {
    const today = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
    const { data } = await supabase.from('sessions').select('id').eq('team_id', teamId).eq('status', 'open')
      .gte('play_date', today).order('play_date').limit(1).maybeSingle();
    router.replace(next ?? (data ? `/buoi/${data.id}` : '/buoi'));
  }, [router, next]);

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
  if (link?.state === 'revoked' || (info && !info.valid)) return <LinkGone revoked expired={link?.expired} />;
  if (!info) return <LinkGone />;
  const signIn = () =>
    supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${location.origin}/auth/callback?next=${encodeURIComponent(`/moi/${token}${next ? `?next=${encodeURIComponent(next)}` : ''}`)}` },
    });

  return (
    <Page className="flex flex-col justify-center">
      <Block className="text-center space-y-2">
        <img src="/icon.svg" alt="" className="w-20 h-20 mx-auto rounded-2xl" />
        <p className="text-[17px] text-black/60 dark:text-white/60">{info.inviter} mời bạn vào team</p>
        <h1 className="text-[28px] leading-tight font-bold">{info.team_name}</h1>
      </Block>
      {err && <p role="alert" className="px-8 text-red-600 dark:text-red-400 text-[15px] text-center">{err}</p>}
      {inApp ? <InAppBrowserNotice /> : <Block><Button large rounded onClick={signIn}>Tiếp tục với Google</Button><GoogleNote className="mt-2" /></Block>}
      {next && (
        <Button clear inline rounded onClick={() => router.push(next)} className="mx-auto !h-11 px-4 text-[17px]">Để sau, quay lại {next.startsWith('/v/') ? 'vote' : 'buổi chơi'}</Button>
      )}
    </Page>
  );
}
