import { useId, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  KeyRound,
  Pencil,
  Plus,
  Printer,
  Receipt,
  Sparkles,
  Trash2,
  Wrench,
} from 'lucide-react';
import {
  BookingStatusBadge,
  HousekeepingStatusBadge,
  PaymentStatusBadge,
  RoomStatusBadge,
} from '../StatusBadge';
import { formatCurrencyVnd, formatDateVi } from '../../utils/dateUtils';
import { HOUSEKEEPING_FILTERS } from './adminConstants';

export default function RoomsTab({
  isAdmin,
  rooms,
  bookings,
  todayIso,
  actionBusyId,
  onOpenCreateRoom,
  onOpenEditRoom,
  onRequestDeleteRoom,
  onRequestCheckIn,
  onRequestCheckOut,
  onRequestToggleMaintenance,
  onChangeRoomStatus,
  onUpdateHousekeeping,
  onOpenCharges,
  onOpenModify,
  onOpenInvoice,
}) {
  const roomsTableTitleId = useId();
  const [housekeepingFilter, setHousekeepingFilter] = useState('all');

  const housekeepingCounts = {
    all: rooms.length,
    clean: rooms.filter((r) => (r.housekeeping_status || 'clean') === 'clean')
      .length,
    dirty: rooms.filter((r) => r.housekeeping_status === 'dirty').length,
    inspecting: rooms.filter((r) => r.housekeeping_status === 'inspecting')
      .length,
  };

  const visibleRooms =
    housekeepingFilter === 'all'
      ? rooms
      : rooms.filter(
          (r) => (r.housekeeping_status || 'clean') === housekeepingFilter
        );

  return (
    <section className="mt-6" aria-labelledby={roomsTableTitleId}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#03121A]">
            {isAdmin
              ? `Quản lý Phòng khách sạn (${rooms.length})`
              : `Tình trạng phòng hiện tại (${rooms.length})`}
          </h2>
          <p className="text-sm text-[#687176]">
            Trạng thái &ldquo;Đang có khách&rdquo; đồng bộ tự động theo Check-in / Check-out; có thể Check-in / Check-out nhanh hoặc chuyển Bảo trì trực tiếp
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={onOpenCreateRoom}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#FF5E1F] px-4 py-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-[#E04F16]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Thêm phòng mới</span>
          </button>
        )}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {HOUSEKEEPING_FILTERS.map((f) => {
          const active = housekeepingFilter === f.key;
          const count = housekeepingCounts[f.key] ?? 0;
          const isDirtyPill = f.key === 'dirty';
          return (
            <button
              key={f.key}
              type="button"
              aria-pressed={active}
              onClick={() => setHousekeepingFilter(f.key)}
              className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition ${
                active
                  ? isDirtyPill
                    ? 'bg-rose-600 text-white'
                    : 'bg-[#0194F3] text-white'
                  : isDirtyPill && count > 0
                    ? 'border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                    : 'border border-[#E5E7EB] bg-white text-[#03121A] hover:bg-[#ECF8FF] hover:text-[#007CE8]'
              }`}
            >
              <span>{f.label}</span>
              <span
                className={`tabular-nums rounded-full px-1.5 py-0.5 text-[11px] leading-none font-bold ${
                  active
                    ? 'bg-white/20 text-white'
                    : isDirtyPill && count > 0
                      ? 'bg-rose-600 text-white'
                      : 'bg-[#F7F9FA] text-[#03121A]'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      <div
        tabIndex={0}
        role="region"
        aria-labelledby={roomsTableTitleId}
        className="table-wrapper shadow-sm"
      >
        <table className="responsive-table">
          <caption id={roomsTableTitleId} className="visually-hidden">
            Danh sách tất cả phòng khách sạn
          </caption>
          <thead>
            <tr>
              <th scope="col">Số phòng</th>
              <th scope="col">Tầng</th>
              <th scope="col">Loại phòng</th>
              <th scope="col">Sức chứa</th>
              <th scope="col">Giá / đêm</th>
              <th scope="col">Trạng thái</th>
              <th scope="col">Buồng phòng</th>
              <th scope="col">Khách / Đơn liên kết</th>
              <th scope="col">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {visibleRooms.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-10 text-center text-[#687176]">
                  Không có phòng nào phù hợp với bộ lọc vệ sinh đã chọn.
                </td>
              </tr>
            ) : (
              visibleRooms.map((room) => {
                const roomBusy = actionBusyId === `room-${room.id}`;
                const hkBusy = actionBusyId === `hk-${room.id}`;
                const hkStatus = room.housekeeping_status || 'clean';
                const activeBooking = room.active_booking;
              const fullActiveBooking = activeBooking
                ? bookings.find((b) => b.id === activeBooking.id) ||
                  activeBooking
                : null;
              const nextBooking = room.next_booking;
              const activeBookingBusy = Boolean(
                activeBooking && actionBusyId === activeBooking.id
              );
              const nextBookingBusy = Boolean(
                nextBooking && actionBusyId === nextBooking.id
              );
              const isOverdue = Boolean(
                activeBooking?.check_out && todayIso > activeBooking.check_out
              );

              return (
                <tr key={room.id}>
                  <th scope="row">Phòng {room.room_number}</th>
                  <td data-label="Tầng">Tầng {room.floor}</td>
                  <td data-label="Loại phòng">
                    <span className="rounded-md bg-[#ECF8FF] px-2.5 py-0.5 text-xs font-semibold text-[#0194F3]">
                      {room.room_type_name}
                    </span>
                  </td>
                  <td data-label="Sức chứa">{room.capacity} khách</td>
                  <td
                    data-label="Giá / đêm"
                    className="tabular-nums font-bold text-[#FF5E1F] whitespace-nowrap"
                  >
                    {formatCurrencyVnd(room.base_price)}
                  </td>
                  <td data-label="Trạng thái">
                    <RoomStatusBadge status={room.status} />
                  </td>
                  <td data-label="Buồng phòng">
                    <div className="flex flex-col items-end gap-1.5 sm:items-start">
                      <HousekeepingStatusBadge status={hkStatus} />
                      {onUpdateHousekeeping && (
                        <select
                          aria-label={`Trạng thái vệ sinh Phòng ${room.room_number}`}
                          value={hkStatus}
                          disabled={hkBusy || roomBusy}
                          onChange={(e) =>
                            onUpdateHousekeeping(room.id, e.target.value)
                          }
                          className="rounded-lg border border-[#E5E7EB] bg-white px-2 py-1 text-[11px] font-medium text-[#03121A] transition hover:border-[#0194F3]/50 focus:border-[#0194F3] focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <option value="clean">Sạch sẽ</option>
                          <option value="dirty">Cần dọn</option>
                          <option value="inspecting">Đang kiểm tra</option>
                        </select>
                      )}
                    </div>
                  </td>
                  <td data-label="Khách / Đơn liên kết">
                    {activeBooking ? (
                      <div className="space-y-1 text-right sm:text-left">
                        <p className="text-xs font-bold text-[#03121A]">
                          #{activeBooking.id} — {activeBooking.guest_name}
                        </p>
                        <p className="tabular-nums text-[11px] text-[#687176]">
                          {formatDateVi(activeBooking.check_in)} →{' '}
                          {formatDateVi(activeBooking.check_out)}
                        </p>
                        <div className="flex flex-wrap items-center justify-end gap-1.5 sm:justify-start">
                          <PaymentStatusBadge
                            status={activeBooking.payment_status}
                          />
                          {isOverdue && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                              <AlertTriangle
                                className="h-3 w-3 shrink-0"
                                aria-hidden="true"
                              />
                              Quá hạn trả phòng
                            </span>
                          )}
                        </div>
                      </div>
                    ) : nextBooking ? (
                      <div className="space-y-1 text-right sm:text-left">
                        <p className="text-xs font-semibold text-[#03121A]">
                          Sắp nhận: #{nextBooking.id} — {nextBooking.guest_name}
                        </p>
                        <p className="tabular-nums text-[11px] text-[#687176]">
                          {formatDateVi(nextBooking.check_in)} →{' '}
                          {formatDateVi(nextBooking.check_out)}
                        </p>
                        <div className="flex flex-wrap items-center justify-end gap-1.5 sm:justify-start">
                          <BookingStatusBadge status={nextBooking.status} />
                          {(room.upcoming_bookings_count || 0) > 1 && (
                            <span className="text-[11px] font-medium text-[#687176]">
                              (+{room.upcoming_bookings_count - 1} đơn khác)
                            </span>
                          )}
                        </div>
                      </div>
                    ) : (
                      <span className="text-xs text-[#687176]">
                        Chưa có lịch đặt
                      </span>
                    )}
                  </td>
                  <td data-label="Thao tác">
                    <div className="flex flex-wrap justify-end gap-1.5 sm:justify-start">
                      {activeBooking ? (
                        <>
                          <button
                            type="button"
                            disabled={activeBookingBusy}
                            onClick={() => onRequestCheckOut(activeBooking)}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                          >
                            <Sparkles
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            Check-out
                          </button>
                          <button
                            type="button"
                            disabled={activeBookingBusy}
                            onClick={() => onOpenCharges(fullActiveBooking)}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 transition hover:bg-amber-100 disabled:opacity-50"
                          >
                            <Receipt
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            <span>Phụ thu</span>
                            {Array.isArray(fullActiveBooking?.charges) &&
                              fullActiveBooking.charges.length > 0 && (
                                <span className="tabular-nums rounded-full bg-amber-600 px-1.5 py-0.5 text-[10px] leading-none font-bold text-white">
                                  {fullActiveBooking.charges.length}
                                </span>
                              )}
                          </button>
                          <button
                            type="button"
                            disabled={activeBookingBusy}
                            onClick={() => onOpenModify(fullActiveBooking)}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#03121A] transition hover:border-[#0194F3]/40 hover:bg-[#ECF8FF] hover:text-[#007CE8] disabled:opacity-50"
                          >
                            <ArrowLeftRight
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            <span>Đổi / Gia hạn</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenInvoice(fullActiveBooking)}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#03121A] transition hover:border-[#0194F3]/40 hover:bg-[#ECF8FF] hover:text-[#007CE8]"
                          >
                            <Printer
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            In hóa đơn
                          </button>
                        </>
                      ) : (
                        <>
                          {room.status === 'available' && nextBooking && (
                            <button
                              type="button"
                              disabled={nextBookingBusy}
                              onClick={() => onRequestCheckIn(nextBooking)}
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
                            >
                              <KeyRound
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              Check-in
                            </button>
                          )}

                          {room.status === 'available' && (
                            <button
                              type="button"
                              disabled={roomBusy}
                              onClick={() =>
                                onRequestToggleMaintenance(room, 'maintenance')
                              }
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
                            >
                              <Wrench
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              Bảo trì
                            </button>
                          )}

                          {room.status === 'maintenance' && (
                            <button
                              type="button"
                              disabled={roomBusy}
                              onClick={() =>
                                onChangeRoomStatus(room.id, 'available')
                              }
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-50"
                            >
                              <CheckCircle2
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              Mở phòng
                            </button>
                          )}
                        </>
                      )}

                      {isAdmin && (
                        <>
                          <button
                            type="button"
                            onClick={() => onOpenEditRoom(room)}
                            aria-label={`Chỉnh sửa Phòng ${room.room_number}`}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#03121A] transition hover:border-[#0194F3]/40 hover:bg-[#ECF8FF] hover:text-[#007CE8]"
                          >
                            <Pencil
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            Sửa
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(activeBooking)}
                            title={
                              activeBooking
                                ? 'Không thể xóa phòng đang có khách lưu trú'
                                : undefined
                            }
                            onClick={() => onRequestDeleteRoom(room)}
                            aria-label={`Xóa Phòng ${room.room_number}`}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <Trash2
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            Xóa
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
