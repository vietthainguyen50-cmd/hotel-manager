import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import toast from 'react-hot-toast';
import { MailWarning, Send, X } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/useAuth';

function toRelativeVerifyPath(rawUrl) {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl, window.location.origin);
    if (parsed.pathname.startsWith('/verify-email')) {
      return `${parsed.pathname}${parsed.search}`;
    }
    return null;
  } catch {
    return null;
  }
}

export default function EmailVerificationBanner() {
  const { user, isAuthenticated } = useAuth();
  const location = useLocation();
  const [dismissed, setDismissed] = useState(false);
  const [sending, setSending] = useState(false);
  const [devVerifyPath, setDevVerifyPath] = useState(null);

  if (
    !isAuthenticated ||
    !user ||
    user.email_verified ||
    dismissed ||
    location.pathname.startsWith('/verify-email') ||
    location.pathname.startsWith('/admin')
  ) {
    return null;
  }

  const handleResend = async () => {
    setSending(true);
    try {
      const res = await api.post('/auth/send-verification');
      const relative = toRelativeVerifyPath(res.data?.dev_verify_url);
      if (relative) {
        setDevVerifyPath(relative);
      }
      toast.success(
        res.data?.message || 'Đã gửi liên kết xác minh email. Vui lòng kiểm tra hộp thư.'
      );
    } catch (err) {
      toast.error(
        err.response?.data?.message || 'Không thể gửi email xác minh. Vui lòng thử lại sau.'
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      role="status"
      className="border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-amber-950 sm:px-6"
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
        <div className="flex items-center gap-2">
          <MailWarning className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
          <span>
            Email <strong>{user.email}</strong> chưa được xác minh. Vui lòng xác minh để nhận thông báo đặt phòng ổn định.
          </span>
          {devVerifyPath && (
            <Link
              to={devVerifyPath}
              className="rounded-md bg-amber-200/80 px-2 py-0.5 font-semibold text-amber-950 underline hover:bg-amber-200"
            >
              Mở link xác minh (Dev)
            </Link>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={sending}
            onClick={handleResend}
            className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs font-semibold text-amber-900 transition hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{sending ? 'Đang gửi...' : 'Gửi lại email'}</span>
          </button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label="Ẩn thông báo xác minh email"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-amber-700 transition hover:bg-amber-200/70"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
