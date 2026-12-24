import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  KeyRound,
  LogIn,
  LogOut,
  Printer,
  Receipt,
  Sparkles,
  UserPlus,
  Wrench,
  X,
} from 'lucide-react';
import {
  addDaysIso,
  calculateNights,
  formatCurrencyVnd,
  formatDateVi,
} from '../utils/dateUtils';
import {
  BookingStatusBadge,
  PaymentStatusBadge,
  RoomStatusBadge,
} from './StatusBadge';

const WEEKDAY_SHORT = {
  1: 'T2',
  2: 'T3',
  3: 'T4',
  4: 'T5',
  5: 'T6',
  6: 'T7',
  7: 'CN',
};

const STATUS_BAR_STYLES = {
  pending:
    'border-amber-300 bg-amber-100 text-amber-950 hover:bg-amber-200/90',
  confirmed: 'border-sky-300 bg-sky-100 text-sky-950 hover:bg-sky-200/90',
  checked_in:
    'border-indigo-700 bg-indigo-600 text-white hover:bg-indigo-700',
  completed:
    'border-emerald-300 bg-emerald-100 text-emerald-950 hover:bg-emerald-200/90',
};

const LEGEND_ITEMS = [
  { key: 'pending', label: 'Chờ duyệt', dotClass: 'bg-amber-400 border-amber-500' },
  { key: 'confirmed', label: 'Đã xác nhận', dotClass: 'bg-sky-400 border-sky-500' },
  { key: 'checked_in', label: 'Đang ở', dotClass: 'bg-indigo-600 border-indigo-700' },
  { key: 'completed', label: 'Hoàn thành', dotClass: 'bg-emerald-400 border-emerald-500' },
  { key: 'maintenance', label: 'Bảo trì', dotClass: 'bg-slate-400 border-slate-500' },
];

function diffDays(fromIso, toIso) {
  try {
    const start = globalThis.Temporal.PlainDate.from(String(fromIso).slice(0, 10));
    const end = globalThis.Temporal.PlainDate.from(String(toIso).slice(0, 10));
    return start.until(end, { largestUnit: 'day' }).days;
  } catch {
    return 0;
  }
}

function getDayMeta(isoDate) {
  try {
    const d = globalThis.Temporal.PlainDate.from(isoDate);
    const dd = String(d.day).padStart(2, '0');
    const mm = String(d.month).padStart(2, '0');
    return {
      iso: isoDate,
      weekday: WEEKDAY_SHORT[d.dayOfWeek] || '',
      shortDate: `${dd}/${mm}`,
      isWeekend: d.dayOfWeek === 6 || d.dayOfWeek === 7,
    };
  } catch {
    return {
      iso: isoDate,
      weekday: '',
      shortDate: String(isoDate).slice(5),
      isWeekend: false,
    };
  }
}

function packBookingsIntoLanes(items) {
  const sorted = [...items].sort((a, b) => {
    if (a.startIdx !== b.startIdx) return a.startIdx - b.startIdx;
    return a.endIdx - b.endIdx;
  });

  const laneEnds = [];
  const placed = sorted.map((item) => {
    let laneIndex = laneEnds.findIndex((endIdx) => endIdx <= item.startIdx);
    if (laneIndex === -1) {
      laneIndex = laneEnds.length;
      laneEnds.push(item.endIdx);
    } else {
      laneEnds[laneIndex] = item.endIdx;
    }
    return { ...item, laneIndex };
  });

  return {
    laneCount: Math.max(1, laneEnds.length),
    items: placed,
  };
}

