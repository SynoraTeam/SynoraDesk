# Lịch sử thay đổi (Changelog)

Mọi thay đổi đáng chú ý của **SynoraDesk** đều được ghi nhận tại tài liệu này.

## [1.08A] - 2026-12-16

### Thêm mới
- **Tự động cập nhật & cài đặt trong ứng dụng (`app_updater.go`)**: Tải và cài đặt trực tiếp các gói `.msi` / `.exe` từ GitHub Releases ngay trong SynoraDesk kèm thanh tiến trình thời gian thực (`updater:progress`) và xác minh tên miền HTTPS GitHub nghiêm ngặt.
- **Ghi chú phát hành dạng Markdown (`MarkdownView.tsx`)**: Hiển thị ghi chú phát hành an toàn (chống XSS) cho tiêu đề, danh sách, in đậm/nghiêng, khối mã, mã nội dòng, trích dẫn và liên kết ngoài.
- **Tự động kiểm tra khi khởi động & Bỏ qua phiên bản**: Tự kiểm tra bản cập nhật lúc mở app (có thể bật/tắt), luôn hỏi xác nhận trước khi cài và hỗ trợ **"Bỏ qua phiên bản này"** lưu trong SQLite (`skipped_update_version`).

### Thay đổi
- Cải thiện hàm so sánh phiên bản ngữ nghĩa (`compareReleaseVersions`) để phát hiện bản mới chính xác hơn, tránh báo nhầm.

---

## [1.07A] - 2026-12-15

### Thêm mới
- Tích hợp đầy đủ **Pterodactyl API v2** kèm tự động nhận diện phiên bản & giao thức (`v1` vs `v2`) qua header phản hồi, dò cấu trúc endpoint (`/api/application/eggs` vs `/api/application/nests`) và metadata HTML, cùng tùy chọn ghi đè thủ công (`Auto` / `API v1` / `API v2`).
- Danh mục Eggs phẳng trực tiếp (`AdminListAllEggs`, `/api/application/eggs`) và Tags API (`AdminListTags`, `/api/application/tags`) cho Panel v2, có cơ chế fallback mượt cho v1.
- Component `<VersionBadge />` đồng nhất hiển thị thế hệ API (`API v2` / `API v1`) và phiên bản Panel trên StatusBar, TopBar, Sidebar, Dashboard, Panel Manager và Admin Overview.
- Nâng cấp **Auto-Updater & Bộ cài trong ứng dụng** (`app_updater.go`, `UpdateCheckerModal.tsx`, `MarkdownView.tsx`).
- Engine streaming tệp hiệu năng cao (`file_engine.go`, `LargeFilePreview.tsx`), bộ đệm vòng console có giới hạn (`consoleBuffer.ts`) và trình quản lý tài nguyên (`internal/resource/`).

### Thay đổi
- Tái cấu trúc tệp `app.go` nguyên khối (4.240 dòng → 357 dòng) thành 9 tệp theo miền nghiệp vụ (`app.go`, `app_security.go`, `app_panels.go`, `app_servers.go`, `app_files.go`, `app_admin.go`, `app_console.go`, `app_settings.go`, `app_diagnostics.go`) với helper dùng chung `requireClientAPI()` / `requireAppAPI()`.
- Trau chuốt giao diện desktop: độ nổi hover cho thẻ, huy hiệu API v1/v2 cho Dark/Light theme, focus ring sắc nét, trạng thái hover hàng bảng và sửa tương phản chữ tài khoản ở chế độ sáng trong Panel Manager.
- Cập nhật `ProbePermissions` để dò `/eggs` độc lập giúp tab Admin Eggs luôn mở khóa trên Pterodactyl v2.

---

## [1.06A] - 2026-11-28

