import { supabase } from './supabase';
import { balance } from './money';
import type { PaymentRow } from './types';

export type MyLine = {
  registration_id: string;
  session: { id: string; title: string; play_date: string; team_id: string; host_id: string; status: string; teams: { name: string } };
  total: number;
  balance: number; // >0 still owe, <0 host owes me back
  claimed: boolean; // I said "đã chuyển", waiting for host
};

/** Every session I played, with what I still owe. Optionally limited to one team. */
export async function myLines(userId: string, teamId?: string): Promise<MyLine[]> {
  const { data } = await supabase
    .from('registrations')
    .select('id, sessions!inner(id, title, play_date, team_id, host_id, status, teams(name)), charges(total), payments(amount, kind, status, method)')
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
