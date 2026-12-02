# Cơ chế app CL

Bản chốt ngày 02/12/2026. Bản đầu chỉ gồm phần lõi.

## 1. Tài khoản
- Thành viên đăng nhập **bằng Google**, chỉ cần một lần.
- Phải đăng nhập mới vào được team và xem các buổi của team.
- **Khách vãng lai** không cần đăng nhập. Khách mở link của một buổi, gõ tên để đăng ký, và chỉ thấy đúng buổi đó.

## 2. Team
- Ai cũng **tạo được team**, người tạo là quản trị. Một người có thể ở nhiều team và chọn team đang xem ở đầu app.
- **Vào team:** mở link mời, đăng nhập Google là vào ngay, không cần chờ duyệt.
- **Link mời có thời hạn:**
  - Chọn nhanh 1 ngày, 7 ngày (mặc định), 30 ngày, không hết hạn, hoặc tự nhập số phút, số giờ.
  - Quản trị và host đều tạo được link mới. Link cũ hết hiệu lực khi đổi link.
- Quản trị **xóa được thành viên**.

## 3. Vai trò

| Vai trò | Làm được gì |
|---|---|
| **Quản trị** | Mọi việc của host. Cấp hoặc gỡ quyền host và quản trị. Sửa mục "Sân và cầu". Xóa thành viên. **Đổi biệt danh** của mọi người trong team và trong từng buổi đánh |
| **Host** (do quản trị cấp quyền) | Tạo buổi, khóa danh sách, thêm người vãng lai, chốt buổi, nhận tiền vào QR của mình. Sửa giá **chỉ cho buổi mình chốt**. Tạo link mời |
| **Co-host** (host chọn từ thành viên team, cho một buổi) | Như host của buổi đó, trừ xóa buổi. Tiền vẫn chuyển vào QR của host |
| **Thành viên** | Đăng ký hoặc hủy trước khi khóa danh sách. Trả tiền, bấm "Tôi đã chuyển". Xem lịch sử và nợ của mình |
| **Khách** | Đăng ký một buổi qua link bằng cách gõ tên. Xem số tiền và mã QR của buổi đó. Gồm cả người có tài khoản nhưng không thuộc team |

**Biệt danh:**
- Biệt danh **trong team**, ví dụ "Nguyễn Văn Hùng" thành "Hùng C3", dùng trong mọi buổi của team.
- Tên **trong một buổi**, ví dụ tên khách gõ là "a" thành "Tuấn bạn Hùng".
- Biệt danh chỉ có tác dụng trong team đó.

## 4. Mục "Sân và cầu" của team
Mọi thành viên xem được, chỉ quản trị sửa.
- **Địa điểm:**
  - Tên, địa chỉ, nút **chỉ đường Google Maps**.
  - **Bảng giá theo khung giờ**, ví dụ 05:00–16:00 là 60k/giờ, 16:00–22:00 là 100k/giờ. Cuối tuần dùng cùng bảng giá này.
- **Loại cầu:** tên, **ảnh lốc cầu** để mọi người dễ phân biệt, giá một lốc hiện tại. Mua lốc mới thì quản trị cập nhật giá.

## 5. Vòng đời một buổi
1. **Mở đăng ký:**
   - Host chọn địa điểm, ngày, và thêm từng sân với giờ chơi, ví dụ Sân 3 19–21h, Sân 5 20–22h.
   - App tự tính tiền mỗi sân theo bảng giá khung giờ, kể cả sân đánh vắt qua 2 khung. Ví dụ 15h–17h = 1 giờ × 60k + 1 giờ × 100k = 160k.
   - Host chọn co-host.
   - Thành viên và khách tự đăng ký hoặc hủy, không giới hạn số người.
2. **Khóa danh sách:** host bấm "Chốt danh sách" để chốt thành viên, sau đó mới đi tìm và đặt sân theo số người. Từ lúc này không ai hủy được, người vắng vẫn phải trả. Sân và giờ có thể để trống lúc tạo buổi và lúc khóa, host nhập sau khi đặt được sân.
3. **Đang chơi:** host thêm người vãng lai đến giữa chừng. Người được thêm vẫn chia tiền cầu và tiền sân như mọi người.
4. **Chốt buổi:**
   - Host nhập số quả đã dùng theo từng loại cầu và tiền sân thực tế.
   - Giá cầu và giá sân điền sẵn, host sửa được riêng cho buổi đó.
5. **Thu tiền:** xong khi mọi người đã được xác nhận là đã trả.
6. **Sửa sau khi chốt:** host mở lại buổi. Mọi thay đổi được ghi vào nhật ký.

## 6. Tính tiền
Người phải trả là **mọi người trong danh sách đã khóa, cộng người được thêm sau**, có mặt hay vắng đều như nhau.
- **Tiền cầu mỗi người** = tổng (số quả × giá lốc ÷ 12) ÷ số người.
- **Tiền sân mỗi người** = tổng tiền các sân ÷ số người.
- Mỗi khoản làm tròn lên bội số 500đ, phần dư thuộc về host.
- **Thu trước tiền sân (không bắt buộc):**
  - App hiện số tạm tính: tổng tiền sân ÷ số người đang đăng ký. Thêm người thì số này tự giảm.
  - Host cũng có thể tự ứng tiền sân rồi thu sau.
  - Khi chốt, app trừ số đã nộp trước: ra **còn thiếu** hoặc **host trả lại**.
- **Thanh toán:**
  - Mã VietQR của host có ghi sẵn số tiền và nội dung chuyển khoản.
  - Chuyển khoản: người trả bấm "Tôi đã chuyển", host xác nhận. Tiền mặt: host tích "đã nhận".
- **Nợ:** người chưa trả thấy khoản nợ trong tab "Của tôi", và được nhắc khi đăng ký buổi sau trong cùng team.

## 7. Cá nhân
Mỗi người tự nhập tài khoản ngân hàng của mình để app tạo QR khi người đó làm host. Dùng chung cho mọi team. Trong tab "Của tôi" có lịch sử các buổi và khoản nợ.

## 8. Chưa làm trong bản đầu
Quỹ và ví trả trước, AI Gemini, theo dõi tồn kho cầu, hàng chờ lượt đánh trên sân, dùng khi mất mạng, thống kê.

## 9. Kỹ thuật
- Web app cài được lên điện thoại (PWA): Next.js, giao diện Konsta UI (iPhone hiện kiểu iOS, Android hiện kiểu Android).
- Supabase: lưu dữ liệu, đăng nhập Google, lưu ảnh lốc cầu. Project `cl-app`.
- Host trên Vercel, gói miễn phí.
