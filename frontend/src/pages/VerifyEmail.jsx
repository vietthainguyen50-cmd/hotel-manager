import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Loader2, MailWarning, XCircle } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/useAuth';
import { useDocumentTitle } from '../utils/useDocumentTitle';

export default function VerifyEmail() {
  useDocumentTitle('Xác minh email — Aurora Hotel');

  const [searchParams] = useSearchParams();
  const token = (searchParams.get('token') || '').trim();
  const { user, isAuthenticated, updateUser } = useAuth();

  const [state, setState] = useState(() =>
    token
      ? { status: 'loading', message: 'Đang xác minh địa chỉ email của bạn...' }
      : {
          status: 'error',
          message: 'Liên kết xác minh không hợp lệ hoặc thiếu mã token.',
        }
  );

  useEffect(() => {
    if (!token) return undefined;
    let cancelled = false;

    (async () => {
      try {
        const res = await api.post('/auth/verify-email', { token });
        if (cancelled) return;
        const verifiedUser = res.data?.user;
        if (verifiedUser && isAuthenticated && user?.id === verifiedUser.id) {
          updateUser(verifiedUser);
        }
        setState({
          status: 'success',
          message: res.data?.message || 'Xác minh email thành công!',
        });
      } catch (err) {
        if (cancelled) return;
        setState({
          status: 'error',
          message:
            err.response?.data?.message ||
            'Liên kết xác minh không hợp lệ hoặc đã hết hạn.',
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [token, isAuthenticated, user?.id, updateUser]);

  return (
    <div className="mx-auto flex min-h-[70vh] max-w-lg items-center px-4 py-12 sm:px-6">
      <div className="w-full rounded-2xl border border-[#E5E7EB] bg-white p-8 text-center shadow-sm">
        {state.status === 'loading' && (
          <>
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#ECF8FF] text-[#0194F3]">
              <Loader2 className="h-7 w-7 animate-spin" aria-hidden="true" />
            </span>
            <h1 className="mt-5 text-xl font-extrabold text-[#03121A]">
              Đang xác minh email
            </h1>
            <p className="mt-2 text-sm text-[#687176]">{state.message}</p>
          </>
        )}

        {state.status === 'success' && (
          <>
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
              <CheckCircle2 className="h-8 w-8" aria-hidden="true" />
            </span>
            <h1 className="mt-5 text-xl font-extrabold text-[#03121A]">
              Xác minh email thành công
            </h1>
            <p className="mt-2 text-sm text-[#687176]">{state.message}</p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link
                to={isAuthenticated ? '/profile' : '/login'}
                className="inline-flex min-h-[42px] items-center justify-center rounded-xl bg-[#0194F3] px-5 py-2 text-sm font-semibold text-white no-underline transition hover:bg-[#007CE8]"
              >
                {isAuthenticated ? 'Về hồ sơ cá nhân' : 'Đăng nhập'}
              </Link>
              <Link
                to="/"
                className="inline-flex min-h-[42px] items-center justify-center rounded-xl border border-[#E5E7EB] bg-white px-5 py-2 text-sm font-semibold text-[#03121A] no-underline transition hover:bg-[#F7F9FA]"
              >
                Trang chủ
              </Link>
            </div>
          </>
        )}

        {state.status === 'error' && (
          <>
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-100 text-rose-700">
              {token ? (
                <XCircle className="h-8 w-8" aria-hidden="true" />
              ) : (
                <MailWarning className="h-8 w-8" aria-hidden="true" />
              )}
            </span>
            <h1 className="mt-5 text-xl font-extrabold text-[#03121A]">
              Không thể xác minh email
            </h1>
            <p className="mt-2 text-sm text-[#687176]">{state.message}</p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link
                to={isAuthenticated ? '/profile' : '/login'}
                className="inline-flex min-h-[42px] items-center justify-center rounded-xl bg-[#0194F3] px-5 py-2 text-sm font-semibold text-white no-underline transition hover:bg-[#007CE8]"
              >
                {isAuthenticated ? 'Gửi lại link từ Hồ sơ' : 'Đăng nhập'}
              </Link>
              <Link
                to="/"
                className="inline-flex min-h-[42px] items-center justify-center rounded-xl border border-[#E5E7EB] bg-white px-5 py-2 text-sm font-semibold text-[#03121A] no-underline transition hover:bg-[#F7F9FA]"
              >
                Về trang chủ
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
