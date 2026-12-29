const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { getDb, withTransaction } = require('../../config/db');
const { calculateNights, parseIsoDateUtcMs } = require('../../utils/dateUtils');
const { logAudit } = require('../../utils/auditLogger');
const { sendBookingStatusEmail } = require('../../utils/emailService');
const {
  calculateDynamicRoomSubtotal,
  validateAndComputeVoucher,
} = require('../../utils/pricingUtils');
const {
  ALLOWED_TRANSITIONS,
  VALID_PAYMENT_METHODS,
  BOOKING_DETAIL_SQL,
  syncBookingPaymentSummary,
  attachBookingCharges,
  getBookingDetailWithCharges,
} = require('./adminShared');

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
    const rawVoucherCode = req.body.voucher_code;
    const voucherCode =
      rawVoucherCode !== undefined && rawVoucherCode !== null
        ? String(rawVoucherCode).trim().toUpperCase()
        : '';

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
        `SELECT r.id, r.room_number, r.room_type_id, r.status, rt.base_price, rt.capacity, rt.name AS room_type_name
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

      let existingUser = null;
      if (guestEmail) {
        existingUser = await db.get('SELECT id FROM users WHERE LOWER(email) = ? LIMIT 1', [
          guestEmail,
        ]);
      }
      if (!existingUser) {
        existingUser = await db.get('SELECT id FROM users WHERE phone = ? LIMIT 1', [guestPhone]);
      }

      const pricing = await calculateDynamicRoomSubtotal(
        db,
        room.room_type_id,
        room.base_price,
        checkIn,
        checkOut
      );
      const roomSubtotal = pricing.room_subtotal;

      let voucherId = null;
      let appliedVoucherCode = null;
      let discountAmount = 0;

      if (voucherCode) {
        const voucherCheck = await validateAndComputeVoucher(
          db,
          voucherCode,
          roomSubtotal,
          undefined,
          existingUser?.id ?? null
        );
        if (!voucherCheck.valid) {
          const err = new Error(voucherCheck.error || 'Mã giảm giá không hợp lệ.');
          err.statusCode = 400;
          throw err;
        }

        const incResult = await db.run(
          `UPDATE vouchers
           SET used_count = used_count + 1
           WHERE id = ? AND (max_uses IS NULL OR used_count < max_uses)`,
          [voucherCheck.voucher.id]
        );
        if (!incResult || incResult.changes !== 1) {
          const err = new Error('Mã giảm giá đã hết lượt sử dụng.');
          err.statusCode = 409;
          throw err;
        }

        voucherId = voucherCheck.voucher.id;
        appliedVoucherCode = voucherCheck.voucher.code;
        discountAmount = voucherCheck.discount_amount;
      }

      const totalPrice = Math.max(0, roomSubtotal - discountAmount);
      if (initialPaymentAmount > totalPrice) {
        const err = new Error(
          'Số tiền thu trước không được vượt quá tổng tiền phòng của đơn đặt.'
        );
        err.statusCode = 400;
        throw err;
      }

      let userId;
      if (existingUser) {
        userId = existingUser.id;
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
           (user_id, room_id, check_in, check_out, guests_count, total_price, room_subtotal, voucher_id, voucher_code, discount_amount, status, guest_id_number, guest_note, booking_source)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'walk_in')`,
        [
          userId,
          roomId,
          checkIn,
          checkOut,
          guestsCount,
          totalPrice,
          roomSubtotal,
          voucherId,
          appliedVoucherCode,
          discountAmount,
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

      await logAudit(db, req.user, {
        action: 'booking.walk_in',
        entityType: 'booking',
        entityId: bookingId,
        summary: `Tạo đơn walk-in #${bookingId} phòng ${room.room_number} (${guestName})${checkInNow ? ' & Check-in ngay' : ''}`,
        metadata: {
          room_id: roomId,
          room_number: room.room_number,
          check_in: checkIn,
          check_out: checkOut,
          room_subtotal: roomSubtotal,
          voucher_code: appliedVoucherCode,
          discount_amount: discountAmount,
          total_price: totalPrice,
          initial_payment_amount: initialPaymentAmount,
          check_in_now: checkInNow,
        },
      });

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
    const forceDirtyCheckin =
      req.body.force_dirty_checkin === true ||
      req.body.force_dirty_checkin === 1 ||
      req.body.force_dirty_checkin === 'true';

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
          'SELECT id, room_number, status, housekeeping_status FROM rooms WHERE id = ?',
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
        if (room.housekeeping_status !== 'clean' && !forceDirtyCheckin) {
          const err = new Error(
            'Phòng hiện chưa sạch (cần dọn/đang kiểm tra). Vui lòng xác nhận vệ sinh hoặc bỏ qua cảnh báo để Check-in.'
          );
          err.statusCode = 409;
          err.payload = {
            message: err.message,
            code: 'ROOM_NOT_CLEAN',
            housekeeping_status: room.housekeeping_status,
          };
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
            "UPDATE rooms SET status = 'available', housekeeping_status = 'dirty' WHERE id = ? AND status != 'maintenance'",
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

      await logAudit(db, req.user, {
        action: 'booking.status',
        entityType: 'booking',
        entityId: bookingId,
        summary: `Chuyển trạng thái đơn #${bookingId}: ${booking.status} → ${nextStatus}`,
        metadata: {
          from: booking.status,
          to: nextStatus,
          room_id: booking.room_id,
          force_dirty_checkin: forceDirtyCheckin,
        },
      });

      return getBookingDetailWithCharges(db, bookingId);
    });

    if (
      updatedBooking?.guest_email &&
      ['confirmed', 'cancelled', 'completed'].includes(nextStatus)
    ) {
      sendBookingStatusEmail({
        to: updatedBooking.guest_email,
        guestName: updatedBooking.guest_name,
        booking: updatedBooking,
        eventType: nextStatus,
      }).catch(() => {});
    }

    return res.json({
      message: 'Cập nhật trạng thái đơn đặt phòng thành công.',
      booking: updatedBooking,
    });
  } catch (error) {
    if (error.payload) {
      return res.status(error.statusCode || 409).json(error.payload);
    }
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
    const forceDirtyCheckin =
      req.body.force_dirty_checkin === true ||
      req.body.force_dirty_checkin === 1 ||
      req.body.force_dirty_checkin === 'true';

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
        `SELECT r.id, r.room_number, r.room_type_id, r.status, r.housekeeping_status, rt.base_price, rt.capacity, rt.name AS room_type_name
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
        if (targetRoom.housekeeping_status !== 'clean' && !forceDirtyCheckin) {
          const err = new Error(
            'Phòng hiện chưa sạch (cần dọn/đang kiểm tra). Vui lòng xác nhận vệ sinh hoặc bỏ qua cảnh báo để Check-in.'
          );
          err.statusCode = 409;
          err.payload = {
            message: err.message,
            code: 'ROOM_NOT_CLEAN',
            housekeeping_status: targetRoom.housekeeping_status,
          };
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
      const pricing = await calculateDynamicRoomSubtotal(
        db,
        targetRoom.room_type_id,
        targetRoom.base_price,
        nextCheckIn,
        nextCheckOut
      );
      const newRoomSubtotal = pricing.room_subtotal;
      const existingDiscount = Math.max(0, Number(booking.discount_amount || 0));
      const appliedDiscount = Math.min(existingDiscount, newRoomSubtotal);
      const newTotalPrice =
        Math.max(0, newRoomSubtotal - appliedDiscount) + existingChargesSum;

      await db.run(
        `UPDATE bookings
         SET room_id = ?, check_in = ?, check_out = ?, guests_count = ?,
             room_subtotal = ?, discount_amount = ?, total_price = ?
         WHERE id = ?`,
        [
          nextRoomId,
          nextCheckIn,
          nextCheckOut,
          finalGuestsCount,
          newRoomSubtotal,
          appliedDiscount,
          newTotalPrice,
          bookingId,
        ]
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
            "UPDATE rooms SET status = 'available', housekeeping_status = 'dirty' WHERE id = ? AND status != 'maintenance'",
            [booking.room_id]
          );
        }

        await db.run("UPDATE rooms SET status = 'occupied' WHERE id = ?", [nextRoomId]);
      }

      await logAudit(db, req.user, {
        action: 'booking.modify',
        entityType: 'booking',
        entityId: bookingId,
        summary: `Điều chỉnh đơn #${bookingId}: phòng #${booking.room_id} → #${nextRoomId} (${nextCheckIn} - ${nextCheckOut})`,
        metadata: {
          previous_room_id: booking.room_id,
          room_id: nextRoomId,
          previous_check_in: booking.check_in,
          check_in: nextCheckIn,
          previous_check_out: booking.check_out,
          check_out: nextCheckOut,
          room_subtotal: newRoomSubtotal,
          discount_amount: appliedDiscount,
          total_price: newTotalPrice,
        },
      });

      return getBookingDetailWithCharges(db, bookingId);
    });

    return res.status(200).json({
      message: 'Cập nhật phòng và lịch lưu trú thành công.',
      booking: updatedBooking,
    });
  } catch (error) {
    if (error.payload) {
      return res.status(error.statusCode || 409).json(error.payload);
    }
    if (error.statusCode) {
      return res.status(error.statusCode).json({ message: error.message });
    }
    return next(error);
  }
}

module.exports = {
  listAllBookings,
  createWalkInBooking,
  updateBookingStatus,
  modifyBooking,
};
