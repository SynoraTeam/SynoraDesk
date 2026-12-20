<div align="center">


<br /><br />

<img src="logo.png" alt="SynoraDesk Icon" width="72" height="72" align="absmiddle" />

# SynoraDesk

### Ứng dụng Desktop Windows gốc cho **Pterodactyl Panel** *(Hỗ trợ API v1 & v2)*

*Quản trị máy chủ, theo dõi Console thời gian thực và lập trình trực tiếp trên Server IDE — nhanh, gọn, bảo mật cấp phần cứng.*

<img src="assets/banner.png" alt="SynoraDesk Banner" width="100%" />

<br />

<a href="https://github.com/synoraww/SynoraDesk/releases">
  <img src="https://img.shields.io/github/v/release/synoraww/SynoraDesk?include_prereleases&style=for-the-badge&color=E83854&label=Phi%C3%AAn%20b%E1%BA%A3n" alt="Phiên bản mới nhất" />
</a>
<img src="https://img.shields.io/badge/N%E1%BB%81n%20t%E1%BA%A3ng-Windows%2010%20%7C%2011%20(x64)-9E1B32?style=for-the-badge&logo=windows&logoColor=white" alt="Windows 10/11" />
<img src="https://img.shields.io/badge/Pterodactyl-API%20v1%20%26%20v2-10B981?style=for-the-badge" alt="Pterodactyl API v1 & v2" />
<img src="https://img.shields.io/badge/Backend-Go%20%2B%20Wails%20v2-00ADD8?style=for-the-badge&logo=go&logoColor=white" alt="Go + Wails v2" />
<img src="https://img.shields.io/badge/Frontend-React%2019%20%2B%20Monaco-61DAFB?style=for-the-badge&logo=react&logoColor=black" alt="React 19 + Monaco" />
<img src="https://img.shields.io/badge/B%E1%BA%A3o%20m%E1%BA%ADt-TPM%202.0%20%2B%20DPAPI-8B5CF6?style=for-the-badge" alt="TPM 2.0 + DPAPI" />

<br />

