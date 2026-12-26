const {
  calculateNights,
  parseIsoDateUtcMs,
  getTodayIsoDate,
} = require('./dateUtils');

const MS_PER_DAY = 86400000;

/**
 * Tinh gia phong dong dua tren pricing_rules dang hoat dong.
 * Khi khong co rule phu hop, room_subtotal === nights * basePrice.
 */
async function calculateDynamicRoomSubtotal(
  db,
  roomTypeId,
  basePrice,
  checkIn,
  checkOut
) {
  const nights = calculateNights(checkIn, checkOut);
  if (nights === null) {
    throw new Error('Khoảng ngày lưu trú không hợp lệ.');
  }

  const numericBasePrice = Number(basePrice) || 0;
  const roundedBasePrice = Math.round(numericBasePrice);
  const baseSubtotal = Math.round(numericBasePrice * nights);

  const rules = await db.all(
    `SELECT * FROM pricing_rules
     WHERE is_active = 1
       AND (room_type_id IS NULL OR room_type_id = ?)
     ORDER BY id ASC`,
    [roomTypeId]
  );

  const startMs = parseIsoDateUtcMs(checkIn);
  const nightlyBreakdown = [];
  const appliedRulesMap = new Map();
  let roomSubtotal = 0;

  for (let i = 0; i < nights; i += 1) {
    const nightDate = new Date(startMs + i * MS_PER_DAY);
    const nightIso = nightDate.toISOString().slice(0, 10);
    const dayOfWeek = nightDate.getUTCDay(); // 5 = Fri, 6 = Sat

    let nightDelta = 0;
    const nightAppliedNames = [];

    for (const rule of rules) {
      let matches = false;
      if (rule.rule_type === 'weekend') {
        matches = dayOfWeek === 5 || dayOfWeek === 6;
      } else if (rule.rule_type === 'date_range') {
        const afterStart = !rule.start_date || nightIso >= rule.start_date;
        const beforeEnd = !rule.end_date || nightIso <= rule.end_date;
        matches = afterStart && beforeEnd;
      }

      if (!matches) {
        continue;
      }

      const adjValue = Number(rule.adjustment_value) || 0;
      const ruleDelta =
        rule.adjustment_type === 'percent'
          ? numericBasePrice * (adjValue / 100)
          : adjValue;

      nightDelta += ruleDelta;
      nightAppliedNames.push(rule.name);

      if (!appliedRulesMap.has(rule.id)) {
        appliedRulesMap.set(rule.id, {
          id: rule.id,
          name: rule.name,
          rule_type: rule.rule_type,
          adjustment_type: rule.adjustment_type,
          adjustment_value: adjValue,
          nights_applied: 0,
          _raw_total: 0,
        });
      }
      const agg = appliedRulesMap.get(rule.id);
      agg.nights_applied += 1;
      agg._raw_total += ruleDelta;
    }

    const nightPrice = Math.max(0, Math.round(numericBasePrice + nightDelta));
    roomSubtotal += nightPrice;

    nightlyBreakdown.push({
      date: nightIso,
      base_price: roundedBasePrice,
      adjustment: Math.round(nightDelta),
      price: nightPrice,
      rules: nightAppliedNames,
    });
  }

  const appliedRules = Array.from(appliedRulesMap.values()).map((entry) => ({
    id: entry.id,
    name: entry.name,
    rule_type: entry.rule_type,
    adjustment_type: entry.adjustment_type,
    adjustment_value: entry.adjustment_value,
    nights_applied: entry.nights_applied,
    total_adjustment: Math.round(entry._raw_total),
  }));

  return {
    nights,
    base_price: roundedBasePrice,
    base_subtotal: baseSubtotal,
    dynamic_adjustment: roomSubtotal - baseSubtotal,
    room_subtotal: roomSubtotal,
    applied_rules: appliedRules,
    nightly_breakdown: nightlyBreakdown,
  };
}

/**
 * Kiem tra tinh hop le cua ma voucher va tinh so tien giam gia (VND nguyen).
 */
