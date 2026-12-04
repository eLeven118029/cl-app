'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Block, Button, Page } from 'konsta/react';
import { GoogleNote } from '@/components/Sections';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/lib/app-context';
import { isInAppBrowser } from '@/lib/device';
import InAppBrowserNotice from '@/components/InAppBrowserNotice';

function Login() {
  const { ready, user } = useApp();
  const router = useRouter();
  const next = useSearchParams().get('next') || '/buoi';
  const [inApp, setInApp] = useState(false);
  useEffect(() => setInApp(isInAppBrowser()), []);
  useEffect(() => { if (ready && user) router.replace(next); }, [ready, user, next, router]);

  const signIn = () =>
    supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${location.origin}/auth/callback?next=${encodeURIComponent(next)}` },
    });

  return (
    <Page className="flex flex-col justify-center">
      <Block className="text-center space-y-2">
        <img src="/icon.svg" alt="" className="w-20 h-20 mx-auto rounded-2xl" />
        <h1 className="text-[34px] leading-tight font-bold">CL</h1>
        <p className="text-[17px] text-black/60">Tổ chức buổi cầu lông, chia tiền sân và cầu minh bạch.</p>
      </Block>
      {inApp ? <InAppBrowserNotice /> : (
        <Block><Button large rounded onClick={signIn}>Tiếp tục với Google</Button><GoogleNote className="mt-2" /></Block>
      )}
      {/* Sample team without Google (see /demo). Also the only way in from an iPhone home-screen app,
          which does not share Safari's login. */}
      <Block className="!mt-0"><Button large rounded tonal onClick={() => router.push('/demo')}>Demo (dev mode)</Button></Block>
    </Page>
  );
}

export default function LoginPage() {
  return <Suspense><Login /></Suspense>;
}
