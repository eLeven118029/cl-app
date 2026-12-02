'use client';

import Link from 'next/link';
import { Block, Button, Navbar, Page } from 'konsta/react';

export default function NoTeam() {
  return (
    <Page>
      <Navbar title="CL" />
      <Block className="text-center space-y-3 mt-10">
        <p className="text-lg font-semibold">Bạn chưa ở team nào</p>
        <p className="opacity-70">Mở link mời mà bạn bè gửi qua Zalo để vào team, hoặc tự tạo team mới.</p>
      </Block>
      <Block><Button large rounded component={Link} href="/team/tao">Tạo team</Button></Block>
    </Page>
  );
}
