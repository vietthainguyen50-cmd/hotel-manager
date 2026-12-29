import { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { AuthProvider } from './context/AuthContext';
import { useAuth } from './context/useAuth';
import Navbar from './components/Navbar';
import ProtectedRoute from './components/ProtectedRoute';
import Home from './pages/Home';
import RoomDetail from './pages/RoomDetail';
import Login from './pages/Login';
import Register from './pages/Register';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';
import VerifyEmail from './pages/VerifyEmail';
import MyBookings from './pages/MyBookings';
import Profile from './pages/Profile';
import ChatWidget from './components/ChatWidget';
import EmailVerificationBanner from './components/EmailVerificationBanner';

const AdminDashboard = lazy(() => import('./pages/AdminDashboard'));

function AppShell() {
  const location = useLocation();
  const { canAccessDashboard } = useAuth();
  const isAdminRoute = location.pathname.startsWith('/admin') && canAccessDashboard;

  return (
    <div className="flex min-h-screen flex-col bg-[#F7F9FA] text-[#03121A]">
      <Toaster
        position="top-right"
        toastOptions={{
          duration: 3500,
          style: {
            border: '1px solid #E5E7EB',
            borderRadius: '0.75rem',
            background: '#FFFFFF',
            color: '#03121A',
            fontSize: '0.875rem',
            fontWeight: 500,
          },
        }}
      />
      <Navbar />
      <EmailVerificationBanner />
      <main id="main-content" tabIndex={-1} className="flex-1 outline-none">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/rooms/:id" element={<RoomDetail />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/verify-email" element={<VerifyEmail />} />
          <Route
            path="/my-bookings"
            element={
              <ProtectedRoute>
                <MyBookings />
              </ProtectedRoute>
            }
          />
          <Route
            path="/profile"
            element={
              <ProtectedRoute>
                <Profile />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin"
            element={
              <ProtectedRoute allowedRoles={['admin', 'staff']}>
                <Suspense
                  fallback={
                    <div className="flex min-h-[50vh] items-center justify-center px-4 text-sm font-medium text-[#687176]">
                      Đang tải bảng điều khiển quản trị...
                    </div>
                  }
                >
                  <AdminDashboard />
                </Suspense>
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <footer
        className={`border-t border-[#E5E7EB] bg-white py-6 text-center text-xs text-[#687176] ${
          isAdminRoute ? 'lg:pl-64' : ''
        }`}
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          © 2026 Aurora Hotel. Hệ thống Quản lý Khách sạn &amp; Đặt phòng trực tuyến.


          - Liên hệ theo số điện thoại <a href="tel:+84987654321" className="text-[#0194F3]">+84 987 654 321</a> hoặc email <a href="mailto:info@aurorahotel.com" className="text-[#0194F3]">info@aurorahotel.com</a>.
        </div>
      </footer>
      {!location.pathname.startsWith('/admin') && <ChatWidget />}
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <AppShell />
      </BrowserRouter>
    </AuthProvider>
  );
}
