const { getDb, withTransaction } = require('../config/db');
const {
  calculateNights,
  getTodayIsoDate,
  parseIsoDateUtcMs,
} = require('../utils/dateUtils');
const {
  calculateDynamicRoomSubtotal,
  validateAndComputeVoucher,
} = require('../utils/pricingUtils');
const { sendBookingConfirmationEmail } = require('../utils/emailService');

const VALID_PAYMENT_METHODS = ['cash', 'transfer', 'card'];
const MAX_PENDING_BOOKINGS_PER_USER = Math.max(
  1,
  Number(process.env.MAX_PENDING_BOOKINGS_PER_USER) || 3
);

/**
 * POST /api/bookings
 * Tao don dat phong moi: tu tinh total_price va kiem tra chong trung lich trong transaction.
 */
async function createBooking(req, res, next) {
  try {
    const roomId = Number(req.body.room_id);
    const checkIn = String(req.body.check_in || '').trim();
    const checkOut = String(req.body.check_out || '').trim();
    const guestsCount = Number(req.body.guests_count);
    const paymentMethod = String(req.body.payment_method || 'cash').trim();
    const guestNote =
      req.body.guest_note !== undefined && req.body.guest_note !== null
        ? String(req.body.guest_note).trim()
        : '';
    const voucherCodeInput =
      req.body.voucher_code !== undefined && req.body.voucher_code !== null
        ? String(req.body.voucher_code).trim()
        : '';

    if (guestNote.length > 500) {
      return res.status(400).json({
        message: 'Ghi chú đặt phòng không được vượt quá 500 ký tự.',
      });
    }

    if (!Number.isInteger(roomId) || roomId < 1) {
      return res.status(400).json({ message: 'Phòng được chọn không hợp lệ.' });
    }

    if (!Number.isInteger(guestsCount) || guestsCount < 1) {
      return res.status(400).json({ message: 'Số lượng khách phải là số nguyên từ 1 trở lên.' });
    }

    if (!VALID_PAYMENT_METHODS.includes(paymentMethod)) {
      return res.status(400).json({ message: 'Phương thức thanh toán không hợp lệ.' });
    }

    if (parseIsoDateUtcMs(checkIn) === null || parseIsoDateUtcMs(checkOut) === null) {
      return res.status(400).json({
        message: 'Định dạng ngày nhận phòng hoặc ngày trả phòng không hợp lệ (YYYY-MM-DD).',
      });
    }

    const today = getTodayIsoDate();
    if (checkIn < today) {
      return res.status(400).json({
        message: 'Ngày nhận phòng không được nhỏ hơn ngày hôm nay.',
      });
    }

    const nights = calculateNights(checkIn, checkOut);
    if (nights === null || checkOut <= checkIn) {
      return res.status(400).json({
        message: 'Ngày trả phòng phải sau ngày nhận phòng ít nhất 1 ngày.',
      });
    }

    const createdBooking = await withTransaction(async (db) => {
      const pendingRow = await db.get(
        "SELECT COUNT(*) AS count FROM bookings WHERE user_id = ? AND status = 'pending'",
        [req.user.id]
      );
      if (Number(pendingRow?.count || 0) >= MAX_PENDING_BOOKINGS_PER_USER) {
        const err = new Error(
          `Bạn đang có quá nhiều đơn đặt phòng chờ duyệt (tối đa ${MAX_PENDING_BOOKINGS_PER_USER} đơn). Vui lòng hoàn tất thanh toán hoặc hủy bớt đơn cũ trước khi đặt thêm.`
        );
        err.statusCode = 400;
        throw err;
      }

      const room = await db.get(
        `SELECT r.id, r.room_number, r.room_type_id, r.status, rt.base_price, rt.capacity, rt.name AS room_type_name
         FROM rooms r
         JOIN room_types rt ON r.room_type_id = rt.id
         WHERE r.id = ?`,
        [roomId]
      );

      if (!room) {
        const err = new Error('Không tìm thấy phòng yêu cầu.');
        err.statusCode = 404;
        throw err;
      }

      if (room.status === 'maintenance') {
        const err = new Error('Phòng này đang bảo trì, tạm thời không nhận đặt.');
        err.statusCode = 400;
        throw err;
      }

      if (guestsCount > room.capacity) {
        const err = new Error(
          `Phòng ${room.room_number} (${room.room_type_name}) chỉ chứa tối đa ${room.capacity} khách.`
        );
        err.statusCode = 400;
        throw err;
      }

      // Kiem tra trung lich phia server (chong dat trung)
      const conflict = await db.get(
        `SELECT id FROM bookings
         WHERE room_id = ?
           AND status NOT IN ('cancelled', 'completed', 'no_show')
           AND ? < check_out
           AND ? > check_in
         LIMIT 1`,
        [roomId, checkIn, checkOut]
      );

      if (conflict) {
        const err = new Error(
          'Phòng này đã có lịch đặt trùng với khoảng thời gian bạn chọn. Vui lòng chọn ngày hoặc phòng khác.'
        );
        err.statusCode = 409;
        throw err;
      }

      const quote = await calculateDynamicRoomSubtotal(
        db,
        room.room_type_id,
        room.base_price,
        checkIn,
        checkOut
      );

      let voucherId = null;
      let voucherCode = null;
      let discountAmount = 0;

      if (voucherCodeInput) {
        const voucherResult = await validateAndComputeVoucher(
          db,
          voucherCodeInput,
          quote.room_subtotal,
          undefined,
          req.user.id
        );
        if (!voucherResult.valid) {
          const err = new Error(voucherResult.error);
          err.statusCode = 400;
          throw err;
        }

        const voucherUpdate = await db.run(
          `UPDATE vouchers
           SET used_count = used_count + 1
           WHERE id = ?
             AND (max_uses IS NULL OR used_count < max_uses)`,
          [voucherResult.voucher.id]
        );
        if (!voucherUpdate || voucherUpdate.changes !== 1) {
          const err = new Error('Mã giảm giá đã hết lượt sử dụng.');
          err.statusCode = 409;
          throw err;
        }

        voucherId = voucherResult.voucher.id;
        voucherCode = voucherResult.voucher.code;
        discountAmount = voucherResult.discount_amount;
      }

      const totalPrice = Math.max(0, quote.room_subtotal - discountAmount);

      const bookingResult = await db.run(
        `INSERT INTO bookings (
           user_id, room_id, check_in, check_out, guests_count,
           room_subtotal, voucher_id, voucher_code, discount_amount,
           total_price, status, guest_note, booking_source
         )
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, 'online')`,
        [
          req.user.id,
          roomId,
          checkIn,
          checkOut,
          guestsCount,
          quote.room_subtotal,
          voucherId,
          voucherCode,
          discountAmount,
          totalPrice,
          guestNote || null,
        ]
      );

      await db.run(
        `INSERT INTO payments (booking_id, amount, method, status)
         VALUES (?, ?, ?, 'unpaid')`,
        [bookingResult.lastID, totalPrice, paymentMethod]
      );

      return db.get(
        `SELECT
           b.*,
           r.room_number,
           r.floor,
           rt.name AS room_type_name,
           rt.base_price,
           rt.image_url,
           p.method AS payment_method,
           p.status AS payment_status,
           p.paid_amount,
           p.refunded_amount,
           p.paid_at
         FROM bookings b
         JOIN rooms r ON b.room_id = r.id
         JOIN room_types rt ON r.room_type_id = rt.id
         LEFT JOIN payments p ON p.booking_id = b.id
         WHERE b.id = ?`,
        [bookingResult.lastID]
      );
    });

    sendBookingConfirmationEmail({
      to: req.user.email,
      guestName: req.user.full_name,
      booking: createdBooking,
    }).catch(() => {});

    const paidAmount = Number(createdBooking.paid_amount || 0);
    const refundedAmount = Number(createdBooking.refunded_amount || 0);
    const remainingAmount = Math.max(0, Number(createdBooking.total_price || 0) - paidAmount);

    return res.status(201).json({
      message: 'Đặt phòng thành công! Đơn của bạn đang chờ quản trị viên xác nhận.',
      booking: {
        ...createdBooking,
        paid_amount: paidAmount,
        refunded_amount: refundedAmount,
        remaining_amount: remainingAmount,
      },
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ message: error.message });
    }
    return next(error);
  }
}

