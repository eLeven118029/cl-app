'use client';

import Link from 'next/link';
import { Block, Button, Navbar, Page } from 'konsta/react';
import { useApp } from '@/lib/app-context';

export default function NoTeam() {
  const { loadError, reload } = useApp();
  if (loadError) {
    return (
      <Page>
        <Navbar title="CL" />
        <Block className="text-center space-y-3 mt-10">
          <p className="text-lg font-semibold">Không tải được dữ liệu</p>
          <p className="text-black/60 dark:text-white/60">Kiểm tra mạng rồi thử lại. Nếu vẫn lỗi, nhắn người quản lý app.</p>
        </Block>
        <Block><Button large rounded onClick={reload}>Thử lại</Button></Block>
      </Page>
    );
  }
  return (
    <Page>
      <Navbar title="CL" />
      <Block className="text-center space-y-3 mt-10">
        <p className="text-lg font-semibold">Bạn chưa ở team nào</p>
        <p className="text-black/60 dark:text-white/60">Mở link mời bạn bè gửi trong nhóm chat để vào team, hoặc tự tạo team mới.</p>
      </Block>
      <Block><Button large rounded component={Link} href="/team/tao">Tạo team</Button></Block>
    </Page>
  );
}
