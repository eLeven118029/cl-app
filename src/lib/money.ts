// Pure money logic. All amounts are integer VND. No I/O here so it is easy to test.

export const ceil500 = (x: number) => Math.ceil(x / 500 - 1e-9) * 500 + 0; // +0 turns -0 into 0

export type PriceSlot = { start_min: number; end_min: number; price_per_hour: number };

/** Court price for [start,end) minutes, summing across price slots. Returns null if any minute has no price. */
export function courtPrice(slots: PriceSlot[], start: number, end: number): number | null {
  if (end <= start) return null;
  let total = 0;
  let covered = 0;
  for (const s of slots) {
    const a = Math.max(start, s.start_min);
    const b = Math.min(end, s.end_min);
    if (b > a) {
      total += ((b - a) / 60) * s.price_per_hour;
      covered += b - a;
    }
  }
  return covered === end - start ? Math.round(total) : null;
}

export type ShuttleUse = { tube_price: number; qty: number };

/** Each person's share. Everyone pays the same: shuttles and courts split evenly, each rounded up to 500đ. */
export function split(people: number, shuttles: ShuttleUse[], courtTotal: number) {
  if (people <= 0) return { shuttle: 0, court: 0, total: 0 };
  const shuttleCost = shuttles.reduce((s, x) => s + (x.tube_price / 12) * x.qty, 0);
  const shuttle = ceil500(shuttleCost / people);
  const court = ceil500(courtTotal / people);
  return { shuttle, court, total: shuttle + court };
}

/** Estimated court share while registering (before close). */
export const courtEstimate = (courtTotal: number, people: number) =>
  people > 0 && courtTotal > 0 ? ceil500(courtTotal / people) : 0;

export type Payment = { amount: number; kind: 'prepay' | 'pay' | 'refund'; status: 'claimed' | 'confirmed' | 'rejected' };

/** What a person still owes (>0) or should get back (<0), counting only confirmed payments. */
export function balance(total: number, payments: Payment[]) {
  const paid = payments
    .filter((p) => p.status === 'confirmed')
    .reduce((s, p) => s + (p.kind === 'refund' ? -p.amount : p.amount), 0);
  return total - paid;
}

export const fmt = (n: number) => `${(Math.round(n) || 0).toLocaleString('vi-VN')}đ`;

/** Still to pay after counting transfers the person already reported (waiting for the host). */
export const unclaimed = (total: number, payments: Payment[]) =>
  balance(total, payments) - payments.filter((p) => p.status === 'claimed' && p.kind !== 'refund').reduce((s, p) => s + p.amount, 0);

/** Round to the nearest 100đ, for per-shuttle prices like 16.667đ. */
export const round100 = (x: number) => Math.round(x / 100) * 100;

export type Share = { shuttle: number; court: number; total: number };

/** Each person's share when some people cover the court or the shuttle cost between them (evenly);
 *  no payers (or none still on the list) = everyone shares it. Each part rounds up to 500đ. */
export function splitBy(regIds: string[], shuttles: ShuttleUse[], courtTotal: number,
  payers: { court?: string[] | null; shuttle?: string[] | null } = {}): Map<string, Share> {
  const pick = (p?: string[] | null) => { const ids = (p ?? []).filter((id) => regIds.includes(id)); return ids.length ? ids : regIds; };
  const cp = pick(payers.court);
  const sp = pick(payers.shuttle);
  const shuttleCost = shuttles.reduce((s, x) => s + (x.tube_price / 12) * x.qty, 0);
  const courtEach = cp.length ? ceil500(courtTotal / cp.length) : 0;
  const shuttleEach = sp.length ? ceil500(shuttleCost / sp.length) : 0;
  return new Map(regIds.map((id) => {
    const shuttle = sp.includes(id) ? shuttleEach : 0;
    const court = cp.includes(id) ? courtEach : 0;
    return [id, { shuttle, court, total: shuttle + court }];
  }));
}

/** Parts of [start,end) the venue's table has no price for, and the price per hour those parts imply
 *  when the whole court cost `price` (rounded to 1.000đ). Used to suggest the missing price to admins. */
export function priceGaps(slots: PriceSlot[], start: number, end: number, price: number) {
  const sorted = [...slots].sort((a, b) => a.start_min - b.start_min);
  const gaps: [number, number][] = [];
  let at = start;
  let pricedCost = 0;
  for (const s of sorted) {
    const a = Math.max(at, s.start_min);
    const b = Math.min(end, s.end_min);
    if (b <= a) continue;
    if (a > at) gaps.push([at, a]);
    pricedCost += ((b - a) / 60) * s.price_per_hour;
    at = b;
  }
  if (at < end) gaps.push([at, end]);
  const gapMin = gaps.reduce((t, [a, b]) => t + b - a, 0);
  const perHour = gapMin ? Math.round((price - pricedCost) / (gapMin / 60) / 1000) * 1000 : 0;
  return { gaps, perHour: perHour > 0 ? perHour : 0 };
}
