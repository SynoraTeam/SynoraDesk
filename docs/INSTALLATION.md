# Hướng dẫn cài đặt & sử dụng

## Yêu cầu hệ thống

- **Hệ điều hành:** Windows 10 hoặc Windows 11 (64-bit / `x64`)
- **Runtime:** Microsoft Edge WebView2 Runtime (có sẵn trên Windows 11 và đa số Windows 10; có thể tải từ Microsoft nếu bị thiếu)
- **Pterodactyl Panel:** Quyền truy cập một hoặc nhiều Panel Pterodactyl (1.x hoặc 2.x) qua HTTPS/HTTP

## Tải xuống và cài đặt

Tải phiên bản mới nhất tại [GitHub Releases](https://github.com/synoraww/SynoraDesk/releases):

- **Bộ cài MSI (`SynoraDesk-Installer-*.msi`):**
  1. Chạy gói cài đặt `.msi`.
  2. Chấp nhận điều khoản và chọn thư mục cài đặt (mặc định `C:\Program Files\SynoraDesk`).
  3. Hoàn tất cài đặt. Lối tắt trên Desktop và Start Menu sẽ được tạo tự động, kèm tùy chọn mở SynoraDesk ngay.
- **Bản chạy trực tiếp Portable (`*.exe`):**
  1. Đặt tệp `.exe` ở bất kỳ thư mục nào bạn muốn.
  2. Nhấn đúp để chạy. Dữ liệu ứng dụng được lưu tại `%APPDATA%\SynoraDesk`, vì vậy đổi tên hay di chuyển tệp `.exe` vẫn giữ nguyên toàn bộ cấu hình.

## Thiết lập ban đầu

1. Ở lần mở đầu tiên, xem và chấp nhận hộp thoại Chào mừng / Điều khoản.
2. *(Tùy chọn)* Bật **Khóa ứng dụng** trong **Cài đặt → Bảo mật**:
   - Kích hoạt khóa bằng mã PIN hoặc Mật khẩu.
   - Tùy chỉnh khóa khi khởi động, thời gian tự động khóa khi không dùng và ngưỡng chống dò mật khẩu.
   - Có thể bật tùy chọn tự xóa dữ liệu khi vượt quá số lần nhập sai cho phép (mặc định tắt).

## Kết nối Pterodactyl Panel

### 1. Tạo API Key trong Pterodactyl
- **Client API Key** *(bắt buộc cho Console, Tệp, Sao lưu, Cơ sở dữ liệu và tài khoản máy chủ)*:
  Trong giao diện web Pterodactyl Panel, vào **Account → API Credentials**, tạo API Key mới rồi sao chép token.
- **Application API Key** *(tùy chọn, cần cho khu vực Quản trị)*:
  Trong trang quản trị Admin của Pterodactyl Panel, vào **Application API**, tạo key với quyền Read/Write cần thiết rồi sao chép token.

### 2. Thêm Panel vào SynoraDesk
1. Mở **Quản lý tài khoản / Panel** trên Sidebar (hoặc bấm **Thêm Panel** trên Dashboard).
2. Bấm **Thêm Panel** và nhập:
   - **Tên Panel** (nhãn hiển thị)
   - **Đường dẫn Panel URL** (ví dụ: `https://panel.example.com`)
   - **Client API Key** và/hoặc **Application API Key**
3. Lưu Panel, bấm **Kiểm tra kết nối** để xác minh khả năng truy cập, sau đó chọn **Đặt làm hoạt động (Active)**.

## Sử dụng cơ bản

- **Chuyển đổi Panel:** Dùng trình Quản lý Panel hoặc thanh trạng thái/thanh trên cùng để chuyển nhanh giữa các Panel đã lưu.
- **Quản lý máy chủ:** Mở mục **Máy chủ (Servers)** trên Sidebar và chọn máy chủ để dùng Console, Quản lý tệp, Server IDE, Cơ sở dữ liệu, Mạng, Startup, Sao lưu, Subuser và Cài đặt.
- **Cửa sổ phụ độc lập:** Tách Console hoặc trình soạn thảo tệp ra cửa sổ riêng (tối đa 5 cửa sổ tách rời cùng lúc).
- **Thu phóng giao diện:** Dùng `Ctrl +`, `Ctrl -`, `Ctrl 0` hoặc `Ctrl + Con lăn chuột` để chỉnh tỷ lệ từ `50%` đến `200%`.
- **Làm mới / Dò lại quyền:** Nhấn `F5` để đo lại độ trễ Panel và kiểm tra lại quyền Application API.

## Khắc phục sự cố

- **Ứng dụng không mở được hoặc trắng màn hình:**
  Kiểm tra máy đã cài **Microsoft Edge WebView2 Runtime** hay chưa.
- **Các tab Quản trị bị khóa hoặc không khả dụng:**
  Đảm bảo Panel đã nhập **Application API Key** hợp lệ có quyền đọc tài nguyên tương ứng trên Pterodactyl, rồi nhấn `F5` để dò lại quyền.
- **Lỗi API (`401 Unauthorized` / `403 Forbidden` / `429 Too Many Requests`):**
  Kiểm tra API Key chưa bị thu hồi, địa chỉ IP được phép truy cập (nếu có giới hạn IP), hoặc chờ vài giây nếu chạm giới hạn tốc độ (rate limit).
- **Console WebSocket không kết nối được:**
  Xác nhận Client API Key hợp lệ và máy bạn kết nối được tới endpoint WebSocket của node Wings.
- **Quên mã PIN/Mật khẩu hoặc lỗi dữ liệu cục bộ:**
  Đóng SynoraDesk và xóa thư mục `%APPDATA%\SynoraDesk\data` để đặt lại toàn bộ Panel và cài đặt. *(Thông tin đăng nhập mã hóa gắn liền với tài khoản Windows hiện tại qua DPAPI.)*
