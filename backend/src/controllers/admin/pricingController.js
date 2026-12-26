const { getDb } = require('../../config/db');
const { parseIsoDateUtcMs, calculateNights } = require('../../utils/dateUtils');
const {
  calculateDynamicRoomSubtotal,
  validateAndComputeVoucher,
} = require('../../utils/pricingUtils');
const { logAudit } = require('../../utils/auditLogger');

const VALID_DISCOUNT_TYPES = ['percent', 'fixed'];
const VALID_RULE_TYPES = ['weekend', 'date_range'];
const VALID_ADJUSTMENT_TYPES = ['percent', 'fixed'];

function parseIsActive(raw, defaultValue = 1) {
  if (raw === undefined || raw === null || raw === '') return defaultValue;
  if (typeof raw === 'boolean') return raw ? 1 : 0;
  if (raw === 1 || raw === '1' || raw === 'true') return 1;
  if (raw === 0 || raw === '0' || raw === 'false') return 0;
  return null;
}

function normalizeOptionalDate(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return null;
  return String(raw).trim();
}

function validateVoucherPayload(body) {
  const code = String(body.code || '').trim().toUpperCase();
  const description =
    body.description !== undefined && body.description !== null
      ? String(body.description).trim() || null
      : null;
  const discountType = String(body.discount_type || '').trim();
  const discountValue = Number(body.discount_value);
  const rawMinOrder = body.min_order_amount;
  const minOrderAmount =
    rawMinOrder === undefined || rawMinOrder === null || rawMinOrder === ''
      ? 0
      : Number(rawMinOrder);
  const rawMaxDiscount = body.max_discount_amount;
  const maxDiscountAmount =
    rawMaxDiscount === undefined || rawMaxDiscount === null || rawMaxDiscount === ''
      ? null
      : Number(rawMaxDiscount);
  const rawMaxUses = body.max_uses;
  const maxUses =
    rawMaxUses === undefined || rawMaxUses === null || rawMaxUses === ''
      ? null
      : Number(rawMaxUses);
  const rawMaxUsesPerUser = body.max_uses_per_user;
  const maxUsesPerUser =
    rawMaxUsesPerUser === undefined || rawMaxUsesPerUser === null || rawMaxUsesPerUser === ''
      ? null
      : Number(rawMaxUsesPerUser);
  const validFrom = normalizeOptionalDate(body.valid_from);
  const validTo = normalizeOptionalDate(body.valid_to);
  const isActive = parseIsActive(body.is_active, 1);

  if (!code || /\s/.test(code)) {
    return { error: 'Mã giảm giá không được để trống và không chứa khoảng trắng.' };
  }
  if (!VALID_DISCOUNT_TYPES.includes(discountType)) {
    return { error: 'Loại giảm giá không hợp lệ (percent hoặc fixed).' };
  }
  if (!Number.isFinite(discountValue) || discountValue <= 0) {
    return { error: 'Giá trị giảm giá phải lớn hơn 0.' };
  }
  if (discountType === 'percent' && discountValue > 100) {
    return { error: 'Giá trị giảm theo phần trăm không được vượt quá 100%.' };
  }
  if (!Number.isFinite(minOrderAmount) || minOrderAmount < 0) {
    return { error: 'Giá trị đơn tối thiểu phải là số không âm.' };
  }
  if (
    maxDiscountAmount !== null &&
    (!Number.isFinite(maxDiscountAmount) || maxDiscountAmount < 0)
  ) {
    return { error: 'Mức giảm tối đa phải là số không âm hoặc để trống.' };
  }
  if (maxUses !== null && (!Number.isInteger(maxUses) || maxUses < 1)) {
    return { error: 'Số lượt sử dụng tối đa phải là số nguyên >= 1 hoặc để trống.' };
  }
  if (
    maxUsesPerUser !== null &&
    (!Number.isInteger(maxUsesPerUser) || maxUsesPerUser < 1)
  ) {
    return {
      error: 'Giới hạn lượt dùng mỗi tài khoản phải là số nguyên >= 1 hoặc để trống.',
    };
  }
  if (validFrom !== null && parseIsoDateUtcMs(validFrom) === null) {
    return { error: 'Ngày bắt đầu hiệu lực không hợp lệ (YYYY-MM-DD).' };
  }
  if (validTo !== null && parseIsoDateUtcMs(validTo) === null) {
    return { error: 'Ngày kết thúc hiệu lực không hợp lệ (YYYY-MM-DD).' };
  }
  if (validFrom !== null && validTo !== null && validFrom > validTo) {
    return { error: 'Ngày kết thúc hiệu lực phải sau hoặc bằng ngày bắt đầu.' };
  }
  if (isActive === null) {
    return { error: 'Trạng thái hoạt động không hợp lệ.' };
  }

  return {
    data: {
      code,
      description,
      discount_type: discountType,
      discount_value: discountValue,
      min_order_amount: minOrderAmount,
      max_discount_amount: maxDiscountAmount,
      max_uses: maxUses,
      max_uses_per_user: maxUsesPerUser,
      valid_from: validFrom,
      valid_to: validTo,
      is_active: isActive,
    },
  };
}

