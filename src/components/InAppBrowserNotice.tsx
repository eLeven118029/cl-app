'use client';

import { useState } from 'react';
import { Block, Button } from 'konsta/react';

/** Google blocks sign-in inside Zalo/Facebook/Messenger browsers. Explain how to reopen in Safari/Chrome. */
export default function InAppBrowserNotice({ reason = 'đăng nhập' }: { reason?: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      setCopied(true);
    } catch {
      prompt('Chép link này:', location.href);
    }
  };
  return (
    <Block strong inset className="space-y-3">
      <p className="font-semibold">Mở bằng Safari hoặc Chrome để {reason}</p>
      <p className="text-[15px] text-black/60 dark:text-white/60">
        Google không cho đăng nhập trong trình duyệt của ứng dụng nhắn tin. Chạm vào dấu <b>⋯</b> ở góc trên, chọn
        <b> Mở bằng trình duyệt</b>. Hoặc chép link rồi dán vào Safari/Chrome.
      </p>
      <Button rounded outline onClick={copy}>{copied ? 'Đã chép link' : 'Chép link'}</Button>
    </Block>
  );
}
