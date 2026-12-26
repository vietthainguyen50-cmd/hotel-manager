const { getDb } = require('../../config/db');
const { parseIsoDateUtcMs, getTodayIsoDate } = require('../../utils/dateUtils');
const {
  BOOKING_STATUS_LABELS,
  BOOKING_STATUS_LABEL_MAP,
  PAYMENT_STATUS_LABEL_MAP,
  PAYMENT_METHOD_LABEL_MAP,
  PAYMENT_TX_TYPE_LABEL_MAP,
  BOOKING_DETAIL_SQL,
  addDaysIso,
  buildCsv,
  attachBookingCharges,
} = require('./adminShared');

/**
 * GET /api/admin/stats?from=YYYY-MM-DD&to=YYYY-MM-DD
 */
async function getStats(req, res, next) {
  try {
    const to = req.query.to ? String(req.query.to).trim() : getTodayIsoDate();
    const toMs = parseIsoDateUtcMs(to);
    if (toMs === null) {
      return res.status(400).json({ message: 'Ngày kết thúc (to) không hợp lệ (YYYY-MM-DD).' });
    }
    const from = req.query.from ? String(req.query.from).trim() : addDaysIso(to, -29);
    const fromMs = parseIsoDateUtcMs(from);
    if (fromMs === null) {
      return res.status(400).json({ message: 'Ngày bắt đầu (from) không hợp lệ (YYYY-MM-DD).' });
    }
    if (fromMs > toMs) {
      return res.status(400).json({ message: 'Ngày bắt đầu không được sau ngày kết thúc.' });
    }

    const periodDays = Math.round((toMs - fromMs) / 86400000) + 1;
    const toExclusive = addDaysIso(to, 1);
    const toExclusiveMs = toMs + 86400000;

    const db = await getDb();
    const roomStats = await db.get(`
      SELECT
        COUNT(*) AS total_rooms,
        COALESCE(SUM(CASE WHEN status = 'available' THEN 1 ELSE 0 END), 0) AS available_rooms,
        COALESCE(SUM(CASE WHEN status = 'occupied' THEN 1 ELSE 0 END), 0) AS occupied_rooms,
        COALESCE(SUM(CASE WHEN status = 'maintenance' THEN 1 ELSE 0 END), 0) AS maintenance_rooms
      FROM rooms
    `);

    const bookingStats = await db.get(`
      SELECT
        COUNT(*) AS total_bookings,
        COALESCE(SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END), 0) AS pending_bookings,
        COALESCE(SUM(CASE WHEN status = 'confirmed' THEN 1 ELSE 0 END), 0) AS confirmed_bookings,
        COALESCE(SUM(CASE WHEN status = 'checked_in' THEN 1 ELSE 0 END), 0) AS checked_in_bookings,
        COALESCE(SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END), 0) AS completed_bookings,
        COALESCE(SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END), 0) AS cancelled_bookings,
        COALESCE(SUM(CASE WHEN status = 'no_show' THEN 1 ELSE 0 END), 0) AS no_show_bookings
      FROM bookings
    `);

    const revenueRow = await db.get(`
      SELECT COALESCE(SUM(paid_amount), 0) AS paid_revenue
      FROM payments
    `);

    const monthlyRows = await db.all(`
      SELECT
        strftime('%m/%Y', created_at) AS month,
        strftime('%Y-%m', created_at) AS sort_key,
        COALESCE(SUM(CASE WHEN type = 'refund' THEN -amount ELSE amount END), 0) AS revenue
      FROM payment_transactions
      GROUP BY sort_key, month
      ORDER BY sort_key ASC
    `);

    const statusRows = await db.all(`
      SELECT status, COUNT(*) AS count
      FROM bookings
      GROUP BY status
    `);
    const countByStatus = new Map(statusRows.map((row) => [row.status, Number(row.count)]));

    // Hospitality KPIs trong ky [from, to]
    const periodBookings = await db.all(
      `SELECT
         b.id,
         b.check_in,
         b.check_out,
         b.total_price,
         COALESCE((SELECT SUM(bc.amount) FROM booking_charges bc WHERE bc.booking_id = b.id), 0) AS charges_total
       FROM bookings b
       WHERE b.status IN ('confirmed', 'checked_in', 'completed')
         AND b.check_in < ?
         AND b.check_out > ?`,
      [toExclusive, from]
    );

    let roomNightsSold = 0;
    let periodRoomRevenueRaw = 0;
    for (const b of periodBookings) {
      const bStartMs = parseIsoDateUtcMs(b.check_in);
      const bEndMs = parseIsoDateUtcMs(b.check_out);
      if (bStartMs === null || bEndMs === null || bEndMs <= bStartMs) continue;
      const bookingNights = Math.round((bEndMs - bStartMs) / 86400000);
      const overlapStart = Math.max(bStartMs, fromMs);
      const overlapEnd = Math.min(bEndMs, toExclusiveMs);
      const overlapNights = Math.max(0, Math.round((overlapEnd - overlapStart) / 86400000));
      if (overlapNights <= 0 || bookingNights <= 0) continue;

      const roomTotal = Math.max(0, Number(b.total_price || 0) - Number(b.charges_total || 0));
      roomNightsSold += overlapNights;
      periodRoomRevenueRaw += roomTotal * (overlapNights / bookingNights);
    }

    const periodRoomRevenue = Math.round(periodRoomRevenueRaw);
    const totalRooms = Number(roomStats.total_rooms || 0);
    const roomNightsAvailable = totalRooms * periodDays;

    const periodRevRow = await db.get(
      `SELECT COALESCE(SUM(CASE WHEN type = 'refund' THEN -amount ELSE amount END), 0) AS period_revenue
       FROM payment_transactions
       WHERE date(created_at) >= ? AND date(created_at) <= ?`,
      [from, to]
    );

    const occupancyRate =
      roomNightsAvailable > 0
        ? Math.round((roomNightsSold / roomNightsAvailable) * 1000) / 10
        : 0;
    const adr = roomNightsSold > 0 ? Math.round(periodRoomRevenue / roomNightsSold) : 0;
    const revpar =
      roomNightsAvailable > 0 ? Math.round(periodRoomRevenue / roomNightsAvailable) : 0;

    const summary = {
      ...roomStats,
      ...bookingStats,
      paid_revenue: Number(revenueRow.paid_revenue || 0),
    };

    const monthlyRevenue = monthlyRows.map((row) => ({
      month: row.month,
      revenue: Number(row.revenue || 0),
    }));

    const bookingsByStatus = BOOKING_STATUS_LABELS.map((item) => ({
      status: item.status,
      label: item.label,
      count: countByStatus.get(item.status) || 0,
    }));

    const kpis = {
      from,
      to,
      period_days: periodDays,
      room_nights_available: roomNightsAvailable,
      room_nights_sold: roomNightsSold,
      period_room_revenue: periodRoomRevenue,
      period_revenue: Number(periodRevRow.period_revenue || 0),
      occupancy_rate: occupancyRate,
      adr,
      revpar,
    };

    return res.json({
      summary,
      monthlyRevenue,
      bookingsByStatus,
      kpis,
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * GET /api/admin/reports/export?type=bookings|revenue|guests&from=...&to=...
 */
async function exportReportCsv(req, res, next) {
  try {
    const type = String(req.query.type || '').trim();
    if (!['bookings', 'revenue', 'guests'].includes(type)) {
      return res.status(400).json({
        message: 'Loại báo cáo không hợp lệ. Chỉ hỗ trợ: bookings, revenue, guests.',
      });
    }

    const from = req.query.from ? String(req.query.from).trim() : '';
    const to = req.query.to ? String(req.query.to).trim() : '';

    const fromMs = from ? parseIsoDateUtcMs(from) : null;
    const toMs = to ? parseIsoDateUtcMs(to) : null;
    if (from && fromMs === null) {
      return res.status(400).json({ message: 'Ngày bắt đầu (from) không hợp lệ (YYYY-MM-DD).' });
    }
    if (to && toMs === null) {
      return res.status(400).json({ message: 'Ngày kết thúc (to) không hợp lệ (YYYY-MM-DD).' });
    }
    if (fromMs !== null && toMs !== null && fromMs > toMs) {
      return res.status(400).json({ message: 'Ngày bắt đầu không được sau ngày kết thúc.' });
    }

    const toExclusive = to ? addDaysIso(to, 1) : '';
    const db = await getDb();
    let csvContent = '';

    if (type === 'bookings') {
      const conditions = [];
      const params = [];
      if (from) {
        conditions.push('b.check_out > ?');
        params.push(from);
      }
      if (toExclusive) {
        conditions.push('b.check_in < ?');
        params.push(toExclusive);
      }
      const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
      const rawRows = await db.all(
        `${BOOKING_DETAIL_SQL}
         ${whereClause}
         ORDER BY b.created_at DESC, b.id DESC`,
        params
      );
      const bookings = await attachBookingCharges(db, rawRows);

      const headers = [
        'Mã đơn',
        'Nguồn',
        'Khách',
        'SĐT',
        'CCCD',
        'Phòng',
        'Nhận',
        'Trả',
        'Tiền phòng',
        'Phụ thu',
        'Tổng',
        'Đã thu',
        'Còn lại',
        'Trạng thái đơn',
        'Trạng thái TT',
      ];
      const rows = bookings.map((b) => [
        b.id,
        b.booking_source === 'walk_in' ? 'Tại quầy' : 'Trực tuyến',
        b.guest_name || '',
        b.guest_phone || '',
        b.guest_id_number || '',
        b.room_number || '',
        b.check_in || '',
        b.check_out || '',
        b.room_total,
        b.charges_total,
        Number(b.total_price || 0),
        b.paid_amount,
        b.remaining_amount,
        BOOKING_STATUS_LABEL_MAP[b.status] || b.status,
        PAYMENT_STATUS_LABEL_MAP[b.payment_status] || b.payment_status || '',
      ]);
      csvContent = buildCsv(headers, rows);
    } else if (type === 'revenue') {
      const conditions = [];
      const params = [];
      if (from) {
        conditions.push('date(pt.created_at) >= ?');
        params.push(from);
      }
      if (to) {
        conditions.push('date(pt.created_at) <= ?');
        params.push(to);
      }
      const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
      const txRows = await db.all(
        `SELECT
           pt.id,
           pt.booking_id,
           pt.type,
           pt.method,
           pt.amount,
           pt.note,
           pt.created_at,
           u.full_name AS guest_name,
           r.room_number
         FROM payment_transactions pt
         JOIN bookings b ON pt.booking_id = b.id
         JOIN users u ON b.user_id = u.id
         JOIN rooms r ON b.room_id = r.id
         ${whereClause}
         ORDER BY pt.created_at DESC, pt.id DESC`,
        params
      );

      const headers = [
        'Mã GD',
        'Mã đơn',
        'Khách',
        'Phòng',
        'Loại GD',
        'Phương thức',
        'Số tiền',
        'Ghi chú',
        'Thời gian',
      ];
      const rows = txRows.map((tx) => [
        tx.id,
        tx.booking_id,
        tx.guest_name || '',
        tx.room_number || '',
        PAYMENT_TX_TYPE_LABEL_MAP[tx.type] || tx.type,
        PAYMENT_METHOD_LABEL_MAP[tx.method] || tx.method,
        tx.type === 'refund' ? -Number(tx.amount || 0) : Number(tx.amount || 0),
        tx.note || '',
        tx.created_at || '',
      ]);
      csvContent = buildCsv(headers, rows);
    } else {
      const conditions = [];
      const params = [];
      if (from) {
        conditions.push('b.check_out > ?');
        params.push(from);
      }
      if (toExclusive) {
        conditions.push('b.check_in < ?');
        params.push(toExclusive);
      }
      const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
      const guestRows = await db.all(
        `SELECT
           b.id,
           u.full_name AS guest_name,
           b.guest_id_number,
           u.phone AS guest_phone,
           u.email AS guest_email,
           r.room_number,
           b.check_in,
           b.check_out,
           b.status,
           b.guest_note
         FROM bookings b
         JOIN users u ON b.user_id = u.id
         JOIN rooms r ON b.room_id = r.id
         ${whereClause}
         ORDER BY b.check_in DESC, b.id DESC`,
        params
      );

      const headers = [
        'Mã đơn',
        'Họ tên',
        'CCCD/Hộ chiếu',
        'SĐT',
        'Email',
        'Phòng',
        'Nhận phòng',
        'Trả phòng',
        'Trạng thái',
        'Ghi chú',
      ];
      const rows = guestRows.map((g) => [
        g.id,
        g.guest_name || '',
        g.guest_id_number || '',
        g.guest_phone || '',
        g.guest_email || '',
        g.room_number || '',
        g.check_in || '',
        g.check_out || '',
        BOOKING_STATUS_LABEL_MAP[g.status] || g.status,
        g.guest_note || '',
      ]);
      csvContent = buildCsv(headers, rows);
    }

    const suffix = from && to ? `${from}_to_${to}` : getTodayIsoDate();
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="aurora-${type}-${suffix}.csv"`);
    return res.status(200).send(csvContent);
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  getStats,
  exportReportCsv,
};
