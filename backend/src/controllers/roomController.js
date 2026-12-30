const { getDb } = require('../config/db');
const { calculateNights, getTodayIsoDate } = require('../utils/dateUtils');

function parseAmenities(raw) {
  if (Array.isArray(raw)) {
    return raw.map((item) => String(item).trim()).filter(Boolean);
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        return Array.isArray(parsed)
          ? parsed.map((item) => String(item).trim()).filter(Boolean)
          : [];
      } catch {
        return [];
      }
    }
    return trimmed
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}

function isSafeRoomImageUrl(url) {
  const trimmed = String(url || '').trim();
  if (!trimmed) return true;
  if (/^\/uploads\/room-types\/[A-Za-z0-9._-]+$/.test(trimmed)) {
    return !trimmed.includes('..');
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function parseGalleryImages(raw) {
  let items = [];
  if (Array.isArray(raw)) {
    items = raw;
  } else if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        items = Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    } else {
      items = [trimmed];
    }
  } else {
    return [];
  }

  return items
    .filter((item) => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 12);
}

function formatRatingSummary(averageRatingRaw, reviewCountRaw) {
  const reviewCount = Number(reviewCountRaw ?? 0);
  const averageRating =
    reviewCount > 0 && averageRatingRaw !== null && averageRatingRaw !== undefined
      ? Math.round(Number(averageRatingRaw) * 10) / 10
      : null;
  return {
    average_rating: averageRating,
    review_count: reviewCount,
  };
}

function formatRoomType(rt) {
  if (!rt) return null;
  const { average_rating, review_count } = formatRatingSummary(
    rt.average_rating,
    rt.review_count
  );
  return {
    id: rt.id,
    name: rt.name,
    description: rt.description || '',
    base_price: Number(rt.base_price),
    capacity: Number(rt.capacity),
    amenities: parseAmenities(rt.amenities),
    image_url: rt.image_url || '',
    gallery_images: parseGalleryImages(rt.gallery_images),
    average_rating,
    review_count,
    rooms_count: Number(rt.rooms_count ?? 0),
  };
}

function formatRoom(row) {
  if (!row) return null;
  const { average_rating, review_count } = formatRatingSummary(
    row.average_rating,
    row.review_count
  );
  return {
    id: row.id,
    room_number: row.room_number,
    floor: row.floor,
    status: row.status,
    room_type_id: row.room_type_id,
    room_type_name: row.room_type_name,
    description: row.description,
    base_price: row.base_price,
    capacity: row.capacity,
    amenities: parseAmenities(row.amenities),
    image_url: row.image_url,
    gallery_images: parseGalleryImages(row.gallery_images),
    average_rating,
    review_count,
  };
}

/**
 * GET /api/room-types (va /api/rooms/types)
 */
async function listRoomTypes(req, res, next) {
  try {
    const db = await getDb();
    const rows = await db.all(
      `SELECT
         rt.*,
         COUNT(DISTINCT r.id) AS rooms_count,
         COALESCE(rv.review_count, 0) AS review_count,
         rv.average_rating AS average_rating
       FROM room_types rt
       LEFT JOIN rooms r ON r.room_type_id = rt.id
       LEFT JOIN (
         SELECT room_type_id, COUNT(*) AS review_count, AVG(rating) AS average_rating
         FROM reviews
         GROUP BY room_type_id
       ) rv ON rv.room_type_id = rt.id
       GROUP BY rt.id
       ORDER BY rt.base_price ASC, rt.id ASC`
    );
    return res.json({ room_types: rows.map(formatRoomType) });
  } catch (error) {
    return next(error);
  }
}

/**
 * POST /api/room-types (chi admin)
 */
