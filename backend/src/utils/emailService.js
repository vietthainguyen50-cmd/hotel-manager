const nodemailer = require('nodemailer');

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getFirstClientOrigin() {
  const first = (process.env.CLIENT_URL || 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)[0];
  return (first || 'http://localhost:5173').replace(/\/+$/, '');
}

function isSmtpConfigured() {
  return Boolean(
    String(process.env.SMTP_HOST || '').trim() &&
      String(process.env.SMTP_USER || '').trim() &&
      String(process.env.SMTP_PASS || '').trim()
  );
}

function maskEmail(email) {
  const str = String(email || '').trim();
  const atIdx = str.indexOf('@');
  if (atIdx <= 1) return str ? '***' : '';
  const local = str.slice(0, atIdx);
  const domain = str.slice(atIdx);
  return `${local.slice(0, 2)}${'*'.repeat(Math.max(2, local.length - 2))}${domain}`;
}

function getSmtpStatus() {
  const configured = isSmtpConfigured();
  const host = String(process.env.SMTP_HOST || '').trim();
  const port = Number(process.env.SMTP_PORT || 587);
  const secure = String(process.env.SMTP_SECURE || 'false').toLowerCase() === 'true';
  return {
    configured,
    mode: configured ? 'smtp' : 'console_preview',
    host: host || null,
    port: Number.isFinite(port) ? port : 587,
    secure,
    from: getFromAddress(),
    user_masked: configured ? maskEmail(process.env.SMTP_USER) : null,
  };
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
  const explicitFrom = String(process.env.SMTP_FROM || '').trim();
  if (explicitFrom) return explicitFrom;
  const smtpUser = String(process.env.SMTP_USER || '').trim();
  if (smtpUser) return `Aurora Hotel <${smtpUser}>`;
  return 'Aurora Hotel <no-reply@aurorahotel.com>';
}

function isPlaceholderEmail(email) {
  const normalized = String(email || '').trim().toLowerCase();
  return !normalized || normalized.endsWith('@guest.local');
}

function formatVnd(amount) {
  return `${Math.round(Number(amount) || 0).toLocaleString('vi-VN')}đ`;
}

function formatRoomLabel(booking) {
  return booking?.room_number
    ? `Phòng ${booking.room_number}${booking.room_type_name ? ` (${booking.room_type_name})` : ''}`
    : booking?.room_type_name || 'Phòng đã chọn';
}

function buildEmailLayout({ title, accentColor = '#0194F3', bodyHtml }) {
  return `
    <div style="background:#f7f9fa;padding:24px 12px;font-family:Arial,Helvetica,sans-serif;color:#03121a;">
      <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden;">
        <div style="background:${escapeHtml(accentColor)};padding:18px 24px;color:#ffffff;">
          <div style="font-size:12px;letter-spacing:0.08em;text-transform:uppercase;opacity:0.9;">Aurora Hotel</div>
          <h2 style="margin:6px 0 0;font-size:20px;line-height:1.3;">${escapeHtml(title)}</h2>
        </div>
        <div style="padding:24px;font-size:14px;line-height:1.65;color:#1e293b;">
          ${bodyHtml}
        </div>
        <div style="padding:14px 24px;background:#f8fafc;border-top:1px solid #e5e7eb;font-size:12px;color:#64748b;">
          Email tự động từ hệ thống Aurora Hotel. Vui lòng không chia sẻ liên kết bảo mật trong email này.
        </div>
      </div>
    </div>
  `;
}

