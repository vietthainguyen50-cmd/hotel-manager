# Aurora Hotel — Hệ thống Quản lý Khách sạn & Đặt phòng

Ứng dụng full-stack quản lý khách sạn và đặt phòng trực tuyến (Node.js + Express 5 + SQLite 3 ở Backend; React 19 + Vite 8 + Tailwind CSS v4 theo phong cách Traveloka UI ở Frontend).

## Tính năng chính

### Khách hàng (`guest`)
- **Tìm kiếm & Xem phòng:** Lọc phòng trống theo ngày, số khách, hạng phòng và khoảng giá; xem **Gallery nhiều ảnh** (chuyển ảnh bằng nút/phím mũi tên) và **điểm đánh giá sao** từ khách đã lưu trú.
- **Báo giá động & Mã giảm giá (Voucher):** Tính giá tự động theo từng đêm (hỗ trợ **phụ thu cuối tuần đêm T6–T7** và **khoảng ngày/mùa cao điểm**), áp dụng mã giảm giá (`percent` / `fixed`, đơn tối thiểu, giảm tối đa, tổng lượt dùng và **giới hạn lượt dùng theo từng tài khoản `max_uses_per_user`**).
- **Đặt phòng an toàn:** Kiểm tra chống trùng lịch phía server trong transaction, thêm **Ghi chú / Yêu cầu đặc biệt (`guest_note`)**, hủy đơn (tự hoàn lượt dùng voucher cho tài khoản), và in hóa đơn A4.
- **Thanh toán VietQR:** Hiển thị cấu hình ngân hàng động từ backend; tự động polling mỗi 4 giây để xác nhận thanh toán tức thì khi nhận webhook.
- **Đánh giá & Tài khoản:** Gửi **đánh giá & chấm sao (1–5)** cho đơn đã hoàn thành (`completed`); quản lý hồ sơ/avatar, đổi mật khẩu và luồng **Quên / Đặt lại mật khẩu** qua email (hoặc link preview ở môi trường dev).

### Lễ tân (`staff`)
- **Đặt phòng trực tiếp (Walk-in):** Tạo đơn tại quầy kèm **CCCD/Hộ chiếu**, báo giá động/voucher trực tiếp, tùy chọn check-in ngay và thu tiền cọc ban đầu.
- **Vận hành lưu trú:** Duyệt đơn, check-in/check-out (tự đồng bộ trạng thái phòng và khóa chuyển thủ công sang `occupied`), đánh dấu **Không đến (`no_show`)** để giải phóng quỹ phòng.
- **Quản lý Buồng phòng (Housekeeping):** Theo dõi và cập nhật nhanh trạng thái vệ sinh (`clean` / `dirty` / `inspecting`). Khi check-out hoặc đổi phòng đang ở, phòng cũ tự chuyển sang `dirty`; hệ thống cảnh báo `409 ROOM_NOT_CLEAN` khi check-in vào phòng chưa sạch (có tùy chọn xác nhận bỏ qua).
- **Tài chính, Phụ thu & Lịch phòng:** Sổ giao dịch thanh toán (`deposit` / `payment` / `refund`), dịch vụ phát sinh & phụ thu (`booking_charges`), gia hạn ngày / đổi phòng ngay khi đang ở (`checked_in`), lịch phòng Timeline, và nút **Xác nhận QR** mô phỏng Webhook trong môi trường dev/demo.

