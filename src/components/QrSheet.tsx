'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Button, Sheet } from 'konsta/react';
import { BANKS, asciiNote, vietqr } from '@/lib/vietqr';
import { fmt } from '@/lib/money';
import { useApp } from '@/lib/app-context';
import { SheetHeader } from './Sections';
import { IconCopy, IconDownload } from './Icons';

type Props = {
  opened: boolean;
  onClose: () => void;
  amount: number;
  note: string;
  bank: { bin: string | null; acc: string | null; holder: string | null; hostName: string };
  status?: 'none' | 'claimed' | 'confirmed';
  onClaim?: () => Promise<void> | void;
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

/** Label + value, with a copy button for things people paste into a bank app. */
function Row({ label, value, copy }: { label: string; value: string; copy?: string }) {
  const [done, setDone] = useState(false);
  const onCopy = async () => {
    try { await navigator.clipboard.writeText(copy!); setDone(true); setTimeout(() => setDone(false), 1500); } catch {}
  };
  return (
    <div className="flex items-center justify-between gap-3 min-h-11">
      <span className="text-black/50 shrink-0">{label}</span>
      <span className="flex items-center gap-2 min-w-0">
        <span className="truncate tabular">{value}</span>
        {copy && (
          <button type="button" onClick={onCopy} aria-label={`Chép ${label.toLowerCase()}`}
            className={`shrink-0 h-7 px-2 rounded-full text-[13px] font-semibold ${done ? 'bg-green-600/12 text-green-700' : 'bg-primary/12 text-primary'}`}>
            {done ? 'Đã chép' : <IconCopy className="w-4 h-4" />}
          </button>
        )}
      </span>
    </div>
  );
}

/** VietQR with amount and note prefilled, plus the "I've transferred" button. */
export default function QrSheet({ opened, onClose, amount, note, bank, status = 'none', onClaim }: Props) {
  const { user } = useApp();
  const [img, setImg] = useState('');
  const [busy, setBusy] = useState(false);
  const ok = !!bank.bin && !!bank.acc;

  useEffect(() => {
    if (opened && ok) QRCode.toDataURL(vietqr(bank.bin!, bank.acc!, amount, note), { width: 560, margin: 1 }).then(setImg);
  }, [opened, ok, bank.bin, bank.acc, amount, note]);

  return (
    <Sheet opened={opened} onBackdropClick={onClose} className="pb-safe w-full max-h-[90%] overflow-auto !bg-[#f2f2f7] rounded-t-[14px]">
      <SheetHeader title="Chuyển khoản" cancelLabel="Đóng" onCancel={onClose} />
      <div className="px-4 pb-6 text-center">
        <p className="mt-2 text-[15px] text-black/50">Chuyển cho {bank.hostName}</p>
        <p className="text-[34px] leading-tight font-bold tabular">{fmt(amount)}</p>
        {user?.is_anonymous && (
          <p className="mt-2 rounded-xl bg-amber-100 px-3 py-2 text-[13px] text-amber-800">Bản demo: đây là tài khoản thật để thử quét mã. Chuyển là mất tiền thật.</p>
        )}
        {ok ? (
          <>
            {img && <img src={img} alt="Mã VietQR" className="mx-auto mt-3 w-60 h-60 rounded-2xl bg-white p-3" />}
            {img && (
              <button type="button" onClick={() => saveImage(img)}
                className="mt-2 inline-flex items-center gap-1.5 h-9 px-4 rounded-full bg-primary/12 text-[15px] font-semibold text-primary">
                <IconDownload className="w-4 h-4" />Lưu ảnh QR
              </button>
            )}
            <div className="mt-3 rounded-xl bg-white px-4 text-left text-[15px] divide-y divide-black/8">
              <Row label="Ngân hàng" value={BANKS.find((b) => b[0] === bank.bin)?.[1] ?? ''} />
              <Row label="Số tài khoản" value={bank.acc!} copy={bank.acc!} />
              {bank.holder && <Row label="Chủ tài khoản" value={bank.holder} />}
              <Row label="Số tiền" value={fmt(amount)} copy={String(amount)} />
              <Row label="Nội dung" value={asciiNote(note)} copy={asciiNote(note)} />
            </div>
            <p className="mt-3 text-[13px] text-black/45">Trả bằng chính điện thoại này: lưu ảnh QR rồi mở app ngân hàng, chọn quét mã từ ảnh. Hoặc chép số tài khoản, số tiền, nội dung để dán vào.</p>
            {onClaim && status === 'none' && (
              <Button large rounded className="mt-4" disabled={busy} onClick={async () => { setBusy(true); await onClaim(); setBusy(false); }}>
                Tôi đã chuyển khoản
              </Button>
            )}
            {status === 'claimed' && <p className="mt-4 font-medium text-amber-600">Đã báo chuyển, chờ host xác nhận</p>}
            {status === 'confirmed' && <p className="mt-4 font-medium text-green-600">Host đã xác nhận</p>}
          </>
        ) : (
          <p className="mt-4 text-[15px] text-black/60">Host chưa nhập tài khoản ngân hàng nên chưa tạo được mã QR. Nhắn host nhé.</p>
        )}
      </div>
    </Sheet>
  );
}