/**
 * GET /api/bookings/my
 */
async function getMyBookings(req, res, next) {
  try {
    const db = await getDb();
    const bookings = await db.all(
      `SELECT
         b.*,
         r.room_number,
         r.floor,
         rt.name AS room_type_name,
         rt.base_price,
         rt.image_url,
         p.method AS payment_method,
         p.status AS payment_status,
         p.paid_amount,
         p.refunded_amount,
         p.paid_at
       FROM bookings b
       JOIN rooms r ON b.room_id = r.id
       JOIN room_types rt ON r.room_type_id = rt.id
       LEFT JOIN payments p ON p.booking_id = b.id
       WHERE b.user_id = ?
       ORDER BY b.created_at DESC, b.id DESC`,
      [req.user.id]
    );

    if (bookings.length === 0) {
      return res.json({ bookings: [] });
    }

    const bookingIds = bookings.map((b) => b.id);
    const placeholders = bookingIds.map(() => '?').join(', ');
    const [chargeRows, reviewRows] = await Promise.all([
      db.all(
        `SELECT * FROM booking_charges WHERE booking_id IN (${placeholders}) ORDER BY id ASC`,
        bookingIds
      ),
      db.all(
        `SELECT id, booking_id, rating, comment, created_at
         FROM reviews
         WHERE booking_id IN (${placeholders})`,
        bookingIds
      ),
    ]);

    const chargesByBooking = new Map();
    for (const charge of chargeRows) {
      const list = chargesByBooking.get(charge.booking_id) || [];
      list.push(charge);
      chargesByBooking.set(charge.booking_id, list);
    }

    const reviewByBooking = new Map();
    for (const rev of reviewRows) {
      reviewByBooking.set(rev.booking_id, {
        id: rev.id,
        rating: Number(rev.rating),
        comment: rev.comment || '',
        created_at: rev.created_at,
      });
    }

    const enrichedBookings = bookings.map((b) => {
      const charges = chargesByBooking.get(b.id) || [];
      const chargesTotal = charges.reduce((sum, c) => sum + Number(c.amount || 0), 0);
      const roomTotal = Math.max(0, Number(b.total_price || 0) - chargesTotal);
      const paidAmount = Number(b.paid_amount || 0);
      const refundedAmount = Number(b.refunded_amount || 0);
      const remainingAmount = Math.max(0, Number(b.total_price || 0) - paidAmount);
      const review = reviewByBooking.get(b.id) || null;
      return {
        ...b,
        paid_amount: paidAmount,
        refunded_amount: refundedAmount,
        remaining_amount: remainingAmount,
        charges,
        charges_total: chargesTotal,
        room_total: roomTotal,
        has_review: Boolean(review),
        review,
      };
    });

    return res.json({ bookings: enrichedBookings });
  } catch (error) {
    return next(error);
  }
}