### Thêm mới
- Màn hình khởi động (`SplashScreen`) kèm thanh tiến trình và lớp nền bảo vệ khi khởi tạo bảo mật, Panel và tài khoản.
- Các trang quản trị Admin Panel (`frontend/src/pages/admin/*`) cho Nodes, Locations, Nests, Eggs, Allocations, Databases, Servers, Users và Panel Settings.
- Mã hóa AES-256-GCM gắn với passcode (`SDPASS1\x00`) dẫn xuất từ Argon2id (`DerivePasscodeKey`) bọc ngoài TPM 2.0 + Windows DPAPI (`SDTPM2`) cho thông tin đăng nhập Panel nhạy cảm.
- Cờ xóa khóa chỉ dành cho bản debug (`-debug-reset-lock`) và khóa khôi phục cục bộ (`//go:build debug`), bị loại bỏ hoàn toàn ở bản production (`//go:build !debug`).
- Xác thực URL (`url_validation.go`, `safeUrl.ts`) và tài liệu kiểm toán bảo mật (`SECURITY_AUDIT.md`).

### Thay đổi
- Tối ưu warm-up cache TPM 2.0 KEK và giảm độ trễ nạp Panel/tài khoản lúc khởi động.
- Tách `EncryptSystem` (chỉ DPAPI + TPM 2.0) cho dữ liệu metadata lúc khởi động (`app_lock.dat`, `security_lockout.dat`) để trạng thái khóa vẫn đọc được trước khi mở khóa.
- Cập nhật cấu hình bộ cài WiX v7 (`Package.wxs`, `build-msi.ps1`) lên phiên bản `1.06A` (`1.0.6`).

### Bảo mật
- Xóa khóa AES dẫn xuất từ passcode trong bộ nhớ (`ClearPasscodeKey`) khi `LockSession` và `shutdown`; xóa `app_lock.dat` ở bản production không thể giải mã thông tin Panel `SDPASS1` nếu không có passcode.
- Giới hạn tab **Debug Manager** và các hàm `Debug*` chỉ hoạt động trong bản build `//go:build debug`.
- Bắt buộc hiển thị `AppLockScreen` fail-closed bất cứ khi nào `isLocked` là `true`.

### Sửa lỗi
- Khắc phục race condition lúc khởi động khi `GetLockType`, `GetPanels`, `GetActivePanel` và `checkSessionLock` chạy trước khi `startup()` hoàn tất khởi tạo SQLite và `panelManager`.
- Bổ sung nâng cấp chuyển đổi âm thầm cho tệp `security_lockout.dat` cũ và tự động migrate khóa Panel trước `SDPASS1` ở lần mở khóa đầu tiên.
- Sửa lỗi input passcode hiện tại thiếu style và hiển thị rõ thông báo lỗi từ backend trong `SecuritySettingsCard.tsx`.
- Bổ sung khóa dịch `security.lockedOutInputBlocked` và `security.lockedOutInputBlockedDesc` vào `en.json` và `vi.json`.

---

## [1.05A] - 2026-11-24

### Thêm mới
- Lớp bọc `ErrorBoundary` quanh các tab không gian làm việc và cửa sổ phụ để ngăn treo trắng màn hình khi lỗi render.
- Endpoint backend (`GetSecurityPreferences`, `SetSecurityPreferences`) lưu `security_lock_on_launch` và `security_autolock_minutes`.

### Thay đổi
- Cải thiện xuống dòng cho các dòng log console quá dài (`word-break: break-all`).
- Hoàn thiện bản dịch tiếng Anh và tiếng Việt (`en`/`vi`) cho Server Detail và Server IDE.

### Sửa lỗi
- Sửa lỗi `ReferenceError` khi mở Server Detail do gọi helper dịch trước khi hook khởi tạo.
- Sửa lỗi mất cài đặt Khóa ứng dụng sau khi cài lại bằng cách sao lưu `app_lock` và `app_lock_type` đã mã hóa DPAPI trong bảng SQLite `settings`.
- Cải thiện phát hiện thiếu tệp lockout để bản cài mới chưa bật khóa không bị khóa nhầm.

### Gỡ bỏ
- Gỡ bỏ lối vào SFTP Explorer và MySQL Database Manager khỏi thanh điều hướng chính.

---

## [1.04A] - 2026-11-22

### Thêm mới
- Truyền luồng log console theo lô ở backend và flush bằng `requestAnimationFrame` ở frontend cho log Wings tốc độ cao.
- Hỗ trợ đầy đủ phân tích mã màu ANSI 24-bit TrueColor RGB và 256-color xterm kèm memoize từng dòng log.
- Clipboard tệp toàn cục (`fileClipboard.ts`) hỗ trợ Copy, Cut và Paste giữa các thư mục và máy chủ.
- Cây tệp `ServerIDE` đa tab đồng bộ với trạng thái Monaco Editor.

