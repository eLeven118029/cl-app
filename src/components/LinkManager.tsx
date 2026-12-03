'use client';

import { useCallback, useEffect, useState } from 'react';
import { List, ListInput, ListItem, Preloader, Toggle } from 'konsta/react';
import { supabase, errorText } from '@/lib/supabase';
import { COPIED_MSG, copyText, fresh, shareLink } from '@/lib/share';
import { listLinks, linkUrl, type LinkKind, type ShareLink } from '@/lib/links';
import { fmtDate } from '@/lib/format';
import { vnToday } from '@/lib/play';
import { AppSheet, Confirm, Footnote, SectionTitle } from './Sections';
import { IconChevron } from './Icons';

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
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [newId, setNewId] = useState('');
  const [ask, setAsk] = useState<ShareLink | null>(null);
  const [showOld, setShowOld] = useState(false);
  const team = kind === 'moi';

  const load = useCallback(async () => {
    let l = await listLinks(kind, target);
    // A team always has an invite link to hand out, as before.
    if (l && team && !l.some((x) => !x.revoked_at)) {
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
    setBusy(true);
    const { data, error } = await supabase.rpc('link_create', { p_kind: kind, p_target: target, p_label: label.trim(), p_invite: team || invite });
    setBusy(false);
    if (error) return setErr(errorText(error));
    const l = await listLinks(kind, target);
    setLinks(l);
    setNewId(l?.find((x) => x.token === data)?.id ?? '');
    setMsg(`Đã tạo link “${label.trim()}”. Bấm Chia sẻ để gửi vào nhóm.`);
    setMaking(false); setLabel(''); setInvite(false); setErr('');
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

  const live = links.filter((l) => !l.revoked_at).sort((a, b) => Number(b.main) - Number(a.main) || b.created_at.localeCompare(a.created_at));
  const old = links.filter((l) => l.revoked_at);
  const meta = (l: ShareLink) => [`${l.clicks} lượt mở`, `tạo ${fmtDate(vnToday(new Date(l.created_at)))}`, l.profiles?.display_name].filter(Boolean).join(' · ');

  return (
    <>
      {msg && <p role="status" className="mx-4 mt-3 rounded-xl bg-primary/10 px-4 py-2 text-[15px]">{msg}</p>}
      <SectionTitle>Đang dùng</SectionTitle>
      <div className="px-4 space-y-2">
        {live.map((l) => (
          <Row key={l.id} label={l.label} meta={meta(l)} invite={!team && l.with_invite} fresh={l.id === newId}
            onShare={() => share(l)} onCopy={() => copy(l)} onRevoke={() => setAsk(l)} />
        ))}
      </div>

      {making ? (
        <>
          <SectionTitle>Link mới</SectionTitle>
          <List strong inset className="!mt-0">
            <ListInput label="Tên link" placeholder="VD: Nhóm Zalo CL, Gửi anh Tuấn" value={label} error={err}
              onChange={(e) => { setLabel(e.target.value); setErr(''); }} />
            {!team && canInvite && <ListItem title="Kèm mời vào team" after={<Toggle checked={invite} onChange={() => setInvite(!invite)} />} />}
          </List>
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
            Đã hủy ({old.length}) <IconChevron className={`w-4 h-4 transition-transform ${showOld ? 'rotate-90' : ''}`} />
          </button>
          {showOld && (
            <List strong inset dividers className="!mt-0">
              {old.map((l) => <ListItem key={l.id} strongTitle={false} title={<span className="text-black/60 line-through">{l.label}</span>}
                subtitle={<span className="text-black/60">{l.clicks} lượt mở · hủy {fmtDate(vnToday(new Date(l.revoked_at!)))}</span>} />)}
            </List>
          )}
        </>
      )}

      <Confirm opened={!!ask} onClose={() => setAsk(null)} danger
        title={`Hủy link “${ask?.label ?? ''}”?`}
        text={ask?.main
          ? 'Link cũ không mở được nữa. App tạo ngay link chính mới để bạn gửi lại. Danh sách đăng ký giữ nguyên.'
          : `Ai mở link này sẽ thấy link đã bị hủy${ask?.with_invite || team ? ' và không vào team qua link này được nữa' : ''}.`}
        confirmLabel={ask?.main ? 'Hủy và tạo mới' : 'Hủy link'} onConfirm={() => ask && revoke(ask)} />
    </>
  );
}

function Row({ label, meta, invite, fresh: isNew, onShare, onCopy, onRevoke }: {
  label: string; meta: string; invite?: boolean; fresh?: boolean; onShare: () => void; onCopy: () => void; onRevoke?: () => void;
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
