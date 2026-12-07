'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Block, Button, Chip, List, ListItem } from 'konsta/react';
import { BANKS, asciiNote, bankTag, vietqr } from '@/lib/vietqr';
import { fmt } from '@/lib/money';
import { useApp } from '@/lib/app-context';
import { AppSheet } from './Sections';
import { IconCopy, IconDownload } from './Icons';

type Props = {
  opened: boolean;
  onClose: () => void;
  amount: number;
  note: string;
  bank: { bin: string | null; acc: string | null; holder: string | null; hostName: string | null };
  status?: 'none' | 'claimed' | 'confirmed';
  onClaim?: () => Promise<void> | void;
  /** Button text for onClaim. The host showing the QR to a walk-in uses "Đã nhận tiền". */
  claimLabel?: string;
  /** Who pays, when it is not the person holding the phone. */
  payer?: string;
};

/** Save the QR to Photos: the share sheet on phones ("Lưu hình ảnh"), a normal download elsewhere. */
async function saveImage(dataUrl: string) {
  const file = new File([await (await fetch(dataUrl)).blob()], 'cl-qr.png', { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); } catch { /* user closed the sheet */ }
    return;
  }
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = 'cl-qr.png';
  a.click();
}

/** Label + value, with a copy button for things people paste into a bank app. Every row keeps the
 *  button's slot so the values line up. Long values wrap instead of being cut. */
function Row({ label, value, copy }: { label: string; value: string; copy?: string }) {
  const [done, setDone] = useState(false);
  const onCopy = async () => {
    try { await navigator.clipboard.writeText(copy!); setDone(true); setTimeout(() => setDone(false), 1500); } catch {}
  };
  return (
    <ListItem strongTitle={false} titleFontSizeIos="text-[15px]" titleFontSizeMaterial="text-[15px]" innerClassName="!py-1"
      titleWrapClassName="min-h-11 gap-3 [&>:last-child]:!shrink [&>:last-child]:min-w-0"
      title={<span className="text-black/60 whitespace-nowrap">{label}</span>}
      after={<>
        <span className="min-w-0 text-right text-black tabular break-words">{value}</span>
        <span className="w-11 shrink-0 flex justify-end">
          {copy && (
            <button type="button" onClick={onCopy} aria-label={`Chép ${label.toLowerCase()}`}
              className="w-11 h-11 -mr-2 grid place-items-center active:opacity-40">
              <Chip component="span" className="min-w-7 !px-1.5 text-[13px] font-semibold"
                colors={done ? { fillBgIos: 'bg-primary/12', fillTextIos: 'text-primary', fillBgMaterial: 'bg-primary/12', fillTextMaterial: 'text-primary' }
                  : { fillBgIos: 'bg-primary/12', fillTextIos: 'text-primary', fillBgMaterial: 'bg-primary/12', fillTextMaterial: 'text-primary' }}>
                {done ? 'Đã chép' : <IconCopy className="w-4 h-4" />}
              </Chip>
            </button>
          )}
        </span>
      </>} />
  );
}

/** VietQR with amount and note prefilled, plus the "I've transferred" button. */
export default function QrSheet({ opened, onClose, amount, note, bank, status = 'none', onClaim, claimLabel = 'Tôi đã chuyển khoản', payer }: Props) {
  const { user } = useApp();
  const [img, setImg] = useState('');
  const [busy, setBusy] = useState(false);
  const ok = !!bank.bin && !!bank.acc;

  useEffect(() => {
    if (opened && ok) QRCode.toDataURL(vietqr(bank.bin!, bank.acc!, amount, note), { width: 560, margin: 1 }).then(setImg);
  }, [opened, ok, bank.bin, bank.acc, amount, note]);

  return (
    <AppSheet opened={opened} onClose={onClose} title="Chuyển khoản" cancelLabel="Đóng">
      <div className="pb-2">
        <p className="mt-2 px-4 text-center text-[15px] text-black/60">{(() => {
          if (bank.hostName) return payer ? `${payer} chuyển cho ${bank.hostName}` : `Chuyển cho ${bank.hostName}`;
          const tag = bankTag(bank.bin, bank.acc) ?? 'tài khoản nhận';
          return payer ? `${payer} chuyển vào ${tag}` : `Chuyển vào ${tag}`;
        })()}</p>
        <p className="px-4 text-center text-[34px] leading-tight font-bold tabular">{fmt(amount)}</p>
        {user?.is_anonymous && (
          <Block strong inset colors={{ strongBgIos: 'bg-amber-100', strongBgMaterial: 'bg-amber-100' }} className="!mt-2 !mb-0 !py-2 text-[13px] text-amber-900">Bản demo: đây là tài khoản thật để thử quét mã. Chuyển là mất tiền thật.</Block>
        )}
        {ok ? (
          <>
            {/* Fixed square from the start, so nothing below jumps when the QR arrives. */}
            <div className="mx-auto mt-3 w-60 h-60 rounded-2xl bg-white p-3">
              {img && <img src={img} alt="Mã VietQR" className="w-full h-full" />}
            </div>
            <div className="text-center">
              <Button rounded tonal inline disabled={!img} onClick={() => saveImage(img)} className="mt-2 !h-11 px-5 gap-1.5 font-semibold">
                <IconDownload className="w-4 h-4" />Lưu ảnh QR
              </Button>
            </div>
            <List strong inset dividers className="!mt-3 !mb-0">
              <Row label="Ngân hàng" value={BANKS.find((b) => b[0] === bank.bin)?.[1] ?? ''} />
              <Row label="Số tài khoản" value={bank.acc!} copy={bank.acc!} />
              {bank.holder && <Row label="Chủ tài khoản" value={bank.holder} />}
              <Row label="Số tiền" value={fmt(amount)} copy={String(amount)} />
              <Row label="Nội dung" value={asciiNote(note)} copy={asciiNote(note)} />
            </List>
            <p className="mt-3 px-8 text-[13px] leading-snug text-black/60">Trả bằng chính điện thoại này: lưu ảnh QR rồi mở app ngân hàng, chọn quét mã từ ảnh. Hoặc chép số tài khoản, số tiền, nội dung để dán vào.</p>
            {onClaim && status === 'none' && (
              <Block className="!mt-4 !mb-0">
                <Button large rounded disabled={busy} onClick={async () => { setBusy(true); await onClaim(); setBusy(false); }}>
                  {claimLabel}
                </Button>
              </Block>
            )}
            {status === 'claimed' && <p className="mt-4 text-center font-medium text-amber-800">Đã báo chuyển, chờ host xác nhận</p>}
            {status === 'confirmed' && <p className="mt-4 text-center font-medium text-primary">Host đã xác nhận</p>}
          </>
        ) : (
          <p className="mt-4 px-4 text-center text-[15px] text-black/60">{bank.hostName ? `${bank.hostName} chưa` : 'Chưa'} nhập tài khoản ngân hàng nên chưa tạo được mã QR.</p>
        )}
      </div>
    </AppSheet>
  );
}
