const bcrypt = require('bcryptjs');
const { getDb } = require('../../config/db');
const { logAudit } = require('../../utils/auditLogger');
const { VALID_USER_ROLES, USER_SAFE_COLUMNS } = require('./adminShared');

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
    if (password.length < 8 || password.length > 128) {
      return res.status(400).json({ message: 'Mật khẩu phải có từ 8 đến 128 ký tự.' });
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

    await logAudit(db, req.user, {
      action: 'user.create',
      entityType: 'user',
      entityId: createdUser.id,
      summary: `Tạo tài khoản ${createdUser.full_name} (${createdUser.role})`,
      metadata: { email: createdUser.email, role: createdUser.role },
    });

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

    await logAudit(db, req.user, {
      action: 'user.role',
      entityType: 'user',
      entityId: userId,
      summary: `Đổi vai trò ${updated.full_name}: ${existing.role} → ${nextRole}`,
      metadata: { from: existing.role, to: nextRole, email: updated.email },
    });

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

    await logAudit(db, req.user, {
      action: 'user.status',
      entityType: 'user',
      entityId: userId,
      summary: `${nextActive === 1 ? 'Mở khóa' : 'Khóa'} tài khoản ${updated.full_name}`,
      metadata: { from: existing.is_active, to: nextActive, email: updated.email },
    });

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
  listUsers,
  createUser,
  updateUserRole,
  updateUserStatus,
};
