'use client';

import { useMemo, useState } from 'react';
import NextLink from 'next/link';
import { Block, Link, List, ListInput, ListItem } from 'konsta/react';
import { ActionRow, AppSheet, Avatar, ChoiceButton, FieldError, SectionTitle, SheetAction } from '@/components/Sections';
import { IconCheck, IconChevron } from '@/components/Icons';
import { BANKS, POPULAR_BANK_BINS, bankShort, bankTag } from '@/lib/vietqr';
import type { SessionBankChoice } from '@/lib/session';
import type { Member, Profile } from '@/lib/types';

type Step = 'list' | 'manual' | 'bank';

type Props = {
  value: SessionBankChoice;
  onChange: (v: SessionBankChoice) => void;
  members: Member[];
  hostId: string;
  currentUserId: string;
  hostProfile?: Profile | null;
};

/** Short human description of a choice for confirm dialogs & logs, e.g. "Minh · VCB ···6789". */
export function describeBankChoice(value: SessionBankChoice, members: Member[], hostId: string): string {
  if (value.kind === 'manual') {
    const tag = bankTag(value.bin, value.acc) ?? value.acc;
    return value.holder.trim() ? `${value.holder.trim()} · ${tag}` : tag;
  }
  const m = members.find((x) => x.user_id === value.userId);
  const name = m ? (m.nickname || m.profiles.display_name) : (value.userId === hostId ? 'Host' : 'Thành viên');
  const tag = m ? bankTag(m.profiles.bank_bin, m.profiles.bank_acc) : null;
  return tag ? `${name} · ${tag}` : name;
}

