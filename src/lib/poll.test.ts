import { expect, test } from 'vitest';
import { isPollEnded, pollBadge } from './poll';

const TODAY = '2026-12-07';

test('isPollEnded treats closed polls or polls with all past days as ended', () => {
  expect(isPollEnded({ closed_at: null }, ['2026-12-07'], TODAY)).toBe(false);
  expect(isPollEnded({ closed_at: null }, ['2026-12-06', '2026-12-08'], TODAY)).toBe(false);
  expect(isPollEnded({ closed_at: null }, [], TODAY)).toBe(false);
  expect(isPollEnded({ closed_at: '2026-12-07T08:00:00Z' }, ['2026-12-10'], TODAY)).toBe(true);
  expect(isPollEnded({ closed_at: null }, ['2026-12-05', '2026-12-06'], TODAY)).toBe(true);
});

test('pollBadge covers open, created, closed, and expired states', () => {
  expect(pollBadge({ closed_at: null }, ['2026-12-08'], false, TODAY)).toBe('open');
  expect(pollBadge({ closed_at: null }, ['2026-12-08'], true, TODAY)).toBe('created');
  expect(pollBadge({ closed_at: '2026-12-07T08:00:00Z' }, ['2026-12-08'], false, TODAY)).toBe('closed');
  expect(pollBadge({ closed_at: '2026-12-07T08:00:00Z' }, ['2026-12-08'], true, TODAY)).toBe('created');
  expect(pollBadge({ closed_at: null }, ['2026-12-05'], false, TODAY)).toBe('expired');
  expect(pollBadge({ closed_at: null }, ['2026-12-05'], true, TODAY)).toBe('created');
});
