'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Button, Sheet } from 'konsta/react';
import { BANKS, asciiNote, vietqr } from '@/lib/vietqr';
import { fmt } from '@/lib/money';
import { useApp } from '@/lib/app-context';
import { SheetHeader } from './Sections';

type Props = {
  opened: boolean;
  onClose: () => void;
  amount: number;
  note: string;
  bank: { bin: string | null; acc: string | null; holder: string | null; hostName: string };
  status?: 'none' | 'claimed' | 'confirmed';
  onClaim?: () => Promise<void> | void;
};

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
            <div className="mt-3 rounded-xl bg-white px-4 py-3 text-left text-[15px] space-y-1">
              <p className="flex justify-between gap-3"><span className="text-black/50">Ngân hàng</span><span>{BANKS.find((b) => b[0] === bank.bin)?.[1]}</span></p>
              <p className="flex justify-between gap-3"><span className="text-black/50">Số tài khoản</span><span className="tabular">{bank.acc}</span></p>
              {bank.holder && <p className="flex justify-between gap-3"><span className="text-black/50">Chủ tài khoản</span><span>{bank.holder}</span></p>}
              <p className="flex justify-between gap-3"><span className="text-black/50">Nội dung</span><span>{asciiNote(note)}</span></p>
            </div>
            <p className="mt-3 text-[13px] text-black/45">Mở app ngân hàng, quét mã hoặc chụp màn hình rồi chọn ảnh để quét.</p>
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
