import { supabase } from './supabase';
import { balance, courtEstimate, splitBy, type ShuttleUse } from './money';
import { suggestPrices, suggestShuttle } from './suggest';
import { logAction } from './share';
import { bankTag } from './vietqr';
import type { Charge, Court, Member, PaymentRow, Profile, Registration, Session, Venue } from './types';

export type SessionBankChoice =
  | { kind: 'member'; userId: string }
  | { kind: 'manual'; bin: string; acc: string; holder: string };

export type SessionBank = {
  bin: string | null;
  acc: string | null;
  holder: string | null;
  /** Display name of the receiver, or null for a manual account without a holder name. */
  receiverName: string | null;
  /** True when the receiving bank is not the host's own account. */
  isOther: boolean;
  /** Short bank + last 4 digits, e.g. "MB ···4321". */
  tag: string | null;
};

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
  /** Profile of pay_user_id when it is someone other than the host (fallback if they leave the team). */
  payee: Profile | null;
  members: Member[];
  /** The poll this session was created from (its list follows that day's votes until locked). */
  poll: { title: string; public_token: string } | null;
};

export async function loadSession(id: string): Promise<SessionData> {
  const { data: session, error } = await supabase.from('sessions').select('*').eq('id', id).single();
  if (error || !session) throw error ?? new Error('not_found');
  const otherPayee = session.pay_user_id && session.pay_user_id !== session.host_id && !session.pay_bank_acc ? session.pay_user_id : null;
  const [courts, regs, cohosts, charges, payments, used, venue, host, payee, members, opt] = await Promise.all([
    supabase.from('session_courts').select('*').eq('session_id', id).order('start_min'),
    supabase.from('registrations').select('*').eq('session_id', id).order('created_at'),
    supabase.from('session_cohosts').select('user_id').eq('session_id', id),
    supabase.from('charges').select('*').eq('session_id', id),
    supabase.from('payments').select('*').eq('session_id', id).order('created_at'),
    supabase.from('session_shuttles').select('*').eq('session_id', id),
    session.venue_id ? supabase.from('venues').select('*, venue_prices(*)').eq('id', session.venue_id).single() : Promise.resolve({ data: null }),
    supabase.from('profiles').select('*').eq('id', session.host_id).single(),
    otherPayee ? supabase.from('profiles').select('*').eq('id', otherPayee).maybeSingle() : Promise.resolve({ data: null }),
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
    payee: (payee.data as Profile) ?? null,
    members: (members.data as Member[]) ?? [],
    poll: (opt.data as { polls: SessionData['poll'] } | null)?.polls ?? null,
  };
}

/** User id of the member who receives the money (exempt from paying themselves, allowed to collect).
 *  Returns null when a manual external bank account is set. */
export function payeeId(s: Pick<Session, 'host_id' | 'pay_user_id' | 'pay_bank_acc'>): string | null {
  if (s.pay_bank_acc) return null;
  return s.pay_user_id ?? s.host_id;
}

export const isOtherPayee = (s: Pick<Session, 'host_id' | 'pay_user_id' | 'pay_bank_acc'>) =>
  Boolean(s.pay_bank_acc || (s.pay_user_id && s.pay_user_id !== s.host_id));

export function choiceFromSession(s: Pick<Session, 'host_id' | 'pay_user_id' | 'pay_bank_bin' | 'pay_bank_acc' | 'pay_bank_holder'>): SessionBankChoice {
  if (s.pay_bank_acc) {
    return { kind: 'manual', bin: s.pay_bank_bin ?? '', acc: s.pay_bank_acc, holder: s.pay_bank_holder ?? '' };
  }
  return { kind: 'member', userId: s.pay_user_id ?? s.host_id };
}

export function choiceToColumns(c: SessionBankChoice, hostId: string) {
  if (c.kind === 'manual') {
    return { pay_user_id: null, pay_bank_bin: c.bin || null, pay_bank_acc: c.acc.replace(/\D/g, '') || null, pay_bank_holder: c.holder.trim().toUpperCase() || null };
  }
  if (c.userId === hostId) {
    return { pay_user_id: null, pay_bank_bin: null, pay_bank_acc: null, pay_bank_holder: null };
  }
  return { pay_user_id: c.userId, pay_bank_bin: null, pay_bank_acc: null, pay_bank_holder: null };
}

export function sameBankChoice(a: SessionBankChoice, b: SessionBankChoice): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'member' && b.kind === 'member') return a.userId === b.userId;
  if (a.kind === 'manual' && b.kind === 'manual') {
    return a.bin === b.bin && a.acc.replace(/\D/g, '') === b.acc.replace(/\D/g, '') && a.holder.trim().toUpperCase() === b.holder.trim().toUpperCase();
  }
  return false;
}

