# UX app CL

Dựa trên [CO_CHE_CL.md](CO_CHE_CL.md), bản đã duyệt. Mục 7 là phần còn phải chốt trước khi vẽ và code.

## 1. Người dùng cần gì

| Vai | Việc chính |
|---|---|
| **Quản trị** | Nhập giá sân theo khung giờ và loại cầu **một lần**, host khỏi gõ lại. Mời người bằng link có hạn, xóa được người. Cấp quyền host cho vài người |
| **Host** | Đặt sân xong thì **tạo buổi và thả link vào Zalo trong vài chạm**. Đánh xong **gõ số quả là ra tiền mỗi người**. Biết ai trả rồi, ai chưa, khỏi phải đi đòi |
| **Thành viên** | Đăng ký hoặc hủy **1 chạm**, biết tạm tính bao nhiêu. Quét QR có sẵn số tiền. Xem mình còn nợ gì |
| **Khách** | **Gõ tên là đăng ký**, không cần tài khoản. Đánh xong thấy đúng số tiền của mình kèm QR |

## 2. Cấu trúc app: 3 tab

```
┌─────────────────────────────┐
│  CL Thứ 3 ▾        (đổi team)│
├─────────────────────────────┤
│                             │
│        nội dung tab         │
│                             │
├─────────┬─────────┬─────────┤
│  Buổi   │  Team   │ Của tôi │
└─────────┴─────────┴─────────┘
```

| Tab | Gồm | Theo vai trò |
|---|---|---|
| **Buổi** | Danh sách: Sắp tới, Đang thu tiền, Đã xong. Chi tiết buổi, tạo buổi, chốt buổi, thu tiền, nhật ký | Host và quản trị có nút "+". Màn chi tiết đổi nút chính theo vai trò và giai đoạn của buổi |
| **Team** | Thành viên và Sân và cầu, chuyển qua lại bằng nút trên cùng. Link mời | Ai cũng xem được. Chỉ quản trị sửa. Host và quản trị tạo link mời |
| **Của tôi** | **Nợ ở đầu trang**, lịch sử các buổi, tài khoản ngân hàng | Gộp dữ liệu mọi team, mỗi dòng có nhãn tên team |

**Khách** không thấy tab nào. Khách chỉ có 1 trang buổi công khai: thông tin buổi, ô gõ tên, số tiền, QR.

Chọn 3 tab thay vì 4 vì thành viên hiếm khi xem Sân và cầu, gộp vào tab Team cho gọn.

## 3. Key feature và cách làm cho nhanh

| Tính năng | Mục tiêu | Cách giảm ma sát |
|---|---|---|
| **Chốt buổi** | Dưới 30 giây, 4 chạm | Gói trong 1 màn. Ô số quả theo loại cầu dùng bàn phím số. Tiền sân điền sẵn. Thanh tóm tắt cố định ở đáy, cập nhật ngay khi gõ. Không hỏi "Bạn chắc chứ?" vì sửa được bằng "Mở lại buổi" |
| **Tạo buổi** | Khoảng 14 chạm với 2 sân, **4 chạm khi dùng "Tạo giống buổi trước"** | Nút "Tạo giống buổi trước" chép địa điểm, sân, giờ, co-host, chỉ đổi ngày. Chọn giờ bằng chip 19h, 20h, 21h. Tiền sân hiện ngay kèm cách tính |
| **Đăng ký** | 2 chạm | Nút cố định ở đáy, dễ với ngón cái. Không hỏi thêm gì |
| **Khách đăng ký** | 2 chạm, 1 ô gõ | Máy ghi nhớ khách, lần sau mở lại thấy "Bạn là: Tuấn" |
| **Thanh toán** | 3 chạm | Thẻ "Bạn cần trả 52.500đ" → QR → "Tôi đã chuyển" |
| **Thu tiền** (host) | 1 chạm mỗi người | Chia 3 nhóm: Chờ xác nhận, Chưa trả, Đã xong. Tích ✓ là xong |
| **Vào team lần đầu** | 3 chạm | Link → "Tiếp tục với Google" → chọn tài khoản → vào thẳng buổi sắp tới. Không hỏi tài khoản ngân hàng lúc này |
| **Setup team** | Khoảng 15 chạm, làm 1 lần | Danh sách việc cần làm: Thêm sân, Thêm cầu, Mời người. Bảng giá có sẵn 2 dòng mẫu. Gõ "60" hiểu là 60.000đ. Link Maps tự sinh từ địa chỉ |

