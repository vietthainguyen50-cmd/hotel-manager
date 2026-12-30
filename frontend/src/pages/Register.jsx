import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Building2, Eye, EyeOff, UserPlus } from 'lucide-react';
import { useAuth } from '../context/useAuth';
import GoogleLoginButton from '../components/GoogleLoginButton';
import { getRequestErrorMessage, useFormAriaSync } from '../utils/formValidation';
import { useDocumentTitle } from '../utils/useDocumentTitle';

export default function Register() {
  useDocumentTitle('Đăng ký tài khoản — Aurora Hotel');

  const { register, loginWithGoogle } = useAuth();
  const navigate = useNavigate();
  const formRef = useRef(null);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useFormAriaSync(formRef);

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
      await register({
        full_name: fullName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        password,
      });
      toast.success('Đăng ký tài khoản thành công!');
      navigate('/', { replace: true });
    } catch (err) {
      const msg = getRequestErrorMessage(
        err,
        'Không thể đăng ký tài khoản. Vui lòng thử lại.'
      );
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleCredential = async (credential) => {
    setError('');
    setSubmitting(true);
    try {
      const user = await loginWithGoogle(credential);
      toast.success(`Chào mừng ${user.full_name}!`);
      navigate('/', { replace: true });
    } catch (err) {
      const msg = getRequestErrorMessage(
        err,
        'Đăng ký bằng Google thất bại. Vui lòng thử lại.'
      );
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleError = (msg) => {
    const message = msg || 'Đăng ký bằng Google thất bại. Vui lòng thử lại.';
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
            Tạo tài khoản mới
          </h1>
          <p className="mt-1.5 text-sm text-[#687176]">
            Đăng ký tài khoản thành viên để đặt phòng và quản lý lịch lưu trú dễ dàng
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
          className="mt-6 space-y-4"
        >
          <div className="form-field">
            <label htmlFor="reg-full-name" className="text-sm font-semibold text-[#03121A]">
              Họ và tên <span aria-hidden="true" className="text-rose-600">*</span>
            </label>
            <input
              id="reg-full-name"
              name="full_name"
              type="text"
              required
              autoComplete="name"
              enterKeyHint="next"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              data-error="reg-name-error"
              className="form-control"
            />
            <div id="reg-name-error" className="form-error-msg">
              <span role="img" aria-label="Lỗi">!</span> Vui lòng nhập họ và tên của bạn.
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="reg-email" className="text-sm font-semibold text-[#03121A]">
              Email <span aria-hidden="true" className="text-rose-600">*</span>
            </label>
            <span id="reg-email-hint" className="form-hint">
              Ví dụ: ten@example.com
            </span>
            <input
              id="reg-email"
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
              aria-describedby="reg-email-hint"
              data-error="reg-email-error"
              className="form-control"
            />
            <div id="reg-email-error" className="form-error-msg">
              <span role="img" aria-label="Lỗi">!</span> Vui lòng nhập địa chỉ email hợp lệ.
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="reg-phone" className="text-sm font-semibold text-[#03121A]">
              Số điện thoại
            </label>
            <span id="reg-phone-hint" className="form-hint">
              Tùy chọn — dùng để lễ tân liên hệ khi nhận phòng
            </span>
            <input
              id="reg-phone"
              name="phone"
              type="tel"
              autoComplete="tel"
              inputMode="tel"
              enterKeyHint="next"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              aria-describedby="reg-phone-hint"
              className="form-control"
            />
          </div>

          <div className="form-field">
            <div className="flex items-center justify-between">
              <label
                htmlFor="reg-password"
                className="text-sm font-semibold text-[#03121A]"
              >
                Mật khẩu <span aria-hidden="true" className="text-rose-600">*</span>
              </label>
              <button
                type="button"
                aria-pressed={showPassword}
                onClick={() => setShowPassword((prev) => !prev)}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-[#0194F3] transition hover:bg-[#ECF8FF]"
              >
                {showPassword ? (
                  <>
                    <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Ẩn mật khẩu</span>
                  </>
                ) : (
                  <>
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Hiện mật khẩu</span>
                  </>
                )}
              </button>
            </div>
            <span id="reg-password-hint" className="form-hint">
              Tối thiểu 8 ký tự
            </span>
            <input
              id="reg-password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              required
              minLength={8}
              maxLength={128}
              autoComplete="new-password"
              enterKeyHint="done"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-describedby="reg-password-hint"
              data-error="reg-password-error"
              className="form-control"
            />
            <div id="reg-password-error" className="form-error-msg">
              <span role="img" aria-label="Lỗi">!</span> Mật khẩu phải có tối thiểu 8 ký tự.
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#FF5E1F] px-5 py-3 text-base font-bold text-white transition hover:bg-[#E04F16] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <UserPlus className="h-5 w-5" aria-hidden="true" />
            <span>{submitting ? 'Đang tạo tài khoản...' : 'Tạo tài khoản'}</span>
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
          mode="signup"
          disabled={submitting}
          onCredential={handleGoogleCredential}
          onError={handleGoogleError}
        />

        <p className="mt-6 text-center text-sm text-[#687176]">
          Đã có tài khoản?{' '}
          <Link to="/login" className="font-semibold text-[#0194F3] hover:underline">
            Đăng nhập
          </Link>
        </p>
      </div>
    </div>
  );
}
