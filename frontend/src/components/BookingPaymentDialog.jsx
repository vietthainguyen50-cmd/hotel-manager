import { useEffect, useId, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Wallet, X } from 'lucide-react';
import api from '../services/api';
import { PaymentStatusBadge } from './StatusBadge';
import { getPaymentMethodLabel } from '../utils/paymentLabels';
import { formatCurrencyVnd } from '../utils/dateUtils';
import { getRequestErrorMessage } from '../utils/formValidation';
import { attachDialogLightDismissFallback } from '../utils/polyfills';

const TX_TYPE_OPTIONS = [
  { value: 'deposit', label: 'Đặt cọc', cta: 'Ghi nhận đặt cọc' },
  { value: 'payment', label: 'Thanh toán', cta: 'Ghi nhận thanh toán' },
  { value: 'refund', label: 'Hoàn tiền', cta: 'Xác nhận hoàn tiền' },
];

const TX_BADGE_MAP = {
  deposit: {
    label: 'Đặt cọc',
    classes: 'bg-amber-100 text-amber-800 border-amber-200',
  },
  payment: {
    label: 'Thanh toán',
    classes: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  },
  refund: {
    label: 'Hoàn tiền',
    classes: 'bg-purple-100 text-purple-800 border-purple-200',
  },
};

const PAYMENT_METHODS = [
  { value: 'cash', label: 'Tiền mặt' },
  { value: 'transfer', label: 'Chuyển khoản' },
  { value: 'card', label: 'Thẻ ngân hàng' },
];

function resolveActiveTxType(selectedType, canCollect, canRefund) {
  if (selectedType === 'refund' && !canRefund) {
    return canCollect ? 'payment' : 'refund';
  }
  if ((selectedType === 'deposit' || selectedType === 'payment') && !canCollect) {
    return canRefund ? 'refund' : selectedType;
  }
  return selectedType;
}

