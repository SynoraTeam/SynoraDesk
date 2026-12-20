# Chính sách bảo mật (Security Policy)

Bảo mật cho thông tin đăng nhập và hạ tầng **Pterodactyl Panel** của người dùng là ưu tiên hàng đầu của **SynoraDesk**.

## Các phiên bản được hỗ trợ

Các bản vá bảo mật chỉ được phát hành cho phiên bản ổn định mới nhất:

| Phiên bản | Hỗ trợ cập nhật bảo mật |
| :--- | :--- |
| `1.08A` (mới nhất) | :white_check_mark: Có |
| `1.07A` | :warning: Chỉ lỗi nghiêm trọng |
| `< 1.07A` | :x: Không hỗ trợ (vui lòng nâng cấp) |

---

## Báo cáo lỗ hổng bảo mật

> [!CAUTION]
> **Vui lòng KHÔNG mở Public Issue** trên GitHub cho các vấn đề bảo mật nhạy cảm.

Nếu bạn phát hiện lỗ hổng bảo mật trong **SynoraDesk**, hãy báo cáo riêng tư qua tính năng **GitHub Security Advisories**:

- Truy cập: [https://github.com/synoraww/SynoraDesk/security/advisories/new](https://github.com/synoraww/SynoraDesk/security/advisories/new)

### Thông tin nên đính kèm trong báo cáo
1. **Phiên bản SynoraDesk** bị ảnh hưởng (ví dụ: `1.08A`) và phiên bản Windows (`10` / `11`, `x64`).
2. **Loại lỗ hổng & mức độ nghiêm trọng dự kiến** (ví dụ: rò rỉ thông tin đăng nhập, bypass khóa phiên, SSRF, XSS, lỗi updater...).
3. **Các bước tái hiện chi tiết (PoC)** hoặc ảnh chụp màn hình/log đã **che dấu toàn bộ API Key & token cá nhân**.
4. **Đề xuất hướng khắc phục** *(nếu có)*.

### Quy trình phản hồi dự kiến
- **Xác nhận tiếp nhận:** trong vòng **48 giờ**.
- **Đánh giá & tái hiện lỗi:** trong vòng **3–5 ngày làm việc**.
- **Bản vá & công bố:** sau khi kiểm thử bản vá và phát hành bản mới trên [GitHub Releases](https://github.com/synoraww/SynoraDesk/releases), chúng tôi sẽ ghi nhận người báo cáo (nếu bạn đồng ý).

---

## Kiến trúc bảo mật của SynoraDesk

Để nắm chi tiết cơ chế bảo mật, mô hình mối đe dọa và lịch sử rà soát, xem thêm tại [SECURITY_AUDIT.md](SECURITY_AUDIT.md). Một số lớp bảo vệ chính:

- **Mã hóa phần cứng (`SDTPM2`):** API Key và thông tin nhạy cảm được mã hóa bằng **Windows DPAPI** (`CryptProtectData`, phạm vi người dùng hiện tại) kết hợp **TPM 2.0** (AES-256-GCM DEK bọc bằng khóa RSA-2048 OAEP-SHA256 trên TPM khi thiết bị hỗ trợ).
- **Khóa ứng dụng gắn passcode (`SDPASS1`):** Dẫn xuất khóa bằng **Argon2id** bọc ngoài lớp DPAPI/TPM; khóa trong bộ nhớ được xóa ngay khi khóa phiên (`LockSession`) hoặc thoát ứng dụng (`shutdown`).
- **Chống brute-force (`LockoutManager`):** Lưu trạng thái khóa tạm bảo vệ bằng DPAPI + HMAC-SHA256 tại `security_lockout.dat`, hỗ trợ tùy chọn tự xóa dữ liệu khi vượt ngưỡng nhập sai.
- **Bảo vệ mạng & URL:** Bắt buộc xác minh TLS trên Wings WebSocket và MySQL client, chặn URL metadata nội bộ (`169.254.0.0/16`, `fe80::/10`), kiểm tra path traversal và giới hạn tên miền HTTPS GitHub cho bộ cập nhật (`app_updater.go`).
- **Che dấu log tự động:** `redactingWriter` tự động thay các khóa nhạy cảm (`token`, `password`, `key`, `secret`, `authorization`, `credential`, `api_key`, `apikey`) thành `[REDACTED]`.

---

## Khuyến nghị bảo mật cho người dùng

- Chỉ tải SynoraDesk từ trang chính thức [GitHub Releases](https://github.com/synoraww/SynoraDesk/releases).
- Luôn kết nối Pterodactyl Panel qua **HTTPS** thay vì HTTP thuần.
- Giới hạn quyền **Application API Key** / **Client API Key** ở mức tối thiểu cần thiết (Least Privilege).
- Bật **Khóa ứng dụng (PIN/Mật khẩu)** trong **Cài đặt → Bảo mật** nếu dùng chung máy tính.
- **Không chia sẻ** thư mục `%APPDATA%\SynoraDesk\data` cho người khác; khi gửi log báo lỗi, luôn kiểm tra lại để đảm bảo không lộ thông tin cá nhân.
