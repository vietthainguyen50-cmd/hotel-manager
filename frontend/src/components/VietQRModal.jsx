import { useEffect, useId, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Check, CheckCircle2, Copy, QrCode, RefreshCw, X } from 'lucide-react';
import api from '../services/api';
import { formatCurrencyVnd } from '../utils/dateUtils';
import { attachDialogLightDismissFallback } from '../utils/polyfills';

const DEFAULT_VIETQR_CONFIG = {
  bank_id: 'MB',
  account_no: '0123456789',
  account_name: 'HOTEL DEMO',
  webhook_enabled: false,
  simulator_enabled: false,
};

const BANK_DISPLAY_NAMES = {
  MB: 'MB Bank (Quân đội)',
  VCB: 'Vietcombank',
  TCB: 'Techcombank',
  ACB: 'ACB',
  BIDV: 'BIDV',
  VPB: 'VPBank',
  ICB: 'VietinBank',
  CTG: 'VietinBank',
  TPB: 'TPBank',
};

export default function VietQRModal({ open, booking, onClose, onPaid }) {
  const dialogRef = useRef(null);
  const onPaidRef = useRef(onPaid);
  const titleId = useId();
  const [config, setConfig] = useState(DEFAULT_VIETQR_CONFIG);
  const [failedQrUrl, setFailedQrUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const [paidBookingId, setPaidBookingId] = useState(null);

  useEffect(() => {
    onPaidRef.current = onPaid;
  }, [onPaid]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;

    if (open) {
      if (!dialog.open) dialog.showModal();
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

  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;

    (async () => {
      try {
        const res = await api.get('/payments/vietqr-config');
        if (!cancelled && res?.data) {
          setConfig({
            bank_id: res.data.bank_id || DEFAULT_VIETQR_CONFIG.bank_id,
            account_no: res.data.account_no || DEFAULT_VIETQR_CONFIG.account_no,
            account_name: res.data.account_name || DEFAULT_VIETQR_CONFIG.account_name,
            webhook_enabled: Boolean(res.data.webhook_enabled),
            simulator_enabled: Boolean(res.data.simulator_enabled),
          });
        }
      } catch {
        if (!cancelled) {
          setConfig(DEFAULT_VIETQR_CONFIG);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open]);

  const bookingId = booking?.id;
  const isAlreadyPaid =
    booking?.payment_status === 'paid' ||
    Boolean(bookingId && paidBookingId === bookingId);

  useEffect(() => {
    if (!open || !bookingId || isAlreadyPaid) return undefined;
    let cancelled = false;
    let intervalId;

    const pollPaymentStatus = async () => {
      try {
        const res = await api.get('/bookings/my');
        if (cancelled) return;
        const list = Array.isArray(res?.data) ? res.data : res?.data?.bookings || [];
        const updated = list.find((item) => Number(item?.id) === Number(bookingId));
        if (updated && updated.payment_status === 'paid') {
          clearInterval(intervalId);
          setPaidBookingId(bookingId);
          toast.success('Thanh toán đã được xác nhận tự động!');
          onPaidRef.current?.(updated);
        }
      } catch {
        // Ignore transient network errors while polling.
      }
    };

    intervalId = setInterval(pollPaymentStatus, 4000);

    return () => {
      cancelled = true;
      clearInterval(intervalId);
    };
  }, [open, bookingId, isAlreadyPaid]);

  const totalPrice = Math.round(Number(booking?.total_price || 0));
  const rawRemaining =
    booking?.remaining_amount !== undefined
      ? Math.round(Number(booking.remaining_amount))
      : totalPrice;
  const amount = rawRemaining > 0 ? rawRemaining : totalPrice;
  const paidAmount =
    booking?.paid_amount !== undefined
      ? Math.round(Number(booking.paid_amount))
      : Math.max(0, totalPrice - amount);
  const isPartiallyPaid =
    (booking?.payment_status === 'partial' || paidAmount > 0) &&
    rawRemaining > 0 &&
    rawRemaining < totalPrice;
  const transferContent = booking ? `DATPHONG${booking.id}` : '';
  const qrUrl = booking
    ? `https://img.vietqr.io/image/${encodeURIComponent(config.bank_id)}-${encodeURIComponent(config.account_no)}-compact2.png?amount=${amount}&addInfo=${encodeURIComponent(transferContent)}&accountName=${encodeURIComponent(config.account_name)}`
    : '';
  const imgError = Boolean(qrUrl && failedQrUrl === qrUrl);
  const bankLabel =
    BANK_DISPLAY_NAMES[String(config.bank_id || '').toUpperCase()] || config.bank_id;
  const autoConfirmEnabled = config.webhook_enabled || config.simulator_enabled;

  const handleCopyContent = async () => {
    if (!transferContent) return;
    try {
      await navigator.clipboard?.writeText(transferContent);
      setCopied(true);
      toast.success(`Đã sao chép "${transferContent}"`);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Trình duyệt không hỗ trợ sao chép tự động.');
    }
  };

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby={titleId}
      className="app-dialog"
    >
      <div className="p-6">
        <div className="flex items-center justify-between gap-4 border-b border-[#E5E7EB] pb-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#ECF8FF] text-[#0194F3]">
              <QrCode className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h1 id={titleId} className="text-lg font-bold text-[#03121A]">
                Thanh toán chuyển khoản VietQR
              </h1>
              {booking && (
                <p className="text-xs text-[#687176]">
                  Đơn đặt phòng #{booking.id} — Phòng {booking.room_number}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            autoFocus
            onClick={() => dialogRef.current?.close('cancel')}
            aria-label="Đóng hộp thoại thanh toán QR"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[#687176] transition hover:bg-[#ECF8FF] hover:text-[#03121A]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {booking && (
          <div className="mt-5 space-y-4">
            {isAlreadyPaid && (
              <div
                role="status"
                className="flex items-center gap-2.5 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-800"
              >
                <CheckCircle2
                  className="h-5 w-5 shrink-0 text-emerald-600"
                  aria-hidden="true"
                />
                <span>Thanh toán đã được xác nhận tự động!</span>
              </div>
            )}

            <div className="flex flex-col items-center rounded-xl border border-[#E5E7EB] bg-[#F7F9FA] p-4">
              {!imgError ? (
                <img
                  src={qrUrl}
                  alt={`Mã VietQR thanh toán đơn #${booking.id}`}
                  onError={() => setFailedQrUrl(qrUrl)}
                  className="h-64 w-64 rounded-lg bg-white object-contain p-2 shadow-xs"
                />
              ) : (
                <div className="flex h-52 w-full flex-col items-center justify-center rounded-lg border border-dashed border-[#E5E7EB] bg-white p-4 text-center text-sm text-[#687176]">
                  <QrCode className="h-10 w-10 text-[#0194F3]" aria-hidden="true" />
                  <p className="mt-2 font-medium text-[#03121A]">
                    Không tải được ảnh VietQR trực tuyến
                  </p>
                  <p className="mt-1 text-xs">
                    Bạn vẫn có thể chuyển khoản thủ công theo thông tin bên dưới.
                  </p>
                </div>
              )}
            </div>

            <div className="space-y-2.5 rounded-xl border border-[#E5E7EB] bg-white p-4 text-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[#687176]">Ngân hàng</span>
                <span className="font-semibold text-[#03121A]">{bankLabel}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-[#687176]">Số tài khoản</span>
                <span className="tabular-nums font-bold text-[#03121A]">
                  {config.account_no}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-[#687176]">Chủ tài khoản</span>
                <span className="font-semibold text-[#03121A]">
                  {config.account_name}
                </span>
              </div>
              {isPartiallyPaid && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  Bạn đã thanh toán trước{' '}
                  <strong className="tabular-nums">{formatCurrencyVnd(paidAmount)}</strong>{' '}
                  trên tổng{' '}
                  <strong className="tabular-nums">{formatCurrencyVnd(totalPrice)}</strong>.
                  Mã QR bên trên đã điền sẵn số tiền còn lại.
                </div>
              )}
              <div className="flex items-center justify-between gap-3 border-t border-[#E5E7EB] pt-2.5">
                <span className="text-[#687176]">
                  {isPartiallyPaid ? 'Số tiền còn lại cần chuyển' : 'Số tiền thanh toán'}
                </span>
                <span className="tabular-nums text-base font-extrabold text-[#FF5E1F]">
                  {formatCurrencyVnd(amount)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-[#687176]">Nội dung chuyển khoản</span>
                <div className="flex items-center gap-2">
                  <code className="rounded bg-[#ECF8FF] px-2 py-0.5 text-xs font-bold text-[#007CE8]">
                    {transferContent}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyContent}
                    className="inline-flex items-center gap-1 rounded-md border border-[#E5E7EB] px-2 py-1 text-xs font-semibold text-[#03121A] hover:bg-[#F7F9FA]"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                        <span>Đã chép</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Chép</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>

            {!isAlreadyPaid && (
              autoConfirmEnabled ? (
                <p className="flex items-start gap-2 rounded-xl border border-[#0194F3]/30 bg-[#ECF8FF] px-3.5 py-2.5 text-xs leading-relaxed text-[#03121A]">
                  <RefreshCw
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin text-[#0194F3]"
                    aria-hidden="true"
                  />
                  <span>
                    Hệ thống hỗ trợ xác nhận tự động trong vài giây sau khi bạn chuyển khoản đúng nội dung{' '}
                    <strong>{transferContent}</strong>. Vui lòng giữ cửa sổ này mở để theo dõi trạng thái.
                  </span>
                </p>
              ) : (
                <p className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs leading-relaxed text-amber-900">
                  Lưu ý: Đây là mã QR mô phỏng phục vụ đồ án (tài khoản ngân hàng demo). Sau khi chuyển khoản, lễ tân sẽ xác nhận trạng thái thanh toán cho đơn của bạn.
                </p>
              )
            )}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => dialogRef.current?.close('close')}
                className="min-h-[42px] rounded-xl bg-[#0194F3] px-5 py-2 text-sm font-semibold text-white transition hover:bg-[#007CE8]"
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
