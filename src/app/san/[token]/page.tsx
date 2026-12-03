'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Actions, ActionsButton, ActionsGroup, ActionsLabel, List, ListInput, ListItem, Preloader } from 'konsta/react';
import { AppSheet, Avatar, Confirm, Footnote, SectionTitle, SheetAction } from '@/components/Sections';
import { nameTakenMsg, parseNames } from '@/lib/names';
import LinkGone from '@/components/LinkGone';
import TeamsEditor, { type DraftTeam } from '@/components/play/TeamsEditor';
import Scoreboard from '@/components/play/Scoreboard';
import { IconCheck, IconChevron, IconClose } from '@/components/Icons';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/lib/app-context';
import { logAction } from '@/lib/share';
import { toHHMM } from '@/lib/format';
import {
  courtSpans, personStats, setWinner, standings, teamSize, upcoming, vnNowMin, vnToday,
  type Board, type PlayMatch, type PlayRound, type PlayTeam,
} from '@/lib/play';

const ERR: Record<string, string> = {
  forbidden: 'Bạn không có quyền làm việc này.',
  need_two_teams: 'Cần ít nhất 2 đội có người.',
  team_playing: 'Đội đang trên sân không bỏ được. Chờ đánh xong set đã.',
  round_ended: 'Vòng đấu này đã kết thúc.',
};
const errText = (e: { message?: string } | null) => (e ? ERR[e.message ?? ''] ?? 'Không lưu được, thử lại nhé.' : null);

/** Sân đấu: its own full screen (no tab bar), for members and guests by the session's public link. */
export default function CourtPage() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const { user } = useApp();
  const [b, setB] = useState<Board | null | undefined>(undefined);
  const busy = useRef<Promise<void> | null>(null);
  const again = useRef(false);

  // Many quick changes (score taps) arrive as many signals: run one load at a time, then once more.
  const load = useCallback(async () => {
    if (busy.current) { again.current = true; return; }
    busy.current = (async () => {
      const { data, error } = await supabase.rpc('play_board', { p_token: token });
      setB(error ? null : (data as Board) ?? null);
    })();
    await busy.current;
    busy.current = null;
    if (again.current) { again.current = false; load(); }
  }, [token]);

  useEffect(() => {
    load();
    const ch = supabase.channel(`play:${token}`).on('broadcast', { event: 'change' }, () => load()).subscribe();
    const poll = setInterval(load, 20000);
    const vis = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', vis);
    return () => { supabase.removeChannel(ch); clearInterval(poll); document.removeEventListener('visibilitychange', vis); };
  }, [load, token]);
  // After migration 0010 changes are announced on the session id: the same for every link of the session.
  const sid = b?.session.id;
  useEffect(() => {
    if (!sid) return;
    const ch = supabase.channel(`play:${sid}`).on('broadcast', { event: 'change' }, () => load()).subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [sid, load]);
  const [gone, setGone] = useState<boolean | null>(null);
  useEffect(() => {
    if (b !== null) return;
    supabase.rpc('link_open', { p_token: token, p_count: false }).then(({ data }) => setGone((data as { state?: string } | null)?.state === 'revoked'));
  }, [b, token]);

  if (b === undefined) return <Shell><div className="mt-24 text-center"><Preloader /></div></Shell>;
  if (b === null) return <LinkGone revoked={!!gone} />;
  const exit = () => router.push(b.can_manage || b.me ? `/buoi/${b.session.id}` : `/b/${token}`);
  return <Court b={b} reload={load} exit={exit} userId={user?.id ?? null} />;
}

/** The app frame is pinned to the screen (globals.css), so this screen scrolls inside itself. */
function Shell({ children }: { children: React.ReactNode }) {
  return <div className="h-full overflow-y-auto overscroll-y-none bg-[#f2f2f7]">{children}</div>;
}

/** Slim dark-green bar: one button on the left, title + one line under it. */
function Header({ left, title, sub }: { left: React.ReactNode; title: string; sub: string }) {
  return (
    <div className="sticky top-0 z-20 bg-[#0b3d2e] text-white pt-[env(safe-area-inset-top)]">
      <div className="flex items-center gap-1 h-14 px-2">
        {left}
        <div className="min-w-0 leading-tight">
          <h1 className="text-[17px] font-semibold">{title}</h1>
          <p className="text-[13px] text-white/75 truncate">{sub}</p>
        </div>
      </div>
    </div>
  );
}

/** Two-option switch, 44px tall. */
function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-2 p-0.5 rounded-xl bg-black/[0.07]">
      {options.map(([v, text]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)}
          className={`h-11 rounded-[10px] text-[15px] font-semibold ${value === v ? 'bg-white shadow-sm' : 'text-black/60'}`}>{text}</button>
      ))}
    </div>
  );
}

/** Fixed bar at the bottom with the screen's main buttons (thumb zone). */
function BottomBar({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="h-32" />
      <div className="fixed inset-x-0 bottom-0 z-20 bg-white/95 backdrop-blur border-t border-black/10 px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+12px)]">
        {children}
      </div>
    </>
  );
}

const btn = 'h-12 rounded-full text-[17px] font-semibold active:opacity-70 disabled:opacity-40';

