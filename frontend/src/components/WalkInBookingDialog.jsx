import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { UserPlus, X } from 'lucide-react';
import {
  addDaysIso,
  calculateNights,
  formatCurrencyVnd,
  getTodayIso,
} from '../utils/dateUtils';
import { attachDialogLightDismissFallback } from '../utils/polyfills';

const PAYMENT_METHODS = [
  { value: 'cash', label: 'Tiền mặt' },
  { value: 'transfer', label: 'Chuyển khoản' },
  { value: 'card', label: 'Thẻ ngân hàng' },
];

function isRoomSelectable(room, checkInNow) {
  if (!room || room.status === 'maintenance') return false;
  if (checkInNow && room.status === 'occupied') return false;
  return true;
}

export default function WalkInBookingDialog({
  open,
  rooms = [],
  busy = false,
  errorMsg = '',
  onSubmit,
  onClose,
}) {
  const dialogRef = useRef(null);
  const titleId = useId();
  const idPrefix = useId();

  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [guestIdNumber, setGuestIdNumber] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const [guestNote, setGuestNote] = useState('');

  const [roomId, setRoomId] = useState('');
  const [checkIn, setCheckIn] = useState(() => getTodayIso());
  const [checkOut, setCheckOut] = useState(() => addDaysIso(getTodayIso(), 1));
  const [guestsCount, setGuestsCount] = useState('1');
  const [checkInNow, setCheckInNow] = useState(true);
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [initialPayment, setInitialPayment] = useState('0');
  const [validationError, setValidationError] = useState('');

  const resetForm = () => {
    const today = getTodayIso();
    setGuestName('');
    setGuestPhone('');
    setGuestIdNumber('');
    setGuestEmail('');
    setGuestNote('');
    setRoomId('');
    setCheckIn(today);
    setCheckOut(addDaysIso(today, 1));
    setGuestsCount('1');
    setCheckInNow(true);
    setPaymentMethod('cash');
    setInitialPayment('0');
    setValidationError('');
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

  const effectiveRoomId = useMemo(() => {
    const current = rooms.find((r) => String(r.id) === String(roomId));
    if (isRoomSelectable(current, checkInNow)) {
      return String(current.id);
    }
    const firstAvailable = rooms.find((r) => isRoomSelectable(r, checkInNow));
    return firstAvailable ? String(firstAvailable.id) : '';
  }, [rooms, roomId, checkInNow]);

  const selectedRoom = useMemo(
    () => rooms.find((r) => String(r.id) === String(effectiveRoomId)) || null,
    [rooms, effectiveRoomId]
  );

  const nights = calculateNights(checkIn, checkOut);
  const nightlyRate = Number(selectedRoom?.base_price || 0);
  const roomTotal = nights > 0 ? nights * nightlyRate : 0;
  const maxGuests = Math.max(1, Number(selectedRoom?.capacity || 1));
  const minCheckOut = checkIn ? addDaysIso(checkIn, 1) : undefined;

  const parsedInitial = Number(initialPayment);
  const previewPaid =
    Number.isFinite(parsedInitial) && parsedInitial > 0
      ? Math.round(parsedInitial)
      : 0;
  const previewRemaining = Math.max(0, roomTotal - previewPaid);

  const handleCheckInChange = (nextCheckIn) => {
    setCheckIn(nextCheckIn);
    setValidationError('');
    if (nextCheckIn && checkOut && calculateNights(nextCheckIn, checkOut) < 1) {
      setCheckOut(addDaysIso(nextCheckIn, 1));
    }
  };

  const handleRoomChange = (nextRoomId) => {
    setRoomId(nextRoomId);
    setValidationError('');
    const nextRoom = rooms.find((r) => String(r.id) === String(nextRoomId));
    if (nextRoom?.capacity && Number(guestsCount) > Number(nextRoom.capacity)) {
      setGuestsCount(String(nextRoom.capacity));
    }
  };

  const handleCheckInNowChange = (checked) => {
    setCheckInNow(checked);
    setValidationError('');
    if (checked) {
      const current = rooms.find((r) => String(r.id) === String(roomId));
      if (current && current.status === 'occupied') {
        setRoomId('');
      }
    }
  };

  const handleQuickFill = (ratio) => {
    setValidationError('');
    if (ratio <= 0 || roomTotal <= 0) {
      setInitialPayment('0');
      return;
    }
    setInitialPayment(String(Math.round(roomTotal * ratio)));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (busy) return;

    const trimmedName = guestName.trim();
    const trimmedPhone = guestPhone.trim();
    const trimmedIdNumber = guestIdNumber.trim();
    const trimmedEmail = guestEmail.trim();
    const trimmedNote = guestNote.trim();
    const parsedGuests = Number(guestsCount);
    const parsedPayment = initialPayment === '' ? 0 : Number(initialPayment);

    if (!trimmedName) {
      setValidationError('Vui lòng nhập họ tên khách lưu trú.');
      return;
    }
    if (!trimmedPhone) {
      setValidationError('Vui lòng nhập số điện thoại liên hệ.');
      return;
    }
    if (!trimmedIdNumber) {
      setValidationError('Vui lòng nhập số CCCD hoặc hộ chiếu.');
      return;
    }
    if (!effectiveRoomId || !selectedRoom) {
      setValidationError('Hiện không có phòng khả dụng để nhận đặt tại quầy.');
      return;
    }
    if (!checkIn || !checkOut || nights < 1) {
      setValidationError('Ngày trả phòng phải sau ngày nhận phòng ít nhất 1 đêm.');
      return;
    }
    if (!Number.isInteger(parsedGuests) || parsedGuests < 1 || parsedGuests > maxGuests) {
      setValidationError(
        `Phòng ${selectedRoom.room_number} chỉ nhận từ 1 đến ${maxGuests} khách.`
      );
      return;
    }
    if (!Number.isFinite(parsedPayment) || parsedPayment < 0) {
      setValidationError('Số tiền thu trước phải lớn hơn hoặc bằng 0.');
      return;
    }
    if (parsedPayment > roomTotal) {
      setValidationError(
        `Số tiền thu trước không được vượt quá tổng tiền phòng (${formatCurrencyVnd(roomTotal)}).`
      );
      return;
    }

    setValidationError('');
    onSubmit?.({
      guest_name: trimmedName,
      guest_phone: trimmedPhone,
      guest_email: trimmedEmail,
      guest_id_number: trimmedIdNumber,
      guest_note: trimmedNote,
      room_id: Number(effectiveRoomId),
      check_in: checkIn,
      check_out: checkOut,
      guests_count: parsedGuests,
      payment_method: paymentMethod,
      initial_payment_amount: Math.round(parsedPayment),
      check_in_now: checkInNow,
    });
  };

  const activeError = validationError || errorMsg;
  const fieldClass =
    'mt-1 w-full rounded-xl border border-[#E5E7EB] bg-white px-3.5 py-2.5 text-sm text-[#03121A] placeholder:text-[#687176]/70 focus:border-[#0194F3] focus:outline-none';

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby={titleId}
      style={{ maxInlineSize: 'min(94dvw, 44rem)' }}
      className="app-dialog"
    >
      <div className="p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4 border-b border-[#E5E7EB] pb-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#ECF8FF] text-[#0194F3]">
              <UserPlus className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h1 id={titleId} className="text-lg font-bold text-[#03121A]">
                Tạo đơn đặt phòng tại quầy
              </h1>
              <p className="text-xs text-[#687176]">
                Tiếp nhận khách vãng lai, lưu CCCD và thu cọc hoặc nhận phòng ngay
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => dialogRef.current?.close('cancel')}
            aria-label="Đóng hộp thoại tạo đơn tại quầy"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#687176] transition hover:bg-[#ECF8FF] hover:text-[#03121A]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-5">
          {activeError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700"
            >
              {activeError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {/* Left column: Guest info */}
            <div className="space-y-3.5">
              <h2 className="border-b border-[#E5E7EB] pb-2 text-sm font-bold text-[#03121A]">
                Thông tin khách lưu trú
              </h2>

              <div>
                <label
                  htmlFor={`${idPrefix}-name`}
                  className="block text-xs font-semibold text-[#03121A]"
                >
                  Họ và tên <span className="text-rose-600">*</span>
                </label>
                <input
                  id={`${idPrefix}-name`}
                  type="text"
                  required
                  value={guestName}
                  onChange={(e) => {
                    setGuestName(e.target.value);
                    setValidationError('');
                  }}
                  placeholder="Nguyễn Văn An"
                  className={fieldClass}
                />
              </div>

              <div>
                <label
                  htmlFor={`${idPrefix}-phone`}
                  className="block text-xs font-semibold text-[#03121A]"
                >
                  Số điện thoại <span className="text-rose-600">*</span>
                </label>
                <input
                  id={`${idPrefix}-phone`}
                  type="tel"
                  required
                  value={guestPhone}
                  onChange={(e) => {
                    setGuestPhone(e.target.value);
                    setValidationError('');
                  }}
                  placeholder="0901234567"
                  className={`${fieldClass} tabular-nums`}
                />
              </div>

              <div>
                <label
                  htmlFor={`${idPrefix}-id`}
                  className="block text-xs font-semibold text-[#03121A]"
                >
                  Số CCCD / Hộ chiếu <span className="text-rose-600">*</span>
                </label>
                <input
                  id={`${idPrefix}-id`}
                  type="text"
                  required
                  value={guestIdNumber}
                  onChange={(e) => {
                    setGuestIdNumber(e.target.value);
                    setValidationError('');
                  }}
                  placeholder="079203012345"
                  className={`${fieldClass} tabular-nums`}
                />
              </div>

              <div>
                <label
                  htmlFor={`${idPrefix}-email`}
                  className="block text-xs font-semibold text-[#03121A]"
                >
                  Email <span className="font-normal text-[#687176]">(không bắt buộc)</span>
                </label>
                <input
                  id={`${idPrefix}-email`}
                  type="email"
                  value={guestEmail}
                  onChange={(e) => setGuestEmail(e.target.value)}
                  placeholder="khachhang@example.com"
                  className={fieldClass}
                />
              </div>

              <div>
                <label
                  htmlFor={`${idPrefix}-note`}
                  className="block text-xs font-semibold text-[#03121A]"
                >
                  Ghi chú lưu trú{' '}
                  <span className="font-normal text-[#687176]">(không bắt buộc)</span>
                </label>
                <textarea
                  id={`${idPrefix}-note`}
                  rows={2}
                  value={guestNote}
                  onChange={(e) => setGuestNote(e.target.value)}
                  placeholder="Yêu cầu thêm gối, tầng yên tĩnh, hóa đơn VAT..."
                  className={fieldClass}
                />
              </div>
            </div>

            {/* Right column: Room & Payment */}
            <div className="space-y-3.5">
              <h2 className="border-b border-[#E5E7EB] pb-2 text-sm font-bold text-[#03121A]">
                Phòng &amp; Thanh toán
              </h2>

              <div>
                <label
                  htmlFor={`${idPrefix}-room`}
                  className="block text-xs font-semibold text-[#03121A]"
                >
                  Chọn phòng <span className="text-rose-600">*</span>
                </label>
                <select
                  id={`${idPrefix}-room`}
                  value={effectiveRoomId}
                  onChange={(e) => handleRoomChange(e.target.value)}
                  className={fieldClass}
                >
                  {rooms.length === 0 && (
                    <option value="">Chưa có dữ liệu phòng</option>
                  )}
                  {rooms.map((room) => {
                    const disabled = !isRoomSelectable(room, checkInNow);
                    const statusHint =
                      room.status === 'maintenance'
                        ? ' (Bảo trì)'
                        : room.status === 'occupied'
                          ? ' (Đang có khách)'
                          : '';
                    return (
                      <option key={room.id} value={String(room.id)} disabled={disabled}>
                        Phòng {room.room_number} — {room.room_type_name} (
                        {formatCurrencyVnd(room.base_price)}/đêm){statusHint}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor={`${idPrefix}-checkin`}
                    className="block text-xs font-semibold text-[#03121A]"
                  >
                    Ngày nhận phòng
                  </label>
                  <input
                    id={`${idPrefix}-checkin`}
                    type="date"
                    value={checkIn}
                    onChange={(e) => handleCheckInChange(e.target.value)}
                    className={`${fieldClass} tabular-nums`}
                  />
                </div>
                <div>
                  <label
                    htmlFor={`${idPrefix}-checkout`}
                    className="block text-xs font-semibold text-[#03121A]"
                  >
                    Ngày trả phòng
                  </label>
                  <input
                    id={`${idPrefix}-checkout`}
                    type="date"
                    min={minCheckOut}
                    value={checkOut}
                    onChange={(e) => {
                      setCheckOut(e.target.value);
                      setValidationError('');
                    }}
                    className={`${fieldClass} tabular-nums`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor={`${idPrefix}-guests`}
                    className="block text-xs font-semibold text-[#03121A]"
                  >
                    Số khách{' '}
                    <span className="font-normal text-[#687176] tabular-nums">
                      (tối đa {maxGuests})
                    </span>
                  </label>
                  <input
                    id={`${idPrefix}-guests`}
                    type="number"
                    min={1}
                    max={maxGuests}
                    value={guestsCount}
                    onChange={(e) => {
                      setGuestsCount(e.target.value);
                      setValidationError('');
                    }}
                    className={`${fieldClass} tabular-nums`}
                  />
                </div>

                <div>
                  <label
                    htmlFor={`${idPrefix}-method`}
                    className="block text-xs font-semibold text-[#03121A]"
                  >
                    Phương thức thanh toán
                  </label>
                  <select
                    id={`${idPrefix}-method`}
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className={fieldClass}
                  >
                    {PAYMENT_METHODS.map((item) => (
                      <option key={item.value} value={item.value}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <label
                htmlFor={`${idPrefix}-checkin-now`}
                className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-[#E5E7EB] bg-[#F7F9FA] px-3.5 py-2.5 text-sm font-medium text-[#03121A]"
              >
                <input
                  id={`${idPrefix}-checkin-now`}
                  type="checkbox"
                  checked={checkInNow}
                  onChange={(e) => handleCheckInNowChange(e.target.checked)}
                  className="h-4 w-4 rounded border-[#E5E7EB] accent-[#0194F3]"
                />
                <span>Check-in nhận phòng ngay</span>
              </label>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor={`${idPrefix}-initial-payment`}
                    className="block text-xs font-semibold text-[#03121A]"
                  >
                    Thu trước / Đặt cọc (VNĐ)
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleQuickFill(0)}
                      className="rounded-lg border border-[#E5E7EB] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#687176] transition hover:border-[#0194F3]/40 hover:bg-[#ECF8FF] hover:text-[#007CE8]"
                    >
                      0đ
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQuickFill(0.3)}
                      disabled={roomTotal <= 0}
                      className="rounded-lg border border-[#E5E7EB] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#03121A] transition hover:border-[#0194F3]/40 hover:bg-[#ECF8FF] hover:text-[#007CE8] disabled:opacity-50"
                    >
                      Cọc 30%
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQuickFill(1)}
                      disabled={roomTotal <= 0}
                      className="rounded-lg border border-[#E5E7EB] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#03121A] transition hover:border-[#0194F3]/40 hover:bg-[#ECF8FF] hover:text-[#007CE8] disabled:opacity-50"
                    >
                      Thu đủ 100%
                    </button>
                  </div>
                </div>
                <input
                  id={`${idPrefix}-initial-payment`}
                  type="number"
                  min={0}
                  max={roomTotal || undefined}
                  step={1000}
                  value={initialPayment}
                  onChange={(e) => {
                    setInitialPayment(e.target.value);
                    setValidationError('');
                  }}
                  className={`${fieldClass} tabular-nums`}
                />
              </div>
            </div>
          </div>

          {/* Live Summary Strip */}
          <div className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-[#F7F9FA]">
            <div className="grid grid-cols-2 divide-y divide-[#E5E7EB] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
              <div className="px-4 py-3">
                <p className="text-xs text-[#687176]">Số đêm</p>
                <p className="mt-0.5 tabular-nums text-sm font-bold text-[#03121A]">
                  {nights > 0 ? `${nights} đêm` : '—'}
                </p>
              </div>
              <div className="px-4 py-3">
                <p className="text-xs text-[#687176]">Tổng tiền phòng</p>
                <p className="mt-0.5 tabular-nums text-sm font-bold text-[#03121A]">
                  {formatCurrencyVnd(roomTotal)}
                </p>
              </div>
              <div className="px-4 py-3">
                <p className="text-xs text-[#687176]">Đã thu trước</p>
                <p className="mt-0.5 tabular-nums text-sm font-bold text-emerald-700">
                  {formatCurrencyVnd(previewPaid)}
                </p>
              </div>
              <div className="px-4 py-3">
                <p className="text-xs text-[#687176]">Còn lại</p>
                <p className="mt-0.5 tabular-nums text-sm font-extrabold text-[#FF5E1F]">
                  {formatCurrencyVnd(previewRemaining)}
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap justify-end gap-2.5 border-t border-[#E5E7EB] pt-4">
            <button
              type="button"
              disabled={busy}
              onClick={() => dialogRef.current?.close('cancel')}
              className="min-h-[42px] rounded-xl border border-[#E5E7EB] bg-white px-4 py-2 text-sm font-semibold text-[#03121A] transition hover:bg-[#F7F9FA] disabled:opacity-50"
            >
              Hủy bỏ
            </button>
            <button
              type="submit"
              disabled={busy || !effectiveRoomId}
              className="min-h-[42px] rounded-xl bg-[#FF5E1F] px-5 py-2 text-sm font-bold text-white shadow-xs transition hover:bg-[#E04F16] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy
                ? 'Đang tạo đơn...'
                : checkInNow
                  ? 'Tạo đơn & Check-in'
                  : 'Tạo đơn tại quầy'}
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}
