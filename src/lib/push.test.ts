import { describe, expect, it } from 'vitest';
import { installCase } from './install';
import { iosBrowser, iosVersion, pushCase } from './platform';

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
    expect(pushCase({ ...base, ios: true, iosVer: 16.3 })).toBe('none');
    expect(pushCase({ ...base, ios: true, iosVer: 16.4, standalone: true })).toBe('off');
  });
  it('Zalo/Messenger, blocked, unsupported', () => {
    expect(pushCase({ ...base, inApp: true, ios: true })).toBe('inapp');
    expect(pushCase({ ...base, permission: 'denied' })).toBe('denied');
    expect(pushCase({ ...base, supported: false })).toBe('none');
  });
});

describe('platform', () => {
  const safari = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
  const chrome = 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0 Mobile/15E148 Safari/604.1';
  it('reads iOS version and browser', () => {
    expect(iosVersion(safari)).toBe(18.5);
    expect(iosVersion(chrome)).toBe(16.3);
    expect(iosVersion('Mozilla/5.0 (Linux; Android 14; K) Chrome/120')).toBeNull();
    expect(iosBrowser(safari)).toBe('safari');
    expect(iosBrowser(chrome)).toBe('chrome');
  });
});

describe('installCase', () => {
  const b = { standalone: false, installed: false, inApp: false, ios: false, android: true, prompt: false };
  it('picks the install path', () => {
    expect(installCase({ ...b, prompt: true })).toBe('prompt');
    expect(installCase(b)).toBe('android');
    expect(installCase({ ...b, android: false })).toBe('none');
    expect(installCase({ ...b, android: false, prompt: true })).toBe('none');
    expect(installCase({ ...b, android: false, ios: true })).toBe('ios');
    expect(installCase({ ...b, inApp: true, prompt: true })).toBe('inapp');
    expect(installCase({ ...b, standalone: true, prompt: true })).toBe('installed');
  });
});
