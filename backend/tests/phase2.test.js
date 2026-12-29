const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const bcrypt = require('bcryptjs');

// Isolate test database and Phase 2 env vars before loading server/db modules
const TEMP_DB_PATH = path.join(
  os.tmpdir(),
  `hotel-manager-phase2-test-${process.pid}-${Date.now()}.db`
);
process.env.DB_PATH = TEMP_DB_PATH;
process.env.TURSO_DATABASE_URL = '';
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key';
process.env.GEMINI_API_KEY = '';
process.env.SMTP_HOST = '';
process.env.SMTP_USER = '';
process.env.SMTP_PASS = '';
process.env.BREVO_API_KEY = '';
process.env.RESEND_API_KEY = '';
process.env.PAYMENT_WEBHOOK_SECRET = 'test-webhook-secret-123';
process.env.ENABLE_WEBHOOK_SIMULATOR = 'true';

const app = require('../src/server');
const dbModule = require('../src/config/db');
const { getDb } = dbModule;

function isoOffset(days) {
  const now = new Date();
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
  const y = target.getFullYear();
  const m = String(target.getMonth() + 1).padStart(2, '0');
  const d = String(target.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function nextIsoFriday(minDaysAhead = 14) {
  const now = new Date();
  const base = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + minDaysAhead));
  const diff = (5 - base.getUTCDay() + 7) % 7;
  base.setUTCDate(base.getUTCDate() + diff);
  return base.toISOString().slice(0, 10);
}

function addIsoDays(iso, days) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

let server;
let baseUrl;
let adminToken;
let staffToken;
let guestToken;
let guest2Token;
let stdTypeId;
let dlxTypeId;
let room101Id;
let room102Id;
let room201Id;

