const { GoogleGenAI } = require('@google/genai');
const { getDb } = require('../config/db');

const GEMINI_MODEL = 'gemini-2.5-flash';
const GEMINI_FALLBACK_MODELS = ['gemini-3.5-flash-lite'];
const MAX_HISTORY_ITEMS = 6;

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

function buildSystemInstruction(roomTypes) {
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
    'Nhiệm vụ của bạn là tư vấn loại phòng, giá phòng, sức chứa, tiện nghi, tình trạng phòng trống và quy định lưu trú cho khách hàng.',
    '',
    'DỮ LIỆU PHÒNG HIỆN TẠI TỪ HỆ THỐNG AURORA HOTEL (cập nhật trực tiếp từ CSDL):',
    roomLines,
    '',
    'QUY ĐỊNH CHUNG CỦA AURORA HOTEL:',
    `- Giờ nhận phòng (Check-in): Từ ${HOTEL_POLICIES.checkInTime}.`,
    `- Giờ trả phòng (Check-out): Trước ${HOTEL_POLICIES.checkOutTime}.`,
    `- Phương thức thanh toán được hỗ trợ: ${HOTEL_POLICIES.paymentMethods.join(', ')}.`,
    '',
    'NGUYÊN TẮC TRẢ LỜI BẮT BUỘC:',
    '- Trả lời bằng tiếng Việt tự nhiên, lịch sự, thân thiện và ngắn gọn, dễ đọc.',
    '- CHỈ sử dụng đúng thông tin phòng, giá tiền (VNĐ), sức chứa, tiện nghi, số phòng trống và quy định được cung cấp ở trên.',
    '- KHÔNG bịa đặt tên hạng phòng mới, mức giá khác, khuyến mãi không có thật hoặc dịch vụ ngoài dữ liệu.',
    '- Nếu khách hỏi thông tin ngoài phạm vi dữ liệu hiện có (ví dụ kiểm tra đặt chỗ theo ngày cụ thể hoặc yêu cầu đặc biệt), hãy hướng dẫn khách dùng bộ lọc ngày trên trang chủ hoặc liên hệ trực tiếp quầy lễ tân Aurora Hotel.',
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

function buildFallbackReply(message, roomTypes, reason = 'missing_key') {
  const normalized = stripVietnameseAccents(message);
  const hints = [];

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

  const guestMatch = normalized.match(/(\d+)\s*(nguoi|khach)/);
  if (guestMatch || normalized.includes('gia dinh') || normalized.includes('nhom')) {
    const neededGuests = guestMatch ? Number(guestMatch[1]) : 4;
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
        reply: buildFallbackReply(rawMessage, roomTypes, 'missing_key'),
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
          const response = await ai.models.generateContent({
            model: modelName,
            contents,
            config: {
              systemInstruction,
              temperature: 0.4,
            },
          });
          replyText = typeof response?.text === 'string' ? response.text.trim() : '';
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
          reply: buildFallbackReply(rawMessage, roomTypes, 'api_error'),
        });
      }

      return res.status(200).json({ reply: replyText });
    } catch (aiError) {
      console.error('[Chat AI Error]', aiError?.message || aiError);
      return res.status(200).json({
        reply: buildFallbackReply(rawMessage, roomTypes, 'api_error'),
      });
    }
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  chatWithAssistant,
};
