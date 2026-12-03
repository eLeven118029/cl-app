'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Actions, ActionsButton, ActionsGroup, ActionsLabel, Checkbox, List, ListInput, ListItem, Preloader, Segmented, SegmentedButton } from 'konsta/react';
import { AppSheet, Avatar, Confirm, FieldError, SectionTitle, SheetAction } from '@/components/Sections';
import TeamsEditor, { type DraftTeam } from '@/components/play/TeamsEditor';
import Scoreboard from '@/components/play/Scoreboard';
import { IconClose, IconPlus } from '@/components/Icons';
import { supabase } from '@/lib/supabase';
import { useApp } from '@/lib/app-context';
import { logAction } from '@/lib/share';
import { toHHMM } from '@/lib/format';
import {
  courtSpans, setCounts, standings, teamSize, upcoming, vnNowMin, vnToday,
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

  if (b === undefined) return <Shell><div className="mt-24 text-center"><Preloader /></div></Shell>;
  if (b === null) return <Shell><p className="mt-24 px-8 text-center text-[17px]">Không mở được sân đấu của buổi này.</p></Shell>;
  const exit = () => router.push(b.can_manage || b.me ? `/buoi/${b.session.id}` : `/b/${token}`);
  return <Court b={b} reload={load} exit={exit} signedIn={!!user} userId={user?.id ?? null} />;
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="min-h-dvh bg-[#f2f2f7]">{children}</div>;
}

