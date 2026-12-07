'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Glass, Icon as KIcon, Link as KLink, Tabbar, TabbarLink, ToolbarPane } from 'konsta/react';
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
const FORMS = [/^\/buoi\/moi/, /^\/vote\/moi/, /\/chot$/, /\/sua$/, /^\/team\/(san|cau|tao|link)/, /^\/toi\/(ngan-hang|cai-dat)/];
export const hidesTabBar = (path: string) => FORMS.some((r) => r.test(path));

/** Konsta Tabbar. "Của tôi" shows how many sessions you still owe; "Team" shows open suggestions for admins. */
/** Darker brand green on the selected tab: brand green on the grey selection pill is 3.8:1, too low for 12px text. */
const ACTIVE = { textActiveIos: 'text-[#085e46] dark:text-[#2dd49c]', textActiveMaterial: 'text-[#085e46] dark:text-[#2dd49c]' };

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

  // Badge: Konsta's Icon badge; the count is also in the link's accessible name.
  const badge = (href: string): [number, string, string] | null => (href === '/toi' && owe > 0 ? [owe, `${owe} buổi cần trả`, 'bg-red-600']
    : href === '/team' && hints > 0 ? [hints, `${hints} gợi ý thêm vào sân và cầu`, 'bg-primary'] : null);

  // iOS 26 "3 + 1": tabs in one glass pane, the assistant in its own round pane. Android: Material bar, assistant as 4th tab.
  return (
    <>
      <Tabbar labels icons className="left-0 bottom-0 fixed" aria-label="Điều hướng chính">
        <ToolbarPane className="flex-1">
          {TABS.map(({ href, label, Icon }) => {
            const b = badge(href);
            return (
              <TabbarLink key={href} active={path.startsWith(href)} component={Link} linkProps={{ href }} colors={ACTIVE}
                aria-label={b ? `${label}, ${b[1]}` : undefined}
                icon={<KIcon ios={<Icon className="w-7 h-7" />} material={<Icon className="w-6 h-6" />}
                  badge={b ? b[0] : undefined} badgeColors={b ? { bg: b[2] } : undefined} />}
                label={label} />
            );
          })}
          {!ios && <TabbarLink active={aiOpen} onClick={() => setAiOpen(true)} icon={<IconSparkle />} label="Trợ lý" />}
        </ToolbarPane>
        {ios && (
          // Plain Konsta Glass, not a ToolbarPane: a pane with no active tab draws Konsta's selection
          // pill one slot to its left (translateX(-100%)), which showed as a grey smudge on "Của tôi".
          <Glass className="h-full w-16 shrink-0 rounded-full flex items-center justify-center">
            <KLink iconOnly onClick={() => setAiOpen(true)} aria-label="Trợ lý" className="h-full text-primary"><IconSparkle className="w-7 h-7" /></KLink>
          </Glass>
        )}
      </Tabbar>
      {assistant}
    </>
  );
}