### Quản trị viên (`admin`)
- Toàn quyền lễ tân, kèm:
  - **Dashboard KPI:** Tỷ lệ lấp đầy (`Occupancy`), Giá phòng TB (`ADR`), `RevPAR`, thực thu theo kỳ và biểu đồ Recharts.
  - **Xuất báo cáo CSV (UTF-8 BOM):** Danh sách đơn, giao dịch doanh thu, và danh sách khách lưu trú kèm CCCD (chống CSV injection, mở tiếng Việt chuẩn trong Excel).
  - **Quản lý Phòng, Loại phòng & Gallery:** CRUD đầy đủ, upload ảnh bìa và upload nhiều ảnh gallery (tối đa 6 ảnh/lượt).
  - **Khuyến mãi & Giá:** CRUD **Mã giảm giá** (kèm giới hạn tổng lượt và `max_uses_per_user`) và **Quy tắc giá linh hoạt** (`weekend` đêm T6–T7 / `date_range`).
  - **Quản lý Người dùng:** Phân quyền (`guest` / `staff` / `admin`), khóa/mở khóa tài khoản.
  - **Nhật ký hệ thống (Audit Log):** Theo dõi các thao tác nhạy cảm (booking, room, user, voucher, pricing rule, review, webhook) với bộ lọc theo thực thể và từ khóa hành động.

### Trợ lý AI & Tích hợp tự động
- **Chatbot AI (`@google/genai`):** Sử dụng **Function Calling** (`check_available_rooms`, `get_active_vouchers`) để tra cứu phòng trống theo khoảng ngày thực tế và voucher đang hoạt động từ SQLite; kèm chế độ fallback tự phân tích ngày (`YYYY-MM-DD` / `DD/MM`), số khách và từ khóa khuyến mãi, trả về nút `<Link>` đặt phòng trực tiếp.
- **Email tự động (`nodemailer`):** Gửi email xác nhận đặt phòng (không chặn luồng đặt) và email đặt lại mật khẩu; tự động chuyển sang log preview ra console nếu chưa cấu hình SMTP.
- **Payment Webhook (SePay / PayOS):** Endpoint `POST /api/webhooks/payment` xác thực secret bằng `crypto.timingSafeEqual`, bóc tách mã `DATPHONG<id>`, chống cộng tiền trùng (idempotent qua `external_ref`), tự động chuyển đơn `pending` → `confirmed` và ghi nhật ký hệ thống.

## Công nghệ & Kiến trúc

- **Backend (`backend/`):** Node.js, Express 5, SQLite 3 (**12 bảng** có khóa ngoại: `users`, `room_types`, `rooms`, `vouchers`, `bookings`, `payments`, `booking_charges`, `payment_transactions`, `audit_logs`, `pricing_rules`, `reviews`, `password_reset_tokens`; **15 chỉ mục**; tự migration idempotent), `helmet`, rate limiting (`/login`, `/register`, `/forgot-password`, `/chat`), JWT, `bcryptjs`, `multer`, `nodemailer`, `@google/genai`, kiểm thử bằng `node:test`.
- **Frontend (`frontend/`):** React 19, React Router 7, Tailwind CSS v4, Vite 8 (Rolldown `codeSplitting`, lazy-load toàn bộ tab quản trị & đồng bộ `/admin?tab=...`), Lucide Icons, Recharts, React Hot Toast, `Temporal.PlainDate`, `oxlint`.

```text
Hotel-mangager/
├── backend/
│   ├── database/          # schema.sql (12 bảng, 15 index), seed.js, hotel.db (local)
│   ├── src/
│   │   ├── config/        # db.js (singleton, transaction queue, migration)
│   │   ├── controllers/   # auth, booking, room, review, chat, webhook & admin/* (8 module)
│   │   ├── middlewares/   # authMiddleware (JWT + optional auth), rateLimitMiddleware
│   │   ├── routes/        # admin, auth, booking, chat, pricing, review, room, roomType, upload, webhook
│   │   ├── utils/         # auditLogger, pricingUtils, emailService, dateUtils
│   │   └── server.js
│   ├── tests/             # api.test.js (12) + phase2.test.js (8)
│   └── uploads/           # Ảnh avatar và room-types
└── frontend/
    └── src/
        ├── components/    # Dialogs, ChatWidget, VietQRModal, Timeline & admin/* (lazy tabs)
        ├── context/       # AuthContext (Provider), authContextInstance, useAuth
        ├── pages/         # Home, RoomDetail, MyBookings, Profile, Login, Register, Forgot/ResetPassword, AdminDashboard
        ├── services/      # api.js (axios + Bearer token + 401 listener)
        └── utils/         # dateUtils, paymentLabels, amenityIcons, formValidation, image, polyfills
```