async function api(method, urlPath, { token, body, headers: extraHeaders } = {}) {
  const headers = { ...(extraHeaders || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  return { status: res.status, headers: res.headers, data };
}

describe('Aurora Hotel Phase 2 API integration tests', () => {
  before(async () => {
    const db = await getDb();

    const hash = await bcrypt.hash('123456', 6);
    await db.run(
      `INSERT INTO users (full_name, email, password_hash, phone, role, is_active)
       VALUES (?, ?, ?, ?, 'admin', 1),
              (?, ?, ?, ?, 'staff', 1),
              (?, ?, ?, ?, 'guest', 1),
              (?, ?, ?, ?, 'guest', 1),
              (?, ?, ?, ?, 'guest', 1)`,
      [
        'Admin P2', 'admin@p2.local', hash, '0901000101',
        'Staff P2', 'staff@p2.local', hash, '0902000102',
        'Guest P2', 'guest@p2.local', hash, '0903000103',
        'Guest Two', 'guest2@p2.local', hash, '0904000104',
        'Reset User', 'reset@p2.local', hash, '0905000105',
      ]
    );

    const stdType = await db.run(
      `INSERT INTO room_types (name, description, base_price, capacity, amenities)
       VALUES ('Standard', 'Standard room', 1000000, 2, '["Wi-Fi"]')`
    );
    const dlxType = await db.run(
      `INSERT INTO room_types (name, description, base_price, capacity, amenities)
       VALUES ('Deluxe', 'Deluxe room', 1500000, 3, '["Wi-Fi","Balcony"]')`
    );
    stdTypeId = stdType.lastID;
    dlxTypeId = dlxType.lastID;

    const r101 = await db.run(
      `INSERT INTO rooms (room_number, room_type_id, floor, status) VALUES ('101', ?, 1, 'available')`,
      [stdTypeId]
    );
    const r102 = await db.run(
      `INSERT INTO rooms (room_number, room_type_id, floor, status) VALUES ('102', ?, 1, 'available')`,
      [stdTypeId]
    );
    const r201 = await db.run(
      `INSERT INTO rooms (room_number, room_type_id, floor, status) VALUES ('201', ?, 2, 'available')`,
      [dlxTypeId]
    );

    room101Id = r101.lastID;
    room102Id = r102.lastID;
    room201Id = r201.lastID;

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });

    const login = async (email) => {
      const res = await api('POST', '/api/auth/login', {
        body: { email, password: '123456' },
      });
      assert.equal(res.status, 200);
      return res.data.token;
    };

    adminToken = await login('admin@p2.local');
    staffToken = await login('staff@p2.local');
    guestToken = await login('guest@p2.local');
    guest2Token = await login('guest2@p2.local');
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (typeof dbModule.closeDb === 'function') {
      await dbModule.closeDb();
    } else {
      const db = await getDb();
      await db.close();
    }
    for (const suffix of ['', '-wal', '-shm', '-journal']) {
      fs.rmSync(`${TEMP_DB_PATH}${suffix}`, { force: true });
    }
  });

  it('1. enforces housekeeping lifecycle on checkout/check-in and supports force_dirty_checkin', async () => {
    // Booking 1: clean room allows check-in; checkout marks dirty
    const b1 = await api('POST', '/api/bookings', {
      token: guestToken,
      body: {
        room_id: room101Id,
        check_in: isoOffset(1),
        check_out: isoOffset(2),
        guests_count: 2,
        payment_method: 'cash',
      },
    });
    assert.equal(b1.status, 201);

    const ci1 = await api('PATCH', `/api/admin/bookings/${b1.data.booking.id}/status`, {
      token: staffToken,
      body: { status: 'checked_in' },
    });
    assert.equal(ci1.status, 200);

    const co1 = await api('PATCH', `/api/admin/bookings/${b1.data.booking.id}/status`, {
      token: staffToken,
      body: { status: 'completed' },
    });
    assert.equal(co1.status, 200);

    let roomsRes = await api('GET', '/api/admin/rooms', { token: staffToken });
    let r101 = roomsRes.data.rooms.find((r) => r.id === room101Id);
    assert.equal(r101.status, 'available');
    assert.equal(r101.housekeeping_status, 'dirty');

    // Booking 2: check-in on dirty room returns 409 ROOM_NOT_CLEAN
    const b2 = await api('POST', '/api/bookings', {
      token: guestToken,
      body: {
        room_id: room101Id,
        check_in: isoOffset(3),
        check_out: isoOffset(4),
        guests_count: 2,
        payment_method: 'cash',
      },
    });
    assert.equal(b2.status, 201);

    const blockedCi = await api('PATCH', `/api/admin/bookings/${b2.data.booking.id}/status`, {
      token: staffToken,
      body: { status: 'checked_in' },
    });
    assert.equal(blockedCi.status, 409);
    assert.equal(blockedCi.data.code, 'ROOM_NOT_CLEAN');
    assert.equal(blockedCi.data.housekeeping_status, 'dirty');

    // Invalid housekeeping value rejected
    const badHk = await api('PATCH', `/api/admin/rooms/${room101Id}/housekeeping`, {
      token: staffToken,
      body: { housekeeping_status: 'unknown' },
    });
    assert.equal(badHk.status, 400);

    // Cleaning room allows check-in
    const cleanRes = await api('PATCH', `/api/admin/rooms/${room101Id}/housekeeping`, {
      token: staffToken,
      body: { housekeeping_status: 'clean' },
    });
    assert.equal(cleanRes.status, 200);
    assert.equal(cleanRes.data.room.housekeeping_status, 'clean');

    const ci2 = await api('PATCH', `/api/admin/bookings/${b2.data.booking.id}/status`, {
      token: staffToken,
      body: { status: 'checked_in' },
    });
    assert.equal(ci2.status, 200);

    // Checkout makes room dirty again
    const co2 = await api('PATCH', `/api/admin/bookings/${b2.data.booking.id}/status`, {
      token: staffToken,
      body: { status: 'completed' },
    });
    assert.equal(co2.status, 200);

    roomsRes = await api('GET', '/api/admin/rooms', { token: staffToken });
    r101 = roomsRes.data.rooms.find((r) => r.id === room101Id);
    assert.equal(r101.housekeeping_status, 'dirty');

    // Booking 3: force_dirty_checkin bypasses dirty guard
    const b3 = await api('POST', '/api/bookings', {
      token: guestToken,
      body: {
        room_id: room101Id,
        check_in: isoOffset(5),
        check_out: isoOffset(6),
        guests_count: 2,
        payment_method: 'cash',
      },
    });
    assert.equal(b3.status, 201);

    const forceCi = await api('PATCH', `/api/admin/bookings/${b3.data.booking.id}/status`, {
      token: staffToken,
      body: { status: 'checked_in', force_dirty_checkin: true },
    });
    assert.equal(forceCi.status, 200);
    assert.equal(forceCi.data.booking.status, 'checked_in');

    const co3 = await api('PATCH', `/api/admin/bookings/${b3.data.booking.id}/status`, {
      token: staffToken,
      body: { status: 'completed' },
    });
    assert.equal(co3.status, 200);

    // Reset room 101 to clean
    await api('PATCH', `/api/admin/rooms/${room101Id}/housekeeping`, {
      token: staffToken,
      body: { housekeeping_status: 'clean' },
    });
  });

  it('2. records audit logs with parsed metadata and restricts GET /api/admin/audit-logs to admin', async () => {
    const staffForbidden = await api('GET', '/api/admin/audit-logs', { token: staffToken });
    assert.equal(staffForbidden.status, 403);

    const guestForbidden = await api('GET', '/api/admin/audit-logs', { token: guestToken });
    assert.equal(guestForbidden.status, 403);

    const logsRes = await api('GET', '/api/admin/audit-logs?limit=50', { token: adminToken });
    assert.equal(logsRes.status, 200);
    assert.ok(Array.isArray(logsRes.data.logs));
    assert.ok(logsRes.data.logs.length > 0);

    const hkLog = logsRes.data.logs.find((l) => l.action === 'room.housekeeping');
    assert.ok(hkLog, 'Expected room.housekeeping audit log');
    assert.equal(hkLog.entity_type, 'room');
    assert.equal(hkLog.entity_id, room101Id);
    assert.equal(typeof hkLog.metadata, 'object');
    assert.ok(hkLog.metadata !== null && !Array.isArray(hkLog.metadata));
    assert.equal(hkLog.actor_role, 'staff');

    const forceLog = logsRes.data.logs.find(
      (l) => l.action === 'booking.status' && l.metadata?.force_dirty_checkin === true
    );
    assert.ok(forceLog, 'Expected booking.status audit log with force_dirty_checkin: true');

    const filteredRes = await api(
      'GET',
      '/api/admin/audit-logs?entity_type=room&action=room.housekeeping',
      { token: adminToken }
    );
    assert.equal(filteredRes.status, 200);
    assert.ok(filteredRes.data.logs.length >= 2);
    assert.ok(filteredRes.data.logs.every((l) => l.action === 'room.housekeeping'));
  });

  it('3. applies dynamic pricing rules and vouchers across quote, online, walk-in, and handles CRUD & exhaustion', async () => {
    const friday = nextIsoFriday(14);
    const saturday = addIsoDays(friday, 1);
    const sunday = addIsoDays(friday, 2);

    // Create weekend +20% rule (all room types)
    const weekendRuleRes = await api('POST', '/api/admin/pricing-rules', {
      token: adminToken,
      body: {
        name: 'Phụ thu cuối tuần P2',
        room_type_id: null,
        rule_type: 'weekend',
        adjustment_type: 'percent',
        adjustment_value: 20,
        is_active: 1,
      },
    });
    assert.equal(weekendRuleRes.status, 201);
    const weekendRuleId = weekendRuleRes.data.rule.id;

    // Create date_range +100k/night rule for Standard rooms on Fri-Sat
    const rangeRuleRes = await api('POST', '/api/admin/pricing-rules', {
      token: adminToken,
      body: {
        name: 'Cao điểm thử nghiệm',
        room_type_id: stdTypeId,
        rule_type: 'date_range',
        adjustment_type: 'fixed',
        adjustment_value: 100000,
        start_date: friday,
        end_date: saturday,
        is_active: 1,
      },
    });
    assert.equal(rangeRuleRes.status, 201);
    const rangeRuleId = rangeRuleRes.data.rule.id;

    // Create voucher SAVE10 with max_uses: 2, cap 250k
    const voucherRes = await api('POST', '/api/admin/vouchers', {
      token: adminToken,
      body: {
        code: 'SAVE10',
        description: 'Giảm 10% tối đa 250k',
        discount_type: 'percent',
        discount_value: 10,
        min_order_amount: 1000000,
        max_discount_amount: 250000,
        max_uses: 2,
        is_active: 1,
      },
    });
    assert.equal(voucherRes.status, 201);
    const voucherId = voucherRes.data.voucher.id;

    // Quote reflects both pricing rules and capped voucher discount
    // Base: 2 * 1,000,000 = 2,000,000; Weekend: +400,000; Date range: +200,000 => 2,600,000
    // Voucher 10% = 260,000 -> capped at 250,000 => total 2,350,000
    const quoteRes = await api('POST', '/api/pricing/quote', {
      body: {
        room_id: room101Id,
        check_in: friday,
        check_out: sunday,
        voucher_code: 'save10',
      },
    });
    assert.equal(quoteRes.status, 200);
    assert.equal(quoteRes.data.nights, 2);
    assert.equal(quoteRes.data.base_subtotal, 2000000);
    assert.equal(quoteRes.data.dynamic_adjustment, 600000);
    assert.equal(quoteRes.data.room_subtotal, 2600000);
    assert.equal(quoteRes.data.applied_rules.length, 2);
    assert.equal(quoteRes.data.discount_amount, 250000);
    assert.equal(quoteRes.data.total_price, 2350000);
    assert.equal(quoteRes.data.voucher.code, 'SAVE10');

    // Public voucher validation endpoint
    const validateRes = await api('POST', '/api/vouchers/validate', {
      body: { code: 'SAVE10', order_amount: 2600000 },
    });
    assert.equal(validateRes.status, 200);
    assert.equal(validateRes.data.valid, true);
    assert.equal(validateRes.data.discount_amount, 250000);

    // 1st usage: online booking
    const onlineRes = await api('POST', '/api/bookings', {
      token: guestToken,
      body: {
        room_id: room101Id,
        check_in: friday,
        check_out: sunday,
        guests_count: 2,
        payment_method: 'transfer',
        voucher_code: 'save10',
      },
    });
    assert.equal(onlineRes.status, 201);
    assert.equal(onlineRes.data.booking.room_subtotal, 2600000);
    assert.equal(onlineRes.data.booking.discount_amount, 250000);
    assert.equal(onlineRes.data.booking.voucher_code, 'SAVE10');
    assert.equal(onlineRes.data.booking.total_price, 2350000);

    // 2nd usage: walk-in booking
    const walkInRes = await api('POST', '/api/admin/bookings/walk-in', {
      token: staffToken,
      body: {
        guest_name: 'Walkin Voucher',
        guest_phone: '0911222333',
        guest_id_number: '001200055566',
        room_id: room102Id,
        check_in: friday,
        check_out: sunday,
        guests_count: 2,
        payment_method: 'cash',
        initial_payment_amount: 500000,
        voucher_code: 'SAVE10',
      },
    });
    assert.equal(walkInRes.status, 201);
    assert.equal(walkInRes.data.booking.discount_amount, 250000);
    assert.equal(walkInRes.data.booking.total_price, 2350000);

    // Verify used_count === 2
    const listVouchersRes = await api('GET', '/api/admin/vouchers', { token: adminToken });
    assert.equal(listVouchersRes.status, 200);
    const savedVoucher = listVouchersRes.data.vouchers.find((v) => v.id === voucherId);
    assert.equal(savedVoucher.used_count, 2);

    // 3rd usage with exhausted voucher fails (400 or 409)
    const exhaustedRes = await api('POST', '/api/bookings', {
      token: guestToken,
      body: {
        room_id: room201Id,
        check_in: friday,
        check_out: sunday,
        guests_count: 2,
        payment_method: 'cash',
        voucher_code: 'SAVE10',
      },
    });
    assert.ok(
      exhaustedRes.status === 400 || exhaustedRes.status === 409,
      `Expected 400 or 409 for exhausted voucher, got ${exhaustedRes.status}`
    );

    // CRUD update & delete cleanup for pricing rules and voucher
    const updRule = await api('PUT', `/api/admin/pricing-rules/${rangeRuleId}`, {
      token: adminToken,
      body: {
        name: 'Cao điểm đã cập nhật',
        room_type_id: stdTypeId,
        rule_type: 'date_range',
        adjustment_type: 'fixed',
        adjustment_value: 150000,
        start_date: friday,
        end_date: saturday,
        is_active: 0,
      },
    });
    assert.equal(updRule.status, 200);
    assert.equal(updRule.data.rule.adjustment_value, 150000);
    assert.equal(updRule.data.rule.is_active, 0);

    const updVoucher = await api('PUT', `/api/admin/vouchers/${voucherId}`, {
      token: adminToken,
      body: {
        code: 'SAVE10',
        description: 'Updated',
        discount_type: 'percent',
        discount_value: 10,
        min_order_amount: 1000000,
        max_discount_amount: 250000,
        max_uses: 2,
        is_active: 0,
      },
    });
    assert.equal(updVoucher.status, 200);
    assert.equal(updVoucher.data.voucher.is_active, 0);

    assert.equal(
      (await api('DELETE', `/api/admin/pricing-rules/${rangeRuleId}`, { token: adminToken })).status,
      200
    );
    assert.equal(
      (await api('DELETE', `/api/admin/pricing-rules/${weekendRuleId}`, { token: adminToken })).status,
      200
    );
    assert.equal(
      (await api('DELETE', `/api/admin/vouchers/${voucherId}`, { token: adminToken })).status,
      200
    );

    const rulesAfter = await api('GET', '/api/admin/pricing-rules', { token: adminToken });
    assert.equal(rulesAfter.data.rules.length, 0);
    const vouchersAfter = await api('GET', '/api/admin/vouchers', { token: adminToken });
    assert.equal(vouchersAfter.data.vouchers.length, 0);
  });

  it('4. persists gallery_images on room types and enforces review lifecycle & rating aggregates', async () => {
    // Create room type with gallery_images
    const initialGallery = ['/uploads/room-types/g1.jpg', '/uploads/room-types/g2.jpg'];
    const createTypeRes = await api('POST', '/api/admin/room-types', {
      token: adminToken,
      body: {
        name: 'Suite Gallery',
        description: 'Suite with photo gallery',
        base_price: 2500000,
        capacity: 4,
        amenities: ['Wi-Fi', 'Bathtub'],
        image_url: '/uploads/room-types/cover.jpg',
        gallery_images: initialGallery,
      },
    });
    assert.equal(createTypeRes.status, 201);
    const suiteTypeId = createTypeRes.data.room_type.id;
    assert.deepEqual(createTypeRes.data.room_type.gallery_images, initialGallery);

    // Update gallery_images
    const updatedGallery = [
      '/uploads/room-types/g1.jpg',
      '/uploads/room-types/g2.jpg',
      '/uploads/room-types/g3.jpg',
    ];
    const updTypeRes = await api('PUT', `/api/admin/room-types/${suiteTypeId}`, {
      token: adminToken,
      body: {
        name: 'Suite Gallery',
        description: 'Updated description',
        base_price: 2500000,
        capacity: 4,
        amenities: ['Wi-Fi', 'Bathtub'],
        image_url: '/uploads/room-types/cover.jpg',
        gallery_images: updatedGallery,
      },
    });
    assert.equal(updTypeRes.status, 200);
    assert.deepEqual(updTypeRes.data.room_type.gallery_images, updatedGallery);

    // Verify in GET /api/room-types
    const rtListRes = await api('GET', '/api/room-types');
    assert.equal(rtListRes.status, 200);
    const foundType = rtListRes.data.room_types.find((rt) => rt.id === suiteTypeId);
    assert.ok(foundType);
    assert.deepEqual(foundType.gallery_images, updatedGallery);

    // Create a room of this type and verify GET /api/rooms/:id
    const suiteRoomRes = await api('POST', '/api/admin/rooms', {
      token: adminToken,
      body: { room_number: '301', room_type_id: suiteTypeId, floor: 3, status: 'available' },
    });
    assert.equal(suiteRoomRes.status, 201);
    const suiteRoomId = suiteRoomRes.data.room.id;

    let roomDetailRes = await api('GET', `/api/rooms/${suiteRoomId}`);
    assert.equal(roomDetailRes.status, 200);
    assert.deepEqual(roomDetailRes.data.room.gallery_images, updatedGallery);
    assert.equal(roomDetailRes.data.room.review_count, 0);
    assert.equal(roomDetailRes.data.room.average_rating, null);

    // Create booking for guest
    const bookingRes = await api('POST', '/api/bookings', {
      token: guestToken,
      body: {
        room_id: suiteRoomId,
        check_in: isoOffset(30),
        check_out: isoOffset(32),
        guests_count: 2,
        payment_method: 'cash',
      },
    });
    assert.equal(bookingRes.status, 201);
    const bookingId = bookingRes.data.booking.id;

    // Review rejected on pending booking (400)
    const earlyReview = await api('POST', '/api/reviews', {
      token: guestToken,
      body: { booking_id: bookingId, rating: 5, comment: 'Quá sớm' },
    });
    assert.equal(earlyReview.status, 400);

    // Complete booking (check-in -> check-out)
    assert.equal(
      (
        await api('PATCH', `/api/admin/bookings/${bookingId}/status`, {
          token: staffToken,
          body: { status: 'checked_in' },
        })
      ).status,
      200
    );
    assert.equal(
      (
        await api('PATCH', `/api/admin/bookings/${bookingId}/status`, {
          token: staffToken,
          body: { status: 'completed' },
        })
      ).status,
      200
    );

    // Non-owner cannot review (403)
    const wrongOwner = await api('POST', '/api/reviews', {
      token: guest2Token,
      body: { booking_id: bookingId, rating: 1, comment: 'Không phải đơn của tôi' },
    });
    assert.equal(wrongOwner.status, 403);

    // Owner submits review (201)
    const reviewRes = await api('POST', '/api/reviews', {
      token: guestToken,
      body: { booking_id: bookingId, rating: 5, comment: 'Phòng rộng và view đẹp!' },
    });
    assert.equal(reviewRes.status, 201);
    const reviewId = reviewRes.data.review.id;
    assert.equal(reviewRes.data.review.rating, 5);

    // Duplicate review returns 409
    const dupReview = await api('POST', '/api/reviews', {
      token: guestToken,
      body: { booking_id: bookingId, rating: 4, comment: 'Đánh giá lần 2' },
    });
    assert.equal(dupReview.status, 409);

    // GET /api/rooms/:id and GET /api/reviews?room_type_id=... reflect updated ratings
    roomDetailRes = await api('GET', `/api/rooms/${suiteRoomId}`);
    assert.equal(roomDetailRes.status, 200);
    assert.equal(roomDetailRes.data.room.average_rating, 5);
    assert.equal(roomDetailRes.data.room.review_count, 1);

    let reviewsList = await api('GET', `/api/reviews?room_type_id=${suiteTypeId}`);
    assert.equal(reviewsList.status, 200);
    assert.equal(reviewsList.data.summary.average_rating, 5);
    assert.equal(reviewsList.data.summary.total_reviews, 1);
    assert.equal(reviewsList.data.reviews.length, 1);

    // GET /api/bookings/my includes has_review: true & review object
    const myRes = await api('GET', '/api/bookings/my', { token: guestToken });
    assert.equal(myRes.status, 200);
    const reviewedBooking = myRes.data.bookings.find((b) => b.id === bookingId);
    assert.ok(reviewedBooking);
    assert.equal(reviewedBooking.has_review, true);
    assert.equal(reviewedBooking.review.rating, 5);
    assert.equal(reviewedBooking.review.comment, 'Phòng rộng và view đẹp!');

    // Staff cannot delete review (403); admin deletes cleanly via DELETE /api/admin/reviews/:id
    const staffDel = await api('DELETE', `/api/admin/reviews/${reviewId}`, { token: staffToken });
    assert.equal(staffDel.status, 403);

    const adminDel = await api('DELETE', `/api/admin/reviews/${reviewId}`, { token: adminToken });
    assert.equal(adminDel.status, 200);

    reviewsList = await api('GET', `/api/reviews?room_type_id=${suiteTypeId}`);
    assert.equal(reviewsList.status, 200);
    assert.equal(reviewsList.data.summary.total_reviews, 0);
    assert.equal(reviewsList.data.summary.average_rating, null);

    // Suppress unused variable warning for dlxTypeId if untouched
    assert.ok(dlxTypeId > 0);
  });

  it('5. returns real room availability links and active voucher info from /api/chat fallback mode', async () => {
    const createVoucher = await api('POST', '/api/admin/vouchers', {
      token: adminToken,
      body: {
        code: 'CHATWELCOME',
        description: 'Ưu đãi đặt qua trợ lý ảo',
        discount_type: 'fixed',
        discount_value: 150000,
        min_order_amount: 500000,
        valid_to: isoOffset(90),
        is_active: 1,
      },
    });
    assert.equal(createVoucher.status, 201);

    const checkInIso = isoOffset(50);
    const checkOutIso = isoOffset(52);
    const availRes = await api('POST', '/api/chat', {
      body: {
        message: `Tìm phòng trống từ ${checkInIso} đến ${checkOutIso} cho 2 khách`,
      },
    });
    assert.equal(availRes.status, 200);
    assert.match(availRes.data.reply, /\/rooms\/\d+\?check_in=/);
    assert.ok(availRes.data.reply.includes(checkInIso));
    assert.ok(availRes.data.reply.includes(checkOutIso));

    const [, m1, d1] = checkInIso.split('-');
    const [, m2, d2] = checkOutIso.split('-');
    const slashRes = await api('POST', '/api/chat', {
      body: {
        message: `Còn phòng trống từ ${d1}/${m1} đến ${d2}/${m2} không?`,
      },
    });
    assert.equal(slashRes.status, 200);
    assert.match(slashRes.data.reply, /\/rooms\/\d+\?check_in=/);

    const voucherChatRes = await api('POST', '/api/chat', {
      body: {
        message: 'Khách sạn có mã giảm giá hay voucher nào đang áp dụng không?',
      },
    });
    assert.equal(voucherChatRes.status, 200);
    assert.ok(voucherChatRes.data.reply.includes('CHATWELCOME'));
  });

  it('6. handles forgot-password / reset-password flow and prevents token reuse', async () => {
    // Unknown email returns generic 200 without dev_reset_token
    const unknownRes = await api('POST', '/api/auth/forgot-password', {
      body: { email: 'nonexistent@p2.local' },
    });
    assert.equal(unknownRes.status, 200);
    assert.equal(unknownRes.data.dev_reset_token, undefined);

    // Known email returns 200 with dev_reset_token in test mode without SMTP
    const forgotRes = await api('POST', '/api/auth/forgot-password', {
      body: { email: 'reset@p2.local' },
    });
    assert.equal(forgotRes.status, 200);
    assert.equal(typeof forgotRes.data.dev_reset_token, 'string');
    assert.ok(forgotRes.data.dev_reset_token.length > 10);
    const resetToken = forgotRes.data.dev_reset_token;

    // Reset password succeeds
    const resetRes = await api('POST', '/api/auth/reset-password', {
      body: { token: resetToken, newPassword: 'newpassword789' },
    });
    assert.equal(resetRes.status, 200);

    // Login with new password succeeds (200)
    const newLogin = await api('POST', '/api/auth/login', {
      body: { email: 'reset@p2.local', password: 'newpassword789' },
    });
    assert.equal(newLogin.status, 200);
    assert.ok(newLogin.data.token);

    // Login with old password fails (401)
    const oldLogin = await api('POST', '/api/auth/login', {
      body: { email: 'reset@p2.local', password: '123456' },
    });
    assert.equal(oldLogin.status, 401);

    // Reusing the same reset token fails (400)
    const reuseRes = await api('POST', '/api/auth/reset-password', {
      body: { token: resetToken, newPassword: 'anotherpassword999' },
    });
    assert.equal(reuseRes.status, 400);
  });

  it('7. verifies VietQR config, payment webhook secret/idempotency/auto-confirm, and simulator', async () => {
    const configRes = await api('GET', '/api/payments/vietqr-config');
    assert.equal(configRes.status, 200);
    assert.ok(configRes.data.bank_id);
    assert.ok(configRes.data.account_no);
    assert.ok(configRes.data.account_name);
    assert.equal(configRes.data.webhook_enabled, true);
    assert.equal(configRes.data.simulator_enabled, true);

    // Booking A: full payment via Authorization: Apikey
    const bARes = await api('POST', '/api/bookings', {
      token: guestToken,
      body: {
        room_id: room201Id,
        check_in: isoOffset(60),
        check_out: isoOffset(62),
        guests_count: 2,
        payment_method: 'transfer',
      },
    });
    assert.equal(bARes.status, 201);
    const bAId = bARes.data.booking.id;
    const bATotal = bARes.data.booking.total_price;
    assert.equal(bARes.data.booking.status, 'pending');
    assert.equal(bARes.data.booking.payment_status, 'unpaid');

    // Missing secret -> 401
    const noSecret = await api('POST', '/api/webhooks/payment', {
      body: {
        content: `DATPHONG${bAId}`,
        transferAmount: bATotal,
        referenceCode: 'TX-UNAUTH-1',
      },
    });
    assert.equal(noSecret.status, 401);

    // Wrong secret -> 401
    const wrongSecret = await api('POST', '/api/webhooks/payment', {
      headers: { 'x-webhook-secret': 'wrong-secret' },
      body: {
        content: `DATPHONG${bAId}`,
        transferAmount: bATotal,
        referenceCode: 'TX-UNAUTH-2',
      },
    });
    assert.equal(wrongSecret.status, 401);

    // Valid webhook with Authorization: Apikey
    const webhookRes = await api('POST', '/api/webhooks/payment', {
      headers: { Authorization: 'Apikey test-webhook-secret-123' },
      body: {
        content: `Thanh toan DATPHONG${bAId} ngay`,
        transferAmount: bATotal,
        referenceCode: 'TX-WEBHOOK-001',
      },
    });
    assert.equal(webhookRes.status, 200);
    assert.equal(webhookRes.data.success, true);
    assert.equal(webhookRes.data.duplicate, false);
    assert.equal(webhookRes.data.auto_confirmed, true);
    assert.equal(webhookRes.data.booking.status, 'confirmed');
    assert.equal(webhookRes.data.booking.payment_status, 'paid');

    const db = await getDb();
    let paymentRow = await db.get('SELECT status, paid_amount FROM payments WHERE booking_id = ?', [
      bAId,
    ]);
    assert.equal(paymentRow.status, 'paid');
    assert.equal(paymentRow.paid_amount, bATotal);

    // Duplicate external_ref -> 200 { duplicate: true } with NO double credit
    const dupWebhook = await api('POST', '/api/webhooks/payment', {
      headers: { 'x-webhook-secret': 'test-webhook-secret-123' },
      body: {
        content: `DATPHONG${bAId}`,
        transferAmount: bATotal,
        referenceCode: 'TX-WEBHOOK-001',
      },
    });
    assert.equal(dupWebhook.status, 200);
    assert.equal(dupWebhook.data.duplicate, true);

    const txRows = await db.all(
      'SELECT * FROM payment_transactions WHERE booking_id = ?',
      [bAId]
    );
    assert.equal(txRows.length, 1);

    // Booking B: simulate-webhook marks unpaid transfer booking paid & confirmed
    const bBRes = await api('POST', '/api/bookings', {
      token: guestToken,
      body: {
        room_id: room201Id,
        check_in: isoOffset(65),
        check_out: isoOffset(67),
        guests_count: 2,
        payment_method: 'transfer',
      },
    });
    assert.equal(bBRes.status, 201);
    const bBId = bBRes.data.booking.id;

    const simRes = await api('POST', `/api/admin/bookings/${bBId}/simulate-webhook`, {
      token: staffToken,
    });
    assert.equal(simRes.status, 200);
    assert.equal(simRes.data.booking.payment_status, 'paid');
    assert.equal(simRes.data.booking.status, 'confirmed');
    assert.equal(simRes.data.booking.remaining_amount, 0);

    paymentRow = await db.get('SELECT status FROM payments WHERE booking_id = ?', [bBId]);
    assert.equal(paymentRow.status, 'paid');
  });

  it('8. enforces voucher max_uses_per_user across quote and online bookings, freeing quota on cancel', async () => {
    const createRes = await api('POST', '/api/admin/vouchers', {
      token: adminToken,
      body: {
        code: 'ONCEPERUSER',
        description: 'Mỗi tài khoản chỉ dùng 1 lần',
        discount_type: 'fixed',
        discount_value: 100000,
        min_order_amount: 0,
        max_uses: 10,
        max_uses_per_user: 1,
        is_active: 1,
      },
    });
    assert.equal(createRes.status, 201);
    assert.equal(createRes.data.voucher.max_uses_per_user, 1);

    // Guest 1 books with voucher -> 201
    const firstBooking = await api('POST', '/api/bookings', {
      token: guestToken,
      body: {
        room_id: room101Id,
        check_in: isoOffset(70),
        check_out: isoOffset(72),
        guests_count: 1,
        payment_method: 'cash',
        voucher_code: 'ONCEPERUSER',
      },
    });
    assert.equal(firstBooking.status, 201);
    const firstBookingId = firstBooking.data.booking.id;
    assert.equal(firstBooking.data.booking.voucher_code, 'ONCEPERUSER');
    assert.equal(firstBooking.data.booking.discount_amount, 100000);

    // Guest 1 quotes same voucher with auth -> voucher: null & voucher_error set
    const quoteRes = await api('POST', '/api/pricing/quote', {
      token: guestToken,
      body: {
        room_id: room102Id,
        check_in: isoOffset(73),
        check_out: isoOffset(75),
        voucher_code: 'ONCEPERUSER',
      },
    });
    assert.equal(quoteRes.status, 200);
    assert.equal(quoteRes.data.voucher, null);
    assert.ok(quoteRes.data.voucher_error);

    // Guest 1 tries 2nd booking with same voucher -> 400
    const secondBooking = await api('POST', '/api/bookings', {
      token: guestToken,
      body: {
        room_id: room102Id,
        check_in: isoOffset(73),
        check_out: isoOffset(75),
        guests_count: 1,
        payment_method: 'cash',
        voucher_code: 'ONCEPERUSER',
      },
    });
    assert.equal(secondBooking.status, 400);

    // Guest 2 books with same voucher -> 201
    const guest2Booking = await api('POST', '/api/bookings', {
      token: guest2Token,
      body: {
        room_id: room201Id,
        check_in: isoOffset(73),
        check_out: isoOffset(75),
        guests_count: 1,
        payment_method: 'cash',
        voucher_code: 'ONCEPERUSER',
      },
    });
    assert.equal(guest2Booking.status, 201);

    // Guest 1 cancels first booking -> quota freed, can book again with voucher -> 201
    const cancelRes = await api('PATCH', `/api/bookings/${firstBookingId}/cancel`, {
      token: guestToken,
    });
    assert.equal(cancelRes.status, 200);

    const retryBooking = await api('POST', '/api/bookings', {
      token: guestToken,
      body: {
        room_id: room101Id,
        check_in: isoOffset(76),
        check_out: isoOffset(78),
        guests_count: 1,
        payment_method: 'cash',
        voucher_code: 'ONCEPERUSER',
      },
    });
    assert.equal(retryBooking.status, 201);
    assert.equal(retryBooking.data.booking.voucher_code, 'ONCEPERUSER');
  });
});
