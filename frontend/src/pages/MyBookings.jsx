import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  CalendarDays,
  CheckCircle2,
  CreditCard,
  Hotel,
  Layers,
  MessageSquareText,
  Printer,
  QrCode,
  Star,
  Ticket,
  Users,
  XCircle,
} from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/useAuth';
import {
  BookingStatusBadge,
  PaymentStatusBadge,
} from '../components/StatusBadge';
import { getPaymentMethodLabel } from '../utils/paymentLabels';
import ConfirmDialog from '../components/ConfirmDialog';
import ReviewDialog from '../components/ReviewDialog';
import VietQRModal from '../components/VietQRModal';
import InvoiceModal from '../components/InvoiceModal';
import { DEFAULT_ROOM_IMAGE, getImageUrl } from '../utils/image';
import { calculateNights, formatCurrencyVnd, formatDateVi } from '../utils/dateUtils';
import { useDocumentTitle } from '../utils/useDocumentTitle';

const STATUS_TABS = [
  { key: 'all', label: 'Tất cả' },
  { key: 'pending', label: 'Chờ duyệt' },
  { key: 'confirmed', label: 'Đã xác nhận' },
  { key: 'checked_in', label: 'Đang ở' },
  { key: 'completed', label: 'Hoàn thành' },
  { key: 'cancelled', label: 'Đã hủy' },
];