## Tóm tắt API chính

| Nhóm | Endpoint tiêu biểu | Quyền |
| :--- | :--- | :--- |
| **Auth** | `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, `PUT /api/auth/profile`, `PUT /api/auth/change-password`, `POST /api/auth/forgot-password`, `POST /api/auth/reset-password` | Public / Auth |
| **Phòng & Loại phòng** | `GET /api/rooms`, `GET /api/rooms/:id`, `GET /api/room-types`, `POST/PUT/DELETE /api/room-types` | Public / Admin |
| **Đặt phòng** | `POST /api/bookings` (hỗ trợ `guest_note`, `voucher_code`), `GET /api/bookings/my`, `PATCH /api/bookings/:id/cancel` | Auth |
| **Giá động & Voucher** | `POST /api/pricing/quote`, `POST /api/vouchers/validate` (nhận diện user nếu có token) | Public / Optional Auth |
| **Đánh giá** | `GET /api/reviews?room_type_id=`, `POST /api/reviews`, `DELETE /api/admin/reviews/:id` | Public / Auth / Admin |
| **AI Chat & Upload** | `POST /api/chat`, `POST /api/upload/avatar`, `POST /api/upload/room-type-image`, `POST /api/upload/room-type-gallery` | Public / Auth / Admin |
| **VietQR & Webhook** | `GET /api/payments/vietqr-config`, `POST /api/webhooks/payment`, `POST /api/admin/bookings/:id/simulate-webhook` | Public / Secret / Staff+ |
| **Admin & Lễ tân** | `/api/admin/bookings*` (walk-in, status, modify, payments, charges), `/api/admin/rooms*` (status, housekeeping), `/api/admin/stats`, `/api/admin/reports/export`, `/api/admin/users*`, `/api/admin/vouchers*`, `/api/admin/pricing-rules*`, `/api/admin/audit-logs` | Staff+ / Admin |

## Biến môi trường

### Backend (`backend/.env` — mẫu tại `backend/.env.example`)

| Biến | Bắt buộc | Mặc định / Ghi chú |
| :--- | :--- | :--- |
| `PORT` | Không | `5000` |
| `JWT_SECRET` | **Có** (prod) | Chuỗi bí mật ký JWT (dev có fallback nội bộ) |
| `CLIENT_URL` | Không | `http://localhost:5173` (hỗ trợ nhiều origin, cách nhau bởi dấu phẩy) |
| `DB_PATH` | Không | `backend/database/hotel.db` |
| `GEMINI_API_KEY` | Không | Bỏ trống sẽ dùng chế độ tra cứu SQLite fallback cho Chatbot |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Không | Bỏ trống sẽ chỉ in email preview ra console |
| `VIETQR_BANK_ID`, `VIETQR_ACCOUNT_NO`, `VIETQR_ACCOUNT_NAME` | Không | Mặc định `MB` / `0123456789` / `HOTEL DEMO` |
| `PAYMENT_WEBHOOK_SECRET` | Không | Secret xác thực header `Authorization: Apikey <secret>` hoặc `x-webhook-secret` |
| `ENABLE_WEBHOOK_SIMULATOR` | Không | `true` trong dev/demo; đặt `false` ở production nếu chỉ nhận webhook thật |

### Frontend (`frontend/.env`)
- `VITE_API_URL`: URL API backend (mặc định `http://localhost:5000/api`).

## Tài khoản & Dữ liệu mẫu (`npm run seed`)

| Vai trò | Email | Mật khẩu |
| :--- | :--- | :--- |
| **Quản trị viên (`admin`)** | `admin@hotel.com` | `123456` |
| **Lễ tân (`staff`)** | `letan@hotel.com` | `123456` |
| **Khách hàng (`guest`)** | `khach@gmail.com` | `123456` |

