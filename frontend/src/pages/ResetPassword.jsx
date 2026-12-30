import { useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { AlertCircle, ArrowLeft, Eye, EyeOff, LockKeyhole } from 'lucide-react';
import api from '../services/api';
import { getRequestErrorMessage, useFormAriaSync } from '../utils/formValidation';
import { useDocumentTitle } from '../utils/useDocumentTitle';

export default function ResetPassword() {
  useDocumentTitle('Đặt lại mật khẩu — Aurora Hotel');

  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const token = (searchParams.get('token') || '').trim();
  const formRef = useRef(null);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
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

    if (newPassword !== confirmPassword) {
      const msg = 'Mật khẩu xác nhận không khớp với mật khẩu mới.';
      setError(msg);
      toast.error(msg);
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.post('/auth/reset-password', {
        token,
        newPassword,
      });
      toast.success(
        res.data?.message || 'Đặt lại mật khẩu thành công! Vui lòng đăng nhập lại.'
      );
      navigate('/login', { replace: true });
    } catch (err) {
      const msg = getRequestErrorMessage(
        err,
        'Không thể đặt lại mật khẩu. Liên kết có thể đã hết hạn.'
      );
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-12 sm:py-16">
      <div className="rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-sm sm:p-8">
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#ECF8FF] text-[#0194F3]">
            <LockKeyhole className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-2xl font-extrabold text-[#03121A]">
            Đặt lại mật khẩu
          </h1>
          <p className="mt-1.5 text-sm text-[#687176]">
            Tạo mật khẩu mới có ít nhất 8 ký tự cho tài khoản Aurora Hotel của bạn.
          </p>
        </div>

        {!token ? (
          <div className="mt-6 space-y-5">
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-rose-600"
                aria-hidden="true"
              />
              <span>
                Liên kết đặt lại mật khẩu không hợp lệ hoặc thiếu mã xác nhận. Vui lòng gửi lại yêu cầu mới.
              </span>
            </div>

            <Link
              to="/forgot-password"
              className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[#0194F3] px-5 py-3 text-base font-bold text-white transition hover:bg-[#007CE8]"
            >
              Yêu cầu liên kết mới
            </Link>

            <div className="text-center">
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0194F3] hover:underline"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>Quay lại đăng nhập</span>
              </Link>
            </div>
          </div>
        ) : (
          <>
            {error && (
              <div
                role="alert"
                className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700"
              >
                <p>{error}</p>
                <Link
                  to="/forgot-password"
                  className="mt-1.5 inline-block text-xs font-semibold text-[#0194F3] hover:underline"
                >
                  Gửi lại yêu cầu quên mật khẩu
                </Link>
              </div>
            )}

            <form
              ref={formRef}
              onSubmit={handleSubmit}
              noValidate
              className="mt-6 space-y-5"
            >
              <div className="form-field">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="reset-new-password"
                    className="text-sm font-semibold text-[#03121A]"
                  >
                    Mật khẩu mới <span aria-hidden="true" className="text-rose-600">*</span>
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
                        <span>Ẩn</span>
                      </>
                    ) : (
                      <>
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Hiện</span>
                      </>
                    )}
                  </button>
                </div>
                <input
                  id="reset-new-password"
                  name="newPassword"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  maxLength={128}
                  autoComplete="new-password"
                  enterKeyHint="next"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  data-error="reset-new-password-error"
                  className="form-control"
                />
                <div id="reset-new-password-error" className="form-error-msg">
                  <span role="img" aria-label="Lỗi">!</span> Mật khẩu mới phải có ít nhất 8 ký tự.
                </div>
              </div>

              <div className="form-field">
                <label
                  htmlFor="reset-confirm-password"
                  className="text-sm font-semibold text-[#03121A]"
                >
                  Xác nhận mật khẩu mới <span aria-hidden="true" className="text-rose-600">*</span>
                </label>
                <input
                  id="reset-confirm-password"
                  name="confirmPassword"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  maxLength={128}
                  autoComplete="new-password"
                  enterKeyHint="done"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  data-error="reset-confirm-password-error"
                  className="form-control"
                />
                <div id="reset-confirm-password-error" className="form-error-msg">
                  <span role="img" aria-label="Lỗi">!</span> Vui lòng xác nhận mật khẩu (ít nhất 8 ký tự).
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[#FF5E1F] px-5 py-3 text-base font-bold text-white transition hover:bg-[#E04F16] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? 'Đang cập nhật...' : 'Cập nhật mật khẩu'}
              </button>
            </form>

            <div className="mt-6 text-center">
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0194F3] hover:underline"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>Quay lại đăng nhập</span>
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
