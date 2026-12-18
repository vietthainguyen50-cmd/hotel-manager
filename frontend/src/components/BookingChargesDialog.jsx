import { useEffect, useId, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import {
  AlertTriangle,
  Plus,
  Receipt,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import api from '../services/api';
import { formatCurrencyVnd } from '../utils/dateUtils';
import { getRequestErrorMessage } from '../utils/formValidation';
import { attachDialogLightDismissFallback } from '../utils/polyfills';

const CHARGE_CATEGORIES = [
  { value: 'service', label: 'Dịch vụ khác' },
  { value: 'minibar', label: 'Minibar' },
  { value: 'laundry', label: 'Giặt ủi' },
  { value: 'food', label: 'Ẩm thực' },
  { value: 'surcharge', label: 'Phụ thu' },
  { value: 'other', label: 'Khác' },
];

const CATEGORY_LABEL_MAP = Object.fromEntries(
  CHARGE_CATEGORIES.map((item) => [item.value, item.label])
);

const QUICK_PRESETS = [
  { name: 'Minibar / Nước uống', unit_price: 50000, category: 'minibar' },
  { name: 'Giặt ủi', unit_price: 100000, category: 'laundry' },
  { name: 'Ăn sáng thêm', unit_price: 150000, category: 'food' },
  { name: 'Phụ thu nhận phòng sớm', unit_price: 200000, category: 'surcharge' },
  { name: 'Phụ thu trả phòng trễ', unit_price: 250000, category: 'surcharge' },
  { name: 'Đưa đón sân bay', unit_price: 350000, category: 'service' },
];

export default function BookingChargesDialog({ open, booking, onChanged, onClose }) {
  const dialogRef = useRef(null);
  const titleId = useId();

  const [name, setName] = useState('');
  const [category, setCategory] = useState('service');
  const [quantity, setQuantity] = useState('1');
  const [unitPrice, setUnitPrice] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');

  const resetForm = () => {
    setName('');
    setCategory('service');
    setQuantity('1');
    setUnitPrice('');
    setNote('');
    setErrorMsg('');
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

  const isReadOnly =
    booking?.status === 'completed' || booking?.status === 'cancelled';
  const charges = Array.isArray(booking?.charges) ? booking.charges : [];
  const chargesTotal = charges.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const roomTotal =
    booking?.room_total != null
      ? Number(booking.room_total)
      : Math.max(0, Number(booking?.total_price || 0) - chargesTotal);
  const grandTotal = Number(booking?.total_price ?? roomTotal + chargesTotal);

  const previewAmount =
    Math.max(0, Number(quantity || 0)) * Math.max(0, Number(unitPrice || 0));

  const handleApplyPreset = (preset) => {
    setName(preset.name);
    setCategory(preset.category);
    setQuantity('1');
    setUnitPrice(String(preset.unit_price));
    setErrorMsg('');
  };

  const handleAddCharge = async (e) => {
    e.preventDefault();
    if (!booking || isReadOnly || submitting) return;

    const trimmedName = name.trim();
    const parsedQty = Number(quantity);
    const parsedPrice = Number(unitPrice);

    if (!trimmedName) {
      setErrorMsg('Vui lòng nhập tên dịch vụ hoặc khoản phụ thu.');
      return;
    }
    if (!Number.isInteger(parsedQty) || parsedQty < 1) {
      setErrorMsg('Số lượng phải là số nguyên từ 1 trở lên.');
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0 || unitPrice === '') {
      setErrorMsg('Đơn giá phải lớn hơn hoặc bằng 0.');
      return;
    }

    setSubmitting(true);
    setErrorMsg('');
    try {
      const payload = {
        name: trimmedName,
        category,
        quantity: parsedQty,
        unit_price: parsedPrice,
        note: note.trim(),
      };
      const res = await api.post(`/admin/bookings/${booking.id}/charges`, payload);
      toast.success(res.data?.message || 'Đã thêm dịch vụ / phụ thu.');
      resetForm();
      if (res.data?.booking) {
        onChanged?.(res.data.booking);
      }
    } catch (err) {
      const msg = getRequestErrorMessage(err, 'Không thể thêm khoản dịch vụ / phụ thu.');
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteCharge = async (chargeId) => {
    if (!booking || isReadOnly || deletingId !== null) return;

    setDeletingId(chargeId);
    setErrorMsg('');
    try {
      const res = await api.delete(`/admin/bookings/${booking.id}/charges/${chargeId}`);
      toast.success(res.data?.message || 'Đã xóa khoản dịch vụ / phụ thu.');
      if (res.data?.booking) {
        onChanged?.(res.data.booking);
      }
    } catch (err) {
      const msg = getRequestErrorMessage(err, 'Không thể xóa khoản dịch vụ / phụ thu.');
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setDeletingId(null);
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
              <Receipt className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h1 id={titleId} className="text-lg font-bold text-[#03121A]">
                Dịch vụ &amp; Phụ thu {booking ? `— Đơn #${booking.id}` : ''}
              </h1>
              {booking && (
                <p className="text-xs text-[#687176]">
                  Phòng {booking.room_number} ({booking.room_type_name}) · {booking.guest_name}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close('cancel')}
            aria-label="Đóng hộp thoại dịch vụ và phụ thu"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#687176] transition hover:bg-[#ECF8FF] hover:text-[#03121A]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {booking && (
          <div className="mt-5 space-y-5">
            {errorMsg && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700"
              >
                {errorMsg}
              </div>
            )}

            {/* Financial Summary */}
            <div className="rounded-xl border border-[#E5E7EB] bg-[#F7F9FA] p-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-lg bg-white p-3 border border-[#E5E7EB]">
                  <p className="text-xs font-medium text-[#687176]">Tiền phòng</p>
                  <p className="mt-1 tabular-nums text-base font-bold text-[#03121A]">
                    {formatCurrencyVnd(roomTotal)}
                  </p>
                </div>
                <div className="rounded-lg bg-white p-3 border border-[#E5E7EB]">
                  <p className="text-xs font-medium text-[#687176]">
                    Tổng dịch vụ / phụ thu
                  </p>
                  <p className="mt-1 tabular-nums text-base font-bold text-[#0194F3]">
                    {formatCurrencyVnd(chargesTotal)}
                  </p>
                </div>
                <div className="rounded-lg bg-[#FFF3EE] p-3 border border-[#FF5E1F]/20">
                  <p className="text-xs font-semibold text-[#687176]">Tổng thanh toán</p>
                  <p className="mt-1 tabular-nums text-base font-extrabold text-[#FF5E1F]">
                    {formatCurrencyVnd(grandTotal)}
                  </p>
                </div>
              </div>

              {booking.payment_status === 'paid' && (
                <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs font-medium text-amber-800">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    Đơn này đã được đánh dấu <strong>Đã thanh toán</strong>. Nếu phát sinh thêm
                    dịch vụ hoặc phụ thu sau khi thanh toán, lễ tân vui lòng thu bổ sung phần
                    chênh lệch trước khi trả phòng.
                  </span>
                </div>
              )}
            </div>

            {/* Add Charge Form (hidden if completed/cancelled) */}
            {!isReadOnly ? (
              <div className="rounded-xl border border-[#E5E7EB] bg-white p-4">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#03121A]">
                  <Sparkles className="h-3.5 w-3.5 text-[#0194F3]" aria-hidden="true" />
                  <span>Chọn nhanh dịch vụ phổ biến</span>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {QUICK_PRESETS.map((preset) => (
                    <button
                      key={preset.name}
                      type="button"
                      onClick={() => handleApplyPreset(preset)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#E5E7EB] bg-[#F7F9FA] px-3 py-1.5 text-xs font-semibold text-[#03121A] transition hover:border-[#0194F3]/40 hover:bg-[#ECF8FF] hover:text-[#0194F3]"
                    >
                      <span>{preset.name}</span>
                      <span className="tabular-nums text-[11px] text-[#687176]">
                        {formatCurrencyVnd(preset.unit_price)}
                      </span>
                    </button>
                  ))}
                </div>

                <form onSubmit={handleAddCharge} noValidate className="mt-4 space-y-3 border-t border-[#E5E7EB] pt-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="form-field sm:col-span-2">
                      <label htmlFor="charge-name" className="text-xs font-semibold text-[#03121A]">
                        Tên dịch vụ / phụ thu <span aria-hidden="true" className="text-rose-600">*</span>
                      </label>
                      <input
                        id="charge-name"
                        type="text"
                        required
                        placeholder="Ví dụ: Nước suối minibar, Phụ thu trả trễ..."
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        className="form-control"
                      />
                    </div>

                    <div className="form-field">
                      <label htmlFor="charge-category" className="text-xs font-semibold text-[#03121A]">
                        Danh mục
                      </label>
                      <select
                        id="charge-category"
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                        className="form-control"
                      >
                        {CHARGE_CATEGORIES.map((item) => (
                          <option key={item.value} value={item.value}>
                            {item.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="form-field">
                      <label htmlFor="charge-qty" className="text-xs font-semibold text-[#03121A]">
                        Số lượng <span aria-hidden="true" className="text-rose-600">*</span>
                      </label>
                      <input
                        id="charge-qty"
                        type="number"
                        min="1"
                        step="1"
                        required
                        value={quantity}
                        onChange={(e) => setQuantity(e.target.value)}
                        className="form-control tabular-nums"
                      />
                    </div>

                    <div className="form-field">
                      <label htmlFor="charge-price" className="text-xs font-semibold text-[#03121A]">
                        Đơn giá (VNĐ) <span aria-hidden="true" className="text-rose-600">*</span>
                      </label>
                      <input
                        id="charge-price"
                        type="number"
                        min="0"
                        step="1000"
                        required
                        placeholder="0"
                        value={unitPrice}
                        onChange={(e) => setUnitPrice(e.target.value)}
                        className="form-control tabular-nums"
                      />
                    </div>

                    <div className="form-field">
                      <label htmlFor="charge-note" className="text-xs font-semibold text-[#03121A]">
                        Ghi chú (tùy chọn)
                      </label>
                      <input
                        id="charge-note"
                        type="text"
                        placeholder="Chi tiết thêm..."
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                        className="form-control"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <p className="text-xs text-[#687176]">
                      Thành tiền dự kiến:{' '}
                      <strong className="tabular-nums text-[#03121A]">
                        {formatCurrencyVnd(previewAmount)}
                      </strong>
                    </p>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0194F3] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#007CE8] disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      <span>{submitting ? 'Đang thêm...' : 'Thêm khoản thu'}</span>
                    </button>
                  </div>
                </form>
              </div>
            ) : (
              <div className="rounded-xl border border-[#E5E7EB] bg-[#F7F9FA] px-4 py-3 text-xs font-medium text-[#687176]">
                Đơn đã ở trạng thái{' '}
                <strong className="text-[#03121A]">
                  {booking.status === 'completed' ? 'Hoàn thành' : 'Đã hủy'}
                </strong>{' '}
                nên không thể thêm hoặc xóa dịch vụ / phụ thu.
              </div>
            )}

            {/* Existing Charges List */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#03121A]">
                  Danh sách dịch vụ &amp; phụ thu ({charges.length})
                </h2>
              </div>

              {charges.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#E5E7EB] bg-[#F7F9FA] px-4 py-6 text-center text-xs text-[#687176]">
                  Chưa có khoản dịch vụ hoặc phụ thu nào cho đơn đặt phòng này.
                </div>
              ) : (
                <ul className="divide-y divide-[#E5E7EB] overflow-hidden rounded-xl border border-[#E5E7EB] bg-white">
                  {charges.map((charge) => {
                    const isDeleting = deletingId === charge.id;
                    return (
                      <li
                        key={charge.id}
                        className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-sm text-[#03121A]">
                              {charge.name}
                            </span>
                            <span className="rounded-md bg-[#ECF8FF] px-2 py-0.5 text-[11px] font-semibold text-[#0194F3]">
                              {CATEGORY_LABEL_MAP[charge.category] || charge.category || 'Khác'}
                            </span>
                          </div>
                          <p className="mt-0.5 tabular-nums text-xs text-[#687176]">
                            {charge.quantity} × {formatCurrencyVnd(charge.unit_price)}
                            {charge.note ? ` · ${charge.note}` : ''}
                          </p>
                        </div>

                        <div className="flex items-center gap-3">
                          <span className="tabular-nums text-sm font-bold text-[#03121A]">
                            {formatCurrencyVnd(charge.amount)}
                          </span>
                          {!isReadOnly && (
                            <button
                              type="button"
                              disabled={isDeleting || deletingId !== null}
                              onClick={() => handleDeleteCharge(charge.id)}
                              aria-label={`Xóa ${charge.name}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-700 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="flex justify-end border-t border-[#E5E7EB] pt-4">
              <button
                type="button"
                onClick={() => dialogRef.current?.close('close')}
                className="min-h-[42px] rounded-xl border border-[#E5E7EB] bg-white px-5 py-2 text-sm font-semibold text-[#03121A] transition hover:bg-[#F7F9FA]"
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
