const { GoogleGenAI, Type } = require('@google/genai');
const { getDb } = require('../config/db');
const {
  calculateNights,
  getTodayIsoDate,
  parseIsoDateUtcMs,
} = require('../utils/dateUtils');
const { calculateDynamicRoomSubtotal } = require('../utils/pricingUtils');

const GEMINI_MODEL = 'gemini-2.5-flash';
const GEMINI_FALLBACK_MODELS = ['gemini-3.5-flash-lite'];
const MAX_HISTORY_ITEMS = 6;
const MAX_TOOL_TURNS = 3;

const CHAT_TOOL_DECLARATIONS = [
  {
    name: 'check_available_rooms',
    description:
      'Kiểm tra các phòng còn trống thực tế trong CSDL Aurora Hotel theo khoảng ngày nhận/trả phòng và số khách (tùy chọn), kèm giá động và liên kết đặt phòng.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        check_in: {
          type: Type.STRING,
          description: 'Ngày nhận phòng theo định dạng YYYY-MM-DD.',
        },
        check_out: {
          type: Type.STRING,
          description: 'Ngày trả phòng theo định dạng YYYY-MM-DD (sau ngày nhận phòng).',
        },
        guests_count: {
          type: Type.INTEGER,
          description: 'Số lượng khách tối thiểu cần chứa (tùy chọn, >= 1).',
        },
      },
      required: ['check_in', 'check_out'],
    },
  },
  {
    name: 'get_active_vouchers',
    description:
      'Lấy danh sách mã giảm giá (voucher) đang hoạt động, còn hạn và còn lượt sử dụng tại Aurora Hotel.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
];

const HOTEL_POLICIES = {
  checkInTime: '14:00',
  checkOutTime: '12:00',
  paymentMethods: ['Tiền mặt tại quầy', 'Thẻ ngân hàng', 'Chuyển khoản mã VietQR'],
};

function parseAmenities(raw) {
  if (Array.isArray(raw)) {
    return raw.map((item) => String(item).trim()).filter(Boolean);
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        return Array.isArray(parsed)
          ? parsed.map((item) => String(item).trim()).filter(Boolean)
          : [];
      } catch {
        return [];
      }
    }
    return trimmed
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}

function formatPriceVnd(amount) {
  return `${new Intl.NumberFormat('vi-VN').format(Math.round(Number(amount || 0)))} VNĐ`;
}

/**
 * Truy van du lieu loai phong thuc te tu SQLite kem so luong phong dang available.
 */
async function fetchRoomTypesContext() {
  const db = await getDb();
  const rows = await db.all(
    `SELECT
       rt.id,
       rt.name,
       rt.description,
       rt.base_price,
       rt.capacity,
       rt.amenities,
       COUNT(CASE WHEN r.status = 'available' THEN 1 END) AS available_rooms,
       COUNT(r.id) AS total_rooms
     FROM room_types rt
     LEFT JOIN rooms r ON r.room_type_id = rt.id
     GROUP BY rt.id
     ORDER BY rt.base_price ASC, rt.id ASC`
  );

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    description: (row.description || '').trim(),
    base_price: Number(row.base_price || 0),
    capacity: Number(row.capacity || 1),
    amenities: parseAmenities(row.amenities),
    available_rooms: Number(row.available_rooms || 0),
    total_rooms: Number(row.total_rooms || 0),
  }));
}