function Court({ b, reload, exit, userId }: { b: Board; reload: () => Promise<void>; exit: () => void; userId: string | null }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);
  const [setup, setSetup] = useState(false);
  const [menu, setMenu] = useState(false);
  const [editTeams, setEditTeams] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [askEnd, setAskEnd] = useState(false);
  const [scoreFor, setScoreFor] = useState<PlayMatch | null>(null);
  const [watch, setWatch] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  // Court-side taps: one save at a time, always the latest score, so saves never land out of order.
  const pending = useRef<{ id: string; a: number; b: number } | null>(null);
  const sending = useRef(false);
  const saveScore = async (id: string, a: number, z: number) => {
    pending.current = { id, a, b: z };
    if (sending.current) return;
    sending.current = true;
    while (pending.current) {
      const p = pending.current;
      pending.current = null;
      await supabase.rpc('play_score', { p_match: p.id, p_a: p.a, p_b: p.b });
    }
    sending.current = false;
  };

  const active = b.rounds.find((r) => !r.ended_at) ?? null;
  const last = b.rounds.at(-1) ?? null;
  const shown = active ?? last;
  const name = (id: string) => b.regs.find((r) => r.id === id)?.name ?? 'Người đã rời buổi';
  const team = (r: PlayRound, id: string) => r.teams.find((t) => t.id === id)!;
  const people = (t: PlayTeam) => t.members.map(name).join(' · ') || 'Chưa có người';
  const mine = (m: PlayMatch, r: PlayRound) => !!b.me && [team(r, m.team_a), team(r, m.team_b)].some((t) => t.members.includes(b.me!));
  const canAct = (m: PlayMatch, r: PlayRound) => b.can_manage || mine(m, r);
  const today = b.session.play_date === vnToday();
  const nowMin = vnNowMin(new Date(now));
  const spans = courtSpans(b.courts);
  const run = async (fn: () => PromiseLike<{ error: { message?: string } | null }>) => {
    const { error } = await fn();
    setMsg(errText(error) ?? '');
    await reload();
    return error;
  };

  // Manager setting up the first round (or a new one): its own steps.
  if (b.can_manage && (setup || (!active && !last))) {
    return <Setup b={b} prev={last} onCancel={last ? () => setSetup(false) : exit} onDone={async () => { setSetup(false); await reload(); }} />;
  }

  const playing = active ? active.matches.filter((m) => m.status === 'playing') : [];
  const busyTeams = new Set(playing.flatMap((m) => [m.team_a, m.team_b]));
  const courtLabels = active ? [...new Set([...active.courts, ...playing.map((m) => m.court!)])] : [];
  const next = active ? upcoming(active, 3) : [];
  const finished = !!active && !playing.length && !active.matches.some((m) => m.status === 'todo');
  const closedCourts = active ? spans.filter((c) => !active.courts.includes(c.label) && today && nowMin >= c.start_min && nowMin < c.end_min) : [];
  const watched = active?.matches.find((m) => m.id === watch && m.status === 'playing') ?? null;
  const myTeam = active?.teams.find((t) => !t.removed && b.me && t.members.includes(b.me)) ?? null;
  const waitFor = (m: PlayMatch, r: PlayRound) => {
    const busy = [m.team_a, m.team_b].filter((t) => busyTeams.has(t)).map((t) => `Đội ${team(r, t).no}`);
    return busy.length ? `chờ ${busy.join(', ')}` : 'chờ sân trống';
  };
  const summary = finished || (!active && !!last);

  return (
    <Shell>
      <Header title="Sân đấu"
        sub={`${b.session.title}${shown ? ` · Vòng ${shown.no} · ${shown.mode === 'double' ? 'Đôi' : 'Đơn'}` : ''}`}
        left={<button type="button" onClick={exit} aria-label="Đóng sân đấu" className="h-11 w-11 shrink-0 grid place-items-center rounded-full active:bg-white/15"><IconClose className="w-6 h-6" /></button>} />

      {msg && <p role="alert" className="mx-4 mt-3 rounded-xl bg-red-50 px-4 py-2.5 text-[15px] text-red-700">{msg}</p>}

      {!shown && (
        <p className="mt-16 px-8 text-center text-[17px] text-black/60">Chưa bắt đầu vòng đấu. Khi host bắt đầu, sân và lượt đánh sẽ hiện ở đây.</p>
      )}

      {active && !finished && (
        <>
          <YouCard b={b} r={active} myTeam={myTeam} playing={playing} next={next} waitFor={waitFor} />

          <SectionTitle>Trên sân</SectionTitle>
          <div className="px-4 space-y-3">
            {courtLabels.map((label) => {
              const m = playing.find((x) => x.court === label);
              const span = spans.find((c) => c.label === label);
              const over = !!span && today && nowMin >= span.end_min;
              const open = active.courts.includes(label);
              const drop = b.can_manage && open && over && (
                <button type="button" aria-label={`Bỏ ${label}`} onClick={() => run(() => supabase.rpc('play_courts', { p_round: active.id, p_courts: active.courts.filter((c) => c !== label) }))}
                  className={`h-11 w-11 -mr-2 shrink-0 grid place-items-center rounded-full ${m ? 'bg-white/15 active:bg-white/30' : 'bg-black/5 active:bg-black/10'}`}><IconClose className="w-5 h-5" /></button>
              );
              if (!m) return (
                <div key={label} className="rounded-2xl bg-white px-4 py-3 flex items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-[17px] font-semibold">{label} <span className="font-normal text-black/60">· trống</span></p>
                    <p className="text-[15px] text-black/60 truncate">
                      {over ? `Hết giờ ${toHHMM(span!.end_min)}` : next[0] ? `Kế tiếp: Đội ${team(active, next[0].team_a).no} – Đội ${team(active, next[0].team_b).no} · ${waitFor(next[0], active)}` : 'Không còn trận chờ'}
                    </p>
                  </div>
                  {drop}
                </div>
              );
              const a = team(active, m.team_a), z = team(active, m.team_b);
              return (
                <div key={label} className="rounded-2xl bg-[#11553f] text-white p-3">
                  <div className="flex items-center gap-2 h-11 px-1">
                    <p className="flex-1 text-[17px] font-semibold">
                      {label}
                      {m.started_at && <span className="font-normal text-white/75"> · {Math.max(Math.floor((now - Date.parse(m.started_at)) / 60000), 0)} phút</span>}
                    </p>
                    {over && <span className="text-[13px] text-amber-300">Hết giờ {toHHMM(span!.end_min)}</span>}
                    {drop}
                  </div>
                  <button type="button" onClick={() => setWatch(m.id)} aria-label={`Theo dõi ${label}`} className="block w-full text-left">
                    <CourtLines>
                      <TeamSide t={a} names={a.members.map(name)} me={b.me} right={false} />
                      <TeamSide t={z} names={z.members.map(name)} me={b.me} right />
                      <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-xl bg-white text-[#0b3d2e] px-3 py-1.5 text-[32px] font-bold tabular leading-none shadow-lg">
                        {m.score_a}–{m.score_b}
                      </span>
                    </CourtLines>
                  </button>
                  <div className="mt-3 flex gap-2">
                    <button type="button" onClick={() => setWatch(m.id)} className="flex-1 h-11 rounded-full bg-white/15 text-[15px] font-semibold active:opacity-60">Theo dõi</button>
                    {canAct(m, active) && (
                      <button type="button" onClick={() => setScoreFor(m)} className="flex-1 h-11 rounded-full bg-white text-[#0b3d2e] text-[15px] font-semibold active:opacity-60">Xong set</button>
                    )}
                  </div>
                  {!open && <p className="mt-2 px-1 text-[13px] text-white/75">Sân này đóng sau set này.</p>}
                </div>
              );
            })}
            {b.can_manage && closedCourts.map((c) => (
              <div key={c.label} className="rounded-2xl bg-white pl-4 pr-2 py-2 flex items-center gap-3">
                <p className="flex-1 text-[17px]">{c.label} <span className="text-black/60">· đến {toHHMM(c.end_min)}</span></p>
                <button type="button" onClick={() => run(() => supabase.rpc('play_courts', { p_round: active.id, p_courts: [...active.courts, c.label] }))}
                  className="h-11 px-4 rounded-full bg-primary/10 text-primary text-[15px] font-semibold active:opacity-60">Mở sân</button>
              </div>
            ))}
          </div>

          {next.length > 0 && (
            <>
              <SectionTitle>Kế tiếp</SectionTitle>
              <List strong inset dividers className="!mt-0">
                {next.map((m, i) => {
                  const a = team(active, m.team_a), z = team(active, m.team_b);
                  return (
                    <ListItem key={m.id} strongTitle={false}
                      media={<span className="w-7 h-7 rounded-full bg-black/5 grid place-items-center text-[15px] font-semibold tabular">{i + 1}</span>}
                      title={<span className={mine(m, active) ? 'font-semibold' : ''}>Đội {a.no} – Đội {z.no}{mine(m, active) ? ' · bạn' : ''}</span>}
                      subtitle={<span className="block truncate text-black/60">{people(a)} / {people(z)}</span>}
                      text={<span className="text-[13px] text-black/60">{waitFor(m, active)[0].toUpperCase() + waitFor(m, active).slice(1)}</span>} />
                  );
                })}
              </List>
            </>
          )}
        </>
      )}

      {summary && shown && <Winner r={shown} people={people} finished={finished} />}

      {shown && (
        <>
          <Ranking b={b} r={shown} people={people} />
          <Schedule r={shown} name={name} people={people} me={b.me}
            onTap={b.can_manage ? (m) => setScoreFor(m) : undefined} />
        </>
      )}

      {b.can_manage && active && !finished && (
        <BottomBar>
          <div className="flex gap-2">
            <button type="button" onClick={() => setEditTeams(true)} className={`flex-1 bg-primary/10 text-primary ${btn}`}>Sửa đội</button>
            <button type="button" onClick={() => setAddOpen(true)} className={`flex-1 bg-primary/10 text-primary ${btn}`}>Thêm người</button>
            <button type="button" onClick={() => setMenu(true)} aria-label="Thêm tuỳ chọn" className={`w-12 bg-black/5 text-[22px] leading-none ${btn}`}>⋯</button>
          </div>
        </BottomBar>
      )}
      {b.can_manage && summary && (
        <BottomBar>
          <div className="flex gap-2">
            <button type="button" onClick={async () => { if (active) await run(() => supabase.rpc('play_end', { p_round: active.id })); exit(); }}
              className={`flex-1 bg-primary/10 text-primary ${btn}`}>Xong, về buổi chơi</button>
            <button type="button" onClick={() => setSetup(true)} className={`flex-1 bg-primary text-white ${btn}`}>Chơi vòng mới</button>
          </div>
        </BottomBar>
      )}
      {!(b.can_manage && shown) && <div className="h-[calc(env(safe-area-inset-bottom)+32px)]" />}

      {/* Organiser tools */}
      <Actions opened={menu} onBackdropClick={() => setMenu(false)}>
        <ActionsGroup>
          <ActionsLabel>Vòng {active?.no}</ActionsLabel>
          <ActionsButton colors={{ textIos: 'text-red-600', textMaterial: 'text-red-600' }} onClick={() => { setMenu(false); setAskEnd(true); }}>Kết thúc vòng đấu</ActionsButton>
        </ActionsGroup>
        <ActionsGroup><ActionsButton bold onClick={() => setMenu(false)}>Hủy</ActionsButton></ActionsGroup>
      </Actions>
      <Confirm opened={askEnd} onClose={() => setAskEnd(false)} danger title="Kết thúc vòng đấu?" confirmLabel="Kết thúc"
        text="Bảng xếp hạng chốt theo các trận đã đánh. Set đang đánh dở không được tính." onConfirm={() => run(() => supabase.rpc('play_end', { p_round: active!.id }))} />

      {active && (
        <EditTeamsSheet opened={editTeams} onClose={() => setEditTeams(false)} b={b} r={active}
          onSave={async (teams) => {
            const e = await run(() => supabase.rpc('play_set_teams', { p_round: active.id, p_teams: teams.map((t) => ({ id: t.id ?? null, members: t.members })) }));
            if (!e) setEditTeams(false);
            return errText(e);
          }} />
      )}
      <AddPeopleSheet opened={addOpen} onClose={() => setAddOpen(false)} b={b} r={active} userId={userId} onDone={reload} />

      {scoreFor && shown && (
        <ScoreSheet m={scoreFor} r={shown} name={name} onClose={() => setScoreFor(null)}
          onSave={async (a, z) => {
            const e = await run(() => scoreFor.status === 'done'
              ? supabase.rpc('play_score', { p_match: scoreFor.id, p_a: a, p_b: z })
              : supabase.rpc('play_finish', { p_match: scoreFor.id, p_a: a, p_b: z }));
            if (!e) setScoreFor(null);
            return errText(e);
          }} />
      )}

      {watched && active && (
        <Scoreboard court={watched.court ?? ''} teamA={`Đội ${team(active, watched.team_a).no}`} teamB={`Đội ${team(active, watched.team_b).no}`}
          names={[people(team(active, watched.team_a)), people(team(active, watched.team_b))]}
          score={[watched.score_a, watched.score_b]} canScore={canAct(watched, active)}
          onScore={(a, z) => { saveScore(watched.id, a, z); }}
          onFinish={async (a, z) => {
            const { error } = await supabase.rpc('play_finish', { p_match: watched.id, p_a: a, p_b: z });
            if (!error) { setWatch(null); await reload(); }
            return errText(error);
          }}
          onClose={() => setWatch(null)} />
      )}
    </Shell>
  );
}