async function createRoomType(req, res, next) {
  try {
    const name = String(req.body.name || '').trim();
    const description = String(req.body.description || '').trim();
    const basePrice = Number(req.body.base_price);
    const capacity = Number(req.body.capacity);
    const imageUrl = String(req.body.image_url || '').trim();
    const galleryImages = parseGalleryImages(req.body.gallery_images);
    const amenitiesJson = JSON.stringify(parseAmenities(req.body.amenities));

    if (!name) {
      return res.status(400).json({ message: 'Vui lòng nhập tên loại phòng.' });
    }
    if (!isSafeRoomImageUrl(imageUrl) || galleryImages.some((url) => !isSafeRoomImageUrl(url))) {
      return res.status(400).json({
        message:
          'Đường dẫn ảnh loại phòng không hợp lệ (chỉ hỗ trợ HTTPS hoặc ảnh tải lên hệ thống).',
      });
    }
    const galleryImagesJson = JSON.stringify(galleryImages);
    if (!Number.isFinite(basePrice) || basePrice < 0) {
      return res.status(400).json({ message: 'Giá cơ bản phải là số không âm.' });
    }
    if (!Number.isInteger(capacity) || capacity < 1) {
      return res.status(400).json({ message: 'Sức chứa phải là số nguyên từ 1 trở lên.' });
    }

    const db = await getDb();
    const duplicate = await db.get('SELECT id FROM room_types WHERE name = ?', [name]);
    if (duplicate) {
      return res.status(409).json({ message: `Loại phòng "${name}" đã tồn tại.` });
    }

    const result = await db.run(
      `INSERT INTO room_types (name, description, base_price, capacity, amenities, image_url, gallery_images)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [name, description, basePrice, capacity, amenitiesJson, imageUrl, galleryImagesJson]
    );

    const created = await db.get(
      `SELECT rt.*, 0 AS rooms_count, 0 AS review_count, NULL AS average_rating
       FROM room_types rt
       WHERE rt.id = ?`,
      [result.lastID]
    );
    return res.status(201).json({
      message: `Đã thêm loại phòng "${name}" thành công.`,
      room_type: formatRoomType(created),
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * PUT /api/room-types/:id (chi admin)
 */
async function updateRoomType(req, res, next) {
  try {
    const typeId = Number(req.params.id);
    const name = String(req.body.name || '').trim();
    const description = String(req.body.description || '').trim();
    const basePrice = Number(req.body.base_price);
    const capacity = Number(req.body.capacity);
    const imageUrl = String(req.body.image_url || '').trim();
    const amenitiesJson = JSON.stringify(parseAmenities(req.body.amenities));
    const hasGalleryImages = Object.hasOwn(req.body, 'gallery_images');
    const parsedGalleryImages = hasGalleryImages ? parseGalleryImages(req.body.gallery_images) : [];

    if (!Number.isInteger(typeId) || typeId < 1) {
      return res.status(400).json({ message: 'Mã loại phòng không hợp lệ.' });
    }
    if (!name) {
      return res.status(400).json({ message: 'Vui lòng nhập tên loại phòng.' });
    }
    if (
      !isSafeRoomImageUrl(imageUrl) ||
      (hasGalleryImages && parsedGalleryImages.some((url) => !isSafeRoomImageUrl(url)))
    ) {
      return res.status(400).json({
        message:
          'Đường dẫn ảnh loại phòng không hợp lệ (chỉ hỗ trợ HTTPS hoặc ảnh tải lên hệ thống).',
      });
    }
    if (!Number.isFinite(basePrice) || basePrice < 0) {
      return res.status(400).json({ message: 'Giá cơ bản phải là số không âm.' });
    }
    if (!Number.isInteger(capacity) || capacity < 1) {
      return res.status(400).json({ message: 'Sức chứa phải là số nguyên từ 1 trở lên.' });
    }

    const db = await getDb();
    const existing = await db.get(
      'SELECT id, gallery_images FROM room_types WHERE id = ?',
      [typeId]
    );
    if (!existing) {
      return res.status(404).json({ message: 'Không tìm thấy loại phòng cần cập nhật.' });
    }

    const duplicate = await db.get(
      'SELECT id FROM room_types WHERE name = ? AND id != ?',
      [name, typeId]
    );
    if (duplicate) {
      return res.status(409).json({ message: `Loại phòng "${name}" đã tồn tại.` });
    }

    const galleryImagesJson = hasGalleryImages
      ? JSON.stringify(parsedGalleryImages)
      : existing.gallery_images || '[]';

    await db.run(
      `UPDATE room_types
       SET name = ?, description = ?, base_price = ?, capacity = ?, amenities = ?, image_url = ?, gallery_images = ?
       WHERE id = ?`,
      [name, description, basePrice, capacity, amenitiesJson, imageUrl, galleryImagesJson, typeId]
    );

    const updated = await db.get(
      `SELECT
         rt.*,
         COUNT(DISTINCT r.id) AS rooms_count,
         COALESCE(rv.review_count, 0) AS review_count,
         rv.average_rating AS average_rating
       FROM room_types rt
       LEFT JOIN rooms r ON r.room_type_id = rt.id
       LEFT JOIN (
         SELECT room_type_id, COUNT(*) AS review_count, AVG(rating) AS average_rating
         FROM reviews
         GROUP BY room_type_id
       ) rv ON rv.room_type_id = rt.id
       WHERE rt.id = ?
       GROUP BY rt.id`,
      [typeId]
    );
    return res.json({
      message: `Đã cập nhật loại phòng "${name}" thành công.`,
      room_type: formatRoomType(updated),
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * DELETE /api/room-types/:id (chi admin)
 */
async function deleteRoomType(req, res, next) {
  try {
    const typeId = Number(req.params.id);
    if (!Number.isInteger(typeId) || typeId < 1) {
      return res.status(400).json({ message: 'Mã loại phòng không hợp lệ.' });
    }

    const db = await getDb();
    const existing = await db.get('SELECT id, name FROM room_types WHERE id = ?', [typeId]);
    if (!existing) {
      return res.status(404).json({ message: 'Không tìm thấy loại phòng cần xóa.' });
    }

    await db.run('DELETE FROM room_types WHERE id = ?', [typeId]);
    return res.json({ message: `Đã xóa loại phòng "${existing.name}" thành công.` });
  } catch (error) {
    if (
      error.code === 'SQLITE_CONSTRAINT' ||
      String(error.message || '').includes('SQLITE_CONSTRAINT')
    ) {
      return res.status(400).json({
        message: 'Không thể xóa loại phòng này vì vẫn còn phòng đang sử dụng.',
      });
    }
    return next(error);
  }
}

/**
 * GET /api/rooms
 * Ho tro loc phong trong theo check_in, check_out, guests_count, room_type_id.
 */
async function listRooms(req, res, next) {
  try {
    const { check_in, check_out, guests_count, room_type_id } = req.query;

    const hasCheckIn = Boolean(check_in);
    const hasCheckOut = Boolean(check_out);

    if (hasCheckIn !== hasCheckOut) {
      return res.status(400).json({
        message: 'Vui lòng chọn đầy đủ cả ngày nhận phòng và ngày trả phòng.',
      });
    }

    let nights = null;
    if (hasCheckIn && hasCheckOut) {
      nights = calculateNights(String(check_in), String(check_out));
      if (nights === null) {
        return res.status(400).json({
          message: 'Ngày trả phòng phải sau ngày nhận phòng ít nhất 1 đêm.',
        });
      }
    }

    const conditions = [];
    const params = [];

    if (guests_count !== undefined && guests_count !== '') {
      const guestsNum = Number(guests_count);
      if (!Number.isInteger(guestsNum) || guestsNum < 1) {
        return res.status(400).json({ message: 'Số lượng khách không hợp lệ.' });
      }
      conditions.push('rt.capacity >= ?');
      params.push(guestsNum);
    }

    if (room_type_id !== undefined && room_type_id !== '') {
      const typeIdNum = Number(room_type_id);
      if (!Number.isInteger(typeIdNum) || typeIdNum < 1) {
        return res.status(400).json({ message: 'Loại phòng không hợp lệ.' });
      }
      conditions.push('r.room_type_id = ?');
      params.push(typeIdNum);
    }

    // Loc chong dat trung lich khi tim phong trong theo khoang ngay
    if (hasCheckIn && hasCheckOut) {
      conditions.push("r.status != 'maintenance'");
      conditions.push(
        `NOT EXISTS (
          SELECT 1 FROM bookings b
          WHERE b.room_id = r.id
            AND b.status NOT IN ('cancelled', 'completed', 'no_show')
            AND ? < b.check_out
            AND ? > b.check_in
        )`
      );
      params.push(String(check_in), String(check_out));
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const db = await getDb();
    const rows = await db.all(
      `SELECT
         r.id,
         r.room_number,
         r.floor,
         r.status,
         r.room_type_id,
         rt.name AS room_type_name,
         rt.description,
         rt.base_price,
         rt.capacity,
         rt.amenities,
         rt.image_url,
         rt.gallery_images,
         COALESCE(rv.review_count, 0) AS review_count,
         rv.average_rating AS average_rating
       FROM rooms r
       JOIN room_types rt ON r.room_type_id = rt.id
       LEFT JOIN (
         SELECT room_type_id, COUNT(*) AS review_count, AVG(rating) AS average_rating
         FROM reviews
         GROUP BY room_type_id
       ) rv ON rv.room_type_id = rt.id
       ${whereClause}
       ORDER BY r.floor ASC, r.room_number ASC`,
      params
    );

    return res.json({
      rooms: rows.map(formatRoom),
      nights,
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * GET /api/rooms/:id
 */
async function getRoomById(req, res, next) {
  try {
    const roomId = Number(req.params.id);
    if (!Number.isInteger(roomId) || roomId < 1) {
      return res.status(400).json({ message: 'Mã phòng không hợp lệ.' });
    }

    const db = await getDb();
    const row = await db.get(
      `SELECT
         r.id,
         r.room_number,
         r.floor,
         r.status,
         r.room_type_id,
         rt.name AS room_type_name,
         rt.description,
         rt.base_price,
         rt.capacity,
         rt.amenities,
         rt.image_url,
         rt.gallery_images,
         COALESCE(rv.review_count, 0) AS review_count,
         rv.average_rating AS average_rating
       FROM rooms r
       JOIN room_types rt ON r.room_type_id = rt.id
       LEFT JOIN (
         SELECT room_type_id, COUNT(*) AS review_count, AVG(rating) AS average_rating
         FROM reviews
         GROUP BY room_type_id
       ) rv ON rv.room_type_id = rt.id
       WHERE r.id = ?`,
      [roomId]
    );

    if (!row) {
      return res.status(404).json({ message: 'Không tìm thấy phòng yêu cầu.' });
    }

    const bookedRanges = await db.all(
      `SELECT check_in, check_out, status
       FROM bookings
       WHERE room_id = ?
         AND status NOT IN ('cancelled', 'completed', 'no_show')
         AND check_out >= ?
       ORDER BY check_in ASC`,
      [roomId, getTodayIsoDate()]
    );

    return res.json({
      room: formatRoom(row),
      booked_ranges: bookedRanges,
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  listRoomTypes,
  createRoomType,
  updateRoomType,
  deleteRoomType,
  listRooms,
  getRoomById,
};
