'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Block, Button, List, ListItem, Navbar, Page, Preloader, Segmented, SegmentedButton } from 'konsta/react';
import { GlassButton } from '@/components/Glass';
import { EmptyState, SectionTitle } from '@/components/Sections';
import { canHost, useApp } from '@/lib/app-context';
import { supabase } from '@/lib/supabase';
import { must, useLoad } from '@/lib/useLoad';
import { fmtDate, PARTS } from '@/lib/format';
import type { Poll, PollOption, Session } from '@/lib/types';
import TeamSwitcher from '@/components/TeamSwitcher';
import StatusChip from '@/components/StatusChip';
import { IconCalendarFill, IconPlus } from '@/components/Icons';

type Row = Session & { registrations: { count: number }[] };
type PollRow = Poll & { poll_options: PollOption[] };

export default function SessionsPage() {
  const { team } = useApp();
  const [tab, setTab] = useState<'sessions' | 'polls'>('sessions');
  const host = canHost(team?.role);
  const teamId = team!.id;

  const sessions = useLoad(async () => must<Row[]>(await supabase
    .from('sessions').select('*, registrations(count)').eq('team_id', teamId)
    .order('play_date', { ascending: false }).limit(60)), [teamId]);
  const polls = useLoad(async () => must<PollRow[]>(await supabase
    .from('polls').select('*, poll_options(*)').eq('team_id', teamId)
    .order('created_at', { ascending: false }).limit(20)), [teamId]);

  const upcoming = (sessions.data ?? []).filter((s) => s.status === 'open' || s.status === 'locked').reverse();
  const past = (sessions.data ?? []).filter((s) => s.status === 'closed' || s.status === 'cancelled');

  const addHref = tab === 'sessions' ? '/buoi/moi' : '/vote/moi';
  return (
    <Page className="pb-28">
      <Navbar
        large
        transparent
        title="Buổi"
        left={<TeamSwitcher />}
        right={host ? <GlassButton href={addHref} label="Tạo mới" className="mr-2 !px-0 w-11"><IconPlus /></GlassButton> : undefined}
      />
      <Block>
        <Segmented strong>
          <SegmentedButton active={tab === 'sessions'} onClick={() => setTab('sessions')}>Buổi chơi</SegmentedButton>
          <SegmentedButton active={tab === 'polls'} onClick={() => setTab('polls')}>Vote lịch</SegmentedButton>
        </Segmented>
      </Block>

      {tab === 'sessions' && (sessions.loading && !sessions.data ? <Block className="text-center"><Preloader /></Block> : (
        <>
          {upcoming.length === 0 && past.length === 0 ? (
            <EmptyState
              icon={<IconCalendarFill />}
              title="Chưa có buổi nào"
              text={host ? 'Tạo buổi để mọi người đăng ký, hoặc tạo vote lịch để hỏi trước.' : 'Host tạo buổi xong sẽ hiện ở đây.'}
              action={host ? <Button rounded component={Link} href="/buoi/moi" className="px-6">Tạo buổi</Button> : undefined}
            />
          ) : (
            <>
              <SectionTitle>Sắp tới</SectionTitle>
              {upcoming.length === 0
                ? <p className="px-4 text-[15px] text-black/50">Chưa có buổi sắp tới.</p>
                : <List strong inset dividers className="!mt-0">{upcoming.map((s) => <SessionItem key={s.id} s={s} />)}</List>}
            </>
          )}
          {past.length > 0 && (
            <>
              <SectionTitle>Đã chơi</SectionTitle>
              <List strong inset dividers className="!mt-0">{past.map((s) => <SessionItem key={s.id} s={s} />)}</List>
            </>
          )}
        </>
      ))}

      {tab === 'polls' && (
        <>
          {polls.data?.length === 0 && (
            <EmptyState
              icon={<IconCalendarFill />}
              title="Chưa có vote nào"
              text={host ? 'Hỏi mọi người tuần này đánh ngày nào, chốt được rồi mới đặt sân.' : 'Host tạo vote lịch xong sẽ hiện ở đây.'}
              action={host ? <Button rounded component={Link} href="/vote/moi" className="px-6">Tạo vote</Button> : undefined}
            />
          )}
          <List strong inset dividers>
            {polls.data?.map((p) => (
              <ListItem
                key={p.id}
                link
                component={Link}
                linkProps={{ href: `/v/${p.public_token}` }}
                title={p.title}
                subtitle={[...p.poll_options].sort((a, b) => a.day.localeCompare(b.day) || a.sort - b.sort)
                  .map((o) => `${fmtDate(o.day)}${o.part ? ' ' + PARTS[o.part].toLowerCase() : ''}`).join(' · ')}
              />
            ))}
          </List>
        </>
      )}
    </Page>
  );
}

function SessionItem({ s }: { s: Row }) {
  return (
    <ListItem
      link
      component={Link}
      linkProps={{ href: `/buoi/${s.id}` }}
      title={s.title}
      subtitle={`${fmtDate(s.play_date)} · ${s.registrations[0]?.count ?? 0} người`}
      after={<StatusChip status={s.status} />}
    />
  );
}