/** The question everyone asks: is it my turn? Only for someone in this round. */
function YouCard({ b, r, myTeam, playing, next, waitFor }: {
  b: Board; r: PlayRound; myTeam: PlayTeam | null; playing: PlayMatch[]; next: PlayMatch[]; waitFor: (m: PlayMatch, r: PlayRound) => string;
}) {
  if (!b.me) return null;
  const no = (id: string) => r.teams.find((t) => t.id === id)!.no;
  const has = (m: PlayMatch) => !!myTeam && (m.team_a === myTeam.id || m.team_b === myTeam.id);
  let tone = 'bg-white', title: string, sub: string;
  if (!myTeam) {
    if (!b.regs.find((x) => x.id === b.me)?.present) return null;
    title = 'Bạn chưa vào đội nào'; sub = 'Nhờ host xếp bạn vào đội.';
  } else {
    const on = playing.find(has);
    const idx = next.findIndex(has);
    const left = r.matches.filter((m) => m.status === 'todo' && has(m)).length;
    if (on) { tone = 'bg-primary text-white'; title = `Bạn đang đánh · ${on.court}`; sub = `Đội ${no(on.team_a)} – Đội ${no(on.team_b)} · ${on.score_a}–${on.score_b}`; }
    else if (idx >= 0) { tone = 'bg-amber-100'; title = idx === 0 ? 'Bạn vào sân trận tới' : 'Bạn sắp vào sân'; sub = `Đội ${no(next[idx].team_a)} – Đội ${no(next[idx].team_b)} · ${waitFor(next[idx], r)}`; }
    else if (left) { title = 'Bạn đang nghỉ'; sub = `Đội ${myTeam.no} còn ${left} trận trong vòng này.`; }
    else { title = 'Bạn đã đánh hết lượt vòng này'; sub = `Đội ${myTeam.no} · chờ các đội khác.`; }
  }
  return (
    <div className={`mx-4 mt-4 rounded-2xl px-4 py-3 ${tone}`}>
      <p className="text-[17px] font-semibold">{title}</p>
      <p className={`text-[15px] ${tone.includes('text-white') ? 'text-white/80' : 'text-black/60'}`}>{sub}</p>
    </div>
  );
}

