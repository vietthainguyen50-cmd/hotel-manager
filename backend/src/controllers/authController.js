const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { getDb, withTransaction } = require('../config/db');
const { JWT_SECRET } = require('../middlewares/authMiddleware');
const {
  isSmtpConfigured,
  sendEmailVerificationEmail,
  sendPasswordResetEmail,
} = require('../utils/emailService');
const googleAuth = require('../utils/googleAuth');

const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;

function validateNewPassword(password, label = 'Mật khẩu') {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `${label} phải có ít nhất ${MIN_PASSWORD_LENGTH} ký tự.`;
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return `${label} không được vượt quá ${MAX_PASSWORD_LENGTH} ký tự.`;
  }
  return null;
}

function getAvatarUploadDir() {
  return process.env.UPLOADS_DIR
    ? path.resolve(process.env.UPLOADS_DIR, 'avatars')
    : path.resolve(__dirname, '../../uploads/avatars');
}

function removeOldLocalAvatar(userId, oldAvatarUrl, nextAvatarUrl) {
  if (!oldAvatarUrl || oldAvatarUrl === nextAvatarUrl) return;
  if (typeof oldAvatarUrl !== 'string' || !oldAvatarUrl.startsWith('/uploads/avatars/')) return;
  const filename = path.basename(oldAvatarUrl);
  const ownedPattern = new RegExp(`^avatar-${userId}-\\d+\\.(jpg|png|webp|gif)$`);
  if (!ownedPattern.test(filename)) return;
  const targetPath = path.join(getAvatarUploadDir(), filename);
  fs.promises.unlink(targetPath).catch(() => {});
}

function sha256Hex(raw) {
  return crypto.createHash('sha256').update(String(raw)).digest('hex');
}

function getFirstClientOrigin() {
  const first = (process.env.CLIENT_URL || 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)[0];
  return (first || 'http://localhost:5173').replace(/\/+$/, '');
}

function toSqliteUtcDateTime(date) {
  return date.toISOString().replace('T', ' ').slice(0, 19);
}

function signToken(user) {
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      role: user.role,
      tv: Number(user.token_version ?? 0),
    },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

function sanitizeUser(user) {
  return {
    id: user.id,
    full_name: user.full_name,
    email: user.email,
    phone: user.phone || '',
    role: user.role,
    is_active: Number(user.is_active ?? 1),
    email_verified: Boolean(Number(user.email_verified ?? 0)),
    google_linked: Boolean(user.google_id),
    avatar_url: user.avatar_url || null,
    created_at: user.created_at,
  };
}

async function createAndSendVerificationToken(db, user) {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = sha256Hex(rawToken);
  const expiresAt = toSqliteUtcDateTime(new Date(Date.now() + 24 * 60 * 60 * 1000));

  await db.run(
    `UPDATE email_verification_tokens
     SET used_at = CURRENT_TIMESTAMP
     WHERE user_id = ? AND used_at IS NULL`,
    [user.id]
  );

  await db.run(
    `INSERT INTO email_verification_tokens (user_id, token_hash, expires_at)
     VALUES (?, ?, ?)`,
    [user.id, tokenHash, expiresAt]
  );

  const verifyUrl = `${getFirstClientOrigin()}/verify-email?token=${encodeURIComponent(rawToken)}`;
  const emailResult = await sendEmailVerificationEmail({
    to: user.email,
    fullName: user.full_name,
    verifyUrl,
  });

  return { rawToken, verifyUrl, emailResult };
}

/**
 * POST /api/auth/register
 */
