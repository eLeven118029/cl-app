'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Block, Button, Page, Preloader } from 'konsta/react';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/lib/app-context';

/** Not linked from the app (dev/test only, open /demo directly). Try the app without Google: anonymous sign-in + a private sample team (see 0003_demo.sql). */
export default function Demo() {
  const { ready, user, setTeamId, reload } = useApp();
  const router = useRouter();
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!ready) return;
    // A real account is never mixed with demo data.
    if (user && !user.is_anonymous) { router.replace('/buoi'); return; }
    let cancelled = false;
    (async () => {
      if (!user) {
        const { error } = await supabase.auth.signInAnonymously();
        if (error) { if (!cancelled) setErr('Chưa vào được bản demo.'); return; }
      }
      const { data: teamId, error } = await supabase.rpc('demo_seed');
      if (cancelled) return;
      if (error || !teamId) { setErr('Không tạo được dữ liệu mẫu.'); return; }
      setTeamId(teamId as string);
      await reload();
      router.replace('/buoi');
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once the session is known
  }, [ready]);

  return (
    <Page className="flex flex-col justify-center">
      <Block className="text-center space-y-3">
        {err ? (
          <>
            <p>{err}</p>
            <Button rounded onClick={() => location.reload()}>Thử lại</Button>
          </>
        ) : (
          <>
            <Preloader />
            <p className="text-black/60 dark:text-white/60">Đang chuẩn bị team mẫu…</p>
          </>
        )}
      </Block>
    </Page>
  );
}
