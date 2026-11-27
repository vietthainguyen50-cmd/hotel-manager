const bcrypt = require('bcryptjs');
const { getDb, withTransaction } = require('../config/db');

const BOOKING_STATUS_LABELS = [
  { status: 'pending', label: 'Chờ duyệt' },
  { status: 'confirmed', label: 'Đã xác nhận' },
  { status: 'checked_in', label: 'Đang ở' },
  { status: 'completed', label: 'Hoàn thành' },
  { status: 'cancelled', label: 'Đã hủy' },
];

const ALLOWED_TRANSITIONS = {
  pending: ['confirmed', 'checked_in', 'cancelled'],
  confirmed: ['checked_in', 'cancelled'],
  checked_in: ['completed'],
  completed: [],
  cancelled: [],
};

const VALID_ROOM_STATUSES = ['available', 'occupied', 'maintenance'];
const VALID_USER_ROLES = ['guest', 'staff', 'admin'];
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
    p.paid_at
  FROM bookings b
  JOIN users u ON b.user_id = u.id
  JOIN rooms r ON b.room_id = r.id
  JOIN room_types rt ON r.room_type_id = rt.id
  LEFT JOIN payments p ON p.booking_id = b.id
`;

/**
 * GET /api/admin/stats
 */
async function getStats(req, res, next) {
  try {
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
        COALESCE(SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END), 0) AS cancelled_bookings
      FROM bookings
    `);

    const revenueRow = await db.get(`
      SELECT COALESCE(SUM(amount), 0) AS paid_revenue
      FROM payments
      WHERE status = 'paid'
    `);

    const monthlyRows = await db.all(`
      SELECT
        strftime('%m/%Y', COALESCE(p.paid_at, b.check_in, b.created_at)) AS month,
        strftime('%Y-%m', COALESCE(p.paid_at, b.check_in, b.created_at)) AS sort_key,
        COALESCE(SUM(p.amount), 0) AS revenue
      FROM payments p
      JOIN bookings b ON p.booking_id = b.id
      WHERE p.status = 'paid' AND b.status != 'cancelled'
      GROUP BY sort_key, month
      ORDER BY sort_key ASC
    `);

    const statusRows = await db.all(`
      SELECT status, COUNT(*) AS count
      FROM bookings
      GROUP BY status
    `);
    const countByStatus = new Map(statusRows.map((row) => [row.status, Number(row.count)]));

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

    return res.json({
      summary,
      monthlyRevenue,
      bookingsByStatus,
    });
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

    return res.json({ bookings });
  } catch (error) {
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

    if (!Number.isInteger(bookingId) || bookingId < 1) {
      return res.status(400).json({ message: 'Mã đơn đặt phòng không hợp lệ.' });
    }

    if (!['confirmed', 'checked_in', 'completed', 'cancelled'].includes(nextStatus)) {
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

      await db.run('UPDATE bookings SET status = ? WHERE id = ?', [
        nextStatus,
        bookingId,
      ]);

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

        await db.run(
          `UPDATE payments
           SET status = 'paid', paid_at = COALESCE(paid_at, CURRENT_TIMESTAMP)
           WHERE booking_id = ?`,
          [bookingId]
        );
      } else if (nextStatus === 'cancelled') {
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

      return db.get(`${BOOKING_DETAIL_SQL} WHERE b.id = ?`, [bookingId]);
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
      if (booking.status === 'cancelled' && nextPaymentStatus === 'paid') {
        const err = new Error('Không thể xác nhận thanh toán cho đơn đã hủy.');
        err.statusCode = 400;
        throw err;
      }

      await db.run(
        `UPDATE payments
         SET status = ?,
             paid_at = CASE WHEN ? = 'paid' THEN COALESCE(paid_at, CURRENT_TIMESTAMP) ELSE NULL END
         WHERE booking_id = ?`,
        [nextPaymentStatus, nextPaymentStatus, bookingId]
      );

      return db.get(`${BOOKING_DETAIL_SQL} WHERE b.id = ?`, [bookingId]);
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
    return res.json({ rooms: rows });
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

    const db = await getDb();
    const existing = await db.get('SELECT id, room_number FROM rooms WHERE id = ?', [roomId]);
    if (!existing) {
      return res.status(404).json({ message: 'Không tìm thấy phòng cần cập nhật.' });
    }

    await db.run('UPDATE rooms SET status = ? WHERE id = ?', [status, roomId]);
    const updated = await db.get(
      `SELECT r.*, rt.name AS room_type_name, rt.base_price, rt.capacity, rt.image_url
       FROM rooms r
       JOIN room_types rt ON r.room_type_id = rt.id
       WHERE r.id = ?`,
      [roomId]
    );

    return res.json({
      message: `Đã cập nhật trạng thái Phòng ${existing.room_number}.`,
      room: updated,
    });
  } catch (error) {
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

    const db = await getDb();
    const existing = await db.get('SELECT id FROM rooms WHERE id = ?', [roomId]);
    if (!existing) {
      return res.status(404).json({ message: 'Không tìm thấy phòng cần cập nhật.' });
    }

    const roomType = await db.get('SELECT id FROM room_types WHERE id = ?', [roomTypeId]);
    if (!roomType) {
      return res.status(404).json({ message: 'Loại phòng không tồn tại.' });
    }

    const duplicate = await db.get(
      'SELECT id FROM rooms WHERE room_number = ? AND id != ?',
      [roomNumber, roomId]
    );
    if (duplicate) {
      return res.status(409).json({ message: `Số phòng ${roomNumber} đã được sử dụng.` });
    }

    await db.run(
      'UPDATE rooms SET room_number = ?, room_type_id = ?, floor = ?, status = ? WHERE id = ?',
      [roomNumber, roomTypeId, floor, status, roomId]
    );

    const updated = await db.get(
      `SELECT r.*, rt.name AS room_type_name, rt.base_price, rt.capacity
       FROM rooms r
       JOIN room_types rt ON r.room_type_id = rt.id
       WHERE r.id = ?`,
      [roomId]
    );

    return res.json({
      message: `Đã cập nhật phòng ${roomNumber} thành công.`,
      room: updated,
    });
  } catch (error) {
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
  listAllBookings,
  updateBookingStatus,
  updateBookingPayment,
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