function buildBookingSummaryTable(booking) {
  const roomLabel = formatRoomLabel(booking);
  const checkIn = booking?.check_in || '';
  const checkOut = booking?.check_out || '';
  const totalPrice = formatVnd(booking?.total_price);
  const discountRow =
    Number(booking?.discount_amount || 0) > 0
      ? `<tr>
          <td style="padding:6px 0;color:#64748b;border-bottom:1px solid #f1f5f9;">Giảm giá${booking?.voucher_code ? ` (${escapeHtml(booking.voucher_code)})` : ''}</td>
          <td style="padding:6px 0;text-align:right;font-weight:600;color:#059669;border-bottom:1px solid #f1f5f9;">-${escapeHtml(formatVnd(booking.discount_amount))}</td>
        </tr>`
      : '';

  return `
    <table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:14px;">
      <tr>
        <td style="padding:6px 0;color:#64748b;border-bottom:1px solid #f1f5f9;">Mã đơn</td>
        <td style="padding:6px 0;text-align:right;font-weight:600;border-bottom:1px solid #f1f5f9;">#${escapeHtml(booking?.id ?? '')}</td>
      </tr>
      <tr>
        <td style="padding:6px 0;color:#64748b;border-bottom:1px solid #f1f5f9;">Phòng</td>
        <td style="padding:6px 0;text-align:right;font-weight:600;border-bottom:1px solid #f1f5f9;">${escapeHtml(roomLabel)}</td>
      </tr>
      <tr>
        <td style="padding:6px 0;color:#64748b;border-bottom:1px solid #f1f5f9;">Nhận phòng</td>
        <td style="padding:6px 0;text-align:right;border-bottom:1px solid #f1f5f9;">${escapeHtml(checkIn)}</td>
      </tr>
      <tr>
        <td style="padding:6px 0;color:#64748b;border-bottom:1px solid #f1f5f9;">Trả phòng</td>
        <td style="padding:6px 0;text-align:right;border-bottom:1px solid #f1f5f9;">${escapeHtml(checkOut)}</td>
      </tr>
      ${discountRow}
      <tr>
        <td style="padding:8px 0 0;color:#03121a;font-weight:700;">Tổng thanh toán</td>
        <td style="padding:8px 0 0;text-align:right;font-weight:800;color:#ff5e1f;font-size:16px;">${escapeHtml(totalPrice)}</td>
      </tr>
    </table>
  `;
}

async function sendEmail({ to, subject, text, html, previewTag, allowTestSkip = true }) {
  if (!to || isPlaceholderEmail(to)) {
    return { delivered: false, skipped: true, error: 'Missing or placeholder recipient email.' };
  }

  if (!isSmtpConfigured() || (allowTestSkip && process.env.NODE_ENV === 'test')) {
    if (process.env.NODE_ENV !== 'test') {
      console.log(`[Email Preview] ${previewTag} -> ${to} | ${subject}`);
    }
    return { delivered: false, mode: 'console_preview' };
  }

  try {
    const transporter = getTransporter();
    const info = await transporter.sendMail({
      from: getFromAddress(),
      to: String(to).trim(),
      subject,
      text,
      html,
    });
    return { delivered: true, mode: 'smtp', messageId: info.messageId };
  } catch (err) {
    console.error('[Email Service Error]', err.message);
    return { delivered: false, mode: 'smtp', error: err.message };
  }
}

async function sendBookingConfirmationEmail({ to, guestName, booking }) {
  const bookingId = booking?.id ?? '';
  const roomLabel = formatRoomLabel(booking);
  const myBookingsUrl = `${getFirstClientOrigin()}/my-bookings`;

  const subject = `[Aurora Hotel] Đã ghi nhận đơn đặt phòng #${bookingId}`;
  const text = [
    `Xin chào ${guestName || 'Quý khách'},`,
    '',
    `Đơn đặt phòng #${bookingId} của quý khách tại Aurora Hotel đã được ghi nhận.`,
    `- Hạng/số phòng: ${roomLabel}`,
    `- Nhận phòng: ${booking?.check_in || ''}`,
    `- Trả phòng: ${booking?.check_out || ''}`,
    `- Tổng thanh toán: ${formatVnd(booking?.total_price)}`,
    `- Theo dõi đơn: ${myBookingsUrl}`,
    '',
    'Cảm ơn quý khách đã lựa chọn Aurora Hotel!',
  ].join('\n');

  const html = buildEmailLayout({
    title: `Đã ghi nhận đặt phòng #${bookingId}`,
    bodyHtml: `
      <p>Xin chào <strong>${escapeHtml(guestName || 'Quý khách')}</strong>,</p>
      <p>Đơn đặt phòng của quý khách tại <strong>Aurora Hotel</strong> đã được tiếp nhận và đang chờ lễ tân xác nhận.</p>
      ${buildBookingSummaryTable(booking)}
      <p style="margin:20px 0;">
        <a href="${escapeHtml(myBookingsUrl)}" style="display:inline-block;padding:10px 20px;background:#0194f3;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:700;">
          Xem đơn đặt phòng
        </a>
      </p>
      <p style="margin:0;">Cảm ơn quý khách đã lựa chọn Aurora Hotel!</p>
    `,
  });

  return sendEmail({
    to,
    subject,
    text,
    html,
    previewTag: `BookingConfirmation #${bookingId}`,
  });
}