function validatePricingRulePayload(body) {
  const name = String(body.name || '').trim();
  const rawRoomTypeId = body.room_type_id;
  const roomTypeId =
    rawRoomTypeId === undefined || rawRoomTypeId === null || rawRoomTypeId === ''
      ? null
      : Number(rawRoomTypeId);
  const ruleType = String(body.rule_type || '').trim();
  const adjustmentType = String(body.adjustment_type || '').trim();
  const adjustmentValue = Number(body.adjustment_value);
  const startDate = normalizeOptionalDate(body.start_date);
  const endDate = normalizeOptionalDate(body.end_date);
  const isActive = parseIsActive(body.is_active, 1);

  if (!name) {
    return { error: 'Vui lòng nhập tên quy tắc giá.' };
  }
  if (roomTypeId !== null && (!Number.isInteger(roomTypeId) || roomTypeId < 1)) {
    return { error: 'Loại phòng áp dụng không hợp lệ.' };
  }
  if (!VALID_RULE_TYPES.includes(ruleType)) {
    return { error: 'Loại quy tắc không hợp lệ (weekend hoặc date_range).' };
  }
  if (!VALID_ADJUSTMENT_TYPES.includes(adjustmentType)) {
    return { error: 'Kiểu điều chỉnh giá không hợp lệ (percent hoặc fixed).' };
  }
  if (body.adjustment_value === undefined || body.adjustment_value === null || body.adjustment_value === '' || !Number.isFinite(adjustmentValue)) {
    return { error: 'Giá trị điều chỉnh phải là số hợp lệ.' };
  }
  if (ruleType === 'date_range') {
    if (!startDate || !endDate) {
      return { error: 'Quy tắc theo khoảng ngày yêu cầu nhập đủ ngày bắt đầu và ngày kết thúc.' };
    }
    if (parseIsoDateUtcMs(startDate) === null || parseIsoDateUtcMs(endDate) === null) {
      return { error: 'Định dạng ngày không hợp lệ (YYYY-MM-DD).' };
    }
    if (startDate > endDate) {
      return { error: 'Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.' };
    }
  }
  if (isActive === null) {
    return { error: 'Trạng thái hoạt động không hợp lệ.' };
  }

  return {
    data: {
      name,
      room_type_id: roomTypeId,
      rule_type: ruleType,
      adjustment_type: adjustmentType,
      adjustment_value: adjustmentValue,
      start_date: ruleType === 'date_range' ? startDate : null,
      end_date: ruleType === 'date_range' ? endDate : null,
      is_active: isActive,
    },
  };
}

/**
 * GET /api/admin/vouchers
 */
async function listVouchers(req, res, next) {
  try {
    const db = await getDb();
    const vouchers = await db.all('SELECT * FROM vouchers ORDER BY created_at DESC, id DESC');
    return res.json({ vouchers });
  } catch (error) {
    return next(error);
  }
}

/**
 * POST /api/admin/vouchers
 */
