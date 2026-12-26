const { getDb } = require('../config/db');
const { logAudit } = require('../utils/auditLogger');

/**
 * GET /api/reviews?room_type_id=<id>
 */
async function listReviews(req, res, next) {
  try {
    const rawRoomTypeId = req.query.room_type_id;
    let roomTypeId = null;

    if (rawRoomTypeId !== undefined && rawRoomTypeId !== '') {
      roomTypeId = Number(rawRoomTypeId);
      if (!Number.isInteger(roomTypeId) || roomTypeId < 1) {
        return res.status(400).json({ message: 'Mã loại phòng không hợp lệ.' });
      }
    }

    const db = await getDb();
    const whereClause = roomTypeId ? 'WHERE rv.room_type_id = ?' : '';
    const params = roomTypeId ? [roomTypeId] : [];

    const [reviews, summaryRow] = await Promise.all([
      db.all(
        `SELECT
           rv.id,
           rv.booking_id,
           rv.room_type_id,
           rv.rating,
           rv.comment,
           rv.created_at,
           u.full_name AS reviewer_name
         FROM reviews rv
         JOIN users u ON u.id = rv.user_id
         ${whereClause}
         ORDER BY rv.created_at DESC, rv.id DESC`,
        params
      ),
      db.get(
        `SELECT
           COUNT(*) AS total_reviews,
           AVG(rv.rating) AS average_rating
         FROM reviews rv
         ${whereClause}`,
        params
      ),
    ]);

    const totalReviews = Number(summaryRow?.total_reviews || 0);
    const averageRating =
      totalReviews > 0 && summaryRow?.average_rating !== null && summaryRow?.average_rating !== undefined
        ? Math.round(Number(summaryRow.average_rating) * 10) / 10
        : null;

    return res.json({
      reviews: reviews.map((row) => ({
        id: row.id,
        booking_id: row.booking_id,
        room_type_id: row.room_type_id,
        rating: Number(row.rating),
        comment: row.comment || '',
        created_at: row.created_at,
        reviewer_name: row.reviewer_name,
      })),
      summary: {
        average_rating: averageRating,
        total_reviews: totalReviews,
      },
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * POST /api/reviews (authenticated)
 */
async function createReview(req, res, next) {
  try {
    const bookingId = Number(req.body.booking_id);
    const rating = Number(req.body.rating);
    const comment =
      req.body.comment !== undefined && req.body.comment !== null
        ? String(req.body.comment).trim()
        : '';

    if (!Number.isInteger(bookingId) || bookingId < 1) {
      return res.status(400).json({ message: 'Mã đơn đặt phòng không hợp lệ.' });
    }

    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return res.status(400).json({ message: 'Điểm đánh giá phải là số nguyên từ 1 đến 5.' });
    }

    if (comment.length > 1000) {
      return res.status(400).json({ message: 'Nội dung đánh giá không được vượt quá 1.000 ký tự.' });
    }

    const db = await getDb();
    const booking = await db.get(
      `SELECT b.id, b.user_id, b.status, r.room_type_id
       FROM bookings b
       JOIN rooms r ON r.id = b.room_id
       WHERE b.id = ?`,
      [bookingId]
    );

    if (!booking) {
      return res.status(404).json({ message: 'Không tìm thấy đơn đặt phòng.' });
    }

    if (booking.user_id !== req.user.id) {
      return res.status(403).json({ message: 'Bạn không có quyền đánh giá đơn đặt phòng này.' });
    }

    if (booking.status !== 'completed') {
      return res.status(400).json({
        message: 'Chỉ có thể gửi đánh giá sau khi đơn đặt phòng đã hoàn tất.',
      });
    }

    const existing = await db.get(
      'SELECT id FROM reviews WHERE booking_id = ?',
      [bookingId]
    );
    if (existing) {
      return res.status(409).json({ message: 'Bạn đã đánh giá đơn đặt phòng này rồi.' });
    }

    const result = await db.run(
      `INSERT INTO reviews (booking_id, user_id, room_type_id, rating, comment)
       VALUES (?, ?, ?, ?, ?)`,
      [bookingId, req.user.id, booking.room_type_id, rating, comment || null]
    );

    const created = await db.get(
      `SELECT
         rv.id,
         rv.booking_id,
         rv.room_type_id,
         rv.rating,
         rv.comment,
         rv.created_at,
         u.full_name AS reviewer_name
       FROM reviews rv
       JOIN users u ON u.id = rv.user_id
       WHERE rv.id = ?`,
      [result.lastID]
    );

    return res.status(201).json({
      message: 'Cảm ơn bạn đã gửi đánh giá!',
      review: {
        ...created,
        rating: Number(created.rating),
        comment: created.comment || '',
      },
    });
  } catch (error) {
    if (
      error.code === 'SQLITE_CONSTRAINT' ||
      String(error.message || '').includes('UNIQUE constraint failed')
    ) {
      return res.status(409).json({ message: 'Bạn đã đánh giá đơn đặt phòng này rồi.' });
    }
    return next(error);
  }
}

/**
 * DELETE /api/reviews/:id (admin only)
 */
async function deleteReview(req, res, next) {
  try {
    const reviewId = Number(req.params.id);
    if (!Number.isInteger(reviewId) || reviewId < 1) {
      return res.status(400).json({ message: 'Mã đánh giá không hợp lệ.' });
    }

    const db = await getDb();
    const existing = await db.get(
      'SELECT id, booking_id, room_type_id, rating FROM reviews WHERE id = ?',
      [reviewId]
    );
    if (!existing) {
      return res.status(404).json({ message: 'Không tìm thấy đánh giá cần xóa.' });
    }

    await db.run('DELETE FROM reviews WHERE id = ?', [reviewId]);
    await logAudit(db, req.user, {
      action: 'review.deleted',
      entityType: 'review',
      entityId: reviewId,
      summary: `Xóa đánh giá #${reviewId} (đơn #${existing.booking_id}, ${existing.rating} sao)`,
      metadata: {
        booking_id: existing.booking_id,
        room_type_id: existing.room_type_id,
        rating: existing.rating,
      },
    });

    return res.json({ message: 'Đã xóa đánh giá thành công.' });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  listReviews,
  createReview,
  deleteReview,
  adminDeleteReview: deleteReview,
};
