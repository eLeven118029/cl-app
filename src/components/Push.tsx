'use client';

import { useEffect, useState } from 'react';
import { Block, Button, Link as KLink, List, ListItem, Toggle } from 'konsta/react';
import { AppSheet, FieldError, SectionTitle } from './Sections';
import { AndroidSteps, InstallSteps, Steps } from './InstallSteps';
import { disablePush, enablePush, pushState, type PushState } from '@/lib/push';
import { installKind, onInstallChange, promptInstall, type InstallKind } from '@/lib/install';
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

function useInstall() {
  const [kind, setKind] = useState<InstallKind | null>(null);
  useEffect(() => { setKind(installKind()); return onInstallChange(() => setKind(installKind())); }, []);
  return kind;
}

/** "Để sau" brings a card back after a week, twice at most. */
function useSnooze(key: string) {
  const [v, setV] = useState<{ n: number; at: number } | null>(null);
  useEffect(() => { try { setV(JSON.parse(localStorage.getItem(key) ?? '{"n":0,"at":0}')); } catch { setV({ n: 0, at: 0 }); } }, [key]);
  const later = (done = false) => {
    const x = { n: done ? 9 : (v?.n ?? 0) + 1, at: Date.now() };
    try { localStorage.setItem(key, JSON.stringify(x)); } catch {}
    setV(x);
  };
  return { due: !!v && v.n < 2 && Date.now() - v.at > 7 * 864e5, later };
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

const INSTALL_LAST = <>đăng nhập lại, rồi bật <b>Thông báo</b> ở <b>Của tôi › Cài đặt</b></>;

const Link = ({ children, onClick }: { children: React.ReactNode; onClick: () => void }) =>
  <KLink component="button" type="button" onClick={onClick} className="h-11 -my-2 px-1 text-[17px]">{children}</KLink>;

/** "Ứng dụng" section on the Cài đặt screen: install CL, turn notifications on/off. */
export function AppSection() {
  const { state, busy, err, set } = usePush();
  const kind = useInstall();
  const [sheet, setSheet] = useState<'ios-install' | 'android' | 'denied' | null>(null);
  const [copied, setCopied] = useState(false);
  const showInstall = kind && kind !== 'installed' && kind !== 'none';
  const showPush = state && state !== 'none';
  if (!showInstall && !showPush) return null;
  const copy = async () => {
    try { await navigator.clipboard.writeText(location.origin); setCopied(true); } catch { prompt('Chép link này:', location.origin); }
  };
  const copyLink = <Link onClick={copy}>{copied ? 'Đã chép' : 'Chép link'}</Link>;
  const inApp = (what: string) => <span className="text-black/60 dark:text-white/60">Mở CL bằng Chrome hoặc Safari để {what}</span>;
  return (
    <>
      <SectionTitle>Ứng dụng</SectionTitle>
      <List strong inset dividers className="!mt-0">
        {showPush && (state === 'off' || state === 'on'
          ? <ListItem label strongTitle={false} title="Thông báo" after={<Toggle checked={state === 'on'} disabled={busy} onChange={() => set(state !== 'on')} />} />
          : state === 'ios'
            ? <ListItem strongTitle={false} title="Thông báo" subtitle={<span className="text-black/60 dark:text-white/60">Cài app ra màn hình chính để bật</span>} />
            : <ListItem strongTitle={false} title="Thông báo"
                subtitle={state === 'inapp' ? (kind === 'inapp' ? undefined : inApp('bật'))
                  : state === 'denied' ? <span className="text-black/60 dark:text-white/60">Đã chặn trong cài đặt</span> : undefined}
                after={state === 'denied' ? <Link onClick={() => setSheet('denied')}>Cách mở</Link>
                  : kind === 'inapp' ? <span className="text-black/60 dark:text-white/60">Mở bằng trình duyệt</span> : copyLink} />)}
        {showInstall && (kind === 'inapp'
          ? <ListItem title="Cài app CL" subtitle={inApp('cài')} after={copyLink} />
          : <ListItem title="Cài app CL" link chevron
              onClick={kind === 'prompt' ? () => promptInstall() : () => setSheet(kind === 'ios' ? 'ios-install' : 'android')} />)}
      </List>
      <FieldError>{err}</FieldError>
      <InstallSteps opened={sheet === 'ios-install'} onClose={() => setSheet(null)} last={INSTALL_LAST} />
      <AndroidSteps opened={sheet === 'android'} onClose={() => setSheet(null)} />
      <UnblockSteps opened={sheet === 'denied'} onClose={() => setSheet(null)} />
    </>
  );
}

function Card({ text, later, action, actionLabel, busy, err, children }: {
  text: string; later: () => void; action: () => void; actionLabel: string; busy?: boolean; err?: string; children?: React.ReactNode;
}) {
  return (
    <Block strong inset className="space-y-3">
      <p className="text-[17px] font-semibold">{text}</p>
      <div className="flex gap-2">
        <Button rounded clear className="flex-1" onClick={later}>Để sau</Button>
        <Button rounded className="flex-1" disabled={busy} onClick={action}>{actionLabel}</Button>
      </div>
      <FieldError>{err}</FieldError>
      {children}
    </Block>
  );
}

/** One card at the top of the Buổi tab: install CL first, then turn notifications on. */
export function HomeCard() {
  const { team } = useApp();
  const kind = useInstall();
  const push = usePush();
  const inst = useSnooze('cl.installAsked');
  const ask = useSnooze('cl.pushAsked');
  const [steps, setSteps] = useState(false);
  if (!team) return null;

  if ((kind === 'prompt' || kind === 'ios') && inst.due) {
    return (
      <Card text="Cài CL ra màn hình chính để mở nhanh và nhận thông báo" later={() => inst.later()}
        actionLabel={kind === 'ios' ? 'Xem cách cài' : 'Cài'}
        action={kind === 'ios' ? () => setSteps(true) : async () => { if (await promptInstall()) inst.later(true); }}>
        {/* Safari can't tell when CL was added, so reading the steps counts as one "Để sau". */}
        <InstallSteps opened={steps} onClose={() => { setSteps(false); inst.later(); }} last={INSTALL_LAST} />
      </Card>
    );
  }

  const { state, busy, err, set } = push;
  if (!ask.due || state !== 'off' || Notification.permission !== 'default') return null;
  return (
    <Card text="Nhận thông báo khi có buổi mới và khi cần trả tiền" later={() => ask.later()} actionLabel="Bật" busy={busy} err={err}
      action={async () => { const s = await set(true); if (s === 'on' || s === 'denied') ask.later(true); }} />
  );
}
