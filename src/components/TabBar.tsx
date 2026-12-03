'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Tabbar, TabbarLink } from 'konsta/react';
import { useApp } from '@/lib/app-context';
import { supabase } from '@/lib/supabase';
import { myLines } from '@/lib/debts';
import { IconCalendarFill, IconSparkle, IconTeamFill, IconUserFill } from './Icons';
import Assistant, { type ChatMsg } from './Assistant';
import { usePlatform } from './KonstaRoot';

// Chat history survives page changes (TabBar remounts on form screens) until the app is closed.
let kept: ChatMsg[] = [];

const TABS = [
  { href: '/buoi', label: 'Buổi', Icon: IconCalendarFill },
  { href: '/team', label: 'Team', Icon: IconTeamFill },
  { href: '/toi', label: 'Của tôi', Icon: IconUserFill },
];

/** Forms and the close screen hide the tab bar, like iOS does for pushed editing screens. */
const FORMS = [/^\/buoi\/moi/, /^\/vote\/moi/, /\/chot$/, /\/sua$/, /^\/team\/(san|cau|tao|link)/, /^\/toi\/ngan-hang/];
export const hidesTabBar = (path: string) => FORMS.some((r) => r.test(path));

/** iOS: floating glass capsule with the assistant as a separate round button on the right (iOS 26+ "3 + 1").
 *  Android: standard Material tab bar with the assistant as a 4th item. "Của tôi" shows how many sessions you still owe. */
export default function TabBar() {
  const [aiOpen, setAiOpen] = useState(false);
  const [chat, setChatState] = useState<ChatMsg[]>(() => kept);
  const setChat = (m: ChatMsg[]) => { kept = m; setChatState(m); };
  const assistant = <Assistant opened={aiOpen} onClose={() => setAiOpen(false)} msgs={chat} setMsgs={setChat} />;
  const path = usePathname();
  const ios = usePlatform() === 'ios';
  const { user, team } = useApp();
  const [owe, setOwe] = useState(0);
  const [hints, setHints] = useState(0); // admins: open suggestions for "Sân và cầu"
  const [tick, setTick] = useState(0); // Suggestions fires "cl:suggestions" after Thêm / Bỏ qua
  useEffect(() => { const f = () => setTick((t) => t + 1); addEventListener('cl:suggestions', f); return () => removeEventListener('cl:suggestions', f); }, []);

  useEffect(() => {
    if (!user) return;
    myLines(user.id).then((ls) => setOwe(ls.filter((l) => l.balance > 0 && !l.claimed && l.session.host_id !== user.id).length));
  }, [user, path]);
  useEffect(() => {
    if (team?.role !== 'admin') return setHints(0);
    supabase.from('team_suggestions').select('id', { count: 'exact', head: true }).eq('team_id', team.id).is('done_at', null)
      .then(({ count }) => setHints(count ?? 0));
  }, [team, path, tick]);

  if (hidesTabBar(path)) return assistant;

  const dot = (n: number, label: string, color: string) => (
    <span className={`absolute -top-1 -right-2.5 min-w-[18px] h-[18px] px-1 rounded-full ${color} text-white text-[11px] font-semibold leading-[18px] text-center tabular`}>
      <span aria-hidden>{n}</span><span className="sr-only">{label}</span>
    </span>
  );
  const badge = (href: string) => (href === '/toi' && owe > 0 ? dot(owe, `, ${owe} buổi cần trả`, 'bg-red-600')
    : href === '/team' && hints > 0 ? dot(hints, `, ${hints} gợi ý thêm vào sân và cầu`, 'bg-primary') : null);

  if (!ios) {
    return (
      <>
        <Tabbar labels icons className="left-0 bottom-0 fixed">
          {TABS.map(({ href, label, Icon }) => (
            <TabbarLink key={href} active={path.startsWith(href)} component={Link} linkProps={{ href }}
              icon={<span className="relative inline-block"><Icon />{badge(href)}</span>} label={label} />
          ))}
          <TabbarLink active={aiOpen} onClick={() => setAiOpen(true)} icon={<IconSparkle />} label="Trợ lý" />
        </Tabbar>
        {assistant}
      </>
    );
  }

  return (
    <>
    <nav aria-label="Điều hướng chính" className="fixed z-30 left-4 right-4 bottom-[calc(env(safe-area-inset-bottom)+8px)] flex items-center gap-3">
      <div className="glass flex flex-1 h-16 rounded-full p-1">
        {TABS.map(({ href, label, Icon }) => {
          const active = path.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? 'page' : undefined}
              className={`flex-1 flex flex-col items-center justify-center gap-0.5 rounded-full transition-colors ${active ? 'bg-black/[0.06] text-primary' : 'text-black'}`}
            >
              <span className="relative"><Icon className="w-7 h-7" />{badge(href)}</span>
              <span className="text-[11px] font-medium leading-none tracking-tight">{label}</span>
            </Link>
          );
        })}
      </div>
      <button type="button" aria-label="Trợ lý" onClick={() => setAiOpen(true)}
        className="glass shrink-0 w-16 h-16 rounded-full grid place-items-center text-primary active:scale-95 transition-transform">
        <IconSparkle className="w-7 h-7" />
      </button>
    </nav>
    {assistant}
    </>
  );
}