[✨ Tính năng](#-tính-năng-nổi-bật) •
[💻 Server IDE](#-server-ide-tích-hợp) •
[🛡️ Bảo mật](#%EF%B8%8F-bảo-mật-cấp-phần-cứng) •
[🖼️ Giao diện](#%EF%B8%8F-hình-ảnh-thực-tế) •
[⌨️ Phím tắt](#%EF%B8%8F-phím-tắt-nhanh) •
[🚀 Cài đặt](#-cài-đặt--sử-dụng) •
[🏗️ Kiến trúc](#%EF%B8%8F-kiến-trúc-hệ-thống)

</div>

---

## 🌟 Giới thiệu

**SynoraDesk** là ứng dụng Windows Desktop chuyên dụng dành cho quản trị viên hệ thống, nhà phát triển và người vận hành hạ tầng **Pterodactyl Panel**. Thay vì phải mở hàng chục tab trình duyệt nặng nề, SynoraDesk gom toàn bộ **đa Panel, Console thời gian thực, trình quản lý tệp, Server IDE chuẩn VS Code và bộ công cụ Admin API** vào một không gian làm việc duy nhất, mượt mà và an toàn tuyệt đối.

> [!NOTE]
> Dự án được phát triển vibecoded cùng **Antigravity**, tập trung tối đa vào tốc độ phản hồi, trải nghiệm desktop gốc và kiến trúc bảo mật nhiều lớp.

---

## 🔥 Vì sao chọn SynoraDesk?

| Tiêu chí | Trình duyệt Web truyền thống | 🦅 SynoraDesk |
|---|---|---|
| **Quản lý nhiều Panel** | Phải mở nhiều tab, đăng nhập lặp lại | Chuyển đổi tức thì giữa nhiều Panel & tài khoản trong 1 cửa sổ |
| **Console tải log lớn** | Dễ lag hoặc đơ tab khi log chạy nhanh | Ring Buffer giới hạn bộ nhớ + Virtualized ANSI 24-bit TrueColor |
| **Chỉnh sửa mã nguồn** | Trình sửa web cơ bản, khó mở nhiều tệp | **Server IDE tích hợp Monaco**, nhiều tab, Icon Pack & bảng **Problems** |
| **Đa nhiệm nhiều màn hình** | Kéo tách tab rời rạc | **Cửa sổ phụ độc lập** (Detached Window) kèm bàn giao phiên mở khóa 1 lần |
| **Bảo mật API Key** | Lưu phiên trình duyệt / cookie | Mã hóa phần cứng **TPM 2.0 + Windows DPAPI + Argon2id** (`SDPASS1`) |

---

## ✨ Tính năng nổi bật

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>🔌 Hỗ trợ toàn diện Pterodactyl API v1 &amp; v2</h3>
      Tự động nhận diện giao thức và phiên bản Panel (<code>API v1</code> / <code>API v2</code>) qua header &amp; cấu trúc endpoint, kèm tùy chọn chọn thủ công. Hỗ trợ catalog Eggs phẳng &amp; Tags của v2 với cơ chế tương thích ngược mượt mà cho v1.
    </td>
    <td width="50%" valign="top">
      <h3>⚡ Console thời gian thực &amp; Giám sát tài nguyên</h3>
      Kết nối trực tiếp Wings WebSocket, hiển thị log màu ANSI 24-bit TrueColor / 256-color sắc nét, lọc log tức thì, lưu lịch sử lệnh, theo dõi CPU / RAM / Ổ đĩa / Mạng và điều khiển nguồn máy chủ nhanh chóng.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>🗂️ Quản lý tệp tốc độ cao</h3>
      Duyệt cây thư mục, tải lên / tải xuống, nén / giải nén, kéo thả, xem trước tệp dung lượng lớn (<code>LargeFilePreview</code>) không gây treo giao diện và clipboard <strong>Copy / Cut / Paste</strong> dùng chung toàn cục.
    </td>
    <td width="50%" valign="top">
      <h3>🪟 Đa Tab &amp; Cửa sổ phụ độc lập</h3>
      Thanh tiêu đề hợp nhất gọn gàng (<code>36px</code>), thẻ thông tin nhanh máy chủ ngay trên Sidebar chính, và khả năng tách bất kỳ máy chủ hoặc trình soạn thảo tệp nào ra cửa sổ riêng.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>🏛️ Bộ công cụ Quản trị (Application API)</h3>
      Quản lý đầy đủ <strong>Nodes, Locations, Nests, Eggs, Allocations, Databases, Servers, Users</strong> và <strong>Panel Settings</strong> ngay trong ứng dụng nếu tài khoản có Application API Key.
    </td>
    <td width="50%" valign="top">
      <h3>🔄 Tự động cập nhật &amp; Tùy biến giao diện</h3>
      Kiểm tra bản phát hành GitHub tự động, hiển thị ghi chú cập nhật bằng <strong>Markdown</strong>, tải &amp; cài đặt trực tiếp <code>.msi</code>/<code>.exe</code> (có nút <em>Bỏ qua phiên bản này</em>). Hỗ trợ Dark/Light mode, hình nền tùy chỉnh và song ngữ Việt / Anh.
    </td>
  </tr>
</table>

---

## 💻 Server IDE tích hợp

Biến SynoraDesk thành một **IDE nhẹ** ngay bên trong từng máy chủ:

- **Trình soạn thảo Monaco Editor**: Tô màu cú pháp cho hàng chục ngôn ngữ (PHP, JS/TS, Go, Python, YAML, JSON, Shell, Docker, SQL, ...), hỗ trợ phím tắt `Ctrl + S` và chỉnh cỡ chữ độc lập (`10px` – `24px`) cho từng trình soạn thảo.
- **Bộ Icon Pack tùy chọn**: Chuyển nhanh 3 phong cách biểu tượng tệp (**MAT** Material / **MIN** Minimal / **CLS** Classic) ngay trên thanh Explorer.
- **Bảng `Problems` trực tiếp**: Tự động thu thập lỗi và cảnh báo từ Monaco theo thời gian thực — bấm vào bất kỳ dòng lỗi nào để nhảy ngay tới đúng tệp và `[dòng, cột]`.
- **Console chia khung linh hoạt**: Chuyển đổi bố cục Terminal ở dưới hoặc bên phải, kéo chỉnh kích thước mượt mà và khóa bố cục khi cần.

---

## 🛡️ Bảo mật cấp phần cứng

SynoraDesk được thiết kế theo nguyên tắc **phòng thủ nhiều lớp (Defense-in-Depth)** để bảo vệ API Key của bạn:

- **Không bao giờ lưu khóa dạng văn bản thuần**: Mọi API Key và thông tin nhạy cảm đều được mã hóa bằng **Windows DPAPI + TPM 2.0** (`SDTPM2`), và khi bật Khóa ứng dụng sẽ bọc thêm lớp **AES-256-GCM dẫn xuất từ Argon2id** (`SDPASS1`).
- **Khóa phiên & Chống dò mật khẩu**: Hỗ trợ PIN 4/6/8 số hoặc Mật khẩu, tự khóa khi không hoạt động, khóa tạm thời chống brute-force và tùy chọn tự xóa dữ liệu khi nhập sai quá số lần cho phép.
- **Bàn giao phiên an toàn cho cửa sổ phụ**: Khi cửa sổ chính đã mở khóa, cửa sổ phụ nhận mã bàn giao mã hóa DPAPI/TPM dùng **đúng 1 lần** (tự xóa ngay lập tức và hết hạn sau 30 giây).
- **Chẩn đoán hệ thống tích hợp**: Kiểm tra nhanh trạng thái TPM 2.0 / DPAPI, tính toàn vẹn SQLite WAL, độ trễ & TLS của Panel và xuất báo cáo ẩn danh.

> [!IMPORTANT]
> Xem chi tiết kiến trúc mã hóa, mô hình mối đe dọa và báo cáo rà soát bảo mật tại [SECURITY_AUDIT.md](SECURITY_AUDIT.md).

---

## ⌨️ Phím tắt nhanh

| Phím tắt | Chức năng |
|---|---|
| `Alt` *(nhấn đơn)* | Bật / Ẩn thanh trạng thái (**Status Bar**) ở đáy màn hình |
| `Ctrl + S` | Lưu tệp đang chỉnh sửa trong Server IDE / Monaco Editor |
| `Ctrl + +` / `Ctrl + -` | Phóng to / Thu nhỏ giao diện |
| `Ctrl + 0` | Đặt lại tỷ lệ thu phóng về `100%` |
| `F5` | Làm mới dữ liệu trang hiện tại và đo lại độ trễ Panel |
| `F2` | Đổi tên tệp / thư mục đang chọn trong IDE Explorer |
| `Ctrl + C` / `Ctrl + X` | Sao chép / Cắt tệp trong IDE Explorer |

---

## 🖼️ Hình ảnh thực tế

<p align="center">
  <img src="assets/4.png" alt="Giao diện tổng quan SynoraDesk" width="100%" />
  <br />
  <strong>Giao diện tổng quan SynoraDesk</strong>
</p>

<p align="center">
  <img src="assets/3.png" alt="Bảng điều khiển Dashboard" width="100%" />
  <br />
  <strong>Bảng điều khiển tổng quan (Dashboard)</strong>
</p>

<p align="center">
  <img src="assets/2.png" alt="Quản lý máy chủ" width="100%" />
  <br />
  <strong>Quản lý máy chủ &amp; Tài nguyên thời gian thực</strong>
</p>

<p align="center">
  <img src="assets/1.png" alt="Application API" width="100%" />
  <br />
  <strong>Quản trị hệ thống qua Application API</strong>
</p>

---

## 🏗️ Kiến trúc hệ thống

```mermaid
flowchart TD
    UI["React 19 + TypeScript + Monaco IDE"] <-->|"Wails v2 IPC Bindings"| APP["Go Backend (Domain-split App)"]
    APP --> REST["Pterodactyl Client & Application API (v1 / v2)"]
    APP --> WS["Wings WebSocket Console & Telemetry"]
    APP --> DB["SQLite (WAL Mode)"]
    APP --> SEC["Windows DPAPI + TPM 2.0 + Argon2id"]
    APP --> UPD["GitHub Releases Auto-Updater"]
```

| Thành phần | Công nghệ sử dụng |
|---|---|
| **Khung ứng dụng** | Wails v2 + Microsoft WebView2 |
| **Backend** | Go (tách gọn theo miền nghiệp vụ: `app.go`, `app_security.go`, `app_panels.go`, `app_servers.go`, `app_files.go`, `app_admin.go`, `app_console.go`, `app_updater.go`, `app_diagnostics.go`) |
| **Frontend** | React 19, TypeScript, Vite, Zustand, TanStack Virtual |
| **Trình soạn thảo** | Monaco Editor (`@monaco-editor/react`) |
| **Cơ sở dữ liệu** | SQLite (chế độ WAL) |
| **Mã hóa** | Windows DPAPI + TPM 2.0 + Argon2id / AES-256-GCM |

---

## 🚀 Cài đặt & Sử dụng

### Yêu cầu hệ thống
- **Windows 10 / 11 (64-bit)** có sẵn **Microsoft Edge WebView2 Runtime**.
- *(Nếu tự build từ mã nguồn)*: **Go 1.25+**, **Node.js 20+ & npm**, **Wails v2 CLI**.

### Cách 1: Tải bản dựng sẵn (Khuyên dùng)
1. Truy cập trang [GitHub Releases](https://github.com/synoraww/SynoraDesk/releases).
2. Tải bản chạy trực tiếp `.exe` (Portable) hoặc bộ cài `.msi` mới nhất.
3. Mở **SynoraDesk**, thêm đường dẫn Pterodactyl Panel và API Key để bắt đầu.

<p align="center">
  <a href="https://github.com/synoraww/SynoraDesk/releases">
    <img src="https://img.shields.io/badge/T%E1%BA%A3i%20ngay-B%E1%BA%A3n%20ph%C3%A1t%20h%C3%A0nh%20m%E1%BB%9Bi%20nh%E1%BA%A5t-2563EB?style=for-the-badge&logo=windows&logoColor=white" alt="Tải bản phát hành mới nhất" />
  </a>
</p>

### Cách 2: Tự build từ mã nguồn

```powershell
git clone https://github.com/synoraww/SynoraDesk.git
cd SynoraDesk

# Cài đặt thư viện
go mod download
npm --prefix frontend install

# Chạy chế độ phát triển (Dev)
wails dev
```

Build bản Production hoàn chỉnh (`.exe` Portable):

```powershell
.\build.ps1 -Target prod -BuildFrontend
```

Tệp thực thi sau khi build sẽ nằm tại `build/bin/SynoraDesk-v<version>-Windows-x64.exe`.

---

## 📚 Tài liệu dự án

| Tài liệu | Nội dung |
|---|---|
| [Kiến trúc hệ thống](docs/ARCHITECTURE.md) | Thiết kế tổng thể và ranh giới giữa Go Backend / React Frontend |
| [Hướng dẫn cài đặt](docs/INSTALLATION.md) | Thiết lập, kết nối Panel và cấu hình chi tiết |
| [Hướng dẫn phát triển](docs/DEVELOPMENT.md) | Quy trình lập trình, kiểm thử và đóng gói |
| [Hiệu năng & Độ ổn định](docs/PERFORMANCE_AND_STABILITY.md) | Cơ chế streaming tệp, ring buffer console và tối ưu bộ nhớ |
| [Chính sách bảo mật](SECURITY.md) | Phiên bản hỗ trợ, kênh báo cáo lỗ hổng và khuyến nghị an toàn |
| [Kiểm toán bảo mật](SECURITY_AUDIT.md) | Kiến trúc mã hóa DPAPI/TPM, mô hình mối đe dọa và các hạng mục bảo mật |
| [Lịch sử thay đổi](CHANGELOG.md) | Chi tiết tính năng và bản vá qua từng phiên bản |
| [Đóng góp dự án](CONTRIBUTING.md) | Quy chuẩn gửi PR và báo lỗi |

---

## 🤝 Đóng góp & Giấy phép

Mọi đóng góp, báo lỗi hoặc đề xuất tính năng mới đều rất được hoan nghênh! Vui lòng xem [CONTRIBUTING.md](CONTRIBUTING.md) trước khi gửi Pull Request.

Dự án được phát hành theo giấy phép ghi trong tệp [LICENSE](LICENSE).

---

<div align="center">

<img src="logo.png" alt="SynoraDesk" width="32" height="32" align="absmiddle" /> **SynoraDesk** — *Trải nghiệm quản trị Pterodactyl đỉnh cao trên Windows.*

Phát triển bởi **[Synora](https://github.com/synoraww)**

</div>
