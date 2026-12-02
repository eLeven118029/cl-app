'use client';

import { useState } from 'react';
import { Block, Button } from 'konsta/react';

/** Google blocks sign-in inside Zalo/Facebook browsers. Explain how to reopen in Safari/Chrome. */
export default function InAppBrowserNotice() {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      setCopied(true);
    } catch {
      prompt('Copy link này:', location.href);
    }
  };
  return (
    <Block strong inset className="space-y-3">
      <p className="font-semibold">Mở bằng Safari hoặc Chrome để đăng nhập</p>
      <p className="text-sm opacity-80">
        Google không cho đăng nhập trong trình duyệt của Zalo. Chạm vào dấu <b>⋯</b> ở góc trên, chọn
        <b> Mở bằng trình duyệt</b>. Hoặc copy link rồi dán vào Safari/Chrome.
      </p>
      <Button rounded outline onClick={copy}>{copied ? 'Đã copy link' : 'Copy link'}</Button>
    </Block>
  );
}
