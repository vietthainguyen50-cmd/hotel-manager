import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  KeyRound,
  MessageSquareText,
  MoreVertical,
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

function BookingRowActions({
  booking: b,
  busy,
  todayIso,
  simulatorEnabled,
  onApproveBooking,
  onRequestCheckIn,
  onRequestCheckOut,
  onOpenPayment,
  onOpenCharges,
  onOpenModify,
  onOpenInvoice,
  onRequestNoShow,
  onRequestCancel,
  onSimulateWebhook,
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPos, setMenuPos] = useState({ top: 0, left: 0, openUp: false });
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const menuId = useId();

  const isActive = ['pending', 'confirmed', 'checked_in'].includes(b.status);
  const roomUnavailableForCheckIn =
    b.room_status === 'maintenance' || b.room_status === 'occupied';
  const checkInDisabledTitle =
    b.room_status === 'maintenance'
      ? 'Phòng đang bảo trì, không thể Check-in'
      : b.room_status === 'occupied'
        ? 'Phòng đang có khách khác chưa Check-out'
        : undefined;

  const canOpenPayment =
    (b.status !== 'cancelled' && b.status !== 'no_show') ||
    Number(b.paid_amount || 0) > 0;
  const needsPayment =
    b.status !== 'cancelled' &&
    b.status !== 'no_show' &&
    (b.payment_status === 'unpaid' || b.payment_status === 'partial');

  const canSimulateQr = Boolean(
    simulatorEnabled &&
      onSimulateWebhook &&
      b.payment_method === 'transfer' &&
      b.payment_status !== 'paid' &&
      isActive
  );
  const canNoShow =
    (b.status === 'pending' || b.status === 'confirmed') &&
    Boolean(b.check_in && b.check_in <= todayIso);
  const canCancel = b.status === 'pending' || b.status === 'confirmed';
  const chargesCount = Array.isArray(b.charges) ? b.charges.length : 0;

  const invoiceAsPrimary = !isActive;
  const paymentAsPrimary = isActive && needsPayment;

  const updateMenuPosition = () => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const menuWidth = 224;
    const estimatedHeight = 280;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < estimatedHeight && rect.top > estimatedHeight;
    const rawLeft = rect.right - menuWidth;
    const left = Math.max(12, Math.min(rawLeft, window.innerWidth - menuWidth - 12));
    const top = openUp ? rect.top - 6 : rect.bottom + 6;
    setMenuPos({ top, left, openUp });
  };

  useEffect(() => {
    if (!menuOpen) return undefined;

    const handlePointerDown = (event) => {
      if (
        menuRef.current?.contains(event.target) ||
        triggerRef.current?.contains(event.target)
      ) {
        return;
      }
      setMenuOpen(false);
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        triggerRef.current?.focus();
      }
    };
    const handleClose = () => setMenuOpen(false);

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleClose, true);
    window.addEventListener('resize', handleClose);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleClose, true);
      window.removeEventListener('resize', handleClose);
    };
  }, [menuOpen]);

  const handleToggleMenu = () => {
    if (!menuOpen) {
      updateMenuPosition();
    }
    setMenuOpen((prev) => !prev);
  };

  const runMenuAction = (fn) => {
    setMenuOpen(false);
    fn();
  };

  const secondaryItems = [];

  if (b.status === 'pending') {
    secondaryItems.push({
      key: 'checkin',
      label: 'Check-in ngay',
      icon: KeyRound,
      disabled: busy || roomUnavailableForCheckIn,
      title: checkInDisabledTitle,
      className: 'text-indigo-700 hover:bg-indigo-50',
      onClick: () => onRequestCheckIn(b),
    });
  }

  if (canOpenPayment && !paymentAsPrimary) {
    secondaryItems.push({
      key: 'payment',
      label: needsPayment ? 'Thu tiền / Cọc' : 'Lịch sử thu / Hoàn tiền',
      icon: Wallet,
      disabled: busy,
      className: 'text-[#03121A] hover:bg-[#ECF8FF] hover:text-[#007CE8]',
      onClick: () => onOpenPayment(b),
    });
  }

  if (canSimulateQr) {
    secondaryItems.push({
      key: 'simulate-qr',
      label: 'Xác nhận QR',
      icon: QrCode,
      disabled: busy,
      title: 'Giả lập webhook xác nhận thanh toán chuyển khoản VietQR',
      className: 'text-emerald-700 hover:bg-emerald-50',
      onClick: () => onSimulateWebhook(b),
    });
  }

  if (isActive) {
    secondaryItems.push({
      key: 'charges',
      label: 'Phụ thu',
      icon: Receipt,
      badge: chargesCount > 0 ? chargesCount : null,
      disabled: busy,
      className: 'text-amber-800 hover:bg-amber-50',
      onClick: () => onOpenCharges(b),
    });
    secondaryItems.push({
      key: 'modify',
      label: 'Đổi / Gia hạn',
      icon: ArrowLeftRight,
      disabled: busy,
      className: 'text-[#03121A] hover:bg-[#ECF8FF] hover:text-[#007CE8]',
      onClick: () => onOpenModify(b),
    });
  }

  if (!invoiceAsPrimary) {
    secondaryItems.push({
      key: 'invoice',
      label: 'In hóa đơn',
      icon: Printer,
      disabled: false,
      className: 'text-[#03121A] hover:bg-[#ECF8FF] hover:text-[#007CE8]',
      onClick: () => onOpenInvoice(b),
    });
  }

  const dangerItems = [];
  if (canNoShow) {
    dangerItems.push({
      key: 'noshow',
      label: 'Không đến',
      icon: UserX,
      disabled: busy,
      className: 'text-slate-700 hover:bg-slate-100',
      onClick: () => onRequestNoShow(b),
    });
  }
  if (canCancel) {
    dangerItems.push({
      key: 'cancel',
      label: 'Hủy đơn',
      icon: XCircle,
      disabled: busy,
      className: 'text-rose-600 hover:bg-rose-50',
      onClick: () => onRequestCancel(b),
    });
  }

  const hasOverflowMenu = secondaryItems.length > 0 || dangerItems.length > 0;

  return (
    <div className="flex flex-nowrap items-center justify-end gap-1.5 sm:justify-start">
      {b.status === 'pending' && (
        <button
          type="button"
          disabled={busy}
          onClick={() => onApproveBooking(b.id)}
          className="inline-flex min-h-[34px] items-center gap-1 whitespace-nowrap rounded-lg bg-[#0194F3] px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#007CE8] disabled:opacity-50"
        >
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Duyệt đơn</span>
        </button>
      )}

      {b.status === 'confirmed' && (
        <button
          type="button"
          disabled={busy || roomUnavailableForCheckIn}
          title={checkInDisabledTitle}
          onClick={() => onRequestCheckIn(b)}
          className="inline-flex min-h-[34px] items-center gap-1 whitespace-nowrap rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <KeyRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Check-in</span>
        </button>
      )}

      {b.status === 'checked_in' && (
        <button
          type="button"
          disabled={busy}
          onClick={() => onRequestCheckOut(b)}
          className="inline-flex min-h-[34px] items-center gap-1 whitespace-nowrap rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
        >
          <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Check-out</span>
        </button>
      )}

      {paymentAsPrimary && (
        <button
          type="button"
          disabled={busy}
          onClick={() => onOpenPayment(b)}
          className="inline-flex min-h-[34px] items-center gap-1 whitespace-nowrap rounded-lg bg-[#FF5E1F] px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#E04F16] disabled:opacity-50"
        >
          <Wallet className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Thu tiền</span>
        </button>
      )}

      {invoiceAsPrimary && (
        <button
          type="button"
          onClick={() => onOpenInvoice(b)}
          className="inline-flex min-h-[34px] items-center gap-1 whitespace-nowrap rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#03121A] transition hover:border-[#0194F3]/40 hover:bg-[#ECF8FF] hover:text-[#007CE8]"
        >
          <Printer className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Hóa đơn</span>
        </button>
      )}

      {hasOverflowMenu && (
        <button
          ref={triggerRef}
          type="button"
          disabled={busy}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          aria-controls={menuOpen ? menuId : undefined}
          aria-label={`Thêm thao tác cho đơn #${b.id}`}
          onClick={handleToggleMenu}
          className="relative inline-flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white text-[#687176] transition hover:border-[#0194F3]/40 hover:bg-[#ECF8FF] hover:text-[#007CE8] disabled:opacity-50"
        >
          <MoreVertical className="h-4 w-4" aria-hidden="true" />
          {chargesCount > 0 && (
            <span
              className="absolute top-1 right-1 h-2 w-2 rounded-full bg-amber-500 ring-2 ring-white"
              aria-hidden="true"
            />
          )}
        </button>
      )}

      {menuOpen &&
        createPortal(
          <div
            ref={menuRef}
            id={menuId}
            role="menu"
            aria-label={`Menu thao tác đơn #${b.id}`}
            style={{
              position: 'fixed',
              top: menuPos.top,
              left: menuPos.left,
              transform: menuPos.openUp ? 'translateY(-100%)' : 'none',
            }}
            className="z-50 w-56 rounded-xl border border-[#E5E7EB] bg-white p-1.5 shadow-lg"
          >
            {secondaryItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.key}
                  type="button"
                  role="menuitem"
                  disabled={item.disabled}
                  title={item.title}
                  onClick={() => runMenuAction(item.onClick)}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${item.className}`}
                >
                  <span className="flex items-center gap-2">
                    <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </span>
                  {item.badge != null && (
                    <span className="tabular-nums rounded-full bg-amber-600 px-1.5 py-0.5 text-[10px] leading-none font-bold text-white">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}

            {secondaryItems.length > 0 && dangerItems.length > 0 && (
              <div className="my-1 border-t border-[#E5E7EB]" role="separator" />
            )}

            {dangerItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.key}
                  type="button"
                  role="menuitem"
                  disabled={item.disabled}
                  onClick={() => runMenuAction(item.onClick)}
                  className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${item.className}`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </div>
  );
}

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
          <div className="relative w-full sm:w-72 lg:w-80">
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
                    <td data-label="Phòng" className="whitespace-nowrap">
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
                    <td
                      data-label="Nhận / Trả phòng"
                      className="whitespace-nowrap"
                    >
                      <div className="tabular-nums text-right sm:text-left">
                        <p className="font-medium text-[#03121A]">
                          {formatDateVi(b.check_in)}
                        </p>
                        <p className="text-xs text-[#687176]">
                          → {formatDateVi(b.check_out)}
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
                              {b.voucher_code || 'Giảm giá'}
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
                    <td data-label="Thanh toán" className="whitespace-nowrap">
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
                    <td data-label="Trạng thái" className="whitespace-nowrap">
                      <BookingStatusBadge status={b.status} />
                    </td>
                    <td data-label="Thao tác" className="whitespace-nowrap">
                      <BookingRowActions
                        booking={b}
                        busy={busy}
                        todayIso={todayIso}
                        simulatorEnabled={simulatorEnabled}
                        onApproveBooking={onApproveBooking}
                        onRequestCheckIn={onRequestCheckIn}
                        onRequestCheckOut={onRequestCheckOut}
                        onOpenPayment={onOpenPayment}
                        onOpenCharges={onOpenCharges}
                        onOpenModify={onOpenModify}
                        onOpenInvoice={onOpenInvoice}
                        onRequestNoShow={onRequestNoShow}
                        onRequestCancel={onRequestCancel}
                        onSimulateWebhook={onSimulateWebhook}
                      />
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
