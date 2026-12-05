import { expect, test } from 'vitest';
import { inRange } from './format';

test('inRange: week from Monday, month, picked day, all', () => {
  const today = '2026-12-05'; // Saturday
  expect(inRange('2026-11-30', 'week', today)).toBe(true); // Monday
  expect(inRange('2026-11-29', 'week', today)).toBe(false); // Sunday before
  expect(inRange('2026-12-01', 'month', today)).toBe(true);
  expect(inRange('2026-11-30', 'month', today)).toBe(false);
  expect(inRange('2026-12-03', 'day', today, '2026-12-03')).toBe(true);
  expect(inRange('2026-12-04', 'day', today, '2026-12-03')).toBe(false);
  expect(inRange('2025-01-01', 'all', today)).toBe(true);
  expect(inRange('2026-11-30', 'week', '2026-11-30')).toBe(true); // today is Monday
});