export default function MyBookings() {
  useDocumentTitle('Đơn đặt phòng của tôi — Aurora Hotel');

  const { user } = useAuth();
  const location = useLocation();
  const [bookings, setBookings] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [flashMessage, setFlashMessage] = useState(
    location.state?.flashMessage || ''
  );
  const [createdBooking] = useState(location.state?.createdBooking || null);

  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelling, setCancelling] = useState(false);
  const [qrBooking, setQrBooking] = useState(null);
  const [invoiceBooking, setInvoiceBooking] = useState(null);
  const [reviewTarget, setReviewTarget] = useState(null);

  const loadBookings = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/bookings/my');
      setBookings(res.data.bookings || []);
    } catch (err) {
      setError(
        err.response?.data?.message || 'Không thể tải danh sách đơn đặt phòng.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const res = await api.get('/bookings/my');
        if (!cancelled) {
          setBookings(res.data.bookings || []);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err.response?.data?.message || 'Không thể tải danh sách đơn đặt phòng.'
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    setError('');
    try {
      const res = await api.patch(`/bookings/${cancelTarget.id}/cancel`);
      const msg = res.data.message || 'Đã hủy đơn đặt phòng.';
      setFlashMessage(msg);
      toast.success(msg);
      setCancelTarget(null);
      await loadBookings();
    } catch (err) {
      const msg = err.response?.data?.message || 'Không thể hủy đơn đặt phòng.';
      setError(msg);
      toast.error(msg);
      setCancelTarget(null);
    } finally {
      setCancelling(false);
    }
  };

  const filteredBookings =
    statusFilter === 'all'
      ? bookings
      : bookings.filter((b) => b.status === statusFilter);

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#03121A] sm:text-3xl">
            Đơn đặt phòng của tôi
          </h1>
          <p className="mt-1 text-sm text-[#687176]">
            Theo dõi trạng thái xác nhận, thanh toán VietQR và xuất hóa đơn lưu trú
          </p>
        </div>
        <Link
          to="/"
          className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#0194F3] px-4 py-2.5 text-sm font-semibold text-white no-underline transition hover:bg-[#007CE8]"
        >
          <Hotel className="h-4 w-4" aria-hidden="true" />
          <span>Đặt thêm phòng</span>
        </Link>
      </div>

      {/* Filter Pills */}
      {bookings.length > 0 && (
        <div
          className="mt-6 flex flex-wrap gap-2"
          role="group"
          aria-label="Lọc đơn theo trạng thái"
        >
          {STATUS_TABS.map((tab) => {
            const count =
              tab.key === 'all'
                ? bookings.length
                : bookings.filter((b) => b.status === tab.key).length;
            const active = statusFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                aria-pressed={active}
                onClick={() => setStatusFilter(tab.key)}
                className={`min-h-[36px] rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  active
                    ? 'bg-[#0194F3] text-white'
                    : 'border border-[#E5E7EB] bg-white text-[#03121A] hover:bg-[#ECF8FF] hover:text-[#007CE8]'
                }`}
              >
                {tab.label} ({count})
              </button>
            );
          })}
        </div>
      )}

      {flashMessage && (
        <div
          role="status"
          className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800"
        >
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>{flashMessage}</span>
          </div>
          {createdBooking && createdBooking.payment_status !== 'paid' && (
            <button
              type="button"
              onClick={() => setQrBooking(createdBooking)}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#FF5E1F] px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-[#E04F16]"
            >
              <QrCode className="h-4 w-4" aria-hidden="true" />
              <span>Thanh toán QR</span>
            </button>
          )}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="mt-8 space-y-4">
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-44 animate-pulse rounded-xl border border-[#E5E7EB] bg-white"
            />
          ))}
        </div>
      ) : bookings.length === 0 ? (
        <div className="mt-8 rounded-xl border border-dashed border-[#E5E7EB] bg-white p-12 text-center">
          <p className="text-lg font-bold text-[#03121A]">
            Bạn chưa có đơn đặt phòng nào
          </p>
          <p className="mt-2 text-sm text-[#687176]">
            Hãy khám phá các hạng phòng của Aurora Hotel và đặt ngay cho kỳ nghỉ sắp tới.
          </p>
          <Link
            to="/"
            className="mt-5 inline-flex min-h-[42px] items-center rounded-xl bg-[#FF5E1F] px-5 py-2.5 text-sm font-bold text-white no-underline transition hover:bg-[#E04F16]"
          >
            Tìm phòng ngay
          </Link>
        </div>
      ) : filteredBookings.length === 0 ? (
        <div className="mt-8 rounded-xl border border-[#E5E7EB] bg-white p-10 text-center">
          <p className="text-base font-semibold text-[#03121A]">
            Không có đơn nào thuộc trạng thái này
          </p>
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className="mt-4 inline-flex min-h-[38px] items-center rounded-xl bg-[#ECF8FF] px-4 py-2 text-xs font-semibold text-[#0194F3] transition hover:bg-[#0194F3]/15"
          >
            Hiển thị tất cả đơn
          </button>
        </div>
      ) : (
        <div className="mt-6 space-y-5">
          {filteredBookings.map((b) => {
            const nights = calculateNights(b.check_in, b.check_out);
            const canCancel = b.status === 'pending' || b.status === 'confirmed';
            const canPayQr =
              ['unpaid', 'partial'].includes(b.payment_status) &&
              !['cancelled', 'no_show'].includes(b.status);
            const paidAmount = Number(b.paid_amount || 0);
            const refundedAmount = Number(b.refunded_amount || 0);
            const remainingAmount =
              b.remaining_amount !== undefined
                ? Number(b.remaining_amount)
                : Math.max(0, Number(b.total_price || 0) - paidAmount);

            return (
              <article
                key={b.id}
                className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white shadow-sm transition hover:shadow-md"
              >
                <div className="flex flex-col gap-5 p-5 sm:flex-row sm:p-6">
                  <img
                    src={getImageUrl(b.image_url)}
                    alt={`Phòng ${b.room_number}`}
                    loading="lazy"
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = DEFAULT_ROOM_IMAGE;
                    }}
                    className="h-40 w-full shrink-0 rounded-xl bg-[#ECF8FF] object-cover sm:w-52"
                  />

                  <div className="flex flex-1 flex-col justify-between gap-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-md bg-[#F7F9FA] px-2.5 py-0.5 text-xs font-bold text-[#03121A] tabular-nums">
                            Mã đơn #{b.id}
                          </span>
                          <BookingStatusBadge status={b.status} />
                          <PaymentStatusBadge status={b.payment_status} />
                        </div>

                        <h2 className="mt-2.5 text-lg font-bold text-[#03121A]">
                          <Link
                            to={`/rooms/${b.room_id}`}
                            className="text-[#03121A] no-underline transition hover:text-[#0194F3] hover:underline"
                          >
                            Phòng {b.room_number} — {b.room_type_name}
                          </Link>
                        </h2>

                        <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium text-[#687176]">
                          <span className="inline-flex items-center gap-1">
                            <Layers className="h-3.5 w-3.5 text-[#0194F3]" aria-hidden="true" />
                            Tầng {b.floor}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Users className="h-3.5 w-3.5 text-[#0194F3]" aria-hidden="true" />
                            {b.guests_count} khách
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <CreditCard className="h-3.5 w-3.5 text-[#0194F3]" aria-hidden="true" />
                            {getPaymentMethodLabel(b.payment_method)}
                          </span>
                        </div>
                      </div>

                      <div className="text-left sm:text-right">
                        <p className="text-xs text-[#687176]">Tổng thanh toán</p>
                        <p className="tabular-nums text-xl font-extrabold text-[#FF5E1F]">
                          {formatCurrencyVnd(b.total_price)}
                        </p>
                        {Number(b.charges_total || 0) > 0 && (
                          <p className="tabular-nums text-[11px] font-medium text-[#0194F3]">
                            Gồm {formatCurrencyVnd(b.charges_total)} dịch vụ/phụ thu
                          </p>
                        )}
                        {(b.voucher_code || Number(b.discount_amount || 0) > 0) && (
                          <div className="mt-1 flex sm:justify-end">
                            <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 tabular-nums">
                              <Ticket className="h-3 w-3 shrink-0" aria-hidden="true" />
                              {b.voucher_code ? `Mã ${b.voucher_code}` : 'Giảm giá'}
                              {Number(b.discount_amount || 0) > 0
                                ? ` · -${formatCurrencyVnd(b.discount_amount)}`
                                : ''}
                            </span>
                          </div>
                        )}
                        {(b.payment_status === 'partial' || refundedAmount > 0) && (
                          <p className="mt-0.5 tabular-nums text-[11px] font-medium text-[#687176]">
                            Đã thanh toán {formatCurrencyVnd(paidAmount)} · Còn lại{' '}
                            <span className="font-semibold text-[#03121A]">
                              {formatCurrencyVnd(remainingAmount)}
                            </span>
                            {refundedAmount > 0
                              ? ` · Đã hoàn ${formatCurrencyVnd(refundedAmount)}`
                              : ''}
                          </p>
                        )}
                        <p className="text-xs font-medium text-[#687176]">{nights} đêm</p>
                      </div>
                    </div>

                    {b.guest_note && (
                      <div className="flex items-start gap-2 rounded-lg border border-[#E5E7EB] bg-[#F7F9FA] px-3 py-2 text-xs text-[#03121A]">
                        <MessageSquareText
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0194F3]"
                          aria-hidden="true"
                        />
                        <p className="min-w-0 break-words">
                          <span className="font-semibold text-[#687176]">Ghi chú: </span>
                          {b.guest_note}
                        </p>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#E5E7EB] pt-4">
                      <div className="flex flex-wrap items-center gap-3 text-sm text-[#03121A]">
                        <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#ECF8FF] px-3 py-1.5 text-xs font-semibold text-[#007CE8]">
                          <CalendarDays className="h-4 w-4" aria-hidden="true" />
                          Nhận phòng: {formatDateVi(b.check_in)}
                        </span>
                        <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#F7F9FA] px-3 py-1.5 text-xs font-semibold text-[#03121A]">
                          <CalendarDays className="h-4 w-4 text-[#687176]" aria-hidden="true" />
                          Trả phòng: {formatDateVi(b.check_out)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {canPayQr && (
                          <button
                            type="button"
                            onClick={() => setQrBooking(b)}
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#FF5E1F] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-[#E04F16]"
                          >
                            <QrCode className="h-4 w-4" aria-hidden="true" />
                            <span>Thanh toán QR</span>
                          </button>
                        )}

                        {b.status === 'completed' && !b.has_review && (
                          <button
                            type="button"
                            onClick={() => setReviewTarget(b)}
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-800 transition hover:bg-amber-100"
                          >
                            <Star className="h-4 w-4" aria-hidden="true" />
                            <span>Đánh giá</span>
                          </button>
                        )}

                        {b.status === 'completed' && b.has_review && b.review && (
                          <span className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800">
                            <Star
                              className="h-3.5 w-3.5 fill-amber-400 text-amber-400"
                              aria-hidden="true"
                            />
                            <span className="tabular-nums">
                              Đã đánh giá {b.review.rating}/5
                            </span>
                          </span>
                        )}

                        <button
                          type="button"
                          onClick={() => setInvoiceBooking(b)}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-white px-3.5 py-2 text-xs font-semibold text-[#03121A] transition hover:border-[#0194F3]/40 hover:bg-[#ECF8FF] hover:text-[#007CE8]"
                        >
                          <Printer className="h-4 w-4" aria-hidden="true" />
                          <span>In hóa đơn</span>
                        </button>

                        {canCancel && (
                          <button
                            type="button"
                            onClick={() => setCancelTarget(b)}
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
                          >
                            <XCircle className="h-4 w-4" aria-hidden="true" />
                            <span>Hủy đặt phòng</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Xác nhận hủy đơn đặt phòng"
        message={
          cancelTarget
            ? `Bạn có chắc chắn muốn hủy đơn #${cancelTarget.id} cho Phòng ${cancelTarget.room_number} (${formatDateVi(cancelTarget.check_in)} đến ${formatDateVi(cancelTarget.check_out)})?`
            : ''
        }
        confirmLabel="Xác nhận hủy đơn"
        cancelLabel="Giữ lại đơn"
        danger
        busy={cancelling}
        onConfirm={handleConfirmCancel}
        onClose={() => setCancelTarget(null)}
      />

      <VietQRModal
        key={qrBooking?.id ?? 'qr-closed'}
        open={Boolean(qrBooking)}
        booking={qrBooking}
        onPaid={() => loadBookings()}
        onClose={() => setQrBooking(null)}
      />

      <ReviewDialog
        key={reviewTarget?.id ?? 'review-closed'}
        open={Boolean(reviewTarget)}
        booking={reviewTarget}
        onSubmitted={() => loadBookings()}
        onClose={() => setReviewTarget(null)}
      />

      <InvoiceModal
        open={Boolean(invoiceBooking)}
        booking={invoiceBooking}
        fallbackCustomer={user}
        onClose={() => setInvoiceBooking(null)}
      />
    </div>
  );
}
