import { expect, test } from 'vitest';
import { formatMyData, type MyGame } from './ai-data';

const g = (date: string, total: number | null, status = 'closed', paid = 0, runs = false): MyGame => ({
  date, team: 'CQ', title: 'Buổi', status, venue: 'Hòa Bình', host: 'An', runs,
  courts: [{ label: 'Sân 1', start_min: 1140, end_min: 1260 }], total,
  payments: paid ? [{ amount: paid, kind: 'pay', status: 'confirmed' }] : [],
});

test('week/month totals and debt are summed on the server', () => {
  // 2026-12-03 is Thursday: this week = 11-30 → 12-06
  const out = formatMyData([], [g('2026-12-01', 70000), g('2026-12-02', 50000, 'closed', 50000), g('2026-12-05', null, 'open'), g('2026-11-29', 60000), g('2026-12-02', 999, 'cancelled')], [], '2026-12-03');
  expect(out).toContain('Tuần này (2026-11-30 → 2026-12-06): 3 buổi, tổng tiền 120.000đ (1 buổi chưa tính tiền');
  expect(out).toContain('Tuần trước (2026-11-23 → 2026-11-29): 1 buổi, tổng tiền 60.000đ');
  expect(out).toContain('Tháng trước (2026-11-01 → 2026-11-30): 1 buổi');
  expect(out).toContain('Người dùng đang nợ: 130.000đ ở 2 buổi');
  expect(out).toContain('nợ 70.000đ');
  expect(out).toContain('19:00–21:00');
});
