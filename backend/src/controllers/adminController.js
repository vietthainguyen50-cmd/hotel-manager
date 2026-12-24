const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { getDb, withTransaction } = require('../config/db');
const {
  calculateNights,
  parseIsoDateUtcMs,
  getTodayIsoDate,
} = require('../utils/dateUtils');

const BOOKING_STATUS_LABELS = [
  { status: 'pending', label: 'Chờ duyệt' },
  { status: 'confirmed', label: 'Đã xác nhận' },
  { status: 'checked_in', label: 'Đang ở' },
  { status: 'completed', label: 'Hoàn thành' },
  { status: 'cancelled', label: 'Đã hủy' },
  { status: 'no_show', label: 'Không đến' },
];

const BOOKING_STATUS_LABEL_MAP = Object.fromEntries(
  BOOKING_STATUS_LABELS.map((item) => [item.status, item.label])
);

const PAYMENT_STATUS_LABEL_MAP = {
  unpaid: 'Chưa thanh toán',
  partial: 'Đã đặt cọc',
  paid: 'Đã thanh toán',
  refunded: 'Đã hoàn tiền',
};

const PAYMENT_METHOD_LABEL_MAP = {
  cash: 'Tiền mặt',
  transfer: 'Chuyển khoản',
  card: 'Thẻ',
};

const PAYMENT_TX_TYPE_LABEL_MAP = {
  deposit: 'Đặt cọc',
  payment: 'Thanh toán',
  refund: 'Hoàn tiền',
};

const ALLOWED_TRANSITIONS = {
  pending: ['confirmed', 'checked_in', 'cancelled', 'no_show'],
  confirmed: ['checked_in', 'cancelled', 'no_show'],
  checked_in: ['completed'],
  completed: [],
  cancelled: [],
  no_show: [],
};

const VALID_ROOM_STATUSES = ['available', 'occupied', 'maintenance'];
const VALID_USER_ROLES = ['guest', 'staff', 'admin'];
const VALID_CHARGE_CATEGORIES = ['service', 'minibar', 'laundry', 'food', 'surcharge', 'other'];
const VALID_PAYMENT_METHODS = ['cash', 'transfer', 'card'];
const VALID_PAYMENT_TX_TYPES = ['deposit', 'payment', 'refund'];
const USER_SAFE_COLUMNS = 'id, full_name, email, phone, role, is_active, created_at';

const BOOKING_DETAIL_SQL = `
  SELECT
    b.*,
    u.full_name AS guest_name,
    u.email AS guest_email,
    u.phone AS guest_phone,
    r.room_number,
    r.floor,
    r.status AS room_status,
    rt.name AS room_type_name,
    rt.base_price,
    p.id AS payment_id,
    p.method AS payment_method,
    p.status AS payment_status,
    p.paid_amount,
    p.refunded_amount,
    p.paid_at
  FROM bookings b
  JOIN users u ON b.user_id = u.id
  JOIN rooms r ON b.room_id = r.id
  JOIN room_types rt ON r.room_type_id = rt.id
  LEFT JOIN payments p ON p.booking_id = b.id
`;