async function sendBookingStatusEmail({ to, guestName, booking, eventType }) {
  const bookingId = booking?.id ?? '';
  const roomLabel = formatRoomLabel(booking);
  const myBookingsUrl = `${getFirstClientOrigin()}/my-bookings`;

  const templates = {
    confirmed: {
      subject: `[Aurora Hotel] Đơn đặt phòng #${bookingId} đã được xác nhận`,
      title: `Đơn #${bookingId} đã được xác nhận`,
      accentColor: '#0194F3',
      intro: 'Tin vui! Đơn đặt phòng của quý khách đã được lễ tân Aurora Hotel xác nhận. Hẹn gặp quý khách trong ngày nhận phòng.',
      ctaLabel: 'Xem chi tiết đơn',
      textNote: 'Giờ nhận phòng từ 14:00, trả phòng trước 12:00.',
    },
    paid: {
      subject: `[Aurora Hotel] Xác nhận thanh toán thành công đơn #${bookingId}`,
      title: `Thanh toán thành công đơn #${bookingId}`,
      accentColor: '#059669',
      intro: 'Chúng tôi đã nhận được đầy đủ thanh toán cho đơn đặt phòng của quý khách. Chúc quý khách có kỳ nghỉ tuyệt vời!',
      ctaLabel: 'Xem hóa đơn điện tử',
      textNote: 'Bạn có thể xem và in hóa đơn A4 trong mục Đơn đặt phòng của tôi.',
    },
    cancelled: {
      subject: `[Aurora Hotel] Thông báo hủy đơn đặt phòng #${bookingId}`,
      title: `Đơn #${bookingId} đã bị hủy`,
      accentColor: '#E11D48',
      intro: 'Đơn đặt phòng dưới đây đã được hủy trên hệ thống. Nếu bạn cần hỗ trợ hoàn tiền hoặc đặt lại phòng, vui lòng liên hệ lễ tân.',
      ctaLabel: 'Kiểm tra lịch sử đơn',
      textNote: 'Nếu có mã giảm giá dùng 1 lượt/tài khoản, lượt dùng đã được hoàn lại.',
    },
    completed: {
      subject: `[Aurora Hotel] Cảm ơn quý khách đã lưu trú (Đơn #${bookingId})`,
      title: 'Cảm ơn quý khách đã lưu trú!',
      accentColor: '#4F46E5',
      intro: 'Quý khách đã hoàn tất thủ tục trả phòng. Chúng tôi rất mong được lắng nghe cảm nhận của quý khách để phục vụ ngày càng tốt hơn.',
      ctaLabel: 'Đánh giá kỳ nghỉ ngay',
      textNote: 'Hãy chia sẻ đánh giá của bạn tại mục Đơn đặt phòng của tôi.',
    },
  };

  const tpl = templates[eventType];
  if (!tpl) {
    return { delivered: false, skipped: true, error: `Unsupported eventType: ${eventType}` };
  }

  const text = [
    `Xin chào ${guestName || 'Quý khách'},`,
    '',
    tpl.intro,
    `- Mã đơn: #${bookingId}`,
    `- Phòng: ${roomLabel}`,
    `- Nhận phòng: ${booking?.check_in || ''}`,
    `- Trả phòng: ${booking?.check_out || ''}`,
    `- Tổng thanh toán: ${formatVnd(booking?.total_price)}`,
    tpl.textNote,
    `- Truy cập: ${myBookingsUrl}`,
  ].join('\n');

  const html = buildEmailLayout({
    title: tpl.title,
    accentColor: tpl.accentColor,
    bodyHtml: `
      <p>Xin chào <strong>${escapeHtml(guestName || 'Quý khách')}</strong>,</p>
      <p>${escapeHtml(tpl.intro)}</p>
      ${buildBookingSummaryTable(booking)}
      <p style="font-size:13px;color:#64748b;">${escapeHtml(tpl.textNote)}</p>
      <p style="margin:20px 0 0;">
        <a href="${escapeHtml(myBookingsUrl)}" style="display:inline-block;padding:10px 20px;background:${escapeHtml(tpl.accentColor)};color:#ffffff;text-decoration:none;border-radius:8px;font-weight:700;">
          ${escapeHtml(tpl.ctaLabel)}
        </a>
      </p>
    `,
  });

  return sendEmail({
    to,
    subject: tpl.subject,
    text,
    html,
    previewTag: `BookingStatus:${eventType} #${bookingId}`,
  });
}

