import { supabase } from './supabase';
import { balance } from './money';
import { payeeId } from './session';
import type { PaymentRow } from './types';

export type MyLine = {
  registration_id: string;
  session: {
    id: string; title: string; play_date: string; team_id: string; host_id: string; status: string;
    pay_user_id?: string | null; pay_bank_acc?: string | null;
    teams: { name: string };
  };
  total: number;
  balance: number; // >0 still owe, <0 host owes me back
  claimed: boolean; // I said "đã chuyển", waiting for host
};

/** Every session I played, with what I still owe. Optionally limited to one team. */
export async function myLines(userId: string, teamId?: string): Promise<MyLine[]> {
  const { data } = await supabase
    .from('registrations')
    .select('id, sessions!inner(*, teams(name)), charges(total), payments(amount, kind, status, method)')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(200);
  type Row = { id: string; sessions: MyLine['session']; charges: { total: number }[] | { total: number } | null; payments: PaymentRow[] };
  return ((data ?? []) as unknown as Row[])
    .filter((r) => !teamId || r.sessions.team_id === teamId)
    .map((r) => {
      const ch = Array.isArray(r.charges) ? r.charges[0] : r.charges;
      const total = ch?.total ?? 0;
      return {
        registration_id: r.id,
        session: r.sessions,
        total,
        balance: r.sessions.status === 'closed' ? balance(total, r.payments) : 0,
        claimed: r.payments.some((p) => p.status === 'claimed'),
      };
    });
}

export type OpenMoney = {
  session_id: string; title: string; play_date: string; host_id: string; payee_id: string | null;
  owers: { user_id: string | null; guest_name: string | null; amount: number }[];
};

/** Closed sessions of a team where someone (not the payee) still owes or is owed money. */
export async function teamOpenMoney(teamId: string): Promise<OpenMoney[]> {
  const { data } = await supabase
    .from('sessions')
    .select('*, registrations(id, user_id, guest_name), charges(registration_id, total), payments(registration_id, amount, kind, status)')
    .eq('team_id', teamId).eq('status', 'closed');
  type Row = {
    id: string; title: string; play_date: string; host_id: string;
    pay_user_id?: string | null; pay_bank_acc?: string | null;
    registrations: { id: string; user_id: string | null; guest_name: string | null }[];
    charges: { registration_id: string; total: number }[]; payments: (PaymentRow & { registration_id: string })[];
  };
  return ((data ?? []) as unknown as Row[]).map((s) => {
    const pid = payeeId(s);
    return {
      session_id: s.id, title: s.title, play_date: s.play_date, host_id: s.host_id, payee_id: pid,
      owers: s.registrations.filter((r) => r.user_id !== pid).map((r) => ({
        user_id: r.user_id,
        guest_name: r.guest_name,
        amount: balance(s.charges.find((c) => c.registration_id === r.id)?.total ?? 0, s.payments.filter((p) => p.registration_id === r.id)),
      })).filter((o) => o.amount !== 0),
    };
  }).filter((s) => s.owers.length > 0);
}
