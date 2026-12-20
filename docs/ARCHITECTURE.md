# Kiến trúc hệ thống

**SynoraDesk** là ứng dụng desktop xây dựng trên **Wails v2**, kết hợp backend **Go** với giao diện **React 19 + TypeScript** hiển thị qua Microsoft Edge WebView2.

## Cấu trúc dự án

```text
SynoraDesk/
├── main.go                     # Điểm khởi chạy Wails, cờ CLI (chế độ cửa sổ tách rời), khóa 1 tiến trình
├── app.go                      # Struct App được gắn IPC để giao tiếp với frontend
├── version.go                  # Phiên bản ứng dụng, metadata và hàm đường dẫn %APPDATA%\SynoraDesk
├── diagnostics_windows.go      # Truy vấn Windows build/UBR & phiên bản WebView2
├── restart_windows.go          # Hỗ trợ khởi động lại tiến trình trên Windows
├── wails.json                  # Cấu hình dự án Wails
├── internal/
│   ├── api/                    # HTTPClient, ClientAPI, ApplicationAPI, Wings ServerWebSocket, models
│   ├── database/               # SQLite (modernc.org/sqlite) chế độ WAL & migration
│   ├── logger/                 # Logger Zerolog có cấu trúc kèm che dấu trường nhạy cảm
│   ├── panel/                  # Quản lý đa Panel & vòng đời thông tin đăng nhập
│   ├── pterodactyl/discovery/  # Nhận diện phiên bản Panel, ma trận tính năng & danh mục quyền
│   └── security/               # Mã hóa Windows DPAPI + TPM 2.0 & LockoutManager chống brute-force
├── frontend/
│   ├── src/
│   │   ├── App.tsx             # Điều hướng gốc, phím tắt thu phóng, xử lý cửa sổ tách rời
│   │   ├── components/         # Layout, UI dùng chung, màn hình khóa bảo mật, ServerIDE, Monaco wrapper
│   │   ├── pages/              # Dashboard, Servers, ServerDetail, PanelManager, Settings, admin/*
│   │   ├── stores/             # Zustand stores (panel, server, security, ui, workspace)
│   │   ├── services/           # Lớp gọi Admin API qua Wails IPC
│   │   ├── i18n/               # Bản dịch tiếng Anh (en.json) và tiếng Việt (vi.json)
│   │   └── utils/              # Clipboard tệp toàn cục & bảo vệ đa tab
│   └── wailsjs/                # Binding TypeScript & runtime do Wails tự sinh
└── installer/wix/              # Script đóng gói MSI bằng WiX Toolset v7 (Package.wxs, build-msi.ps1)
```

> **Lưu ý:** `internal/dbclient/mysql.go` và hai trang chưa gắn vào giao diện chính là `frontend/src/pages/DatabaseManager.tsx` và `frontend/src/pages/SFTPExplorer.tsx` vẫn được giữ lại từ các phiên bản trước và chưa được nối vào `app.go` hoặc `App.tsx`.

## Tổng quan hệ thống

```mermaid
flowchart LR
    UI["Frontend React 19\n(Zustand Stores & Giao diện)"] <-- "Wails v2 IPC\n& Events" --> App["Backend Go\n(Struct App)"]
    App --> PM["Panel Manager\n(internal/panel)"]
    App --> Sec["Bảo mật & Khóa\n(internal/security + DPAPI/TPM)"]
    App --> DB["SQLite WAL\n(internal/database)"]
    PM --> ClientAPI["ClientAPI & ApplicationAPI\n(internal/api)"]
    App --> WS["Wings WebSocket\n(ServerWebSocket)"]
    ClientAPI -- "HTTPS REST" --> Panel["Pterodactyl Panel"]
    WS -- "WSS" --> Wings["Pterodactyl Wings"]
```

## Trách nhiệm của Frontend và Backend

### Frontend (`frontend/src/`)
- **Quản lý trạng thái:** Các store Zustand quản lý danh sách Panel và quyền quản trị đã dò (`panelStore.ts`), máy chủ (`serverStore.ts`), trạng thái khóa phiên (`securityStore.ts`), giao diện/màu nhấn/hình nền/sidebar (`uiStore.ts`), và các tab không gian làm việc đang mở (`workspaceStore.ts`).
- **Không gian làm việc & Cửa sổ:** Hỗ trợ đa tab trong cửa sổ chính và mở cửa sổ phụ độc lập qua các cờ CLI (`-detached`, `-type`, `-server`, `-subtab`, `-file`, `-title`), giới hạn tối đa 5 cửa sổ tách rời đồng thời.
- **Giao diện & Trình soạn thảo:** Sử dụng Astryx Design / StyleX, biểu tượng Lucide và `@monaco-editor/react` cho `ServerIDE` cùng `FileEditorTab`.

