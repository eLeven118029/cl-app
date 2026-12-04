import { describe, expect, it } from 'vitest';
import { findByName, maskNumbers, toResult, unmask, type AiContext } from './ai';

const ctx: AiContext = {
  role: 'member', teamName: 'T',
  venues: [{ id: 'v1', name: 'Sân Cầu Giấy' }],
  shuttles: [{ id: 's1', name: 'VB' }, { id: 's2', name: 'Pro X' }],
  members: [{ user_id: 'u2', name: 'Hùng' }],
  sessions: [{ id: 'x1', title: 'Tối thứ 5', play_date: '2026-12-03', status: 'locked', runs: true }],
  banks: [['970422', 'MB Bank']],
};

describe('AI assistant checks', () => {
  it('hides account numbers from Gemini and puts them back', () => {
    const found: string[] = [];
    const t = maskNumbers('MB 0987 654 321, sân 320.000', found);
    expect(t).toBe('MB [SỐ1], sân 320.000');
    expect(unmask('[SỐ1]', found)).toBe('0987654321');
  });
  it('matches names without accents', () => {
    expect(findByName(ctx.venues, 'cau giay')?.id).toBe('v1');
    expect(findByName(ctx.venues, 'Hà Đông')).toBeUndefined();
  });
  it('poll: picked parts and exact times, split = all three parts, bad values dropped', () => {
    const host = { ...ctx, role: 'host' as const };
    const r = toResult({ reply: 'ok', action: 'create_poll', days: [
      { date: '2026-12-08', parts: ['toi', 'dem'] }, { date: '2026-12-10', start: '19:00', end: '21:00' },
      { date: '2026-12-12', split: true }, { date: '2026-12-13', start: '21:00', end: '19:00' }] }, host, []);
    const d = r.nav?.draft;
    expect(d?.kind === 'poll' && d.days).toEqual([
      { date: '2026-12-08', parts: ['toi'], times: [] },
      { date: '2026-12-10', parts: [], times: [{ start: '19:00', end: '21:00' }] },
      { date: '2026-12-12', parts: ['sang', 'chieu', 'toi'], times: [] },
      { date: '2026-12-13', parts: [], times: [] },
    ]);
  });
  it('members cannot create sessions or edit prices', () => {
    expect(toResult({ reply: 'ok', action: 'create_session', date: '2026-12-10' }, ctx, []).nav).toBeUndefined();
    expect(toResult({ reply: 'ok', action: 'venue_prices', prices: [{ start: '05:00', end: '16:00', price: 60000 }] }, ctx, []).nav).toBeUndefined();
  });
  it('close: only real shuttles and sessions, 1 tube = 12 handled by the model', () => {
    const r = toResult({ reply: 'ok', action: 'close_session', session_id: 'x1', shuttles: [{ name: 'vb', qty: 5 }, { name: 'Lining', qty: 3 }], court_total: 320000 }, ctx, []);
    expect(r.nav?.url).toBe('/buoi/x1/chot');
    expect(r.nav?.draft).toEqual({ kind: 'close', qty: { s1: 5 }, courtTotal: 320000, addPeople: undefined });
    expect(toResult({ reply: 'ok', action: 'close_session', session_id: 'made-up' }, ctx, []).nav).toBeUndefined();
  });
  it('admin venue prices: drops bad rows, sorts, new venue when unknown', () => {
    const r = toResult({ reply: 'ok', action: 'venue_prices', venue_name: 'Sân Mới', prices: [
      { start: '16:00', end: '22:00', price: 100000 }, { start: '5:00', end: '16:00', price: 60000 }, { start: '22:00', end: '21:00', price: 1 }] }, { ...ctx, role: 'admin' }, []);
    expect(r.nav?.url).toBe('/team/san/moi');
    expect(r.nav?.draft).toEqual({ kind: 'venue', name: 'Sân Mới', address: undefined, prices: [
      { start: '05:00', end: '16:00', price: 60000 }, { start: '16:00', end: '22:00', price: 100000 }] });
  });
  it('bank: fills from the masked number', () => {
    const r = toResult({ reply: 'ok', action: 'bank', bank_name: 'mb', bank_acc: '[SỐ1]', bank_holder: 'Nguyễn Văn Long' }, ctx, ['0987654321']);
    expect(r.nav?.draft).toEqual({ kind: 'bank', bin: '970422', acc: '0987654321', holder: 'NGUYEN VAN LONG' });
  });
});