Dữ liệu mẫu khởi tạo gồm 4 hạng phòng, 12 phòng (tầng 1–3), đơn mẫu, 2 mã giảm giá (`WELCOME10`: giảm 10% tối đa 300.000đ, giới hạn **1 lượt/tài khoản**; `AURORA200K`: giảm 200.000đ cho đơn từ 1.500.000đ) và 1 quy tắc giá cuối tuần **+15% (đêm T6–T7)**.

## Cài đặt, Khởi chạy & Kiểm thử cục bộ

Yêu cầu: **Node.js >= 18** (khuyến nghị Node 20/22/LTS).

### 1. Backend (Port 5000)

```bash
cd backend
npm install
npm run seed   # Khởi tạo dữ liệu mẫu
npm run dev    # Tự reload khi sửa code (hoặc npm start cho production)
```

Chạy toàn bộ 20 kiểm thử tích hợp (dùng SQLite tạm trong `os.tmpdir()`, không chạm tới `hotel.db`):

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

Kiểm tra lint (`oxlint`) và build production:

```bash
cd frontend
npm run lint
npm run build
```

## Triển khai miễn phí 0đ không mất dữ liệu (Vercel + Render Free + Turso + Cloudinary)

Gói Render Free sẽ xóa ổ đĩa cục bộ mỗi khi restart/redeploy. Dự án đã tích hợp sẵn **Turso (SQLite trên Cloud)** và **Cloudinary (lưu trữ ảnh trên Cloud)** để giữ toàn bộ dữ liệu và ảnh bền vững mà không cần thẻ tín dụng:

1. **Tạo Database Turso (turso.tech):**
   - Tạo database mới (ví dụ `aurora-hotel`), lấy `TURSO_DATABASE_URL` (`libsql://...`) và `TURSO_AUTH_TOKEN`.
   - Khởi tạo dữ liệu mẫu từ máy local (chỉ cần chạy 1 lần): đặt tạm 2 biến trên vào `backend/.env` rồi chạy `cd backend && npm run seed`.
2. **Tạo tài khoản Cloudinary (cloudinary.com):**
   - Lấy `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` từ Dashboard.
3. **Backend trên Render Free (Web Service):**
   - Root Directory: `backend`, Build Command: `npm install`, Start Command: `npm start`, Health Check Path: `/api/health`.
   - Biến môi trường bắt buộc: `NODE_ENV=production`, `JWT_SECRET=<chuỗi bí mật dài >= 32 ký tự>`, `CLIENT_URL=https://<domain-vercel>`, `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`.
   - Khuyến nghị thêm: `ENABLE_WEBHOOK_SIMULATOR=false`, cùng `SMTP_*` / `VIETQR_*` / `PAYMENT_WEBHOOK_SECRET` / `GEMINI_API_KEY` / `GOOGLE_CLIENT_ID` nếu sử dụng.
   - Kiểm tra `GET https://<domain-render>/api/health` thấy `"database": "turso"` và `"uploads": "cloudinary"`.
4. **Frontend trên Vercel:**
   - Root Directory: `frontend`, Framework Preset: `Vite`, Output Directory: `dist` (đã có sẵn `frontend/vercel.json` xử lý SPA rewrite).
   - Biến môi trường: `VITE_API_URL=https://<domain-render>/api` (và `VITE_GOOGLE_CLIENT_ID` nếu bật đăng nhập Google).

> **Lưu ý:** Khi chạy local không đặt `TURSO_DATABASE_URL` / `CLOUDINARY_*`, backend vẫn tự động dùng `hotel.db` và thư mục `backend/uploads/` bình thường. Nếu dùng Render Disk / Railway Volume thay vì Cloudinary, bạn có thể đặt `DB_PATH` và `UPLOADS_DIR` trỏ vào đường dẫn ổ đĩa bền vững.
