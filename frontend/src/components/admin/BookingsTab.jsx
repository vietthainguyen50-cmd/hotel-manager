import { useId } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  KeyRound,
  MessageSquareText,
  Printer,
  QrCode,
  Receipt,
  Search,
  Sparkles,
  Tag,
  UserPlus,
  UserX,
  Wallet,
  XCircle,
} from 'lucide-react';
import { BookingStatusBadge, PaymentStatusBadge } from '../StatusBadge';
import { getPaymentMethodLabel } from '../../utils/paymentLabels';
import { formatCurrencyVnd, formatDateVi } from '../../utils/dateUtils';
import { BOOKING_FILTERS } from './adminConstants';

export default function BookingsTab({
  bookings,
  loading,
  todayIso,
  statusFilter,
  scheduleFilter,
  searchTerm,
  actionBusyId,
  onStatusFilterChange,
  onScheduleFilterChange,
  onSearchTermChange,
  onOpenWalkIn,
  onApproveBooking,
  onRequestCheckIn,
  onRequestCheckOut,
  onOpenPayment,
  onOpenCharges,
  onOpenModify,
  onOpenInvoice,
  onRequestNoShow,
  onRequestCancel,
  simulatorEnabled = false,
  onSimulateWebhook,
}) {
  const bookingsTableTitleId = useId();

  const arrivalsTodayCount = bookings.filter(
    (b) =>
      b.check_in === todayIso &&
      (b.status === 'pending' || b.status === 'confirmed')
  ).length;
  const departuresTodayCount = bookings.filter(
    (b) => b.check_out === todayIso && b.status === 'checked_in'
  ).length;
  const overdueCount = bookings.filter(
    (b) => b.check_out < todayIso && b.status === 'checked_in'
  ).length;

  const scheduleFilterPills = [
    { key: 'all', label: 'Tất cả lịch', count: bookings.length },
    { key: 'arrivals_today', label: 'Đến hôm nay', count: arrivalsTodayCount },
    {
      key: 'departures_today',
      label: 'Trả phòng hôm nay',
      count: departuresTodayCount,
    },
    { key: 'overdue', label: 'Quá hạn trả phòng', count: overdueCount },
  ];

  const normalizedQuery = searchTerm.trim().toLowerCase();
  const visibleBookings = bookings.filter((b) => {
    const matchStatus = statusFilter === 'all' || b.status === statusFilter;
    const matchSchedule =
      scheduleFilter === 'all'
        ? true
        : scheduleFilter === 'arrivals_today'
          ? b.check_in === todayIso &&
            (b.status === 'pending' || b.status === 'confirmed')
          : scheduleFilter === 'departures_today'
            ? b.check_out === todayIso && b.status === 'checked_in'
            : scheduleFilter === 'overdue'
              ? b.check_out < todayIso && b.status === 'checked_in'
              : true;
    const matchQuery =
      !normalizedQuery ||
      [
        `#${b.id}`,
        b.guest_name,
        b.guest_email,
        b.guest_phone,
        b.guest_id_number,
        b.guest_note,
        b.room_number,
        b.room_type_name,
      ].some((val) => String(val || '').toLowerCase().includes(normalizedQuery));
    return matchStatus && matchSchedule && matchQuery;
  });

  return (
    <section className="mt-6" aria-labelledby={bookingsTableTitleId}>
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-2">
          {BOOKING_FILTERS.map((f) => {
            const active = statusFilter === f.key;
            return (
              <button
                key={f.key}
                type="button"
                aria-pressed={active}
                onClick={() => onStatusFilterChange(f.key)}
                className={`min-h-[36px] rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  active
                    ? 'bg-[#0194F3] text-white'
                    : 'border border-[#E5E7EB] bg-white text-[#03121A] hover:bg-[#ECF8FF] hover:text-[#007CE8]'
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative w-full sm:w-64 lg:w-72">
            <label htmlFor="admin-booking-search" className="visually-hidden">
              Tìm đơn đặt phòng theo mã, tên khách, CCCD hoặc số phòng
            </label>
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#687176]"
              aria-hidden="true"
            />
            <input
              id="admin-booking-search"
              type="search"
              value={searchTerm}
              onChange={(e) => onSearchTermChange(e.target.value)}
              placeholder="Tìm mã đơn, tên khách, CCCD, phòng..."
              className="form-control w-full pl-9 text-sm"
            />
          </div>
          <button
            type="button"
            onClick={onOpenWalkIn}
            className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#FF5E1F] px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-[#E04F16]"
          >
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            <span>Tạo đơn tại quầy</span>
          </button>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {scheduleFilterPills.map((pill) => {
          const active = scheduleFilter === pill.key;
          const isOverduePill = pill.key === 'overdue';
          return (
            <button
              key={pill.key}
              type="button"
              aria-pressed={active}
              onClick={() => onScheduleFilterChange(pill.key)}
              className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition ${
                active
                  ? isOverduePill
                    ? 'bg-rose-600 text-white'
                    : 'bg-[#03121A] text-white'
                  : isOverduePill && pill.count > 0
                    ? 'border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                    : 'border border-[#E5E7EB] bg-white text-[#687176] hover:border-[#0194F3]/40 hover:bg-[#ECF8FF] hover:text-[#007CE8]'
              }`}
            >
              <span>{pill.label}</span>
              <span
                className={`tabular-nums rounded-full px-1.5 py-0.5 text-[11px] leading-none font-bold ${
                  active
                    ? 'bg-white/20 text-white'
                    : isOverduePill && pill.count > 0
                      ? 'bg-rose-600 text-white'
                      : 'bg-[#F7F9FA] text-[#03121A]'
                }`}
              >
                {pill.count}
              </span>
            </button>
          );
        })}
      </div>

      <div
        tabIndex={0}
        role="region"
        aria-labelledby={bookingsTableTitleId}
        className="table-wrapper shadow-sm"
      >
        <table className="responsive-table">
          <caption id={bookingsTableTitleId} className="visually-hidden">
            Danh sách đơn đặt phòng khách sạn
          </caption>
          <thead>
            <tr>
              <th scope="col">Mã đơn</th>
              <th scope="col">Khách hàng</th>
              <th scope="col">Phòng</th>
              <th scope="col">Nhận / Trả phòng</th>
              <th scope="col">Tổng tiền</th>
              <th scope="col">Thanh toán</th>
              <th scope="col">Trạng thái</th>
              <th scope="col">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {loading && visibleBookings.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-10 text-center text-[#687176]">
                  Đang tải danh sách đơn đặt phòng...
                </td>
              </tr>
            ) : visibleBookings.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-10 text-center text-[#687176]">
                  Không có đơn đặt phòng nào phù hợp.
                </td>
              </tr>
            ) : (
              visibleBookings.map((b) => {
                const busy = actionBusyId === b.id;
                return (
                  <tr key={b.id}>
                    <th scope="row" className="tabular-nums">
                      #{b.id}
                    </th>
                    <td data-label="Khách hàng">
                      <div className="text-right sm:text-left">
                        <div className="flex flex-wrap items-center justify-end gap-1.5 sm:justify-start">
                          <p className="font-semibold text-[#03121A]">
                            {b.guest_name}
                          </p>
                          {b.booking_source === 'walk_in' && (
                            <span className="rounded-full border border-[#0194F3]/25 bg-[#ECF8FF] px-2 py-0.5 text-[10px] font-semibold text-[#007CE8]">
                              Tại quầy
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#687176]">
                          {b.guest_email}
                          {b.guest_phone ? ` (${b.guest_phone})` : ''}
                        </p>
                        {b.guest_id_number && (
                          <p className="mt-0.5 tabular-nums text-[11px] text-[#687176]">
                            CCCD/HC: {b.guest_id_number}
                          </p>
                        )}
                        {b.guest_note && (
                          <p className="mt-1 inline-flex max-w-[260px] items-start gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-left text-[11px] leading-snug text-amber-900">
                            <MessageSquareText
                              className="mt-0.5 h-3 w-3 shrink-0 text-amber-600"
                              aria-hidden="true"
                            />
                            <span className="break-words">
                              <strong className="font-semibold">Ghi chú:</strong>{' '}
                              {b.guest_note}
                            </span>
                          </p>
                        )}
                      </div>
                    </td>
                    <td data-label="Phòng">
                      <div className="text-right sm:text-left">
                        <p className="font-semibold text-[#03121A]">
                          Phòng {b.room_number}
                        </p>
                        <p className="text-xs text-[#687176]">
                          {b.room_type_name} ({b.guests_count} khách)
                        </p>
                        {(b.status === 'pending' || b.status === 'confirmed') &&
                          b.room_status &&
                          b.room_status !== 'available' && (
                            <p
                              className={`mt-1 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${
                                b.room_status === 'maintenance'
                                  ? 'bg-slate-100 text-slate-700'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              <AlertTriangle
                                className="h-3 w-3 shrink-0"
                                aria-hidden="true"
                              />
                              <span>
                                {b.room_status === 'maintenance'
                                  ? 'Phòng đang bảo trì'
                                  : 'Phòng đang có khách'}
                              </span>
                            </p>
                          )}
                      </div>
                    </td>
                    <td data-label="Nhận / Trả phòng">
                      <div className="text-right sm:text-left tabular-nums">
                        <p className="font-medium text-[#03121A]">
                          {formatDateVi(b.check_in)}
                        </p>
                        <p className="text-xs text-[#687176]">
                          đến {formatDateVi(b.check_out)}
                        </p>
                      </div>
                    </td>
                    <td
                      data-label="Tổng tiền"
                      className="tabular-nums whitespace-nowrap"
                    >
                      <div className="text-right sm:text-left">
                        <p className="font-bold text-[#FF5E1F]">
                          {formatCurrencyVnd(b.total_price)}
                        </p>
                        {(b.voucher_code || Number(b.discount_amount || 0) > 0) && (
                          <p className="mt-0.5 inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                            <Tag className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span>
                              Mã: {b.voucher_code || 'Giảm giá'}
                              {Number(b.discount_amount || 0) > 0
                                ? ` (-${formatCurrencyVnd(b.discount_amount)})`
                                : ''}
                            </span>
                          </p>
                        )}
                        {Number(b.charges_total || 0) > 0 && (
                          <p className="text-[11px] font-medium text-[#687176]">
                            +{formatCurrencyVnd(b.charges_total)} phụ thu
                          </p>
                        )}
                      </div>
                    </td>
                    <td data-label="Thanh toán">
                      <div className="flex flex-col items-end gap-1 sm:items-start">
                        <PaymentStatusBadge status={b.payment_status} />
                        {(b.payment_status === 'partial' ||
                          b.payment_status === 'refunded') &&
                          (() => {
                            const paidAmount = Number(b.paid_amount || 0);
                            const remainingAmount = Math.max(
                              0,
                              Number(b.total_price || 0) - paidAmount
                            );
                            return (
                              <div className="tabular-nums text-[11px] leading-tight text-right sm:text-left">
                                <p className="font-medium text-[#03121A]">
                                  Đã thu: {formatCurrencyVnd(paidAmount)}
                                </p>
                                <p className="text-[#687176]">
                                  Còn lại: {formatCurrencyVnd(remainingAmount)}
                                </p>
                              </div>
                            );
                          })()}
                        <span className="text-xs text-[#687176]">
                          {getPaymentMethodLabel(b.payment_method)}
                        </span>
                      </div>
                    </td>
                    <td data-label="Trạng thái">
                      <BookingStatusBadge status={b.status} />
                    </td>
                    <td data-label="Thao tác">
                      <div className="flex flex-wrap justify-end gap-1.5 sm:justify-start">
                        {b.status === 'pending' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onApproveBooking(b.id)}
                            className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-[#0194F3] px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#007CE8] disabled:opacity-50"
                          >
                            <CheckCircle2
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            Duyệt đơn
                          </button>
                        )}

                        {(b.status === 'pending' || b.status === 'confirmed') &&
                          (() => {
                            const roomUnavailableForCheckIn =
                              b.room_status === 'maintenance' ||
                              b.room_status === 'occupied';
                            return (
                              <button
                                type="button"
                                disabled={busy || roomUnavailableForCheckIn}
                                title={
                                  b.room_status === 'maintenance'
                                    ? 'Phòng đang bảo trì, không thể Check-in'
                                    : b.room_status === 'occupied'
                                      ? 'Phòng đang có khách khác chưa Check-out'
                                      : undefined
                                }
                                onClick={() => onRequestCheckIn(b)}
                                className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                <KeyRound
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                                Check-in
                              </button>
                            );
                          })()}

                        {b.status === 'checked_in' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onRequestCheckOut(b)}
                            className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                          >
                            <Sparkles
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            Check-out
                          </button>
                        )}

                        {((b.status !== 'cancelled' && b.status !== 'no_show') ||
                          Number(b.paid_amount || 0) > 0) &&
                          (() => {
                            const needsPayment =
                              b.status !== 'cancelled' &&
                              b.status !== 'no_show' &&
                              (b.payment_status === 'unpaid' ||
                                b.payment_status === 'partial');
                            return (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => onOpenPayment(b)}
                                className={`inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
                                  needsPayment
                                    ? 'bg-[#FF5E1F] text-white hover:bg-[#E04F16]'
                                    : 'border border-[#E5E7EB] bg-white text-[#03121A] hover:border-[#0194F3]/40 hover:bg-[#ECF8FF] hover:text-[#007CE8]'
                                }`}
                              >
                                <Wallet
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                                <span>Thu tiền / Cọc</span>
                              </button>
                            );
                          })()}

                        {simulatorEnabled &&
                          onSimulateWebhook &&
                          b.payment_method === 'transfer' &&
                          b.payment_status !== 'paid' &&
                          ['pending', 'confirmed', 'checked_in'].includes(
                            b.status
                          ) && (
                            <button
                              type="button"
                              disabled={busy}
                              title="Giả lập webhook xác nhận thanh toán chuyển khoản VietQR"
                              onClick={() => onSimulateWebhook(b)}
                              className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-50"
                            >
                              <QrCode
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              <span>Xác nhận QR</span>
                            </button>
                          )}

                        {['pending', 'confirmed', 'checked_in'].includes(
                          b.status
                        ) && (
                          <>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => onOpenCharges(b)}
                              className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 transition hover:bg-amber-100 disabled:opacity-50"
                            >
                              <Receipt
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              <span>Phụ thu</span>
                              {Array.isArray(b.charges) &&
                                b.charges.length > 0 && (
                                  <span className="tabular-nums rounded-full bg-amber-600 px-1.5 py-0.5 text-[10px] leading-none font-bold text-white">
                                    {b.charges.length}
                                  </span>
                                )}
                            </button>

                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => onOpenModify(b)}
                              className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#03121A] transition hover:border-[#0194F3]/40 hover:bg-[#ECF8FF] hover:text-[#007CE8] disabled:opacity-50"
                            >
                              <ArrowLeftRight
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              <span>Đổi / Gia hạn</span>
                            </button>
                          </>
                        )}

                        <button
                          type="button"
                          onClick={() => onOpenInvoice(b)}
                          className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#03121A] transition hover:border-[#0194F3]/40 hover:bg-[#ECF8FF] hover:text-[#007CE8]"
                        >
                          <Printer
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                          In hóa đơn
                        </button>

                        {(b.status === 'pending' || b.status === 'confirmed') &&
                          b.check_in &&
                          b.check_in <= todayIso && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => onRequestNoShow(b)}
                              className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-slate-300 bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-200 disabled:opacity-50"
                            >
                              <UserX
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              <span>Không đến</span>
                            </button>
                          )}

                        {(b.status === 'pending' || b.status === 'confirmed') && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onRequestCancel(b)}
                            className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50"
                          >
                            <XCircle
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            Hủy
                          </button>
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
