import { fmt } from './money';

/** Human text for audit_log rows. */
export function describe(action: string, d: Record<string, unknown> | null): string {
  const v = (k: string) => (d?.[k] ?? '') as string;
  const money = (k: string) => fmt(Number(d?.[k] ?? 0));
  const map: Record<string, string> = {
    session_create: `Tạo buổi ${v('title')}`,
    session_edit: `Sửa thông tin buổi ${v('title')}`,
    bank_change: `Đổi tài khoản nhận tiền sang ${v('to')}`,
    register: 'Đăng ký',
    cancel: 'Hủy đăng ký',
    guest_register: 'Khách đăng ký',
    guest_cancel: 'Khách hủy đăng ký',
    lock: 'Chốt danh sách',
    reopen_signup: 'Mở lại đăng ký',
    reopen_session: 'Mở lại buổi để sửa',
    cancel_session: 'Hủy buổi',
    add_person: `Thêm ${v('name')}`,
    remove_person: `Xóa ${v('name')} khỏi danh sách`,
    rename: `Đổi tên ${v('from')} thành ${v('to')}`,
    vote_join: `${v('name')} vào danh sách (vote ngày này)`,
    vote_leave: `${v('name')} rời danh sách (bỏ vote)`,
    courts_update: `Cập nhật sân, tổng ${money('total')}`,
    session_close: d?.per_person == null ? `Tính tiền: ${v('people')} người, sân ${money('court')}, có người bao` : `Tính tiền: ${v('people')} người, ${money('per_person')}/người`,
    claim_paid: `Báo đã chuyển ${money('amount')}`,
    confirm_paid: `Xác nhận ${v('name')} đã trả ${money('amount')}`,
    reject_claim: `Chưa nhận tiền của ${v('name')}`,
    cash_received: `Nhận tiền mặt của ${v('name')} ${money('amount')}`,
    merge_guest: `Gắn khách ${v('from')} với thành viên ${v('to')}`,
    cash_partial: `Nhận tiền mặt của ${v('name')} ${money('amount')} (một phần)`,
    refunded: `Trả lại ${v('name')} ${money('amount')}`,
  };
  return map[action] ?? action;
}