/** Top of the round summary: the team that came first. */
function Winner({ r, people, finished }: { r: PlayRound; people: (t: PlayTeam) => string; finished: boolean }) {
  const top = standings(r)[0];
  return (
    <div className="mx-4 mt-4 rounded-2xl bg-[#0b3d2e] text-white px-4 py-5 text-center">
      <p className="text-[13px] text-white/75">{finished ? `Đã đánh hết lịch vòng ${r.no}` : `Vòng ${r.no} đã kết thúc`}</p>
      {top && top.played > 0 ? (
        <>
          <p className="mt-2 text-[44px] leading-none" aria-hidden>🏆</p>
          <p className="mt-2 text-[24px] font-bold">Đội {top.team.no} nhất vòng {r.no}</p>
          <p className="text-[15px] text-white/80">{people(top.team)}</p>
          <p className="mt-1 text-[15px] font-semibold tabular">{top.won} thắng · hiệu số {top.diff > 0 ? '+' : ''}{top.diff}</p>
        </>
      ) : <p className="mt-2 text-[17px]">Chưa có trận nào được đánh.</p>}
    </div>
  );
}

const medal = ['bg-amber-400 text-black', 'bg-slate-300 text-black', 'bg-orange-300 text-black'];

/** Teams by wins / point difference, or people by sets played (to see who played little). */
function Ranking({ b, r, people }: { b: Board; r: PlayRound; people: (t: PlayTeam) => string }) {
  const [tab, setTab] = useState<'team' | 'person'>('team');
  const stats = personStats(b.rounds);
  const persons = b.regs.filter((x) => stats.has(x.id) || x.present)
    .map((x) => ({ ...x, ...(stats.get(x.id) ?? { sets: 0, won: 0 }) }))
    .sort((x, y) => y.sets - x.sets || y.won - x.won || x.name.localeCompare(y.name));
  const counts = persons.filter((p) => p.present).map((p) => p.sets);
  const least = counts.length && Math.max(...counts) > Math.min(...counts) ? Math.min(...counts) : null;
  return (
    <>
      <SectionTitle action={<span className="text-[15px] text-black/60 tabular">{r.matches.filter((m) => m.status === 'done').length}/{r.matches.length} trận</span>}>Bảng xếp hạng</SectionTitle>
      <div className="px-4 mb-2"><Seg label="Xếp hạng theo" value={tab} onChange={setTab} options={[['team', 'Đội'], ['person', 'Người']]} /></div>
      <List strong inset dividers className="!mt-0">
        {tab === 'team' ? standings(r).map((s, i) => {
          const me = !!b.me && s.team.members.includes(b.me);
          return (
            <ListItem key={s.team.id} strongTitle={false} className={me ? 'bg-primary/[0.08]' : ''}
              media={<span className={`w-7 h-7 rounded-full grid place-items-center text-[15px] font-bold ${s.played && medal[i] ? medal[i] : 'bg-black/5'}`}>{s.played ? i + 1 : '–'}</span>}
              title={<span className={me ? 'font-semibold' : ''}>Đội {s.team.no}{me ? ' · Bạn' : ''}</span>}
              subtitle={<span className="block truncate text-black/60">{people(s.team)}</span>}
              after={<span className="text-[15px] text-black tabular text-right leading-tight">{s.won} thắng · {s.lost} thua<br /><span className="text-black/60">hiệu số {s.diff > 0 ? '+' : ''}{s.diff}</span></span>} />
          );
        }) : persons.map((p) => (
          <ListItem key={p.id} strongTitle={false} className={p.id === b.me ? 'bg-primary/[0.08]' : ''}
            title={<span className={p.id === b.me ? 'font-semibold' : ''}>{p.name}{p.id === b.me ? ' · Bạn' : ''}</span>}
            subtitle={least !== null && p.present && p.sets === least ? <span className="text-amber-700">Đánh ít nhất</span> : undefined}
            after={<span className="text-[15px] text-black tabular">{p.sets} set · {p.won} thắng</span>} />
        ))}
      </List>
    </>
  );
}

