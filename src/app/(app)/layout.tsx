'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Block, Page, Preloader } from 'konsta/react';
import { useApp } from '@/lib/app-context';
import TabBar from '@/components/TabBar';
import NoTeam from '@/components/NoTeam';
import '@/lib/install'; // starts listening for the browser's install prompt as early as possible

/** Signed-in area: requires login, and a team for everything except creating one. */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { ready, user, team } = useApp();
  const router = useRouter();
  const path = usePathname();

  useEffect(() => {
    if (ready && !user) router.replace(`/login?next=${encodeURIComponent(path)}`);
  }, [ready, user, path, router]);

  if (!ready || !user) return <Page><Block className="text-center mt-24"><Preloader /></Block></Page>;
  const needsTeam = !team && !path.startsWith('/team/tao') && !path.startsWith('/toi');
  return (
    <>
      {needsTeam ? <NoTeam /> : children}
      <TabBar />
    </>
  );
}