function formatDateTimeVi(raw) {
  if (!raw) return '—';
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(String(raw))
    ? `${String(raw).replace(' ', 'T')}Z`
    : String(raw);
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return String(raw);
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export default function BookingPaymentDialog({ open, booking, onChanged, onClose }) {
  const dialogRef = useRef(null);
  const titleId = useId();
  const idPrefix = useId();

  const [transactions, setTransactions] = useState([]);
  const [ledger, setLedger] = useState(null);
  const [loading, setLoading] = useState(false);

  const [txType, setTxType] = useState('payment');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('cash');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const resetForm = () => {
    setTxType('payment');
    setAmount('');
    setMethod('cash');
    setNote('');
    setErrorMsg('');
    setTransactions([]);
    setLedger(null);
  };

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;

    if (open) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close('');
    }
    return undefined;
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;

    const handleClose = () => {
      dialog.returnValue = '';
      resetForm();
      onClose?.();
    };

    dialog.addEventListener('close', handleClose);
    const detachFallback = attachDialogLightDismissFallback(dialog, () => {
      dialog.close('');
    });

    return () => {
      dialog.removeEventListener('close', handleClose);
      detachFallback();
    };
  }, [onClose]);

  const bookingId = booking?.id;

  useEffect(() => {
    if (!open || !bookingId) return undefined;

    let cancelled = false;
    const fetchPayments = async () => {
      setLoading(true);
      setErrorMsg('');
      try {
        const res = await api.get(`/admin/bookings/${bookingId}/payments`);
        if (cancelled) return;
        setTransactions(Array.isArray(res.data?.transactions) ? res.data.transactions : []);
        setLedger({
          total_price:
            res.data?.total_price != null ? Number(res.data.total_price) : undefined,
          paid_amount:
            res.data?.paid_amount != null ? Number(res.data.paid_amount) : undefined,
          refunded_amount:
            res.data?.refunded_amount != null
              ? Number(res.data.refunded_amount)
              : undefined,
          remaining_amount:
            res.data?.remaining_amount != null
              ? Number(res.data.remaining_amount)
              : undefined,
          payment_status: res.data?.payment_status ?? undefined,
        });
      } catch (err) {
        if (cancelled) return;
        setErrorMsg(getRequestErrorMessage(err, 'Không thể tải lịch sử giao dịch thanh toán.'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchPayments();
    return () => {
      cancelled = true;
    };
  }, [open, bookingId]);

  const totalPrice = Number(ledger?.total_price ?? booking?.total_price ?? 0);
  const paidAmount = Number(
    ledger?.paid_amount ??
      booking?.paid_amount ??
      (booking?.payment_status === 'paid' ? totalPrice : 0)
  );
  const refundedAmount = Number(ledger?.refunded_amount ?? booking?.refunded_amount ?? 0);
  const remainingAmount =
    ledger?.remaining_amount !== undefined
      ? Number(ledger.remaining_amount)
      : booking?.remaining_amount !== undefined
        ? Number(booking.remaining_amount)
        : Math.max(0, totalPrice - paidAmount);
  const paymentStatus = ledger?.payment_status ?? booking?.payment_status ?? 'unpaid';

  const progressPct =
    totalPrice > 0 ? Math.min(100, Math.round((paidAmount / totalPrice) * 100)) : 0;

  const isBookingClosed = ['cancelled', 'no_show'].includes(booking?.status);
  const canCollect = !isBookingClosed && remainingAmount > 0;
  const canRefund = paidAmount > 0;

  // Keep active type valid when remaining or paid balance hits 0
  const effectiveType = resolveActiveTxType(txType, canCollect, canRefund);

  const canSubmitAny = canCollect || canRefund;
  const maxAllowed = effectiveType === 'refund' ? paidAmount : remainingAmount;
  const activeOption =
    TX_TYPE_OPTIONS.find((item) => item.value === effectiveType) || TX_TYPE_OPTIONS[1];

  const handleSelectType = (nextType) => {
    setTxType(nextType);
    if (nextType !== effectiveType) {
      setAmount('');
      setErrorMsg('');
    }
  };

  const handleQuickAmount = (value) => {
    const rounded = Math.max(0, Math.round(value));
    setAmount(rounded > 0 ? String(rounded) : '');
    setErrorMsg('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!booking || submitting || !canSubmitAny) return;

    const parsedAmount = Number(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setErrorMsg('Vui lòng nhập số tiền giao dịch lớn hơn 0.');
      return;
    }
    if (effectiveType === 'refund' && parsedAmount > paidAmount) {
      setErrorMsg(
        `Số tiền hoàn không được vượt quá số tiền đã thu ròng (${formatCurrencyVnd(paidAmount)}).`
      );
      return;
    }
    if (effectiveType !== 'refund' && parsedAmount > remainingAmount) {
      setErrorMsg(
        `Số tiền thu không được vượt quá số tiền còn lại (${formatCurrencyVnd(remainingAmount)}).`
      );
      return;
    }

    setSubmitting(true);
    setErrorMsg('');
    try {
      const res = await api.post(`/admin/bookings/${booking.id}/payments`, {
        type: effectiveType,
        amount: Math.round(parsedAmount),
        method,
        note: note.trim(),
      });

      const updatedBooking = res.data?.booking;
      if (Array.isArray(res.data?.transactions)) {
        setTransactions(res.data.transactions);
      } else if (res.data?.transaction) {
        setTransactions((prev) => [res.data.transaction, ...prev]);
      }

      if (updatedBooking) {
        const nextTotal = Number(updatedBooking.total_price ?? totalPrice);
        const nextPaid = Number(updatedBooking.paid_amount ?? 0);
        const nextRefunded = Number(updatedBooking.refunded_amount ?? 0);
        const nextRemaining =
          updatedBooking.remaining_amount != null
            ? Number(updatedBooking.remaining_amount)
            : Math.max(0, nextTotal - nextPaid);
        const nextClosed = ['cancelled', 'no_show'].includes(
          updatedBooking.status ?? booking?.status
        );
        setLedger({
          total_price: nextTotal,
          paid_amount: nextPaid,
          refunded_amount: nextRefunded,
          remaining_amount: nextRemaining,
          payment_status: updatedBooking.payment_status ?? paymentStatus,
        });
        // Persist the submitted mode while still valid so partial refunds don't snap back to stale txType
        setTxType(
          resolveActiveTxType(effectiveType, !nextClosed && nextRemaining > 0, nextPaid > 0)
        );
        onChanged?.(updatedBooking);
      } else {
        setTxType(effectiveType);
      }

      setAmount('');
      setNote('');
      toast.success(res.data?.message || 'Đã ghi nhận giao dịch thanh toán.');
    } catch (err) {
      const msg = getRequestErrorMessage(err, 'Không thể ghi nhận giao dịch thanh toán.');
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby={titleId}
      style={{ maxInlineSize: 'min(94dvw, 42rem)' }}
      className="app-dialog"
    >
      <div className="p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4 border-b border-[#E5E7EB] pb-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#ECF8FF] text-[#0194F3]">
              <Wallet className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 id={titleId} className="text-lg font-bold text-[#03121A]">
                  Thanh toán &amp; Đặt cọc {booking ? `— Đơn #${booking.id}` : ''}
                </h1>
                {booking && <PaymentStatusBadge status={paymentStatus} />}
              </div>
              {booking && (
                <p className="mt-0.5 text-xs text-[#687176]">
                  Khách: {booking.guest_name} · Phòng {booking.room_number}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => dialogRef.current?.close('cancel')}
            aria-label="Đóng hộp thoại thanh toán"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#687176] transition hover:bg-[#ECF8FF] hover:text-[#03121A]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {booking && (
          <div className="mt-5 space-y-5">
            {/* Unified Financial Summary Ledger */}
            <div className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white">
              <div className="grid grid-cols-2 divide-y divide-[#E5E7EB] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                <div className="px-4 py-3">
                  <p className="text-xs text-[#687176]">Tổng hóa đơn</p>
                  <p className="mt-0.5 tabular-nums text-sm font-bold text-[#03121A]">
                    {formatCurrencyVnd(totalPrice)}
                  </p>
                </div>
                <div className="px-4 py-3">
                  <p className="text-xs text-[#687176]">Đã thu ròng</p>
                  <p className="mt-0.5 tabular-nums text-sm font-bold text-emerald-700">
                    {formatCurrencyVnd(paidAmount)}
                  </p>
                </div>
                <div className="px-4 py-3">
                  <p className="text-xs text-[#687176]">Đã hoàn</p>
                  <p className="mt-0.5 tabular-nums text-sm font-bold text-purple-700">
                    {formatCurrencyVnd(refundedAmount)}
                  </p>
                </div>
                <div className="px-4 py-3">
                  <p className="text-xs text-[#687176]">Còn lại</p>
                  <p
                    className={`mt-0.5 tabular-nums text-sm font-extrabold ${
                      remainingAmount > 0 ? 'text-[#FF5E1F]' : 'text-emerald-700'
                    }`}
                  >
                    {formatCurrencyVnd(remainingAmount)}
                  </p>
                </div>
              </div>

              <div className="border-t border-[#E5E7EB] bg-[#F7F9FA] px-4 py-2.5">
                <div className="flex items-center justify-between text-xs text-[#687176]">
                  <span>Tiến độ thanh toán</span>
                  <span className="tabular-nums font-semibold text-[#03121A]">
                    {progressPct}%
                  </span>
                </div>
                <div
                  className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#E5E7EB]"
                  role="progressbar"
                  aria-valuenow={progressPct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Tiến độ thanh toán hóa đơn"
                >
                  <div
                    className={`h-full rounded-full transition-all ${
                      progressPct >= 100 ? 'bg-emerald-500' : 'bg-[#0194F3]'
                    }`}
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700"
              >
                {errorMsg}
              </div>
            )}

            {/* Transaction Form */}
            {canSubmitAny ? (
              <form
                onSubmit={handleSubmit}
                noValidate
                className="space-y-4 rounded-xl border border-[#E5E7EB] bg-[#F7F9FA] p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-bold text-[#03121A]">
                    Ghi nhận giao dịch mới
                  </span>
                  <div
                    className="inline-flex rounded-xl border border-[#E5E7EB] bg-white p-1"
                    role="group"
                    aria-label="Loại giao dịch"
                  >
                    {TX_TYPE_OPTIONS.map((opt) => {
                      const disabled =
                        opt.value === 'refund' ? !canRefund : !canCollect;
                      const active = effectiveType === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          disabled={disabled}
                          aria-pressed={active}
                          onClick={() => handleSelectType(opt.value)}
                          className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                            active
                              ? opt.value === 'refund'
                                ? 'bg-purple-600 text-white'
                                : 'bg-[#0194F3] text-white'
                              : 'text-[#03121A] hover:bg-[#ECF8FF] hover:text-[#007CE8]'
                          } disabled:cursor-not-allowed disabled:opacity-40`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <label
                        htmlFor={`${idPrefix}-amount`}
                        className="text-xs font-semibold text-[#03121A]"
                      >
                        Số tiền (VNĐ)
                      </label>
                      <div className="flex flex-wrap items-center gap-1">
                        {effectiveType === 'refund' ? (
                          <button
                            type="button"
                            onClick={() => handleQuickAmount(paidAmount)}
                            className="rounded-md border border-purple-200 bg-purple-50 px-2 py-0.5 text-[11px] font-semibold text-purple-700 transition hover:bg-purple-100"
                          >
                            Hoàn toàn bộ
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                handleQuickAmount(
                                  Math.min(remainingAmount, totalPrice * 0.3)
                                )
                              }
                              className="rounded-md border border-[#E5E7EB] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#03121A] transition hover:border-[#0194F3]/40 hover:bg-[#ECF8FF] hover:text-[#007CE8]"
                            >
                              Cọc 30%
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleQuickAmount(
                                  Math.min(remainingAmount, totalPrice * 0.5)
                                )
                              }
                              className="rounded-md border border-[#E5E7EB] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#03121A] transition hover:border-[#0194F3]/40 hover:bg-[#ECF8FF] hover:text-[#007CE8]"
                            >
                              Cọc 50%
                            </button>
                            <button
                              type="button"
                              onClick={() => handleQuickAmount(remainingAmount)}
                              className="rounded-md border border-[#E5E7EB] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#03121A] transition hover:border-[#0194F3]/40 hover:bg-[#ECF8FF] hover:text-[#007CE8]"
                            >
                              Tất toán 100%
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                    <input
                      id={`${idPrefix}-amount`}
                      type="number"
                      min={1000}
                      max={maxAllowed || undefined}
                      step={1000}
                      value={amount}
                      onChange={(e) => {
                        setAmount(e.target.value);
                        setErrorMsg('');
                      }}
                      placeholder={`Tối đa ${formatCurrencyVnd(maxAllowed)}`}
                      className="mt-1 w-full rounded-xl border border-[#E5E7EB] bg-white px-3.5 py-2 text-sm tabular-nums text-[#03121A] focus:border-[#0194F3] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor={`${idPrefix}-method`}
                      className="block text-xs font-semibold text-[#03121A]"
                    >
                      Phương thức
                    </label>
                    <select
                      id={`${idPrefix}-method`}
                      value={method}
                      onChange={(e) => setMethod(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#E5E7EB] bg-white px-3.5 py-2 text-sm text-[#03121A] focus:border-[#0194F3] focus:outline-none"
                    >
                      {PAYMENT_METHODS.map((item) => (
                        <option key={item.value} value={item.value}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                  <div className="flex-1">
                    <label
                      htmlFor={`${idPrefix}-note`}
                      className="block text-xs font-semibold text-[#03121A]"
                    >
                      Ghi chú{' '}
                      <span className="font-normal text-[#687176]">(không bắt buộc)</span>
                    </label>
                    <input
                      id={`${idPrefix}-note`}
                      type="text"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Ví dụ: Khách chuyển khoản đặt cọc qua MB Bank..."
                      className="mt-1 w-full rounded-xl border border-[#E5E7EB] bg-white px-3.5 py-2 text-sm text-[#03121A] focus:border-[#0194F3] focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className={`min-h-[40px] shrink-0 rounded-xl px-4 py-2 text-sm font-bold text-white shadow-xs transition disabled:opacity-50 ${
                      effectiveType === 'refund'
                        ? 'bg-purple-600 hover:bg-purple-700'
                        : 'bg-[#FF5E1F] hover:bg-[#E04F16]'
                    }`}
                  >
                    {submitting ? 'Đang lưu...' : activeOption.cta}
                  </button>
                </div>
              </form>
            ) : (
              <div className="rounded-xl border border-[#E5E7EB] bg-[#F7F9FA] px-4 py-3 text-sm text-[#687176]">
                Đơn đặt phòng này đã đóng và không còn khoản thu hoặc hoàn tiền khả dụng.
              </div>
            )}

            {/* Transaction History */}
            <div>
              <h2 className="text-sm font-bold text-[#03121A]">
                Lịch sử giao dịch{' '}
                <span className="tabular-nums font-semibold text-[#687176]">
                  ({transactions.length})
                </span>
              </h2>

              <div className="mt-2.5 overflow-hidden rounded-xl border border-[#E5E7EB] bg-white">
                {loading ? (
                  <div className="space-y-2 p-4">
                    <div className="h-10 animate-pulse rounded-lg bg-[#F7F9FA]" />
                    <div className="h-10 animate-pulse rounded-lg bg-[#F7F9FA]" />
                  </div>
                ) : transactions.length === 0 ? (
                  <p className="px-4 py-6 text-center text-sm text-[#687176]">
                    Chưa có giao dịch thanh toán nào được ghi nhận.
                  </p>
                ) : (
                  <ul className="divide-y divide-[#E5E7EB]">
                    {transactions.map((tx) => {
                      const badge = TX_BADGE_MAP[tx.type] || TX_BADGE_MAP.payment;
                      const isRefund = tx.type === 'refund';
                      return (
                        <li
                          key={tx.id}
                          className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${badge.classes}`}
                              >
                                {badge.label}
                              </span>
                              <span className="text-xs font-medium text-[#03121A]">
                                {getPaymentMethodLabel(tx.method)}
                              </span>
                              <span className="tabular-nums text-xs text-[#687176]">
                                {formatDateTimeVi(tx.created_at)}
                              </span>
                            </div>
                            {tx.note && (
                              <p className="text-xs text-[#687176]">{tx.note}</p>
                            )}
                          </div>

                          <span
                            className={`tabular-nums text-sm font-bold whitespace-nowrap ${
                              isRefund ? 'text-purple-700' : 'text-emerald-700'
                            }`}
                          >
                            {isRefund ? '−' : '+'}
                            {formatCurrencyVnd(tx.amount)}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>

            <div className="flex justify-end border-t border-[#E5E7EB] pt-4">
              <button
                type="button"
                onClick={() => dialogRef.current?.close('close')}
                className="min-h-[40px] rounded-xl border border-[#E5E7EB] bg-white px-4 py-2 text-sm font-semibold text-[#03121A] transition hover:bg-[#F7F9FA]"
              >
                Đóng
              </button>
            </div>
          </div>
        )}
      </div>
    </dialog>
  );
}