async function register(req, res, next) {
  try {
    const fullName = String(req.body.full_name || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const phone = String(req.body.phone || '').trim();

    if (!fullName || !email || !password) {
      return res.status(400).json({
        message: 'Vui lòng nhập đầy đủ họ tên, email và mật khẩu.',
      });
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ message: 'Địa chỉ email không hợp lệ.' });
    }

    const passwordError = validateNewPassword(password, 'Mật khẩu');
    if (passwordError) {
      return res.status(400).json({ message: passwordError });
    }

    const db = await getDb();
    const existing = await db.get('SELECT id FROM users WHERE email = ?', [email]);
    if (existing) {
      return res.status(409).json({
        message: 'Email này đã được đăng ký. Vui lòng sử dụng email khác.',
      });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const result = await db.run(
      `INSERT INTO users (full_name, email, password_hash, phone, role)
       VALUES (?, ?, ?, ?, 'guest')`,
      [fullName, email, passwordHash, phone || null]
    );

    const newUser = await db.get(
      'SELECT id, full_name, email, phone, role, is_active, email_verified, google_id, token_version, avatar_url, created_at FROM users WHERE id = ?',
      [result.lastID]
    );

    const token = signToken(newUser);
    const { verifyUrl, rawToken } = await createAndSendVerificationToken(db, newUser).catch(
      () => ({ verifyUrl: null, rawToken: null })
    );

    const responseBody = {
      message: 'Đăng ký tài khoản thành công. Vui lòng kiểm tra email để xác minh tài khoản.',
      token,
      user: sanitizeUser(newUser),
    };
    if (process.env.NODE_ENV !== 'production' && !isSmtpConfigured() && verifyUrl) {
      responseBody.dev_verify_url = verifyUrl;
      responseBody.dev_verify_token = rawToken;
    }

    return res.status(201).json(responseBody);
  } catch (error) {
    return next(error);
  }
}

/**
 * POST /api/auth/login
 */
