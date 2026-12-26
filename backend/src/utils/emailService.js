const nodemailer = require('nodemailer');

function isSmtpConfigured() {
  return Boolean(
    String(process.env.SMTP_HOST || '').trim() &&
      String(process.env.SMTP_USER || '').trim() &&
      String(process.env.SMTP_PASS || '').trim()
  );
}

function getTransporter() {
  const port = Number(process.env.SMTP_PORT || 587);
  const secure = String(process.env.SMTP_SECURE || 'false').toLowerCase() === 'true';

  return nodemailer.createTransport({
    host: String(process.env.SMTP_HOST).trim(),
    port: Number.isFinite(port) ? port : 587,
    secure,
    auth: {
      user: String(process.env.SMTP_USER).trim(),
      pass: String(process.env.SMTP_PASS).trim(),
    },
  });
}

function getFromAddress() {
  return (
    String(process.env.SMTP_FROM || '').trim() ||
    'Aurora Hotel <no-reply@aurorahotel.com>'
  );
}

function formatVnd(amount) {
  return `${Math.round(Number(amount) || 0).toLocaleString('vi-VN')}đ`;
}

async function sendEmail({ to, subject, text, html, previewTag }) {
  if (!to) {
    return { delivered: false, error: 'Missing recipient email address.' };
  }

  if (!isSmtpConfigured() || process.env.NODE_ENV === 'test') {
    if (process.env.NODE_ENV !== 'test') {
      console.log(`[Email Preview] ${previewTag} -> ${to} | ${subject}`);
    }
    return { delivered: false, mode: 'console_preview' };
  }

  try {
    const transporter = getTransporter();
    const info = await transporter.sendMail({
      from: getFromAddress(),
      to,
      subject,
      text,
      html,
    });
    return { delivered: true, messageId: info.messageId };
  } catch (err) {
    console.error('[Email Service Error]', err.message);
    return { delivered: false, error: err.message };
  }
}

async function sendBookingConfirmationEmail({ to, guestName, booking }) {
  const bookingId = booking?.id ?? '';
  const roomLabel = booking?.room_number
    ? `Phòng ${booking.room_number}${booking.room_type_name ? ` (${booking.room_type_name})` : ''}`
    : booking?.room_type_name || 'Phòng đã chọn';
  const checkIn = booking?.check_in || '';
  const checkOut = booking?.check_out || '';
  const totalPrice = formatVnd(booking?.total_price);

  const subject = `[Aurora Hotel] Xác nhận đặt phòng #${bookingId}`;
  const text = [
    `Xin chào ${guestName || 'Quý khách'},`,
    '',
    `Đơn đặt phòng #${bookingId} của quý khách tại Aurora Hotel đã được ghi nhận.`,
    `- Hạng/số phòng: ${roomLabel}`,
    `- Nhận phòng: ${checkIn}`,
    `- Trả phòng: ${checkOut}`,
    `- Tổng thanh toán: ${totalPrice}`,
    '',
    'Cảm ơn quý khách đã lựa chọn Aurora Hotel!',
  ].join('\n');

  const html = `
    <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #1e293b; max-width: 560px; margin: 0 auto;">
      <h2 style="color: #0264c8; margin-bottom: 8px;">Xác nhận đặt phòng #${bookingId}</h2>
      <p>Xin chào <strong>${guestName || 'Quý khách'}</strong>,</p>
      <p>Đơn đặt phòng của quý khách tại <strong>Aurora Hotel</strong> đã được ghi nhận với thông tin:</p>
      <table style="width: 100%; border-collapse: collapse; margin: 16px 0;">
        <tr><td style="padding: 6px 0; color: #64748b;">Phòng</td><td style="padding: 6px 0; font-weight: 600;">${roomLabel}</td></tr>
        <tr><td style="padding: 6px 0; color: #64748b;">Nhận phòng</td><td style="padding: 6px 0;">${checkIn}</td></tr>
        <tr><td style="padding: 6px 0; color: #64748b;">Trả phòng</td><td style="padding: 6px 0;">${checkOut}</td></tr>
        <tr><td style="padding: 6px 0; color: #64748b;">Tổng thanh toán</td><td style="padding: 6px 0; font-weight: 700; color: #ff5e1f;">${totalPrice}</td></tr>
      </table>
      <p>Cảm ơn quý khách đã lựa chọn Aurora Hotel!</p>
    </div>
  `;

  return sendEmail({
    to,
    subject,
    text,
    html,
    previewTag: `BookingConfirmation #${bookingId}`,
  });
}

async function sendPasswordResetEmail({ to, fullName, resetUrl }) {
  const subject = '[Aurora Hotel] Yêu cầu đặt lại mật khẩu';
  const text = [
    `Xin chào ${fullName || 'Quý khách'},`,
    '',
    'Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản Aurora Hotel của bạn.',
    `Vui lòng truy cập liên kết sau để đặt lại mật khẩu: ${resetUrl}`,
    '',
    'Nếu bạn không yêu cầu thay đổi này, vui lòng bỏ qua email này.',
  ].join('\n');

  const html = `
    <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #1e293b; max-width: 560px; margin: 0 auto;">
      <h2 style="color: #0264c8; margin-bottom: 8px;">Đặt lại mật khẩu</h2>
      <p>Xin chào <strong>${fullName || 'Quý khách'}</strong>,</p>
      <p>Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản Aurora Hotel của bạn.</p>
      <p style="margin: 20px 0;">
        <a href="${resetUrl}" style="display: inline-block; padding: 10px 20px; background: #0264c8; color: #ffffff; text-decoration: none; border-radius: 6px; font-weight: 600;">
          Đặt lại mật khẩu
        </a>
      </p>
      <p style="font-size: 13px; color: #64748b;">Hoặc sao chép liên kết: ${resetUrl}</p>
      <p style="font-size: 13px; color: #64748b;">Nếu bạn không thực hiện yêu cầu này, vui lòng bỏ qua email này.</p>
    </div>
  `;

  return sendEmail({
    to,
    subject,
    text,
    html,
    previewTag: `PasswordReset (${resetUrl})`,
  });
}

module.exports = {
  isSmtpConfigured,
  sendBookingConfirmationEmail,
  sendPasswordResetEmail,
};