## 4. User flow chính

### Một buổi từ đầu đến cuối

```mermaid
flowchart TD
  A[Host tạo buổi<br/>hoặc Tạo giống buổi trước] --> B[Gửi link vào Zalo]
  B --> C{Người nhận}
  C -->|Thành viên| D[Đăng ký 1 chạm<br/>thấy tạm tính]
  C -->|Khách| E[Gõ tên, đăng ký]
  D --> F[Trả trước tiền sân?<br/>không bắt buộc]
  E --> G
  F --> G[Host đặt sân,<br/>bấm Khóa danh sách]
  G --> H[Đang chơi:<br/>thêm người vãng lai]
  H --> I[Chốt buổi:<br/>nhập số quả]
  I --> J[Bảng chia tiền<br/>gửi Zalo]
  J --> K[Mọi người quét QR,<br/>bấm Tôi đã chuyển]
  K --> L[Host tích xác nhận]
  L --> M[Buổi xong]
```

### Vào team lần đầu

```mermaid
flowchart TD
  A[Chạm link mời trong Zalo] --> B{Đang mở trong<br/>trình duyệt của Zalo?}
  B -->|Có| C[Màn hướng dẫn:<br/>Mở bằng Safari/Chrome<br/>+ nút copy link]
  B -->|Không| D{Link còn hạn?}
  C --> D
  D -->|Hết hạn| E[Link hết hạn,<br/>nhắn host gửi link mới]
  D -->|Còn| F[Hùng mời bạn vào CL Thứ 3<br/>Tiếp tục với Google]
  F --> G{Đã là thành viên?}
  G -->|Có| H[Vào thẳng team]
  G -->|Chưa| I[Chọn tài khoản Google] --> H
```

### Nợ
- **Nợ** là khoản ở buổi đã chốt mà chưa được host xác nhận. Trạng thái "Đã chuyển, chờ xác nhận" hiển thị khác nợ, bằng **cả màu lẫn nhãn chữ**.
- **Tab Của tôi:** đầu trang ghi "Bạn còn nợ 87.500đ", chạm vào một dòng là mở QR của buổi đó.
- **Nhắc nợ khi đăng ký buổi sau:** vẫn đăng ký được, sau đó hiện "Bạn còn 52.500đ buổi 28/11 chưa trả" với 2 nút [Trả ngay] [Để sau].

## 5. Danh sách màn hình (23 màn, gồm 2 màn vote ở mục 6)

| Nhóm | Màn |
|---|---|
| **Vào app** | S01 Lời mời vào team · S02 Chọn team · S03 Tạo team (danh sách việc cần làm) · S21 Lỗi chung |
| **Buổi** | S04 Danh sách buổi · S05 Tạo/sửa buổi · S06 Chi tiết buổi · S07 Thêm vãng lai · S08 Đổi tên trong buổi · S09 Chốt buổi · S10 Thu tiền · S11 QR thanh toán · S12 Nhật ký buổi |
| **Khách** | S13 Trang buổi cho khách |
| **Team** | S14 Thành viên · S15 Chi tiết thành viên · S16 Link mời · S17 Sân và cầu · S18 Sửa địa điểm/bảng giá/cầu |
| **Cá nhân** | S19 Của tôi · S20 Tài khoản ngân hàng |

**Màn quan trọng nhất là S06 Chi tiết buổi.** Một màn nhưng đổi theo 6 giai đoạn (Mở đăng ký, Đã khóa, Đang chơi, Đang thu tiền, Xong, Đã mở lại) và 2 góc nhìn (thành viên, host/co-host).

Mỗi màn có đủ trạng thái: trống, đang tải (dạng khung xương), lỗi mạng kèm "Thử lại", không có quyền.