async function login(req, res, next) {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');

    if (!email || !password) {
      return res.status(400).json({
        message: 'Vui lòng nhập email và mật khẩu.',
      });
    }

    if (password.length > MAX_PASSWORD_LENGTH) {
      return res.status(401).json({
        message: 'Email hoặc mật khẩu không chính xác.',
      });
    }

    const db = await getDb();
    const user = await db.get('SELECT * FROM users WHERE email = ?', [email]);

    if (!user) {
      return res.status(401).json({
        message: 'Email hoặc mật khẩu không chính xác.',
      });
    }

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return res.status(401).json({
        message: 'Email hoặc mật khẩu không chính xác.',
      });
    }

    if (Number(user.is_active) === 0) {
      return res.status(403).json({
        message: 'Tài khoản của bạn đã bị khóa. Vui lòng liên hệ quản trị viên.',
      });
    }

    const token = signToken(user);
    return res.json({
      message: 'Đăng nhập thành công.',
      token,
      user: sanitizeUser(user),
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * GET /api/auth/me
 */
async function getMe(req, res) {
  return res.json({ user: sanitizeUser(req.user) });
}

/**
 * PUT /api/auth/profile
 */
async function updateProfile(req, res, next) {
  try {
    const hasFullName = Object.hasOwn(req.body, 'full_name');
    const hasPhone = Object.hasOwn(req.body, 'phone');
    const hasAvatar = Object.hasOwn(req.body, 'avatar_url');

    const fullName = hasFullName
      ? String(req.body.full_name || '').trim()
      : req.user.full_name;
    const phone = hasPhone
      ? String(req.body.phone || '').trim()
      : req.user.phone || '';

    if (!fullName) {
      return res.status(400).json({ message: 'Họ và tên không được để trống.' });
    }

    if (hasPhone && phone && !/^\d{9,11}$/.test(phone)) {
      return res.status(400).json({
        message: 'Số điện thoại không hợp lệ (cần gồm 9–11 chữ số).',
      });
    }

    let nextAvatarUrl = req.user.avatar_url || null;
    if (hasAvatar) {
      const rawAvatar = req.body.avatar_url;
      if (rawAvatar === null || rawAvatar === '') {
        nextAvatarUrl = null;
      } else if (typeof rawAvatar === 'string') {
        const trimmedAvatar = rawAvatar.trim();
        let isValidAvatar = /^\/uploads\/avatars\/[A-Za-z0-9._-]+$/.test(trimmedAvatar);
        if (!isValidAvatar) {
          try {
            const parsed = new URL(trimmedAvatar);
            isValidAvatar =
              parsed.protocol === 'https:' &&
              (parsed.hostname === 'res.cloudinary.com' ||
                parsed.hostname.endsWith('.googleusercontent.com'));
          } catch {
            isValidAvatar = false;
          }
        }
        if (isValidAvatar) {
          nextAvatarUrl = trimmedAvatar;
        } else {
          return res.status(400).json({
            message: 'Đường dẫn ảnh đại diện không hợp lệ.',
          });
        }
      } else {
        return res.status(400).json({
          message: 'Đường dẫn ảnh đại diện không hợp lệ.',
        });
      }
    }

    const db = await getDb();
    const oldAvatarUrl = req.user.avatar_url || null;
    await db.run(
      'UPDATE users SET full_name = ?, phone = ?, avatar_url = ? WHERE id = ?',
      [fullName, phone || null, nextAvatarUrl, req.user.id]
    );

    if (hasAvatar && oldAvatarUrl !== nextAvatarUrl) {
      removeOldLocalAvatar(req.user.id, oldAvatarUrl, nextAvatarUrl);
    }

    const updatedUser = await db.get(
      'SELECT id, full_name, email, phone, role, is_active, email_verified, google_id, token_version, avatar_url, created_at FROM users WHERE id = ?',
      [req.user.id]
    );

    return res.json({
      message: 'Cập nhật thông tin thành công',
      user: sanitizeUser(updatedUser),
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * PUT /api/auth/change-password
 */
async function changePassword(req, res, next) {
  try {
    const currentPassword = String(req.body.currentPassword || '');
    const newPassword = String(req.body.newPassword || '');

    if (!currentPassword) {
      return res.status(400).json({ message: 'Vui lòng nhập mật khẩu hiện tại.' });
    }

    const newPasswordError = validateNewPassword(newPassword, 'Mật khẩu mới');
    if (newPasswordError) {
      return res.status(400).json({ message: newPasswordError });
    }

    const db = await getDb();
    const user = await db.get('SELECT id, password_hash FROM users WHERE id = ?', [
      req.user.id,
    ]);

    if (!user) {
      return res.status(404).json({ message: 'Không tìm thấy tài khoản.' });
    }

    const isMatch = await bcrypt.compare(currentPassword, user.password_hash);
    if (!isMatch) {
      return res.status(400).json({
        message: 'Mật khẩu hiện tại không chính xác.',
      });
    }

    const newHash = await bcrypt.hash(newPassword, 10);
    await db.run(
      'UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?',
      [newHash, req.user.id]
    );

    const updatedUser = await db.get(
      'SELECT id, email, role, token_version FROM users WHERE id = ?',
      [req.user.id]
    );

    return res.json({
      message: 'Đổi mật khẩu thành công',
      token: signToken(updatedUser),
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * POST /api/auth/forgot-password
 */
async function forgotPassword(req, res, next) {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ message: 'Vui lòng nhập địa chỉ email hợp lệ.' });
    }

    const genericMessage =
      'Nếu email tồn tại trong hệ thống, chúng tôi đã gửi hướng dẫn đặt lại mật khẩu. Vui lòng kiểm tra hộp thư của bạn.';

    const db = await getDb();
    const user = await db.get(
      'SELECT id, full_name, email, is_active FROM users WHERE email = ?',
      [email]
    );

    if (!user || Number(user.is_active) === 0) {
      return res.status(200).json({ message: genericMessage });
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = sha256Hex(rawToken);
    const expiresAt = toSqliteUtcDateTime(new Date(Date.now() + 30 * 60 * 1000));

    await db.run(
      `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
       VALUES (?, ?, ?)`,
      [user.id, tokenHash, expiresAt]
    );

    const resetUrl = `${getFirstClientOrigin()}/reset-password?token=${encodeURIComponent(rawToken)}`;
    await sendPasswordResetEmail({
      to: user.email,
      fullName: user.full_name,
      resetUrl,
    });

    const responseBody = { message: genericMessage };
    if (process.env.NODE_ENV !== 'production' && !isSmtpConfigured()) {
      responseBody.dev_reset_url = resetUrl;
      responseBody.dev_reset_token = rawToken;
    }

    return res.status(200).json(responseBody);
  } catch (error) {
    return next(error);
  }
}

/**
 * POST /api/auth/logout
 */
async function logout(req, res, next) {
  try {
    const db = await getDb();
    await db.run(
      'UPDATE users SET token_version = token_version + 1 WHERE id = ?',
      [req.user.id]
    );
    return res.json({ message: 'Đăng xuất thành công.' });
  } catch (error) {
    return next(error);
  }
}

/**
 * POST /api/auth/reset-password
 */
async function resetPassword(req, res, next) {
  try {
    const token = String(req.body.token || '').trim();
    const newPassword = String(req.body.newPassword || '');

    if (!token) {
      return res.status(400).json({ message: 'Mã đặt lại mật khẩu không hợp lệ.' });
    }

    const newPasswordError = validateNewPassword(newPassword, 'Mật khẩu mới');
    if (newPasswordError) {
      return res.status(400).json({ message: newPasswordError });
    }

    const tokenHash = sha256Hex(token);
    const newHash = await bcrypt.hash(newPassword, 10);

    await withTransaction(async (db) => {
      const resetRecord = await db.get(
        `SELECT prt.id, prt.user_id, prt.expires_at, prt.used_at, u.is_active
         FROM password_reset_tokens prt
         JOIN users u ON u.id = prt.user_id
         WHERE prt.token_hash = ?
           AND prt.used_at IS NULL
           AND datetime(prt.expires_at) > datetime('now')`,
        [tokenHash]
      );

      if (!resetRecord || Number(resetRecord.is_active) === 0) {
        const err = new Error('Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.');
        err.statusCode = 400;
        throw err;
      }

      await db.run(
        'UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?',
        [newHash, resetRecord.user_id]
      );

      await db.run(
        `UPDATE password_reset_tokens
         SET used_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [resetRecord.id]
      );

      await db.run(
        `UPDATE password_reset_tokens
         SET used_at = CURRENT_TIMESTAMP
         WHERE user_id = ? AND used_at IS NULL AND id != ?`,
        [resetRecord.user_id, resetRecord.id]
      );
    });

    return res.status(200).json({
      message: 'Đặt lại mật khẩu thành công. Bạn có thể đăng nhập bằng mật khẩu mới.',
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ message: error.message });
    }
    return next(error);
  }
}

/**
 * POST /api/auth/send-verification (authenticated)
 */
async function sendVerificationEmail(req, res, next) {
  try {
    if (Number(req.user.email_verified ?? 0) === 1) {
      return res.json({
        message: 'Email của bạn đã được xác minh trước đó.',
        already_verified: true,
      });
    }

    const db = await getDb();
    const { rawToken, verifyUrl, emailResult } = await createAndSendVerificationToken(
      db,
      req.user
    );

    if (isSmtpConfigured() && process.env.NODE_ENV !== 'test' && !emailResult.delivered) {
      return res.status(502).json({
        message: `Không thể gửi email xác minh: ${emailResult.error || 'Lỗi máy chủ SMTP.'}`,
      });
    }

    const responseBody = {
      message: isSmtpConfigured()
        ? 'Đã gửi liên kết xác minh tới email của bạn. Vui lòng kiểm tra hộp thư (kể cả Spam).'
        : 'Hệ thống đang ở chế độ preview cục bộ (chưa cấu hình SMTP). Bạn có thể mở liên kết xác minh bên dưới.',
      delivered: Boolean(emailResult.delivered),
    };
    if (process.env.NODE_ENV !== 'production' && !isSmtpConfigured()) {
      responseBody.dev_verify_url = verifyUrl;
      responseBody.dev_verify_token = rawToken;
    }

    return res.json(responseBody);
  } catch (error) {
    return next(error);
  }
}

/**
 * POST /api/auth/verify-email (public)
 */
async function verifyEmail(req, res, next) {
  try {
    const token = String(req.body.token || '').trim();
    if (!token) {
      return res.status(400).json({ message: 'Mã xác minh email không hợp lệ.' });
    }

    const tokenHash = sha256Hex(token);
    const updatedUser = await withTransaction(async (db) => {
      const record = await db.get(
        `SELECT evt.id, evt.user_id, evt.expires_at, evt.used_at, u.is_active
         FROM email_verification_tokens evt
         JOIN users u ON u.id = evt.user_id
         WHERE evt.token_hash = ?
           AND evt.used_at IS NULL
           AND datetime(evt.expires_at) > datetime('now')`,
        [tokenHash]
      );

      if (!record || Number(record.is_active) === 0) {
        const err = new Error('Liên kết xác minh email không hợp lệ hoặc đã hết hạn.');
        err.statusCode = 400;
        throw err;
      }

      await db.run('UPDATE users SET email_verified = 1 WHERE id = ?', [record.user_id]);
      await db.run(
        `UPDATE email_verification_tokens
         SET used_at = CURRENT_TIMESTAMP
         WHERE user_id = ? AND used_at IS NULL`,
        [record.user_id]
      );

      return db.get(
        'SELECT id, full_name, email, phone, role, is_active, email_verified, google_id, avatar_url, created_at FROM users WHERE id = ?',
        [record.user_id]
      );
    });

    return res.json({
      message: 'Xác minh email thành công!',
      user: sanitizeUser(updatedUser),
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ message: error.message });
    }
    return next(error);
  }
}

/**
 * GET /api/auth/google-config
 */
function getGoogleConfig(req, res) {
  return res.json({
    enabled: googleAuth.isGoogleAuthConfigured(),
    client_id: googleAuth.getGoogleClientId() || null,
  });
}

/**
 * POST /api/auth/google
 */
async function googleLogin(req, res, next) {
  try {
    if (!googleAuth.isGoogleAuthConfigured()) {
      return res.status(503).json({
        message: 'Đăng nhập bằng Google chưa được cấu hình trên máy chủ.',
      });
    }

    const credential = typeof req.body?.credential === 'string'
      ? req.body.credential.trim()
      : '';
    if (!credential) {
      return res.status(400).json({
        message: 'Thiếu thông tin xác thực từ Google.',
      });
    }

    let verified;
    try {
      verified = await googleAuth.verifyGoogleIdToken(credential);
    } catch {
      return res.status(401).json({
        message: 'Xác thực Google thất bại hoặc token đã hết hạn.',
      });
    }

    const user = await withTransaction(async (db) => {
      let existing = await db.get(
        'SELECT id, full_name, email, phone, role, is_active, email_verified, google_id, token_version, avatar_url, created_at FROM users WHERE google_id = ?',
        [verified.googleId]
      );

      if (!existing) {
        existing = await db.get(
          'SELECT id, full_name, email, phone, role, is_active, email_verified, google_id, token_version, avatar_url, created_at FROM users WHERE LOWER(email) = ?',
          [verified.email]
        );
      }

      if (existing) {
        if (Number(existing.is_active) === 0) {
          const err = new Error('Tài khoản của bạn đã bị khóa. Vui lòng liên hệ quản trị viên.');
          err.statusCode = 403;
          throw err;
        }

        await db.run(
          `UPDATE users
           SET google_id = COALESCE(google_id, ?),
               email_verified = 1,
               avatar_url = COALESCE(avatar_url, ?)
           WHERE id = ?`,
          [verified.googleId, verified.avatarUrl, existing.id]
        );

        return db.get(
          'SELECT id, full_name, email, phone, role, is_active, email_verified, google_id, token_version, avatar_url, created_at FROM users WHERE id = ?',
          [existing.id]
        );
      }

      const randomPasswordHash = await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10);
      const fallbackName = verified.email.split('@')[0];
      const result = await db.run(
        `INSERT INTO users (full_name, email, password_hash, role, is_active, email_verified, google_id, avatar_url)
         VALUES (?, ?, ?, 'guest', 1, 1, ?, ?)`,
        [
          verified.fullName || fallbackName,
          verified.email,
          randomPasswordHash,
          verified.googleId,
          verified.avatarUrl,
        ]
      );

      return db.get(
        'SELECT id, full_name, email, phone, role, is_active, email_verified, google_id, token_version, avatar_url, created_at FROM users WHERE id = ?',
        [result.lastID]
      );
    });

    const token = signToken(user);
    return res.status(200).json({
      message: 'Đăng nhập bằng Google thành công.',
      token,
      user: sanitizeUser(user),
    });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ message: error.message });
    }
    return next(error);
  }
}

module.exports = {
  register,
  login,
  logout,
  getGoogleConfig,
  googleLogin,
  getMe,
  updateProfile,
  changePassword,
  forgotPassword,
  resetPassword,
  sendVerificationEmail,
  verifyEmail,
};
