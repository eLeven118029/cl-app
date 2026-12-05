import { expect, test } from 'vitest';
import { inRange } from './format';

test('inRange: last 7 / 30 days, picked day, all', () => {
  const today = '2026-12-07'; // Monday
  expect(inRange('2026-12-06', 'week', today)).toBe(true); // yesterday's Sunday session still shows
  expect(inRange('2026-12-01', 'week', today)).toBe(true);
  expect(inRange('2026-11-30', 'week', today)).toBe(false);
  expect(inRange('2026-11-08', 'month', today)).toBe(true);
  expect(inRange('2026-11-07', 'month', today)).toBe(false);
  expect(inRange('2026-12-03', 'day', today, '2026-12-03')).toBe(true);
  expect(inRange('2026-12-04', 'day', today, '2026-12-03')).toBe(false);
  expect(inRange('2025-01-01', 'all', today)).toBe(true);
});
