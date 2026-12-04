'use client';

import { useCallback, useEffect, useState } from 'react';
import { List, ListInput, ListItem, Preloader, Toggle } from 'konsta/react';
import { supabase, errorText } from '@/lib/supabase';
import { COPIED_MSG, copyText, fresh, shareLink } from '@/lib/share';
import { isLive, linkViewers, listLinks, linkUrl, type LinkKind, type ShareLink } from '@/lib/links';
import { fmtSeen, viewerRows } from '@/lib/device';
import { fmtDate, fmtDeadline } from '@/lib/format';
import { vnToday } from '@/lib/play';
import { AppSheet, Confirm, Footnote, SectionTitle } from './Sections';
import { IconChevron } from './Icons';

// How long a new link works. "Tự nhập" takes a number of hours or days.
const EXPIRY = [{ label: 'Không hết hạn', min: null }, { label: '1 ngày', min: 1440 }, { label: '7 ngày', min: 10080 }, { label: '30 ngày', min: 43200 }] as const;

type Props = {
  kind: LinkKind; target: string; mainToken?: string;
  /** Share sheet title and message (the link goes after it). */
  title: string; text: string;
  /** May add a team invite to a session / poll link (team admin or host). */
  canInvite: boolean;
  /** Called after the session's / poll's own link changed (its token is new). */
  onChanged?: () => void;
};

/** Links of one session / poll / team: each has a name, a click count and can be revoked.
 *  Before migration 0010 runs, only the own link is shown (no counts, no new links). */