/** Every match of the round, folded by default. Organisers tap a finished one to fix its score. */
function Schedule({ r, name, people, me, onTap }: {
  r: PlayRound; name: (id: string) => string; people: (t: PlayTeam) => string; me: string | null; onTap?: (m: PlayMatch) => void;
}) {
  const [open, setOpen] = useState(false);
  const rank = (m: PlayMatch) => (m.status === 'playing' ? 0 : m.status === 'todo' ? 1 : 2);
  const done = r.matches.filter((m) => m.status === 'done').length;
  return (
    <>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
        className="mx-4 mt-7 mb-2 w-[calc(100%-2rem)] h-11 flex items-center justify-between">
        <h2 className="text-[20px] font-bold tracking-tight">Lịch vòng đấu</h2>
        <span className="flex items-center gap-1 text-[15px] text-black/60 tabular">{done}/{r.matches.length} trận
          <IconChevron className={`w-5 h-5 transition-transform ${open ? 'rotate-90' : ''}`} /></span>
      </button>
      {open && (
        <List strong inset dividers className="!mt-0">
          {[...r.matches].sort((a, z) => rank(a) - rank(z) || a.seq - z.seq).map((m) => {
            const a = r.teams.find((t) => t.id === m.team_a)!;
            const z = r.teams.find((t) => t.id === m.team_b)!;
            const isMine = !!me && (a.members.includes(me) || z.members.includes(me));
            const done = m.status === 'done';
            const win = done ? (m.score_a > m.score_b ? 0 : 1) : null;
            // Finished sets show who was on court then; others show the teams as they are now.
            const who = (t: PlayTeam, ids: string[]) => (done && ids.length ? ids.map(name).join(' · ') : people(t));
            const status = done ? <b className="tabular text-black">{m.score_a}–{m.score_b}</b>
              : m.status === 'playing' ? <span className="text-primary">Đang đánh · {m.court}</span>
              : <span className="text-black/60">{r.ended_at ? 'Không đánh' : 'Chưa đánh'}</span>;
            return (
              <ListItem key={m.id} strongTitle={false} link={!!onTap && done} chevron={false} onClick={onTap && done ? () => onTap(m) : undefined}
                title={<span className={isMine ? 'font-semibold' : ''}>
                  <span className={win === 0 ? 'font-bold' : ''}>Đội {a.no}</span> – <span className={win === 1 ? 'font-bold' : ''}>Đội {z.no}</span>
                  {a.removed || z.removed ? ' (đội đã bỏ)' : ''}</span>}
                subtitle={<span className="block truncate text-black/60">{who(a, m.players_a)} / {who(z, m.players_b)}</span>}
                after={<span className="text-[15px]">{status}</span>} />
            );
          })}
        </List>
      )}
    </>
  );
}