/**
 * PATCH /api/bookings/:id/cancel
 */
async function cancelBooking(req, res, next) {
  try {
    const bookingId = Number(req.params.id);
    if (!Number.isInteger(bookingId) || bookingId < 1) {
      return res.status(400).json({ message: 'Mã đơn đặt phòng không hợp lệ.' });
    }

    const updated = await withTransaction(async (db) => {
      const booking = await db.get('SELECT * FROM bookings WHERE id = ?', [bookingId]);
      if (!booking) {
        const err = new Error('Không tìm thấy đơn đặt phòng.');
        err.statusCode = 404;
        throw err;
      }

      if (booking.user_id !== req.user.id && req.user.role !== 'admin') {
        const err = new Error('Bạn không có quyền hủy đơn đặt phòng này.');
        err.statusCode = 403;
        throw err;
      }

      if (!['pending', 'confirmed'].includes(booking.status)) {
        const err = new Error(
          'Chỉ có thể hủy đơn ở trạng thái Chờ duyệt hoặc Đã xác nhận.'
        );
        err.statusCode = 400;
        throw err;
      }

      await db.run("UPDATE bookings SET status = 'cancelled' WHERE id = ?", [bookingId]);
      return db.get('SELECT * FROM bookings WHERE id = ?', [bookingId]);
    });

    return res.json({
      message: 'Đã hủy đơn đặt phòng thành công.',
      booking: updated,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ message: error.message });
    }
    return next(error);
  }
}

module.exports = {
  createBooking,
  getMyBookings,
  cancelBooking,
};
