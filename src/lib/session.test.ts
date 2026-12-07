import { expect, test, vi } from 'vitest';
vi.mock('./supabase', () => ({ supabase: {} }));
import { canCollect, choiceFromSession, choiceToColumns, payeeId, sessionBank, sortRegs, transferToText, type SessionData } from './session';
import { bankTag } from './vietqr';
import type { Member, Profile, Registration, Session } from './types';

test('host, then co-hosts, then members, then guests', () => {
  const r = (id: string, user_id: string | null, t: string) => ({ id, user_id, created_at: t }) as Registration;
  const regs = [r('g', null, '1'), r('m', 'u-m', '2'), r('c', 'u-c', '5'), r('h', 'u-h', '9'), r('m0', 'u-m0', '0')];
  expect(sortRegs(regs, 'u-h', ['u-c']).map((x) => x.id)).toEqual(['h', 'c', 'm0', 'm', 'g']);
});

test('payeeId defaults to host, follows pay_user_id, and is null for manual bank', () => {
  expect(payeeId({ host_id: 'h1' })).toBe('h1');
  expect(payeeId({ host_id: 'h1', pay_user_id: 'm2', pay_bank_acc: null })).toBe('m2');
  expect(payeeId({ host_id: 'h1', pay_user_id: null, pay_bank_acc: '0123456789' })).toBeNull();
  expect(payeeId({ host_id: 'h1', pay_user_id: 'm2', pay_bank_acc: '0123456789' })).toBeNull();
});

test('choiceToColumns clears columns when picking host, keeps member or manual otherwise', () => {
  expect(choiceToColumns({ kind: 'member', userId: 'h1' }, 'h1')).toEqual({
    pay_user_id: null, pay_bank_bin: null, pay_bank_acc: null, pay_bank_holder: null,
  });
  expect(choiceToColumns({ kind: 'member', userId: 'm2' }, 'h1')).toEqual({
    pay_user_id: 'm2', pay_bank_bin: null, pay_bank_acc: null, pay_bank_holder: null,
  });
  expect(choiceToColumns({ kind: 'manual', bin: '970422', acc: '0987 654 321', holder: ' nguyen van a ' }, 'h1')).toEqual({
    pay_user_id: null, pay_bank_bin: '970422', pay_bank_acc: '0987654321', pay_bank_holder: 'NGUYEN VAN A',
  });
});

test('choiceFromSession round-trips default, member, and manual', () => {
  expect(choiceFromSession({ host_id: 'h1' })).toEqual({ kind: 'member', userId: 'h1' });
  expect(choiceFromSession({ host_id: 'h1', pay_user_id: 'm2' })).toEqual({ kind: 'member', userId: 'm2' });
  expect(choiceFromSession({ host_id: 'h1', pay_bank_bin: '970436', pay_bank_acc: '11223344', pay_bank_holder: 'TRAN B' })).toEqual({
    kind: 'manual', bin: '970436', acc: '11223344', holder: 'TRAN B',
  });
});

test('sessionBank & canCollect handle host, another member, and manual without holder', () => {
  const host: Profile = { id: 'h1', display_name: 'Long', avatar_url: null, bank_bin: '970422', bank_acc: '0987654321', bank_holder: 'LONG' };
  const minh: Profile = { id: 'm2', display_name: 'Minh', avatar_url: null, bank_bin: '970436', bank_acc: '0123456789', bank_holder: 'MINH' };
  const members: Member[] = [
    { team_id: 't1', user_id: 'h1', role: 'admin', nickname: null, profiles: host },
    { team_id: 't1', user_id: 'm2', role: 'member', nickname: 'Minh béo', profiles: minh },
  ];
  const base = (patch: Partial<Session>): SessionData => ({
    session: { id: 's1', team_id: 't1', title: 'T5', play_date: '2026-12-10', venue_id: null, host_id: 'h1', status: 'closed', public_token: 'tok', created_at: '', closed_at: null, start_min: null, end_min: null, lock_at: null, from_option: null, ...patch },
    courts: [], regs: [], cohosts: [], charges: [], payments: [], shuttlesUsed: [], venue: null, host, payee: null, members, poll: null,
  });

  const dHost = base({});
  expect(sessionBank(dHost)).toMatchObject({ bin: '970422', acc: '0987654321', receiverName: 'Long', isOther: false, tag: 'MB ···4321' });
  expect(canCollect(dHost, 'm2', false)).toBe(false);

  const dMember = base({ pay_user_id: 'm2' });
  expect(sessionBank(dMember)).toMatchObject({ bin: '970436', acc: '0123456789', receiverName: 'Minh béo', isOther: true, tag: 'VCB ···6789' });
  expect(canCollect(dMember, 'm2', false)).toBe(true);
  expect(transferToText(sessionBank(dMember))).toBe('Chuyển cho Minh béo · VCB ···6789');

  const dManualNoHolder = base({ pay_bank_bin: '970407', pay_bank_acc: '1900123456', pay_bank_holder: null });
  expect(sessionBank(dManualNoHolder)).toMatchObject({ bin: '970407', acc: '1900123456', receiverName: null, isOther: true, tag: 'TCB ···3456' });
  expect(transferToText(sessionBank(dManualNoHolder))).toBe('Chuyển vào TCB ···3456');
  expect(bankTag('970422', '0987654321')).toBe('MB ···4321');
});
