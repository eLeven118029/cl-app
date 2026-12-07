'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { List, ListItem, Navbar, Page, Toggle } from 'konsta/react';
import { useApp } from '@/lib/app-context';
import { supabase } from '@/lib/supabase';
import { useThemeMode } from '@/components/KonstaRoot';
import { BackButton } from '@/components/Glass';
import { Confirm, DangerRow, SectionTitle } from '@/components/Sections';
import NavListItem from '@/components/NavListItem';
import { AppSection } from '@/components/Push';

export default function Settings() {
  const router = useRouter();
  const { user } = useApp();
  const { dark, setDark } = useThemeMode();
  const [confirmOut, setConfirmOut] = useState(false);
  const demo = !!user?.is_anonymous;

  return (
    <Page className="pb-12">
      <Navbar title="Cài đặt" left={<BackButton onClick={() => router.back()} />} />

      <SectionTitle>Giao diện</SectionTitle>
      <List strong inset dividers className="!mt-0">
        <ListItem label title="Chế độ tối"
          after={<Toggle checked={dark} onChange={() => setDark(!dark)} />} />
      </List>

      <AppSection />

      <SectionTitle>Thông tin</SectionTitle>
      <List strong inset dividers className="!mt-0">
        <NavListItem href="/chinh-sach" title="Chính sách riêng tư" strongTitle={false} />
      </List>

      <div className="mt-6">
        <DangerRow onClick={() => setConfirmOut(true)}>{demo ? 'Thoát bản demo' : 'Đăng xuất'}</DangerRow>
      </div>

      <p className="mt-6 text-center text-[13px] text-black/60 dark:text-white/60 tabular">
        Phiên bản {process.env.NEXT_PUBLIC_BUILD_SHA} · Cập nhật {new Date(process.env.NEXT_PUBLIC_BUILD_TIME!).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' })}
      </p>

      <Confirm
        opened={confirmOut}
        title={demo ? 'Thoát bản demo?' : 'Đăng xuất?'}
        text={demo ? 'Dữ liệu mẫu của phiên demo này sẽ không còn truy cập được.' : 'Bạn sẽ cần đăng nhập lại bằng Google để tiếp tục dùng CL.'}
        confirmLabel={demo ? 'Thoát' : 'Đăng xuất'}
        danger
        onClose={() => setConfirmOut(false)}
        onConfirm={() => { supabase.auth.signOut(); }}
      />
    </Page>
  );
}
