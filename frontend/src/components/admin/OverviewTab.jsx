import {
  BedDouble,
  ClipboardList,
  DollarSign,
  DoorOpen,
  Download,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Pie,
  PieChart,
  ResponsiveContainer,
  Sector,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { RoomStatusBadge } from '../StatusBadge';
import EmailSettingsCard from './EmailSettingsCard';
import { formatCurrencyVnd, formatDateVi } from '../../utils/dateUtils';
import { STATUS_CHART_COLORS, formatCompactVnd } from './adminConstants';

export default function OverviewTab({
  stats,
  kpis,
  reportFrom,
  reportTo,
  kpiLoading,
  exportingType,
  monthlyRevenue,
  bookingsByStatus,
  pendingBookings,
  rooms,
  actionBusyId,
  onReportRangeChange,
  onExportCsv,
  onSelectView,
  onApproveBooking,
}) {
  const pieChartData = bookingsByStatus
    .filter((item) => item.count > 0)
    .map((item) => ({
      ...item,
      fill: STATUS_CHART_COLORS[item.status] || '#687176',
    }));

  return (
    <div className="mt-6 space-y-6">
      {/* 4 Quick Stat Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-[#E5E7EB] bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#687176]">
              Tổng số phòng
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#ECF8FF] text-[#0194F3]">
              <BedDouble className="h-5 w-5" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-3 tabular-nums text-2xl font-extrabold text-[#03121A]">
            {stats ? stats.total_rooms : '—'}
          </p>
          <p className="mt-1 text-xs text-[#687176]">
            Đang có khách: {stats?.occupied_rooms ?? 0}, bảo trì:{' '}
            {stats?.maintenance_rooms ?? 0}
          </p>
        </div>

        <div className="rounded-xl border border-[#E5E7EB] bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#687176]">
              Phòng trống
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-100 text-emerald-800">
              <DoorOpen className="h-5 w-5" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-3 tabular-nums text-2xl font-extrabold text-emerald-700">
            {stats ? stats.available_rooms : '—'}
          </p>
          <p className="mt-1 text-xs text-[#687176]">
            Sẵn sàng đón khách nhận phòng
          </p>
        </div>

        <div className="rounded-xl border border-[#E5E7EB] bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#687176]">
              Đơn chờ duyệt
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-100 text-amber-800">
              <ClipboardList className="h-5 w-5" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-3 tabular-nums text-2xl font-extrabold text-amber-700">
            {stats?.pending_bookings ?? 0}
          </p>
          <p className="mt-1 text-xs text-[#687176]">
            Đã xác nhận: {stats?.confirmed_bookings ?? 0}, đang ở:{' '}
            {stats?.checked_in_bookings ?? 0}
          </p>
        </div>

        <div className="rounded-xl border border-[#E5E7EB] bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#687176]">
              Tổng doanh thu
            </span>
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#FFF3EE] text-[#FF5E1F]">
              <DollarSign className="h-5 w-5" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-3 whitespace-nowrap tabular-nums text-xl font-extrabold text-[#FF5E1F] xl:text-lg 2xl:text-xl">
            {formatCurrencyVnd(stats?.paid_revenue ?? 0)}
          </p>
          <p className="mt-1 text-xs text-[#687176]">
            Tổng số đơn trên hệ thống: {stats?.total_bookings ?? 0}
          </p>
        </div>
      </div>

      {/* Unified Hospitality KPI Ledger + Export Bar */}
      <section
        aria-label="Hiệu suất kinh doanh và báo cáo"
        className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white shadow-sm"
      >
        <div className="flex flex-col gap-3 border-b border-[#E5E7EB] px-5 py-4 xl:flex-row xl:items-center xl:justify-between">
          <div>
            <h2 className="text-base font-bold text-[#03121A]">
              Hiệu suất kinh doanh &amp; Báo cáo
            </h2>
            <p className="mt-0.5 tabular-nums text-xs text-[#687176]">
              Kỳ {formatDateVi(kpis?.from || reportFrom)} –{' '}
              {formatDateVi(kpis?.to || reportTo)}
              {kpis?.period_days ? ` (${kpis.period_days} ngày)` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex flex-wrap items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-[#F7F9FA] px-2 py-1">
              <label
                htmlFor="report-from-date"
                className="text-xs font-medium text-[#687176]"
              >
                Từ
              </label>
              <input
                id="report-from-date"
                type="date"
                value={reportFrom}
                max={reportTo}
                onChange={(e) => {
                  if (e.target.value) {
                    onReportRangeChange(e.target.value, reportTo);
                  }
                }}
                className="rounded-md border border-[#E5E7EB] bg-white px-2 py-1 text-xs font-semibold text-[#03121A] tabular-nums"
              />
              <label
                htmlFor="report-to-date"
                className="text-xs font-medium text-[#687176]"
              >
                đến
              </label>
              <input
                id="report-to-date"
                type="date"
                value={reportTo}
                min={reportFrom}
                onChange={(e) => {
                  if (e.target.value) {
                    onReportRangeChange(reportFrom, e.target.value);
                  }
                }}
                className="rounded-md border border-[#E5E7EB] bg-white px-2 py-1 text-xs font-semibold text-[#03121A] tabular-nums"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { type: 'bookings', label: 'Xuất đơn (.csv)' },
                { type: 'revenue', label: 'Xuất doanh thu (.csv)' },
                { type: 'guests', label: 'DS lưu trú CCCD (.csv)' },
              ].map((btn) => (
                <button
                  key={btn.type}
                  type="button"
                  disabled={Boolean(exportingType)}
                  onClick={() => onExportCsv(btn.type)}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#03121A] transition hover:border-[#0194F3]/40 hover:bg-[#ECF8FF] hover:text-[#007CE8] disabled:opacity-50"
                >
                  <Download
                    className="h-3.5 w-3.5 text-[#0194F3]"
                    aria-hidden="true"
                  />
                  <span>
                    {exportingType === btn.type ? 'Đang xuất...' : btn.label}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>

        <div
          className={`grid grid-cols-1 divide-y divide-[#E5E7EB] sm:grid-cols-2 sm:divide-y-0 sm:divide-x lg:grid-cols-4 transition-opacity ${
            kpiLoading ? 'opacity-60' : ''
          }`}
        >
          <div className="px-5 py-4">
            <p className="text-xs font-medium text-[#687176]">Tỷ lệ lấp đầy</p>
            <p className="mt-1.5 tabular-nums text-2xl font-extrabold text-[#0194F3]">
              {kpis
                ? `${Number(kpis.occupancy_rate || 0)
                    .toFixed(1)
                    .replace(/\.0$/, '')}%`
                : '—'}
            </p>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#ECF8FF]">
              <div
                className="h-full rounded-full bg-[#0194F3] transition-all"
                style={{
                  width: `${Math.min(
                    100,
                    Math.max(0, Number(kpis?.occupancy_rate || 0))
                  )}%`,
                }}
              />
            </div>
            <p className="mt-1.5 tabular-nums text-xs text-[#687176]">
              {kpis?.room_nights_sold ?? 0}/{kpis?.room_nights_available ?? 0}{' '}
              đêm phòng
            </p>
          </div>

          <div className="px-5 py-4">
            <p className="text-xs font-medium text-[#687176]">
              Giá phòng TB (ADR)
            </p>
            <p className="mt-1.5 whitespace-nowrap tabular-nums text-xl font-extrabold text-[#03121A] sm:text-2xl lg:text-base xl:text-lg 2xl:text-xl">
              {kpis ? formatCurrencyVnd(kpis.adr) : '—'}
            </p>
            <p className="mt-2 text-xs text-[#687176]">
              Doanh thu phòng bình quân mỗi đêm bán
            </p>
          </div>

          <div className="px-5 py-4 sm:border-t sm:border-[#E5E7EB] lg:border-t-0">
            <p className="text-xs font-medium text-[#687176]">
              Doanh thu/phòng (RevPAR)
            </p>
            <p className="mt-1.5 whitespace-nowrap tabular-nums text-xl font-extrabold text-[#03121A] sm:text-2xl lg:text-base xl:text-lg 2xl:text-xl">
              {kpis ? formatCurrencyVnd(kpis.revpar) : '—'}
            </p>
            <p className="mt-2 text-xs text-[#687176]">
              Hiệu suất sinh lời trên tổng quỹ phòng
            </p>
          </div>

          <div className="px-5 py-4 sm:border-t sm:border-[#E5E7EB] lg:border-t-0">
            <p className="text-xs font-medium text-[#687176]">Thực thu kỳ này</p>
            <p className="mt-1.5 whitespace-nowrap tabular-nums text-xl font-extrabold text-[#FF5E1F] sm:text-2xl lg:text-base xl:text-lg 2xl:text-xl">
              {kpis ? formatCurrencyVnd(kpis.period_revenue) : '—'}
            </p>
            <p className="mt-2 tabular-nums text-xs text-[#687176]">
              Tiền phòng: {formatCurrencyVnd(kpis?.period_room_revenue ?? 0)}
            </p>
          </div>
        </div>
      </section>

      {/* 2 Responsive Recharts Panels */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <figure className="rounded-xl border border-[#E5E7EB] bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#03121A]">
                Doanh thu theo tháng
              </h2>
              <p className="text-xs text-[#687176]">
                Thống kê từ các đơn đã thanh toán (VNĐ)
              </p>
            </div>
          </div>
          <figcaption className="visually-hidden">
            Biểu đồ cột doanh thu theo từng tháng tính bằng VNĐ
          </figcaption>

          {monthlyRevenue.length === 0 ? (
            <div className="flex h-[280px] items-center justify-center rounded-xl border border-dashed border-[#E5E7EB] bg-[#F7F9FA] px-4 text-center text-sm text-[#687176]">
              Chưa có đơn thanh toán hoàn tất để hiển thị biểu đồ doanh thu.
            </div>
          ) : (
            <div className="h-[280px] w-full">
              <ResponsiveContainer width="100%" height={280} minWidth={0}>
                <BarChart
                  data={monthlyRevenue}
                  margin={{ top: 10, right: 16, left: 4, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                  <XAxis
                    dataKey="month"
                    tick={{ fill: '#687176', fontSize: 12 }}
                  />
                  <YAxis
                    tickFormatter={formatCompactVnd}
                    tick={{ fill: '#687176', fontSize: 12 }}
                  />
                  <Tooltip
                    formatter={(value) => [
                      formatCurrencyVnd(value),
                      'Doanh thu',
                    ]}
                    contentStyle={{
                      borderRadius: '0.75rem',
                      borderColor: '#E5E7EB',
                      fontSize: '0.8125rem',
                    }}
                  />
                  <Bar
                    dataKey="revenue"
                    name="Doanh thu"
                    fill="#0194F3"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={52}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </figure>

        <figure className="rounded-xl border border-[#E5E7EB] bg-white p-5 shadow-sm">
          <div className="mb-4">
            <h2 className="text-base font-bold text-[#03121A]">
              Tỷ lệ đơn đặt phòng theo trạng thái
            </h2>
            <p className="text-xs text-[#687176]">
              Phân bố tổng số {stats?.total_bookings ?? 0} đơn trong hệ thống
            </p>
          </div>
          <figcaption className="visually-hidden">
            Biểu đồ tròn phân bố đơn đặt phòng theo trạng thái
          </figcaption>

          {pieChartData.length === 0 ? (
            <div className="flex h-[240px] items-center justify-center rounded-xl border border-dashed border-[#E5E7EB] bg-[#F7F9FA] px-4 text-center text-sm text-[#687176]">
              Chưa có đơn đặt phòng nào trong hệ thống.
            </div>
          ) : (
            <div className="h-[220px] w-full">
              <ResponsiveContainer width="100%" height={220} minWidth={0}>
                <PieChart>
                  <Pie
                    data={pieChartData}
                    dataKey="count"
                    nameKey="label"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={86}
                    paddingAngle={3}
                    shape={(props) => (
                      <Sector
                        {...props}
                        fill={props.payload?.fill || props.fill}
                      />
                    )}
                  />
                  <Tooltip
                    formatter={(value, name) => [`${value} đơn`, name]}
                    contentStyle={{
                      borderRadius: '0.75rem',
                      borderColor: '#E5E7EB',
                      fontSize: '0.8125rem',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}

          <ul className="mt-3 flex flex-wrap gap-2 list-none p-0">
            {bookingsByStatus.map((item) => (
              <li
                key={item.status}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#E5E7EB] bg-[#F7F9FA] px-2.5 py-1 text-xs font-medium text-[#03121A]"
              >
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{
                    backgroundColor:
                      STATUS_CHART_COLORS[item.status] || '#687176',
                  }}
                  aria-hidden="true"
                />
                <span>
                  {item.label}:{' '}
                  <strong className="tabular-nums">{item.count}</strong>
                </span>
              </li>
            ))}
          </ul>
        </figure>
      </div>

      {/* Quick Pending Queue + Room Snapshot */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-[#E5E7EB] bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#03121A]">
              Đơn chờ duyệt ({pendingBookings.length})
            </h2>
            <button
              type="button"
              onClick={() => onSelectView('bookings')}
              className="text-xs font-semibold text-[#0194F3] hover:underline"
            >
              Xem tất cả đơn
            </button>
          </div>
          {pendingBookings.length === 0 ? (
            <p className="mt-4 text-sm text-[#687176]">
              Hiện không có đơn nào đang chờ duyệt.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-[#E5E7EB] list-none p-0">
              {pendingBookings.slice(0, 5).map((b) => (
                <li
                  key={b.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div>
                    <p className="text-sm font-semibold text-[#03121A]">
                      #{b.id} — {b.guest_name} (Phòng {b.room_number})
                    </p>
                    <p className="text-xs text-[#687176]">
                      {formatDateVi(b.check_in)} đến {formatDateVi(b.check_out)}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={actionBusyId === b.id}
                    onClick={() => onApproveBooking(b.id)}
                    className="rounded-lg bg-[#0194F3] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#007CE8]"
                  >
                    Duyệt ngay
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-xl border border-[#E5E7EB] bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#03121A]">
              Tình trạng phòng ({rooms.length})
            </h2>
            <button
              type="button"
              onClick={() => onSelectView('rooms')}
              className="text-xs font-semibold text-[#0194F3] hover:underline"
            >
              Quản lý phòng
            </button>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {rooms.map((room) => (
              <div
                key={room.id}
                className="rounded-lg border border-[#E5E7EB] bg-[#F7F9FA] p-2.5"
              >
                <p className="text-xs font-bold text-[#03121A]">
                  Phòng {room.room_number}
                </p>
                <p className="text-[11px] text-[#687176]">
                  {room.room_type_name}
                </p>
                <div className="mt-1.5">
                  <RoomStatusBadge status={room.status} />
                </div>
                {room.active_booking && (
                  <p className="mt-1 truncate text-[11px] font-medium text-indigo-700">
                    Khách: {room.active_booking.guest_name}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      <EmailSettingsCard />
    </div>
  );
}
