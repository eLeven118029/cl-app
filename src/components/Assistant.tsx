'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Preloader } from 'konsta/react';
import { useApp } from '@/lib/app-context';
import { supabase } from '@/lib/supabase';
import { shrink } from '@/lib/image';
import { putDraft, type AiResult, type Nav } from '@/lib/ai';
import { AppSheet } from './Sections';
import { IconArrowUp, IconClose, IconPhoto } from './Icons';

export type ChatMsg = { role: 'user' | 'assistant'; text: string; nav?: Nav; image?: string };

const EXAMPLES = ['Tháng này mình đánh mấy buổi?', 'Ai còn nợ tiền mình?', 'Tạo buổi tối thứ 5 tuần này', 'Tiền làm tròn thế nào?'];
const toDataUrl = (b: Blob) => new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.readAsDataURL(b); });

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
        <div className="flex-1 flex flex-col px-4 pt-2 pb-3 space-y-3">
          {!msgs.length && (
            <div className="mt-auto pt-4">
              <p className="text-[17px] font-semibold">Bạn cần gì?</p>
              <p className="mt-1 text-[15px] text-black/60">Hỏi mình về buổi chơi, tiền, thành viên, cách app chia tiền. Hoặc nhờ mình điền sẵn, bạn kiểm tra rồi tự lưu.</p>
              <div className="mt-4 flex flex-wrap gap-2">
                {EXAMPLES.map((e) => (
                  <button key={e} type="button" onClick={() => setText(e)} className="min-h-11 px-3.5 rounded-full bg-white text-[15px] text-left active:opacity-60">{e}</button>
                ))}
              </div>
            </div>
          )}
          {msgs.map((m, i) => m.role === 'user' ? (
            <div key={i} className="flex flex-col items-end gap-1">
              {m.image && <img src={m.image} alt="Ảnh đã gửi" className="max-w-[60%] rounded-2xl" />}
              <p className="max-w-[85%] rounded-[20px] bg-primary text-white px-3.5 py-2 text-[17px] whitespace-pre-wrap break-words">{m.text}</p>
            </div>
          ) : (
            <div key={i} className="max-w-[90%] space-y-2">
              <p className="inline-block rounded-[20px] bg-white px-3.5 py-2 text-[17px] leading-[1.45] whitespace-pre-wrap break-words">{m.text}</p>
              {m.nav && !m.nav.summary.length && (
                <button type="button" onClick={() => go(m.nav!)}
                  className="inline-flex items-center h-11 px-4 rounded-full bg-primary/10 text-primary text-[15px] font-semibold active:opacity-60">{m.nav.label.replace(/^Mở /, 'Xem ')} ›</button>
              )}
              {m.nav && m.nav.summary.length > 0 && (
                <div className="rounded-2xl bg-white p-3.5">
                  {m.nav.summary.map((s, j) => <p key={j} className={`text-[15px] ${j ? 'text-black/60' : 'font-semibold'}`}>{s}</p>)}
                  <button type="button" onClick={() => go(m.nav!)}
                    className={`mt-3 w-full h-11 rounded-full bg-primary text-white text-[17px] font-semibold active:opacity-70`}>{m.nav.label} →</button>
                </div>
              )}
            </div>
          ))}
          {busy && <div aria-live="polite" className="inline-flex self-start items-center gap-2 rounded-[20px] bg-white px-3.5 py-2 text-[15px] text-black/60"><Preloader className="!w-5 !h-5" /> {slow ? 'Đang xem dữ liệu team…' : 'Đang nghĩ…'}</div>}
          <div ref={end} />
        </div>

        <div className="sticky bottom-0 z-20 bg-[#f2f2f7]/90 backdrop-blur-xl px-3 pt-2 pb-3">
          {left !== null && left <= 5 && !busy && <p className="pb-2 text-center text-[13px] text-black/60">{left ? `Còn ${left} lượt hôm nay` : 'Hết lượt hôm nay, mai hỏi tiếp nhé.'}</p>}
          {image && (
            <div className="relative mb-2 inline-block">
              <img src={image} alt="Ảnh sẽ gửi" className="h-20 rounded-xl" />
              <button type="button" aria-label="Bỏ ảnh" onClick={() => setImage(null)} className="absolute -top-2 -right-2 w-7 h-7 rounded-full bg-black/70 text-white grid place-items-center"><IconClose className="w-4 h-4" /></button>
            </div>
          )}
          <div className="flex items-end gap-2">
            <button type="button" aria-label="Gửi ảnh" onClick={() => file.current?.click()} className="w-11 h-11 shrink-0 grid place-items-center rounded-full bg-white text-black/70 active:opacity-60"><IconPhoto className="w-6 h-6" /></button>
            <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
            <textarea rows={1} value={text} placeholder="Hỏi hoặc nhờ mình…" aria-label="Nhắn trợ lý" enterKeyHint="send" disabled={left === 0}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
              className="flex-1 min-h-11 max-h-32 resize-none rounded-[22px] bg-white px-4 py-2.5 text-[17px] outline-none field-sizing-content" />
            <button type="button" aria-label="Gửi" disabled={busy || left === 0 || (!text.trim() && !image)} onClick={send}
              className="w-11 h-11 shrink-0 grid place-items-center rounded-full bg-primary text-white disabled:opacity-30 active:opacity-70"><IconArrowUp className="w-6 h-6" /></button>
          </div>
        </div>
      </div>
    </AppSheet>
  );
}
