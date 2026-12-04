'use client';

import { useEffect, useState } from 'react';
import { Block, Button, List, ListItem, Toggle } from 'konsta/react';
import { AppSheet, FieldError, SectionTitle } from './Sections';
import { InstallSteps, Steps } from './InstallSteps';
import { disablePush, enablePush, pushState, type PushState } from '@/lib/push';
import { isIos } from '@/lib/platform';
import { errorText } from '@/lib/supabase';
import { useApp } from '@/lib/app-context';

function usePush() {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    pushState().then((s) => {
      setState(s);
      // Already on in this browser: make sure it belongs to whoever is signed in now.
      if (s === 'on') enablePush().catch(() => {});
    }).catch(() => setState('none'));
  }, []);
  const set = async (on: boolean) => {
    setBusy(true);
    setErr('');
    try {
      const s = await (on ? enablePush() : disablePush());
      setState(s);
      if (on && s !== 'on' && s !== 'denied') setErr('Chưa bật được thông báo, thử lại nhé.');
      setBusy(false);
      return s;
    } catch (e) { setErr(errorText(e)); setBusy(false); return null; }
  };
  return { state, busy, err, set };
}

/** Notifications were blocked: how to allow them again. */
function UnblockSteps({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  return (
    <AppSheet opened={opened} onClose={onClose} title="Mở lại thông báo" cancelLabel="Đóng">
      <Steps items={isIos()
        ? [<>Mở <b>Cài đặt</b> của iPhone, chọn <b>Thông báo</b></>, <>Chọn <b>CL</b>, bật <b>Cho phép thông báo</b></>]
        : [<>Bấm biểu tượng <b>ổ khóa</b> hoặc <b>cài đặt trang</b> cạnh địa chỉ web</>, <>Chọn <b>Quyền</b> → <b>Thông báo</b> → <b>Cho phép</b></>, <>Quay lại đây và bật <b>Thông báo</b></>]} />
    </AppSheet>
  );
}

const LAST_STEP = <>vào <b>Của tôi</b> và bật <b>Thông báo</b></>;

/** "Ứng dụng" section on the Của tôi tab with the Thông báo row. */
export function PushRow() {
  const { state, busy, err, set } = usePush();
  const [sheet, setSheet] = useState<'ios' | 'denied' | null>(null);
  const [copied, setCopied] = useState(false);
  if (!state || state === 'none') return null;
  const copy = async () => {
    try { await navigator.clipboard.writeText(location.origin); setCopied(true); } catch { prompt('Chép link này:', location.origin); }
  };
  const link = (label: string, onClick: () => void) =>
    <button type="button" onClick={onClick} className="h-11 -my-2 px-1 text-[17px] text-primary active:opacity-60">{label}</button>;
  return (
    <>
      <SectionTitle>Ứng dụng</SectionTitle>
      <List strong inset dividers className="!mt-0">
        {state === 'on' || state === 'off'
          ? <ListItem label title="Thông báo" after={<Toggle checked={state === 'on'} disabled={busy} onChange={() => set(state !== 'on')} />} />
          : <ListItem title="Thông báo"
              subtitle={state === 'inapp' ? <span className="text-black/60">Mở CL bằng Chrome hoặc Safari để bật</span>
                : state === 'denied' ? <span className="text-black/60">Đã chặn trong cài đặt</span> : undefined}
              after={state === 'ios' ? link('Cách bật', () => setSheet('ios'))
                : state === 'denied' ? link('Cách mở', () => setSheet('denied'))
                : link(copied ? 'Đã chép' : 'Chép link', copy)} />}
      </List>
      <FieldError>{err}</FieldError>
      <InstallSteps opened={sheet === 'ios'} onClose={() => setSheet(null)} last={LAST_STEP} />
      <UnblockSteps opened={sheet === 'denied'} onClose={() => setSheet(null)} />
    </>
  );
}

// "Để sau" brings the card back after a week, twice at most.
const ASKED = 'cl.pushAsked';
const WEEK = 7 * 864e5;

/** Card on the Buổi tab asking to turn notifications on. */
export function PushCard() {
  const { team } = useApp();
  const { state, busy, err, set } = usePush();
  const [asked, setAsked] = useState<{ n: number; at: number } | null>(null);
  const [steps, setSteps] = useState(false);
  useEffect(() => {
    try { setAsked(JSON.parse(localStorage.getItem(ASKED) ?? '{"n":0,"at":0}')); } catch { setAsked({ n: 0, at: 0 }); }
  }, []);
  const later = (done = false) => {
    const v = { n: done ? 9 : (asked?.n ?? 0) + 1, at: Date.now() };
    try { localStorage.setItem(ASKED, JSON.stringify(v)); } catch {}
    setAsked(v);
  };
  const due = asked && asked.n < 2 && Date.now() - asked.at > WEEK;
  if (!team || !due || (state !== 'off' && state !== 'ios') || (state === 'off' && Notification.permission !== 'default')) return null;
  return (
    <Block strong inset className="space-y-3">
      <p className="text-[17px] font-semibold">Nhận thông báo khi có buổi mới và khi cần trả tiền</p>
      <div className="flex gap-2">
        <Button rounded tonal className="flex-1" onClick={() => later()}>Để sau</Button>
        <Button rounded className="flex-1" disabled={busy}
          onClick={state === 'ios' ? () => setSteps(true) : async () => { const s = await set(true); if (s === 'on' || s === 'denied') later(true); }}>
          {state === 'ios' ? 'Cách bật' : 'Bật'}
        </Button>
      </div>
      <FieldError>{err}</FieldError>
      <InstallSteps opened={steps} onClose={() => setSteps(false)} last={LAST_STEP} />
    </Block>
  );
}