function addDaysIso(isoDate, deltaDays) {
  const ms = parseIsoDateUtcMs(isoDate);
  if (ms === null) return null;
  const d = new Date(ms + deltaDays * 86400000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function csvCell(value) {
  if (value === null || value === undefined) return '';
  let str = String(value);
  if (/^[=@\t\r]/.test(str) || (/^[+-]/.test(str) && !/^[+-]?\d+(\.\d+)?$/.test(str))) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function buildCsv(headers, rows) {
  const lines = [headers.map(csvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(csvCell).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

async function syncBookingPaymentSummary(db, bookingId) {
  const booking = await db.get('SELECT id, total_price FROM bookings WHERE id = ?', [bookingId]);
  if (!booking) return null;

  const txRow = await db.get(
    `SELECT
       COALESCE(SUM(CASE WHEN type IN ('deposit', 'payment') THEN amount ELSE 0 END), 0) AS total_paid,
       COALESCE(SUM(CASE WHEN type = 'refund' THEN amount ELSE 0 END), 0) AS total_refunded
     FROM payment_transactions
     WHERE booking_id = ?`,
    [bookingId]
  );

  const totalPrice = Number(booking.total_price || 0);
  const totalPaid = Number(txRow.total_paid || 0);
  const totalRefunded = Number(txRow.total_refunded || 0);
  const netPaid = Math.max(0, totalPaid - totalRefunded);

  let nextStatus = 'unpaid';
  if (totalRefunded > 0 && netPaid === 0) {
    nextStatus = 'refunded';
  } else if (netPaid >= totalPrice && totalPrice > 0) {
    nextStatus = 'paid';
  } else if (netPaid > 0) {
    nextStatus = 'partial';
  }

  const existingPayment = await db.get('SELECT id FROM payments WHERE booking_id = ?', [
    bookingId,
  ]);
  if (!existingPayment) {
    await db.run(
      `INSERT INTO payments (booking_id, amount, method, status, paid_amount, refunded_amount, paid_at)
       VALUES (?, ?, 'cash', ?, ?, ?, CASE WHEN ? = 'paid' THEN CURRENT_TIMESTAMP ELSE NULL END)`,
      [bookingId, totalPrice, nextStatus, netPaid, totalRefunded, nextStatus]
    );
  } else {
    await db.run(
      `UPDATE payments
       SET amount = ?,
           paid_amount = ?,
           refunded_amount = ?,
           status = ?,
           paid_at = CASE WHEN ? = 'paid' THEN COALESCE(paid_at, CURRENT_TIMESTAMP) ELSE NULL END
       WHERE booking_id = ?`,
      [totalPrice, netPaid, totalRefunded, nextStatus, nextStatus, bookingId]
    );
  }

  return {
    total_price: totalPrice,
    paid_amount: netPaid,
    refunded_amount: totalRefunded,
    remaining_amount: Math.max(0, totalPrice - netPaid),
    status: nextStatus,
  };
}

async function attachBookingCharges(db, bookings) {
  if (!Array.isArray(bookings) || bookings.length === 0) {
    return bookings || [];
  }

  const bookingIds = [...new Set(bookings.map((b) => b.id).filter(Boolean))];
  const chargesByBooking = new Map();

  if (bookingIds.length > 0) {
    const placeholders = bookingIds.map(() => '?').join(', ');
    const chargeRows = await db.all(
      `SELECT * FROM booking_charges WHERE booking_id IN (${placeholders}) ORDER BY id ASC`,
      bookingIds
    );

    for (const charge of chargeRows) {
      const list = chargesByBooking.get(charge.booking_id) || [];
      list.push(charge);
      chargesByBooking.set(charge.booking_id, list);
    }
  }

  return bookings.map((b) => {
    const charges = chargesByBooking.get(b.id) || [];
    const chargesTotal = charges.reduce((sum, c) => sum + Number(c.amount || 0), 0);
    const totalPrice = Number(b.total_price || 0);
    const roomTotal = Math.max(0, totalPrice - chargesTotal);
    const paidAmount = Number(b.paid_amount || 0);
    const refundedAmount = Number(b.refunded_amount || 0);
    const remainingAmount = Math.max(0, totalPrice - paidAmount);
    return {
      ...b,
      charges,
      charges_total: chargesTotal,
      room_total: roomTotal,
      paid_amount: paidAmount,
      refunded_amount: refundedAmount,
      remaining_amount: remainingAmount,
    };
  });
}

async function getBookingDetailWithCharges(db, bookingId) {
  const booking = await db.get(`${BOOKING_DETAIL_SQL} WHERE b.id = ?`, [bookingId]);
  if (!booking) return null;
  const [enriched] = await attachBookingCharges(db, [booking]);
  return enriched;
}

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

/**
 * GET /api/admin/bookings
 */
async function listAllBookings(req, res, next) {
  try {
    const { status } = req.query;
    const db = await getDb();

    const params = [];
    let whereClause = '';
    if (status && status !== 'all') {
      whereClause = 'WHERE b.status = ?';
      params.push(String(status));
    }

    const bookings = await db.all(
      `${BOOKING_DETAIL_SQL}
       ${whereClause}
       ORDER BY b.created_at DESC, b.id DESC`,
      params
    );

    const enrichedBookings = await attachBookingCharges(db, bookings);

    return res.json({ bookings: enrichedBookings });
  } catch (error) {
    return next(error);
  }
}

/**
 * POST /api/admin/bookings/walk-in
 * Tao don dat phong truc tiep tai quay (Walk-in) & tuy chon Check-in ngay.
 */
async function createWalkInBooking(req, res, next) {
  try {
    const guestName = String(req.body.guest_name || '').trim();
    const guestPhone = String(req.body.guest_phone || '').trim();
    const guestEmail = String(req.body.guest_email || '').trim().toLowerCase();
    const guestIdNumber = String(req.body.guest_id_number || '').trim();
    const guestNote =
      req.body.guest_note !== undefined && req.body.guest_note !== null
        ? String(req.body.guest_note).trim()
        : '';
    const roomId = Number(req.body.room_id);
    const checkIn = String(req.body.check_in || '').trim();
    const checkOut = String(req.body.check_out || '').trim();
    const guestsCount = Number(req.body.guests_count);
    const paymentMethod = String(req.body.payment_method || 'cash').trim();
    const rawInitialPayment = req.body.initial_payment_amount;
    const initialPaymentAmount =
      rawInitialPayment === undefined || rawInitialPayment === null || rawInitialPayment === ''
        ? 0
        : Number(rawInitialPayment);
    const checkInNow =
      req.body.check_in_now === true ||
      req.body.check_in_now === 1 ||
      req.body.check_in_now === 'true';

    if (!guestName) {
      return res.status(400).json({ message: 'Vui lòng nhập họ tên khách lưu trú.' });
    }
    if (!guestPhone) {
      return res.status(400).json({ message: 'Vui lòng nhập số điện thoại khách lưu trú.' });
    }
    if (!guestIdNumber) {
      return res.status(400).json({ message: 'Vui lòng nhập số CCCD / Hộ chiếu.' });
    }
    if (guestEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guestEmail)) {
      return res.status(400).json({ message: 'Địa chỉ email không hợp lệ.' });
    }
    if (!Number.isInteger(roomId) || roomId < 1) {
      return res.status(400).json({ message: 'Vui lòng chọn phòng hợp lệ.' });
    }
    if (parseIsoDateUtcMs(checkIn) === null || parseIsoDateUtcMs(checkOut) === null) {
      return res.status(400).json({
        message: 'Định dạng ngày nhận phòng hoặc ngày trả phòng không hợp lệ (YYYY-MM-DD).',
      });
    }

    const nights = calculateNights(checkIn, checkOut);
    if (nights === null || nights < 1) {
      return res.status(400).json({
        message: 'Ngày trả phòng phải sau ngày nhận phòng ít nhất 1 đêm.',
      });
    }
    if (!Number.isInteger(guestsCount) || guestsCount < 1) {
      return res.status(400).json({
        message: 'Số lượng khách phải là số nguyên từ 1 trở lên.',
      });
    }
    if (!VALID_PAYMENT_METHODS.includes(paymentMethod)) {
      return res.status(400).json({ message: 'Phương thức thanh toán không hợp lệ.' });
    }
    if (!Number.isFinite(initialPaymentAmount) || initialPaymentAmount < 0) {
      return res.status(400).json({
        message: 'Số tiền thu trước phải là số không âm hợp lệ.',
      });
    }

    const createdBooking = await withTransaction(async (db) => {
      const room = await db.get(
        `SELECT r.id, r.room_number, r.status, rt.base_price, rt.capacity, rt.name AS room_type_name
         FROM rooms r
         JOIN room_types rt ON r.room_type_id = rt.id
         WHERE r.id = ?`,
        [roomId]
      );
      if (!room) {
        const err = new Error('Không tìm thấy phòng được chọn.');
        err.statusCode = 404;
        throw err;
      }
      if (room.status === 'maintenance') {
        const err = new Error(`Phòng ${room.room_number} đang bảo trì, không thể đặt.`);
        err.statusCode = 409;
        throw err;
      }
      if (guestsCount > Number(room.capacity)) {
        const err = new Error(
          `Phòng ${room.room_number} (${room.room_type_name}) chỉ chứa tối đa ${room.capacity} khách.`
        );
        err.statusCode = 400;
        throw err;
      }

      if (checkInNow) {
        const activeConflict = await db.get(
          `SELECT id FROM bookings WHERE room_id = ? AND status = 'checked_in' LIMIT 1`,
          [roomId]
        );
        if (activeConflict) {
          const err = new Error(
            `Phòng ${room.room_number} đang có khách lưu trú (đơn #${activeConflict.id}). Không thể Check-in ngay.`
          );
          err.statusCode = 409;
          throw err;
        }
      }

      const overlapConflict = await db.get(
        `SELECT id FROM bookings
         WHERE room_id = ?
           AND status NOT IN ('cancelled', 'completed', 'no_show')
           AND ? < check_out
           AND ? > check_in
         LIMIT 1`,
        [roomId, checkIn, checkOut]
      );
      if (overlapConflict) {
        const err = new Error(
          `Phòng ${room.room_number} đã có lịch đặt trùng (đơn #${overlapConflict.id}) trong khoảng thời gian đã chọn.`
        );
        err.statusCode = 409;
        throw err;
      }

      const totalPrice = nights * Number(room.base_price);
      if (initialPaymentAmount > totalPrice) {
        const err = new Error(
          'Số tiền thu trước không được vượt quá tổng tiền phòng của đơn đặt.'
        );
        err.statusCode = 400;
        throw err;
      }

      let user = null;
      if (guestEmail) {
        user = await db.get('SELECT id FROM users WHERE LOWER(email) = ? LIMIT 1', [guestEmail]);
      }
      if (!user) {
        user = await db.get('SELECT id FROM users WHERE phone = ? LIMIT 1', [guestPhone]);
      }

      let userId;
      if (user) {
        userId = user.id;
      } else {
        const generatedEmail =
          guestEmail || `walkin-${Date.now()}-${Math.floor(Math.random() * 1000)}@guest.local`;
        const randomHash = await bcrypt.hash(crypto.randomBytes(16).toString('hex'), 10);
        const userResult = await db.run(
          `INSERT INTO users (full_name, email, password_hash, phone, role, is_active)
           VALUES (?, ?, ?, ?, 'guest', 1)`,
          [guestName, generatedEmail, randomHash, guestPhone]
        );
        userId = userResult.lastID;
      }

      const bookingStatus = checkInNow ? 'checked_in' : 'confirmed';
      const bookingResult = await db.run(
        `INSERT INTO bookings
           (user_id, room_id, check_in, check_out, guests_count, total_price, status, guest_id_number, guest_note, booking_source)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'walk_in')`,
        [
          userId,
          roomId,
          checkIn,
          checkOut,
          guestsCount,
          totalPrice,
          bookingStatus,
          guestIdNumber,
          guestNote || null,
        ]
      );
      const bookingId = bookingResult.lastID;

      await db.run(
        `INSERT INTO payments (booking_id, amount, method, status, paid_amount, refunded_amount)
         VALUES (?, ?, ?, 'unpaid', 0, 0)`,
        [bookingId, totalPrice, paymentMethod]
      );

      if (initialPaymentAmount > 0) {
        const txType = initialPaymentAmount >= totalPrice ? 'payment' : 'deposit';
        const txNote =
          txType === 'payment'
            ? 'Thanh toán đủ tại quầy khi tạo đơn'
            : 'Đặt cọc tại quầy khi tạo đơn';
        await db.run(
          `INSERT INTO payment_transactions (booking_id, type, amount, method, note, created_by)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [bookingId, txType, initialPaymentAmount, paymentMethod, txNote, req.user.id]
        );
        await syncBookingPaymentSummary(db, bookingId);
      }

      if (checkInNow) {
        await db.run("UPDATE rooms SET status = 'occupied' WHERE id = ?", [roomId]);
      }

      return getBookingDetailWithCharges(db, bookingId);
    });

    return res.status(201).json({
      message: checkInNow
        ? 'Đã tạo đơn tại quầy và Check-in thành công.'
        : 'Đã tạo đơn đặt phòng tại quầy thành công.',
      booking: createdBooking,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ message: error.message });
    }
    return next(error);
  }
}

/**
 * PATCH /api/admin/bookings/:id/status
 * Cap nhat trang thai don & tu dong dong bo trang thai phong + thanh toan.
 */
async function updateBookingStatus(req, res, next) {
  try {
    const bookingId = Number(req.params.id);
    const nextStatus = String(req.body.status || '').trim();
    const hasGuestIdNumber = req.body.guest_id_number !== undefined;
    const hasGuestNote = req.body.guest_note !== undefined;
    const guestIdNumberVal =
      req.body.guest_id_number === null ? null : String(req.body.guest_id_number || '').trim() || null;
    const guestNoteVal =
      req.body.guest_note === null ? null : String(req.body.guest_note || '').trim() || null;

    if (!Number.isInteger(bookingId) || bookingId < 1) {
      return res.status(400).json({ message: 'Mã đơn đặt phòng không hợp lệ.' });
    }

    if (!['confirmed', 'checked_in', 'completed', 'cancelled', 'no_show'].includes(nextStatus)) {
      return res.status(400).json({ message: 'Trạng thái cập nhật không hợp lệ.' });
    }

    const updatedBooking = await withTransaction(async (db) => {
      const booking = await db.get('SELECT * FROM bookings WHERE id = ?', [bookingId]);
      if (!booking) {
        const err = new Error('Không tìm thấy đơn đặt phòng.');
        err.statusCode = 404;
        throw err;
      }

      const allowed = ALLOWED_TRANSITIONS[booking.status] || [];
      if (!allowed.includes(nextStatus)) {
        const err = new Error(
          `Không thể chuyển đơn từ trạng thái "${booking.status}" sang "${nextStatus}".`
        );
        err.statusCode = 400;
        throw err;
      }

      if (nextStatus === 'checked_in') {
        const room = await db.get(
          'SELECT id, room_number, status FROM rooms WHERE id = ?',
          [booking.room_id]
        );
        if (!room) {
          const err = new Error('Không tìm thấy phòng của đơn đặt phòng.');
          err.statusCode = 404;
          throw err;
        }
        if (room.status === 'maintenance') {
          const err = new Error(
            `Phòng ${room.room_number} đang bảo trì, không thể thực hiện Check-in.`
          );
          err.statusCode = 409;
          throw err;
        }

        const activeConflict = await db.get(
          `SELECT id FROM bookings
           WHERE room_id = ? AND id != ? AND status = 'checked_in'
           LIMIT 1`,
          [booking.room_id, bookingId]
        );
        if (activeConflict) {
          const err = new Error(
            `Phòng ${room.room_number} đang có khách lưu trú (đơn #${activeConflict.id}). Vui lòng Check-out trước khi Check-in đơn mới.`
          );
          err.statusCode = 409;
          throw err;
        }
      }

      const updateCols = ['status = ?'];
      const updateVals = [nextStatus];
      if (hasGuestIdNumber) {
        updateCols.push('guest_id_number = ?');
        updateVals.push(guestIdNumberVal);
      }
      if (hasGuestNote) {
        updateCols.push('guest_note = ?');
        updateVals.push(guestNoteVal);
      }
      updateVals.push(bookingId);
      await db.run(`UPDATE bookings SET ${updateCols.join(', ')} WHERE id = ?`, updateVals);

      // Dong bo trang thai phong & ban ghi thanh toan
      if (nextStatus === 'checked_in') {
        await db.run("UPDATE rooms SET status = 'occupied' WHERE id = ?", [
          booking.room_id,
        ]);
      } else if (nextStatus === 'completed') {
        const otherCheckedIn = await db.get(
          `SELECT id FROM bookings
           WHERE room_id = ? AND id != ? AND status = 'checked_in'
           LIMIT 1`,
          [booking.room_id, bookingId]
        );
        if (!otherCheckedIn) {
          await db.run(
            "UPDATE rooms SET status = 'available' WHERE id = ? AND status != 'maintenance'",
            [booking.room_id]
          );
        }

        const payment = await db.get('SELECT method FROM payments WHERE booking_id = ?', [
          bookingId,
        ]);
        const txAgg = await db.get(
          `SELECT
             COALESCE(SUM(CASE WHEN type IN ('deposit', 'payment') THEN amount ELSE 0 END), 0) AS total_paid,
             COALESCE(SUM(CASE WHEN type = 'refund' THEN amount ELSE 0 END), 0) AS total_refunded
           FROM payment_transactions
           WHERE booking_id = ?`,
          [bookingId]
        );
        const netPaid = Math.max(
          0,
          Number(txAgg.total_paid || 0) - Number(txAgg.total_refunded || 0)
        );
        const remaining = Math.max(0, Number(booking.total_price || 0) - netPaid);
        if (remaining > 0) {
          await db.run(
            `INSERT INTO payment_transactions (booking_id, type, amount, method, note, created_by)
             VALUES (?, 'payment', ?, ?, 'Tất toán khi Check-out', ?)`,
            [bookingId, remaining, (payment && payment.method) || 'cash', req.user.id]
          );
        }
        await syncBookingPaymentSummary(db, bookingId);
      } else if (nextStatus === 'cancelled' || nextStatus === 'no_show') {
        const otherCheckedIn = await db.get(
          `SELECT id FROM bookings
           WHERE room_id = ? AND id != ? AND status = 'checked_in'
           LIMIT 1`,
          [booking.room_id, bookingId]
        );
        if (!otherCheckedIn) {
          await db.run(
            "UPDATE rooms SET status = 'available' WHERE id = ? AND status = 'occupied'",
            [booking.room_id]
          );
        }
      }

      return getBookingDetailWithCharges(db, bookingId);
    });

    return res.json({
      message: 'Cập nhật trạng thái đơn đặt phòng thành công.',
      booking: updatedBooking,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ message: error.message });
    }
    return next(error);
  }
}

/**
 * GET /api/admin/bookings/:id/payments
 */
async function listBookingPayments(req, res, next) {
  try {
    const bookingId = Number(req.params.id);
    if (!Number.isInteger(bookingId) || bookingId < 1) {
      return res.status(400).json({ message: 'Mã đơn đặt phòng không hợp lệ.' });
    }

    const db = await getDb();
    const booking = await db.get(
      `SELECT b.id, b.total_price, p.paid_amount, p.refunded_amount, p.status AS payment_status
       FROM bookings b
       LEFT JOIN payments p ON p.booking_id = b.id
       WHERE b.id = ?`,
      [bookingId]
    );
    if (!booking) {
      return res.status(404).json({ message: 'Không tìm thấy đơn đặt phòng.' });
    }

    const transactions = await db.all(
      `SELECT pt.*, u.full_name AS created_by_name
       FROM payment_transactions pt
       LEFT JOIN users u ON pt.created_by = u.id
       WHERE pt.booking_id = ?
       ORDER BY pt.created_at DESC, pt.id DESC`,
      [bookingId]
    );

    const totalPrice = Number(booking.total_price || 0);
    const paidAmount = Number(booking.paid_amount || 0);
    const refundedAmount = Number(booking.refunded_amount || 0);
    const remainingAmount = Math.max(0, totalPrice - paidAmount);

    return res.json({
      transactions,
      total_price: totalPrice,
      paid_amount: paidAmount,
      refunded_amount: refundedAmount,
      remaining_amount: remainingAmount,
      payment_status: booking.payment_status || 'unpaid',
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * POST /api/admin/bookings/:id/payments
 */
async function recordBookingPayment(req, res, next) {
  try {
    const bookingId = Number(req.params.id);
    const type = String(req.body.type || '').trim();
    const rawAmount = req.body.amount;
    const amount =
      rawAmount === undefined || rawAmount === null || rawAmount === '' ? NaN : Number(rawAmount);
    const hasMethod = req.body.method !== undefined && req.body.method !== null && req.body.method !== '';
    const requestedMethod = hasMethod ? String(req.body.method).trim() : '';
    const note =
      req.body.note !== undefined && req.body.note !== null ? String(req.body.note).trim() : '';

    if (!Number.isInteger(bookingId) || bookingId < 1) {
      return res.status(400).json({ message: 'Mã đơn đặt phòng không hợp lệ.' });
    }
    if (!VALID_PAYMENT_TX_TYPES.includes(type)) {
      return res.status(400).json({ message: 'Loại giao dịch không hợp lệ.' });
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ message: 'Số tiền giao dịch phải lớn hơn 0.' });
    }
    if (hasMethod && !VALID_PAYMENT_METHODS.includes(requestedMethod)) {
      return res.status(400).json({ message: 'Phương thức thanh toán không hợp lệ.' });
    }

    const result = await withTransaction(async (db) => {
      const booking = await db.get('SELECT * FROM bookings WHERE id = ?', [bookingId]);
      if (!booking) {
        const err = new Error('Không tìm thấy đơn đặt phòng.');
        err.statusCode = 404;
        throw err;
      }

      const payment = await db.get('SELECT method FROM payments WHERE booking_id = ?', [bookingId]);
      const method = hasMethod ? requestedMethod : (payment && payment.method) || 'cash';

      const txAgg = await db.get(
        `SELECT
           COALESCE(SUM(CASE WHEN type IN ('deposit', 'payment') THEN amount ELSE 0 END), 0) AS total_paid,
           COALESCE(SUM(CASE WHEN type = 'refund' THEN amount ELSE 0 END), 0) AS total_refunded
         FROM payment_transactions
         WHERE booking_id = ?`,
        [bookingId]
      );
      const currentPaid = Math.max(
        0,
        Number(txAgg.total_paid || 0) - Number(txAgg.total_refunded || 0)
      );
      const totalPrice = Number(booking.total_price || 0);
      const remainingAmount = Math.max(0, totalPrice - currentPaid);

      if (type === 'deposit' || type === 'payment') {
        if (['cancelled', 'no_show'].includes(booking.status)) {
          const err = new Error('Không thể ghi nhận thu tiền cho đơn đã hủy hoặc khách không đến.');
          err.statusCode = 400;
          throw err;
        }
        if (amount > remainingAmount) {
          const err = new Error('Số tiền thu vượt quá số dư còn lại của đơn đặt phòng.');
          err.statusCode = 400;
          throw err;
        }
      } else if (type === 'refund') {
        if (amount > currentPaid) {
          const err = new Error('Số tiền hoàn vượt quá số tiền đã thu của đơn đặt phòng.');
          err.statusCode = 400;
          throw err;
        }
      }

      const insertResult = await db.run(
        `INSERT INTO payment_transactions (booking_id, type, amount, method, note, created_by)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [bookingId, type, amount, method, note || null, req.user.id]
      );

      if (type !== 'refund' && payment) {
        await db.run('UPDATE payments SET method = ? WHERE booking_id = ?', [method, bookingId]);
      }

      await syncBookingPaymentSummary(db, bookingId);

      const transaction = await db.get(
        `SELECT pt.*, u.full_name AS created_by_name
         FROM payment_transactions pt
         LEFT JOIN users u ON pt.created_by = u.id
         WHERE pt.id = ?`,
        [insertResult.lastID]
      );
      const transactions = await db.all(
        `SELECT pt.*, u.full_name AS created_by_name
         FROM payment_transactions pt
         LEFT JOIN users u ON pt.created_by = u.id
         WHERE pt.booking_id = ?
         ORDER BY pt.created_at DESC, pt.id DESC`,
        [bookingId]
      );
      const updatedBooking = await getBookingDetailWithCharges(db, bookingId);

      return { transaction, transactions, booking: updatedBooking };
    });

    const msgMap = {
      deposit: 'Đã ghi nhận khoản đặt cọc thành công.',
      payment: 'Đã ghi nhận thanh toán thành công.',
      refund: 'Đã ghi nhận hoàn tiền thành công.',
    };

    return res.status(201).json({
      message: msgMap[type],
      transaction: result.transaction,
      transactions: result.transactions,
      booking: result.booking,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ message: error.message });
    }
    return next(error);
  }
}

/**
 * PATCH /api/admin/bookings/:id/payment
 */
async function updateBookingPayment(req, res, next) {
  try {
    const bookingId = Number(req.params.id);
    const nextPaymentStatus = String(req.body.status || 'paid').trim();

    if (!Number.isInteger(bookingId) || bookingId < 1) {
      return res.status(400).json({ message: 'Mã đơn đặt phòng không hợp lệ.' });
    }
    if (!['paid', 'unpaid'].includes(nextPaymentStatus)) {
      return res.status(400).json({ message: 'Trạng thái thanh toán không hợp lệ.' });
    }

    const updatedBooking = await withTransaction(async (db) => {
      const booking = await db.get('SELECT * FROM bookings WHERE id = ?', [bookingId]);
      if (!booking) {
        const err = new Error('Không tìm thấy đơn đặt phòng.');
        err.statusCode = 404;
        throw err;
      }
      if (['cancelled', 'no_show'].includes(booking.status) && nextPaymentStatus === 'paid') {
        const err = new Error('Không thể xác nhận thanh toán cho đơn đã hủy hoặc khách không đến.');
        err.statusCode = 400;
        throw err;
      }

      if (nextPaymentStatus === 'paid') {
        const payment = await db.get('SELECT method FROM payments WHERE booking_id = ?', [
          bookingId,
        ]);
        const txAgg = await db.get(
          `SELECT
             COALESCE(SUM(CASE WHEN type IN ('deposit', 'payment') THEN amount ELSE 0 END), 0) AS total_paid,
             COALESCE(SUM(CASE WHEN type = 'refund' THEN amount ELSE 0 END), 0) AS total_refunded
           FROM payment_transactions
           WHERE booking_id = ?`,
          [bookingId]
        );
        const netPaid = Math.max(
          0,
          Number(txAgg.total_paid || 0) - Number(txAgg.total_refunded || 0)
        );
        const remaining = Math.max(0, Number(booking.total_price || 0) - netPaid);
        if (remaining > 0) {
          await db.run(
            `INSERT INTO payment_transactions (booking_id, type, amount, method, note, created_by)
             VALUES (?, 'payment', ?, ?, 'Xác nhận thanh toán toàn bộ', ?)`,
            [bookingId, remaining, (payment && payment.method) || 'cash', req.user.id]
          );
        }
        await syncBookingPaymentSummary(db, bookingId);
      } else {
        await db.run(
          `UPDATE payments
           SET status = 'unpaid', paid_at = NULL
           WHERE booking_id = ?`,
          [bookingId]
        );
      }

      return getBookingDetailWithCharges(db, bookingId);
    });

    return res.json({
      message:
        nextPaymentStatus === 'paid'
          ? 'Đã xác nhận thanh toán đơn đặt phòng.'
          : 'Đã chuyển trạng thái về chưa thanh toán.',
      booking: updatedBooking,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ message: error.message });
    }
    return next(error);
  }
}

/**
 * GET /api/admin/bookings/:id/charges
 */
async function listBookingCharges(req, res, next) {
  try {
    const bookingId = Number(req.params.id);
    if (!Number.isInteger(bookingId) || bookingId < 1) {
      return res.status(400).json({ message: 'Mã đơn đặt phòng không hợp lệ.' });
    }

    const db = await getDb();
    const booking = await db.get('SELECT id, total_price FROM bookings WHERE id = ?', [
      bookingId,
    ]);
    if (!booking) {
      return res.status(404).json({ message: 'Không tìm thấy đơn đặt phòng.' });
    }

    const charges = await db.all(
      'SELECT * FROM booking_charges WHERE booking_id = ? ORDER BY id ASC',
      [bookingId]
    );
    const chargesTotal = charges.reduce((sum, c) => sum + Number(c.amount || 0), 0);
    const totalPrice = Number(booking.total_price || 0);
    const roomTotal = Math.max(0, totalPrice - chargesTotal);

    return res.json({
      charges,
      charges_total: chargesTotal,
      room_total: roomTotal,
      total_price: totalPrice,
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * POST /api/admin/bookings/:id/charges
 */
async function addBookingCharge(req, res, next) {
  try {
    const bookingId = Number(req.params.id);
    const name = String(req.body.name || '').trim();
    const category = String(req.body.category || 'service').trim();
    const rawQuantity = req.body.quantity;
    const quantity =
      rawQuantity === undefined || rawQuantity === null || rawQuantity === ''
        ? 1
        : Number(rawQuantity);
    const rawUnitPrice = req.body.unit_price;
    const unitPrice =
      rawUnitPrice === undefined || rawUnitPrice === null || rawUnitPrice === ''
        ? NaN
        : Number(rawUnitPrice);
    const note =
      req.body.note !== undefined && req.body.note !== null
        ? String(req.body.note).trim()
        : '';

    if (!Number.isInteger(bookingId) || bookingId < 1) {
      return res.status(400).json({ message: 'Mã đơn đặt phòng không hợp lệ.' });
    }
    if (!name) {
      return res.status(400).json({ message: 'Vui lòng nhập tên dịch vụ / phụ thu.' });
    }
    if (!VALID_CHARGE_CATEGORIES.includes(category)) {
      return res.status(400).json({ message: 'Danh mục dịch vụ không hợp lệ.' });
    }
    if (!Number.isInteger(quantity) || quantity < 1) {
      return res.status(400).json({ message: 'Số lượng phải là số nguyên từ 1 trở lên.' });
    }
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      return res.status(400).json({ message: 'Đơn giá dịch vụ phải là số không âm hợp lệ.' });
    }

    const result = await withTransaction(async (db) => {
      const booking = await db.get('SELECT * FROM bookings WHERE id = ?', [bookingId]);
      if (!booking) {
        const err = new Error('Không tìm thấy đơn đặt phòng.');
        err.statusCode = 404;
        throw err;
      }
      if (['completed', 'cancelled', 'no_show'].includes(booking.status)) {
        const err = new Error(
          'Không thể thêm dịch vụ phát sinh cho đơn đã hoàn thành, đã hủy hoặc khách không đến.'
        );
        err.statusCode = 400;
        throw err;
      }

      const sumRow = await db.get(
        'SELECT COALESCE(SUM(amount), 0) AS total FROM booking_charges WHERE booking_id = ?',
        [bookingId]
      );
      const oldChargesSum = Number(sumRow.total || 0);
      const roomTotal = Math.max(0, Number(booking.total_price || 0) - oldChargesSum);
      const amount = Math.round(quantity * unitPrice);

      const insertResult = await db.run(
        `INSERT INTO booking_charges (booking_id, name, category, quantity, unit_price, amount, note)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [bookingId, name, category, quantity, unitPrice, amount, note || null]
      );

      const newTotalPrice = roomTotal + oldChargesSum + amount;
      await db.run('UPDATE bookings SET total_price = ? WHERE id = ?', [
        newTotalPrice,
        bookingId,
      ]);
      await syncBookingPaymentSummary(db, bookingId);

      const charge = await db.get('SELECT * FROM booking_charges WHERE id = ?', [
        insertResult.lastID,
      ]);
      const updatedBooking = await getBookingDetailWithCharges(db, bookingId);

      return { charge, booking: updatedBooking };
    });

    return res.status(201).json({
      message: 'Đã thêm dịch vụ phát sinh thành công.',
      charge: result.charge,
      booking: result.booking,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ message: error.message });
    }
    return next(error);
  }
}

/**
 * DELETE /api/admin/bookings/:id/charges/:chargeId
 */
async function deleteBookingCharge(req, res, next) {
  try {
    const bookingId = Number(req.params.id);
    const chargeId = Number(req.params.chargeId);

    if (!Number.isInteger(bookingId) || bookingId < 1) {
      return res.status(400).json({ message: 'Mã đơn đặt phòng không hợp lệ.' });
    }
    if (!Number.isInteger(chargeId) || chargeId < 1) {
      return res.status(400).json({ message: 'Mã dịch vụ phát sinh không hợp lệ.' });
    }

    const updatedBooking = await withTransaction(async (db) => {
      const booking = await db.get('SELECT * FROM bookings WHERE id = ?', [bookingId]);
      if (!booking) {
        const err = new Error('Không tìm thấy đơn đặt phòng.');
        err.statusCode = 404;
        throw err;
      }
      if (['completed', 'cancelled', 'no_show'].includes(booking.status)) {
        const err = new Error(
          'Không thể xóa dịch vụ phát sinh cho đơn đã hoàn thành, đã hủy hoặc khách không đến.'
        );
        err.statusCode = 400;
        throw err;
      }

      const charge = await db.get(
        'SELECT * FROM booking_charges WHERE id = ? AND booking_id = ?',
        [chargeId, bookingId]
      );
      if (!charge) {
        const err = new Error('Không tìm thấy khoản dịch vụ phát sinh thuộc đơn này.');
        err.statusCode = 404;
        throw err;
      }

      const sumRow = await db.get(
        'SELECT COALESCE(SUM(amount), 0) AS total FROM booking_charges WHERE booking_id = ?',
        [bookingId]
      );
      const oldChargesSum = Number(sumRow.total || 0);
      const roomTotal = Math.max(0, Number(booking.total_price || 0) - oldChargesSum);

      await db.run('DELETE FROM booking_charges WHERE id = ? AND booking_id = ?', [
        chargeId,
        bookingId,
      ]);

      const newSumRow = await db.get(
        'SELECT COALESCE(SUM(amount), 0) AS total FROM booking_charges WHERE booking_id = ?',
        [bookingId]
      );
      const newChargesSum = Number(newSumRow.total || 0);
      const newTotalPrice = roomTotal + newChargesSum;

      await db.run('UPDATE bookings SET total_price = ? WHERE id = ?', [
        newTotalPrice,
        bookingId,
      ]);
      await syncBookingPaymentSummary(db, bookingId);

      return getBookingDetailWithCharges(db, bookingId);
    });

    return res.status(200).json({
      message: 'Đã xóa dịch vụ phát sinh thành công.',
      booking: updatedBooking,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ message: error.message });
    }
    return next(error);
  }
}

/**
 * PATCH /api/admin/bookings/:id/modify
 */
async function modifyBooking(req, res, next) {
  try {
    const bookingId = Number(req.params.id);
    const nextRoomId = Number(req.body.room_id);
    const nextCheckIn = String(req.body.check_in || '').trim();
    const nextCheckOut = String(req.body.check_out || '').trim();
    const rawGuestsCount = req.body.guests_count;
    const hasGuestsCount =
      rawGuestsCount !== undefined && rawGuestsCount !== null && rawGuestsCount !== '';
    const parsedGuestsCount = hasGuestsCount ? Number(rawGuestsCount) : null;

    if (!Number.isInteger(bookingId) || bookingId < 1) {
      return res.status(400).json({ message: 'Mã đơn đặt phòng không hợp lệ.' });
    }
    if (!Number.isInteger(nextRoomId) || nextRoomId < 1) {
      return res.status(400).json({ message: 'Phòng được chọn không hợp lệ.' });
    }
    if (parseIsoDateUtcMs(nextCheckIn) === null || parseIsoDateUtcMs(nextCheckOut) === null) {
      return res.status(400).json({
        message: 'Định dạng ngày nhận phòng hoặc ngày trả phòng không hợp lệ (YYYY-MM-DD).',
      });
    }

    const nights = calculateNights(nextCheckIn, nextCheckOut);
    if (nights === null || nights < 1) {
      return res.status(400).json({
        message: 'Ngày trả phòng phải sau ngày nhận phòng ít nhất 1 đêm.',
      });
    }

    if (hasGuestsCount && (!Number.isInteger(parsedGuestsCount) || parsedGuestsCount < 1)) {
      return res.status(400).json({
        message: 'Số lượng khách phải là số nguyên từ 1 trở lên.',
      });
    }

    const updatedBooking = await withTransaction(async (db) => {
      const booking = await db.get('SELECT * FROM bookings WHERE id = ?', [bookingId]);
      if (!booking) {
        const err = new Error('Không tìm thấy đơn đặt phòng.');
        err.statusCode = 404;
        throw err;
      }

      if (!['pending', 'confirmed', 'checked_in'].includes(booking.status)) {
        const err = new Error(
          'Chỉ có thể điều chỉnh đơn ở trạng thái chờ duyệt, đã xác nhận hoặc đang ở.'
        );
        err.statusCode = 400;
        throw err;
      }

      if (booking.status === 'checked_in' && nextCheckIn !== booking.check_in) {
        const err = new Error(
          'Không thể thay đổi ngày nhận phòng cho đơn đã Check-in.'
        );
        err.statusCode = 400;
        throw err;
      }

      const targetRoom = await db.get(
        `SELECT r.id, r.room_number, r.status, rt.base_price, rt.capacity, rt.name AS room_type_name
         FROM rooms r
         JOIN room_types rt ON r.room_type_id = rt.id
         WHERE r.id = ?`,
        [nextRoomId]
      );
      if (!targetRoom) {
        const err = new Error('Không tìm thấy phòng mục tiêu.');
        err.statusCode = 404;
        throw err;
      }

      if (targetRoom.status === 'maintenance') {
        const err = new Error(
          `Phòng ${targetRoom.room_number} đang bảo trì, không thể chuyển sang phòng này.`
        );
        err.statusCode = 409;
        throw err;
      }

      const finalGuestsCount =
        parsedGuestsCount !== null ? parsedGuestsCount : Number(booking.guests_count);
      if (finalGuestsCount > Number(targetRoom.capacity)) {
        const err = new Error(
          `Phòng ${targetRoom.room_number} (${targetRoom.room_type_name}) chỉ chứa tối đa ${targetRoom.capacity} khách.`
        );
        err.statusCode = 400;
        throw err;
      }

      if (booking.status === 'checked_in' && nextRoomId !== booking.room_id) {
        const activeConflict = await db.get(
          `SELECT id FROM bookings
           WHERE room_id = ? AND id != ? AND status = 'checked_in'
           LIMIT 1`,
          [nextRoomId, bookingId]
        );
        if (activeConflict) {
          const err = new Error(
            `Phòng ${targetRoom.room_number} đang có khách lưu trú (đơn #${activeConflict.id}).`
          );
          err.statusCode = 409;
          throw err;
        }
      }

      const overlapConflict = await db.get(
        `SELECT id FROM bookings
         WHERE room_id = ?
           AND id != ?
           AND status NOT IN ('cancelled', 'completed', 'no_show')
           AND ? < check_out
           AND ? > check_in
         LIMIT 1`,
        [nextRoomId, bookingId, nextCheckIn, nextCheckOut]
      );
      if (overlapConflict) {
        const err = new Error(
          `Phòng ${targetRoom.room_number} đã có lịch đặt trùng (đơn #${overlapConflict.id}) trong khoảng thời gian đã chọn.`
        );
        err.statusCode = 409;
        throw err;
      }

      const chargesRow = await db.get(
        'SELECT COALESCE(SUM(amount), 0) AS total FROM booking_charges WHERE booking_id = ?',
        [bookingId]
      );
      const existingChargesSum = Number(chargesRow.total || 0);
      const newTotalPrice = nights * Number(targetRoom.base_price) + existingChargesSum;

      await db.run(
        `UPDATE bookings
         SET room_id = ?, check_in = ?, check_out = ?, guests_count = ?, total_price = ?
         WHERE id = ?`,
        [nextRoomId, nextCheckIn, nextCheckOut, finalGuestsCount, newTotalPrice, bookingId]
      );

      await syncBookingPaymentSummary(db, bookingId);

      if (booking.status === 'checked_in' && nextRoomId !== booking.room_id) {
        const otherCheckedInOldRoom = await db.get(
          `SELECT id FROM bookings
           WHERE room_id = ? AND id != ? AND status = 'checked_in'
           LIMIT 1`,
          [booking.room_id, bookingId]
        );
        if (!otherCheckedInOldRoom) {
          await db.run(
            "UPDATE rooms SET status = 'available' WHERE id = ? AND status != 'maintenance'",
            [booking.room_id]
          );
        }

        await db.run("UPDATE rooms SET status = 'occupied' WHERE id = ?", [nextRoomId]);
      }

      return getBookingDetailWithCharges(db, bookingId);
    });

    return res.status(200).json({
      message: 'Cập nhật phòng và lịch lưu trú thành công.',
      booking: updatedBooking,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ message: error.message });
    }
    return next(error);
  }
}

/**
 * GET /api/admin/rooms
 */
async function listAllRooms(req, res, next) {
  try {
    const db = await getDb();
    const rows = await db.all(
      `SELECT
         r.id,
         r.room_number,
         r.room_type_id,
         r.floor,
         r.status,
         rt.name AS room_type_name,
         rt.base_price,
         rt.capacity,
         rt.image_url
       FROM rooms r
       JOIN room_types rt ON r.room_type_id = rt.id
       ORDER BY r.floor ASC, r.room_number ASC`
    );

    const linkedBookings = await db.all(
      `${BOOKING_DETAIL_SQL}
       WHERE b.status IN ('checked_in', 'confirmed', 'pending')
       ORDER BY
         CASE b.status WHEN 'checked_in' THEN 0 WHEN 'confirmed' THEN 1 ELSE 2 END ASC,
         b.check_in ASC,
         b.id ASC`
    );

    const enrichedLinkedBookings = await attachBookingCharges(db, linkedBookings);

    const activeByRoom = new Map();
    const upcomingByRoom = new Map();

    for (const b of enrichedLinkedBookings) {
      if (b.status === 'checked_in') {
        if (!activeByRoom.has(b.room_id)) {
          activeByRoom.set(b.room_id, b);
        }
      } else {
        const list = upcomingByRoom.get(b.room_id) || [];
        list.push(b);
        upcomingByRoom.set(b.room_id, list);
      }
    }

    const rooms = rows.map((room) => {
      const upcoming = upcomingByRoom.get(room.id) || [];
      upcoming.sort((a, b) => {
        if (a.check_in !== b.check_in) {
          return String(a.check_in).localeCompare(String(b.check_in));
        }
        const rankA = a.status === 'confirmed' ? 0 : 1;
        const rankB = b.status === 'confirmed' ? 0 : 1;
        if (rankA !== rankB) return rankA - rankB;
        return a.id - b.id;
      });

      return {
        ...room,
        active_booking: activeByRoom.get(room.id) || null,
        next_booking: upcoming[0] || null,
        upcoming_bookings_count: upcoming.length,
      };
    });

    return res.json({ rooms });
  } catch (error) {
    return next(error);
  }
}

/**
 * PATCH /api/admin/rooms/:id/status
 */
async function updateRoomStatus(req, res, next) {
  try {
    const roomId = Number(req.params.id);
    const status = String(req.body.status || '').trim();

    if (!Number.isInteger(roomId) || roomId < 1) {
      return res.status(400).json({ message: 'Mã phòng không hợp lệ.' });
    }
    if (!VALID_ROOM_STATUSES.includes(status)) {
      return res.status(400).json({ message: 'Trạng thái phòng không hợp lệ.' });
    }
    if (status === 'occupied') {
      return res.status(400).json({
        message:
          'Không thể chuyển thủ công sang "Đang có khách". Vui lòng thực hiện Check-in trên đơn đặt phòng tương ứng.',
      });
    }

    const result = await withTransaction(async (db) => {
      const existing = await db.get(
        'SELECT id, room_number, status FROM rooms WHERE id = ?',
        [roomId]
      );
      if (!existing) {
        const err = new Error('Không tìm thấy phòng cần cập nhật.');
        err.statusCode = 404;
        throw err;
      }

      const activeBooking = await db.get(
        "SELECT id FROM bookings WHERE room_id = ? AND status = 'checked_in' LIMIT 1",
        [roomId]
      );
      if (activeBooking) {
        const err = new Error(
          `Phòng ${existing.room_number} đang có khách lưu trú (đơn #${activeBooking.id}). Vui lòng thực hiện Check-out trước khi đổi trạng thái phòng.`
        );
        err.statusCode = 409;
        throw err;
      }

      await db.run('UPDATE rooms SET status = ? WHERE id = ?', [status, roomId]);
      const updated = await db.get(
        `SELECT r.*, rt.name AS room_type_name, rt.base_price, rt.capacity, rt.image_url
         FROM rooms r
         JOIN room_types rt ON r.room_type_id = rt.id
         WHERE r.id = ?`,
        [roomId]
      );

      return { existing, updated };
    });

    return res.json({
      message: `Đã cập nhật trạng thái Phòng ${result.existing.room_number}.`,
      room: result.updated,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ message: error.message });
    }
    return next(error);
  }
}

/**
 * POST /api/admin/rooms
 */
async function createRoom(req, res, next) {
  try {
    const roomNumber = String(req.body.room_number || '').trim();
    const roomTypeId = Number(req.body.room_type_id);
    const floor = Number(req.body.floor);
    const status = String(req.body.status || 'available').trim();

    if (!roomNumber) {
      return res.status(400).json({ message: 'Vui lòng nhập số phòng.' });
    }
    if (!Number.isInteger(roomTypeId) || roomTypeId < 1) {
      return res.status(400).json({ message: 'Vui lòng chọn loại phòng hợp lệ.' });
    }
    if (!Number.isInteger(floor) || floor < 1) {
      return res.status(400).json({ message: 'Số tầng phải là số nguyên dương.' });
    }
    if (!VALID_ROOM_STATUSES.includes(status)) {
      return res.status(400).json({ message: 'Trạng thái phòng không hợp lệ.' });
    }
    if (status === 'occupied') {
      return res.status(400).json({
        message:
          'Không thể tạo phòng mới với trạng thái "Đang có khách". Vui lòng chọn Phòng trống hoặc Đang bảo trì.',
      });
    }

    const db = await getDb();
    const roomType = await db.get('SELECT id FROM room_types WHERE id = ?', [roomTypeId]);
    if (!roomType) {
      return res.status(404).json({ message: 'Loại phòng không tồn tại.' });
    }

    const duplicate = await db.get('SELECT id FROM rooms WHERE room_number = ?', [
      roomNumber,
    ]);
    if (duplicate) {
      return res.status(409).json({ message: `Phòng ${roomNumber} đã tồn tại.` });
    }

    const result = await db.run(
      'INSERT INTO rooms (room_number, room_type_id, floor, status) VALUES (?, ?, ?, ?)',
      [roomNumber, roomTypeId, floor, status]
    );

    const created = await db.get(
      `SELECT r.*, rt.name AS room_type_name, rt.base_price, rt.capacity
       FROM rooms r
       JOIN room_types rt ON r.room_type_id = rt.id
       WHERE r.id = ?`,
      [result.lastID]
    );

    return res.status(201).json({
      message: `Đã thêm phòng ${roomNumber} thành công.`,
      room: created,
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * PUT /api/admin/rooms/:id
 */
async function updateRoom(req, res, next) {
  try {
    const roomId = Number(req.params.id);
    const roomNumber = String(req.body.room_number || '').trim();
    const roomTypeId = Number(req.body.room_type_id);
    const floor = Number(req.body.floor);
    const status = String(req.body.status || '').trim();

    if (!Number.isInteger(roomId) || roomId < 1) {
      return res.status(400).json({ message: 'Mã phòng không hợp lệ.' });
    }
    if (!roomNumber) {
      return res.status(400).json({ message: 'Vui lòng nhập số phòng.' });
    }
    if (!Number.isInteger(roomTypeId) || roomTypeId < 1) {
      return res.status(400).json({ message: 'Loại phòng không hợp lệ.' });
    }
    if (!Number.isInteger(floor) || floor < 1) {
      return res.status(400).json({ message: 'Số tầng phải là số nguyên dương.' });
    }
    if (!VALID_ROOM_STATUSES.includes(status)) {
      return res.status(400).json({ message: 'Trạng thái phòng không hợp lệ.' });
    }

    const updated = await withTransaction(async (db) => {
      const existing = await db.get(
        'SELECT id, room_number, status FROM rooms WHERE id = ?',
        [roomId]
      );
      if (!existing) {
        const err = new Error('Không tìm thấy phòng cần cập nhật.');
        err.statusCode = 404;
        throw err;
      }

      const roomType = await db.get('SELECT id FROM room_types WHERE id = ?', [roomTypeId]);
      if (!roomType) {
        const err = new Error('Loại phòng không tồn tại.');
        err.statusCode = 404;
        throw err;
      }

      const duplicate = await db.get(
        'SELECT id FROM rooms WHERE room_number = ? AND id != ?',
        [roomNumber, roomId]
      );
      if (duplicate) {
        const err = new Error(`Số phòng ${roomNumber} đã được sử dụng.`);
        err.statusCode = 409;
        throw err;
      }

      const activeBooking = await db.get(
        "SELECT id FROM bookings WHERE room_id = ? AND status = 'checked_in' LIMIT 1",
        [roomId]
      );
      if (activeBooking && status !== 'occupied') {
        const err = new Error(
          `Phòng ${existing.room_number} đang có khách lưu trú (đơn #${activeBooking.id}). Vui lòng Check-out trước khi đổi trạng thái phòng.`
        );
        err.statusCode = 409;
        throw err;
      }
      if (!activeBooking && status === 'occupied') {
        const err = new Error(
          'Không thể chuyển thủ công sang "Đang có khách". Vui lòng thực hiện Check-in trên đơn đặt phòng tương ứng.'
        );
        err.statusCode = 400;
        throw err;
      }

      await db.run(
        'UPDATE rooms SET room_number = ?, room_type_id = ?, floor = ?, status = ? WHERE id = ?',
        [roomNumber, roomTypeId, floor, status, roomId]
      );

      return db.get(
        `SELECT r.*, rt.name AS room_type_name, rt.base_price, rt.capacity
         FROM rooms r
         JOIN room_types rt ON r.room_type_id = rt.id
         WHERE r.id = ?`,
        [roomId]
      );
    });

    return res.json({
      message: `Đã cập nhật phòng ${roomNumber} thành công.`,
      room: updated,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ message: error.message });
    }
    return next(error);
  }
}

/**
 * DELETE /api/admin/rooms/:id
 */
async function deleteRoom(req, res, next) {
  try {
    const roomId = Number(req.params.id);
    if (!Number.isInteger(roomId) || roomId < 1) {
      return res.status(400).json({ message: 'Mã phòng không hợp lệ.' });
    }

    const db = await getDb();
    const existing = await db.get('SELECT id, room_number FROM rooms WHERE id = ?', [
      roomId,
    ]);
    if (!existing) {
      return res.status(404).json({ message: 'Không tìm thấy phòng cần xóa.' });
    }

    const hasBookings = await db.get(
      'SELECT id FROM bookings WHERE room_id = ? LIMIT 1',
      [roomId]
    );
    if (hasBookings) {
      return res.status(409).json({
        message: `Phòng ${existing.room_number} đang có lịch sử đặt phòng nên không thể xóa. Hãy chuyển trạng thái sang Bảo trì.`,
      });
    }

    await db.run('DELETE FROM rooms WHERE id = ?', [roomId]);
    return res.json({ message: `Đã xóa phòng ${existing.room_number} thành công.` });
  } catch (error) {
    return next(error);
  }
}

/**
 * GET /api/admin/users
 */
async function listUsers(req, res, next) {
  try {
    const { role, search } = req.query;
    const conditions = [];
    const params = [];

    if (role && role !== 'all') {
      const normalizedRole = String(role).trim();
      if (!VALID_USER_ROLES.includes(normalizedRole)) {
        return res.status(400).json({ message: 'Vai trò lọc không hợp lệ.' });
      }
      conditions.push('role = ?');
      params.push(normalizedRole);
    }

    if (search && String(search).trim()) {
      const keyword = `%${String(search).trim().toLowerCase()}%`;
      conditions.push('(LOWER(full_name) LIKE ? OR LOWER(email) LIKE ?)');
      params.push(keyword, keyword);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const db = await getDb();
    const users = await db.all(
      `SELECT ${USER_SAFE_COLUMNS}
       FROM users
       ${whereClause}
       ORDER BY created_at DESC, id DESC`,
      params
    );

    return res.json({ users });
  } catch (error) {
    return next(error);
  }
}

/**
 * POST /api/admin/users
 */
async function createUser(req, res, next) {
  try {
    const fullName = String(req.body.full_name || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const phone = String(req.body.phone || '').trim();
    const password = String(req.body.password || '');
    const role = String(req.body.role || 'staff').trim();

    if (!fullName || !email || !password) {
      return res.status(400).json({
        message: 'Vui lòng nhập đầy đủ họ tên, email và mật khẩu.',
      });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ message: 'Địa chỉ email không hợp lệ.' });
    }
    if (password.length < 6) {
      return res.status(400).json({ message: 'Mật khẩu phải có ít nhất 6 ký tự.' });
    }
    if (!VALID_USER_ROLES.includes(role)) {
      return res.status(400).json({ message: 'Vai trò người dùng không hợp lệ.' });
    }

    const db = await getDb();
    const duplicate = await db.get('SELECT id FROM users WHERE email = ?', [email]);
    if (duplicate) {
      return res.status(409).json({
        message: 'Email này đã tồn tại trong hệ thống.',
      });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const result = await db.run(
      `INSERT INTO users (full_name, email, password_hash, phone, role, is_active)
       VALUES (?, ?, ?, ?, ?, 1)`,
      [fullName, email, passwordHash, phone || null, role]
    );

    const createdUser = await db.get(
      `SELECT ${USER_SAFE_COLUMNS} FROM users WHERE id = ?`,
      [result.lastID]
    );

    return res.status(201).json({
      message: `Đã tạo tài khoản ${createdUser.full_name} thành công.`,
      user: createdUser,
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * PATCH /api/admin/users/:id/role
 */
async function updateUserRole(req, res, next) {
  try {
    const userId = Number(req.params.id);
    const nextRole = String(req.body.role || '').trim();

    if (!Number.isInteger(userId) || userId < 1) {
      return res.status(400).json({ message: 'Mã người dùng không hợp lệ.' });
    }
    if (!VALID_USER_ROLES.includes(nextRole)) {
      return res.status(400).json({ message: 'Vai trò không hợp lệ.' });
    }
    if (userId === req.user.id) {
      return res.status(400).json({
        message: 'Bạn không thể tự thay đổi vai trò của chính mình.',
      });
    }

    const db = await getDb();
    const existing = await db.get(`SELECT ${USER_SAFE_COLUMNS} FROM users WHERE id = ?`, [userId]);
    if (!existing) {
      return res.status(404).json({ message: 'Không tìm thấy người dùng.' });
    }

    await db.run('UPDATE users SET role = ? WHERE id = ?', [nextRole, userId]);
    const updated = await db.get(`SELECT ${USER_SAFE_COLUMNS} FROM users WHERE id = ?`, [userId]);

    return res.json({
      message: `Đã cập nhật vai trò cho ${updated.full_name}.`,
      user: updated,
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * PATCH /api/admin/users/:id/status
 */
async function updateUserStatus(req, res, next) {
  try {
    const userId = Number(req.params.id);
    if (!Number.isInteger(userId) || userId < 1) {
      return res.status(400).json({ message: 'Mã người dùng không hợp lệ.' });
    }
    if (userId === req.user.id) {
      return res.status(400).json({
        message: 'Bạn không thể tự khóa tài khoản của chính mình.',
      });
    }

    const db = await getDb();
    const existing = await db.get(`SELECT ${USER_SAFE_COLUMNS} FROM users WHERE id = ?`, [userId]);
    if (!existing) {
      return res.status(404).json({ message: 'Không tìm thấy người dùng.' });
    }

    let nextActive;
    if (req.body.is_active === undefined) {
      nextActive = Number(existing.is_active) === 1 ? 0 : 1;
    } else if (typeof req.body.is_active === 'boolean') {
      nextActive = req.body.is_active ? 1 : 0;
    } else if (req.body.is_active === 0 || req.body.is_active === 1) {
      nextActive = req.body.is_active;
    } else {
      return res.status(400).json({ message: 'Trạng thái tài khoản không hợp lệ.' });
    }

    await db.run('UPDATE users SET is_active = ? WHERE id = ?', [nextActive, userId]);
    const updated = await db.get(`SELECT ${USER_SAFE_COLUMNS} FROM users WHERE id = ?`, [userId]);

    return res.json({
      message:
        nextActive === 1
          ? `Đã mở khóa tài khoản ${updated.full_name}.`
          : `Đã khóa tài khoản ${updated.full_name}.`,
      user: updated,
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  getStats,
  exportReportCsv,
  listAllBookings,
  createWalkInBooking,
  updateBookingStatus,
  listBookingPayments,
  recordBookingPayment,
  updateBookingPayment,
  listBookingCharges,
  addBookingCharge,
  deleteBookingCharge,
  modifyBooking,
  listAllRooms,
  updateRoomStatus,
  createRoom,
  updateRoom,
  deleteRoom,
  listUsers,
  createUser,
  updateUserRole,
  updateUserStatus,
};