### Bảo mật
- Giới hạn thư mục đích của `DownloadServerFileTo` để ngăn ghi đè vào đường dẫn hệ thống hoặc Startup của Windows.
- Bắt buộc kiểm tra `checkSessionLock()` trên các phương thức IPC và yêu cầu xác thực passcode hiện tại trước khi đổi cài đặt khóa.
- Loại bỏ `dangerouslySetInnerHTML` trong `TwoFactorQRCode.tsx` để phòng chống Stored XSS.
- Gỡ bỏ việc lưu mật khẩu/hash dạng văn bản thuần trong `localStorage`, chuyển toàn bộ sang tệp được Windows DPAPI bảo vệ.
- Bổ sung phát hiện can thiệp khi thiếu `security_lockout.dat` ở bản cài đã bật khóa.
- Bật TLS cho MySQL client (`TLSConfig = "true"`) và xây dựng DSN qua `mysql.Config`.
- Giới hạn tối đa 5 cửa sổ tách rời đồng thời.
- Bổ sung `url.QueryEscape` cho tham số tệp/thư mục trong các yêu cầu REST tới Pterodactyl.
- Bổ sung `redactingWriter` trong `internal/logger` để che dấu các trường nhạy cảm trong log.

---

## [1.03A] - 2026-11-19

### Thêm mới
- Quy trình đóng gói bộ cài `.msi` bằng WiX Toolset v7 (`installer/wix/Package.wxs` và `installer/wix/build-msi.ps1`).
- Bảo vệ đa tab (`multiTabGuard.ts`) và khóa đơn tiến trình (`SingleInstanceLock`).
- Hộp thoại Chẩn đoán hệ thống (`GetSystemDiagnostics`) hiển thị Windows build/UBR, số nhân CPU, phiên bản WebView2 và trạng thái SQLite WAL.

### Sửa lỗi
- Chuẩn hóa thư mục dữ liệu ứng dụng và cache WebView2 sang `%APPDATA%\SynoraDesk` kèm tự động di chuyển từ `%APPDATA%\PteroDesk` cũ.

---

## [1.02A] - 2026-11-19

### Thêm mới
- Khóa ứng dụng mã hóa (PIN hoặc Mật khẩu) bằng Argon2 kèm `LockoutManager` chống brute-force (`security_lockout.dat` bảo vệ bởi DPAPI + HMAC-SHA256) và tùy chọn `WipeAllData`.
- Trình tùy chỉnh hình nền (`WallpaperCustomizerModal.tsx`) với zoom, căn 9 điểm, độ mờ, độ trong suốt và chế độ cover/contain.
- Thanh tiêu đề tùy chỉnh không viền, lưu vị trí/kích thước cửa sổ (`window_state.json`) và cửa sổ phụ độc lập.
- Phím tắt thu phóng toàn cục (`Ctrl +`, `Ctrl -`, `Ctrl 0`, `Ctrl + Con lăn chuột`) lưu trong `localStorage`.
- Tự động nhận diện favicon Panel, hiển thị mã QR 2FA và hỗ trợ song ngữ (`en`/`vi`).

---

## [1.0.0] - 2026-11-16

### Thêm mới
- Phiên bản đầu tiên của ứng dụng desktop Windows x64 xây dựng bằng Wails v2, Go và React 19.
- Cơ sở dữ liệu SQLite thuần Go (`modernc.org/sqlite`) chế độ WAL và tự động migration schema.
- Quản lý đa Panel với mã hóa thông tin đăng nhập bằng Windows DPAPI và kiểm tra kết nối.
- Bộ nhận diện Pterodactyl API và báo cáo tương thích cho Panel 1.x và 2.x.
- Console máy chủ (Wings WebSocket), điều khiển nguồn, quản lý tệp, sao lưu, cơ sở dữ liệu, allocation, startup và phân quyền subuser.
- Các trang quản trị Application API cho users, servers, nodes, locations, nests, eggs, allocations và databases.
