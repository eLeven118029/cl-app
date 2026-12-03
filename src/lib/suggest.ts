import { supabase } from './supabase';
import { priceGaps, type PriceSlot } from './money';

// Suggestions for admins (migration 0012): what hosts used that the team's "Sân và cầu" does not have yet.
// Before 0012 runs, or when the same suggestion is already open, the insert is refused and nothing happens.

/** Court prices typed for hours the venue's table has no price for: one suggestion per missing range. */
export async function suggestPrices(teamId: string, venueId: string | null, sessionId: string,
  courts: { start_min: number; end_min: number; price: number }[], slots: PriceSlot[]) {
  if (!venueId) return;
  const uid = (await supabase.auth.getUser()).data.user?.id;
  if (!uid) return;
  for (const c of courts) {
    const { gaps, perHour } = priceGaps(slots, c.start_min, c.end_min, c.price);
    if (!perHour) continue;
    for (const [a, b] of gaps) {
      await supabase.from('team_suggestions').insert({
        team_id: teamId, kind: 'price', venue_id: venueId, start_min: a, end_min: b, price_per_hour: perHour, session_id: sessionId, created_by: uid,
      });
    }
  }
}

/** A shuttle type used at Tính tiền that the team does not have. */
export async function suggestShuttle(teamId: string, sessionId: string, name: string, tubePrice: number) {
  const uid = (await supabase.auth.getUser()).data.user?.id;
  if (!uid) return;
  await supabase.from('team_suggestions').insert({ team_id: teamId, kind: 'shuttle', name, tube_price: tubePrice, session_id: sessionId, created_by: uid });
}

export type Suggestion = {
  id: string; kind: 'price' | 'shuttle'; venue_id: string | null; start_min: number | null; end_min: number | null;
  price_per_hour: number | null; name: string | null; tube_price: number | null; created_at: string;
  venues: { name: string } | null; profiles: { display_name: string } | null; sessions: { title: string } | null;
};

/** Open suggestions of a team (admins only can read them); null before migration 0012. */
export async function openSuggestions(teamId: string) {
  const { data, error } = await supabase.from('team_suggestions')
    .select('*, venues(name), profiles(display_name), sessions(title)').eq('team_id', teamId).is('done_at', null).order('created_at');
  return error ? null : (data as Suggestion[]);
}
