'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Block, List, ListInput, Navbar, Page, Preloader } from 'konsta/react';
import { BackButton, GlassButton } from '@/components/Glass';
import { Footnote, SectionTitle } from '@/components/Sections';
import { IconCheck, IconShare } from '@/components/Icons';
import { supabase, errorText } from '@/lib/supabase';
import { canHost, useApp } from '@/lib/app-context';
import { fmtDate, isFullName, PARTS } from '@/lib/format';
import { guestDeviceId } from '@/lib/device';
import { shareLink } from '@/lib/share';

type Opt = { id: string; day: string; part: string | null; votes: { name: string; is_guest: boolean }[] };
type PubPoll = { poll: { id: string; team_id: string; title: string }; team_name: string; options: Opt[] };

/** Poll page for both team members (vote as themselves) and guests (vote with full name). */
export default function PollPage() {
  const { token } = useParams<{ token: string }>();
  const { ready, user, teams } = useApp();
  const router = useRouter();
  const [p, setP] = useState<PubPoll | null | undefined>(undefined);
  const [mine, setMine] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');

  const team = p ? teams.find((t) => t.id === p.poll.team_id) : undefined;
  const asMember = !!user && !!team;
  const key = `cl.vote.${token}`;

  const load = useCallback(async () => {
    const { data } = await supabase.rpc('public_poll', { p_token: token });
    setP((data as PubPoll) ?? null);
  }, [token]);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!p || !ready) return;
    if (asMember) {
      supabase.from('poll_votes').select('option_id').eq('user_id', user!.id).in('option_id', p.options.map((o) => o.id))
        .then(({ data }) => setMine((data ?? []).map((v) => v.option_id)));
    } else {
      try {
        const saved = JSON.parse(localStorage.getItem(key) ?? '{}');
        setMine(saved.options ?? []);
        if (saved.name) setName(saved.name);
      } catch {}
    }
  }, [p, ready, asMember, user, key]);

  if (p === undefined) return <Page><Block className="text-center mt-24"><Preloader /></Block></Page>;
  if (p === null) return <Page><Block strong inset className="mt-24 text-center">Không tìm thấy vote này.</Block></Page>;

  const toggle = async (o: Opt) => {
    const on = !mine.includes(o.id);
    setErr('');
    if (asMember) {
      const { error } = on
        ? await supabase.from('poll_votes').insert({ option_id: o.id, user_id: user!.id })
        : await supabase.from('poll_votes').delete().eq('option_id', o.id).eq('user_id', user!.id);
      if (error) return setErr(errorText(error));
    } else {
      if (on && !isFullName(name)) return setErr('Nhập đầy đủ họ và tên trước khi vote.');
      const { error } = await supabase.rpc('guest_vote', { p_token: token, p_option: o.id, p_name: name, p_device: guestDeviceId(), p_on: on });
      if (error) return setErr(errorText(error));
    }
    const next = on ? [...mine, o.id] : mine.filter((x) => x !== o.id);
    setMine(next);
    if (!asMember) try { localStorage.setItem(key, JSON.stringify({ name, options: next })); } catch {}
    load();
  };

  const share = async () => {
    const r = await shareLink(p.poll.title, `${p.poll.title} Vote ở đây:`, location.href);
    if (r === 'copied') setMsg('Đã copy link, dán vào Zalo nhé.');
  };
  const max = Math.max(1, ...p.options.map((o) => o.votes.length));

  return (
    <Page className="pb-28">
      <Navbar left={asMember ? <BackButton onClick={() => router.push('/buoi')} /> : undefined}
        right={<GlassButton onClick={share} label="Chia sẻ" className="mr-2 !px-0 w-11"><IconShare /></GlassButton>} />
      <div className="px-4 pt-1 pb-2">
        <p className="text-[15px] text-black/50">{p.team_name} · Vote lịch</p>
        <h1 className="text-[28px] leading-tight font-bold tracking-tight">{p.poll.title}</h1>
      </div>
      {!asMember && (
        <List strongIos insetIos>
          <ListInput label="Họ và tên của bạn" placeholder="Nguyễn Văn Tuấn" value={name} onChange={(e) => setName(e.target.value)} />
        </List>
      )}
      <SectionTitle>Bạn đi được hôm nào?</SectionTitle>
      <Footnote>Chọn được nhiều ngày.</Footnote>
      <List strong inset dividers className="!mt-0">
        {p.options.map((o) => {
          const on = mine.includes(o.id);
          return (
            <li key={o.id} className="px-4 py-3 space-y-2">
              <button type="button" onClick={() => toggle(o)} className="w-full flex items-center gap-3 text-left">
                <span className={`w-6 h-6 shrink-0 rounded-full grid place-items-center ${on ? 'bg-primary text-white' : 'border-[1.5px] border-black/25'}`}>
                  {on && <IconCheck className="w-4 h-4" />}
                </span>
                <span className="flex-1 text-[17px]">{fmtDate(o.day)}{o.part ? ` · ${PARTS[o.part]}` : ''}</span>
                <span className="tabular text-[17px] text-black/50">{o.votes.length}</span>
              </button>
              <div className="ml-9 h-1.5 rounded-full bg-black/6 overflow-hidden">
                <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${(o.votes.length / max) * 100}%` }} />
              </div>
              {o.votes.length > 0 && <p className="ml-9 text-[13px] text-black/50">{o.votes.map((v) => v.name).join(', ')}</p>}
              {canHost(team?.role) && o.votes.length > 0 && (
                <button type="button" onClick={() => router.push(`/buoi/moi?from=${o.id}`)}
                  className="ml-9 h-8 px-3 rounded-full bg-primary/12 text-[15px] font-semibold text-primary">Tạo buổi từ lựa chọn này</button>
              )}
            </li>
          );
        })}
      </List>
      {err && <p className="px-8 text-red-600 text-[15px]">{err}</p>}
      {msg && <p className="px-8 text-[15px] text-black/60">{msg}</p>}
      <Footnote>Vote chỉ là dự kiến, chưa tính tiền. Khi host tạo buổi từ lựa chọn bạn vote, bạn sẽ có tên trong danh sách. Không đi thì vào buổi bấm hủy trước khi host chốt danh sách.</Footnote>
    </Page>
  );
}
