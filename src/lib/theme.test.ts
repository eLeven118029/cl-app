import { describe, expect, it } from 'vitest';
import { parseStoredTheme, resolveDark } from './theme';

describe('theme', () => {
  it('parses only explicit light/dark values', () => {
    expect(parseStoredTheme('dark')).toBe('dark');
    expect(parseStoredTheme('light')).toBe('light');
    expect(parseStoredTheme(null)).toBeNull();
    expect(parseStoredTheme('')).toBeNull();
    expect(parseStoredTheme('auto')).toBeNull();
  });

  it('follows system preference when no explicit choice is stored', () => {
    expect(resolveDark(null, false)).toBe(false);
    expect(resolveDark(null, true)).toBe(true);
  });

  it('prefers explicit user choice over system preference', () => {
    expect(resolveDark('dark', false)).toBe(true);
    expect(resolveDark('light', true)).toBe(false);
  });
});
