# Đóng góp cho SynoraDesk

Cảm ơn bạn đã quan tâm và muốn đóng góp cho **SynoraDesk**!

## Yêu cầu môi trường

Do SynoraDesk hiện sử dụng các API riêng của Windows (Windows DPAPI, chẩn đoán Windows Registry và Edge WebView2), việc phát triển và build đầy đủ cần thực hiện trên **Windows (x64)**:

- **Go:** 1.23+ (module nhắm tới Go 1.26)
- **Node.js:** 24+ (kèm `npm`)
- **Wails CLI v2:** `go install github.com/wailsapp/wails/v2/cmd/wails@latest`
- **Microsoft Edge WebView2 Runtime**

Xem chi tiết thiết lập môi trường và lệnh build tại [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

## Bắt đầu nhanh

1. **Fork** repository trên GitHub (`synoraww/SynoraDesk`).
2. **Clone** bản fork về máy:
   ```powershell
   git clone https://github.com/<tai-khoan-cua-ban>/SynoraDesk.git
   cd SynoraDesk
   ```
3. **Cài đặt thư viện:**
   ```powershell
   go mod download
   cd frontend; npm ci; cd ..
   ```

## Quy trình tạo nhánh (Branching)

Tạo một nhánh riêng từ `main` cho mỗi thay đổi:

- `feat/<mo-ta-ngan>` — tính năng mới hoặc cải tiến
- `fix/<mo-ta-ngan>` — sửa lỗi
- `docs/<mo-ta-ngan>` — cập nhật tài liệu
- `refactor/<mo-ta-ngan>` — tái cấu trúc mã nguồn không đổi hành vi

## Quy ước Commit

Sử dụng chuẩn [Conventional Commits](https://www.conventionalcommits.org/) ngắn gọn, rõ nghĩa:

```text
<type>(<scope-tuy-chon>): <tom-tat-ngan>
```

Các loại phổ biến: `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `security`.

## Kiểm tra trước khi gửi Pull Request

Trước khi mở PR, vui lòng đảm bảo các bước sau đều thành công trên máy:

1. **Kiểm tra TypeScript & build Frontend:**
   ```powershell
   cd frontend
   npm run build
   ```
2. **Chạy unit test Backend Go:**
   ```powershell
   go test -v ./...
   ```
3. **Build đầy đủ Wails desktop (khuyên dùng):**
   ```powershell
   wails build -platform windows/amd64 -s
   ```

## Quy trình Pull Request

1. Giữ mỗi PR tập trung vào một vấn đề hoặc tính năng duy nhất.
2. Cập nhật tài liệu liên quan nếu bạn thay đổi hành vi, cấu hình hoặc lệnh.
3. Mô tả rõ nội dung thay đổi, lý do thực hiện và cách đã kiểm thử trong mô tả PR.
4. Đảm bảo workflow CI (`.github/workflows/ci.yml`) vượt qua trên nhánh của bạn.