async function checkAvailableRoomsTool({ check_in, check_out, guests_count } = {}) {
  const checkIn = String(check_in || '').trim();
  const checkOut = String(check_out || '').trim();
  const today = getTodayIsoDate();

  if (parseIsoDateUtcMs(checkIn) === null || parseIsoDateUtcMs(checkOut) === null) {
    return {
      error: 'Định dạng ngày không hợp lệ. Vui lòng sử dụng YYYY-MM-DD.',
      rooms: [],
    };
  }
  if (checkIn < today) {
    return {
      error: `Ngày nhận phòng (${checkIn}) phải từ hôm nay (${today}) trở đi.`,
      rooms: [],
    };
  }

  const nights = calculateNights(checkIn, checkOut);
  if (nights === null) {
    return {
      error: 'Ngày trả phòng phải sau ngày nhận phòng ít nhất 1 đêm.',
      rooms: [],
    };
  }

  const conditions = [
    "r.status != 'maintenance'",
    `NOT EXISTS (
      SELECT 1 FROM bookings b
      WHERE b.room_id = r.id
        AND b.status NOT IN ('cancelled', 'completed', 'no_show')
        AND ? < b.check_out
        AND ? > b.check_in
    )`,
  ];
  const params = [checkIn, checkOut];

  let normalizedGuests = null;
  if (guests_count !== undefined && guests_count !== null && guests_count !== '') {
    const parsedGuests = Number(guests_count);
    if (Number.isInteger(parsedGuests) && parsedGuests >= 1) {
      normalizedGuests = parsedGuests;
      conditions.push('rt.capacity >= ?');
      params.push(parsedGuests);
    }
  }

  const db = await getDb();
  const rows = await db.all(
    `SELECT
       r.id,
       r.room_number,
       r.floor,
       r.room_type_id,
       rt.name AS room_type_name,
       rt.base_price,
       rt.capacity,
       rt.amenities
     FROM rooms r
     JOIN room_types rt ON r.room_type_id = rt.id
     WHERE ${conditions.join(' AND ')}
     ORDER BY rt.base_price ASC, r.floor ASC, r.room_number ASC`,
    params
  );

  const selectedRows = rows.slice(0, 8);
  const rooms = await Promise.all(
    selectedRows.map(async (row) => {
      const quote = await calculateDynamicRoomSubtotal(
        db,
        row.room_type_id,
        row.base_price,
        checkIn,
        checkOut
      );
      return {
        id: row.id,
        room_number: row.room_number,
        floor: row.floor,
        room_type_id: row.room_type_id,
        room_type_name: row.room_type_name,
        capacity: Number(row.capacity),
        base_price: Number(row.base_price),
        room_subtotal: quote.room_subtotal,
        dynamic_adjustment: quote.dynamic_adjustment,
        applied_rules: quote.applied_rules.map((rule) => rule.name),
        amenities: parseAmenities(row.amenities),
        booking_url: `/rooms/${row.id}?check_in=${checkIn}&check_out=${checkOut}`,
      };
    })
  );

  return {
    check_in: checkIn,
    check_out: checkOut,
    nights,
    guests_count: normalizedGuests,
    available_count: rows.length,
    rooms,
  };
}

async function getActiveVouchersTool() {
  const db = await getDb();
  const today = getTodayIsoDate();
  const rows = await db.all(
    `SELECT
       code,
       description,
       discount_type,
       discount_value,
       min_order_amount,
       max_discount_amount,
       max_uses,
       used_count,
       valid_from,
       valid_to
     FROM vouchers
     WHERE is_active = 1
       AND (valid_from IS NULL OR valid_from <= ?)
       AND (valid_to IS NULL OR valid_to >= ?)
       AND (max_uses IS NULL OR used_count < max_uses)
     ORDER BY id ASC`,
    [today, today]
  );

  return {
    vouchers: rows.map((v) => ({
      code: v.code,
      description: v.description || '',
      discount_type: v.discount_type,
      discount_value: Number(v.discount_value),
      min_order_amount: Number(v.min_order_amount || 0),
      max_discount_amount:
        v.max_discount_amount !== null && v.max_discount_amount !== undefined
          ? Number(v.max_discount_amount)
          : null,
      remaining_uses:
        v.max_uses !== null && v.max_uses !== undefined
          ? Math.max(0, Number(v.max_uses) - Number(v.used_count || 0))
          : null,
      valid_to: v.valid_to || null,
    })),
  };
}

async function executeChatTool(name, args) {
  if (name === 'check_available_rooms') {
    return checkAvailableRoomsTool(args || {});
  }
  if (name === 'get_active_vouchers') {
    return getActiveVouchersTool();
  }
  return { error: `Không hỗ trợ công cụ: ${name}` };
}

