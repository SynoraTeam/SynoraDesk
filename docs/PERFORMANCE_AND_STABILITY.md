# Tài liệu Kỹ thuật: Tối ưu Hiệu năng & Độ ổn định SynoraDesk

Tài liệu này tổng hợp toàn bộ kết quả kiểm định, thay đổi kiến trúc, kiểm thử tự động và số liệu benchmark cho đợt nâng cấp **Performance & Stability Overhaul** trên **SynoraDesk** (Go + Wails v2 + React 19 + TypeScript + Monaco + TanStack Virtual).

---

## 1. Tóm tắt Kiểm định Ban đầu (Audit)

Các nguyên nhân gốc rễ gây treo, tràn RAM hoặc lỗi khi tải log/tệp lớn đã được xác định và xử lý:

1. **Console không ảo hóa DOM**: `ServerDetail.tsx` và `ServerIDE.tsx` render toàn bộ `consoleLines` trực tiếp vào DOM, kèm key không ổn định và tích lũy chuỗi từng ký tự `O(N²)`.
2. **Nạp sẵn toàn bộ Monaco Editor lúc khởi động**: `PteroMonacoEditor.tsx` và `ServerIDE.tsx` import trực tiếp `monaco-editor`, làm phình bundle khởi động và tiêu tốn RAM ngay cả khi chưa mở tệp.
3. **Thiếu kiểm tra kích thước & nhị phân trước khi mở tệp**: `FileEditorTab.tsx` và `ServerIDE.tsx` gọi thẳng `GetFileContents` (tối đa 64 MiB), dễ gây treo WebView2 khi mở log hoặc tệp nhị phân lớn.
4. **Hàng đợi & WebSocket chưa có giới hạn đồng bộ**:
   - `consoleListener.pending` trong `app.go` không giới hạn kích thước và `time.AfterFunc` chưa được hủy khi ngắt kết nối.
   - `ServerWebSocket` trong `internal/api/websocket.go` có nguy cơ ghi đồng thời khi auth/close và thiếu exponential backoff + jitter.
   - `app.go` dùng một slot `activeConsoleWS` duy nhất, gây xung đột khi mở nhiều server hoặc cửa sổ tách rời.
5. **Upload/Download chưa streaming hoàn toàn**: `UploadFileDirect` sao chép toàn bộ `[]byte` vào `bytes.Buffer` và đặt timeout cứng 60 giây; `safeDownloadToFile` ghi thẳng vào đích nên nếu lỗi giữa chừng sẽ để lại tệp hỏng chặn lần tải lại.
6. **Chưa tách biệt RAM tiến trình OS và Go Heap**: thiếu module giám sát `WorkingSet` / `PrivateBytes` riêng với `runtime.MemStats` và thiếu worker pool giới hạn cho các tác vụ nền.

---

## 2. Kiến trúc & Thay đổi Kỹ thuật