export default function RoomTimelineView({
  rooms = [],
  bookings = [],
  todayIso,
  onCheckIn,
  onCheckOut,
  onOpenCharges,
  onOpenModify,
  onOpenInvoice,
  onOpenWalkIn,
  onJumpToBookingsFilter,
}) {
  const [startDate, setStartDate] = useState(() => addDaysIso(todayIso, -1));
  const [spanDays, setSpanDays] = useState(7);
  const [selectedBookingId, setSelectedBookingId] = useState(null);

  const endDate = useMemo(
    () => addDaysIso(startDate, spanDays),
    [startDate, spanDays]
  );

  const days = useMemo(
    () =>
      Array.from({ length: spanDays }, (_, idx) =>
        getDayMeta(addDaysIso(startDate, idx))
      ),
    [startDate, spanDays]
  );

  const todayStats = useMemo(() => {
    let arrivals = 0;
    let departures = 0;
    let overdue = 0;

    for (const b of bookings) {
      if (
        b.check_in === todayIso &&
        (b.status === 'pending' || b.status === 'confirmed')
      ) {
        arrivals += 1;
      }
      if (b.check_out === todayIso && b.status === 'checked_in') {
        departures += 1;
      }
      if (b.check_out < todayIso && b.status === 'checked_in') {
        overdue += 1;
      }
    }

    return { arrivals, departures, overdue };
  }, [bookings, todayIso]);

  const bookingsByRoom = useMemo(() => {
    const grouped = new Map();

    for (const b of bookings) {
      if (b.status === 'cancelled' || b.status === 'no_show') continue;
      if (!b.check_in || !b.check_out) continue;
      if (!(b.check_in < endDate && b.check_out > startDate)) continue;

      const rawStartIdx = diffDays(startDate, b.check_in);
      const rawEndIdx = diffDays(startDate, b.check_out);
      const startIdx = Math.max(0, rawStartIdx);
      const endIdx = Math.min(spanDays, rawEndIdx);
      if (endIdx <= startIdx) continue;

      const bar = {
        booking: b,
        startIdx,
        endIdx,
        clippedLeft: rawStartIdx < 0,
        clippedRight: rawEndIdx > spanDays,
      };

      const list = grouped.get(b.room_id);
      if (list) {
        list.push(bar);
      } else {
        grouped.set(b.room_id, [bar]);
      }
    }

    const packedMap = new Map();
    for (const [roomId, list] of grouped.entries()) {
      packedMap.set(roomId, packBookingsIntoLanes(list));
    }
    return packedMap;
  }, [bookings, startDate, endDate, spanDays]);

  // Always derive selectedBooking from live bookings prop so updates reflect immediately
  const selectedBooking = useMemo(
    () =>
      selectedBookingId == null
        ? null
        : bookings.find((b) => b.id === selectedBookingId) || null,
    [bookings, selectedBookingId]
  );

  const selectedRoom = useMemo(
    () =>
      selectedBooking
        ? rooms.find((r) => r.id === selectedBooking.room_id) || null
        : null,
    [rooms, selectedBooking]
  );

  const selectedRoomStatus =
    selectedRoom?.status || selectedBooking?.room_status || null;
  const selectedIsOverdue = Boolean(
    selectedBooking &&
      selectedBooking.status === 'checked_in' &&
      selectedBooking.check_out < todayIso
  );
  const selectedCanModifyOrCharge = Boolean(
    selectedBooking &&
      ['pending', 'confirmed', 'checked_in'].includes(selectedBooking.status)
  );
  const selectedCanCheckIn = Boolean(
    selectedBooking &&
      (selectedBooking.status === 'pending' ||
        selectedBooking.status === 'confirmed') &&
      selectedRoomStatus === 'available'
  );
  const selectedCheckInBlocked = Boolean(
    selectedBooking &&
      (selectedBooking.status === 'pending' ||
        selectedBooking.status === 'confirmed') &&
      selectedRoomStatus &&
      selectedRoomStatus !== 'available'
  );

  return (
    <div className="space-y-5">
      {/* Section 1: Today's Operations Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <button
          type="button"
          onClick={() => onJumpToBookingsFilter?.('arrivals_today')}
          className="group flex items-center justify-between rounded-xl border border-[#E5E7EB] bg-white p-4 text-left shadow-sm transition hover:border-[#0194F3]/50 hover:bg-[#ECF8FF]/40"
        >
          <div>
            <p className="text-xs font-semibold text-[#687176]">
              Khách đến hôm nay
            </p>
            <p className="mt-1.5 tabular-nums text-2xl font-extrabold text-[#0194F3]">
              {todayStats.arrivals}
            </p>
            <p className="mt-1 text-xs text-[#687176] group-hover:text-[#007CE8]">
              Chờ nhận phòng ({formatDateVi(todayIso)})
            </p>
          </div>
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#ECF8FF] text-[#0194F3] transition group-hover:bg-[#0194F3] group-hover:text-white">
            <LogIn className="h-5 w-5" aria-hidden="true" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => onJumpToBookingsFilter?.('departures_today')}
          className="group flex items-center justify-between rounded-xl border border-[#E5E7EB] bg-white p-4 text-left shadow-sm transition hover:border-emerald-300 hover:bg-emerald-50/40"
        >
          <div>
            <p className="text-xs font-semibold text-[#687176]">
              Trả phòng hôm nay
            </p>
            <p className="mt-1.5 tabular-nums text-2xl font-extrabold text-emerald-700">
              {todayStats.departures}
            </p>
            <p className="mt-1 text-xs text-[#687176] group-hover:text-emerald-700">
              Đang lưu trú, dự kiến check-out
            </p>
          </div>
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 transition group-hover:bg-emerald-600 group-hover:text-white">
            <LogOut className="h-5 w-5" aria-hidden="true" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => onJumpToBookingsFilter?.('overdue')}
          className={`group flex items-center justify-between rounded-xl border p-4 text-left shadow-sm transition ${
            todayStats.overdue > 0
              ? 'border-rose-200 bg-rose-50/60 hover:border-rose-300 hover:bg-rose-50'
              : 'border-[#E5E7EB] bg-white hover:border-rose-200 hover:bg-rose-50/30'
          }`}
        >
          <div>
            <p className="text-xs font-semibold text-[#687176]">
              Quá hạn trả phòng
            </p>
            <p
              className={`mt-1.5 tabular-nums text-2xl font-extrabold ${
                todayStats.overdue > 0 ? 'text-rose-700' : 'text-[#03121A]'
              }`}
            >
              {todayStats.overdue}
            </p>
            <p className="mt-1 text-xs text-[#687176] group-hover:text-rose-700">
              {todayStats.overdue > 0
                ? 'Cần liên hệ gia hạn hoặc check-out'
                : 'Không có phòng quá hạn'}
            </p>
          </div>
          <span
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition ${
              todayStats.overdue > 0
                ? 'bg-rose-100 text-rose-700 group-hover:bg-rose-600 group-hover:text-white'
                : 'bg-slate-100 text-slate-600 group-hover:bg-rose-100 group-hover:text-rose-700'
            }`}
          >
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          </span>
        </button>
      </div>

      {/* Section 2: Timeline Controls Bar */}
      <div className="rounded-xl border border-[#E5E7EB] bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center overflow-hidden rounded-xl border border-[#E5E7EB] bg-white">
              <button
                type="button"
                onClick={() => setStartDate((prev) => addDaysIso(prev, -spanDays))}
                className="inline-flex min-h-[38px] items-center gap-1 border-r border-[#E5E7EB] px-3 py-1.5 text-xs font-semibold text-[#03121A] transition hover:bg-[#ECF8FF] hover:text-[#007CE8]"
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>« Trước</span>
              </button>
              <button
                type="button"
                onClick={() => setStartDate(addDaysIso(todayIso, -1))}
                className="inline-flex min-h-[38px] items-center border-r border-[#E5E7EB] px-3 py-1.5 text-xs font-semibold text-[#0194F3] transition hover:bg-[#ECF8FF]"
              >
                Hôm nay
              </button>
              <button
                type="button"
                onClick={() => setStartDate((prev) => addDaysIso(prev, spanDays))}
                className="inline-flex min-h-[38px] items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#03121A] transition hover:bg-[#ECF8FF] hover:text-[#007CE8]"
              >
                <span>Sau »</span>
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="relative flex items-center">
              <label htmlFor="timeline-start-date" className="visually-hidden">
                Chọn ngày bắt đầu lịch phòng
              </label>
              <CalendarDays
                className="pointer-events-none absolute left-2.5 h-4 w-4 text-[#687176]"
                aria-hidden="true"
              />
              <input
                id="timeline-start-date"
                type="date"
                value={startDate}
                onChange={(e) => {
                  if (e.target.value) setStartDate(e.target.value);
                }}
                className="min-h-[38px] rounded-xl border border-[#E5E7EB] bg-white py-1.5 pr-3 pl-8 text-xs font-semibold text-[#03121A] tabular-nums"
              />
            </div>

            <div
              role="group"
              aria-label="Khoảng ngày hiển thị"
              className="inline-flex rounded-xl border border-[#E5E7EB] bg-[#F7F9FA] p-0.5"
            >
              {[7, 14].map((daysOpt) => {
                const active = spanDays === daysOpt;
                return (
                  <button
                    key={daysOpt}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSpanDays(daysOpt)}
                    className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-semibold transition ${
                      active
                        ? 'bg-[#0194F3] text-white shadow-xs'
                        : 'text-[#687176] hover:text-[#03121A]'
                    }`}
                  >
                    {daysOpt} ngày
                  </button>
                );
              })}
            </div>
          </div>

          {/* Color Legend + Walk-in Action */}
          <div className="flex flex-wrap items-center gap-3">
            <ul
              aria-label="Chú thích màu trạng thái"
              className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 list-none p-0 text-xs text-[#687176]"
            >
              {LEGEND_ITEMS.map((item) => (
                <li key={item.key} className="inline-flex items-center gap-1.5">
                  <span
                    className={`h-2.5 w-2.5 rounded-full border ${item.dotClass}`}
                    aria-hidden="true"
                  />
                  <span className="font-medium text-[#03121A]">{item.label}</span>
                </li>
              ))}
            </ul>

            {onOpenWalkIn && (
              <button
                type="button"
                onClick={onOpenWalkIn}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#FF5E1F] px-3.5 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-[#E04F16]"
              >
                <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Tạo đơn tại quầy</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Quick-Action Detail Panel (when a booking bar is selected) */}
      {selectedBooking && (
        <div
          role="region"
          aria-label={`Chi tiết nhanh đơn #${selectedBooking.id}`}
          className="rounded-xl border border-[#0194F3]/35 bg-white p-4 shadow-sm ring-1 ring-[#0194F3]/10"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-bold text-[#03121A] tabular-nums">
                  Đơn #{selectedBooking.id} — {selectedBooking.guest_name}
                </h3>
                <BookingStatusBadge status={selectedBooking.status} />
                <PaymentStatusBadge status={selectedBooking.payment_status} />
                {selectedIsOverdue && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-700">
                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                    Quá hạn trả phòng
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#687176]">
                <span className="font-semibold text-[#03121A]">
                  Phòng {selectedBooking.room_number}
                  {selectedBooking.room_type_name
                    ? ` (${selectedBooking.room_type_name})`
                    : ''}
                </span>
                <span className="tabular-nums">
                  {formatDateVi(selectedBooking.check_in)} →{' '}
                  {formatDateVi(selectedBooking.check_out)} (
                  {calculateNights(
                    selectedBooking.check_in,
                    selectedBooking.check_out
                  )}{' '}
                  đêm)
                </span>
                {selectedBooking.guests_count ? (
                  <span>{selectedBooking.guests_count} khách</span>
                ) : null}
                {selectedBooking.guest_phone ? (
                  <span className="tabular-nums">{selectedBooking.guest_phone}</span>
                ) : null}
                {selectedRoomStatus && (
                  <RoomStatusBadge status={selectedRoomStatus} />
                )}
              </div>

              <div className="flex flex-wrap items-baseline gap-2 pt-0.5">
                <span className="text-xs font-medium text-[#687176]">
                  Tổng tiền:
                </span>
                <span className="tabular-nums text-base font-extrabold text-[#FF5E1F]">
                  {formatCurrencyVnd(selectedBooking.total_price)}
                </span>
                {Number(selectedBooking.charges_total || 0) > 0 && (
                  <span className="tabular-nums rounded-md bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800">
                    +{formatCurrencyVnd(selectedBooking.charges_total)} phụ thu
                  </span>
                )}
              </div>

              {selectedCheckInBlocked && (
                <p className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {selectedRoomStatus === 'maintenance'
                      ? 'Phòng đang bảo trì, chưa thể Check-in.'
                      : 'Phòng đang có khách khác chưa Check-out.'}
                  </span>
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => setSelectedBookingId(null)}
              aria-label="Đóng bảng chi tiết nhanh"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#687176] transition hover:bg-[#F7F9FA] hover:text-[#03121A]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-[#E5E7EB] pt-3">
            {selectedCanCheckIn && (
              <button
                type="button"
                onClick={() => onCheckIn?.(selectedBooking)}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700"
              >
                <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Check-in</span>
              </button>
            )}

            {selectedBooking.status === 'checked_in' && (
              <button
                type="button"
                onClick={() => onCheckOut?.(selectedBooking)}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Check-out</span>
              </button>
            )}

            {selectedCanModifyOrCharge && (
              <>
                <button
                  type="button"
                  onClick={() => onOpenCharges?.(selectedBooking)}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 transition hover:bg-amber-100"
                >
                  <Receipt className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Phụ thu</span>
                  {Array.isArray(selectedBooking.charges) &&
                    selectedBooking.charges.length > 0 && (
                      <span className="tabular-nums rounded-full bg-amber-600 px-1.5 py-0.5 text-[10px] leading-none font-bold text-white">
                        {selectedBooking.charges.length}
                      </span>
                    )}
                </button>

                <button
                  type="button"
                  onClick={() => onOpenModify?.(selectedBooking)}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs font-semibold text-[#03121A] transition hover:border-[#0194F3]/40 hover:bg-[#ECF8FF] hover:text-[#007CE8]"
                >
                  <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Đổi / Gia hạn</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => onOpenInvoice?.(selectedBooking)}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs font-semibold text-[#03121A] transition hover:border-[#0194F3]/40 hover:bg-[#ECF8FF] hover:text-[#007CE8]"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              <span>In hóa đơn</span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedBookingId(null)}
              className="ml-auto inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#E5E7EB] bg-[#F7F9FA] px-3 py-1.5 text-xs font-semibold text-[#687176] transition hover:bg-slate-200/70 hover:text-[#03121A]"
            >
              Đóng
            </button>
          </div>
        </div>
      )}

      {/* Section 3: Rooms × Days Timeline Grid */}
      <div className="overflow-x-auto rounded-xl border border-[#E5E7EB] bg-white shadow-sm">
        <div className={spanDays === 14 ? 'min-w-[1160px]' : 'min-w-[780px]'}>
          {/* Header Row */}
          <div className="flex border-b border-[#E5E7EB] bg-[#F7F9FA]">
            <div className="sticky left-0 z-20 flex w-48 shrink-0 flex-col justify-center border-r border-[#E5E7EB] bg-[#F7F9FA] px-3.5 py-2.5 sm:w-52">
              <span className="text-xs font-bold text-[#03121A]">
                Phòng ({rooms.length})
              </span>
              <span className="tabular-nums text-[11px] text-[#687176]">
                {formatDateVi(startDate)} – {formatDateVi(addDaysIso(endDate, -1))}
              </span>
            </div>

            <div
              className="grid flex-1"
              style={{
                gridTemplateColumns: `repeat(${spanDays}, minmax(0, 1fr))`,
              }}
            >
              {days.map((day) => {
                const isToday = day.iso === todayIso;
                return (
                  <div
                    key={day.iso}
                    className={`flex flex-col items-center justify-center border-r border-[#E5E7EB] py-2 text-center last:border-r-0 ${
                      isToday
                        ? 'bg-[#ECF8FF] text-[#007CE8]'
                        : day.isWeekend
                          ? 'bg-slate-100/70 text-[#03121A]'
                          : 'text-[#03121A]'
                    }`}
                  >
                    <span
                      className={`text-[11px] font-bold uppercase ${
                        isToday ? 'text-[#0194F3]' : 'text-[#687176]'
                      }`}
                    >
                      {day.weekday}
                    </span>
                    <span className="tabular-nums text-xs font-extrabold">
                      {day.shortDate}
                    </span>
                    {isToday && (
                      <span className="mt-0.5 rounded-full bg-[#0194F3] px-1.5 py-px text-[9px] font-bold text-white">
                        Hôm nay
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Room Rows */}
          {rooms.length === 0 ? (
            <div className="py-12 text-center text-sm text-[#687176]">
              Chưa có phòng nào để hiển thị trên lịch.
            </div>
          ) : (
            <div className="divide-y divide-[#E5E7EB]">
              {rooms.map((room) => {
                const isMaintenance = room.status === 'maintenance';
                const packed = bookingsByRoom.get(room.id) || {
                  laneCount: 1,
                  items: [],
                };
                const rowHeightPx = Math.max(58, packed.laneCount * 38 + 18);

                return (
                  <div
                    key={room.id}
                    className={`flex ${
                      isMaintenance ? 'bg-slate-50/90' : 'bg-white'
                    }`}
                  >
                    {/* Sticky Left Room Column */}
                    <div
                      className={`sticky left-0 z-10 flex w-48 shrink-0 flex-col justify-center gap-1 border-r border-[#E5E7EB] px-3.5 py-2 sm:w-52 ${
                        isMaintenance ? 'bg-slate-100/95' : 'bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="truncate text-xs font-bold text-[#03121A]">
                          Phòng {room.room_number}
                        </span>
                        {isMaintenance && (
                          <Wrench
                            className="h-3.5 w-3.5 shrink-0 text-slate-500"
                            aria-hidden="true"
                          />
                        )}
                      </div>
                      <p className="truncate text-[11px] text-[#687176]">
                        {room.room_type_name}
                      </p>
                      <div>
                        <RoomStatusBadge status={room.status} />
                      </div>
                    </div>

                    {/* Timeline Track */}
                    <div
                      className="relative flex-1"
                      style={{ minHeight: `${rowHeightPx}px` }}
                    >
                      {/* Background Day Columns */}
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 grid"
                        style={{
                          gridTemplateColumns: `repeat(${spanDays}, minmax(0, 1fr))`,
                        }}
                      >
                        {days.map((day) => {
                          const isToday = day.iso === todayIso;
                          return (
                            <div
                              key={day.iso}
                              className={`border-r border-[#E5E7EB]/80 last:border-r-0 ${
                                isMaintenance
                                  ? isToday
                                    ? 'bg-slate-200/55'
                                    : 'bg-slate-100/65'
                                  : isToday
                                    ? 'bg-[#ECF8FF]/55'
                                    : day.isWeekend
                                      ? 'bg-slate-50/60'
                                      : ''
                              }`}
                            />
                          );
                        })}
                      </div>

                      {/* Booking Bars */}
                      {packed.items.map((item) => {
                        const { booking: b, startIdx, endIdx, clippedLeft, clippedRight, laneIndex } =
                          item;
                        const leftPct = (startIdx / spanDays) * 100;
                        const widthPct = ((endIdx - startIdx) / spanDays) * 100;
                        const leftInset = clippedLeft ? 0 : 3;
                        const rightInset = clippedRight ? 0 : 3;
                        const isSelected = selectedBookingId === b.id;
                        const hasCharges = Number(b.charges_total || 0) > 0;
                        const isOverdue =
                          b.status === 'checked_in' && b.check_out < todayIso;
                        const styleClass =
                          STATUS_BAR_STYLES[b.status] ||
                          'border-slate-300 bg-slate-100 text-slate-800';

                        const radiusClass =
                          clippedLeft && clippedRight
                            ? 'rounded-none border-x-0'
                            : clippedLeft
                              ? 'rounded-r-lg rounded-l-none border-l-0'
                              : clippedRight
                                ? 'rounded-l-lg rounded-r-none border-r-0'
                                : 'rounded-lg';

                        const topPx = 9 + laneIndex * 38;

                        return (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() => setSelectedBookingId(b.id)}
                            aria-pressed={isSelected}
                            title={`#${b.id} ${b.guest_name} • ${formatDateVi(
                              b.check_in
                            )} → ${formatDateVi(b.check_out)} • ${formatCurrencyVnd(
                              b.total_price
                            )}${
                              hasCharges
                                ? ` (+${formatCurrencyVnd(b.charges_total)} phụ thu)`
                                : ''
                            }${isOverdue ? ' • QUÁ HẠN TRẢ PHÒNG' : ''}`}
                            style={{
                              left: `calc(${leftPct}% + ${leftInset}px)`,
                              width: `calc(${widthPct}% - ${leftInset + rightInset}px)`,
                              top: `${topPx}px`,
                            }}
                            className={`absolute flex h-8 items-center gap-1.5 overflow-hidden border px-2 text-left text-xs font-semibold shadow-2xs transition ${styleClass} ${radiusClass} ${
                              isSelected
                                ? 'z-20 ring-2 ring-[#0194F3] ring-offset-1 shadow-md'
                                : 'z-10'
                            } ${
                              isOverdue && !isSelected
                                ? 'ring-2 ring-rose-500/80'
                                : ''
                            }`}
                          >
                            {clippedLeft && (
                              <span
                                className="shrink-0 text-[10px] opacity-75"
                                aria-hidden="true"
                              >
                                ‹
                              </span>
                            )}
                            <span className="min-w-0 flex-1 truncate tabular-nums">
                              #{b.id} {b.guest_name}
                            </span>
                            {hasCharges && (
                              <span
                                className={`inline-flex shrink-0 items-center rounded px-1 py-0.5 text-[10px] font-bold ${
                                  b.status === 'checked_in'
                                    ? 'bg-white/20 text-white'
                                    : 'bg-amber-200/80 text-amber-900'
                                }`}
                                title={`Phụ thu: ${formatCurrencyVnd(b.charges_total)}`}
                              >
                                <Receipt className="h-3 w-3" aria-hidden="true" />
                              </span>
                            )}
                            {isOverdue && (
                              <span
                                className="inline-flex shrink-0 items-center rounded bg-rose-600 px-1 py-0.5 text-[10px] font-bold text-white"
                                title="Quá hạn trả phòng"
                              >
                                <AlertTriangle
                                  className="h-3 w-3"
                                  aria-hidden="true"
                                />
                              </span>
                            )}
                            {clippedRight && (
                              <span
                                className="shrink-0 text-[10px] opacity-75"
                                aria-hidden="true"
                              >
                                ›
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