function buildSystemInstruction(roomTypes) {
  const today = getTodayIsoDate();
  const roomLines =
    roomTypes.length > 0
      ? roomTypes
          .map((rt, idx) => {
            const amenitiesText =
              rt.amenities.length > 0 ? rt.amenities.join(', ') : 'Đang cập nhật';
            return [
              `${idx + 1}. Hạng phòng ${rt.name}:`,
              `   - Giá niêm yết: ${formatPriceVnd(rt.base_price)}/đêm`,
              `   - Sức chứa tối đa: ${rt.capacity} người`,
              `   - Tình trạng hiện tại: ${rt.available_rooms} phòng đang trống (trên tổng số ${rt.total_rooms} phòng)`,
              `   - Tiện nghi: ${amenitiesText}`,
              `   - Mô tả: ${rt.description || 'Phòng nghỉ tiêu chuẩn tại Aurora Hotel.'}`,
            ].join('\n');
          })
          .join('\n')
      : 'Hiện chưa có dữ liệu loại phòng trong hệ thống.';

  return [
    'Bạn là trợ lý lễ tân ảo thân thiện, chuyên nghiệp của khách sạn Aurora Hotel.',
    `Hôm nay là ngày ${today}.`,
    'Nhiệm vụ của bạn là tư vấn loại phòng, giá phòng, sức chứa, tiện nghi, kiểm tra phòng trống theo ngày thực tế, tư vấn mã giảm giá (voucher) và quy định lưu trú cho khách hàng.',
    '',
    'DỮ LIỆU PHÒNG HIỆN TẠI TỪ HỆ THỐNG AURORA HOTEL (cập nhật trực tiếp từ CSDL):',
    roomLines,
    '',
    'QUY ĐỊNH CHUNG CỦA AURORA HOTEL:',
    `- Giờ nhận phòng (Check-in): Từ ${HOTEL_POLICIES.checkInTime}.`,
    `- Giờ trả phòng (Check-out): Trước ${HOTEL_POLICIES.checkOutTime}.`,
    `- Phương thức thanh toán được hỗ trợ: ${HOTEL_POLICIES.paymentMethods.join(', ')}.`,
    '',
    'CÔNG CỤ (TOOLS) BẠN CÓ THỂ GỌI:',
    '- Gọi `check_available_rooms({ check_in, check_out, guests_count })` khi khách hỏi phòng trống theo ngày cụ thể.',
    '- Gọi `get_active_vouchers({})` khi khách hỏi mã giảm giá, voucher, ưu đãi hoặc khuyến mãi.',
    '',
    'NGUYÊN TẮC TRẢ LỜI BẮT BUỘC:',
    '- Trả lời bằng tiếng Việt tự nhiên, lịch sự, thân thiện và ngắn gọn, dễ đọc.',
    '- CHỈ sử dụng đúng thông tin phòng, giá tiền (VNĐ), sức chứa, tiện nghi, số phòng trống, voucher và quy định từ dữ liệu/công cụ.',
    '- Khi gợi ý phòng trống từ `check_available_rooms`, luôn chèn liên kết markdown đúng định dạng: [Đặt phòng 101](/rooms/1?check_in=YYYY-MM-DD&check_out=YYYY-MM-DD).',
    '- KHÔNG bịa đặt tên hạng phòng mới, mức giá khác, khuyến mãi không có thật hoặc dịch vụ ngoài dữ liệu.',
  ].join('\n');
}

function normalizeHistory(rawHistory) {
  if (!Array.isArray(rawHistory)) return [];
  const recent = rawHistory.slice(-MAX_HISTORY_ITEMS);
  const contents = [];

  for (const item of recent) {
    if (!item || typeof item !== 'object') continue;
    const rawRole = String(item.role || item.sender || '').toLowerCase();
    const role =
      rawRole === 'user'
        ? 'user'
        : rawRole === 'model' || rawRole === 'assistant' || rawRole === 'ai' || rawRole === 'bot'
          ? 'model'
          : null;
    if (!role) continue;

    let text = '';
    if (typeof item.content === 'string') {
      text = item.content.trim();
    } else if (typeof item.text === 'string') {
      text = item.text.trim();
    } else if (Array.isArray(item.parts)) {
      text = item.parts
        .map((part) => (typeof part?.text === 'string' ? part.text : ''))
        .join(' ')
        .trim();
    }
    if (!text) continue;
    text = text.slice(0, 1000);

    // Gemini expects conversation history to start with a user turn
    if (contents.length === 0 && role !== 'user') continue;

    const prev = contents[contents.length - 1];
    if (prev && prev.role === role) {
      prev.parts[0].text += `\n${text}`;
    } else {
      contents.push({ role, parts: [{ text }] });
    }
  }

  return contents;
}