## 6. Vote lịch tuần (có trong bản đầu)

```mermaid
flowchart LR
  A[Host tạo vote:<br/>chọn các ngày,<br/>có thể chia sáng/chiều/tối] --> B[Gửi link Zalo]
  B --> C[Mọi người tích<br/>nhiều lựa chọn,<br/>thấy số vote trực tiếp]
  C --> D[Host chọn lựa chọn<br/>đông người, đi đặt sân]
  D --> E[Bấm Tạo buổi:<br/>ngày điền sẵn,<br/>người đã vote có sẵn<br/>trong danh sách]
  E --> F[Host nhập địa điểm,<br/>sân, giờ cụ thể<br/>sau khi đặt được sân]
```

- **Lựa chọn trong vote chỉ cần mơ hồ:**
  - Chỉ chọn ngày, ví dụ "Thứ 3", "Thứ 5", "Chủ nhật".
  - Hoặc ngày kèm buổi, ví dụ "T3 tối", "CN sáng". Mỗi ngày có thể bật thêm chia Sáng, Chiều, Tối.
- **Không chọn sân lúc vote,** vì chưa chốt lịch thì chưa biết sân nào còn trống.
- **Từ vote sang buổi:** host bấm "Tạo buổi" ở lựa chọn muốn chốt.
  - Ngày đã điền sẵn, người đã vote có sẵn trong danh sách đăng ký.
  - Đặt được sân rồi thì host mới thêm địa điểm, sân và giờ cụ thể.
- Thêm 2 màn: **S22 Tạo vote** và **S23 Kết quả vote**.

## 7. Các quyết định đã chốt

| # | Vấn đề | Đã chốt |
|---|---|---|
| 1 | Bấm link trong Zalo, Google chặn đăng nhập | App tự nhận ra, hiện hướng dẫn mở bằng Safari/Chrome kèm nút copy link |
| 2 | Host có chia tiền không | Có, chia như mọi người. Phần của host tự đánh dấu "đã trả" |
| 3 | Sau khi chốt danh sách, host xóa người được không | Được, có ghi nhật ký |
| 4 | Mở lại buổi khi đã có người trả | Giữ trạng thái "đã trả". Tiền tăng thì báo còn thiếu, tiền giảm thì ghi host cần trả lại |
| 5 | Khách tự hủy và bấm "Tôi đã chuyển" | Được, chỉ trên đúng điện thoại đã dùng để đăng ký |
| 6 | Tên khách trùng | Khách **bắt buộc nhập đầy đủ họ tên** (ít nhất 2 chữ). Cùng máy thì không đăng ký trùng được. Trùng họ tên trên máy khác **vẫn đăng ký bình thường**. Trang buổi hiện **đầy đủ thông tin và danh sách kèm giờ đăng ký trước nút Đăng ký**, để khách thấy tên mình thì không bấm lại. **Khách vãng lai xếp lên đầu danh sách** (mới đăng ký nhất ở trên), sau đó mới tới thành viên team. Lỡ trùng thì host xóa (câu 3). Không có nút "Đó là tôi" |
| 7 | Thông báo | Bản đầu không có thông báo đẩy. Host thấy số người "Chờ xác nhận" ở tab Buổi. Nợ hiện ở tab Của tôi |
| 8 | Giờ chơi chưa có giá, sân qua 0h | Báo "Khung giờ này chưa có giá, nhờ quản trị thêm". Host không sửa bảng giá |
| 9 | Vote lịch | Làm trong bản đầu |
| 10 | Ai tạo vote | Quản trị và host |
| 11 | Vote và tiền | Vote không tính tiền. Buổi tạo từ vote: người đã vote mặc định tham gia, muốn rút thì tự hủy trước khi chốt danh sách |
| 12 | Sân khi chưa đặt | Để trống được. Chốt danh sách để biết số người rồi mới đặt sân. Tạm tính tiền sân chỉ hiện khi đã có sân |
| 13 | Khách vote | Được, gõ họ tên |
| 14 | Chốt danh sách mà không đặt được sân | Host hủy buổi, không ai phải trả |