export default function LinkManager({ kind, target, mainToken, title, text, canInvite, onChanged }: Props) {
  const [links, setLinks] = useState<ShareLink[] | null | undefined>(undefined);
  const [making, setMaking] = useState(false);
  const [label, setLabel] = useState('');
  const [invite, setInvite] = useState(false);
  const [expiry, setExpiry] = useState<number | null | 'custom'>(null);
  const [customN, setCustomN] = useState('');
  const [customUnit, setCustomUnit] = useState<60 | 1440>(60);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [newId, setNewId] = useState('');
  const [ask, setAsk] = useState<ShareLink | null>(null);
  const [showOld, setShowOld] = useState(false);
  const [openId, setOpenId] = useState(''); // one link's device list open at a time
  const team = kind === 'moi';

  const load = useCallback(async () => {
    let l = await listLinks(kind, target);
    // A team always has an invite link to hand out, as before.
    if (l && team && !l.some((x) => isLive(x))) {
      await supabase.rpc('link_create', { p_kind: 'moi', p_target: target, p_label: 'Link mời', p_invite: true });
      l = await listLinks(kind, target);
    }
    setLinks(l);
    return l;
  }, [kind, target, team]);
  useEffect(() => { load(); }, [load]);

  const share = async (l: Pick<ShareLink, 'token'>) => {
    if (await shareLink(title, text, linkUrl(kind, l.token)) === 'copied') setMsg(COPIED_MSG);
  };
  const copy = async (l: Pick<ShareLink, 'token'>) => {
    if (await copyText(fresh(linkUrl(kind, l.token))) === 'copied') setMsg(COPIED_MSG);
  };
  const create = async () => {
    if (!label.trim()) return setErr('Đặt tên để nhớ link này gửi cho ai.');
    const minutes = expiry === 'custom' ? (Number(customN) || 0) * customUnit : expiry;
    if (expiry === 'custom' && !minutes) return setErr('Nhập số giờ hoặc số ngày link còn dùng được.');
    setBusy(true);
    // p_minutes only when set: before migration 0012 the function takes four arguments.
    const { data, error } = await supabase.rpc('link_create', { p_kind: kind, p_target: target, p_label: label.trim(), p_invite: team || invite, ...(minutes ? { p_minutes: minutes } : {}) });
    setBusy(false);
    if (error) return setErr(errorText(error));
    const l = await listLinks(kind, target);
    setLinks(l);
    setNewId(l?.find((x) => x.token === data)?.id ?? '');
    setMsg(`Đã tạo link “${label.trim()}”. Bấm Chia sẻ để gửi vào nhóm.`);
    setMaking(false); setLabel(''); setInvite(false); setExpiry(null); setCustomN(''); setErr('');
  };
  const revoke = async (l: ShareLink) => {
    const { error } = await supabase.rpc('link_revoke', { p_id: l.id });
    if (error) return setMsg(errorText(error));
    const now = await load();
    if (l.main) {
      setNewId(now?.find((x) => x.main && !x.revoked_at)?.id ?? '');
      setMsg('Đã tạo link chính mới. Bấm Chia sẻ để gửi lại cho mọi người.');
      onChanged?.();
    }
  };

  if (links === undefined) return <div className="py-8 text-center"><Preloader /></div>;

  // Migration 0010 not run yet: the own link only.
  if (links === null) {
    return mainToken ? (
      <>
        <Row label={team ? 'Link mời' : 'Link chính'} meta="" onShare={() => share({ token: mainToken })} onCopy={() => copy({ token: mainToken })} />
        {msg && <p className="px-8 mt-2 text-[15px] text-black/60">{msg}</p>}
      </>
    ) : <p className="px-8 py-6 text-center text-[15px] text-black/60">Chưa tải được link, thử lại sau nhé.</p>;
  }

  const live = links.filter((l) => isLive(l)).sort((a, b) => Number(b.main) - Number(a.main) || b.created_at.localeCompare(a.created_at));
  const old = links.filter((l) => !isLive(l));
  const meta = (l: ShareLink) => [l.clicks ? '' : 'Chưa ai mở', l.expires_at ? `hết hạn ${fmtDeadline(l.expires_at)}` : `tạo ${fmtDate(vnToday(new Date(l.created_at)))}`, l.profiles?.display_name].filter(Boolean).join(' · ');

  return (
    <>
      {msg && <p role="status" className="mx-4 mt-3 rounded-xl bg-primary/10 px-4 py-2 text-[15px]">{msg}</p>}
      <SectionTitle>Đang dùng</SectionTitle>
      <div className="px-4 space-y-2">
        {live.map((l) => (
          <Row key={l.id} label={l.label} meta={meta(l)} invite={!team && l.with_invite} fresh={l.id === newId}
            onShare={() => share(l)} onCopy={() => copy(l)} onRevoke={() => setAsk(l)}>
            {l.clicks > 0 && <Viewers link={l} open={openId === l.id} onToggle={() => setOpenId(openId === l.id ? '' : l.id)} />}
          </Row>
        ))}
      </div>

      {making ? (
        <>
          <SectionTitle>Link mới</SectionTitle>
          <List strong inset className="!mt-0">
            <ListInput label="Tên link" placeholder="VD: Nhóm Zalo CL, Gửi anh Tuấn" value={label} error={err.startsWith('Nhập số') ? '' : err}
              onChange={(e) => { setLabel(e.target.value); setErr(''); }} />
            {!team && canInvite && <ListItem title="Kèm mời vào team" after={<Toggle checked={invite} onChange={() => setInvite(!invite)} />} />}
          </List>
          <p className="px-8 mt-4 mb-2 text-[13px] text-black/60">Dùng được trong</p>
          <div className="px-4 flex flex-wrap gap-2" role="radiogroup" aria-label="Thời hạn link">
            {[...EXPIRY.map((e) => ({ label: e.label, v: e.min as number | null | 'custom' })), { label: 'Tự nhập', v: 'custom' as const }].map((e) => (
              <button key={e.label} type="button" role="radio" aria-checked={expiry === e.v} onClick={() => { setExpiry(e.v); setErr(''); }}
                className={`h-11 px-4 rounded-full text-[15px] font-medium ${expiry === e.v ? 'bg-primary text-white' : 'bg-white text-black active:bg-black/5'}`}>{e.label}</button>
            ))}
          </div>
          {expiry === 'custom' && (
            <div className="px-4 mt-2 flex items-center gap-2" role="radiogroup" aria-label="Đơn vị">
              <input inputMode="numeric" aria-label="Số giờ hoặc số ngày" placeholder="3" value={customN} autoFocus
                onChange={(e) => { setCustomN(e.target.value.replace(/\D/g, '').slice(0, 4)); setErr(''); }} className="ios-field w-20 text-right tabular bg-white" />
              {([[60, 'giờ'], [1440, 'ngày']] as const).map(([u, t]) => (
                <button key={u} type="button" role="radio" aria-checked={customUnit === u} onClick={() => setCustomUnit(u)}
                  className={`h-11 px-4 rounded-full text-[15px] font-medium ${customUnit === u ? 'bg-primary/15 text-primary' : 'bg-white text-black/70'}`}>{t}</button>
              ))}
            </div>
          )}
          {err.startsWith('Nhập số') && <p role="alert" className="px-8 mt-2 text-[15px] text-red-600">{err}</p>}
          {(team || invite) && <Footnote>Ai có link này đều vào được team.</Footnote>}
          <div className="px-4 mt-3 flex gap-2">
            <button type="button" onClick={() => { setMaking(false); setErr(''); }} className="flex-1 h-11 rounded-full bg-white text-[17px] active:bg-black/5">Thôi</button>
            <button type="button" disabled={busy} onClick={create} className="flex-1 h-11 rounded-full bg-primary text-white text-[17px] font-semibold active:opacity-70 disabled:opacity-50">Tạo link</button>
          </div>
        </>
      ) : (
        <div className="px-4 mt-3">
          <button type="button" onClick={() => setMaking(true)} className="w-full h-11 rounded-2xl bg-white text-[17px] text-primary active:bg-black/5">+ Tạo link mới</button>
          <p className="px-4 mt-2 text-[13px] text-black/60">Mỗi nhóm chat một link để biết nhóm nào bấm nhiều, và hủy riêng khi lỡ gửi nhầm chỗ.</p>
        </div>
      )}

      {old.length > 0 && (
        <>
          <button type="button" onClick={() => setShowOld(!showOld)} aria-expanded={showOld}
            className="mt-5 mx-4 h-11 flex items-center gap-1 text-[15px] text-black/60 active:opacity-50">
            Đã hủy hoặc hết hạn ({old.length}) <IconChevron className={`w-4 h-4 transition-transform ${showOld ? 'rotate-90' : ''}`} />
          </button>
          {showOld && (
            <List strong inset dividers className="!mt-0">
              {old.map((l) => <ListItem key={l.id} strongTitle={false} title={<span className="text-black/60 line-through">{l.label}</span>}
                subtitle={<span className="text-black/60">{l.clicks} lượt mở · {l.revoked_at ? `hủy ${fmtDate(vnToday(new Date(l.revoked_at)))}` : `hết hạn ${fmtDeadline(l.expires_at!)}`}</span>} />)}
            </List>
          )}
        </>
      )}

      <Confirm opened={!!ask} onClose={() => setAsk(null)} danger
        title={`Hủy link “${ask?.label ?? ''}”?`}
        text={ask?.main
          ? 'Link cũ không mở được nữa. App tạo ngay link chính mới để bạn gửi lại. Danh sách đăng ký giữ nguyên.'
          : `Ai mở link này sẽ thấy link đã bị hủy${ask?.with_invite || team ? ' và không vào team qua link này được nữa' : ''}.`}
        confirmLabel="Hủy link" onConfirm={() => ask && revoke(ask)} />
    </>
  );
}

