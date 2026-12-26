import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Building2, Printer, X } from 'lucide-react';
import { getPaymentMethodLabel } from '../utils/paymentLabels';
import {
  calculateNights,
  formatCurrencyVnd,
  formatDateVi,
  getTodayIso,
} from '../utils/dateUtils';
import { attachDialogLightDismissFallback } from '../utils/polyfills';

function InvoiceSheet({ booking, fallbackCustomer }) {
  const nights = Math.max(1, calculateNights(booking.check_in, booking.check_out));
  const charges = Array.isArray(booking.charges) ? booking.charges : [];
  const chargesTotal = charges.reduce((s, c) => s + Number(c.amount || 0), 0);
  const roomTotal = Math.max(0, Number(booking.total_price || 0) - chargesTotal);
  const unitPrice =
    nights > 0 ? roomTotal / nights : Number(booking.base_price || roomTotal);
  const invoiceCode = `HD-${String(booking.id).padStart(5, '0')}`;
  const exportDate = formatDateVi(getTodayIso());

  const customerName =
    booking.guest_name || fallbackCustomer?.full_name || 'Khách hàng';
  const customerEmail = booking.guest_email || fallbackCustomer?.email || '—';
  const customerPhone = booking.guest_phone || fallbackCustomer?.phone || '—';
  const paidAmount = Number(
    booking.paid_amount ??
      (booking.payment_status === 'paid' ? booking.total_price : 0)
  );
  const refundedAmount = Number(booking.refunded_amount || 0);
  const remainingAmount =
    booking.remaining_amount !== undefined
      ? Number(booking.remaining_amount)
      : Math.max(0, Number(booking.total_price || 0) - paidAmount);
  const showBalanceBreakdown =
    booking.payment_status === 'partial' ||
    booking.payment_status === 'refunded' ||
    paidAmount > 0 ||
    refundedAmount > 0;
  const paymentStatusMeta =
    booking.payment_status === 'paid'
      ? { label: 'Đã thanh toán', cls: 'text-emerald-700' }
      : booking.payment_status === 'partial'
        ? { label: 'Đã đặt cọc', cls: 'text-amber-700' }
        : booking.payment_status === 'refunded'
          ? { label: 'Đã hoàn tiền', cls: 'text-purple-700' }
          : { label: 'Chưa thanh toán', cls: 'text-amber-700' };

  return (
    <div className="rounded-xl border border-[#E5E7EB] bg-white p-6 text-[#03121A] sm:p-8">
      {/* Hotel Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-[#0194F3] pb-5">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0194F3] text-white">
            <Building2 className="h-6 w-6" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-xl font-extrabold tracking-tight text-[#03121A]">
              AURORA HOTEL
            </h2>
            <p className="text-xs text-[#687176]">
              Hệ thống Quản lý Khách sạn &amp; Đặt phòng trực tuyến
            </p>
          </div>
        </div>

        <div className="text-left sm:text-right">
          <p className="text-xs font-semibold text-[#0194F3]">HÓA ĐƠN THANH TOÁN</p>
          <p className="mt-0.5 tabular-nums text-base font-extrabold text-[#03121A]">
            {invoiceCode}
          </p>
          <p className="text-xs text-[#687176]">Ngày xuất: {exportDate}</p>
        </div>
      </div>

      {/* Customer & Stay Details */}
      <div className="mt-5 grid grid-cols-1 gap-4 rounded-xl bg-[#F7F9FA] p-4 text-sm sm:grid-cols-2">
        <div className="space-y-1">
          <p className="text-xs font-bold text-[#687176]">Thông tin khách hàng</p>
          <p className="font-bold text-[#03121A]">{customerName}</p>
          <p className="text-xs text-[#687176]">Email: {customerEmail}</p>
          <p className="text-xs text-[#687176]">Số điện thoại: {customerPhone}</p>
          {booking.guest_id_number && (
            <p className="tabular-nums text-xs text-[#687176]">
              CCCD / Hộ chiếu: {booking.guest_id_number}
            </p>
          )}
        </div>

        <div className="space-y-1 sm:text-right">
          <p className="text-xs font-bold text-[#687176]">Thông tin lưu trú</p>
          <p className="font-bold text-[#03121A]">
            Phòng {booking.room_number} — {booking.room_type_name}
          </p>
          <p className="tabular-nums text-xs text-[#687176]">
            Nhận phòng: {formatDateVi(booking.check_in)} | Trả phòng:{' '}
            {formatDateVi(booking.check_out)}
          </p>
          <p className="text-xs text-[#687176]">
            Số khách: {booking.guests_count} khách
          </p>
        </div>
      </div>

      {/* Line Items Table */}
      <div className="mt-5 overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-[#E5E7EB] bg-[#ECF8FF] text-xs font-bold text-[#03121A]">
              <th scope="col" className="px-3 py-2.5">
                Dịch vụ / Hạng phòng
              </th>
              <th scope="col" className="px-3 py-2.5 text-center">
                {charges.length > 0 ? 'Số đêm / SL' : 'Số đêm'}
              </th>
              <th scope="col" className="px-3 py-2.5 text-right">
                Đơn giá
              </th>
              <th scope="col" className="px-3 py-2.5 text-right">
                Thành tiền
              </th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-[#E5E7EB]">
              <td className="px-3 py-3">
                <p className="font-semibold text-[#03121A]">
                  Tiền phòng {booking.room_number} ({booking.room_type_name})
                </p>
                <p className="text-xs text-[#687176]">
                  Mã đơn đặt phòng #{booking.id}
                </p>
              </td>
              <td className="px-3 py-3 text-center tabular-nums font-medium">
                {charges.length > 0 ? `${nights} đêm` : nights}
              </td>
              <td className="px-3 py-3 text-right tabular-nums">
                {formatCurrencyVnd(unitPrice)}
              </td>
              <td className="px-3 py-3 text-right tabular-nums font-bold text-[#03121A]">
                {formatCurrencyVnd(roomTotal)}
              </td>
            </tr>

            {charges.map((charge) => (
              <tr key={charge.id} className="border-b border-[#E5E7EB]">
                <td className="px-3 py-3">
                  <p className="font-semibold text-[#03121A]">{charge.name}</p>
                  {charge.note && (
                    <p className="text-xs text-[#687176]">{charge.note}</p>
                  )}
                </td>
                <td className="px-3 py-3 text-center tabular-nums font-medium">
                  {charge.quantity}
                </td>
                <td className="px-3 py-3 text-right tabular-nums">
                  {formatCurrencyVnd(charge.unit_price)}
                </td>
                <td className="px-3 py-3 text-right tabular-nums font-bold text-[#03121A]">
                  {formatCurrencyVnd(charge.amount)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Payment Summary */}
      <div className="mt-5 flex flex-col justify-between gap-4 border-t border-[#E5E7EB] pt-4 sm:flex-row sm:items-end">
        <div className="space-y-1 text-xs text-[#687176]">
          <p>
            Phương thức thanh toán:{' '}
            <strong className="text-[#03121A]">
              {getPaymentMethodLabel(booking.payment_method)}
            </strong>
          </p>
          <p>
            Trạng thái thanh toán:{' '}
            <strong className={paymentStatusMeta.cls}>
              {paymentStatusMeta.label}
            </strong>
          </p>
          {booking.paid_at && (
            <p>Thời điểm ghi nhận: {formatDateVi(booking.paid_at)}</p>
          )}
        </div>

        <div className="rounded-xl bg-[#FFF3EE] px-4 py-3 text-left sm:min-w-[260px] sm:text-right">
          {chargesTotal > 0 && (
            <div className="mb-2 space-y-1 border-b border-[#FF5E1F]/15 pb-2 text-xs">
              <div className="flex items-center justify-between gap-6 text-[#687176]">
                <span>Tiền phòng</span>
                <span className="tabular-nums font-semibold text-[#03121A]">
                  {formatCurrencyVnd(roomTotal)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-6 text-[#687176]">
                <span>Dịch vụ / Phụ thu</span>
                <span className="tabular-nums font-semibold text-[#03121A]">
                  {formatCurrencyVnd(chargesTotal)}
                </span>
              </div>
            </div>
          )}
          <p className="text-xs font-semibold text-[#687176]">Tổng cộng hóa đơn</p>
          <p className="mt-0.5 tabular-nums text-xl font-extrabold text-[#FF5E1F]">
            {formatCurrencyVnd(booking.total_price)}
          </p>
          {showBalanceBreakdown && (
            <div className="mt-2.5 space-y-1 border-t border-[#FF5E1F]/15 pt-2 text-xs">
              <div className="flex items-center justify-between gap-6 text-[#687176]">
                <span>Đã thanh toán</span>
                <span className="tabular-nums font-semibold text-emerald-700">
                  {formatCurrencyVnd(paidAmount)}
                </span>
              </div>
              {refundedAmount > 0 && (
                <div className="flex items-center justify-between gap-6 text-[#687176]">
                  <span>Đã hoàn tiền</span>
                  <span className="tabular-nums font-semibold text-purple-700">
                    {formatCurrencyVnd(refundedAmount)}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between gap-6 text-[#03121A]">
                <span className="font-semibold">Còn lại phải thu</span>
                <span
                  className={`tabular-nums font-extrabold ${
                    remainingAmount > 0 ? 'text-[#FF5E1F]' : 'text-emerald-700'
                  }`}
                >
                  {formatCurrencyVnd(remainingAmount)}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Signatures */}
      <div className="mt-8 grid grid-cols-2 gap-6 border-t border-dashed border-[#E5E7EB] pt-6 text-center text-xs text-[#687176]">
        <div>
          <p className="font-bold text-[#03121A]">Khách hàng</p>
          <p className="mt-1">(Ký và ghi rõ họ tên)</p>
          <p className="mt-10 font-semibold text-[#03121A]">{customerName}</p>
        </div>
        <div>
          <p className="font-bold text-[#03121A]">Đại diện Aurora Hotel</p>
          <p className="mt-1">(Xác nhận &amp; đóng dấu)</p>
          <p className="mt-10 font-semibold text-[#0194F3]">Lễ tân Aurora Hotel</p>
        </div>
      </div>
    </div>
  );
}

export default function InvoiceModal({
  open,
  booking,
  fallbackCustomer = null,
  onClose,
}) {
  const dialogRef = useRef(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;

    if (open) {
      document.body.classList.add('printing-invoice');
      if (!dialog.open) dialog.showModal();
    } else {
      document.body.classList.remove('printing-invoice');
      if (dialog.open) dialog.close('');
    }

    return () => {
      document.body.classList.remove('printing-invoice');
    };
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;

    const handleClose = () => {
      dialog.returnValue = '';
      document.body.classList.remove('printing-invoice');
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

  const handlePrint = () => {
    window.print();
  };

  return (
    <>
      <dialog
        ref={dialogRef}
        closedby="any"
        aria-labelledby={titleId}
        style={{ maxInlineSize: 'min(94dvw, 44rem)' }}
        className="app-dialog"
      >
        <div className="p-5 sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-4">
            <h1 id={titleId} className="text-lg font-bold text-[#03121A]">
              Xem trước hóa đơn
            </h1>
            <button
              type="button"
              autoFocus
              onClick={() => dialogRef.current?.close('cancel')}
              aria-label="Đóng xem trước hóa đơn"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-[#687176] transition hover:bg-[#ECF8FF] hover:text-[#03121A]"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          {booking && (
            <InvoiceSheet booking={booking} fallbackCustomer={fallbackCustomer} />
          )}

          <div className="mt-5 flex flex-wrap justify-end gap-3">
            <button
              type="button"
              onClick={() => dialogRef.current?.close('close')}
              className="min-h-[42px] rounded-xl border border-[#E5E7EB] bg-white px-4 py-2 text-sm font-semibold text-[#03121A] transition hover:bg-[#F7F9FA]"
            >
              Đóng
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#FF5E1F] px-5 py-2 text-sm font-bold text-white shadow-xs transition hover:bg-[#E04F16]"
            >
              <Printer className="h-4 w-4" aria-hidden="true" />
              <span>In hóa đơn / Lưu PDF</span>
            </button>
          </div>
        </div>
      </dialog>

      {open &&
        booking &&
        createPortal(
          <div className="print-only-invoice">
            <InvoiceSheet booking={booking} fallbackCustomer={fallbackCustomer} />
          </div>,
          document.body
        )}
    </>
  );
}
