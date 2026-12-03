// Sân đấu: shapes returned by play_board (migration 0009) and the pure logic the screen shows.

export type PlayReg = { id: string; name: string; present: boolean; is_guest: boolean };
export type PlayTeam = { id: string; no: number; members: string[]; removed: boolean };
export type PlayMatch = {
  id: string; team_a: string; team_b: string; status: 'todo' | 'playing' | 'done'; court: string | null;
  score_a: number; score_b: number; players_a: string[]; players_b: string[]; seq: number;
  started_at: string | null; ended_at: string | null;
};
export type PlayRound = {
  id: string; no: number; mode: 'double' | 'single'; courts: string[]; started_at: string; ended_at: string | null;
  teams: PlayTeam[]; matches: PlayMatch[];
};
export type Board = {
  session: { id: string; title: string; play_date: string; status: string; team_name: string };
  can_manage: boolean; me: string | null;
  regs: PlayReg[]; courts: { label: string; start_min: number; end_min: number }[]; rounds: PlayRound[];
};

export const teamSize = (mode: PlayRound['mode']) => (mode === 'double' ? 2 : 1);

const done = (r: PlayRound, team: string) => r.matches.filter((m) => m.status === 'done' && (m.team_a === team || m.team_b === team));
const lastAt = (r: PlayRound, team: string) => done(r, team).reduce((t, m) => (m.ended_at && m.ended_at > t ? m.ended_at : t), '');

/** Next matches to go on court, in the order the server picks them (play_fill): teams that played
 *  least, then waited longest, then schedule order. Matches whose teams are free come first; when
 *  every team is on court it still shows what follows, so the waiting team knows it is next. */
export function upcoming(r: PlayRound, n = Math.max(r.courts.length, 1)) {
  const busy = new Set(r.matches.filter((m) => m.status === 'playing').flatMap((m) => [m.team_a, m.team_b]));
  const key = (m: PlayMatch) => [
    Number(busy.has(m.team_a)) + Number(busy.has(m.team_b)),
    done(r, m.team_a).length + done(r, m.team_b).length,
    [lastAt(r, m.team_a), lastAt(r, m.team_b)].sort().at(-1)!, m.seq,
  ] as const;
  const todo = r.matches.filter((m) => m.status === 'todo')
    .sort((a, b) => { const x = key(a), y = key(b); return x[0] - y[0] || x[1] - y[1] || x[2].localeCompare(y[2]) || x[3] - y[3]; });
  const out: PlayMatch[] = [];
  const picked = new Set<string>();
  for (const m of todo) {
    if (out.length >= n) break;
    if (picked.has(m.team_a) || picked.has(m.team_b)) continue;
    out.push(m);
    picked.add(m.team_a).add(m.team_b);
  }
  return out;
}

export type Standing = { team: PlayTeam; played: number; won: number; lost: number; diff: number; points: number };

/** Ranking: wins, then point difference, then the match between the tied teams, then points scored. */
export function standings(r: PlayRound): Standing[] {
  const rows = r.teams.filter((t) => !t.removed).map((team) => {
    const s: Standing = { team, played: 0, won: 0, lost: 0, diff: 0, points: 0 };
    for (const m of done(r, team.id)) {
      const mine = m.team_a === team.id ? m.score_a : m.score_b;
      const theirs = m.team_a === team.id ? m.score_b : m.score_a;
      s.played++; s.points += mine; s.diff += mine - theirs;
      if (mine > theirs) s.won++; else if (mine < theirs) s.lost++;
    }
    return s;
  });
  const h2h = (a: string, b: string) => {
    const m = r.matches.find((x) => x.status === 'done' && ((x.team_a === a && x.team_b === b) || (x.team_a === b && x.team_b === a)));
    if (!m) return 0;
    const [sa, sb] = m.team_a === a ? [m.score_a, m.score_b] : [m.score_b, m.score_a];
    return sb - sa; // negative = a won = a first
  };
  return rows.sort((a, b) => b.won - a.won || b.diff - a.diff || h2h(a.team.id, b.team.id) || b.points - a.points || a.team.no - b.team.no);
}

/** Per person over every round: sets played (one turn on court = one set) and sets won, from who was
 *  on court when the set ended. */
export function personStats(rounds: PlayRound[]) {
  const n = new Map<string, { sets: number; won: number }>();
  for (const r of rounds) for (const m of r.matches) {
    if (m.status !== 'done') continue;
    for (const [ids, win] of [[m.players_a, m.score_a > m.score_b], [m.players_b, m.score_b > m.score_a]] as const)
      for (const id of ids) { const x = n.get(id) ?? { sets: 0, won: 0 }; n.set(id, { sets: x.sets + 1, won: x.won + Number(win) }); }
  }
  return n;
}

/** Which side has won a set by the rules (21 with a 2-point lead, or 30), else null. */
export const setWinner = (a: number, b: number): 0 | 1 | null =>
  (a >= 21 && a - b >= 2) || a >= 30 ? 0 : (b >= 21 && b - a >= 2) || b >= 30 ? 1 : null;

/** Court labels of the session with their full time span (a label booked twice is one court). */
export function courtSpans(courts: Board['courts']) {
  const m = new Map<string, { label: string; start_min: number; end_min: number }>();
  for (const c of courts) {
    const x = m.get(c.label);
    m.set(c.label, x ? { label: c.label, start_min: Math.min(x.start_min, c.start_min), end_min: Math.max(x.end_min, c.end_min) } : { ...c });
  }
  return [...m.values()];
}

/** Minutes since midnight in Vietnam (courts are booked in local time). */
export const vnNowMin = (d = new Date()) => (d.getUTCHours() * 60 + d.getUTCMinutes() + 420) % 1440;
export const vnToday = (d = new Date()) => new Date(d.getTime() + 7 * 3600e3).toISOString().slice(0, 10);

/** Move or swap people between the pool ('') and teams while arranging. Full team: the move is refused
 *  unless it is a swap with someone already there. Returns the new team lists (pool is derived). */
export function place(teams: string[][], person: string, to: number | null, size: number, swapWith?: string): string[][] {
  const next = teams.map((t) => [...t]);
  const from = next.findIndex((t) => t.includes(person));
  if (swapWith) {
    const other = next.findIndex((t) => t.includes(swapWith));
    if (from >= 0) next[from][next[from].indexOf(person)] = swapWith;
    if (other >= 0) next[other][next[other].indexOf(swapWith)] = person;
    return next;
  }
  if (to === from) return teams;
  if (to !== null && next[to].length >= size) return teams;
  if (from >= 0) next[from].splice(next[from].indexOf(person), 1);
  if (to !== null) next[to].push(person);
  return next;
}
