# Aurora Hotel — Hệ thống Quản lý Khách sạn & Đặt phòng

Dự án đồ án xây dựng hệ thống quản lý khách sạn và đặt phòng trực tuyến (Full-stack JavaScript: Node.js + Express + SQLite ở Backend và React + Vite + Tailwind CSS theo phong cách Traveloka UI ở Frontend).

## Kiến trúc hệ thống

- **Backend (`backend/`):** Express 5 + SQLite 3 (5 bảng có khóa ngoại: `users`, `room_types`, `rooms`, `bookings`, `payments`), xác thực JWT, mã hóa mật khẩu `bcryptjs` và phân quyền 3 vai trò (`authorizeRoles`).
- **Frontend (`frontend/`):** React 19 + React Router 7 + Tailwind CSS v4 + Lucide Icons + Recharts (biểu đồ thống kê) + React Hot Toast (thông báo), sử dụng `Temporal.PlainDate` cho tính ngày chính xác theo lịch địa phương.
- **Thanh toán & Hóa đơn:** Tích hợp mã QR chuyển khoản VietQR động mô phỏng (`img.vietqr.io`) và xuất hóa đơn bản in chuẩn A4 (`window.print()`).

```text
/
├── backend/
│   ├── database/
│   │   ├── hotel.db          # CSDL SQLite (tự sinh khi chạy seed hoặc server)
│   │   ├── schema.sql        # Định nghĩa 5 bảng có khóa ngoại & RBAC
│   │   └── seed.js           # Khởi tạo tài khoản mẫu, phòng & 4 tháng dữ liệu đơn
│   ├── src/
│   │   ├── config/db.js      # Kết nối SQLite & quản lý transaction
│   │   ├── controllers/      # authController, roomController, bookingController, adminController
│   │   ├── middlewares/      # Xác thực JWT & phân quyền authorizeRoles
│   │   ├── routes/           # /api/auth, /api/rooms, /api/room-types, /api/bookings, /api/admin
│   │   ├── utils/            # Xử lý ngày YYYY-MM-DD
│   │   └── server.js         # Entry point (Port 5000)
│   └── package.json
├── frontend/
│   ├── public/               # Favicon & ảnh Hero Banner khách sạn
│   ├── src/
│   │   ├── components/       # Navbar, RoomCard, ProtectedRoute, Dialogs, VietQRModal, InvoiceModal
│   │   ├── context/          # AuthContext (lưu phiên JWT & vai trò)
│   │   ├── pages/            # Home, RoomDetail, Login, Register, MyBookings, AdminDashboard
│   │   ├── services/api.js   # Cấu hình Axios trỏ về http://localhost:5000/api
│   │   ├── utils/            # Temporal.PlainDate, validation, icons, polyfills
│   │   └── App.jsx           # Định tuyến & Toaster
│   └── package.json
└── README.md
```

## Chức năng theo 3 vai trò (RBAC)

- **Khách hàng (`guest`):**
  - Tìm phòng trống theo ngày nhận/trả, số khách, lọc theo hạng phòng, khoảng giá và sắp xếp theo giá.
  - Xem chi tiết phòng, kiểm tra lịch đã đặt, tự động tính tổng tiền và đặt phòng.
  - Quản lý *Đơn đặt phòng của tôi*: lọc theo trạng thái, hủy đơn chờ/đã xác nhận, thanh toán mã VietQR mô phỏng và in hóa đơn A4.
- **Lễ tân (`staff`):**
  - Truy cập khu vực điều hành (`/admin`) với menu dành riêng cho lễ tân.
  - Xem và tìm kiếm toàn bộ đơn đặt phòng; thực hiện duyệt đơn, check-in, check-out, xác nhận thanh toán, hủy đơn và in hóa đơn.
  - Theo dõi và cập nhật nhanh tình trạng phòng (`Phòng trống`, `Đang có khách`, `Đang bảo trì`).
- **Quản trị viên (`admin`):**
  - Toàn quyền nghiệp vụ của lễ tân, kèm tab **Tổng quan** (4 thẻ KPI và 2 biểu đồ Recharts: doanh thu theo tháng & tỷ lệ đơn theo trạng thái).
  - **Quản lý Phòng** (thêm/sửa/xóa phòng) và **Quản lý Loại phòng** (CRUD loại phòng, bảo vệ ràng buộc khóa ngoại khi xóa).
  - **Quản lý Người dùng**: tìm kiếm, lọc vai trò, thêm nhân viên mới, đổi vai trò và khóa/mở khóa tài khoản (chặn tự hạ quyền hoặc tự khóa chính mình).

## Tài khoản kiểm thử (Dữ liệu mẫu)

| Vai trò | Email | Mật khẩu | Quyền hạn chính |
| :--- | :--- | :--- | :--- |
| **Quản trị viên (`admin`)** | `admin@hotel.com` | `123456` | Toàn quyền thống kê, phòng, loại phòng, đơn đặt và người dùng |
| **Lễ tân (`staff`)** | `letan@hotel.com` | `123456` | Duyệt đơn, check-in/out, thanh toán, in hóa đơn và đổi trạng thái phòng |
| **Khách hàng (`guest`)** | `khach@gmail.com` | `123456` | Tìm phòng, đặt phòng, thanh toán VietQR, xem/hủy đơn và in hóa đơn |

## Hướng dẫn cài đặt & khởi chạy

Yêu cầu môi trường: **Node.js >= 18** (khuyến nghị Node 20/22/24).

### 1. Khởi chạy Backend (Port 5000)

```bash
cd backend
npm install
npm run seed
npm start
```

> Ghi chú: Lệnh `npm run seed` khởi tạo 3 tài khoản mẫu, 4 hạng phòng, 12 phòng và 15 đơn đặt phòng phân bổ trong 4 tháng gần nhất. Để chạy tự động reload khi phát triển, dùng `npm run dev`.

### 2. Khởi chạy Frontend (Port 5173)

Mở terminal mới tại thư mục gốc dự án:

```bash
cd frontend
npm install
npm run dev
```

Truy cập ứng dụng tại: **http://localhost:5173**

## Các API chính

- **Auth:** `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`
- **Phòng & Loại phòng:** `GET /api/rooms`, `GET /api/rooms/:id`, `GET /api/room-types`, `POST/PUT/DELETE /api/room-types` (`admin`)
- **Đặt phòng (`guest`+):** `POST /api/bookings`, `GET /api/bookings/my`, `PATCH /api/bookings/:id/cancel`
- **Quản trị & Lễ tân:**
  - `GET /api/admin/bookings`, `PATCH /api/admin/bookings/:id/status`, `PATCH /api/admin/bookings/:id/payment`, `GET /api/admin/rooms`, `PATCH /api/admin/rooms/:id/status` (`admin`, `staff`)
  - `GET /api/admin/stats`, `POST/PUT/DELETE /api/admin/rooms`, `GET/POST /api/admin/users`, `PATCH /api/admin/users/:id/role`, `PATCH /api/admin/users/:id/status` (`admin`)
