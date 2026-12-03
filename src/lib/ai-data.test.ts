import { expect, test } from 'vitest';
import { formatMyData, formatTeams, type MyGame } from './ai-data';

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

test('venue prices are listed per time slot', () => {
  const out = formatMyData([{ name: 'CQ', role: 'admin', shuttles: [], venues: [{ name: 'Hòa Bình', address: null, venue_prices: [{ start_min: 960, end_min: 1320, price_per_hour: 100000 }, { start_min: 300, end_min: 960, price_per_hour: 60000 }] }] }], [], [], '2026-12-03');
  expect(out).toContain('Hòa Bình: giá 05:00–16:00 60.000đ/giờ, 16:00–22:00 100.000đ/giờ');
});

test('team detail lists people, votes and who still owes', () => {
  const out = formatTeams([{
    name: 'CQ', members: [{ user_id: 'me', role: 'admin', nickname: null, profiles: { display_name: 'Long' } }, { user_id: 'b', role: 'member', nickname: 'Hùng C3', profiles: { display_name: 'Hùng' } }],
    polls: [{ title: 'Tuần sau', closed_at: null, poll_options: [{ day: '2026-12-05', part: 'toi', poll_votes: [{ user_id: 'b', guest_name: null }, { user_id: null, guest_name: 'Lan' }] }] }],
    sessions: [{ title: 'Tối T7', play_date: '2026-11-28', status: 'closed', start_min: 1140, end_min: 1260, lock_at: null, venues: { name: 'Hòa Bình' }, host_id: 'me', session_cohosts: [],
      session_courts: [{ label: 'Sân 1', start_min: 1140, end_min: 1260, est_price: 200000, actual_price: null }], session_shuttles: [{ name: 'VB', tube_price: 300000, qty: 6 }],
      registrations: [
        { user_id: 'me', guest_name: null, name_override: null, is_walkin: false, profiles: null, charges: { total: 62500 }, payments: [] },
        { user_id: 'b', guest_name: null, name_override: null, is_walkin: false, profiles: null, charges: { total: 62500 }, payments: [{ amount: 62500, kind: 'pay', status: 'claimed' }] },
      ] }],
  }], 'me');
  expect(out).toContain('Thành viên (2): người dùng (quản trị), Hùng C3 (thành viên)');
  expect(out).toContain('T7) tối: 2 người (Hùng C3, Lan)');
  expect(out).toContain('VB 6 quả');
  expect(out).toContain('còn nợ: Hùng C3 62.500đ (đã báo chuyển)');
});
