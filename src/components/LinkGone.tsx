'use client';

import Link from 'next/link';
import { Button } from 'konsta/react';
import { IconLinkOff } from './Icons';

/** Full screen for a link that was revoked, or a page that does not exist. */
export default function LinkGone({ revoked, expired }: { revoked?: boolean; expired?: boolean }) {
  return (
    <div className="h-full min-h-dvh flex flex-col items-center justify-center gap-2 bg-[#f2f2f7] px-8 text-center">
      <div className="mb-2 w-16 h-16 rounded-full bg-black/[0.06] grid place-items-center text-black/60 dark:text-white/60"><IconLinkOff className="w-8 h-8" /></div>
      <h1 className="text-[22px] font-bold">{expired ? 'Link này đã hết hạn' : revoked ? 'Link này đã bị hủy' : 'Không tìm thấy trang'}</h1>
      <p className="text-[15px] text-black/60 dark:text-white/60">{expired ? 'Link này chỉ dùng được trong thời hạn người gửi đặt. Nhắn họ xin link mới nhé.' : revoked ? 'Người gửi đã hủy link này. Nhắn họ xin link mới nhé.' : 'Link có thể bị gõ sai hoặc đã bị xóa.'}</p>
      {/* A guest from a chat app has no account: "open CL" would only lead to a sign-in wall. */}
      {!revoked && !expired && <Button large rounded inline component={Link} href="/" className="mt-4 !px-6">Về trang chủ CL</Button>}
    </div>
  );
}