/** Row + single AppSheet (list → manual → bank-picker) to pick who receives payment for a session. */
export default function BankPicker({ value, onChange, members, hostId, currentUserId, hostProfile }: Props) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>('list');
  const [showNoBank, setShowNoBank] = useState(false);

  // Manual form state
  const [bin, setBin] = useState('');
  const [acc, setAcc] = useState('');
  const [holder, setHolder] = useState('');
  const [err, setErr] = useState('');
  const [query, setQuery] = useState('');

  const nameOf = (m: Member) => m.nickname || m.profiles.display_name;
  const memberOf = (uid: string) => members.find((m) => m.user_id === uid);

  // Build ordered member lists: those with bank accounts on top (host first, then current user, then others).
  const { withBank, withoutBank } = useMemo(() => {
    const rank = (m: Member) => (m.user_id === hostId ? 0 : m.user_id === currentUserId ? 1 : 2);
    const sorted = [...members].sort((a, b) => rank(a) - rank(b) || nameOf(a).localeCompare(nameOf(b), 'vi'));
    const has: Member[] = [];
    const no: Member[] = [];
    for (const m of sorted) {
      if (m.profiles.bank_bin && m.profiles.bank_acc) has.push(m);
      else no.push(m);
    }
    return { withBank: has, withoutBank: no };
  }, [members, hostId, currentUserId]);

  const myNoBank = withoutBank.find((m) => m.user_id === currentUserId);
  const othersNoBank = withoutBank.filter((m) => m.user_id !== currentUserId);

  const openSheet = () => {
    setStep('list');
    setShowNoBank(false);
    setErr('');
    setOpen(true);
  };

  const openManual = () => {
    if (value.kind === 'manual') {
      setBin(value.bin);
      setAcc(value.acc);
      setHolder(value.holder);
    } else {
      setBin('');
      setAcc('');
      setHolder('');
    }
    setErr('');
    setStep('manual');
  };

  const pickBank = (b: string) => {
    setBin(b);
    setErr('');
    setQuery('');
    setStep('manual');
  };

  const doneManual = () => {
    const number = acc.replace(/\D/g, '');
    if (!bin) return setErr('Chọn ngân hàng.');
    if (!/^\d{6,19}$/.test(number)) return setErr('Số tài khoản gồm 6–19 chữ số.');
    onChange({ kind: 'manual', bin, acc: number, holder: holder.trim().toUpperCase() });
    setOpen(false);
  };

  // Summary shown on the right of the row (390px-safe: name truncates, bank tag never shrinks).
  const summary = (() => {
    if (value.kind === 'manual') {
      const tag = bankTag(value.bin, value.acc) ?? value.acc;
      const h = value.holder.trim();
      return (
        <span className="flex items-center justify-end gap-1 min-w-0 max-w-[58vw] text-[15px]">
          {h && <span className="truncate text-black/60 dark:text-white/60">{h}</span>}
          <span className="shrink-0 text-black/60 dark:text-white/60 tabular">{h ? `· ${tag}` : tag}</span>
        </span>
      );
    }
    const m = memberOf(value.userId);
    const p = m?.profiles ?? (value.userId === hostId ? hostProfile : null);
    const isMe = value.userId === currentUserId;
    const who = isMe ? 'Của bạn' : (m ? nameOf(m) : 'Host');
    const tag = bankTag(p?.bank_bin, p?.bank_acc);
    return (
      <span className="flex items-center justify-end gap-1 min-w-0 max-w-[58vw] text-[15px]">
        <span className="truncate text-black/60 dark:text-white/60">{who}</span>
        {tag
          ? <span className="shrink-0 text-black/60 dark:text-white/60 tabular">· {tag}</span>
          : <span className="shrink-0 text-amber-800 dark:text-amber-400 font-medium">· Chưa nhập</span>}
      </span>
    );
  })();

  const filteredBanks = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return BANKS;
    return BANKS.filter(([b, name]) => {
      const short = bankShort(b);
      return name.toLowerCase().includes(q) || short.toLowerCase().includes(q);
    });
  }, [query]);

  const title = step === 'list' ? 'Tài khoản nhận' : step === 'manual' ? 'Nhập STK khác' : 'Chọn ngân hàng';
  const onCancel = () => {
    if (step === 'bank') { setQuery(''); setStep('manual'); return; }
    if (step === 'manual') { setErr(''); setStep('list'); return; }
    setOpen(false);
  };
  const cancelLabel = step === 'list' ? 'Đóng' : 'Quay lại';
  const manualValid = Boolean(bin && /^\d{6,19}$/.test(acc.replace(/\D/g, '')));
  const action = step === 'manual' ? <SheetAction disabled={!manualValid} onClick={doneManual}>Xong</SheetAction> : undefined;

  const selectedBankName = BANKS.find((b) => b[0] === bin)?.[1] ?? '';

  return (
    <>
      <ListItem link title="Tài khoản nhận" onClick={openSheet} after={summary} />

      <AppSheet opened={open} onClose={onCancel} title={title} cancelLabel={cancelLabel} action={action}>
        {step === 'list' && (
          <>
            <SectionTitle>Thành viên team</SectionTitle>
            <List strong inset dividers className="!mt-0">
              {withBank.map((m) => {
                const isMe = m.user_id === currentUserId;
                const isHost = m.user_id === hostId;
                const nm = nameOf(m);
                const suffix = isMe ? ' (bạn)' : isHost ? ' (host)' : '';
                const selected = value.kind === 'member' && value.userId === m.user_id;
                return (
                  <ListItem key={m.user_id} link chevron={false} strongTitle={false}
                    media={<Avatar name={nm} src={m.profiles.avatar_url} />}
                    title={`${nm}${suffix}`}
                    subtitle={<span className="text-black/60 dark:text-white/60 tabular">{bankTag(m.profiles.bank_bin, m.profiles.bank_acc)}</span>}
                    after={selected ? <IconCheck className="w-5 h-5 text-primary shrink-0" /> : undefined}
                    onClick={() => { onChange({ kind: 'member', userId: m.user_id }); setOpen(false); }} />
                );
              })}

              {myNoBank && (
                <ListItem strongTitle={false}
                  media={<Avatar name={nameOf(myNoBank)} src={myNoBank.profiles.avatar_url} />}
                  title={`${nameOf(myNoBank)} (bạn)`}
                  subtitle={<span className="text-amber-800 dark:text-amber-400">Chưa có STK</span>}
                  after={
                    <Link component={NextLink} href="/toi/ngan-hang" onClick={() => setOpen(false)}
                      className="!h-11 px-2 text-[15px] font-semibold">Thêm</Link>
                  } />
              )}

              {othersNoBank.length > 0 && (
                <>
                  <ListItem link chevron={false} strongTitle={false}
                    title={<span className="text-black/60 dark:text-white/60 text-[15px]">{othersNoBank.length} thành viên chưa có STK</span>}
                    after={<IconChevron className={`w-4 h-4 text-black/40 dark:text-white/40 transition-transform ${showNoBank ? '-rotate-90' : 'rotate-90'}`} />}
                    onClick={() => setShowNoBank(!showNoBank)} />
                  {showNoBank && (
                    <div className="max-h-[34vh] overflow-y-auto">
                      {othersNoBank.map((m) => {
                        const nm = nameOf(m);
                        const isHost = m.user_id === hostId;
                        return (
                          <ListItem key={m.user_id} strongTitle={false} className="opacity-45"
                            media={m.profiles.avatar_url
                              ? <Avatar name={nm} src={m.profiles.avatar_url} />
                              : <span className="w-9 h-9 text-[15px] shrink-0 rounded-full grid place-items-center font-semibold bg-black/[0.06] text-black/45 dark:text-white/45">{nm.trim().charAt(0).toUpperCase()}</span>}
                            title={`${nm}${isHost ? ' (host)' : ''}`}
                            subtitle={<span className="text-black/60 dark:text-white/60">Chưa có STK</span>} />
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </List>

            <SectionTitle>Tài khoản khác</SectionTitle>
            <List strong inset dividers className="!mt-0">
              {value.kind === 'manual' ? (
                <ListItem link chevron={false} strongTitle={false} onClick={openManual}
                  title={value.holder.trim() || bankShort(value.bin) || 'Tài khoản khác'}
                  subtitle={<span className="text-black/60 dark:text-white/60 tabular">{bankTag(value.bin, value.acc) ?? value.acc}</span>}
                  after={
                    <span className="flex items-center gap-3 shrink-0">
                      <IconCheck className="w-5 h-5 text-primary" />
                      <span className="text-primary text-[15px] font-medium">Sửa</span>
                    </span>
                  } />
              ) : (
                <ActionRow onClick={openManual}>Nhập STK khác</ActionRow>
              )}
            </List>
          </>
        )}

        {step === 'manual' && (
          <>
            <List strong inset dividers>
              <ListItem link title="Ngân hàng" onClick={() => { setQuery(''); setStep('bank'); }}
                after={<span className={`truncate max-w-[55vw] ${selectedBankName ? 'text-black dark:text-white/92' : 'text-black/30 dark:text-white/30'}`}>{selectedBankName || 'Chọn'}</span>} />
              <ListInput label="Số tài khoản" inputMode="numeric" placeholder="VD: 0987654321" value={acc}
                onChange={(e) => { setAcc(e.target.value.replace(/\D/g, '')); setErr(''); }}
                // Attach ref via inputProps-compatible callback if needed
                inputClassName="tabular" />
              <ListInput label="Tên chủ tài khoản" placeholder="VD: NGUYEN VAN A (không bắt buộc)" value={holder}
                onChange={(e) => setHolder(e.target.value)} />
            </List>
            <FieldError>{err}</FieldError>
          </>
        )}

        {step === 'bank' && (
          <>
            <List strong inset className="!mb-2">
              <ListInput placeholder="Tìm ngân hàng (VD: VCB, MB, TCB…)" aria-label="Tìm ngân hàng"
                value={query} onChange={(e) => setQuery(e.target.value)} />
            </List>
            {!query.trim() && (
              <Block className="!my-2 grid grid-cols-3 gap-2">
                {POPULAR_BANK_BINS.map((b) => (
                  <ChoiceButton key={b} on={bin === b} className="!h-9 !text-[14px]" onClick={() => pickBank(b)}>
                    {bankShort(b)}
                  </ChoiceButton>
                ))}
              </Block>
            )}
            <List strong inset dividers className="!mt-2">
              {filteredBanks.map(([b, name]) => {
                const short = bankShort(b);
                return (
                  <ListItem key={b} link chevron={false} strongTitle={false}
                    title={short && short !== name ? `${name} (${short})` : name}
                    after={bin === b ? <IconCheck className="w-5 h-5 text-primary" /> : undefined}
                    onClick={() => pickBank(b)} />
                );
              })}
              {filteredBanks.length === 0 && (
                <ListItem strongTitle={false} title={<span className="text-black/60 dark:text-white/60">Không tìm thấy ngân hàng này.</span>} />
              )}
            </List>
          </>
        )}
      </AppSheet>
    </>
  );
}
