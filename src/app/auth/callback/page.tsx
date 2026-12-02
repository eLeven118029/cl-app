'use client';

import { Suspense, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Block, Page, Preloader } from 'konsta/react';
import { useApp } from '@/lib/app-context';

/** supabase-js exchanges the ?code= itself (detectSessionInUrl); we just wait and redirect. */
function Callback() {
  const { ready, user } = useApp();
  const router = useRouter();
  const next = useSearchParams().get('next') || '/buoi';
  useEffect(() => { if (ready) router.replace(user ? next : '/login'); }, [ready, user, next, router]);
  return <Page><Block className="text-center mt-24"><Preloader /></Block></Page>;
}

export default function CallbackPage() {
  return <Suspense><Callback /></Suspense>;
}
