const crypto = require('crypto');
const { getDb, withTransaction } = require('../config/db');
const { logAudit } = require('../utils/auditLogger');
const { sendBookingStatusEmail } = require('../utils/emailService');
const {
  syncBookingPaymentSummary,
  getBookingDetailWithCharges,
} = require('./admin/adminShared');

function isSimulatorEnabled() {
  return (
    process.env.NODE_ENV !== 'production' ||
    String(process.env.ENABLE_WEBHOOK_SIMULATOR || '').toLowerCase() === 'true'
  );
}

/**
 * GET /api/payments/vietqr-config (public)
 */
function getVietQrConfig(req, res) {
  return res.json({
    bank_id: String(process.env.VIETQR_BANK_ID || 'MB').trim() || 'MB',
    account_no: String(process.env.VIETQR_ACCOUNT_NO || '0123456789').trim() || '0123456789',
    account_name: String(process.env.VIETQR_ACCOUNT_NAME || 'HOTEL DEMO').trim() || 'HOTEL DEMO',
    webhook_enabled: Boolean(String(process.env.PAYMENT_WEBHOOK_SECRET || '').trim()),
    simulator_enabled: isSimulatorEnabled(),
  });
}

function extractWebhookSecret(req) {
  const headerSecret = req.headers['x-webhook-secret'];
  if (headerSecret && typeof headerSecret === 'string') {
    return headerSecret.trim();
  }
  const authHeader = req.headers.authorization;
  if (authHeader && typeof authHeader === 'string') {
    const match = /^Apikey\s+(.+)$/i.exec(authHeader.trim());
    if (match) {
      return match[1].trim();
    }
  }
  return '';
}

function verifySecretConstantTime(provided, expected) {
  if (!expected || !provided) return false;
  const providedBuf = Buffer.from(provided, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

/**
 * Shared internal webhook processor with idempotency on external_ref.
 */
async function processWebhookPayment({ bookingId, amount, externalRef, content, note }) {
  const numericBookingId = Number(bookingId);
  const numericAmount = Number(amount);
  const normalizedRef =
    externalRef !== undefined && externalRef !== null && String(externalRef).trim() !== ''
      ? String(externalRef).trim()
      : null;

  if (!Number.isInteger(numericBookingId) || numericBookingId < 1) {
    const err = new Error('Mã đơn đặt phòng không hợp lệ.');
    err.statusCode = 400;
    throw err;
  }
  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    const err = new Error('Số tiền thanh toán webhook phải lớn hơn 0.');
    err.statusCode = 400;
    throw err;
  }

  return withTransaction(async (db) => {
    if (normalizedRef) {
      const existingTx = await db.get(
        'SELECT * FROM payment_transactions WHERE external_ref = ? LIMIT 1',
        [normalizedRef]
      );
      if (existingTx) {
        return {
          duplicate: true,
          booking_id: existingTx.booking_id,
          payment: existingTx,
        };
      }
    }

    const booking = await db.get('SELECT * FROM bookings WHERE id = ?', [numericBookingId]);
    if (!booking) {
      const err = new Error(`Không tìm thấy đơn đặt phòng #${numericBookingId}.`);
      err.statusCode = 404;
      throw err;
    }

    if (['cancelled', 'no_show'].includes(booking.status)) {
      const err = new Error(
        `Đơn đặt phòng #${numericBookingId} đã hủy hoặc khách không đến.`
      );
      err.statusCode = 400;
      throw err;
    }

    const txAgg = await db.get(
      `SELECT
         COALESCE(SUM(CASE WHEN type IN ('deposit', 'payment') THEN amount ELSE 0 END), 0) AS total_paid,
         COALESCE(SUM(CASE WHEN type = 'refund' THEN amount ELSE 0 END), 0) AS total_refunded
       FROM payment_transactions
       WHERE booking_id = ?`,
      [numericBookingId]
    );
    const currentPaid = Math.max(
      0,
      Number(txAgg.total_paid || 0) - Number(txAgg.total_refunded || 0)
    );
    const totalPrice = Number(booking.total_price || 0);
    const remaining = Math.max(0, totalPrice - currentPaid);

    const txType = numericAmount >= remaining ? 'payment' : 'deposit';
    const txNote =
      note || (content ? `Webhook chuyển khoản: ${String(content).slice(0, 120)}` : 'Thanh toán qua Webhook VietQR');

    const insertResult = await db.run(
      `INSERT INTO payment_transactions (booking_id, type, amount, method, note, external_ref, created_by)
       VALUES (?, ?, ?, 'transfer', ?, ?, NULL)`,
      [numericBookingId, txType, numericAmount, txNote, normalizedRef]
    );

    const summary = await syncBookingPaymentSummary(db, numericBookingId);
    await db.run("UPDATE payments SET method = 'transfer' WHERE booking_id = ?", [
      numericBookingId,
    ]);

    let autoConfirmed = false;
    if (
      booking.status === 'pending' &&
      (summary.status === 'paid' || summary.status === 'partial')
    ) {
      await db.run("UPDATE bookings SET status = 'confirmed' WHERE id = ?", [
        numericBookingId,
      ]);
      autoConfirmed = true;
    }

    const payment = await db.get('SELECT * FROM payment_transactions WHERE id = ?', [
      insertResult.lastID,
    ]);
    const updatedBooking = await getBookingDetailWithCharges(db, numericBookingId);

    await logAudit(db, null, {
      action: 'payment.webhook',
      entityType: 'booking',
      entityId: numericBookingId,
      summary: `Webhook ghi nhận ${Math.round(numericAmount).toLocaleString('vi-VN')}đ cho đơn #${numericBookingId}${autoConfirmed ? ' (tự động xác nhận)' : ''}`,
      metadata: {
        amount: numericAmount,
        type: txType,
        external_ref: normalizedRef,
        content: content || null,
        payment_status: summary.status,
        auto_confirmed: autoConfirmed,
      },
    });

    return {
      duplicate: false,
      booking_id: numericBookingId,
      auto_confirmed: autoConfirmed,
      payment,
      summary,
      booking: updatedBooking,
    };
  });
}

/**
 * POST /api/webhooks/payment (webhook secret protected)
 */
async function handlePaymentWebhook(req, res, next) {
  try {
    const expectedSecret = String(process.env.PAYMENT_WEBHOOK_SECRET || '').trim();
    const providedSecret = extractWebhookSecret(req);

    if (!verifySecretConstantTime(providedSecret, expectedSecret)) {
      return res.status(401).json({ message: 'Webhook secret không hợp lệ.' });
    }

    const body = req.body || {};
    const content = String(
      body.content ?? body.description ?? body.transferContent ?? ''
    ).trim();

    let bookingId = null;
    if (body.booking_id !== undefined && body.booking_id !== null && body.booking_id !== '') {
      bookingId = Number(body.booking_id);
    } else {
      const match = /DATPHONG(\d+)/i.exec(content);
      if (match) {
        bookingId = Number(match[1]);
      }
    }

    const amount = Number(body.transferAmount ?? body.amount);
    const rawRef = body.referenceCode ?? body.transaction_id ?? body.id;
    const externalRef =
      rawRef !== undefined && rawRef !== null && String(rawRef).trim() !== ''
        ? String(rawRef).trim()
        : null;

    if (!externalRef) {
      return res.status(400).json({
        message: 'Thiếu mã tham chiếu giao dịch (referenceCode hoặc transaction_id).',
      });
    }
    if (!Number.isInteger(bookingId) || bookingId < 1) {
      return res.status(400).json({
        message: 'Không xác định được mã đơn đặt phòng (DATPHONG<id>).',
      });
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ message: 'Số tiền chuyển khoản không hợp lệ.' });
    }

    const result = await processWebhookPayment({
      bookingId,
      amount,
      externalRef,
      content,
    });

    if (!result.duplicate && result.booking?.guest_email) {
      if (result.summary?.status === 'paid') {
        sendBookingStatusEmail({
          to: result.booking.guest_email,
          guestName: result.booking.guest_name,
          booking: result.booking,
          eventType: 'paid',
        }).catch(() => {});
      } else if (result.auto_confirmed) {
        sendBookingStatusEmail({
          to: result.booking.guest_email,
          guestName: result.booking.guest_name,
          booking: result.booking,
          eventType: 'confirmed',
        }).catch(() => {});
      }
    }

    return res.json({
      success: true,
      ...result,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ message: error.message });
    }
    return next(error);
  }
}

