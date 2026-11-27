import { Link, Navigate, useLocation } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function ProtectedRoute({
  children,
  adminOnly = false,
  allowedRoles = null,
}) {
  const { user, isAuthenticated, isAdmin, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center px-4">
        <div
          role="status"
          className="flex items-center gap-3 rounded-xl border border-[#E5E7EB] bg-white px-5 py-3.5 text-sm font-medium text-[#687176] shadow-xs"
        >
          <span
            aria-hidden="true"
            className="safe-spin h-5 w-5 rounded-full border-2 border-[#0194F3] border-t-transparent"
          />
          <span>Đang kiểm tra phiên đăng nhập...</span>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  const hasAccess = allowedRoles
    ? allowedRoles.includes(user?.role)
    : adminOnly
      ? isAdmin
      : true;

  if (!hasAccess) {
    return (
      <div className="mx-auto my-16 max-w-lg rounded-xl border border-[#E5E7EB] bg-white p-8 text-center shadow-sm">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-100 text-rose-700">
          <ShieldAlert className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="mt-4 text-xl font-bold text-[#03121A]">
          Không có quyền truy cập
        </h1>
        <p className="mt-2 text-sm text-[#687176]">
          Khu vực này chỉ dành cho tài khoản Quản trị viên hoặc Lễ tân. Vui lòng quay lại trang chủ để tiếp tục đặt phòng.
        </p>
        <Link
          to="/"
          className="mt-6 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#0194F3] px-5 py-2.5 text-sm font-semibold text-white no-underline transition hover:bg-[#007CE8]"
        >
          Quay về trang chủ
        </Link>
      </div>
    );
  }

  return children;
}
