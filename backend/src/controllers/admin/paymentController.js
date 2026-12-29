const { getDb, withTransaction } = require('../../config/db');
const { logAudit } = require('../../utils/auditLogger');
const { sendBookingStatusEmail } = require('../../utils/emailService');
const {
  VALID_PAYMENT_METHODS,
  VALID_PAYMENT_TX_TYPES,
  syncBookingPaymentSummary,
  getBookingDetailWithCharges,
} = require('./adminShared');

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

      const summary = await syncBookingPaymentSummary(db, bookingId);

      await logAudit(db, req.user, {
        action: 'payment.record',
        entityType: 'booking',
        entityId: bookingId,
        summary: `Ghi nhận ${type} ${Math.round(amount).toLocaleString('vi-VN')}đ cho đơn #${bookingId} (${method})`,
        metadata: {
          tx_id: insertResult.lastID,
          type,
          amount,
          method,
          note: note || null,
          payment_status: summary ? summary.status : null,
        },
      });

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

      return { transaction, transactions, booking: updatedBooking, becamePaid: summary?.status === 'paid' && type !== 'refund' };
    });

    if (result.becamePaid && result.booking?.guest_email) {
      sendBookingStatusEmail({
        to: result.booking.guest_email,
        guestName: result.booking.guest_name,
        booking: result.booking,
        eventType: 'paid',
      }).catch(() => {});
    }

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

      await logAudit(db, req.user, {
        action: 'payment.update',
        entityType: 'booking',
        entityId: bookingId,
        summary: `Cập nhật thanh toán đơn #${bookingId} → ${nextPaymentStatus}`,
        metadata: { status: nextPaymentStatus },
      });

      return getBookingDetailWithCharges(db, bookingId);
    });

    if (nextPaymentStatus === 'paid' && updatedBooking?.guest_email) {
      sendBookingStatusEmail({
        to: updatedBooking.guest_email,
        guestName: updatedBooking.guest_name,
        booking: updatedBooking,
        eventType: 'paid',
      }).catch(() => {});
    }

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

module.exports = {
  listBookingPayments,
  recordBookingPayment,
  updateBookingPayment,
};