function Row({ label, meta, invite, fresh: isNew, onShare, onCopy, onRevoke, children }: {
  label: string; meta: string; invite?: boolean; fresh?: boolean; onShare: () => void; onCopy: () => void; onRevoke?: () => void; children?: React.ReactNode;
}) {
  return (
    <div className={`rounded-2xl bg-white p-3 ${isNew ? 'ring-2 ring-primary/40' : ''}`}>
      <div className="flex items-center gap-2 min-w-0">
        <p className="text-[17px] font-semibold truncate">{label}</p>
        {invite && <span className="shrink-0 h-6 px-2 rounded-full bg-primary/10 text-primary text-[13px] font-semibold grid place-items-center">Kèm mời vào team</span>}
      </div>
      {meta && <p className="text-[13px] text-black/60 tabular truncate">{meta}</p>}
      <div className="mt-2 flex gap-2">
        <button type="button" onClick={onShare} className="flex-1 h-11 rounded-full bg-primary text-white text-[15px] font-semibold active:opacity-70">Chia sẻ</button>
        <button type="button" onClick={onCopy} className="flex-1 h-11 rounded-full bg-primary/10 text-primary text-[15px] font-semibold active:opacity-60">Chép link</button>
        {onRevoke && <button type="button" onClick={onRevoke} className="h-11 px-4 rounded-full text-red-600 text-[15px] font-semibold active:bg-red-50">Hủy</button>}
      </div>
      {children}
    </div>
  );
}

