import Link from 'next/link';

export const metadata = { title: 'Chính sách riêng tư · CL' };

export default function Privacy() {
  return (
    <main className="h-full overflow-y-auto max-w-xl mx-auto p-6 space-y-4 text-[15px] leading-relaxed text-black dark:text-white/92">
      <h1 className="text-2xl font-bold">Chính sách riêng tư</h1>
      <p>CL là app nội bộ giúp các nhóm bạn tổ chức buổi cầu lông và chia tiền sân, tiền cầu.</p>
      <h2 className="font-semibold">Thông tin app lưu</h2>
      <ul className="list-disc pl-5 space-y-1">
        <li>Từ tài khoản Google: tên, email, ảnh đại diện. Chỉ để hiện tên bạn trong team.</li>
        <li>Thông tin bạn tự nhập: tên team, sân, loại cầu, đăng ký buổi chơi, các khoản đã trả.</li>
        <li>Tài khoản ngân hàng bạn nhập để nhận tiền khi làm host. Chỉ người cùng team và khách của buổi bạn host thấy để quét mã QR.</li>
        <li>Khách không đăng nhập: họ tên tự nhập và loại thiết bị (ví dụ iPhone) để phân biệt người trùng tên.</li>
      </ul>
      <h2 className="font-semibold">Không làm</h2>
      <p>Không bán, không chia sẻ dữ liệu cho bên thứ ba, không quảng cáo. Dữ liệu chỉ người trong team xem được.</p>
      <h2 className="font-semibold">Xóa dữ liệu</h2>
      <p>Nhắn quản trị team để xóa bạn khỏi team, hoặc liên hệ người quản lý app để xóa tài khoản.</p>
      <p><Link href="/" className="text-primary">Về trang chính</Link></p>
    </main>
  );
}
