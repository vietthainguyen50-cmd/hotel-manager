const { parseIsoDateUtcMs } = require('../../utils/dateUtils');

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
const VALID_HOUSEKEEPING_STATUSES = ['clean', 'dirty', 'inspecting'];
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
    r.housekeeping_status,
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

module.exports = {
  BOOKING_STATUS_LABELS,
  BOOKING_STATUS_LABEL_MAP,
  PAYMENT_STATUS_LABEL_MAP,
  PAYMENT_METHOD_LABEL_MAP,
  PAYMENT_TX_TYPE_LABEL_MAP,
  ALLOWED_TRANSITIONS,
  VALID_ROOM_STATUSES,
  VALID_HOUSEKEEPING_STATUSES,
  VALID_USER_ROLES,
  VALID_CHARGE_CATEGORIES,
  VALID_PAYMENT_METHODS,
  VALID_PAYMENT_TX_TYPES,
  USER_SAFE_COLUMNS,
  BOOKING_DETAIL_SQL,
  addDaysIso,
  csvCell,
  buildCsv,
  syncBookingPaymentSummary,
  attachBookingCharges,
  getBookingDetailWithCharges,
};
