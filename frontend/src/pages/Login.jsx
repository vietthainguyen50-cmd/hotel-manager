import { useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Building2, Eye, EyeOff, LogIn } from 'lucide-react';
import { useAuth } from '../context/useAuth';
import GoogleLoginButton from '../components/GoogleLoginButton';
import { getRequestErrorMessage, useFormAriaSync } from '../utils/formValidation';
import { useDocumentTitle } from '../utils/useDocumentTitle';

export default function Login() {
  useDocumentTitle('Đăng nhập — Aurora Hotel');

  const { login, loginWithGoogle } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const formRef = useRef(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useFormAriaSync(formRef);

  const fromLocation = location.state?.from;
  const redirectTarget = fromLocation
    ? `${fromLocation.pathname}${fromLocation.search || ''}`
    : null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!formRef.current?.reportValidity()) {
      const firstInvalid = formRef.current?.querySelector(':invalid');
      firstInvalid?.focus();
      return;
    }

    setSubmitting(true);
    try {
      const user = await login(email.trim(), password);
      toast.success(`Chào mừng ${user.full_name}!`);
      if (redirectTarget) {
        navigate(redirectTarget, { replace: true });
      } else if (user.role === 'admin' || user.role === 'staff') {
        navigate('/admin', { replace: true });
      } else {
        navigate('/', { replace: true });
      }
    } catch (err) {
      const msg = getRequestErrorMessage(
        err,
        'Đăng nhập thất bại. Vui lòng kiểm tra lại.'
      );
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemoAccount = (demoEmail) => {
    setEmail(demoEmail);
    setPassword('123456');
    setError('');
  };

  const handleGoogleCredential = async (credential) => {
    setError('');
    setSubmitting(true);
    try {
      const user = await loginWithGoogle(credential);
      toast.success(`Chào mừng ${user.full_name}!`);
      if (redirectTarget) {
        navigate(redirectTarget, { replace: true });
      } else if (user.role === 'admin' || user.role === 'staff') {
        navigate('/admin', { replace: true });
      } else {
        navigate('/', { replace: true });
      }
    } catch (err) {
      const msg = getRequestErrorMessage(
        err,
        'Đăng nhập bằng Google thất bại. Vui lòng thử lại.'
      );
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleError = (msg) => {
    const message = msg || 'Đăng nhập bằng Google thất bại. Vui lòng thử lại.';
    setError(message);
    toast.error(message);
  };

  return (
    <div className="mx-auto max-w-md px-4 py-12 sm:py-16">
      <div className="rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-sm sm:p-8">
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#ECF8FF] text-[#0194F3]">
            <Building2 className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-2xl font-extrabold text-[#03121A]">
            Đăng nhập tài khoản
          </h1>
          <p className="mt-1.5 text-sm text-[#687176]">
            Đăng nhập để đặt phòng và theo dõi lịch sử lưu trú tại Aurora Hotel
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700"
          >
            {error}
          </div>
        )}

        <form
          ref={formRef}
          onSubmit={handleSubmit}
          noValidate
          className="mt-6 space-y-5"
        >
          <div className="form-field">
            <label htmlFor="login-email" className="text-sm font-semibold text-[#03121A]">
              Email <span aria-hidden="true" className="text-rose-600">*</span>
            </label>
            <span id="login-email-hint" className="form-hint">
              Ví dụ: ten@example.com
            </span>
            <input
              id="login-email"
              name="email"
              type="email"
              required
              autoComplete="username"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="next"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-describedby="login-email-hint"
              data-error="login-email-error"
              className="form-control"
            />
            <div id="login-email-error" className="form-error-msg">
              <span role="img" aria-label="Lỗi">!</span> Vui lòng nhập đúng định dạng email.
            </div>
          </div>

          <div className="form-field">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <label
                htmlFor="login-password"
                className="text-sm font-semibold text-[#03121A]"
              >
                Mật khẩu <span aria-hidden="true" className="text-rose-600">*</span>
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-[#0194F3] transition hover:bg-[#ECF8FF]"
                >
                  {showPassword ? (
                    <>
                      <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Ẩn</span>
                    </>
                  ) : (
                    <>
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Hiện</span>
                    </>
                  )}
                </button>
                <span aria-hidden="true" className="text-[#E5E7EB]">|</span>
                <Link
                  to="/forgot-password"
                  className="text-xs font-semibold text-[#0194F3] hover:underline"
                >
                  Quên mật khẩu?
                </Link>
              </div>
            </div>
            <input
              id="login-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              required
              minLength={6}
              autoComplete="current-password"
              enterKeyHint="done"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              data-error="login-password-error"
              className="form-control"
            />
            <div id="login-password-error" className="form-error-msg">
              <span role="img" aria-label="Lỗi">!</span> Mật khẩu phải có ít nhất 6 ký tự.
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#FF5E1F] px-5 py-3 text-base font-bold text-white transition hover:bg-[#E04F16] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <LogIn className="h-5 w-5" aria-hidden="true" />
            <span>{submitting ? 'Đang đăng nhập...' : 'Đăng nhập'}</span>
          </button>
        </form>

        <div className="my-5 flex items-center gap-3" role="separator" aria-label="hoặc">
          <div className="h-px flex-1 bg-[#E5E7EB]" />
          <span className="text-xs font-semibold uppercase tracking-wide text-[#687176]">
            hoặc
          </span>
          <div className="h-px flex-1 bg-[#E5E7EB]" />
        </div>

        <GoogleLoginButton
          mode="signin"
          disabled={submitting}
          onCredential={handleGoogleCredential}
          onError={handleGoogleError}
        />

        {/* Quick demo accounts placed underneath primary form */}
        <div className="mt-6 rounded-xl border border-[#E5E7EB] bg-[#F7F9FA] p-4">
          <p className="text-xs font-semibold text-[#687176]">
            Tài khoản kiểm thử nhanh (mật khẩu: 123456)
          </p>
          <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
            <button
              type="button"
              onClick={() => fillDemoAccount('khach@gmail.com')}
              className="min-h-[38px] rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-2 text-xs font-semibold text-[#03121A] transition hover:border-[#0194F3]/40 hover:bg-[#ECF8FF]"
            >
              Khách hàng
            </button>
            <button
              type="button"
              onClick={() => fillDemoAccount('letan@hotel.com')}
              className="min-h-[38px] rounded-lg border border-[#0194F3]/30 bg-[#ECF8FF] px-2.5 py-2 text-xs font-semibold text-[#007CE8] transition hover:bg-[#0194F3]/15"
            >
              Lễ tân
            </button>
            <button
              type="button"
              onClick={() => fillDemoAccount('admin@hotel.com')}
              className="min-h-[38px] rounded-lg border border-purple-200 bg-purple-50 px-2.5 py-2 text-xs font-semibold text-purple-800 transition hover:bg-purple-100"
            >
              Quản trị viên
            </button>
          </div>
        </div>

        <p className="mt-6 text-center text-sm text-[#687176]">
          Chưa có tài khoản?{' '}
          <Link to="/register" className="font-semibold text-[#0194F3] hover:underline">
            Đăng ký ngay
          </Link>
        </p>
      </div>
    </div>
  );
}
