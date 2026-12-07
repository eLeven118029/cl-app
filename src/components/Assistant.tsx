'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Card, Link, Message, Messagebar, Messages, MessagesTitle, Preloader, ToolbarPane } from 'konsta/react';
import { useApp } from '@/lib/app-context';
import { supabase } from '@/lib/supabase';
import { shrink, toDataUrl } from '@/lib/image';
import { putDraft, type AiResult, type Nav } from '@/lib/ai';
import { AppSheet } from './Sections';
import { IconClose, IconPhoto, IconSend } from './Icons';

export type ChatMsg = { role: 'user' | 'assistant'; text: string; nav?: Nav; image?: string };

const EXAMPLES = ['Tháng này mình đánh mấy buổi?', 'Ai còn nợ tiền mình?', 'Tạo buổi tối thứ 5 tuần này', 'Tiền làm tròn thế nào?'];
// Konsta's received bubble (#e5e5ea) is made for a white page; the sheet is grey, so white bubbles.
const BUBBLES = { bubbleReceivedIos: 'bg-white dark:bg-ios-dark-surface-1', bubbleReceivedMaterial: 'bg-white dark:bg-md-dark-surface-2' };
const ICON = { toolbarTextIos: 'text-primary', toolbarTextMaterial: 'text-primary' };

/** Konsta's Messagebar does not pass these on to its textarea. */
const nameInput = (el: HTMLElement | null) => {
  const t = el?.querySelector('textarea');
  if (!t) return;
  t.setAttribute('aria-label', 'Nhắn trợ lý');
  t.enterKeyHint = 'send';
};

