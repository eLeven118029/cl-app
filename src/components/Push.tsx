'use client';

import { useEffect, useState } from 'react';
import { Block, Button, List, ListItem, Toggle } from 'konsta/react';
import { AppSheet, FieldError } from './Sections';
import { disablePush, enablePush, pushState, type PushState } from '@/lib/push';
import { errorText } from '@/lib/supabase';

function usePush() {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => { pushState().then(setState).catch(() => setState('none')); }, []);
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

/** iPhone: notifications only reach CL opened from the home screen. */
function IosSteps({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  return (
    <AppSheet opened={opened} onClose={onClose} title="Thêm vào màn hình chính" cancelLabel="Đóng">
      <ol className="mx-4 mb-6 rounded-xl bg-white">
        {[
          <>Mở CL bằng <b>Safari</b>, bấm nút <b>Chia sẻ</b> <ShareIcon /> ở thanh dưới</>,
          <>Chọn <b>Thêm vào MH chính</b>, rồi <b>Thêm</b></>,
          <>Mở <b>CL</b> từ màn hình chính, vào <b>Của tôi</b> và bật <b>Thông báo</b></>,
        ].map((t, i) => (
          <li key={i} className="flex gap-3 px-4 py-3 [&:not(:first-child)]:border-t border-black/10 text-[17px]">
            <span className="shrink-0 w-7 h-7 rounded-full bg-primary/12 text-primary text-[15px] font-semibold grid place-items-center">{i + 1}</span>
            <span className="pt-0.5">{t}</span>
          </li>
        ))}
      </ol>
    </AppSheet>
  );
}

const ShareIcon = () => (
  <svg viewBox="0 0 24 24" className="inline w-5 h-5 -mt-1 text-primary" fill="none" stroke="currentColor" strokeWidth="2" aria-label="Chia sẻ">
    <path d="M12 3v12M8 7l4-4 4 4M5 11v8a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** "Thông báo" row on the Của tôi tab. */
export function PushRow() {
  const { state, busy, err, set } = usePush();
  const [steps, setSteps] = useState(false);
  if (!state || state === 'none') return null;
  const after = state === 'on' || state === 'off'
    ? <Toggle checked={state === 'on'} disabled={busy} onChange={() => set(state !== 'on')} />
    : state === 'ios' ? <span className="text-primary">Cách bật</span> : null;
  const sub = state === 'inapp' ? 'Mở CL bằng Chrome hoặc Safari để bật'
    : state === 'denied' ? 'Đã chặn trong cài đặt trình duyệt' : undefined;
  return (
    <>
      <List strong inset dividers>
        <ListItem title="Thông báo" after={after} link={state === 'ios'} onClick={state === 'ios' ? () => setSteps(true) : undefined}
          subtitle={sub && <span className={state === 'denied' ? 'text-red-700' : 'text-black/60'}>{sub}</span>} />
      </List>
      <FieldError>{err}</FieldError>
      <IosSteps opened={steps} onClose={() => setSteps(false)} />
    </>
  );
}

const ASKED = 'cl.pushAsked';

/** One-time card on the Buổi tab. */
export function PushCard() {
  const { state, busy, err, set } = usePush();
  const [hidden, setHidden] = useState(true);
  const [steps, setSteps] = useState(false);
  useEffect(() => { try { setHidden(!!localStorage.getItem(ASKED)); } catch {} }, []);
  const dismiss = () => { try { localStorage.setItem(ASKED, '1'); } catch {} setHidden(true); };
  if (hidden || (state !== 'off' && state !== 'ios') || (state === 'off' && Notification.permission !== 'default')) return null;
  return (
    <Block strong inset className="space-y-3">
      <p className="text-[17px] font-semibold">Nhận thông báo khi có buổi mới và khi cần trả tiền</p>
      <div className="flex gap-2">
        <Button rounded tonal className="flex-1" onClick={dismiss}>Để sau</Button>
        <Button rounded className="flex-1" disabled={busy}
          onClick={state === 'ios' ? () => setSteps(true) : async () => { const s = await set(true); if (s === 'on' || s === 'denied') dismiss(); }}>
          {state === 'ios' ? 'Cách bật' : 'Bật'}
        </Button>
      </div>
      <FieldError>{err}</FieldError>
      <IosSteps opened={steps} onClose={() => { setSteps(false); dismiss(); }} />
    </Block>
  );
}
