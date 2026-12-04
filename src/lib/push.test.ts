import { describe, expect, it } from 'vitest';
import { pushCase } from './push';

const base = { inApp: false, ios: false, standalone: false, supported: true, permission: 'default', subscribed: false };

describe('pushCase', () => {
  it('Android Chrome: off until subscribed with permission', () => {
    expect(pushCase(base)).toBe('off');
    expect(pushCase({ ...base, permission: 'granted', subscribed: true })).toBe('on');
    expect(pushCase({ ...base, permission: 'default', subscribed: true })).toBe('off');
  });
  it('iPhone needs the home-screen app', () => {
    expect(pushCase({ ...base, ios: true })).toBe('ios');
    expect(pushCase({ ...base, ios: true, standalone: true })).toBe('off');
  });
  it('Zalo/Messenger, blocked, unsupported', () => {
    expect(pushCase({ ...base, inApp: true, ios: true })).toBe('inapp');
    expect(pushCase({ ...base, permission: 'denied' })).toBe('denied');
    expect(pushCase({ ...base, supported: false })).toBe('none');
  });
});
