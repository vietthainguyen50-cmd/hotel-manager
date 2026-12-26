const { getDb, withTransaction } = require('../../config/db');
const { logAudit } = require('../../utils/auditLogger');
const {
  VALID_ROOM_STATUSES,
  VALID_HOUSEKEEPING_STATUSES,
  BOOKING_DETAIL_SQL,
  attachBookingCharges,
} = require('./adminShared');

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
         r.housekeeping_status,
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
      await logAudit(db, req.user, {
        action: 'room.status',
        entityType: 'room',
        entityId: roomId,
        summary: `Đổi trạng thái phòng ${existing.room_number}: ${existing.status} → ${status}`,
        metadata: {
          room_number: existing.room_number,
          from: existing.status,
          to: status,
        },
      });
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
 * PATCH /api/admin/rooms/:id/housekeeping
 */
async function updateRoomHousekeeping(req, res, next) {
  try {
    const roomId = Number(req.params.id);
    const housekeepingStatus = String(req.body.housekeeping_status || '').trim();

    if (!Number.isInteger(roomId) || roomId < 1) {
      return res.status(400).json({ message: 'Mã phòng không hợp lệ.' });
    }
    if (!VALID_HOUSEKEEPING_STATUSES.includes(housekeepingStatus)) {
      return res.status(400).json({
        message: 'Trạng thái buồng phòng không hợp lệ (clean, dirty hoặc inspecting).',
      });
    }

    const result = await withTransaction(async (db) => {
      const existing = await db.get(
        'SELECT id, room_number, housekeeping_status FROM rooms WHERE id = ?',
        [roomId]
      );
      if (!existing) {
        const err = new Error('Không tìm thấy phòng cần cập nhật.');
        err.statusCode = 404;
        throw err;
      }

      await db.run('UPDATE rooms SET housekeeping_status = ? WHERE id = ?', [
        housekeepingStatus,
        roomId,
      ]);

      await logAudit(db, req.user, {
        action: 'room.housekeeping',
        entityType: 'room',
        entityId: roomId,
        summary: `Cập nhật buồng phòng ${existing.room_number}: ${existing.housekeeping_status} → ${housekeepingStatus}`,
        metadata: {
          room_number: existing.room_number,
          from: existing.housekeeping_status,
          to: housekeepingStatus,
        },
      });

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
      message: `Đã cập nhật trạng thái vệ sinh Phòng ${result.existing.room_number}.`,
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

    await logAudit(db, req.user, {
      action: 'room.create',
      entityType: 'room',
      entityId: created.id,
      summary: `Thêm phòng ${created.room_number} (Tầng ${created.floor})`,
      metadata: {
        room_number: created.room_number,
        room_type_id: created.room_type_id,
        floor: created.floor,
        status: created.status,
      },
    });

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

      await logAudit(db, req.user, {
        action: 'room.update',
        entityType: 'room',
        entityId: roomId,
        summary: `Cập nhật thông tin phòng ${roomNumber}`,
        metadata: {
          previous_room_number: existing.room_number,
          room_number: roomNumber,
          room_type_id: roomTypeId,
          floor,
          status,
        },
      });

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
    await logAudit(db, req.user, {
      action: 'room.delete',
      entityType: 'room',
      entityId: roomId,
      summary: `Xóa phòng ${existing.room_number}`,
      metadata: { room_number: existing.room_number },
    });
    return res.json({ message: `Đã xóa phòng ${existing.room_number} thành công.` });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  listAllRooms,
  updateRoomStatus,
  updateRoomHousekeeping,
  createRoom,
  updateRoom,
  deleteRoom,
};