/** A badminton court seen from above (13.4 × 6.1 m, real line positions); children sit on the two halves. */
function CourtLines({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative aspect-[134/61] min-h-[150px] rounded-md bg-[#1f7a52] overflow-hidden">
      <svg viewBox="0 0 134 61" preserveAspectRatio="none" aria-hidden className="absolute inset-0 w-full h-full">
        <g fill="none" stroke="white" strokeOpacity={0.75} strokeWidth={1.5} vectorEffect="non-scaling-stroke">
          <rect x={0.5} y={0.5} width={133} height={60} vectorEffect="non-scaling-stroke" />
          <path vectorEffect="non-scaling-stroke" d="M0 4.6H134M0 56.4H134M47.2 0V61M86.8 0V61M7.6 0V61M126.4 0V61M0 30.5H47.2M86.8 30.5H134" />
        </g>
        <path d="M67 0V61" stroke="white" strokeWidth={3} strokeDasharray="2 1.5" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="relative grid grid-cols-2 h-full">{children}</div>
    </div>
  );
}

/** One half of the court: team label in the corner, each player in a service box (one name per line). */
function TeamSide({ t, names, me, right }: { t: PlayTeam; names: string[]; me: string | null; right: boolean }) {
  const isMe = !!me && t.members.includes(me);
  return (
    <div className={`relative min-w-0 flex flex-col justify-around items-center pt-7 pb-2 ${right ? 'pl-12 pr-2' : 'pl-2 pr-12'}`}>
      <span className={`absolute top-1.5 ${right ? 'right-1.5' : 'left-1.5'} rounded-full px-2 text-[13px] font-semibold ${isMe ? 'bg-white text-[#0b3d2e]' : 'bg-black/30'}`}>
        Đội {t.no}{isMe ? ' · bạn' : ''}
      </span>
      {(names.length ? names : ['Chưa có người']).map((n, i) => (
        <span key={i} className="max-w-full truncate rounded-md bg-black/30 px-1.5 text-[15px] font-medium">{n}</span>
      ))}
    </div>
  );
}

function ScoreSheet({ m, r, name, onClose, onSave }: {
  m: PlayMatch; r: PlayRound; name: (id: string) => string; onClose: () => void; onSave: (a: number, b: number) => Promise<string | null>;
}) {
  const a = r.teams.find((t) => t.id === m.team_a)!;
  const z = r.teams.find((t) => t.id === m.team_b)!;
  const live = m.score_a || m.score_b; // the court-side score, when someone kept it
  const [sa, setSa] = useState(live ? String(m.score_a) : '');
  const [sb, setSb] = useState(live ? String(m.score_b) : '');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const x = Number(sa), y = Number(sb);
  const filled = sa !== '' && sb !== '' && Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0;
  const big = filled && (x > 30 || y > 30);
  const tie = filled && x === y;
  const save = async () => {
    if (!filled || tie || big) return;
    setBusy(true);
    const e = await onSave(x, y);
    setBusy(false);
    if (e) setErr(e);
  };
  const box = (t: PlayTeam, ids: string[], v: string, set: (s: string) => void) => (
    <label className="min-w-0 flex flex-col items-center text-center">
      <span className="text-[17px] font-semibold">Đội {t.no}</span>
      <span className="text-[13px] text-black/60 leading-snug min-h-9">{(ids.length ? ids : t.members).map(name).join(' · ') || 'Chưa có người'}</span>
      <input type="number" inputMode="numeric" min={0} max={30} placeholder="0" value={v} aria-label={`Điểm Đội ${t.no}`}
        onChange={(e) => { set(e.target.value); setErr(''); }}
        className={`mt-2 w-full h-16 rounded-xl bg-[#f2f2f7] text-center text-[34px] font-bold tabular outline-none ${tie ? 'ring-2 ring-red-500' : 'focus:ring-2 focus:ring-primary'}`} />
    </label>
  );
  const w = filled && !tie ? (x > y ? a : z) : null;
  return (
    <AppSheet opened onClose={onClose} title={m.status === 'done' ? 'Sửa tỉ số' : `Xong set · ${m.court}`}
      action={<SheetAction onClick={save} disabled={busy || !filled || tie || big}>Lưu</SheetAction>}>
      <div className="mx-4 mt-3 rounded-2xl bg-white p-4 grid grid-cols-[1fr_auto_1fr] items-end gap-3">
        {box(a, m.players_a, sa, setSa)}
        <span className="h-16 grid place-items-center text-[28px] text-black/60">–</span>
        {box(z, m.players_b, sb, setSb)}
      </div>
      <div className="px-8 mt-3 text-[15px]" role={tie || big || err ? 'alert' : undefined}>
        {big ? <p className="text-red-600">Một set tối đa 30 điểm, kiểm tra lại nhé.</p>
          : tie ? <p className="text-red-600">Tỉ số đang hòa. Cầu lông không có hòa, kiểm tra lại nhé.</p>
          : err ? <p className="text-red-600">{err}</p>
          : w ? <p>Đội {w.no} thắng{setWinner(x, y) === null ? <span className="text-black/60"> · chưa đội nào đủ 21 điểm</span> : ''}{m.status !== 'done' ? <span className="text-black/60">. Lưu xong, sân này gọi trận tiếp theo.</span> : ''}</p>
          : <p className="text-black/60">Nhập điểm của cả 2 đội.</p>}
      </div>
    </AppSheet>
  );
}

/** Rearrange teams mid-round. Moving someone to "Chưa vào đội" takes them out (left early); a team left
 *  with nobody is dropped from the schedule after a confirm. */
function EditTeamsSheet({ opened, onClose, b, r, onSave }: {
  opened: boolean; onClose: () => void; b: Board; r: PlayRound; onSave: (t: DraftTeam[]) => Promise<string | null>;
}) {
  const live = r.teams.filter((t) => !t.removed);
  const [teams, setTeams] = useState<DraftTeam[]>([]);
  const [err, setErr] = useState('');
  const [ask, setAsk] = useState(false);
  const [was, setWas] = useState(false);
  if (opened !== was) { setWas(opened); if (opened) { setTeams(live.map((t) => ({ id: t.id, no: t.no, members: [...t.members] }))); setErr(''); } }
  const inTeams = new Set(live.flatMap((t) => t.members));
  const people = b.regs.filter((x) => x.present || inTeams.has(x.id));
  const dropped = live.filter((t) => !teams.some((d) => d.id === t.id && d.members.length));
  const nextNo = Math.max(0, ...r.teams.map((t) => t.no), ...teams.map((t) => t.no ?? 0)) + 1;
  const save = async () => setErr((await onSave(teams.filter((t) => t.members.length))) ?? '');
  const list = dropped.map((t) => `Đội ${t.no}`).join(', ');
  return (
    <AppSheet opened={opened} onClose={onClose} title="Sửa đội" action={<SheetAction onClick={() => (dropped.length ? setAsk(true) : save())}>Lưu</SheetAction>}>
      <p className="px-8 pt-3 pb-2 text-[13px] leading-snug text-black/60">Chạm 1 người rồi chạm đội, hoặc kéo thả. Người về sớm: đưa xuống Chưa vào đội.</p>
      {err && <p role="alert" className="px-8 pb-2 text-[15px] text-red-600">{err}</p>}
      <div className="px-4">
        <TeamsEditor people={people} teams={teams} size={teamSize(r.mode)} onChange={setTeams}
          footer={<button type="button" onClick={() => setTeams([...teams, { no: nextNo, members: [] }])} className="mt-3 w-full h-11 rounded-xl bg-white text-[17px] text-primary active:bg-black/5">+ Thêm đội</button>} />
      </div>
      <Confirm opened={ask} onClose={() => setAsk(false)} danger title={`Bỏ ${list} khỏi lịch?`} confirmLabel={`Bỏ ${list}`}
        text="Các trận đã đánh vẫn giữ. Các trận chưa đánh của đội này bị bỏ." onConfirm={save} />
    </AppSheet>
  );
}

/** Late arrivals: someone already on the list, a team member who did not sign up, or a new guest.
 *  Right after adding, offer a team with a free spot so nobody has to go to Sửa đội. */
function AddPeopleSheet({ opened, onClose, b, r, userId, onDone }: {
  opened: boolean; onClose: () => void; b: Board; r: PlayRound | null; userId: string | null; onDone: () => Promise<void>;
}) {
  const [members, setMembers] = useState<{ user_id: string; name: string }[]>([]);
  const [teamId, setTeamId] = useState('');
  const [guest, setGuest] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState<{ ids: string[]; name: string; placed?: string } | null>(null);
  useEffect(() => {
    if (!opened) { setAdded(null); return; }
    (async () => {
      const { data: s } = await supabase.from('sessions').select('team_id, registrations(user_id)').eq('id', b.session.id).single();
      if (!s) return;
      setTeamId(s.team_id);
      const taken = new Set((s.registrations as { user_id: string | null }[]).map((x) => x.user_id));
      const { data } = await supabase.from('team_members').select('user_id, nickname, profiles(display_name)').eq('team_id', s.team_id);
      setMembers(((data ?? []) as unknown as { user_id: string; nickname: string | null; profiles: { display_name: string } | null }[])
        .filter((m) => !taken.has(m.user_id)).map((m) => ({ user_id: m.user_id, name: m.nickname || m.profiles?.display_name || '?' })));
    })();
  }, [opened, b.session.id, b.regs.length]);
  const absent = b.regs.filter((x) => !x.present);
  const size = r ? teamSize(r.mode) : 0;
  const live = r ? r.teams.filter((t) => !t.removed) : [];
  const open = live.filter((t) => t.members.length < size);

  const step = async (fn: () => PromiseLike<{ data?: { id: string }[] | null; error: unknown }>, who: string[], id?: string) => {
    if (busy) return false;
    setBusy(true);
    const { data, error } = await fn();
    setBusy(false);
    if (error) { setErr('Không thêm được, thử lại nhé.'); return false; }
    setErr('');
    setAdded({ ids: id ? [id] : (data ?? []).map((x) => x.id), name: who.join(', ') });
    if (teamId) for (const n of who) logAction(teamId, b.session.id, 'add_person', { name: n });
    await onDone();
    return true;
  };
  const insert = (rows: { user_id?: string; guest_name?: string }[]) =>
    supabase.from('registrations').insert(rows.map((x) => ({ ...x, session_id: b.session.id, added_by: userId, is_walkin: true, present: true }))).select('id');
  const { names, dupes } = parseNames(guest, b.regs.map((x) => x.name));
  const newNo = r ? Math.max(0, ...r.teams.map((x) => x.no)) + 1 : 1;
  // One person: into a team with room, or a new team. Exactly a team's worth: they become a new team.
  const putIn = async (t: PlayTeam | null) => {
    if (!r || !added?.ids.length || busy) return;
    setBusy(true);
    const teams = live.map((x) => ({ id: x.id, members: x.id === t?.id ? [...x.members, ...added.ids] : x.members }));
    const { error } = await supabase.rpc('play_set_teams', { p_round: r.id, p_teams: t ? teams : [...teams, { id: null, members: added.ids }] });
    setBusy(false);
    if (error) return setErr(errText(error) ?? '');
    setAdded({ ...added, placed: `Đội ${t ? t.no : newNo}` });
    await onDone();
  };
  const row = (key: string, who: string, onAdd: () => void, guestRow?: boolean) => (
    <ListItem key={key} link chevron={false} strongTitle={false} media={<Avatar name={who} guest={guestRow} />} title={who}
      after={<span className="text-[17px] text-primary">Thêm</span>} onClick={onAdd} />
  );

  return (
    <AppSheet opened={opened} onClose={onClose} title="Thêm người" cancelLabel="" action={<SheetAction onClick={onClose}>Xong</SheetAction>}>
      <p className="px-8 pt-3 text-[13px] leading-snug text-black/60">Người thêm ở đây được tính vào buổi như người đến thêm.</p>
      {added && (
        <div role="status" className="mx-4 mt-3 rounded-2xl bg-primary/10 p-3">
          <p className="text-[15px]">Đã thêm <b>{added.name}</b>{added.placed ? <> vào <b>{added.placed}</b>.</> : '.'}</p>
          {r && !added.placed && added.ids.length > 1 && added.ids.length === size && (
            <button type="button" disabled={busy} onClick={() => putIn(null)} className="mt-2 h-11 px-4 rounded-full bg-primary text-white text-[15px] font-semibold active:opacity-70 disabled:opacity-50">
              Ghép thành Đội {newNo}
            </button>
          )}
          {r && !added.placed && added.ids.length > 1 && added.ids.length !== size && <p className="mt-1 text-[13px] text-black/60">Xếp đội cho họ ở Sửa đội.</p>}
          {r && !added.placed && added.ids.length === 1 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {open.map((t) => (
                <button key={t.id} type="button" disabled={busy} onClick={() => putIn(t)} className="h-11 px-4 rounded-full bg-primary text-white text-[15px] font-semibold active:opacity-70 disabled:opacity-50">
                  Cho vào Đội {t.no} · còn {size - t.members.length} chỗ
                </button>
              ))}
              <button type="button" disabled={busy} onClick={() => putIn(null)} className="h-11 px-4 rounded-full bg-white text-primary text-[15px] font-semibold active:opacity-70 disabled:opacity-50">Vào đội mới</button>
            </div>
          )}
        </div>
      )}
      {absent.length > 0 && (
        <>
          <SectionTitle>Đã đăng ký, chưa có mặt</SectionTitle>
          <List strong inset dividers className="!mt-0">
            {absent.map((x) => row(x.id, x.name, () => step(() => supabase.from('registrations').update({ present: true }).eq('id', x.id).select('id'), [x.name], x.id), x.is_guest))}
          </List>
        </>
      )}
      {members.length > 0 && (
        <>
          <SectionTitle>Thành viên team chưa đăng ký</SectionTitle>
          <List strong inset dividers className="!mt-0">
            {members.map((m) => row(m.user_id, m.name, () => step(() => insert([{ user_id: m.user_id }]), [m.name])))}
          </List>
        </>
      )}
      <SectionTitle>Khách mới</SectionTitle>
      <List strong inset className="!mt-0">
        <ListInput type="textarea" label="Tên khách" placeholder="VD: Tuấn, Hùng, Lan" value={guest} inputClassName="!h-16 resize-none"
          onChange={(e) => { setGuest(e.target.value); setErr(''); }} />
      </List>
      <Footnote>Nhiều khách thì cách nhau bằng dấu phẩy hoặc xuống dòng.</Footnote>
      {(names.length > 0 || dupes.length > 0) && (
        <div className="px-4 mb-2 flex flex-wrap gap-2">
          {names.map((n) => <span key={n} className="h-8 px-3 rounded-full bg-white text-[15px] grid place-items-center">{n}</span>)}
          {dupes.map((n, i) => <span key={`d${i}`} className="h-8 px-3 rounded-full bg-amber-100 text-amber-900 text-[15px] grid place-items-center line-through">{n}</span>)}
        </div>
      )}
      {dupes.length > 0 && <p className="px-8 mb-2 text-[13px] text-amber-800">{dupes.length === 1 ? nameTakenMsg(dupes[0]) : `Tên ${dupes.join(', ')} đã có trong danh sách. Thêm họ hoặc đặc điểm để phân biệt.`}</p>}
      <div className="px-4">
        <button type="button" disabled={!names.length || busy} onClick={() => step(() => insert(names.map((n) => ({ guest_name: n }))), names).then((ok) => ok && setGuest(''))}
          className="w-full h-11 rounded-xl bg-white text-[17px] text-primary disabled:text-black/30 active:bg-black/5">{names.length > 1 ? `Thêm ${names.length} khách` : 'Thêm khách'}</button>
      </div>
      {err && <p role="alert" className="px-8 mt-3 text-[15px] text-red-600">{err}</p>}
    </AppSheet>
  );
}

