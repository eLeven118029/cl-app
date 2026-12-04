import { expect, test, vi } from 'vitest';
vi.mock('./supabase', () => ({ supabase: {} }));
import { sortRegs } from './session';
import type { Registration } from './types';

test('host, then co-hosts, then members, then guests', () => {
  const r = (id: string, user_id: string | null, t: string) => ({ id, user_id, created_at: t }) as Registration;
  const regs = [r('g', null, '1'), r('m', 'u-m', '2'), r('c', 'u-c', '5'), r('h', 'u-h', '9'), r('m0', 'u-m0', '0')];
  expect(sortRegs(regs, 'u-h', ['u-c']).map((x) => x.id)).toEqual(['h', 'c', 'm0', 'm', 'g']);
});
