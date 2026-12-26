const { getDb, withTransaction } = require('../../config/db');
const { logAudit } = require('../../utils/auditLogger');
const {
  VALID_CHARGE_CATEGORIES,
  syncBookingPaymentSummary,
  getBookingDetailWithCharges,
} = require('./adminShared');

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
      const roomTotal =
        booking.room_subtotal !== null && booking.room_subtotal !== undefined
          ? Math.max(
              0,
              Number(booking.room_subtotal) - Number(booking.discount_amount || 0)
            )
          : Math.max(0, Number(booking.total_price || 0) - oldChargesSum);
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

      await logAudit(db, req.user, {
        action: 'charge.add',
        entityType: 'booking',
        entityId: bookingId,
        summary: `Thêm phụ thu "${name}" (${Math.round(amount).toLocaleString('vi-VN')}đ) cho đơn #${bookingId}`,
        metadata: {
          charge_id: insertResult.lastID,
          name,
          category,
          quantity,
          unit_price: unitPrice,
          amount,
          total_price: newTotalPrice,
        },
      });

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
      const roomTotal =
        booking.room_subtotal !== null && booking.room_subtotal !== undefined
          ? Math.max(
              0,
              Number(booking.room_subtotal) - Number(booking.discount_amount || 0)
            )
          : Math.max(0, Number(booking.total_price || 0) - oldChargesSum);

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

      await logAudit(db, req.user, {
        action: 'charge.delete',
        entityType: 'booking',
        entityId: bookingId,
        summary: `Xóa phụ thu "${charge.name}" (${Math.round(Number(charge.amount || 0)).toLocaleString('vi-VN')}đ) khỏi đơn #${bookingId}`,
        metadata: {
          charge_id: chargeId,
          name: charge.name,
          amount: charge.amount,
          total_price: newTotalPrice,
        },
      });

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

module.exports = {
  listBookingCharges,
  addBookingCharge,
  deleteBookingCharge,
};
