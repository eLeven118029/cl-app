import { createClient } from '@supabase/supabase-js';
import { trackedFetch } from './busy';

// The anon key is public by design; data is protected by row level security in supabase/migrations.
export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  { auth: { flowType: 'pkce', persistSession: true, detectSessionInUrl: true }, global: { fetch: trackedFetch } },
);

/** Readable Vietnamese message for errors raised by our SQL functions. */
export function errorText(e: unknown): string {
  const m = (e as { message?: string })?.message ?? String(e);
  const map: Record<string, string> = {
    not_signed_in: 'Bạn cần đăng nhập trước.',
    invite_invalid: 'Link mời đã hết hạn hoặc đã được đổi. Nhắn host gửi link mới nhé.',
    forbidden: 'Bạn không có quyền làm việc này.',
    locked: 'Danh sách đã chốt, không đăng ký hay hủy được nữa.',
    name_required: 'Nhập tên của bạn.',
    name_taken: 'Tên này đã có trong danh sách. Thêm họ hoặc đặc điểm để phân biệt, VD: Tuấn Béo.',
    full_name_required: 'Nhập đầy đủ họ và tên, ví dụ Nguyễn Văn Tuấn.',
    not_found: 'Không tìm thấy buổi này.',
    poll_closed: 'Vote đã đóng, không chọn thêm được.',
    not_registered: 'Bạn chưa đăng ký buổi này trên máy này.',
  };
  const key = Object.keys(map).find((k) => m.includes(k));
  return key ? map[key] : 'Có lỗi xảy ra, thử lại sau nhé.';
}