async function validateAndComputeVoucher(
  db,
  rawCode,
  orderAmount,
  todayIso = getTodayIsoDate(),
  userId = null
) {
  const code = String(rawCode || '').trim().toUpperCase();
  if (!code) {
    return {
      valid: false,
      error: 'Vui lòng nhập mã giảm giá.',
      voucher: null,
      discount_amount: 0,
    };
  }

  const voucher = await db.get(
    'SELECT * FROM vouchers WHERE UPPER(code) = ?',
    [code]
  );

  if (!voucher) {
    return {
      valid: false,
      error: 'Mã giảm giá không tồn tại.',
      voucher: null,
      discount_amount: 0,
    };
  }

  if (Number(voucher.is_active) !== 1) {
    return {
      valid: false,
      error: 'Mã giảm giá hiện không hoạt động.',
      voucher: null,
      discount_amount: 0,
    };
  }

  if (voucher.valid_from && todayIso < voucher.valid_from) {
    return {
      valid: false,
      error: 'Mã giảm giá chưa đến thời gian áp dụng.',
      voucher: null,
      discount_amount: 0,
    };
  }

  if (voucher.valid_to && todayIso > voucher.valid_to) {
    return {
      valid: false,
      error: 'Mã giảm giá đã hết hạn.',
      voucher: null,
      discount_amount: 0,
    };
  }

  if (voucher.max_uses !== null && voucher.used_count >= voucher.max_uses) {
    return {
      valid: false,
      error: 'Mã giảm giá đã hết lượt sử dụng.',
      voucher: null,
      discount_amount: 0,
    };
  }

  const maxUsesPerUser =
    voucher.max_uses_per_user !== null && voucher.max_uses_per_user !== undefined
      ? Number(voucher.max_uses_per_user)
      : null;

  if (maxUsesPerUser !== null && userId !== null && userId !== undefined) {
    const usageRow = await db.get(
      `SELECT COUNT(*) AS count
       FROM bookings
       WHERE user_id = ?
         AND voucher_id = ?
         AND status NOT IN ('cancelled', 'no_show')`,
      [userId, voucher.id]
    );
    if (Number(usageRow?.count || 0) >= maxUsesPerUser) {
      return {
        valid: false,
        error: 'Tài khoản của bạn đã sử dụng hết số lượt áp dụng cho mã giảm giá này.',
        voucher: null,
        discount_amount: 0,
      };
    }
  }

  const normalizedOrderAmount = Math.max(0, Math.round(Number(orderAmount) || 0));
  const minOrderAmount = Number(voucher.min_order_amount) || 0;

  if (normalizedOrderAmount < minOrderAmount) {
    return {
      valid: false,
      error: `Đơn đặt phòng cần đạt tối thiểu ${Math.round(minOrderAmount).toLocaleString('vi-VN')}đ để sử dụng mã này.`,
      voucher: null,
      discount_amount: 0,
    };
  }

  const discountValue = Number(voucher.discount_value) || 0;
  let discountAmount = 0;

  if (voucher.discount_type === 'percent') {
    discountAmount = Math.round((normalizedOrderAmount * discountValue) / 100);
    if (
      voucher.max_discount_amount !== null &&
      voucher.max_discount_amount !== undefined
    ) {
      discountAmount = Math.min(
        discountAmount,
        Math.round(Number(voucher.max_discount_amount))
      );
    }
  } else {
    discountAmount = Math.round(discountValue);
  }

  discountAmount = Math.max(0, Math.min(discountAmount, normalizedOrderAmount));

  return {
    valid: true,
    error: null,
    voucher: {
      id: voucher.id,
      code: voucher.code,
      description: voucher.description,
      discount_type: voucher.discount_type,
      discount_value: discountValue,
      min_order_amount: minOrderAmount,
      max_discount_amount:
        voucher.max_discount_amount !== null &&
        voucher.max_discount_amount !== undefined
          ? Number(voucher.max_discount_amount)
          : null,
      max_uses: voucher.max_uses !== null ? Number(voucher.max_uses) : null,
      max_uses_per_user: maxUsesPerUser,
      used_count: Number(voucher.used_count) || 0,
      valid_from: voucher.valid_from,
      valid_to: voucher.valid_to,
    },
    discount_amount: discountAmount,
  };
}

module.exports = {
  calculateDynamicRoomSubtotal,
  validateAndComputeVoucher,
};
