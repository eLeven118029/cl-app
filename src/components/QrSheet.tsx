'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Block, BlockTitle, Button, Sheet } from 'konsta/react';
import { BANKS, asciiNote, vietqr } from '@/lib/vietqr';
import { fmt } from '@/lib/money';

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
  const [img, setImg] = useState('');
  const [busy, setBusy] = useState(false);
  const ok = !!bank.bin && !!bank.acc;

  useEffect(() => {
    if (opened && ok) QRCode.toDataURL(vietqr(bank.bin!, bank.acc!, amount, note), { width: 560, margin: 1 }).then(setImg);
  }, [opened, ok, bank.bin, bank.acc, amount, note]);

  return (
    <Sheet opened={opened} onBackdropClick={onClose} className="pb-safe w-full">
      <BlockTitle>Chuyển {fmt(amount)} cho {bank.hostName}</BlockTitle>
      {ok ? (
        <Block className="space-y-3 text-center">
          {img && <img src={img} alt="Mã VietQR" className="mx-auto w-64 h-64 rounded-xl bg-white p-2" />}
          <p className="text-sm opacity-70">
            {BANKS.find((b) => b[0] === bank.bin)?.[1]} · {bank.acc}{bank.holder ? ` · ${bank.holder}` : ''}
            <br />Nội dung: {asciiNote(note)}
          </p>
          <p className="text-sm opacity-70">Mở app ngân hàng, quét mã hoặc chụp màn hình rồi chọn ảnh để quét.</p>
          {onClaim && status === 'none' && (
            <Button large rounded disabled={busy} onClick={async () => { setBusy(true); await onClaim(); setBusy(false); }}>
              Tôi đã chuyển khoản
            </Button>
          )}
          {status === 'claimed' && <p className="font-medium text-amber-600">Đã báo chuyển, chờ host xác nhận</p>}
          {status === 'confirmed' && <p className="font-medium text-green-600">Host đã xác nhận</p>}
        </Block>
      ) : (
        <Block><p>Host chưa nhập tài khoản ngân hàng nên chưa tạo được mã QR. Nhắn host nhé.</p></Block>
      )}
      <Block><Button clear onClick={onClose}>Đóng</Button></Block>
    </Sheet>
  );
}