function Court({ b, reload, exit, userId }: { b: Board; reload: () => Promise<void>; exit: () => void; signedIn: boolean; userId: string | null }) {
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

  const active = b.rounds.find((r) => !r.ended_at) ?? null;
  const last = b.rounds.at(-1) ?? null;
  const shown = active ?? last;
  const name = (id: string) => b.regs.find((r) => r.id === id)?.name ?? 'Người đã rời buổi';
  const team = (r: PlayRound, id: string) => r.teams.find((t) => t.id === id)!;
  const people = (t: PlayTeam) => t.members.map(name).join(' · ') || 'Chưa có người';
  const sets = setCounts(b.rounds);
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
  const courtLabels = active ? [...new Set([...active.courts, ...playing.map((m) => m.court!)])] : [];
  const next = active ? upcoming(active) : [];
  const finished = !!active && !playing.length && !active.matches.some((m) => m.status === 'todo');
  const closedCourts = active ? spans.filter((c) => !active.courts.includes(c.label) && today && nowMin >= c.start_min && nowMin < c.end_min) : [];
  const watched = active?.matches.find((m) => m.id === watch && m.status === 'playing') ?? null;
  const myTeam = active?.teams.find((t) => !t.removed && b.me && t.members.includes(b.me));

  return (
    <Shell>
      {/* Header: what this screen is, nothing from the session page */}
      <div className="bg-[#0b3d2e] text-white px-4 pt-[calc(env(safe-area-inset-top)+8px)] pb-4">
        <div className="flex items-center justify-between">
          <button type="button" onClick={exit} aria-label="Đóng sân đấu" className="h-11 w-11 -ml-2 grid place-items-center rounded-full active:bg-white/15">
            <IconClose className="w-6 h-6" />
          </button>
          {b.can_manage && active && (
            <button type="button" onClick={() => setMenu(true)} className="h-11 px-4 rounded-full bg-white/15 text-[15px] font-semibold active:opacity-60">Quản lý</button>
          )}
        </div>
        <h1 className="mt-1 text-[28px] font-bold tracking-tight">Sân đấu</h1>
        <p className="text-[15px] text-white/75">
          {b.session.title}{shown ? ` · Vòng ${shown.no} · ${shown.mode === 'double' ? 'Đôi' : 'Đơn'}` : ''}
        </p>
        {myTeam && <p className="mt-2 inline-block rounded-full bg-white/15 px-3 py-1 text-[15px]">Bạn ở Đội {myTeam.no}</p>}
      </div>

      {msg && <p role="alert" className="mx-4 mt-3 rounded-xl bg-red-50 px-4 py-2.5 text-[15px] text-red-700">{msg}</p>}

      {!shown && (
        <p className="mt-16 px-8 text-center text-[17px] text-black/60">Chưa bắt đầu vòng đấu. Khi host bắt đầu, sân và lượt đánh sẽ hiện ở đây.</p>
      )}

      {active && !finished && (
        <>
          <SectionTitle>Đang trên sân</SectionTitle>
          <div className="px-4 space-y-3">
            {courtLabels.map((label) => {
              const m = playing.find((x) => x.court === label);
              const span = spans.find((c) => c.label === label);
              const over = !!span && today && nowMin >= span.end_min;
              const open = active.courts.includes(label);
              return (
                <div key={label} className="rounded-2xl bg-[#11553f] text-white p-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[17px] font-semibold">
                      {label}
                      {m?.started_at && <span className="font-normal text-white/70"> · {Math.max(Math.floor((now - Date.parse(m.started_at)) / 60000), 0)} phút</span>}
                    </p>
                    {over && <span className="text-[13px] text-amber-300">Hết giờ {toHHMM(span!.end_min)}</span>}
                    {b.can_manage && open && over && (
                      <button type="button" aria-label={`Bỏ ${label}`} onClick={() => run(() => supabase.rpc('play_courts', { p_round: active.id, p_courts: active.courts.filter((c) => c !== label) }))}
                        className="h-11 w-11 -mr-2 grid place-items-center rounded-full bg-white/15 active:bg-white/30"><IconClose className="w-5 h-5" /></button>
                    )}
                  </div>
                  {m ? (
                    <>
                      <CourtLines>
                        <TeamSide t={team(active, m.team_a)} names={people(team(active, m.team_a))} me={b.me} />
                        <TeamSide t={team(active, m.team_b)} names={people(team(active, m.team_b))} me={b.me} />
                        <p className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-lg bg-[#0b3d2e] px-2.5 py-1 text-[22px] font-bold tabular leading-none ring-1 ring-white/40">
                          {m.score_a}–{m.score_b}
                        </p>
                      </CourtLines>
                      <div className="mt-3 flex gap-2">
                        <button type="button" onClick={() => setWatch(m.id)} className="flex-1 h-11 rounded-full bg-white/15 text-[15px] font-semibold active:opacity-60">Theo dõi</button>
                        {canAct(m, active) && (
                          <button type="button" onClick={() => setScoreFor(m)} className="flex-1 h-11 rounded-full bg-white text-[#0b3d2e] text-[15px] font-semibold active:opacity-60">Xong set</button>
                        )}
                      </div>
                      {!open && <p className="mt-2 text-[13px] text-white/70">Sân này đóng sau set này.</p>}
                    </>
                  ) : (
                    <CourtLines>
                      <p className="col-span-2 self-center text-center text-[15px] text-white/80 bg-[#11553f]/80 mx-auto px-3 py-1 rounded-lg">{open ? 'Chờ đội rảnh để vào sân' : 'Đã đóng'}</p>
                    </CourtLines>
                  )}
                </div>
              );
            })}
            {b.can_manage && closedCourts.map((c) => (
              <div key={c.label} className="rounded-2xl bg-white p-4 flex items-center justify-between">
                <p className="text-[17px]">{c.label} <span className="text-black/60">· đến {toHHMM(c.end_min)}</span></p>
                <button type="button" aria-label={`Mở ${c.label}`} onClick={() => run(() => supabase.rpc('play_courts', { p_round: active.id, p_courts: [...active.courts, c.label] }))}
                  className="h-11 w-11 -mr-2 grid place-items-center rounded-full bg-primary/10 text-primary active:opacity-60"><IconPlus className="w-5 h-5" /></button>
              </div>
            ))}
          </div>

          {next.length > 0 && (
            <>
              <SectionTitle>Chuẩn bị vào</SectionTitle>
              <List strong inset dividers className="!mt-0">
                {next.map((m) => <MatchRow key={m.id} r={active} m={m} people={people} me={b.me} />)}
              </List>
            </>
          )}
        </>
      )}

      {finished && (
        <div className="mx-4 mt-4 rounded-2xl bg-white p-4">
          <p className="text-[20px] font-semibold">Đã đánh hết lịch vòng {active!.no}</p>
          <p className="mt-1 text-[15px] text-black/60">Mọi đội đã gặp nhau. Xem bảng xếp hạng bên dưới.</p>
          {b.can_manage && (
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={() => setSetup(true)} className="flex-1 h-11 rounded-full bg-primary text-white text-[15px] font-semibold active:opacity-70">Chơi vòng mới</button>
              <button type="button" onClick={() => run(() => supabase.rpc('play_end', { p_round: active!.id }))} className="flex-1 h-11 rounded-full bg-primary/10 text-primary text-[15px] font-semibold active:opacity-70">Kết thúc</button>
            </div>
          )}
        </div>
      )}
      {!active && last && (
        <div className="mx-4 mt-4 rounded-2xl bg-white p-4">
          <p className="text-[20px] font-semibold">Kết quả vòng {last.no}</p>
          <p className="mt-1 text-[15px] text-black/60">Vòng đấu đã kết thúc.</p>
          {b.can_manage && (
            <button type="button" onClick={() => setSetup(true)} className="mt-3 w-full h-11 rounded-full bg-primary text-white text-[15px] font-semibold active:opacity-70">Chơi vòng mới</button>
          )}
        </div>
      )}

      {shown && (
        <>
          <SectionTitle action={<span className="text-[15px] text-black/60 tabular">{shown.matches.filter((m) => m.status === 'done').length}/{shown.matches.length} trận</span>}>Bảng xếp hạng</SectionTitle>
          <List strong inset dividers className="!mt-0">
            {standings(shown).map((s, i) => (
              <ListItem key={s.team.id} strongTitle={false}
                media={<span className={`w-7 h-7 rounded-full grid place-items-center text-[15px] font-bold ${i === 0 && s.played ? 'bg-amber-400 text-black' : 'bg-black/5'}`}>{i + 1}</span>}
                title={<span className={b.me && s.team.members.includes(b.me) ? 'font-semibold' : ''}>Đội {s.team.no}</span>}
                subtitle={<span className="text-black/60 truncate">{people(s.team)}</span>}
                after={<span className="text-[15px] text-black tabular text-right leading-tight">{s.won} thắng · {s.lost} thua<br /><span className="text-black/60">hiệu số {s.diff > 0 ? '+' : ''}{s.diff}</span></span>} />
            ))}
          </List>

          <SectionTitle>Lịch vòng đấu</SectionTitle>
          <List strong inset dividers className="!mt-0">
            {[...shown.matches].sort((a, z) => rank(a) - rank(z) || a.seq - z.seq).map((m) => (
              <MatchRow key={m.id} r={shown} m={m} people={people} me={b.me}
                onTap={b.can_manage && m.status === 'done' ? () => setScoreFor(m) : undefined} />
            ))}
          </List>
        </>
      )}

      {sets.size > 0 && (
        <>
          <SectionTitle>Số set mỗi người</SectionTitle>
          <div className="mx-4 rounded-2xl bg-white p-3 flex flex-wrap gap-2">
            {b.regs.filter((r) => sets.has(r.id) || r.present).map((r) => (
              <span key={r.id} className={`h-9 px-3 rounded-full grid grid-flow-col items-center gap-2 text-[15px] ${r.id === b.me ? 'bg-primary/15' : 'bg-[#f2f2f7]'}`}>
                {r.id === b.me ? `${r.name} (bạn)` : r.name}<b className="tabular">{sets.get(r.id) ?? 0}</b>
              </span>
            ))}
          </div>
        </>
      )}
      <div className="h-[calc(env(safe-area-inset-bottom)+32px)]" />

      {/* Organiser tools */}
      <Actions opened={menu} onBackdropClick={() => setMenu(false)}>
        <ActionsGroup>
          <ActionsLabel>Vòng {active?.no}</ActionsLabel>
          <ActionsButton onClick={() => { setMenu(false); setEditTeams(true); }}>Sửa đội</ActionsButton>
          <ActionsButton onClick={() => { setMenu(false); setAddOpen(true); }}>Thêm người</ActionsButton>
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
      <AddPeopleSheet opened={addOpen} onClose={() => setAddOpen(false)} b={b} userId={userId} onDone={reload} />

      {scoreFor && shown && (
        <ScoreSheet m={scoreFor} r={shown} people={people} onClose={() => setScoreFor(null)}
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
          onScore={(a, z) => { supabase.rpc('play_score', { p_match: watched.id, p_a: a, p_b: z }).then(() => {}); }}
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

const rank = (m: PlayMatch) => (m.status === 'playing' ? 0 : m.status === 'todo' ? 1 : 2);

/** A badminton court seen from above (13.4 × 6.1 m, real line positions); children sit on the two halves. */
function CourtLines({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative mt-3 aspect-[134/61] min-h-[150px] rounded-md bg-[#1f7a52] overflow-hidden">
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

function TeamSide({ t, names, me }: { t: PlayTeam; names: string; me: string | null }) {
  const isMe = !!me && t.members.includes(me);
  return (
    <div className="min-w-0 flex flex-col items-center justify-center text-center pl-3 pr-8 [&:nth-child(2)]:pl-8 [&:nth-child(2)]:pr-3">
      <p className={`text-[15px] font-bold ${isMe ? 'rounded-full bg-white text-[#0b3d2e] px-2' : ''}`}>Đội {t.no}{isMe ? ' · bạn' : ''}</p>
      <p className="mt-1 text-[15px] leading-snug break-words [text-shadow:0_1px_2px_rgb(0_0_0/0.35)]">{names}</p>
    </div>
  );
}

function MatchRow({ r, m, people, me, onTap }: { r: PlayRound; m: PlayMatch; people: (t: PlayTeam) => string; me: string | null; onTap?: () => void }) {
  const a = r.teams.find((t) => t.id === m.team_a)!;
  const z = r.teams.find((t) => t.id === m.team_b)!;
  const isMine = !!me && (a.members.includes(me) || z.members.includes(me));
  const status = m.status === 'done' ? <b className="tabular text-black">{m.score_a}–{m.score_b}</b>
    : m.status === 'playing' ? <span className="text-primary">Đang đánh · {m.court}</span>
    : <span className="text-black/60">Chưa đánh</span>;
  return (
    <ListItem strongTitle={false} link={!!onTap} chevron={false} onClick={onTap}
      title={<span className={isMine ? 'font-semibold' : ''}>Đội {a.no} – Đội {z.no}{a.removed || z.removed ? ' (đội đã bỏ)' : ''}</span>}
      subtitle={<span className="text-black/60 truncate">{people(a)} / {people(z)}</span>}
      after={<span className="text-[15px]">{status}</span>} />
  );
}

function ScoreSheet({ m, r, people, onClose, onSave }: {
  m: PlayMatch; r: PlayRound; people: (t: PlayTeam) => string; onClose: () => void; onSave: (a: number, b: number) => Promise<string | null>;
}) {
  const a = r.teams.find((t) => t.id === m.team_a)!;
  const z = r.teams.find((t) => t.id === m.team_b)!;
  const [sa, setSa] = useState(m.score_a ? String(m.score_a) : '');
  const [sb, setSb] = useState(m.score_b ? String(m.score_b) : '');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const x = Number(sa), y = Number(sb);
    if (sa === '' || sb === '' || !Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0) return setErr('Nhập tỉ số của cả 2 đội.');
    if (x === y) return setErr('Tỉ số đang hòa. Cầu lông không có hòa, kiểm tra lại nhé.');
    setBusy(true);
    const e = await onSave(x, y);
    setBusy(false);
    if (e) setErr(e);
  };
  return (
    <AppSheet opened onClose={onClose} title={m.status === 'done' ? 'Sửa tỉ số' : `Xong set · ${m.court}`}
      action={<SheetAction onClick={save} disabled={busy}>Lưu</SheetAction>}>
      <List strong inset dividers>
        <ListInput type="number" inputMode="numeric" label={`Đội ${a.no} · ${people(a)}`} placeholder="21" value={sa} onChange={(e) => { setSa(e.target.value); setErr(''); }} />
        <ListInput type="number" inputMode="numeric" label={`Đội ${z.no} · ${people(z)}`} placeholder="19" value={sb} onChange={(e) => { setSb(e.target.value); setErr(''); }} />
      </List>
      <FieldError>{err}</FieldError>
      {m.status !== 'done' && <p className="px-8 text-[13px] text-black/60">Lưu xong, sân này tự gọi trận tiếp theo.</p>}
    </AppSheet>
  );
}

/** Rearrange teams mid-round. Moving someone to "Chưa vào đội" takes them out (left early). */
function EditTeamsSheet({ opened, onClose, b, r, onSave }: {
  opened: boolean; onClose: () => void; b: Board; r: PlayRound; onSave: (t: DraftTeam[]) => Promise<string | null>;
}) {
  const live = r.teams.filter((t) => !t.removed);
  const [teams, setTeams] = useState<DraftTeam[]>([]);
  const [err, setErr] = useState('');
  const [was, setWas] = useState(false);
  if (opened !== was) { setWas(opened); if (opened) { setTeams(live.map((t) => ({ id: t.id, members: [...t.members] }))); setErr(''); } }
  const inTeams = new Set(live.flatMap((t) => t.members));
  const people = b.regs.filter((x) => x.present || inTeams.has(x.id));
  return (
    <AppSheet opened={opened} onClose={onClose} title="Sửa đội" action={<SheetAction onClick={async () => setErr((await onSave(teams)) ?? '')}>Lưu</SheetAction>}>
      <p className="px-8 pt-3 pb-2 text-[13px] leading-snug text-black/60">
        Kéo người vào đội, hoặc chạm 1 người rồi chạm người khác để đổi chỗ. Người về sớm: chuyển về Chưa vào đội. Đội không còn ai sẽ bị bỏ khỏi lịch.
      </p>
      <div className="px-4">
        <TeamsEditor people={people} teams={teams} size={teamSize(r.mode)} onChange={setTeams} />
        <button type="button" onClick={() => setTeams([...teams, { members: [] }])} className="mt-3 w-full h-11 rounded-xl bg-white text-[17px] text-primary active:bg-black/5">+ Thêm đội</button>
      </div>
      {err && <p role="alert" className="px-8 mt-3 text-[15px] text-red-600">{err}</p>}
    </AppSheet>
  );
}

/** Late arrivals: someone already on the list, a team member who did not sign up, or a new guest. */
function AddPeopleSheet({ opened, onClose, b, userId, onDone }: { opened: boolean; onClose: () => void; b: Board; userId: string | null; onDone: () => Promise<void> }) {
  const [members, setMembers] = useState<{ user_id: string; name: string }[]>([]);
  const [teamId, setTeamId] = useState('');
  const [guest, setGuest] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');
  useEffect(() => {
    if (!opened) { setDone(''); return; }
    (async () => {
      const { data: s } = await supabase.from('sessions').select('team_id, registrations(user_id)').eq('id', b.session.id).single();
      if (!s) return;
      setTeamId(s.team_id);
      const taken = new Set((s.registrations as { user_id: string | null }[]).map((r) => r.user_id));
      const { data } = await supabase.from('team_members').select('user_id, nickname, profiles(display_name)').eq('team_id', s.team_id);
      setMembers(((data ?? []) as unknown as { user_id: string; nickname: string | null; profiles: { display_name: string } | null }[])
        .filter((m) => !taken.has(m.user_id)).map((m) => ({ user_id: m.user_id, name: m.nickname || m.profiles?.display_name || '?' })));
    })();
  }, [opened, b.session.id, b.regs.length]);
  const absent = b.regs.filter((r) => !r.present);
  const step = async (fn: () => PromiseLike<{ error: unknown }>, what: string) => {
    if (busy) return;
    setBusy(true);
    const { error } = await fn();
    setBusy(false);
    if (error) return setErr('Không thêm được, thử lại nhé.');
    setErr('');
    setDone(what);
    if (teamId) logAction(teamId, b.session.id, 'add_person', { name: what });
    await onDone();
  };
  const insert = (row: { user_id?: string; guest_name?: string }) =>
    supabase.from('registrations').insert({ ...row, session_id: b.session.id, added_by: userId, is_walkin: true, present: true });
  return (
    <AppSheet opened={opened} onClose={onClose} title="Thêm người" cancelLabel="Xong">
      <p className="px-8 pt-3 text-[13px] leading-snug text-black/60">Người được thêm vào buổi sẽ chia tiền như người đến thêm. Sau đó vào Sửa đội để xếp họ vào đội.</p>
      {done && <p role="status" className="mx-4 mt-3 rounded-xl bg-primary/10 px-4 py-2.5 text-[15px]">Đã thêm <b>{done}</b>. Xong thì vào Sửa đội để xếp vào đội.</p>}
      {absent.length > 0 && (
        <>
          <SectionTitle>Đã đăng ký, chưa có mặt</SectionTitle>
          <List strong inset dividers className="!mt-0">
            {absent.map((r) => (
              <ListItem key={r.id} label strongTitle={false} title={r.name} media={<Checkbox component="div" checked={false} readOnly />}
                onClick={() => step(() => supabase.from('registrations').update({ present: true }).eq('id', r.id), r.name)} />
            ))}
          </List>
        </>
      )}
      {members.length > 0 && (
        <>
          <SectionTitle>Thành viên team chưa đăng ký</SectionTitle>
          <List strong inset dividers className="!mt-0">
            {members.map((m) => (
              <ListItem key={m.user_id} link chevron={false} strongTitle={false} media={<Avatar name={m.name} />} title={m.name}
                after={<IconPlus className="w-5 h-5 text-primary" />} onClick={() => step(() => insert({ user_id: m.user_id }), m.name)} />
            ))}
          </List>
        </>
      )}
      <SectionTitle>Khách mới</SectionTitle>
      <List strong inset className="!mt-0">
        <ListInput label="Tên khách" placeholder="Nguyễn Văn Tuấn" value={guest} onChange={(e) => { setGuest(e.target.value); setErr(''); }} />
      </List>
      <div className="px-4">
        <button type="button" disabled={!guest.trim() || busy} onClick={() => step(() => insert({ guest_name: guest.trim() }), guest.trim()).then(() => setGuest(''))}
          className="w-full h-11 rounded-xl bg-white text-[17px] text-primary disabled:text-black/30 active:bg-black/5">Thêm khách</button>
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
  const size = teamSize(mode);
  const people = b.regs.filter((r) => here.has(r.id));

  const toTeams = async () => {
    if (here.size < 2) return setErr('Cần ít nhất 2 người có mặt.');
    if (spans.length && !courts.size) return setErr('Chọn ít nhất 1 sân.');
    setErr('');
    // Same teams as last round when it was the same mode (minus people not here today).
    const keep = prev && prev.mode === mode ? prev.teams.filter((t) => !t.removed).map((t) => ({ members: t.members.filter((m) => here.has(m)) })) : [];
    const want = Math.max(Math.ceil(here.size / size), 2);
    setTeams([...keep, ...Array.from({ length: Math.max(want - keep.length, 0) }, () => ({ members: [] as string[] }))]);
    setStep('teams');
  };
  const start = async () => {
    if (teams.filter((t) => t.members.length).length < 2) return setErr('Cần ít nhất 2 đội có người.');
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

  return (
    <Shell>
      <div className="bg-[#0b3d2e] text-white px-4 pt-[calc(env(safe-area-inset-top)+8px)] pb-4">
        <button type="button" onClick={step === 'teams' ? () => setStep('who') : onCancel} className="h-11 -ml-2 px-2 text-[17px] active:opacity-50">
          {step === 'teams' ? '‹ Điểm danh' : 'Đóng'}
        </button>
        <h1 className="mt-1 text-[28px] font-bold tracking-tight">{step === 'who' ? 'Ai có mặt?' : 'Xếp đội'}</h1>
        <p className="text-[15px] text-white/75">{prev ? `Vòng ${prev.no + 1}` : 'Vòng 1'} · Bước {step === 'who' ? 1 : 2}/2</p>
      </div>

      {step === 'who' ? (
        <>
          <SectionTitle>Chế độ</SectionTitle>
          <div className="px-4">
            <Segmented strong>
              <SegmentedButton active={mode === 'double'} onClick={() => setMode('double')}>Đôi</SegmentedButton>
              <SegmentedButton active={mode === 'single'} onClick={() => setMode('single')}>Đơn</SegmentedButton>
            </Segmented>
            <p className="px-4 mt-2 text-[13px] text-black/60">Áp dụng cho mọi sân đến hết vòng.</p>
          </div>

          <SectionTitle>Sân</SectionTitle>
          {spans.length ? (
            <List strong inset dividers className="!mt-0">
              {spans.map((c) => (
                <ListItem key={c.label} label strongTitle={false} title={c.label}
                  subtitle={<span className="text-black/60 tabular">{toHHMM(c.start_min)}–{toHHMM(c.end_min)}</span>}
                  media={<Checkbox component="div" checked={courts.has(c.label)} onChange={() => setCourts(toggle(courts, c.label))} />} />
              ))}
            </List>
          ) : (
            <List strong inset className="!mt-0">
              <ListItem title="Số sân" after={
                <span className="flex items-center gap-1">
                  <button type="button" aria-label="Bớt sân" onClick={() => setCount(Math.max(count - 1, 1))} className="w-11 h-11 rounded-full bg-black/5 text-[22px]">−</button>
                  <b className="w-8 text-center tabular text-black">{count}</b>
                  <button type="button" aria-label="Thêm sân" onClick={() => setCount(Math.min(count + 1, 6))} className="w-11 h-11 rounded-full bg-black/5 text-[22px]">+</button>
                </span>} />
            </List>
          )}

          <SectionTitle action={<span className="text-[15px] text-black/60 tabular">{here.size}/{b.regs.length}</span>}>Có mặt</SectionTitle>
          <List strong inset dividers className="!mt-0">
            {b.regs.map((r) => (
              <ListItem key={r.id} label strongTitle={false} title={r.name}
                subtitle={r.is_guest ? <span className="text-black/60">Khách</span> : undefined}
                media={<Checkbox component="div" checked={here.has(r.id)} onChange={() => setHere(toggle(here, r.id))} />} />
            ))}
          </List>
          <p className="px-8 -mt-2 text-[13px] text-black/60">Chỉ để xếp đội. Không đổi tiền: ai có tên khi chốt vẫn chia tiền.</p>
        </>
      ) : (
        <div className="px-4 pt-4">
          <p className="px-2 pb-3 text-[13px] leading-snug text-black/60">
            Kéo người vào đội, hoặc chạm 1 người rồi chạm đội để chuyển. Chạm 2 người ở 2 đội để đổi chỗ. Đội {mode === 'double' ? 'đủ 2' : 'đủ 1'} người thì không nhận thêm. Đội thiếu người vẫn đánh được.
          </p>
          <TeamsEditor people={people} teams={teams} size={size} onChange={setTeams} />
          <button type="button" onClick={() => setTeams([...teams, { members: [] }])} className="mt-3 w-full h-11 rounded-xl bg-white text-[17px] text-primary active:bg-black/5">+ Thêm đội</button>
        </div>
      )}

      {err && <p role="alert" className="px-8 mt-3 text-[15px] text-red-600">{err}</p>}
      <div className="h-28" />
      <div className="fixed left-3 right-3 bottom-[calc(env(safe-area-inset-bottom)+12px)] z-20">
        <button type="button" disabled={busy} onClick={step === 'who' ? toTeams : start}
          className="w-full h-[52px] rounded-full bg-primary text-white text-[17px] font-semibold shadow-lg active:opacity-70 disabled:opacity-50">
          {step === 'who' ? 'Tiếp: xếp đội' : busy ? 'Đang bắt đầu…' : 'Chốt đội và bắt đầu vòng đấu'}
        </button>
      </div>
    </Shell>
  );
}

const toggle = (s: Set<string>, v: string) => { const n = new Set(s); if (n.has(v)) n.delete(v); else n.add(v); return n; };