/**
 * POST /api/admin/bookings/:id/simulate-webhook (admin/staff, non-production or ENABLE_WEBHOOK_SIMULATOR=true)
 */
async function simulateBookingWebhook(req, res, next) {
  try {
    if (!isSimulatorEnabled()) {
      return res.status(403).json({
        message: 'Tính năng mô phỏng webhook đang bị tắt trên môi trường production.',
      });
    }

    const bookingId = Number(req.params.id);
    if (!Number.isInteger(bookingId) || bookingId < 1) {
      return res.status(400).json({ message: 'Mã đơn đặt phòng không hợp lệ.' });
    }

    const db = await getDb();
    const booking = await getBookingDetailWithCharges(db, bookingId);
    if (!booking) {
      return res.status(404).json({ message: 'Không tìm thấy đơn đặt phòng.' });
    }

    const remaining = Number(booking.remaining_amount || 0);
    const requestedAmount =
      req.body && req.body.amount !== undefined && req.body.amount !== null && req.body.amount !== ''
        ? Number(req.body.amount)
        : remaining;

    if (!Number.isFinite(requestedAmount) || requestedAmount <= 0) {
      return res.status(400).json({
        message: 'Đơn đặt phòng đã thanh toán đủ hoặc số tiền mô phỏng không hợp lệ.',
      });
    }

    const externalRef = `SIM-${bookingId}-${Date.now()}`;
    const result = await processWebhookPayment({
      bookingId,
      amount: requestedAmount,
      externalRef,
      content: `DATPHONG${bookingId} SIMULATE`,
      note: `Mô phỏng thanh toán VietQR (${req.user?.full_name || 'Admin'})`,
    });

    if (!result.duplicate && result.booking?.guest_email) {
      if (result.summary?.status === 'paid') {
        sendBookingStatusEmail({
          to: result.booking.guest_email,
          guestName: result.booking.guest_name,
          booking: result.booking,
          eventType: 'paid',
        }).catch(() => {});
      } else if (result.auto_confirmed) {
        sendBookingStatusEmail({
          to: result.booking.guest_email,
          guestName: result.booking.guest_name,
          booking: result.booking,
          eventType: 'confirmed',
        }).catch(() => {});
      }
    }

    return res.json({
      message: result.duplicate
        ? 'Giao dịch mô phỏng đã được ghi nhận trước đó.'
        : 'Đã mô phỏng thanh toán VietQR thành công.',
      ...result,
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ message: error.message });
    }
    return next(error);
  }
}

module.exports = {
  getVietQrConfig,
  processWebhookPayment,
  handlePaymentWebhook,
  simulateBookingWebhook,
};
