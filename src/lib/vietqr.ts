// VietQR (NAPAS EMVCo) payload builder. Encode the returned string as a QR code.

export const BANKS: [bin: string, name: string][] = [
  ['970436', 'Vietcombank'], ['970407', 'Techcombank'], ['970422', 'MB Bank'], ['970418', 'BIDV'],
  ['970415', 'VietinBank'], ['970405', 'Agribank'], ['970416', 'ACB'], ['970423', 'TPBank'],
  ['970432', 'VPBank'], ['970403', 'Sacombank'], ['970441', 'VIB'], ['970448', 'OCB'],
  ['970443', 'SHB'], ['970426', 'MSB'], ['970454', 'Viet Capital'], ['970437', 'HDBank'],
];

const BANK_SHORTS: Record<string, string> = {
  '970436': 'VCB', '970407': 'TCB', '970422': 'MB', '970418': 'BIDV',
  '970415': 'Vietin', '970405': 'Agri', '970416': 'ACB', '970423': 'TPB',
  '970432': 'VPB', '970403': 'STB', '970441': 'VIB', '970448': 'OCB',
  '970443': 'SHB', '970426': 'MSB', '970454': 'BVBank', '970437': 'HDB',
};

/** Six most common banks shown as 1-tap chips in the bank picker. */
export const POPULAR_BANK_BINS = ['970422', '970436', '970407', '970416', '970418', '970432'];

export function bankShort(bin: string | null | undefined): string {
  if (!bin) return '';
  return BANK_SHORTS[bin] ?? BANKS.find((b) => b[0] === bin)?.[1] ?? '';
}

/** Compact bank summary for 390px rows, e.g. "MB ···4321". */
export function bankTag(bin: string | null | undefined, acc: string | null | undefined): string | null {
  if (!bin || !acc) return null;
  const s = bankShort(bin);
  const last4 = acc.slice(-4);
  return s ? `${s} ···${last4}` : `···${last4}`;
}

export function crc16(s: string) {
  let c = 0xffff;
  for (let i = 0; i < s.length; i++) {
    c ^= s.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff;
  }
  return c.toString(16).toUpperCase().padStart(4, '0');
}

const tlv = (id: string, v: string) => id + String(v.length).padStart(2, '0') + v;

/** Bank apps only accept plain ASCII in the transfer note. */
export const asciiNote = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .replace(/[^A-Za-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 50);

export function vietqr(bin: string, account: string, amount: number, note: string) {
  const merchant = tlv('00', 'A000000727') + tlv('01', tlv('00', bin) + tlv('01', account)) + tlv('02', 'QRIBFTTA');
  const p = tlv('00', '01') + tlv('01', '12') + tlv('38', merchant) + tlv('53', '704')
    + (amount > 0 ? tlv('54', String(Math.round(amount))) : '') + tlv('58', 'VN')
    + tlv('62', tlv('08', asciiNote(note))) + '6304';
  return p + crc16(p);
}