export function sessionBank(d: SessionData): SessionBank {
  const s = d.session;
  if (s.pay_bank_acc) {
    const holder = s.pay_bank_holder?.trim() || null;
    return { bin: s.pay_bank_bin ?? null, acc: s.pay_bank_acc, holder, receiverName: holder, isOther: true, tag: bankTag(s.pay_bank_bin, s.pay_bank_acc) };
  }
  if (s.pay_user_id && s.pay_user_id !== s.host_id) {
    const p = d.members.find((m) => m.user_id === s.pay_user_id)?.profiles ?? d.payee;
    const bin = p?.bank_bin ?? null;
    const acc = p?.bank_acc ?? null;
    return { bin, acc, holder: p?.bank_holder ?? null, receiverName: memberName(d.members, s.pay_user_id), isOther: true, tag: bankTag(bin, acc) };
  }
  return { bin: d.host.bank_bin, acc: d.host.bank_acc, holder: d.host.bank_holder, receiverName: memberName(d.members, s.host_id), isOther: false, tag: bankTag(d.host.bank_bin, d.host.bank_acc) };
}

/** Short sentence for cards and headers: "Chuyển cho Minh · VCB ···6789" or "Chuyển vào MB ···1234". */
export function transferToText(bank: { receiverName: string | null; tag: string | null }): string {
  if (bank.receiverName) return bank.tag ? `Chuyển cho ${bank.receiverName} · ${bank.tag}` : `Chuyển cho ${bank.receiverName}`;
  return bank.tag ? `Chuyển vào ${bank.tag}` : 'Chuyển khoản';
}

export const memberName = (members: Member[], userId: string | null) => {
  const m = members.find((x) => x.user_id === userId);
  return m ? m.nickname || m.profiles.display_name : 'Thành viên cũ';
};

export const regName = (r: Registration, members: Member[]) =>
  r.name_override || r.guest_name || memberName(members, r.user_id);

/** Host first, then co-hosts, then team members, then guests; signup order within each. */
export const sortRegs = (regs: Registration[], hostId?: string, cohosts: string[] = []) => {
  const rank = (r: Registration) => !r.user_id ? 3 : r.user_id === hostId ? 0 : cohosts.includes(r.user_id) ? 1 : 2;
  return [...regs].sort((a, b) => rank(a) - rank(b) || a.created_at.localeCompare(b.created_at));
};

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

/** Is the signed-in user allowed to confirm payments on Thu tiền? (managers + member receiving money). */
export const canCollect = (d: SessionData, userId: string, isAdmin: boolean) =>
  manages(d, userId, isAdmin) || payeeId(d.session) === userId;

/** Keep the auto "self" payment aligned with whoever receives the money (on close, or when bank changes after close). */
export async function syncSelfPayment(
  sessionId: string,
  regs: Pick<Registration, 'id' | 'user_id'>[],
  charges: Pick<Charge, 'registration_id' | 'total'>[],
  payments: Pick<PaymentRow, 'registration_id' | 'amount' | 'kind' | 'status' | 'method'>[],
  nextPayeeId: string | null,
) {
  await supabase.from('payments').delete().eq('session_id', sessionId).eq('method', 'self');
  if (!nextPayeeId) return;
  const reg = regs.find((r) => r.user_id === nextPayeeId);
  if (!reg) return;
  const total = charges.find((c) => c.registration_id === reg.id)?.total ?? 0;
  const others = balance(total, payments.filter((p) => p.registration_id === reg.id && p.method !== 'self'));
  if (others > 0) {
    await supabase.from('payments').insert({
      session_id: sessionId, registration_id: reg.id, amount: others, kind: 'pay', method: 'self', status: 'confirmed',
    });
  }
}

type UsedShuttle = { shuttle_id: string | null; name: string; tube_price: number; qty: number };

/** Close: snapshot shuttle prices, store actual court prices (and booked time) and each person's share.
 *  payers: people covering the court / shuttle cost (empty = everyone shares it). New shuttle types and
 *  court prices for hours the venue has no price for become suggestions for admins. */
export async function closeSession(
  d: SessionData,
  shuttles: UsedShuttle[],
  courtActual: Record<string, number>,
  opts: {
    courtEnd?: Record<string, number>;
    payers?: { court: string[]; shuttle: string[] };
    newShuttles?: { name: string; tube_price: number }[];
    bank?: SessionBankChoice;
  } = {},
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

  // Separate call for migration 0021 bank columns: skip if unchanged & default so closing works before 0021 runs.
  let nextPayee = payeeId(d.session);
  if (opts.bank) {
    const cols = choiceToColumns(opts.bank, d.session.host_id);
    const hasCustom = Boolean(cols.pay_user_id || cols.pay_bank_acc);
    if (hasCustom || isOtherPayee(d.session)) {
      const { error: bankErr } = await supabase.from('sessions').update(cols).eq('id', id);
      if (bankErr) throw bankErr;
    }
    nextPayee = payeeId({ host_id: d.session.host_id, ...cols });
  }

  await supabase.from('charges').delete().eq('session_id', id);
  const chargeRows = d.regs.map((r) => {
    const s = shareOf(r.id);
    return { registration_id: r.id, session_id: id, shuttle_amt: s.shuttle, court_amt: s.court, total: s.total };
  });
  await supabase.from('charges').insert(chargeRows);

  // The payee's own share counts as paid (none if using a manual external bank account).
  await syncSelfPayment(id, d.regs, chargeRows, d.payments, nextPayee);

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
