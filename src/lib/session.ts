import { supabase } from './supabase';
import { balance, courtEstimate, splitBy, type ShuttleUse } from './money';
import { suggestPrices, suggestShuttle } from './suggest';
import { logAction } from './share';
import type { Charge, Court, Member, PaymentRow, Profile, Registration, Session, Venue } from './types';

export type SessionData = {
  session: Session;
  courts: Court[];
  regs: Registration[];
  cohosts: string[];
  charges: Charge[];
  payments: PaymentRow[];
  shuttlesUsed: { shuttle_id: string | null; name: string; tube_price: number; qty: number }[];
  venue: Venue | null;
  host: Profile;
  members: Member[];
  /** The poll this session was created from (its list follows that day's votes until locked). */
  poll: { title: string; public_token: string } | null;
};

export async function loadSession(id: string): Promise<SessionData> {
  const { data: session, error } = await supabase.from('sessions').select('*').eq('id', id).single();
  if (error || !session) throw error ?? new Error('not_found');
  const [courts, regs, cohosts, charges, payments, used, venue, host, members, opt] = await Promise.all([
    supabase.from('session_courts').select('*').eq('session_id', id).order('start_min'),
    supabase.from('registrations').select('*').eq('session_id', id).order('created_at'),
    supabase.from('session_cohosts').select('user_id').eq('session_id', id),
    supabase.from('charges').select('*').eq('session_id', id),
    supabase.from('payments').select('*').eq('session_id', id).order('created_at'),
    supabase.from('session_shuttles').select('*').eq('session_id', id),
    session.venue_id ? supabase.from('venues').select('*, venue_prices(*)').eq('id', session.venue_id).single() : Promise.resolve({ data: null }),
    supabase.from('profiles').select('*').eq('id', session.host_id).single(),
    supabase.from('team_members').select('*, profiles(*)').eq('team_id', session.team_id),
    session.from_option ? supabase.from('poll_options').select('polls(title, public_token)').eq('id', session.from_option).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  return {
    session,
    courts: courts.data ?? [],
    regs: regs.data ?? [],
    cohosts: (cohosts.data ?? []).map((c) => c.user_id),
    charges: charges.data ?? [],
    payments: payments.data ?? [],
    shuttlesUsed: used.data ?? [],
    venue: (venue.data as Venue) ?? null,
    host: host.data as Profile,
    members: (members.data as Member[]) ?? [],
    poll: (opt.data as { polls: SessionData['poll'] } | null)?.polls ?? null,
  };
}

export const memberName = (members: Member[], userId: string | null) => {
  const m = members.find((x) => x.user_id === userId);
  return m ? m.nickname || m.profiles.display_name : 'Thành viên cũ';
};

export const regName = (r: Registration, members: Member[]) =>
  r.name_override || r.guest_name || memberName(members, r.user_id);

/** Host first, then team members in signup order, guests last. */
export const sortRegs = (regs: Registration[], hostId?: string) => [
  ...regs.filter((r) => r.user_id && r.user_id === hostId),
  ...regs.filter((r) => r.user_id && r.user_id !== hostId).sort((a, b) => a.created_at.localeCompare(b.created_at)),
  ...regs.filter((r) => !r.user_id).sort((a, b) => a.created_at.localeCompare(b.created_at)),
];

export const courtTotal = (courts: Court[], actual = false) =>
  courts.reduce((s, c) => s + (actual ? c.actual_price ?? c.est_price : c.est_price), 0);

export const estimatePerPerson = (d: SessionData) => courtEstimate(courtTotal(d.courts), d.regs.length);

export const regPayments = (d: SessionData, regId: string) => d.payments.filter((p) => p.registration_id === regId);

export function regBalance(d: SessionData, regId: string) {
  const total = d.charges.find((c) => c.registration_id === regId)?.total ?? 0;
  return balance(total, regPayments(d, regId));
}

/** Host or co-host of this session: the people who run it day to day. */
export const runs = (d: SessionData, userId: string) => d.session.host_id === userId || d.cohosts.includes(userId);

/** Is the signed-in user allowed to run this session (host, co-host or team admin)? */
export const manages = (d: SessionData, userId: string, isAdmin: boolean) =>
  d.session.host_id === userId || d.cohosts.includes(userId) || isAdmin;

type UsedShuttle = { shuttle_id: string | null; name: string; tube_price: number; qty: number };

/** Close: snapshot shuttle prices, store actual court prices (and booked time) and each person's share.
 *  payers: people covering the court / shuttle cost (empty = everyone shares it). New shuttle types and
 *  court prices for hours the venue has no price for become suggestions for admins. */
export async function closeSession(
  d: SessionData,
  shuttles: UsedShuttle[],
  courtActual: Record<string, number>,
  opts: { courtEnd?: Record<string, number>; payers?: { court: string[]; shuttle: string[] }; newShuttles?: { name: string; tube_price: number }[] } = {},
) {
  const id = d.session.id;
  const used = shuttles.filter((s) => s.qty > 0);
  const priceOf = (c: Court) => courtActual[c.id!] ?? c.est_price;
  const courtSum = d.courts.reduce((s, c) => s + priceOf(c), 0);
  const payers = opts.payers ?? { court: [], shuttle: [] };
  const shares = splitBy(d.regs.map((r) => r.id), used as ShuttleUse[], courtSum, payers);
  const shareOf = (rid: string) => shares.get(rid) ?? { shuttle: 0, court: 0, total: 0 };

  await supabase.from('session_shuttles').delete().eq('session_id', id);
  if (used.length) await supabase.from('session_shuttles').insert(used.map((s) => ({ ...s, session_id: id })));
  for (const c of d.courts) {
    const end = opts.courtEnd?.[c.id!];
    await supabase.from('session_courts').update({ actual_price: priceOf(c), ...(end && end !== c.end_min ? { end_min: end } : {}) }).eq('id', c.id!);
  }
  // Separate call so closing still works before migration 0012 adds these columns.
  await supabase.from('sessions').update({ court_payers: payers.court.length ? payers.court : null, shuttle_payers: payers.shuttle.length ? payers.shuttle : null }).eq('id', id);

  await supabase.from('charges').delete().eq('session_id', id);
  await supabase.from('charges').insert(d.regs.map((r) => {
    const s = shareOf(r.id);
    return { registration_id: r.id, session_id: id, shuttle_amt: s.shuttle, court_amt: s.court, total: s.total };
  }));

  // The host's own share counts as paid.
  const hostReg = d.regs.find((r) => r.user_id === d.session.host_id);
  if (hostReg) {
    await supabase.from('payments').delete().eq('registration_id', hostReg.id).eq('method', 'self');
    const others = balance(shareOf(hostReg.id).total, regPayments(d, hostReg.id).filter((p) => p.method !== 'self'));
    if (others > 0) {
      await supabase.from('payments').insert({
        session_id: id, registration_id: hostReg.id, amount: others, kind: 'pay', method: 'self', status: 'confirmed',
      });
    }
  }

  await supabase.from('sessions').update({ status: 'closed', closed_at: new Date().toISOString() }).eq('id', id);
  const totals = [...shares.values()].map((s) => s.total);
  await logAction(d.session.team_id, id, 'session_close', {
    people: d.regs.length, shuttles: used.map((s) => `${s.name} ${s.qty} quả`), court: courtSum,
    per_person: totals.length && Math.min(...totals) === Math.max(...totals) ? totals[0] : null,
    ...(payers.court.length ? { court_payers: payers.court.length } : {}),
    ...(payers.shuttle.length ? { shuttle_payers: payers.shuttle.length } : {}),
  });

  await suggestPrices(d.session.team_id, d.session.venue_id, id,
    d.courts.map((c) => ({ start_min: c.start_min, end_min: opts.courtEnd?.[c.id!] ?? c.end_min, price: priceOf(c) })), d.venue?.venue_prices ?? []);
  for (const s of opts.newShuttles ?? []) await suggestShuttle(d.session.team_id, id, s.name, s.tube_price);
  return shares;
}
