import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowLeftRight, ArrowRight, Lock, X } from 'lucide-react';
import {
  addDaysIso,
  calculateNights,
  formatCurrencyVnd,
  formatDateVi,
} from '../utils/dateUtils';
import { attachDialogLightDismissFallback } from '../utils/polyfills';

function toIsoDate(value) {
  return value ? String(value).slice(0, 10) : '';
}

export default function BookingModifyDialog({
  open,
  booking,
  rooms = [],
  busy = false,
  errorMsg = '',
  onSubmit,
  onClose,
}) {
  const dialogRef = useRef(null);
  const titleId = useId();

  const [roomId, setRoomId] = useState(
    booking?.room_id != null ? String(booking.room_id) : ''
  );
  const [checkIn, setCheckIn] = useState(toIsoDate(booking?.check_in));
  const [checkOut, setCheckOut] = useState(toIsoDate(booking?.check_out));
  const [guestsCount, setGuestsCount] = useState(
    booking?.guests_count != null ? String(booking.guests_count) : '1'
  );
  const [validationError, setValidationError] = useState('');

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

  const isCheckedIn = booking?.status === 'checked_in';

  const selectedRoom = useMemo(
    () => rooms.find((r) => String(r.id) === String(roomId)) || null,
    [rooms, roomId]
  );

  const oldNights = booking
    ? Math.max(1, calculateNights(toIsoDate(booking.check_in), toIsoDate(booking.check_out)))
    : 0;
  const newNights = calculateNights(checkIn, checkOut);

  const existingChargesTotal = useMemo(() => {
    if (!booking) return 0;
    if (booking.charges_total != null) return Number(booking.charges_total || 0);
    if (Array.isArray(booking.charges)) {
      return booking.charges.reduce((sum, item) => sum + Number(item.amount || 0), 0);
    }
    return 0;
  }, [booking]);

  const oldRoomTotal = booking
    ? booking.room_total != null
      ? Number(booking.room_total)
      : Math.max(0, Number(booking.total_price || 0) - existingChargesTotal)
    : 0;

  const oldGrandTotal = booking
    ? Number(booking.total_price ?? oldRoomTotal + existingChargesTotal)
    : 0;

  const nightlyRate = Number(selectedRoom?.base_price ?? booking?.base_price ?? 0);
  const newRoomTotal = newNights > 0 ? newNights * nightlyRate : 0;
  const newGrandTotal = newRoomTotal + existingChargesTotal;
  const priceDelta = newGrandTotal - oldGrandTotal;

  const minCheckOut = checkIn ? addDaysIso(checkIn, 1) : undefined;
  const maxGuests = selectedRoom?.capacity ? Number(selectedRoom.capacity) : undefined;

  const handleCheckInChange = (nextCheckIn) => {
    setCheckIn(nextCheckIn);
    setValidationError('');
    if (nextCheckIn && checkOut && calculateNights(nextCheckIn, checkOut) < 1) {
      setCheckOut(addDaysIso(nextCheckIn, 1));
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!booking || busy) return;

    const targetRoomId = Number(roomId);
    const parsedGuests = Number(guestsCount);

    if (!targetRoomId || !selectedRoom) {
      setValidationError('Vui lòng chọn phòng hợp lệ.');
      return;
    }

    if (!checkIn || !checkOut || newNights < 1) {
      setValidationError('Ngày trả phòng phải sau ngày nhận phòng ít nhất 1 đêm.');
      return;
    }

    if (!Number.isInteger(parsedGuests) || parsedGuests < 1) {
      setValidationError('Số khách phải là số nguyên từ 1 trở lên.');
      return;
    }

    if (selectedRoom.capacity && parsedGuests > Number(selectedRoom.capacity)) {
      setValidationError(
        `Phòng ${selectedRoom.room_number} chỉ chứa tối đa ${selectedRoom.capacity} khách.`
      );
      return;
    }

    setValidationError('');
    onSubmit?.({
      room_id: targetRoomId,
      check_in: checkIn,
      check_out: checkOut,
      guests_count: parsedGuests,
    });
  };

  const activeError = validationError || errorMsg;

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby={titleId}
      style={{ maxInlineSize: 'min(94dvw, 38rem)' }}
      className="app-dialog"
    >
      <div className="p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4 border-b border-[#E5E7EB] pb-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#ECF8FF] text-[#0194F3]">
              <ArrowLeftRight className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h1 id={titleId} className="text-lg font-bold text-[#03121A]">
                Đổi phòng / Gia hạn {booking ? `— Đơn #${booking.id}` : ''}
              </h1>
              {booking && (
                <p className="text-xs text-[#687176]">
                  Khách: {booking.guest_name} · Hiện tại: Phòng {booking.room_number} (
                  {formatDateVi(booking.check_in)} → {formatDateVi(booking.check_out)})
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close('cancel')}
            aria-label="Đóng hộp thoại đổi phòng và gia hạn"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#687176] transition hover:bg-[#ECF8FF] hover:text-[#03121A]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {booking && (
          <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
            {activeError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700"
              >
                {activeError}
              </div>
            )}

            {/* Room Select */}
            <div className="form-field">
              <label htmlFor="modify-room-id" className="text-sm font-semibold text-[#03121A]">
                Phòng lưu trú <span aria-hidden="true" className="text-rose-600">*</span>
              </label>
              <select
                id="modify-room-id"
                name="room_id"
                required
                value={roomId}
                onChange={(e) => {
                  setRoomId(e.target.value);
                  setValidationError('');
                }}
                className="form-control"
              >
                {rooms.map((room) => {
                  const isSameRoom = Number(room.id) === Number(booking.room_id);
                  const isMaintenanceDisabled =
                    room.status === 'maintenance' && !isSameRoom;
                  const isOccupiedDisabled =
                    isCheckedIn &&
                    !isSameRoom &&
                    (room.status === 'occupied' || Boolean(room.active_booking));
                  const disabled = isMaintenanceDisabled || isOccupiedDisabled;
                  const statusSuffix = isMaintenanceDisabled
                    ? ' — Đang bảo trì'
                    : isOccupiedDisabled
                      ? ' — Đang có khách'
                      : isSameRoom
                        ? ' — Phòng hiện tại'
                        : '';

                  return (
                    <option key={room.id} value={room.id} disabled={disabled}>
                      Phòng {room.room_number} — {room.room_type_name} ({room.capacity} khách -{' '}
                      {formatCurrencyVnd(room.base_price)}/đêm){statusSuffix}
                    </option>
                  );
                })}
              </select>
            </div>

            {/* Check-in / Check-out */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="form-field">
                <label
                  htmlFor="modify-check-in"
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#03121A]"
                >
                  <span>
                    Ngày nhận phòng <span aria-hidden="true" className="text-rose-600">*</span>
                  </span>
                  {isCheckedIn && (
                    <Lock className="h-3.5 w-3.5 text-[#687176]" aria-hidden="true" />
                  )}
                </label>
                <input
                  id="modify-check-in"
                  name="check_in"
                  type="date"
                  required
                  disabled={isCheckedIn}
                  value={checkIn}
                  onChange={(e) => handleCheckInChange(e.target.value)}
                  aria-describedby={isCheckedIn ? 'modify-checkin-hint' : undefined}
                  className={`form-control tabular-nums ${
                    isCheckedIn ? 'cursor-not-allowed bg-slate-100 text-slate-600' : ''
                  }`}
                />
                {isCheckedIn && (
                  <span id="modify-checkin-hint" className="form-hint">
                    Khách đã nhận phòng nên ngày nhận phòng bị khóa.
                  </span>
                )}
              </div>

              <div className="form-field">
                <label htmlFor="modify-check-out" className="text-sm font-semibold text-[#03121A]">
                  Ngày trả phòng <span aria-hidden="true" className="text-rose-600">*</span>
                </label>
                <input
                  id="modify-check-out"
                  name="check_out"
                  type="date"
                  required
                  min={minCheckOut}
                  value={checkOut}
                  onChange={(e) => {
                    setCheckOut(e.target.value);
                    setValidationError('');
                  }}
                  className="form-control tabular-nums"
                />
              </div>
            </div>

            {/* Guests Count */}
            <div className="form-field">
              <label htmlFor="modify-guests" className="text-sm font-semibold text-[#03121A]">
                Số khách <span aria-hidden="true" className="text-rose-600">*</span>
              </label>
              <input
                id="modify-guests"
                name="guests_count"
                type="number"
                min="1"
                max={maxGuests}
                step="1"
                required
                value={guestsCount}
                onChange={(e) => {
                  setGuestsCount(e.target.value);
                  setValidationError('');
                }}
                aria-describedby="modify-guests-hint"
                className="form-control tabular-nums"
              />
              <span id="modify-guests-hint" className="form-hint">
                {maxGuests
                  ? `Sức chứa tối đa của Phòng ${selectedRoom.room_number}: ${maxGuests} khách.`
                  : 'Nhập số lượng khách lưu trú (tối thiểu 1).'}
              </span>
            </div>

            {/* Live Cost Diff Preview */}
            <div className="rounded-xl border border-[#E5E7EB] bg-[#F7F9FA] p-4 text-sm">
              <p className="text-xs font-bold uppercase tracking-wide text-[#687176]">
                Dự tính thay đổi chi phí
              </p>

              <div className="mt-3 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-4">
                  <span className="text-[#687176]">Số đêm lưu trú</span>
                  <span className="inline-flex items-center gap-1.5 tabular-nums font-semibold text-[#03121A]">
                    <span>{oldNights} đêm</span>
                    <ArrowRight className="h-3.5 w-3.5 text-[#687176]" aria-hidden="true" />
                    <span className={newNights < 1 ? 'text-rose-600' : 'text-[#0194F3]'}>
                      {newNights > 0 ? `${newNights} đêm` : 'Không hợp lệ'}
                    </span>
                  </span>
                </div>

                <div className="flex items-center justify-between gap-4">
                  <span className="text-[#687176]">Tiền phòng</span>
                  <span className="inline-flex items-center gap-1.5 tabular-nums font-semibold text-[#03121A]">
                    <span>{formatCurrencyVnd(oldRoomTotal)}</span>
                    <ArrowRight className="h-3.5 w-3.5 text-[#687176]" aria-hidden="true" />
                    <span>{formatCurrencyVnd(newRoomTotal)}</span>
                  </span>
                </div>

                <div className="flex items-center justify-between gap-4">
                  <span className="text-[#687176]">Dịch vụ / Phụ thu hiện có (giữ nguyên)</span>
                  <span className="tabular-nums font-semibold text-[#03121A]">
                    {formatCurrencyVnd(existingChargesTotal)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-4 border-t border-[#E5E7EB] pt-2.5">
                  <span className="font-bold text-[#03121A]">Tổng thanh toán mới</span>
                  <span className="tabular-nums text-base font-extrabold text-[#03121A]">
                    {formatCurrencyVnd(newGrandTotal)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-4">
                  <span className="font-semibold text-[#687176]">Chênh lệch so với đơn cũ</span>
                  {priceDelta > 0 ? (
                    <span className="tabular-nums font-bold text-[#FF5E1F]">
                      +{formatCurrencyVnd(priceDelta)}
                    </span>
                  ) : priceDelta < 0 ? (
                    <span className="tabular-nums font-bold text-emerald-700">
                      -{formatCurrencyVnd(Math.abs(priceDelta))}
                    </span>
                  ) : (
                    <span className="font-semibold text-[#687176]">Không đổi</span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-3 border-t border-[#E5E7EB] pt-4">
              <button
                type="button"
                onClick={() => dialogRef.current?.close('cancel')}
                className="min-h-[42px] rounded-xl border border-[#E5E7EB] bg-white px-4 py-2 text-sm font-semibold text-[#03121A] transition hover:bg-[#F7F9FA]"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={busy}
                className="min-h-[42px] rounded-xl bg-[#0194F3] px-5 py-2 text-sm font-semibold text-white transition hover:bg-[#007CE8] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {busy ? 'Đang cập nhật...' : 'Xác nhận thay đổi'}
              </button>
            </div>
          </form>
        )}
      </div>
    </dialog>
  );
}