/** Steps before a round: who is here + singles/doubles + courts, then the teams people agreed on. */
function Setup({ b, prev, onCancel, onDone }: { b: Board; prev: PlayRound | null; onCancel: () => void; onDone: () => Promise<void> }) {
  const anyPresent = b.regs.some((r) => r.present);
  const [step, setStep] = useState<'who' | 'teams'>('who');
  const [here, setHere] = useState<Set<string>>(() => new Set(b.regs.filter((r) => !anyPresent || r.present).map((r) => r.id)));
  const [mode, setMode] = useState<PlayRound['mode']>(prev?.mode ?? 'double');
  const spans = courtSpans(b.courts);
  const [courts, setCourts] = useState<Set<string>>(() => new Set(spans.map((c) => c.label)));
  const [count, setCount] = useState(2);
  const [teams, setTeams] = useState<DraftTeam[]>([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState(false);
  const size = teamSize(mode);
  const people = b.regs.filter((r) => here.has(r.id));
  const nCourts = spans.length ? courts.size : count;
  const nTeams = Math.max(Math.ceil(here.size / size), 2);

  const toTeams = () => {
    if (here.size < 2) return setErr('Cần ít nhất 2 người có mặt.');
    if (!nCourts) return setErr('Chọn ít nhất 1 sân.');
    setErr('');
    // Same teams as last round when it was the same mode (minus people not here today).
    const keep = prev && prev.mode === mode ? prev.teams.filter((t) => !t.removed).map((t) => ({ members: t.members.filter((m) => here.has(m)) })).filter((t) => t.members.length) : [];
    setTeams([...keep, ...Array.from({ length: Math.max(nTeams - keep.length, 0) }, () => ({ members: [] as string[] }))]);
    setStep('teams');
  };
  const placed = new Set(teams.flatMap((t) => t.members));
  const left = people.filter((p) => !placed.has(p.id));
  const empty = teams.findIndex((t) => !t.members.length);
  const blocked = empty >= 0 ? `Đội ${empty + 1} chưa có ai. Xếp người vào hoặc bỏ đội (×).` : teams.length < 2 ? 'Cần ít nhất 2 đội.' : '';
  const start = async () => {
    setBusy(true);
    const ids = b.regs.map((r) => r.id);
    const inIds = ids.filter((id) => here.has(id));
    const outIds = ids.filter((id) => !here.has(id));
    if (inIds.length) await supabase.from('registrations').update({ present: true }).in('id', inIds);
    if (outIds.length) await supabase.from('registrations').update({ present: false }).in('id', outIds);
    const labels = spans.length ? spans.map((c) => c.label).filter((l) => courts.has(l)) : Array.from({ length: count }, (_, i) => `Sân ${i + 1}`);
    const { error } = await supabase.rpc('play_start', { p_session: b.session.id, p_mode: mode, p_courts: labels, p_teams: teams.map((t) => t.members) });
    setBusy(false);
    if (error) return setErr(errText(error) ?? '');
    await onDone();
  };
  const round = prev ? prev.no + 1 : 1;

  return (
    <Shell>
      <Header title={step === 'who' ? 'Ai có mặt?' : 'Xếp đội'} sub={`Vòng ${round} · Bước ${step === 'who' ? 1 : 2}/2`}
        left={<button type="button" onClick={step === 'teams' ? () => setStep('who') : onCancel} className="h-11 px-2 shrink-0 text-[17px] active:opacity-50">
          {step === 'teams' ? '‹ Điểm danh' : 'Đóng'}</button>} />

      {step === 'who' ? (
        <>
          <SectionTitle>Chế độ</SectionTitle>
          <div className="px-4">
            <Seg label="Chế độ" value={mode} onChange={setMode} options={[['double', 'Đôi'], ['single', 'Đơn']]} />
            <p className="px-2 mt-2 text-[13px] text-black/60">Cho mọi sân, đến hết vòng.</p>
          </div>

          <SectionTitle>Sân</SectionTitle>
          {spans.length ? (
            <div className="px-4 grid grid-cols-2 gap-2">
              {spans.map((c) => {
                const on = courts.has(c.label);
                return (
                  <button key={c.label} type="button" aria-pressed={on} onClick={() => setCourts(toggle(courts, c.label))}
                    className={`h-12 px-3 rounded-xl flex items-center gap-2 text-[15px] ${on ? 'bg-primary text-white' : 'bg-white'}`}>
                    <span className={`w-5 h-5 shrink-0 rounded-full grid place-items-center ${on ? 'bg-white text-primary' : 'border-2 border-black/20'}`}>{on && <IconCheck className="w-3.5 h-3.5" />}</span>
                    <span className="min-w-0 leading-tight text-left">
                      <b className="block truncate font-semibold">{c.label}</b>
                      <span className={`block text-[13px] tabular ${on ? 'text-white/80' : 'text-black/60'}`}>{toHHMM(c.start_min)}–{toHHMM(c.end_min)}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="mx-4 rounded-2xl bg-white pl-4 pr-2 h-14 flex items-center justify-between">
              <span className="text-[17px]">Số sân</span>
              <span className="flex items-center gap-1">
                <button type="button" aria-label="Bớt sân" onClick={() => setCount(Math.max(count - 1, 1))} className="w-11 h-11 rounded-full bg-black/5 text-[22px]">−</button>
                <b className="w-8 text-center tabular">{count}</b>
                <button type="button" aria-label="Thêm sân" onClick={() => setCount(Math.min(count + 1, 6))} className="w-11 h-11 rounded-full bg-black/5 text-[22px]">+</button>
              </span>
            </div>
          )}

          <SectionTitle action={
            <button type="button" onClick={() => setHere(here.size === b.regs.length ? new Set() : new Set(b.regs.map((r) => r.id)))} className="h-11 -mr-2 px-2 text-[17px] text-primary active:opacity-50">
              {here.size === b.regs.length ? 'Bỏ chọn hết' : 'Chọn hết'}</button>
          }>Có mặt</SectionTitle>
          <div className="px-4 grid grid-cols-2 gap-2">
            {b.regs.map((r) => {
              const on = here.has(r.id);
              return (
                <button key={r.id} type="button" aria-pressed={on} onClick={() => setHere(toggle(here, r.id))}
                  className={`h-12 px-3 rounded-xl flex items-center gap-2 text-left text-[15px] ${on ? 'bg-primary text-white' : 'bg-white'}`}>
                  <span className={`w-5 h-5 shrink-0 rounded-full grid place-items-center ${on ? 'bg-white text-primary' : 'border-2 border-black/20'}`}>{on && <IconCheck className="w-3.5 h-3.5" />}</span>
                  <span className="min-w-0 leading-tight">
                    <span className="block truncate font-medium">{r.name}</span>
                    {r.is_guest && <span className={`block text-[13px] ${on ? 'text-white/80' : 'text-black/60'}`}>Khách</span>}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="px-6 mt-2 text-[13px] text-black/60">Chỉ để xếp đội, không đổi tiền.</p>
          {err && <p role="alert" className="px-6 mt-3 text-[15px] text-red-600">{err}</p>}
          <BottomBar>
            <p className="mb-2 text-center text-[15px] text-black/60 tabular">{here.size} người · {nTeams} đội {mode === 'double' ? 'đôi' : 'đơn'} · {nCourts} sân</p>
            <button type="button" onClick={toTeams} className={`w-full bg-primary text-white ${btn}`}>Tiếp: xếp đội</button>
          </BottomBar>
        </>
      ) : (
        <div className="px-4 pt-3">
          <p className="px-2 pb-3 text-[13px] text-black/60">Chạm 1 người rồi chạm đội, hoặc kéo thả. Đội thiếu người vẫn đánh được.</p>
          <TeamsEditor people={people} teams={teams} size={size} onChange={setTeams} footer={
            <>
              <button type="button" onClick={() => setTeams([...teams, { members: [] }])} className="mt-2 w-full h-11 rounded-xl text-[17px] text-primary active:bg-black/5">+ Thêm đội</button>
              {(blocked || err) && <p role="alert" className={`mb-2 text-center text-[15px] ${err ? 'text-red-600' : 'text-black/60'}`}>{err || blocked}</p>}
              <button type="button" disabled={busy || !!blocked} onClick={() => (left.length ? setAsk(true) : start())} className={`w-full bg-primary text-white ${btn}`}>
                {busy ? 'Đang bắt đầu…' : 'Chốt đội và bắt đầu vòng đấu'}
              </button>
            </>
          } />
          <Confirm opened={ask} onClose={() => setAsk(false)} title={`${left.length} người chưa vào đội`} confirmLabel="Vẫn bắt đầu"
            text={`${left.map((p) => p.name).join(', ')} sẽ không đánh vòng này. Vẫn bắt đầu?`} onConfirm={start} />
        </div>
      )}
    </Shell>
  );
}

const toggle = (s: Set<string>, v: string) => { const n = new Set(s); if (n.has(v)) n.delete(v); else n.add(v); return n; };
