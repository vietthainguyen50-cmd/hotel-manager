# Aurora Hotel — Hệ thống Quản lý Khách sạn & Đặt phòng

Ứng dụng full-stack quản lý khách sạn và đặt phòng trực tuyến (Node.js + Express + SQLite ở Backend; React + Vite + Tailwind CSS theo phong cách Traveloka UI ở Frontend).

## Tính năng chính

- **Khách hàng (`guest`):** Tìm phòng trống theo ngày/số khách/hạng phòng/giá, đặt phòng với kiểm tra chống trùng lịch phía server, thanh toán mã **VietQR** (tự động tính số tiền còn lại nếu đã cọc), hủy đơn và in hóa đơn A4.
- **Lễ tân (`staff`):**
  - Tạo đơn trực tiếp tại quầy (**Walk-in**) kèm **CCCD/Hộ chiếu**, tùy chọn check-in ngay và thu tiền cọc ban đầu.
  - Duyệt đơn, check-in/check-out (tự đồng bộ trạng thái phòng và khóa chuyển thủ công sang `occupied`), đánh dấu **Không đến (`no_show`)** để giải phóng quỹ phòng.
  - Quản lý **Sổ giao dịch thanh toán**: đặt cọc (`deposit`), thanh toán (`payment`), hoàn tiền (`refund`) và tự đồng bộ trạng thái `unpaid` / `partial` / `paid` / `refunded`.
  - Thêm/xóa **Dịch vụ phát sinh & Phụ thu** (`booking_charges`), gia hạn ngày hoặc đổi phòng ngay cả khi đang lưu trú (`checked_in`), và xem lịch phòng trực quan theo timeline.
- **Quản trị viên (`admin`):**
  - Toàn quyền lễ tân, kèm **Bảng điều khiển KPI khách sạn** (Tỷ lệ lấp đầy `Occupancy`, Giá phòng TB `ADR`, `RevPAR`, Thực thu theo kỳ) và biểu đồ Recharts.
  - Xuất báo cáo **CSV chuẩn UTF-8 BOM** (mở tiếng Việt chuẩn trong Excel): danh sách đơn, giao dịch doanh thu, danh sách khách lưu trú kèm CCCD.
  - CRUD Phòng, Loại phòng và Quản lý người dùng (phân quyền, khóa/mở khóa tài khoản).

## Công nghệ sử dụng

- **Backend (`backend/`):** Node.js, Express 5, SQLite 3 (7 bảng có khóa ngoại: `users`, `room_types`, `rooms`, `bookings`, `payments`, `booking_charges`, `payment_transactions`), JWT, `bcryptjs`, `multer`, test tích hợp bằng `node:test`.
- **Frontend (`frontend/`):** React 19 (lazy-load trang quản trị), React Router 7, Tailwind CSS v4, Lucide Icons, Recharts, React Hot Toast, `Temporal.PlainDate`, `oxlint`.

## Tài khoản kiểm thử (Dữ liệu mẫu)

| Vai trò | Email | Mật khẩu |
| :--- | :--- | :--- |
| **Quản trị viên (`admin`)** | `admin@hotel.com` | `123456` |
| **Lễ tân (`staff`)** | `letan@hotel.com` | `123456` |
| **Khách hàng (`guest`)** | `khach@gmail.com` | `123456` |

## Cài đặt & Khởi chạy cục bộ

Yêu cầu: **Node.js >= 18** (khuyến nghị Node 20/22).

### 1. Backend (Port 5000)

```bash
cd backend
npm install
npm run seed   # Khởi tạo dữ liệu mẫu (3 tài khoản, 4 hạng phòng, 12 phòng, đơn mẫu)
npm run dev    # Chạy chế độ phát triển (tự reload) hoặc npm start
```

Chạy kiểm thử tự động (dùng SQLite tạm trong `os.tmpdir()`, không chạm tới `hotel.db`):

```bash
cd backend
npm test
```

### 2. Frontend (Port 5173)

```bash
cd frontend
npm install
npm run dev    # http://localhost:5173
```

Kiểm tra lint và build production:

```bash
cd frontend
npm run lint
npm run build
```

## Triển khai nhanh (Render + Vercel)

- **Backend trên Render (Web Service):**
  - Root Directory: `backend`, Build Command: `npm install`, Start Command: `npm start`.
  - Biến môi trường bắt buộc: `NODE_ENV=production`, `JWT_SECRET=<chuỗi bí mật dài>`, `CLIENT_URL=https://<domain-vercel>`.
  - Gắn Persistent Disk (ví dụ `/var/data`) và đặt `DB_PATH=/var/data/hotel.db` để giữ dữ liệu SQLite qua các lần deploy; chạy `npm run seed` một lần trong Shell để tạo tài khoản quản trị ban đầu.
- **Frontend trên Vercel:**
  - Root Directory: `frontend`, Framework Preset: `Vite`, Output Directory: `dist`.
  - Biến môi trường: `VITE_API_URL=https://<domain-render>/api`.