// Day migration 0015 started keeping devices; opens before it only have the count.
const VIEWS_FROM = '04/12';

/** "Đã mở 12 lần trên 5 máy": which browsers opened the link and when, loaded each time it is opened. */
function Viewers({ link, open, onToggle }: { link: ShareLink; open: boolean; onToggle: () => void }) {
  const [v, setV] = useState<Awaited<ReturnType<typeof linkViewers>> | undefined>(undefined);
  const [all, setAll] = useState(false);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (!open) return;
    setV(undefined); setAll(false);
    linkViewers(link.id).then(setV);
  }, [open, link.id, tries]);
  const rows = v ? viewerRows(v.rows) : [];
  const others = rows.filter((r) => !r.me).length;
  const older = v ? v.clicks - v.rows.reduce((n, r) => n + r.opens, 0) : 0;
  // The host's own taps are not reach, so the header leaves them out.
  const mine = rows.filter((r) => r.me).reduce((n, r) => n + r.opens, 0);
  const id = `viewers-${link.id}`;
  return (
    <div className="mt-2 border-t border-black/10">
      <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={id}
        className="w-full h-11 flex items-center justify-between gap-2 text-[15px] active:opacity-60">
        <span className="tabular">Đã mở {open && v ? v.clicks - mine : link.clicks} lần{open && v && others ? ` trên ${others} máy` : ''}</span>
        <IconChevron className={`w-4 h-4 text-black/40 transition-transform motion-reduce:transition-none ${open ? '-rotate-90' : 'rotate-90'}`} />
      </button>
      {open && (
        <div id={id} className="rounded-xl bg-black/[0.03] px-3 py-1">
          {v === undefined ? <div className="py-3 text-center" role="status" aria-label="Đang tải"><Preloader /></div>
            : v === null ? (
              <div className="py-1 flex items-center justify-between gap-2">
                <p className="text-[15px] text-black/60">Chưa xem được máy nào đã mở.</p>
                <button type="button" onClick={() => setTries(tries + 1)} className="shrink-0 h-11 px-2 text-[15px] font-medium text-primary active:opacity-60">Thử lại</button>
              </div>
            )
            : (
              <>
                {rows.length > 0 && (
                  <ul className="divide-y divide-black/10">
                    {(all ? rows : rows.slice(0, 5)).map((r, i) => (
                      <li key={i} className="py-2 flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className={`text-[15px] truncate ${r.me ? 'text-black/60' : 'font-semibold'}`}>{r.me ? 'Bạn (không tính)' : r.name}</p>
                          <p className="text-[13px] text-black/60">
                            {r.label || 'Thiết bị khác'} · <span className="whitespace-nowrap">{r.opens} lần</span>{r.opens > 1 && <span className="whitespace-nowrap"> · từ <time dateTime={r.first_at}>{fmtSeen(r.first_at)}</time></span>}
                          </p>
                        </div>
                        <time dateTime={r.last_at} className="shrink-0 pt-0.5 text-[13px] text-black/60 tabular">{fmtSeen(r.last_at)}</time>
                      </li>
                    ))}
                  </ul>
                )}
                {!all && rows.length > 5 && (
                  <button type="button" onClick={() => setAll(true)} className="w-full h-11 text-left text-[15px] font-medium text-primary active:opacity-60">Xem thêm {rows.length - 5}</button>
                )}
                <p className="py-2 text-[13px] text-black/60">
                  {older > 0 && `${older} lượt mở trước ${VIEWS_FROM} không rõ máy nào. `}
                  {rows.length > 0 && 'Mỗi trình duyệt là 1 máy: mở bằng Zalo rồi Safari sẽ thành 2 dòng.'}
                </p>
              </>
            )}
        </div>
      )}
    </div>
  );
}

/** The share button's sheet for people who manage the links. */
export function ShareSheet({ opened, onClose, ...p }: Props & { opened: boolean; onClose: () => void }) {
  return (
    <AppSheet opened={opened} onClose={onClose} title="Link chia sẻ" cancelLabel="Đóng">
      {opened && <LinkManager {...p} />}
    </AppSheet>
  );
}
