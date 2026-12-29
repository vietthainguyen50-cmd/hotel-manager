const { getDb } = require('../../config/db');
const { logAudit } = require('../../utils/auditLogger');
const {
  getSmtpStatus,
  sendTestEmail,
} = require('../../utils/emailService');

/**
 * GET /api/admin/email/status (admin only)
 */
async function getEmailStatus(req, res) {
  return res.json(getSmtpStatus());
}

/**
 * POST /api/admin/email/test (admin only)
 */
async function sendAdminTestEmail(req, res, next) {
  try {
    const rawTo = req.body?.to !== undefined ? String(req.body.to).trim() : String(req.user.email || '').trim();
    const to = rawTo.toLowerCase();

    if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
      return res.status(400).json({ message: 'Vui lòng nhập địa chỉ email nhận thử hợp lệ.' });
    }

    const result = await sendTestEmail({ to });
    const db = await getDb();

    if (!result.delivered) {
      await logAudit(db, req.user, {
        action: 'email.test',
        entityType: 'system',
        entityId: null,
        summary: `Gửi email thử SMTP tới ${to} thất bại`,
        metadata: { to, mode: result.mode, error: result.error || null },
      });

      const statusCode = result.mode === 'console_preview' ? 400 : 502;
      return res.status(statusCode).json({
        delivered: false,
        message: result.error || 'Không thể gửi email kiểm tra qua SMTP.',
        status: getSmtpStatus(),
      });
    }

    await logAudit(db, req.user, {
      action: 'email.test',
      entityType: 'system',
      entityId: null,
      summary: `Gửi email thử SMTP thành công tới ${to}`,
      metadata: { to, messageId: result.messageId || null },
    });

    return res.json({
      delivered: true,
      message: `Đã gửi email kiểm tra thành công tới ${to}! Vui lòng kiểm tra hộp thư.`,
      message_id: result.messageId,
      status: getSmtpStatus(),
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  getEmailStatus,
  sendAdminTestEmail,
};
