const jwt = require('jsonwebtoken');
const { getDb } = require('../config/db');

const DEV_JWT_FALLBACK = 'hotel_manager_secret_key_2026_dev';
if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET environment variable is required in production.');
}
if (!process.env.JWT_SECRET) {
  console.warn('[auth] JWT_SECRET is not set; using development fallback secret.');
}
const JWT_SECRET = process.env.JWT_SECRET || DEV_JWT_FALLBACK;

/**
 * Middleware xac thuc JWT tu header Authorization: Bearer <token>.
 */
async function authenticateToken(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    const [scheme, token] = authHeader.split(' ');

    if (scheme !== 'Bearer' || !token) {
      return res.status(401).json({ message: 'Vui lòng đăng nhập để tiếp tục.' });
    }

    const decoded = jwt.verify(token, JWT_SECRET);
    const db = await getDb();
    const user = await db.get(
      'SELECT id, full_name, email, phone, role, is_active, email_verified, google_id, token_version, avatar_url, created_at FROM users WHERE id = ?',
      [decoded.id]
    );

    if (!user) {
      return res.status(401).json({ message: 'Tài khoản không tồn tại hoặc đã bị xóa.' });
    }

    if (Number(user.is_active) === 0) {
      return res.status(401).json({
        message: 'Tài khoản của bạn đã bị khóa. Vui lòng liên hệ quản trị viên.',
      });
    }

    const tokenVersion = Number(decoded.tv ?? 0);
    const currentVersion = Number(user.token_version ?? 0);
    if (tokenVersion !== currentVersion) {
      return res.status(401).json({
        message: 'Phiên đăng nhập đã hết hạn hoặc đã bị thu hồi. Vui lòng đăng nhập lại.',
      });
    }

    req.user = user;
    return next();
  } catch (error) {
    return res.status(401).json({ message: 'Phiên đăng nhập đã hết hạn hoặc không hợp lệ.' });
  }
}

/**
 * Middleware phan quyen linh hoat theo danh sach vai tro cho phep.
 */
function authorizeRoles(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({
        message: 'Bạn không có quyền truy cập chức năng này.',
      });
    }
    return next();
  };
}

const requireAdmin = authorizeRoles('admin');

/**
 * Middleware xac thuc JWT tuy chon: neu co token hop le va tai khoan dang hoat dong thi gan req.user,
 * neu khong co hoac token khong hop le thi gan req.user = null va van cho qua (khong tra 401/403).
 */
async function optionalAuthenticateToken(req, res, next) {
  req.user = null;
  try {
    const authHeader = req.headers.authorization || '';
    const [scheme, token] = authHeader.split(' ');

    if (scheme !== 'Bearer' || !token) {
      return next();
    }

    const decoded = jwt.verify(token, JWT_SECRET);
    const db = await getDb();
    const user = await db.get(
      'SELECT id, full_name, email, phone, role, is_active, email_verified, google_id, token_version, avatar_url, created_at FROM users WHERE id = ?',
      [decoded.id]
    );

    if (user && Number(user.is_active) !== 0) {
      const tokenVersion = Number(decoded.tv ?? 0);
      const currentVersion = Number(user.token_version ?? 0);
      if (tokenVersion === currentVersion) {
        req.user = user;
      }
    }
    return next();
  } catch {
    req.user = null;
    return next();
  }
}

module.exports = {
  authenticateToken,
  optionalAuthenticateToken,
  authorizeRoles,
  requireAdmin,
  JWT_SECRET,
};
