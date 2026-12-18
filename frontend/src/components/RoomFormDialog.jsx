import { useEffect, useId, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { attachDialogLightDismissFallback } from '../utils/polyfills';
import { useFormAriaSync } from '../utils/formValidation';

export default function RoomFormDialog({
  open,
  roomTypes,
  editingRoom,
  busy = false,
  errorMsg = '',
  onSubmit,
  onClose,
}) {
  const dialogRef = useRef(null);
  const formRef = useRef(null);
  const titleId = useId();

  const isOccupied = Boolean(
    editingRoom && (editingRoom.status === 'occupied' || editingRoom.active_booking)
  );
  const [roomNumber, setRoomNumber] = useState(editingRoom?.room_number || '');
  const [roomTypeId, setRoomTypeId] = useState(
    editingRoom?.room_type_id
      ? String(editingRoom.room_type_id)
      : roomTypes[0]?.id
        ? String(roomTypes[0].id)
        : ''
  );
  const [floor, setFloor] = useState(String(editingRoom?.floor || 1));
  const [status, setStatus] = useState(() => {
    if (isOccupied) return 'occupied';
    if (editingRoom?.status === 'maintenance') return 'maintenance';
    return 'available';
  });

  useFormAriaSync(formRef);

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

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!formRef.current?.reportValidity()) {
      const firstInvalid = formRef.current?.querySelector(':invalid');
      firstInvalid?.focus();
      return;
    }

    onSubmit({
      room_number: roomNumber.trim(),
      room_type_id: Number(roomTypeId),
      floor: Number(floor),
      status,
    });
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
          <h1 id={titleId} className="text-lg font-bold text-[#03121A]">
            {editingRoom ? `Chỉnh sửa Phòng ${editingRoom.room_number}` : 'Thêm phòng mới'}
          </h1>
          <button
            type="button"
            onClick={() => dialogRef.current?.close('cancel')}
            aria-label="Đóng hộp thoại"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[#687176] transition hover:bg-[#ECF8FF] hover:text-[#03121A]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form ref={formRef} onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700"
            >
              {errorMsg}
            </div>
          )}

          <div className="form-field">
            <label htmlFor="room-number" className="text-sm font-semibold text-[#03121A]">
              Số phòng <span aria-hidden="true" className="text-rose-600">*</span>
            </label>
            <span id="room-number-hint" className="form-hint">
              Ví dụ: 105, 205, 305
            </span>
            <input
              id="room-number"
              name="room_number"
              type="text"
              autoFocus
              required
              value={roomNumber}
              onChange={(e) => setRoomNumber(e.target.value)}
              aria-describedby="room-number-hint"
              data-error="room-number-error"
              className="form-control"
            />
            <div id="room-number-error" className="form-error-msg">
              <span role="img" aria-label="Lỗi">!</span> Vui lòng nhập số phòng.
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="form-field">
              <label htmlFor="room-type" className="text-sm font-semibold text-[#03121A]">
                Loại phòng <span aria-hidden="true" className="text-rose-600">*</span>
              </label>
              <select
                id="room-type"
                name="room_type_id"
                required
                value={roomTypeId}
                onChange={(e) => setRoomTypeId(e.target.value)}
                data-error="room-type-error"
                className="form-control"
              >
                {roomTypes.map((rt) => (
                  <option key={rt.id} value={rt.id}>
                    {rt.name} ({rt.capacity} khách)
                  </option>
                ))}
              </select>
              <div id="room-type-error" className="form-error-msg">
                <span role="img" aria-label="Lỗi">!</span> Vui lòng chọn loại phòng.
              </div>
            </div>

            <div className="form-field">
              <label htmlFor="room-floor" className="text-sm font-semibold text-[#03121A]">
                Tầng <span aria-hidden="true" className="text-rose-600">*</span>
              </label>
              <input
                id="room-floor"
                name="floor"
                type="number"
                min="1"
                max="50"
                required
                value={floor}
                onChange={(e) => setFloor(e.target.value)}
                data-error="room-floor-error"
                className="form-control"
              />
              <div id="room-floor-error" className="form-error-msg">
                <span role="img" aria-label="Lỗi">!</span> Nhập số tầng từ 1 trở lên.
              </div>
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="room-status" className="text-sm font-semibold text-[#03121A]">
              Trạng thái phòng
            </label>
            {isOccupied ? (
              <>
                <select
                  id="room-status"
                  name="status"
                  disabled
                  value="occupied"
                  aria-describedby="room-status-hint"
                  className="form-control cursor-not-allowed bg-slate-100 text-slate-600"
                >
                  <option value="occupied">Đang có khách (khóa theo đơn đặt phòng)</option>
                </select>
                <span id="room-status-hint" className="form-hint">
                  Phòng đang có khách lưu trú. Hãy thực hiện Check-out trước khi đổi sang Phòng trống hoặc Bảo trì.
                </span>
              </>
            ) : (
              <>
                <select
                  id="room-status"
                  name="status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  aria-describedby="room-status-hint"
                  className="form-control"
                >
                  <option value="available">Phòng trống</option>
                  <option value="maintenance">Đang bảo trì</option>
                </select>
                <span id="room-status-hint" className="form-hint">
                  Trạng thái &ldquo;Đang có khách&rdquo; được đồng bộ tự động khi thực hiện Check-in / Check-out.
                </span>
              </>
            )}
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
              {busy ? 'Đang lưu...' : editingRoom ? 'Lưu thay đổi' : 'Thêm phòng'}
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}