async function createVoucher(req, res, next) {
  try {
    const { data, error } = validateVoucherPayload(req.body || {});
    if (error) {
      return res.status(400).json({ message: error });
    }

    const db = await getDb();
    const existing = await db.get('SELECT id FROM vouchers WHERE UPPER(code) = ?', [data.code]);
    if (existing) {
      return res.status(409).json({ message: `Mã giảm giá ${data.code} đã tồn tại.` });
    }

    const result = await db.run(
      `INSERT INTO vouchers
         (code, description, discount_type, discount_value, min_order_amount, max_discount_amount, max_uses, max_uses_per_user, valid_from, valid_to, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        data.code,
        data.description,
        data.discount_type,
        data.discount_value,
        data.min_order_amount,
        data.max_discount_amount,
        data.max_uses,
        data.max_uses_per_user,
        data.valid_from,
        data.valid_to,
        data.is_active,
      ]
    );

    const voucher = await db.get('SELECT * FROM vouchers WHERE id = ?', [result.lastID]);
    await logAudit(db, req.user, {
      action: 'voucher.create',
      entityType: 'voucher',
      entityId: voucher.id,
      summary: `Tạo mã giảm giá ${voucher.code}`,
      metadata: {
        code: voucher.code,
        discount_type: voucher.discount_type,
        discount_value: voucher.discount_value,
      },
    });

    return res.status(201).json({
      message: `Đã tạo mã giảm giá ${voucher.code}.`,
      voucher,
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * PUT /api/admin/vouchers/:id
 */
async function updateVoucher(req, res, next) {
  try {
    const voucherId = Number(req.params.id);
    if (!Number.isInteger(voucherId) || voucherId < 1) {
      return res.status(400).json({ message: 'Mã voucher không hợp lệ.' });
    }

    const { data, error } = validateVoucherPayload(req.body || {});
    if (error) {
      return res.status(400).json({ message: error });
    }

    const db = await getDb();
    const existing = await db.get('SELECT * FROM vouchers WHERE id = ?', [voucherId]);
    if (!existing) {
      return res.status(404).json({ message: 'Không tìm thấy mã giảm giá.' });
    }

    const duplicate = await db.get(
      'SELECT id FROM vouchers WHERE UPPER(code) = ? AND id != ?',
      [data.code, voucherId]
    );
    if (duplicate) {
      return res.status(409).json({ message: `Mã giảm giá ${data.code} đã tồn tại.` });
    }

    await db.run(
      `UPDATE vouchers
       SET code = ?, description = ?, discount_type = ?, discount_value = ?,
           min_order_amount = ?, max_discount_amount = ?, max_uses = ?, max_uses_per_user = ?,
           valid_from = ?, valid_to = ?, is_active = ?
       WHERE id = ?`,
      [
        data.code,
        data.description,
        data.discount_type,
        data.discount_value,
        data.min_order_amount,
        data.max_discount_amount,
        data.max_uses,
        data.max_uses_per_user,
        data.valid_from,
        data.valid_to,
        data.is_active,
        voucherId,
      ]
    );

    const voucher = await db.get('SELECT * FROM vouchers WHERE id = ?', [voucherId]);
    await logAudit(db, req.user, {
      action: 'voucher.update',
      entityType: 'voucher',
      entityId: voucherId,
      summary: `Cập nhật mã giảm giá ${voucher.code}`,
      metadata: {
        previous_code: existing.code,
        code: voucher.code,
        discount_type: voucher.discount_type,
        discount_value: voucher.discount_value,
        is_active: voucher.is_active,
      },
    });

    return res.json({
      message: `Đã cập nhật mã giảm giá ${voucher.code}.`,
      voucher,
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * DELETE /api/admin/vouchers/:id
 */
async function deleteVoucher(req, res, next) {
  try {
    const voucherId = Number(req.params.id);
    if (!Number.isInteger(voucherId) || voucherId < 1) {
      return res.status(400).json({ message: 'Mã voucher không hợp lệ.' });
    }

    const db = await getDb();
    const existing = await db.get('SELECT * FROM vouchers WHERE id = ?', [voucherId]);
    if (!existing) {
      return res.status(404).json({ message: 'Không tìm thấy mã giảm giá.' });
    }

    await db.run('DELETE FROM vouchers WHERE id = ?', [voucherId]);
    await logAudit(db, req.user, {
      action: 'voucher.delete',
      entityType: 'voucher',
      entityId: voucherId,
      summary: `Xóa mã giảm giá ${existing.code}`,
      metadata: { code: existing.code },
    });

    return res.json({ message: `Đã xóa mã giảm giá ${existing.code}.` });
  } catch (error) {
    return next(error);
  }
}

/**
 * GET /api/admin/pricing-rules
 */
async function listPricingRules(req, res, next) {
  try {
    const db = await getDb();
    const rules = await db.all(
      `SELECT pr.*, rt.name AS room_type_name
       FROM pricing_rules pr
       LEFT JOIN room_types rt ON pr.room_type_id = rt.id
       ORDER BY pr.created_at DESC, pr.id DESC`
    );
    return res.json({ rules });
  } catch (error) {
    return next(error);
  }
}

/**
 * POST /api/admin/pricing-rules
 */
async function createPricingRule(req, res, next) {
  try {
    const { data, error } = validatePricingRulePayload(req.body || {});
    if (error) {
      return res.status(400).json({ message: error });
    }

    const db = await getDb();
    if (data.room_type_id !== null) {
      const roomType = await db.get('SELECT id FROM room_types WHERE id = ?', [
        data.room_type_id,
      ]);
      if (!roomType) {
        return res.status(404).json({ message: 'Loại phòng không tồn tại.' });
      }
    }

    const result = await db.run(
      `INSERT INTO pricing_rules
         (name, room_type_id, rule_type, adjustment_type, adjustment_value, start_date, end_date, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        data.name,
        data.room_type_id,
        data.rule_type,
        data.adjustment_type,
        data.adjustment_value,
        data.start_date,
        data.end_date,
        data.is_active,
      ]
    );

    const rule = await db.get(
      `SELECT pr.*, rt.name AS room_type_name
       FROM pricing_rules pr
       LEFT JOIN room_types rt ON pr.room_type_id = rt.id
       WHERE pr.id = ?`,
      [result.lastID]
    );

    await logAudit(db, req.user, {
      action: 'pricing_rule.create',
      entityType: 'pricing_rule',
      entityId: rule.id,
      summary: `Tạo quy tắc giá "${rule.name}"`,
      metadata: {
        rule_type: rule.rule_type,
        adjustment_type: rule.adjustment_type,
        adjustment_value: rule.adjustment_value,
        room_type_id: rule.room_type_id,
      },
    });

    return res.status(201).json({
      message: `Đã tạo quy tắc giá "${rule.name}".`,
      rule,
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * PUT /api/admin/pricing-rules/:id
 */
async function updatePricingRule(req, res, next) {
  try {
    const ruleId = Number(req.params.id);
    if (!Number.isInteger(ruleId) || ruleId < 1) {
      return res.status(400).json({ message: 'Mã quy tắc giá không hợp lệ.' });
    }

    const { data, error } = validatePricingRulePayload(req.body || {});
    if (error) {
      return res.status(400).json({ message: error });
    }

    const db = await getDb();
    const existing = await db.get('SELECT * FROM pricing_rules WHERE id = ?', [ruleId]);
    if (!existing) {
      return res.status(404).json({ message: 'Không tìm thấy quy tắc giá.' });
    }

    if (data.room_type_id !== null) {
      const roomType = await db.get('SELECT id FROM room_types WHERE id = ?', [
        data.room_type_id,
      ]);
      if (!roomType) {
        return res.status(404).json({ message: 'Loại phòng không tồn tại.' });
      }
    }

    await db.run(
      `UPDATE pricing_rules
       SET name = ?, room_type_id = ?, rule_type = ?, adjustment_type = ?,
           adjustment_value = ?, start_date = ?, end_date = ?, is_active = ?
       WHERE id = ?`,
      [
        data.name,
        data.room_type_id,
        data.rule_type,
        data.adjustment_type,
        data.adjustment_value,
        data.start_date,
        data.end_date,
        data.is_active,
        ruleId,
      ]
    );

    const rule = await db.get(
      `SELECT pr.*, rt.name AS room_type_name
       FROM pricing_rules pr
       LEFT JOIN room_types rt ON pr.room_type_id = rt.id
       WHERE pr.id = ?`,
      [ruleId]
    );

    await logAudit(db, req.user, {
      action: 'pricing_rule.update',
      entityType: 'pricing_rule',
      entityId: ruleId,
      summary: `Cập nhật quy tắc giá "${rule.name}"`,
      metadata: {
        rule_type: rule.rule_type,
        adjustment_type: rule.adjustment_type,
        adjustment_value: rule.adjustment_value,
        is_active: rule.is_active,
      },
    });

    return res.json({
      message: `Đã cập nhật quy tắc giá "${rule.name}".`,
      rule,
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * DELETE /api/admin/pricing-rules/:id
 */
async function deletePricingRule(req, res, next) {
  try {
    const ruleId = Number(req.params.id);
    if (!Number.isInteger(ruleId) || ruleId < 1) {
      return res.status(400).json({ message: 'Mã quy tắc giá không hợp lệ.' });
    }

    const db = await getDb();
    const existing = await db.get('SELECT * FROM pricing_rules WHERE id = ?', [ruleId]);
    if (!existing) {
      return res.status(404).json({ message: 'Không tìm thấy quy tắc giá.' });
    }

    await db.run('DELETE FROM pricing_rules WHERE id = ?', [ruleId]);
    await logAudit(db, req.user, {
      action: 'pricing_rule.delete',
      entityType: 'pricing_rule',
      entityId: ruleId,
      summary: `Xóa quy tắc giá "${existing.name}"`,
      metadata: { name: existing.name },
    });

    return res.json({ message: `Đã xóa quy tắc giá "${existing.name}".` });
  } catch (error) {
    return next(error);
  }
}

/**
 * POST /api/pricing/quote (public)
 */
async function quotePricing(req, res, next) {
  try {
    const roomId = Number(req.body.room_id);
    const checkIn = String(req.body.check_in || '').trim();
    const checkOut = String(req.body.check_out || '').trim();
    const rawVoucherCode = req.body.voucher_code;
    const voucherCode =
      rawVoucherCode !== undefined && rawVoucherCode !== null
        ? String(rawVoucherCode).trim()
        : '';

    if (!Number.isInteger(roomId) || roomId < 1) {
      return res.status(400).json({ message: 'Vui lòng chọn phòng hợp lệ.' });
    }
    const nights = calculateNights(checkIn, checkOut);
    if (nights === null || nights < 1) {
      return res.status(400).json({
        message: 'Ngày nhận phòng hoặc trả phòng không hợp lệ (ít nhất 1 đêm).',
      });
    }

    const db = await getDb();
    const room = await db.get(
      `SELECT r.id, r.room_number, r.room_type_id, rt.name AS room_type_name, rt.base_price
       FROM rooms r
       JOIN room_types rt ON r.room_type_id = rt.id
       WHERE r.id = ?`,
      [roomId]
    );
    if (!room) {
      return res.status(404).json({ message: 'Không tìm thấy phòng.' });
    }

    const quote = await calculateDynamicRoomSubtotal(
      db,
      room.room_type_id,
      room.base_price,
      checkIn,
      checkOut
    );

    let voucher = null;
    let voucherError = null;
    let discountAmount = 0;

    if (voucherCode) {
      const voucherResult = await validateAndComputeVoucher(
        db,
        voucherCode,
        quote.room_subtotal,
        undefined,
        req.user?.id ?? null
      );
      if (voucherResult.valid) {
        voucher = voucherResult.voucher;
        discountAmount = voucherResult.discount_amount;
      } else {
        voucherError = voucherResult.error;
      }
    }

    const totalPrice = Math.max(0, quote.room_subtotal - discountAmount);

    return res.json({
      nights: quote.nights,
      base_price: quote.base_price,
      base_subtotal: quote.base_subtotal,
      dynamic_adjustment: quote.dynamic_adjustment,
      room_subtotal: quote.room_subtotal,
      applied_rules: quote.applied_rules,
      nightly_breakdown: quote.nightly_breakdown,
      voucher,
      voucher_error: voucherError,
      discount_amount: discountAmount,
      total_price: totalPrice,
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * POST /api/vouchers/validate (public)
 */
async function validateVoucherPublic(req, res, next) {
  try {
    const code = req.body.code;
    const orderAmount = Number(req.body.order_amount);

    if (!Number.isFinite(orderAmount) || orderAmount < 0) {
      return res.status(400).json({
        valid: false,
        voucher: null,
        discount_amount: 0,
        message: 'Giá trị đơn hàng không hợp lệ.',
      });
    }

    const db = await getDb();
    const result = await validateAndComputeVoucher(
      db,
      code,
      orderAmount,
      undefined,
      req.user?.id ?? null
    );

    return res.json({
      valid: result.valid,
      voucher: result.voucher,
      discount_amount: result.discount_amount,
      message: result.valid ? 'Áp dụng mã giảm giá thành công.' : result.error,
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  listVouchers,
  createVoucher,
  updateVoucher,
  deleteVoucher,
  listPricingRules,
  createPricingRule,
  updatePricingRule,
  deletePricingRule,
  quotePricing,
  validateVoucherPublic,
};
