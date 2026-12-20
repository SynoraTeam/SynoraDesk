# Hướng dẫn phát triển

## Công nghệ & Thư viện

- **Backend (`go.mod`):**
  - Module: `pterodesk` (Go `1.26.0` trong `go.mod`; CI chạy trên Go `1.23+`)
  - Khung ứng dụng desktop: `github.com/wailsapp/wails/v2 v2.17.1`
  - Driver SQLite: `modernc.org/sqlite` (thuần Go, chế độ WAL)
  - WebSocket: `github.com/gorilla/websocket`
  - Ghi log: `github.com/rs/zerolog`
  - Mã hóa & Windows API: `golang.org/x/crypto` (Argon2), `golang.org/x/sys`
- **Frontend (`frontend/package.json`):**
  - React `19.1.0`, TypeScript `5.6.3`, Vite `7.0.0`
  - Quản lý trạng thái: `zustand`
  - Trình soạn thảo & UI: `@monaco-editor/react`, `monaco-editor`, `@astryxdesign/core`, `@stylexjs/stylex`, `lucide-react`, `qrcode.react`, `@tanstack/react-virtual`

## Thiết lập môi trường phát triển

Vì `internal/security/dpapi_windows.go`, `diagnostics_windows.go` và `restart_windows.go` sử dụng Windows API trực tiếp, việc biên dịch backend và chạy ứng dụng desktop yêu cầu **Windows (x64)**.

1. **Cài đặt công cụ cần thiết:**
   - [Go](https://go.dev/dl/) (1.23+)
   - [Node.js](https://nodejs.org/) (24+, khớp với `.github/workflows/ci.yml`)
   - Microsoft Edge WebView2 Runtime
   - Wails CLI v2:
     ```powershell
     go install github.com/wailsapp/wails/v2/cmd/wails@latest
     ```
2. **Cài đặt thư viện dự án:**
   ```powershell
   go mod download
   cd frontend
   npm ci
   cd ..
   ```

## Chạy chế độ phát triển (Dev)

Tại thư mục gốc repository, khởi chạy Wails với hot-reload giao diện trực tiếp:

```powershell
wails dev
```

`wails.json` đã được cấu hình tự chạy `npm run dev` trong `frontend/` và tự động theo dõi thay đổi của mã Go.

Nếu chỉ muốn chạy Vite dev server để chỉnh giao diện (không có Go IPC):

```powershell
cd frontend
npm run dev
```

## Build ứng dụng

### 1. Build Frontend
```powershell
cd frontend
npm run build
cd ..
```
Lệnh này chạy `tsc && vite build` và xuất kết quả ra `frontend/dist/`, nơi Go sẽ nhúng qua chỉ thị `//go:embed all:frontend/dist` trong `main.go`.

### 2. Build tệp thực thi Desktop
```powershell
wails build -platform windows/amd64 -s
```
Tệp thực thi đầu ra được ghi tại `build/bin/pterodesk.exe` (cấu hình qua `outputfilename` trong `wails.json`).

### 3. Build bộ cài Windows MSI (Tùy chọn)
Yêu cầu **WiX Toolset v7**:

```powershell
powershell -ExecutionPolicy Bypass -File .\installer\wix\build-msi.ps1
```
Lệnh này đóng gói `build/bin/pterodesk.exe` thành tệp cài đặt `.msi` trong thư mục `build/bin/`.

## Chạy kiểm thử (Tests)

### Kiểm thử Backend
```powershell
go test -v ./...
```
Lưu ý: `main.go` nhúng `frontend/dist`. Nếu `frontend/dist` chưa tồn tại (ví dụ khi checkout mới trên CI), hãy build frontend trước hoặc tạo tệp tạm `frontend/dist/index.html` giống như trong `.github/workflows/ci.yml`.

### Kiểm tra TypeScript & Build Frontend
```powershell
cd frontend
npm run build
```

## Cấu trúc mã nguồn

- **Thư mục gốc (`*.go`):** Điểm khởi chạy (`main.go`), các phương thức Wails IPC (`app.go`, `app_*.go`), hằng số ứng dụng và đường dẫn `%APPDATA%\SynoraDesk` (`version.go`), chẩn đoán Windows (`diagnostics_windows.go`) và hàm khởi động lại (`restart_windows.go`, `restart_other.go`).
- **`internal/api/`:** `HTTPClient`, `ClientAPI`, `ApplicationAPI`, `ServerWebSocket`, các kiểu lỗi và mô hình dữ liệu API.
- **`internal/panel/`:** CRUD Panel, kết nối mã hóa thông tin đăng nhập và kiểm tra kết nối.
- **`internal/database/`:** Migration SQLite, truy vấn panel/activity/recent-server/settings.
- **`internal/pterodactyl/discovery/`:** Phân tích phiên bản Panel, đánh giá năng lực, báo cáo tương thích và danh mục quyền.
- **`internal/security/`:** `CredentialStore`, mã hóa Windows DPAPI/TPM 2.0 và `LockoutManager`.
- **`internal/logger/`:** Khởi tạo Zerolog và che dấu trường dữ liệu nhạy cảm.
- **`frontend/src/`:** Các trang React, component, Zustand store, tệp ngôn ngữ i18n và binding `wailsjs/` tự sinh.

## Gỡ lỗi & Khắc phục sự cố

- **Log ứng dụng:** Ghi tại `%APPDATA%\SynoraDesk\logs\pterodesk_YYYY-MM-DD.log`. Các trường nhạy cảm được tự động che dấu bởi `redactingWriter`.
- **Chẩn đoán tích hợp:** Mở **Cài đặt → Chẩn đoán hệ thống** để kiểm tra Windows build/UBR, số nhân CPU, phiên bản WebView2 runtime và trạng thái SQLite WAL.
- **WebView2 DevTools:** Khi chạy `wails dev`, nhấn chuột phải trong cửa sổ và chọn **Inspect** (hoặc nhấn `F12` / `Ctrl+Shift+I`) để mở Edge DevTools.
- **Đặt lại dữ liệu cục bộ:** Đóng ứng dụng rồi xóa thư mục `%APPDATA%\SynoraDesk\data` để làm mới cơ sở dữ liệu SQLite, mã xác thực khóa và trạng thái khóa tạm.
