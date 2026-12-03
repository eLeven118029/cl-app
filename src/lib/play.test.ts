import { expect, test } from 'vitest';
import { personStats, place, setWinner, standings, upcoming, type PlayMatch, type PlayRound } from './play';

const m = (id: string, a: string, b: string, seq: number, extra: Partial<PlayMatch> = {}): PlayMatch => ({
  id, team_a: a, team_b: b, status: 'todo', court: null, score_a: 0, score_b: 0, players_a: [], players_b: [], seq,
  started_at: null, ended_at: null, ...extra,
});
const round = (matches: PlayMatch[], courts = ['Sân 1']): PlayRound => ({
  id: 'r', no: 1, mode: 'double', courts, started_at: '', ended_at: null, matches,
  teams: ['A', 'B', 'C', 'D'].map((id, i) => ({ id, no: i + 1, members: [], removed: false })),
});

test('next match: teams that played least, never one already on court', () => {
  const r = round([
    m('ab', 'A', 'B', 1, { status: 'done', score_a: 21, score_b: 15, ended_at: '2026-12-03T12:00:00Z' }),
    m('ac', 'A', 'C', 2), m('bd', 'B', 'D', 3), m('cd', 'C', 'D', 4), m('ad', 'A', 'D', 5),
    m('bc', 'B', 'C', 6, { status: 'playing', court: 'Sân 2' }),
  ]);
  // C/B busy; A,B played once → A–D (1 done) vs C–D: C busy. So A–D.
  expect(upcoming(r).map((x) => x.id)).toEqual(['ad']);
  expect(upcoming(round([m('ab', 'A', 'B', 1), m('cd', 'C', 'D', 2), m('ac', 'A', 'C', 3)], ['1', '2'])).map((x) => x.id)).toEqual(['ab', 'cd']);
  // Everyone else on court: the waiting team still sees its next match.
  const all = round([m('ab', 'A', 'B', 1, { status: 'playing' }), m('cd', 'C', 'D', 2, { status: 'playing' }), m('ea', 'E', 'A', 3), m('ac', 'A', 'C', 4)], ['1', '2']);
  all.teams.push({ id: 'E', no: 5, members: [], removed: false });
  expect(upcoming(all)[0].id).toBe('ea');
});

test('ranking: wins, then point difference, then head-to-head', () => {
  const r = round([
    m('ab', 'A', 'B', 1, { status: 'done', score_a: 21, score_b: 19 }),
    m('cd', 'C', 'D', 2, { status: 'done', score_a: 21, score_b: 10 }),
    m('ac', 'A', 'C', 3, { status: 'done', score_a: 15, score_b: 21 }),
    m('bd', 'B', 'D', 4, { status: 'done', score_a: 21, score_b: 11 }),
  ]);
  const s = standings(r);
  expect(s.map((x) => x.team.id)).toEqual(['C', 'B', 'A', 'D']);
  expect(s[0]).toMatchObject({ won: 2, lost: 0, diff: 17 });
  // B and A both 1 win; B +8 vs A −4.
  expect(s[1].diff).toBe(8);
});

test('sets and wins count the people on court when the set ended, over every round', () => {
  const r = round([
    m('ab', 'A', 'B', 1, { status: 'done', score_a: 21, score_b: 10, players_a: ['x', 'y'], players_b: ['z'] }),
    m('cd', 'C', 'D', 2, { status: 'playing', players_a: ['x'] }),
  ]);
  const n = personStats([r, { ...r, id: 'r2' }]);
  expect(n.get('x')).toEqual({ sets: 2, won: 2 });
  expect(n.get('z')).toEqual({ sets: 2, won: 0 });
});

test('set winner: 21 with a 2-point lead, or 30', () => {
  expect(setWinner(21, 18)).toBe(0);
  expect(setWinner(21, 20)).toBe(null);
  expect(setWinner(22, 24)).toBe(1);
  expect(setWinner(30, 29)).toBe(0);
  expect(setWinner(15, 3)).toBe(null);
});

test('arranging teams: full team refuses a move, swap trades places, pool swap works', () => {
  const t = [['a', 'b'], ['c']];
  expect(place(t, 'd', 0, 2)).toBe(t); // full
  expect(place(t, 'd', 1, 2)).toEqual([['a', 'b'], ['c', 'd']]);
  expect(place(t, 'a', 1, 2, 'c')).toEqual([['c', 'b'], ['a']]);
  expect(place(t, 'd', null, 2, 'b')).toEqual([['a', 'd'], ['c']]); // d from pool takes b's spot
  expect(place(t, 'a', null, 2)).toEqual([['b'], ['c']]);
});