/** Chat with the assistant. It never saves: each answer can open a screen with the fields filled in. */
export default function Assistant({ opened, onClose, msgs, setMsgs }: {
  opened: boolean; onClose: () => void; msgs: ChatMsg[]; setMsgs: (m: ChatMsg[]) => void;
}) {
  const { team } = useApp();
  const router = useRouter();
  const [text, setText] = useState('');
  const [image, setImage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState<number | null>(null);
  const [slow, setSlow] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [msgs, busy, opened]);
  useEffect(() => { setSlow(false); if (!busy) return; const t = setTimeout(() => setSlow(true), 3000); return () => clearTimeout(t); }, [busy]);

  const send = async () => {
    const t = text.trim() || (image ? 'Nhập bảng giá sân trong ảnh này' : '');
    if (!t || busy) return;
    const next: ChatMsg[] = [...msgs, { role: 'user', text: t, image: image ?? undefined }];
    setMsgs(next); setText(''); setImage(null); setBusy(true);
    let r: AiResult;
    try {
      const token = (await supabase.auth.getSession()).data.session?.access_token;
      const res = await fetch('/api/ai', {
        method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({ teamId: team?.id ?? null, image, messages: next.map(({ role, text: x }) => ({ role, text: x })) }),
      });
      r = await res.json();
    } catch {
      r = { reply: 'Không kết nối được, thử lại nhé.' };
    }
    if (typeof r.left === 'number') setLeft(r.left);
    setMsgs([...next, { role: 'assistant', text: r.reply, nav: r.nav }]);
    setBusy(false);
  };

  const go = (nav: Nav) => {
    if (nav.draft) putDraft(nav.draft);
    onClose();
    router.push(nav.url);
  };

  const pick = async (f?: File) => {
    if (!f) return;
    setImage(await toDataUrl(await shrink(f, 1280)));
  };

  return (
    <AppSheet opened={opened} onClose={onClose} title="Trợ lý" cancelLabel="Đóng" className="h-[88%]">
      <div className="flex flex-col min-h-[calc(100%-61px)]">
        <div className="flex-1 flex flex-col pt-2 pb-3">
          {!msgs.length && (
            <div className="mt-auto px-4 pt-4">
              <p className="text-[17px] font-semibold">Bạn cần gì?</p>
              <p className="mt-1 text-[15px] text-black/60 dark:text-white/60">Hỏi về buổi chơi, tiền, thành viên, hoặc nhờ điền sẵn.</p>
              <div className="mt-4 flex flex-wrap gap-2">
                {EXAMPLES.map((e) => <Button key={e} tonal rounded inline className="!h-11 px-3.5" onClick={() => setText(e)}>{e}</Button>)}
              </div>
            </div>
          )}
          <Messages className="!mb-0">
            {msgs.map((m, i) => m.role === 'user' ? (
              <Message key={i} type="sent" className="whitespace-pre-wrap" text={<>
                {m.image && <img src={m.image} alt="Ảnh đã gửi" className="my-1 rounded-xl" />}
                {m.text}
              </>} />
            ) : [
              <Message key={i} type="received" colors={BUBBLES} className="!max-w-[85%] whitespace-pre-wrap" text={m.text} />,
              m.nav && !m.nav.summary.length && (
                <Button key={`${i}n`} large rounded tonal inline className="self-start mb-2 px-4" onClick={() => go(m.nav!)}>{m.nav.label.replace(/^Mở /, 'Xem ')} ›</Button>
              ),
              m.nav && m.nav.summary.length > 0 && (
                <Card key={`${i}n`} className="!m-0 !mb-2 w-[85%]" contentWrapPadding="px-4 pt-4"
                  footer={<Button large rounded onClick={() => go(m.nav!)}>{m.nav.label} →</Button>}>
                  {m.nav.summary.map((s, j) => <p key={j} className={`text-[15px] ${j ? 'text-black/60 dark:text-white/60' : 'font-semibold'}`}>{s}</p>)}
                </Card>
              ),
            ])}
            {busy && (
              <Message type="received" colors={BUBBLES} aria-live="polite"
                text={<span className="inline-flex items-center gap-2 text-[15px] text-black/60 dark:text-white/60"><Preloader className="!w-5 !h-5" />{slow ? 'Đang xem dữ liệu team…' : 'Đang nghĩ…'}</span>} />
            )}
            {left !== null && left <= 5 && !busy && (
              <MessagesTitle className="!text-[13px] !text-black/60 dark:text-white/60">{left ? `Còn ${left} lượt hôm nay` : 'Hết lượt hôm nay, mai hỏi tiếp nhé.'}</MessagesTitle>
            )}
          </Messages>
        </div>

        {/* Konsta's Messagebar is fixed to the window; here it sticks to the sheet's bottom instead.
            The sheet already pads for the home indicator, so the bar drops its own safe-area padding. */}
        <div className="sticky bottom-0 z-20">
          {image && (
            <div className="px-4 pt-2 bg-ios-light-surface dark:bg-ios-dark-surface">
              <div className="relative inline-block">
                <img src={image} alt="Ảnh sẽ gửi" className="h-20 rounded-xl" />
                {/* 28px circle; the ::before ring makes the tap area 44px. */}
                <Button small rounded inline aria-label="Bỏ ảnh" onClick={() => setImage(null)} colors={{ fillBgIos: 'bg-black/70 active:bg-black', fillBgMaterial: 'bg-black/70 active:bg-black' }}
                  className="!absolute -top-2 -right-2 !w-7 !px-0 !overflow-visible before:absolute before:-inset-2 before:content-['']"><IconClose className="w-4 h-4" /></Button>
              </div>
            </div>
          )}
          <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
          <Messagebar ref={nameInput} className="!relative no-safe-areas-bottom" placeholder="Hỏi hoặc nhờ mình…" value={text} disabled={left === 0}
            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && (e.target as HTMLElement).tagName === 'TEXTAREA') { e.preventDefault(); send(); } }}
            left={<ToolbarPane><Link iconOnly component="button" type="button" colors={ICON} aria-label="Gửi ảnh" onClick={() => file.current?.click()}><IconPhoto /></Link></ToolbarPane>}
            right={<ToolbarPane><Link iconOnly component="button" type="button" colors={ICON} aria-label="Gửi" className="disabled:opacity-30"
              linkProps={{ disabled: busy || left === 0 || (!text.trim() && !image) }} onClick={send}><IconSend className="w-8 h-8" /></Link></ToolbarPane>} />
        </div>
        <div ref={end} />
      </div>
    </AppSheet>
  );
}
