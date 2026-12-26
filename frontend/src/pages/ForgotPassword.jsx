import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ArrowLeft, CheckCircle2, KeyRound, Mail, Send } from 'lucide-react';
import api from '../services/api';
import { getRequestErrorMessage, useFormAriaSync } from '../utils/formValidation';
import { useDocumentTitle } from '../utils/useDocumentTitle';

function getSafeResetPath(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('/reset-password')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed, window.location.origin);
    if (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      parsed.pathname === '/reset-password'
    ) {
      return `${parsed.pathname}${parsed.search}`;
    }
  } catch {
    return '';
  }
  return '';
}

export default function ForgotPassword() {
  useDocumentTitle('Quên mật khẩu — Aurora Hotel');

  const formRef = useRef(null);
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  useFormAriaSync(formRef);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setResult(null);

    if (!formRef.current?.reportValidity()) {
      const firstInvalid = formRef.current?.querySelector(':invalid');
      firstInvalid?.focus();
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.post('/auth/forgot-password', {
        email: email.trim(),
      });
      const message =
        res.data?.message ||
        'Nếu email tồn tại trong hệ thống, hướng dẫn đặt lại mật khẩu đã được gửi.';
      const devResetPath = getSafeResetPath(res.data?.dev_reset_url);

      setResult({
        message,
        devResetPath,
      });
      toast.success('Đã xử lý yêu cầu đặt lại mật khẩu.');
    } catch (err) {
      const msg = getRequestErrorMessage(
        err,
        'Không thể gửi yêu cầu đặt lại mật khẩu. Vui lòng thử lại.'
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
            <KeyRound className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-2xl font-extrabold text-[#03121A]">
            Quên mật khẩu
          </h1>
          <p className="mt-1.5 text-sm text-[#687176]">
            Nhập email tài khoản của bạn để nhận liên kết đặt lại mật khẩu mới.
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

        {result && (
          <div className="mt-5 space-y-3">
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800"
            >
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
                aria-hidden="true"
              />
              <span>{result.message}</span>
            </div>

            {result.devResetPath && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
                <p className="font-bold">
                  Chế độ xem trước phát triển (chưa cấu hình SMTP)
                </p>
                <p className="mt-1 text-xs leading-relaxed text-amber-900">
                  Bạn có thể mở trực tiếp liên kết đặt lại mật khẩu bên dưới để tiếp tục:
                </p>
                <Link
                  to={result.devResetPath}
                  className="mt-2.5 inline-flex min-h-[38px] items-center justify-center rounded-lg bg-[#0194F3] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-[#007CE8]"
                >
                  Đặt lại mật khẩu ngay
                </Link>
              </div>
            )}
          </div>
        )}

        <form
          ref={formRef}
          onSubmit={handleSubmit}
          noValidate
          className="mt-6 space-y-5"
        >
          <div className="form-field">
            <label
              htmlFor="forgot-email"
              className="text-sm font-semibold text-[#03121A]"
            >
              Email đăng ký <span aria-hidden="true" className="text-rose-600">*</span>
            </label>
            <span id="forgot-email-hint" className="form-hint">
              Ví dụ: ten@example.com
            </span>
            <div className="relative">
              <Mail
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#687176]"
                aria-hidden="true"
              />
              <input
                id="forgot-email"
                name="email"
                type="email"
                required
                autoComplete="email"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint="send"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                aria-describedby="forgot-email-hint"
                data-error="forgot-email-error"
                className="form-control pl-9"
              />
            </div>
            <div id="forgot-email-error" className="form-error-msg">
              <span role="img" aria-label="Lỗi">!</span> Vui lòng nhập đúng định dạng email.
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#0194F3] px-5 py-3 text-base font-bold text-white transition hover:bg-[#007CE8] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            <span>{submitting ? 'Đang gửi yêu cầu...' : 'Gửi yêu cầu đặt lại'}</span>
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
      </div>
    </div>
  );
}