function buildContents(rawHistory, currentMessage) {
  const contents = normalizeHistory(rawHistory);
  const last = contents[contents.length - 1];
  if (last && last.role === 'user') {
    last.parts[0].text += `\n${currentMessage}`;
  } else {
    contents.push({ role: 'user', parts: [{ text: currentMessage }] });
  }
  return contents;
}

function stripVietnameseAccents(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

function formatRoomSummaryList(roomTypes) {
  if (roomTypes.length === 0) {
    return 'Hiện hệ thống chưa có dữ liệu loại phòng nào.';
  }

  return roomTypes
    .map((rt) => {
      const availability =
        rt.available_rooms > 0
          ? `còn ${rt.available_rooms} phòng trống`
          : 'tạm hết phòng trống';
      return `- **${rt.name}**: ${formatPriceVnd(rt.base_price)}/đêm • Tối đa ${rt.capacity} người • ${availability}`;
    })
    .join('\n');
}

function extractDatePairFromMessage(rawMessage) {
  const isoMatches = String(rawMessage || '').match(/\b\d{4}-\d{2}-\d{2}\b/g) || [];
  const validDates = [];

  for (const token of isoMatches) {
    if (parseIsoDateUtcMs(token) !== null) {
      validDates.push(token);
    }
    if (validDates.length >= 2) break;
  }

  if (validDates.length < 2) {
    const today = getTodayIsoDate();
    const currentYear = Number(today.slice(0, 4));
    const slashRegex = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/g;
    let match;
    while ((match = slashRegex.exec(String(rawMessage || ''))) !== null) {
      const day = Number(match[1]);
      const month = Number(match[2]);
      let year = match[3] ? Number(match[3]) : currentYear;
      if (month < 1 || month > 12 || day < 1 || day > 31) continue;

      let candidate = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      if (!match[3] && candidate < today) {
        year += 1;
        candidate = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      }
      if (parseIsoDateUtcMs(candidate) !== null) {
        validDates.push(candidate);
      }
      if (validDates.length >= 2) break;
    }
  }

  if (validDates.length >= 2 && validDates[1] > validDates[0]) {
    return { check_in: validDates[0], check_out: validDates[1] };
  }
  return null;
}

function formatVoucherLine(voucher) {
  const discountLabel =
    voucher.discount_type === 'percent'
      ? `giảm ${voucher.discount_value}%${voucher.max_discount_amount ? ` (tối đa ${formatPriceVnd(voucher.max_discount_amount)})` : ''}`
      : `giảm ${formatPriceVnd(voucher.discount_value)}`;
  const minText =
    voucher.min_order_amount > 0
      ? ` • Đơn từ ${formatPriceVnd(voucher.min_order_amount)}`
      : '';
  const expiryText = voucher.valid_to ? ` • HSD: ${voucher.valid_to}` : '';
  return `- **${voucher.code}**: ${discountLabel}${minText}${expiryText}${voucher.description ? ` — ${voucher.description}` : ''}`;
}

async function buildFallbackReply(message, roomTypes, reason = 'missing_key') {
  const normalized = stripVietnameseAccents(message);
  const hints = [];
  const guestMatch = normalized.match(/(\d+)\s*(nguoi|khach)/);
  const parsedGuests = guestMatch ? Number(guestMatch[1]) : null;
  const datePair = extractDatePairFromMessage(message);

  if (datePair) {
    const availability = await checkAvailableRoomsTool({
      check_in: datePair.check_in,
      check_out: datePair.check_out,
      guests_count: parsedGuests || undefined,
    });
    if (availability.error) {
      hints.push(availability.error);
    } else if (availability.rooms.length > 0) {
      const roomLines = availability.rooms
        .map(
          (room) =>
            `- **Phòng ${room.room_number}** (${room.room_type_name}, tầng ${room.floor}, tối đa ${room.capacity} khách): **${formatPriceVnd(room.room_subtotal)}** / ${availability.nights} đêm — [Đặt phòng ${room.room_number}](${room.booking_url})`
        )
        .join('\n');
      hints.push(
        `Kết quả kiểm tra phòng trống từ **${datePair.check_in}** đến **${datePair.check_out}** (${availability.nights} đêm${parsedGuests ? `, ${parsedGuests} khách` : ''}) — tìm thấy **${availability.available_count}** phòng:\n${roomLines}`
      );
    } else {
      hints.push(
        `Hiện không còn phòng trống phù hợp từ **${datePair.check_in}** đến **${datePair.check_out}**${parsedGuests ? ` cho ${parsedGuests} khách` : ''}. Anh/Chị có thể thử chọn khoảng ngày khác nhé.`
      );
    }
  }

  if (
    normalized.includes('voucher') ||
    normalized.includes('ma giam') ||
    normalized.includes('khuyen mai') ||
    normalized.includes('uu dai') ||
    normalized.includes('giam gia')
  ) {
    const voucherRes = await getActiveVouchersTool();
    if (voucherRes.vouchers.length > 0) {
      hints.push(
        `**Mã giảm giá đang áp dụng tại Aurora Hotel:**\n${voucherRes.vouchers.map(formatVoucherLine).join('\n')}`
      );
    } else {
      hints.push('Hiện tại chưa có mã giảm giá nào đang hoạt động.');
    }
  }

  if (
    normalized.includes('re nhat') ||
    normalized.includes('thap nhat') ||
    normalized.includes('tiet kiem')
  ) {
    const availableSorted = roomTypes.filter((rt) => rt.available_rooms > 0);
    const cheapest = availableSorted[0] || roomTypes[0];
    if (cheapest) {
      hints.push(
        `Phòng có giá tốt nhất hiện tại là hạng **${cheapest.name}** với giá **${formatPriceVnd(cheapest.base_price)}/đêm** (sức chứa ${cheapest.capacity} người, hiện còn ${cheapest.available_rooms} phòng trống).`
      );
    }
  }

  if (!datePair && (guestMatch || normalized.includes('gia dinh') || normalized.includes('nhom'))) {
    const neededGuests = parsedGuests || 4;
    const suitable = roomTypes.filter((rt) => rt.capacity >= neededGuests);
    if (suitable.length > 0) {
      const names = suitable
        .map(
          (rt) =>
            `**${rt.name}** (${formatPriceVnd(rt.base_price)}/đêm, tối đa ${rt.capacity} người, còn ${rt.available_rooms} phòng trống)`
        )
        .join('; ');
      hints.push(`Các hạng phòng phù hợp cho ${neededGuests} người gồm: ${names}.`);
    } else {
      hints.push(
        `Hiện tại sức chứa tối đa của mỗi phòng tại Aurora Hotel là ${Math.max(...roomTypes.map((r) => r.capacity), 1)} người/phòng.`
      );
    }
  }

  if (
    normalized.includes('nhan') ||
    normalized.includes('tra phong') ||
    normalized.includes('check') ||
    normalized.includes('gio') ||
    normalized.includes('thanh toan') ||
    normalized.includes('vietqr') ||
    normalized.includes('chuyen khoan')
  ) {
    hints.push(
      `Quy định tại Aurora Hotel: Nhận phòng (Check-in) từ **${HOTEL_POLICIES.checkInTime}**, trả phòng (Check-out) trước **${HOTEL_POLICIES.checkOutTime}**. Khách sạn hỗ trợ thanh toán bằng ${HOTEL_POLICIES.paymentMethods.join(', ')}.`
    );
  }

  const header =
    hints.length > 0
      ? hints.join('\n\n')
      : 'Chào Anh/Chị! Dưới đây là thông tin phòng đang mở tại **Aurora Hotel**:';

  const summary = formatRoomSummaryList(roomTypes);
  const note =
    reason === 'missing_key'
      ? '*(Ghi chú: Đang trả lời bằng chế độ tra cứu nhanh từ dữ liệu SQLite do chưa cấu hình GEMINI_API_KEY trong backend/.env.)*'
      : '*(Ghi chú: Trợ lý AI đang tạm bận, hệ thống hiển thị nhanh dữ liệu phòng trực tiếp từ Aurora Hotel.)*';

  return `${header}\n\n**Danh sách hạng phòng hiện có:**\n${summary}\n\n${note}`;
}

async function runGeminiWithTools(ai, modelName, initialContents, systemInstruction) {
  const contents = initialContents.map((entry) => ({
    role: entry.role,
    parts: entry.parts.map((part) => ({ ...part })),
  }));

  let lastResponse = null;
  for (let turn = 0; turn < MAX_TOOL_TURNS; turn += 1) {
    const response = await ai.models.generateContent({
      model: modelName,
      contents,
      config: {
        systemInstruction,
        temperature: 0.4,
        tools: [{ functionDeclarations: CHAT_TOOL_DECLARATIONS }],
      },
    });
    lastResponse = response;

    const functionCalls = Array.isArray(response?.functionCalls)
      ? response.functionCalls
      : [];

    if (functionCalls.length === 0) {
      const text = typeof response?.text === 'string' ? response.text.trim() : '';
      return text;
    }

    const modelContent = response?.candidates?.[0]?.content || {
      role: 'model',
      parts: functionCalls.map((call) => ({ functionCall: call })),
    };
    contents.push(modelContent);

    const functionResponseParts = [];
    for (const call of functionCalls) {
      const toolResult = await executeChatTool(call.name, call.args || {});
      const fnResponse = {
        name: call.name,
        response: toolResult,
      };
      if (call.id) {
        fnResponse.id = call.id;
      }
      functionResponseParts.push({ functionResponse: fnResponse });
    }

    contents.push({
      role: 'user',
      parts: functionResponseParts,
    });
  }

  return typeof lastResponse?.text === 'string' ? lastResponse.text.trim() : '';
}

/**
 * POST /api/chat
 * Endpoint cong khai cho tro ly ao tu van phong tu du lieu SQLite.
 */
async function chatWithAssistant(req, res, next) {
  try {
    const rawMessage = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    if (!rawMessage) {
      return res.status(400).json({
        message: 'Vui lòng nhập nội dung câu hỏi.',
      });
    }
    if (rawMessage.length > 1000) {
      return res.status(400).json({
        message: 'Tin nhắn quá dài (tối đa 1.000 ký tự). Vui lòng rút gọn câu hỏi.',
      });
    }

    const roomTypes = await fetchRoomTypesContext();
    const apiKey = String(process.env.GEMINI_API_KEY || '').trim();

    if (!apiKey) {
      return res.status(200).json({
        reply: await buildFallbackReply(rawMessage, roomTypes, 'missing_key'),
      });
    }

    const systemInstruction = buildSystemInstruction(roomTypes);
    const contents = buildContents(req.body?.history, rawMessage);

    try {
      const ai = new GoogleGenAI({ apiKey });
      const modelsToTry = [GEMINI_MODEL, ...GEMINI_FALLBACK_MODELS];
      let replyText = '';
      let lastAiError = null;

      for (const modelName of modelsToTry) {
        try {
          replyText = await runGeminiWithTools(ai, modelName, contents, systemInstruction);
          if (replyText) break;
        } catch (modelError) {
          lastAiError = modelError;
          const errMsg = String(modelError?.message || '');
          const isModelNotFound =
            modelError?.status === 404 ||
            errMsg.includes('NOT_FOUND') ||
            errMsg.includes('"code":404');
          if (!isModelNotFound) {
            throw modelError;
          }
          console.warn(`[Chat AI] Model ${modelName} không khả dụng, thử model dự phòng...`);
        }
      }

      if (!replyText) {
        if (lastAiError) console.error('[Chat AI Error]', lastAiError?.message || lastAiError);
        return res.status(200).json({
          reply: await buildFallbackReply(rawMessage, roomTypes, 'api_error'),
        });
      }

      return res.status(200).json({ reply: replyText });
    } catch (aiError) {
      console.error('[Chat AI Error]', aiError?.message || aiError);
      return res.status(200).json({
        reply: await buildFallbackReply(rawMessage, roomTypes, 'api_error'),
      });
    }
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  chatWithAssistant,
};
