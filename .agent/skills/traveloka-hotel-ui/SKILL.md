---
name: traveloka-hotel-ui
description: Thiết kế giao diện website Quản lý Khách sạn & Đặt phòng theo phong cách Traveloka (React + Tailwind CSS), giữ nguyên logic Backend/API.
---

# Traveloka Hotel UI Design System

Áp dụng quy tắc thiết kế này mỗi khi tạo mới hoặc chỉnh sửa giao diện trong thư mục `frontend/`.

## 1. Nguyên tắc bảo vệ hệ thống (Bắt buộc)
- KHÔNG sửa code trong thư mục `backend/`.
- KHÔNG thay đổi cấu trúc gọi API trong `frontend/src/services/api.js` và `AuthContext`.
- KHÔNG thêm các mục thừa của sàn OTA (vé máy bay, xe khách, vé vui chơi). Chỉ giữ đúng nghiệp vụ Quản lý Khách sạn & Đặt phòng.
- Toàn bộ văn bản hiển thị, nút bấm, thông báo lỗi và định dạng tiền tệ (`VNĐ`, ví dụ `1.200.000 VNĐ`) phải dùng tiếng Việt tự nhiên.

## 2. Bảng màu & Typography
- **Màu chủ đạo (Brand Primary):** Xanh dương Traveloka `#0194F3` (hover: `#007CE8`, nền nhấn nhạt: `#ECF8FF`).
- **Màu hành động chính (CTA):** Cam nổi bật `#FF5E1F` (hover: `#E04F16`) — dùng cho nút "Tìm phòng", "Đặt phòng ngay", "Xác nhận thanh toán".
- **Màu nền & Bề mặt:** Nền trang xám rất nhạt `#F7F9FA`, thẻ (Card) nền trắng `#FFFFFF`, viền mảnh `#E5E7EB`.
- **Chữ:** Tiêu đề đen đậm `#03121A`, chữ phụ xám `#687176`. Giá tiền luôn in đậm màu cam `#FF5E1F`.

## 3. Quy chuẩn bố cục các trang
- **Navbar:** Thanh điều hướng cố định trên cùng, gọn gàng, có logo khách sạn, link điều hướng rõ ràng và nút Đăng nhập / Menu tài khoản.
- **Trang chủ (Home):**
  - Hero Banner rộng, dùng ảnh khách sạn độ phân giải cao có lớp phủ tối nhẹ (`bg-black/40`) để chữ trắng dễ đọc.
  - Thanh tìm kiếm (Ngày nhận, Ngày trả, Số khách, nút Tìm phòng màu cam) đặt trong một thẻ trắng nổi (`rounded-xl shadow-lg`) nằm đè lên mép dưới của Hero Banner.
  - Danh sách phòng dạng lưới hoặc thẻ ngang `rounded-xl border shadow-sm hover:shadow-md transition`: hiển thị ảnh lớn, tag loại phòng màu xanh nhạt, icon tiện nghi (`lucide-react`), giá/đêm và nút "Chọn phòng".
- **Trang Chi tiết phòng (RoomDetail):**
  - Bố cục 2 cột trên màn hình lớn: Trái (8 cột) hiển thị ảnh lớn, mô tả, danh sách tiện nghi dạng grid; Phải (4 cột) là hộp đặt phòng `sticky top-24` tự động tính tổng tiền theo số đêm.
- **Trang Admin Dashboard:**
  - Bố cục có Sidebar cố định bên trái (Đơn đặt phòng, Quản lý phòng, Quay lại trang chủ).
  - Phía trên cùng có 4 thẻ thống kê nhanh (Tổng số phòng, Phòng trống, Đơn chờ duyệt, Tổng doanh thu).
  - Trạng thái đơn dùng badge màu trực quan:
    - `pending`: Vàng (`bg-amber-100 text-amber-800`)
    - `confirmed`: Xanh dương (`bg-sky-100 text-sky-800`)
    - `checked_in`: Tím (`bg-indigo-100 text-indigo-800`)
    - `completed`: Xanh lá (`bg-emerald-100 text-emerald-800`)
    - `cancelled`: Đỏ (`bg-rose-100 text-rose-800`)
