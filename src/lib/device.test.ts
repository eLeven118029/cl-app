import { describe, expect, it } from 'vitest';
import { fmtSeen, openLabel, viewerRows, type LinkViewer } from './device';

const IPHONE_ZALO = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari/604.1 Zalo iOS/485';
const IPHONE_SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 13; SM-A536E Build/TP1A) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36';
const ANDROID_K = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';

describe('openLabel', () => {
  it('names device and where it was opened', () => {
    expect(openLabel(IPHONE_ZALO, false)).toBe('iPhone · trong Zalo');
    expect(openLabel(IPHONE_SAFARI, false)).toBe('iPhone · Safari');
    expect(openLabel(IPHONE_SAFARI, true)).toBe('iPhone · app CL');
    expect(openLabel(ANDROID, false)).toBe('Android SM-A536E · Chrome');
    expect(openLabel(ANDROID_K, false)).toBe('Android · Chrome');
  });
});

describe('viewerRows', () => {
  const r = (o: Partial<LinkViewer>): LinkViewer => ({ label: 'iPhone · Safari', first_at: '', last_at: '', opens: 1, me: false, member: null, guest: null, ...o });
  it('numbers unknown browsers by first open, newest open first, own last', () => {
    const out = viewerRows([
      r({ first_at: '1', last_at: '9', me: true, member: 'Long' }),
      r({ first_at: '2', last_at: '3' }),
      r({ first_at: '3', last_at: '8', guest: 'Lan' }),
      r({ first_at: '4', last_at: '5' }),
      r({ first_at: '5', last_at: '6', member: 'Hùng' }),
    ]).map((x) => x.name);
    expect(out).toEqual(['Lan (khách)', 'Hùng', 'Chưa rõ tên 2', 'Chưa rõ tên 1', 'Bạn']);
  });
});

describe('fmtSeen', () => {
  const now = new Date(2026, 11, 4, 22, 0);
  it('uses one time scale', () => {
    expect(fmtSeen(new Date(2026, 11, 4, 21, 30).toISOString(), now)).toBe('21:30');
    expect(fmtSeen(new Date(2026, 11, 3, 20, 5).toISOString(), now)).toBe('Hôm qua 20:05');
    expect(fmtSeen(new Date(2026, 11, 1, 20, 5).toISOString(), now)).toBe('01/12 20:05');
  });
});
