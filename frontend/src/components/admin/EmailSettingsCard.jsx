import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { CheckCircle2, Mail, MailWarning, Send } from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/useAuth';

export default function EmailSettingsCard() {
  const { user } = useAuth();
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [testTo, setTestTo] = useState(() => user?.email || '');
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const res = await api.get('/admin/email/status');
        if (!cancelled) setStatus(res.data || null);
      } catch {
        if (!cancelled) setStatus(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const handleSendTest = async (e) => {
    e.preventDefault();
    const target = testTo.trim();
    if (!target) {
      setFeedback({ type: 'error', text: 'Vui lòng nhập email nhận thử.' });
      return;
    }

    setSending(true);
    setFeedback({ type: '', text: '' });
    try {
      const res = await api.post('/admin/email/test', { to: target });
      const msg = res.data?.message || `Đã gửi email thử thành công tới ${target}!`;
      setFeedback({ type: 'success', text: msg });
      if (res.data?.status) setStatus(res.data.status);
      toast.success(msg);
    } catch (err) {
      const msg =
        err.response?.data?.message ||
        'Không thể gửi email kiểm tra. Vui lòng kiểm tra cấu hình SMTP trong backend/.env.';
      setFeedback({ type: 'error', text: msg });
      if (err.response?.data?.status) setStatus(err.response.data.status);
      toast.error(msg);
    } finally {
      setSending(false);
    }
  };

  const configured = Boolean(status?.configured);

  return (
    <section className="rounded-xl border border-[#E5E7EB] bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <span
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
              configured
                ? 'bg-emerald-100 text-emerald-700'
                : 'bg-amber-100 text-amber-700'
            }`}
          >
            {configured ? (
              <Mail className="h-5 w-5" aria-hidden="true" />
            ) : (
              <MailWarning className="h-5 w-5" aria-hidden="true" />
            )}
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-[#03121A]">
                Dịch vụ Email &amp; Gmail SMTP
              </h2>
              {!loading && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                    configured
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-amber-200 bg-amber-50 text-amber-800'
                  }`}
                >
                  {configured && <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                  <span>
                    {configured ? `Đã kết nối ${status.provider || 'SMTP'}` : 'Chế độ preview (chưa cấu hình)'}
                  </span>
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-[#687176]">
              {loading
                ? 'Đang kiểm tra trạng thái cấu hình email...'
                : configured
                  ? `Máy chủ: ${status.host}:${status.port} • Tài khoản: ${status.user_masked || '—'} • Người gửi: ${status.from}`
                  : 'Để gửi email thật (xác minh tài khoản, xác nhận đơn, thanh toán, đặt lại mật khẩu), hãy điền SMTP_HOST, SMTP_USER và SMTP_PASS (Gmail App Password 16 ký tự) vào backend/.env rồi khởi động lại server.'}
            </p>
          </div>
        </div>

        <form onSubmit={handleSendTest} className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <input
            type="email"
            value={testTo}
            onChange={(e) => setTestTo(e.target.value)}
            placeholder="Email nhận thử..."
            aria-label="Email nhận thử kết nối SMTP"
            className="form-control min-h-[38px] min-w-[220px] flex-1 text-xs sm:w-60 sm:flex-none"
          />
          <button
            type="submit"
            disabled={sending}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0194F3] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#007CE8] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{sending ? 'Đang gửi...' : 'Gửi email thử'}</span>
          </button>
        </form>
      </div>

      {feedback.text && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`mt-3 rounded-lg border px-3 py-2 text-xs font-medium ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-700'
          }`}
        >
          {feedback.text}
        </div>
      )}
    </section>
  );
}