### Backend (`main.go`, `app.go`, `internal/`)
- **Vòng đời & IPC:** `main.go` nhúng `frontend/dist`, áp dụng khóa đơn tiến trình (`synoradesk-single-instance-guard-v1`) cho cửa sổ chính và gắn các phương thức của `App` tới WebView thông qua `wails.Run`.
- **Thực thi khóa phiên:** Khi bật Khóa ứng dụng, `startup()` nạp mã xác thực đã mã hóa DPAPI (`app_lock.dat` hoặc bản sao lưu SQLite) trước khi mở IPC, và `checkSessionLock()` chặn các phương thức nhạy cảm khi đang khóa.
- **Bảo mật (`internal/security`):**
  - `dpapi_windows.go` & `tpm_windows.go` triển khai mã hóa phong bì lai **Windows DPAPI + TPM 2.0**: dữ liệu bí mật (API Key, mã xác thực khóa, trạng thái khóa tạm) được mã hóa trước bằng `crypt32.dll` (`CryptProtectData`, phạm vi người dùng hiện tại) và nếu máy có TPM 2.0 Key Storage Provider (`Microsoft Platform Crypto Provider` qua `ncrypt.dll`) sẽ bọc thêm lớp **AES-256-GCM** với khóa DEK 256-bit được bảo vệ bởi khóa phần cứng TPM RSA-2048 OAEP-SHA256 (`SynoraDesk_HardwareMaster_v1`). Máy không có TPM 2.0 tự động chuyển về DPAPI thuần và vẫn đọc được dữ liệu cũ.
  - `lockout.go` duy trì bộ đếm đơn điệu cùng trạng thái xác thực HMAC-SHA256 trong `security_lockout.dat`, hỗ trợ cấu hình số lần nhập sai tối đa, thời gian khóa tạm và tùy chọn `WipeAllData`.
  - `url_validation.go` kiểm tra hợp lệ scheme HTTP(S)/WS(S), chặn thông tin đăng nhập nhúng trong URL và dải IP metadata cục bộ (`169.254.0.0/16`, `fe80::/10`), đồng thời kiểm tra định danh đường dẫn API chống path traversal.
- **Ghi log (`internal/logger`):** Zerolog ghi log theo ngày vào `%APPDATA%\SynoraDesk\logs\pterodesk_YYYY-MM-DD.log` thông qua `redactingWriter`, tự động thay các khóa nhạy cảm (`token`, `password`, `key`, `secret`, `authorization`, `credential`, `api_key`, `apikey`) thành `[REDACTED]`.

## Giao tiếp nội bộ

1. **Frontend → Backend:** Các component React và store Zustand gọi binding TypeScript tự sinh trong `frontend/wailsjs/go/main/App.ts` để thực thi phương thức trên struct Go `App` qua Wails IPC.
2. **Backend → Frontend:** Backend Go phát sự kiện Wails runtime (`runtime.EventsEmit`) cho các cập nhật bất đồng bộ như `panel:switched`, `security:data-wiped`, và các gói dữ liệu console/thống kê/trạng thái từ Wings.

## Tích hợp Pterodactyl Panel

- **HTTP Client (`internal/api/client.go`):** Sử dụng `http.Client` có connection pool với timeout mặc định 30 giây, tối đa 3 lần thử lại theo exponential backoff và tự động chờ khi gặp `429` / rate limit.
- **Client API (`internal/api/client_api.go`):** Thông tin tài khoản, 2FA, API Key, SSH Key, nhật ký hoạt động, danh sách/chi tiết/tài nguyên máy chủ, điều khiển nguồn, thao tác tệp, sao lưu, cơ sở dữ liệu, allocation, biến khởi động và phân quyền subuser.
- **Application API (`internal/api/application_api.go`):** Người dùng, máy chủ, node, cấu hình node, allocation, cơ sở dữ liệu máy chủ, location, nest, egg và `ProbePermissions` (dò endpoint để trả về `PermissionProbeStatus` cho giao diện Quản trị).
- **Wings WebSocket (`internal/api/websocket.go`):** `ServerWebSocket` lấy JWT ngắn hạn qua `GetWebSocketAuth`, kết nối Wings qua WebSocket có tự động làm mới token/kết nối lại, và truyền trực tiếp log console, thống kê tài nguyên cùng trạng thái máy chủ.
- **Nhận diện (`internal/pterodactyl/discovery`):** Đánh giá phiên bản Panel (`1.x` vs `2.x`) và các API Key hiện có để tạo `CompatibilityReport` và `PanelCapabilities`.

## Lưu trữ dữ liệu

Toàn bộ dữ liệu người dùng được lưu tại `%APPDATA%\SynoraDesk` (tự động di chuyển từ `%APPDATA%\PteroDesk` cũ nếu tồn tại):

- `data/pterodesk.db` — Cơ sở dữ liệu SQLite (chế độ WAL) lưu `panels`, `activities`, `recent_servers` và `settings`.
- `data/app_lock.dat` & `data/app_lock_enabled` — Mã xác thực khóa ứng dụng mã hóa DPAPI (có bản sao lưu trong bảng `settings`).
- `data/security_lockout.dat` — Trạng thái khóa chống brute-force bảo vệ bằng DPAPI + HMAC-SHA256.
- `data/window_state.json` — Kích thước, vị trí và trạng thái phóng to của cửa sổ chính.
- `webview/` — Thư mục dữ liệu riêng cho Microsoft Edge WebView2.
- `backgrounds/` — Hình nền tùy chỉnh do người dùng chọn.
- `logs/` — Log ứng dụng xoay vòng theo ngày (lưu tối đa 30 ngày).