### 2.1. Console Engine (Bộ đệm vòng & Virtual Scroll)
- **Bộ đệm vòng giới hạn (`ConsoleRingBuffer`)** — [consoleBuffer.ts](file:///c:/Users/Administrator/Desktop/SynoraDesk-main/frontend/src/utils/consoleBuffer.ts):
  - Dung lượng mặc định **20.000 dòng** (cấu hình được), thêm dòng `O(1)`, ID tăng đơn điệu, tự động cắt dòng đơn quá dài (`MAX_CONSOLE_LINE_CHARS = 8192`).
  - Lưu sẵn bản text đã lọc mã ANSI (`plain` và `plainLower`) để tìm kiếm không quét nhầm mã màu.
  - `ConsoleChunkParser`: gom chuỗi theo mảng thay vì cộng từng ký tự `O(N²)`.
  - `exportAsBlob()`: xuất tệp `.txt` theo từng lô 2.000 dòng, không nhân đôi toàn bộ buffer thành một chuỗi lớn.
- **Hiển thị ảo hóa (`VirtualizedConsole`)** — [ConsoleViewer.tsx](file:///c:/Users/Administrator/Desktop/SynoraDesk-main/frontend/src/components/common/ConsoleViewer.tsx):
  - Dùng `@tanstack/react-virtual` (`useVirtualizer` + `measureElement`) chỉ render các dòng đang nằm trong khung nhìn.
  - Cache phân tích ANSI giới hạn **4.096 dòng**, loại bỏ chuỗi OSC/CSI không phải SGR và giới hạn giá trị RGB 24-bit an toàn.
  - Hỗ trợ **Tạm dừng / Tiếp tục (Pause/Resume)** với hàng đợi tạm tối đa 5.000 dòng, **tìm kiếm debounce 150ms**, **thông báo số dòng đã lược bỏ** khi đầy bộ đệm, **xuất `.txt`**, và **auto-scroll thông minh** (không ép cuộn xuống khi người dùng đang kéo lên xem lịch sử).
  - Áp dụng thống nhất cho cả [ServerDetail.tsx](file:///c:/Users/Administrator/Desktop/SynoraDesk-main/frontend/src/pages/ServerDetail.tsx) và [ServerIDE.tsx](file:///c:/Users/Administrator/Desktop/SynoraDesk-main/frontend/src/components/common/ServerIDE.tsx).
- **Backpressure ở Backend** — [app.go](file:///c:/Users/Administrator/Desktop/SynoraDesk-main/app.go#L2453-L2535):
  - `consoleListener` giới hạn tối đa **4.096 dòng chờ** (`maxPendingConsoleLines`), cắt theo lô 512 dòng theo cơ chế `O(1)` amortized khi quá tải, phát sự kiện `server:console-dropped:<id>`, và có `Stop()` để hủy timer sạch sẽ khi ngắt kết nối.

---

### 2.2. File Engine & Large File Preview
- **Ngưỡng phân loại kích thước tệp** — [file_engine.go](file:///c:/Users/Administrator/Desktop/SynoraDesk-main/internal/api/file_engine.go), [fileThresholds.ts](file:///c:/Users/Administrator/Desktop/SynoraDesk-main/frontend/src/utils/fileThresholds.ts):
  - **Dưới 1 MiB**: Trình soạn thảo chuẩn (`standard`).
  - **1 – 5 MiB**: Trình soạn thảo chuẩn có bảo vệ hiệu năng, tắt minimap (`safeguard`).
  - **5 – 20 MiB**: Chế độ nhẹ, tắt minimap, word-wrap và colorization (`lightweight`).
  - **20 – 100 MiB**: Chế độ **Xem trước Tệp lớn** (`preview`, chỉ đọc theo đoạn 256 KiB).
  - **Trên 100 MiB**: Xem trước dạng stream hoặc tải xuống ngoài (`external_only`).
- **Preflight & Đọc theo đoạn (`PreflightServerFile`, `ReadServerFileChunk`)**:
  - Kiểm tra kích thước qua danh sách thư mục trước khi tải nội dung.
  - Đọc từng đoạn bằng HTTP `Range: bytes=start-end` (kèm phát hiện tệp nhị phân `IsLikelyBinary` với 0 allocation).
- **Large File Preview** — [LargeFilePreview.tsx](file:///c:/Users/Administrator/Desktop/SynoraDesk-main/frontend/src/components/common/LargeFilePreview.tsx):
  - Gắn nhãn **Chế độ Xem trước (Chỉ đọc)**, hỗ trợ chuyển đoạn trước/tiếp, nhảy nhanh theo `%` vị trí tệp, lọc nội dung trong đoạn hiện tại và tải xuống trực tiếp.
  - **Khóa tuyệt đối việc ghi đè** nội dung chưa đầy đủ từ chế độ xem trước lên tệp gốc.
- **Upload/Download dạng Stream & Hủy tác vụ**:
  - `UploadFileFromReader` stream multipart qua `io.Pipe` (không tạo `bytes.Buffer` giữ toàn bộ tệp trong RAM), phát tiến độ `file:transfer-progress`, hỗ trợ hủy qua `CancelFileTransfer(transferID)`.
  - `safeDownloadToFile` tải vào tệp tạm `.part`, xóa `.part` nếu lỗi/hủy và chỉ đổi tên sang tệp đích khi ghi hoàn tất, sử dụng `ResponseHeaderTimeout: 30s` thay cho timeout tổng 5 phút.

---

### 2.3. Tối ưu Monaco Editor
- **Lazy-load & Worker** — [monacoSetup.ts](file:///c:/Users/Administrator/Desktop/SynoraDesk-main/frontend/src/utils/monacoSetup.ts):
  - Nạp `monaco-editor` động khi mở trình soạn thảo, tách chunk Monaco (`~4.07 MB`) khỏi bundle khởi động chính (`~1.25 MB`).
  - Cấu hình `MonacoEnvironment.getWorker` cho `monaco-editor@0.57.0` (`editor`, `json`, `css`, `html`, `typescript`).
- **Vòng đời Editor & Bảo toàn dữ liệu chưa lưu** — [PteroMonacoEditor.tsx](file:///c:/Users/Administrator/Desktop/SynoraDesk-main/frontend/src/components/common/PteroMonacoEditor.tsx), [FileEditorTab.tsx](file:///c:/Users/Administrator/Desktop/SynoraDesk-main/frontend/src/components/common/FileEditorTab.tsx), [ServerIDE.tsx](file:///c:/Users/Administrator/Desktop/SynoraDesk-main/frontend/src/components/common/ServerIDE.tsx):
  - Sửa lỗi stale closure của `Ctrl+S` bằng `useRef`.
  - Lấy số dòng trực tiếp từ `model.getLineCount()` thay vì `content.split('\n').length` mỗi lần gõ phím.
  - Giải phóng `editor.dispose()` và `model.dispose()` khi đóng tab hoặc unmount; theo dõi số lượng editor đang hoạt động qua `getActiveEditorCount()`.
  - Debounce `400ms` lưu trạng thái tab trong `ServerIDE` (chỉ lưu metadata đường dẫn, không `JSON.stringify` nội dung tệp mỗi phím bấm).

---

### 2.4. WebSocket & Mạng
- **[websocket.go](file:///c:/Users/Administrator/Desktop/SynoraDesk-main/internal/api/websocket.go)**:
  - Tuần tự hóa mọi thao tác ghi WebSocket qua `writeMu` với `SetWriteDeadline`, tránh race condition khi đóng kết nối hoặc gửi auth.
  - Thêm **exponential backoff + jitter (±25%)** từ `2s` đến `30s`, tự reset về `2s` khi refresh token thành công.
  - Không phát `OnError` giả khi người dùng chủ động đóng kết nối.
- **[app.go](file:///c:/Users/Administrator/Desktop/SynoraDesk-main/app.go#L2560-L2705)**:
  - Thay thế slot đơn bằng bảng `wsConns` khóa theo `(panelID, serverID)`, cho phép nhiều server/tab chạy độc lập; `DisconnectServerConsoleByID(serverID)` chỉ đóng đúng server đó.
  - Giải phóng `a.wsMu` trước khi gọi HTTP `GetWebSocketAuth`.
- **[client.go](file:///c:/Users/Administrator/Desktop/SynoraDesk-main/internal/api/client.go#L243-L260)**:
  - Chỉ tự động retry các phương thức idempotent (`GET`, `HEAD`, `OPTIONS`), tránh lặp lại các lệnh ghi (`POST`/`PUT`/`DELETE`) khi server quá tải.

---

### 2.5. Quản lý Tài nguyên & Chẩn đoán (`internal/resource`)
- **[manager.go](file:///c:/Users/Administrator/Desktop/SynoraDesk-main/internal/resource/manager.go)** & **[process_windows.go](file:///c:/Users/Administrator/Desktop/SynoraDesk-main/internal/resource/process_windows.go)**:
  - Cung cấp worker pool giới hạn (`RunBounded`, mặc định 4 worker) dùng cho `GetDashboardStats`.
  - Theo dõi tách biệt **Tổng RAM tiến trình OS** (`WorkingSetSize` & `PrivateUsage` qua Windows `GetProcessMemoryInfo`) với **Go Heap** (`runtime.ReadMemStats`), kèm `% CPU`, số goroutine, số WebSocket hoạt động, số tác vụ truyền tệp và tác vụ nền đang chờ.
- Hiển thị trực tiếp trong mục **Runtimes & Tài nguyên** của [SystemDiagnosticsModal.tsx](file:///c:/Users/Administrator/Desktop/SynoraDesk-main/frontend/src/components/common/SystemDiagnosticsModal.tsx#L782-L793).

---

## 3. Kết quả Kiểm thử & Benchmark

### Kiểm thử tự động (Đều PASS trên cả build thường và `-tags debug`)
- `go vet ./...` và `go vet -tags debug ./...`: **0 lỗi**.
- `pterodesk`: PASS (bao gồm `TestConsoleListenerBoundedBackpressureAndStop` — nạp 100.000 dòng tốc độ cao, hàng đợi giữ đúng trần 4.096 dòng, không rò rỉ goroutine).
- `pterodesk/internal/api`: PASS (bao gồm `TestClassifyFileModeAndThresholds`, `TestIsLikelyBinary`, `TestReadFileChunkRangeAndUnicodeIntegrity`, `TestUploadFileFromReaderStreamingAndCancel`, `TestHTTPClientNonIdempotentNoRetry`).
- `pterodesk/internal/resource`: PASS (`TestResourceManagerBoundedPoolAndSnapshot` — 80 tác vụ giới hạn đúng tối đa 4 worker, không rò rỉ goroutine).
- `pterodesk/internal/security`, `pterodesk/internal/panel`, `pterodesk/internal/logger`: PASS.

### Số liệu Benchmark (`Intel(R) Core(TM) i7-7600U CPU @ 2.80GHz`, Windows amd64)

| Benchmark | Kết quả đo được | Cấp phát bộ nhớ |
| --- | --- | --- |
| `BenchmarkConsoleListenerIngest100k-4` | **1,684,833 ns/op** (~1.68 ms / 100.000 dòng) | **240,209 B/op**, **18 allocs/op** |
| `BenchmarkUploadFileFromReader_1MB-4` | **1,615,649 ns/op** (~1.62 ms / 1 MiB stream) | **43,771 B/op** (~42.7 KiB), **338 allocs/op** |
| `BenchmarkIsLikelyBinary-4` | **370.4 ns/op** | **0 B/op**, **0 allocs/op** |
| `BenchmarkResourceManagerSubmit-4` | **85.57 ns/op** | **0 B/op**, **0 allocs/op** |

### Kết quả Build (`.\build.ps1 -Target all -WithMsi`)
- Frontend (`tsc && vite build`): bundle chính `1,249.63 kB` (`289.41 kB` gzip), chunk Monaco lazy-load `4,075.31 kB` (`1,052.42 kB` gzip), 5 worker tách riêng.
- Production: `build/bin/pterodesk.exe` và `build/bin/SynoraDesk-v1.06A-Windows-x64.exe` (`31.97 MB`).
- Installer: `build/bin/SynoraDesk-Installer-v1.06A-x64.msi` (`9.55 MB`).
- Dev: `build/bin/SynoraDesk-v1.06A-Dev.exe` (`41.95 MB`).

---

## 4. Lưu ý & Hướng phát triển tiếp theo
- Khi thêm/đổi các method IPC mới trong `app.go` mà muốn có type sinh tự động trong `frontend/wailsjs/go/main/App.ts`, chạy lại `wails generate module` (khi build bằng `build.ps1` mặc định dùng `-skipbindings` để tăng tốc).
- Nên chạy kiểm thử tải dài hạn (8–24 giờ) kết hợp với node Wings thực tế và theo dõi mục **Runtimes & Tài nguyên** trong Diagnostics để kiểm chứng độ ổn định của WebView2 qua thời gian dài.
