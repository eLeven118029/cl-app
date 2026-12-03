import { describe, expect, it, test } from 'vitest';
import { balance, ceil500, courtEstimate, courtPrice, priceGaps, split, splitBy, unclaimed } from './money';
import { crc16, vietqr } from './vietqr';

const slots = [
  { start_min: 5 * 60, end_min: 16 * 60, price_per_hour: 60000 },
  { start_min: 16 * 60, end_min: 22 * 60, price_per_hour: 100000 },
];

describe('money', () => {
  it('rounds up to 500', () => {
    expect(ceil500(11458)).toBe(11500);
    expect(ceil500(11500)).toBe(11500);
    expect(Object.is(ceil500(0), 0)).toBe(true);
  });

  it('prices a court across two slots', () => {
    expect(courtPrice(slots, 15 * 60, 17 * 60)).toBe(160000);
    expect(courtPrice(slots, 19 * 60, 21 * 60)).toBe(200000);
  });

  it('returns null when a minute has no price', () => {
    expect(courtPrice(slots, 21 * 60, 23 * 60)).toBeNull();
    expect(courtPrice(slots, 20 * 60, 20 * 60)).toBeNull();
  });

  it('splits like the spec example (VB 200k/tube, 5 shuttles, 8 people)', () => {
    const r = split(8, [{ tube_price: 200000, qty: 5 }], 0);
    expect(r.shuttle).toBe(10500); // 83333 / 8 = 10416.7 -> 10500
  });

  it('splits mixed shuttle types and courts', () => {
    const r = split(9, [{ tube_price: 200000, qty: 8 }, { tube_price: 310000, qty: 4 }], 360000);
    expect(r).toEqual({ shuttle: 26500, court: 40000, total: 66500 });
  });

  it('estimates court share', () => {
    expect(courtEstimate(200000, 7)).toBe(29000);
    expect(courtEstimate(0, 7)).toBe(0);
  });

  it('balance: reopen raised total, prepaid kept as paid', () => {
    expect(balance(33000, [{ amount: 30000, kind: 'pay', status: 'confirmed' }])).toBe(3000);
    expect(balance(27000, [{ amount: 30000, kind: 'pay', status: 'confirmed' }])).toBe(-3000);
    expect(balance(27000, [{ amount: 30000, kind: 'pay', status: 'claimed' }])).toBe(27000);
  });
});

describe('vietqr', () => {
  it('crc16 matches the CCITT-FALSE check value', () => expect(crc16('123456789')).toBe('29B1'));
  it('builds a payload ending in a valid crc', () => {
    const p = vietqr('970436', '0123456789', 23000, 'Hùng cầu');
    expect(p).toContain('5405230005802VN');
    expect(p.slice(-4)).toBe(crc16(p.slice(0, -4)));
  });
});

it('unclaimed: a pending prepay does not block paying the rest', () => {
  const pays = [{ amount: 30000, kind: 'prepay' as const, status: 'claimed' as const }];
  expect(balance(91000, pays)).toBe(91000);
  expect(unclaimed(91000, pays)).toBe(61000);
  expect(unclaimed(91000, [{ amount: 30000, kind: 'prepay', status: 'rejected' }])).toBe(91000);
});

test('covering: the payers split that part, the others pay none of it', () => {
  const s = splitBy(['a', 'b', 'c', 'd'], [{ tube_price: 240000, qty: 12 }], 300000, { court: ['a', 'b'] });
  expect(s.get('a')).toEqual({ shuttle: 60000, court: 150000, total: 210000 });
  expect(s.get('c')).toEqual({ shuttle: 60000, court: 0, total: 60000 });
  // payers removed from the list → everyone shares again
  expect(splitBy(['c', 'd'], [], 100000, { court: ['a'] }).get('c')?.court).toBe(50000);
  expect(splitBy(['a', 'b', 'c'], [{ tube_price: 120000, qty: 12 }], 0, { shuttle: ['c'] }).get('c')?.shuttle).toBe(120000);
});

test('price gaps: missing hours and the price they imply', () => {
  const slots = [{ start_min: 300, end_min: 960, price_per_hour: 60000 }, { start_min: 960, end_min: 1260, price_per_hour: 100000 }];
  expect(priceGaps(slots, 1140, 1260, 200000)).toEqual({ gaps: [], perHour: 0 });
  // 20:00–22:00, priced 20–21 (100k), typed total 220k → 21–22 costs 120k/h
  expect(priceGaps(slots, 1200, 1320, 220000)).toEqual({ gaps: [[1260, 1320]], perHour: 120000 });
  expect(priceGaps([], 1140, 1260, 300000)).toEqual({ gaps: [[1140, 1260]], perHour: 150000 });
});
