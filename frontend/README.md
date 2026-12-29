# Aurora Hotel — Frontend

Giao diện người dùng cho hệ thống Quản lý Khách sạn & Đặt phòng **Aurora Hotel**, xây dựng theo phong cách Traveloka UI. Xem hướng dẫn tổng thể dự án, API và cấu hình backend tại [../README.md](../README.md).

## Công nghệ sử dụng
- **React 19** & **React Router 7**
- **Vite 8** (Rolldown `codeSplitting`, lazy-load toàn bộ tab quản trị & tách riêng `vendor-react`, `vendor-recharts`, `vendor-icons`)
- **Tailwind CSS v4**
- **Lucide React**, **Recharts**, **React Hot Toast**, **`temporal-polyfill`**, **Axios**
- **Oxlint** kiểm tra chất lượng mã

## Cấu trúc thư mục `src/`
- `pages/`: `Home`, `RoomDetail`, `MyBookings`, `Profile`, `Login`, `Register`, `ForgotPassword`, `ResetPassword`, `AdminDashboard`.
- `components/`: `Navbar`, `RoomCard`, `ChatWidget`, `VietQRModal`, `InvoiceModal`, `ReviewDialog`, `RoomTimelineView`, các dialog nghiệp vụ và `StatusBadge`.
- `components/admin/`: `AdminSidebar`, `adminConstants` và các tab lazy-load (`OverviewTab`, `BookingsTab`, `RoomsTab`, `RoomTypesTab`, `UsersTab`, `VouchersPricingTab`, `AuditLogsTab`).
- `context/`: `AuthContext` (chỉ export `AuthProvider`), `authContextInstance`, `useAuth`.
- `services/`: `api.js` (cấu hình Axios, tự đính kèm Bearer token và bắt sự kiện `401`).
- `utils/`: `dateUtils`, `paymentLabels`, `amenityIcons`, `formValidation`, `image`, `polyfills`, `useDocumentTitle`.

## Biến môi trường (`frontend/.env`)
```env
VITE_API_URL=http://localhost:5000/api
```

## Lệnh phát triển
```bash
npm install      # Cài thư viện
npm run dev      # Chạy dev server tại http://localhost:5173
npm run lint     # Kiểm tra oxlint
npm run build    # Build production ra dist/
npm run preview  # Xem thử bản build production
```