async function sendEmailVerificationEmail({ to, fullName, verifyUrl }) {
  const subject = '[Aurora Hotel] Xác minh địa chỉ email tài khoản';
  const text = [
    `Xin chào ${fullName || 'Quý khách'},`,
    '',
    'Cảm ơn bạn đã đăng ký tài khoản tại Aurora Hotel.',
    `Vui lòng nhấn vào liên kết sau để xác minh email (có hiệu lực 24 giờ): ${verifyUrl}`,
    '',
    'Nếu bạn không tạo tài khoản này, vui lòng bỏ qua email.',
  ].join('\n');

  const html = buildEmailLayout({
    title: 'Xác minh địa chỉ email',
    bodyHtml: `
      <p>Xin chào <strong>${escapeHtml(fullName || 'Quý khách')}</strong>,</p>
      <p>Cảm ơn bạn đã đăng ký tài khoản tại <strong>Aurora Hotel</strong>. Vui lòng xác minh email để đảm bảo nhận đầy đủ thông báo đặt phòng và ưu đãi.</p>
      <p style="margin:20px 0;">
        <a href="${escapeHtml(verifyUrl)}" style="display:inline-block;padding:10px 22px;background:#0194f3;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:700;">
          Xác minh email ngay
        </a>
      </p>
      <p style="font-size:12px;color:#64748b;word-break:break-all;">Liên kết có hiệu lực trong 24 giờ. Nếu nút không hoạt động, hãy dán URL sau vào trình duyệt: ${escapeHtml(verifyUrl)}</p>
    `,
  });

  return sendEmail({
    to,
    subject,
    text,
    html,
    previewTag: `EmailVerify (${verifyUrl})`,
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

  const html = buildEmailLayout({
    title: 'Đặt lại mật khẩu',
    bodyHtml: `
      <p>Xin chào <strong>${escapeHtml(fullName || 'Quý khách')}</strong>,</p>
      <p>Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản Aurora Hotel của bạn. Liên kết có hiệu lực trong 30 phút.</p>
      <p style="margin:20px 0;">
        <a href="${escapeHtml(resetUrl)}" style="display:inline-block;padding:10px 22px;background:#0194f3;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:700;">
          Đặt lại mật khẩu
        </a>
      </p>
      <p style="font-size:12px;color:#64748b;word-break:break-all;">Hoặc sao chép liên kết: ${escapeHtml(resetUrl)}</p>
      <p style="font-size:12px;color:#64748b;">Nếu bạn không thực hiện yêu cầu này, vui lòng bỏ qua email này.</p>
    `,
  });

  return sendEmail({
    to,
    subject,
    text,
    html,
    previewTag: `PasswordReset (${resetUrl})`,
  });
}

async function sendTestEmail({ to }) {
  if (!isSmtpConfigured()) {
    return {
      delivered: false,
      mode: 'console_preview',
      error: 'Chưa cấu hình SMTP_HOST, SMTP_USER, SMTP_PASS trong backend/.env.',
    };
  }

  const sentAt = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
  const subject = '[Aurora Hotel] Kiểm tra kết nối Gmail SMTP thành công';
  const text = `Xin chào,\n\nĐây là email kiểm tra từ hệ thống Aurora Hotel gửi lúc ${sentAt}. Cấu hình SMTP đang hoạt động bình thường!`;
  const html = buildEmailLayout({
    title: 'Kết nối SMTP thành công',
    accentColor: '#059669',
    bodyHtml: `
      <p>Hệ thống <strong>Aurora Hotel</strong> đã gửi thành công email kiểm tra qua máy chủ SMTP thật.</p>
      <p style="font-size:13px;color:#475569;">Thời gian gửi: <strong>${escapeHtml(sentAt)}</strong><br/>Máy chủ: <strong>${escapeHtml(process.env.SMTP_HOST)}:${escapeHtml(process.env.SMTP_PORT || 587)}</strong></p>
    `,
  });

  return sendEmail({
    to,
    subject,
    text,
    html,
    previewTag: 'SmtpTest',
    allowTestSkip: false,
  });
}

module.exports = {
  escapeHtml,
  isSmtpConfigured,
  getSmtpStatus,
  sendBookingConfirmationEmail,
  sendBookingStatusEmail,
  sendEmailVerificationEmail,
  sendPasswordResetEmail,
  sendTestEmail,
};
