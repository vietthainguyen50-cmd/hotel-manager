const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const bcrypt = require('bcryptjs');

// Isolate test database in os.tmpdir() before loading server/db modules
const TEMP_DB_PATH = path.join(
  os.tmpdir(),
  `hotel-manager-test-${process.pid}-${Date.now()}.db`
);
process.env.DB_PATH = TEMP_DB_PATH;
process.env.TURSO_DATABASE_URL = '';
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key';
process.env.GEMINI_API_KEY = '';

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

let server;
let baseUrl;
let adminToken;
let staffToken;
let guestToken;
let room101Id;
let room102Id;
let room201Id;

async function api(method, urlPath, { token, body, expectBuffer = false } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (expectBuffer) {
    const buf = Buffer.from(await res.arrayBuffer());
    return { status: res.status, headers: res.headers, data: buf };
  }

  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  return { status: res.status, headers: res.headers, data };
}

describe('Aurora Hotel API integration tests', () => {
  let guestBookingId;
  let walkInBookingId;

  before(async () => {
    const db = await getDb();

    const hash = await bcrypt.hash('123456', 6);
    await db.run(
      `INSERT INTO users (full_name, email, password_hash, phone, role, is_active)
       VALUES (?, ?, ?, ?, 'admin', 1),
              (?, ?, ?, ?, 'staff', 1),
              (?, ?, ?, ?, 'guest', 1)`,
      [
        'Admin Test', 'admin@test.local', hash, '0901000001',
        'Staff Test', 'staff@test.local', hash, '0902000002',
        'Guest Test', 'guest@test.local', hash, '0903000003',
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

    const r101 = await db.run(
      `INSERT INTO rooms (room_number, room_type_id, floor, status) VALUES ('101', ?, 1, 'available')`,
      [stdType.lastID]
    );
    const r102 = await db.run(
      `INSERT INTO rooms (room_number, room_type_id, floor, status) VALUES ('102', ?, 1, 'available')`,
      [stdType.lastID]
    );
    const r201 = await db.run(
      `INSERT INTO rooms (room_number, room_type_id, floor, status) VALUES ('201', ?, 2, 'available')`,
      [dlxType.lastID]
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

    adminToken = await login('admin@test.local');
    staffToken = await login('staff@test.local');
    guestToken = await login('guest@test.local');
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

  it('1. creates guest booking and blocks overlapping dates with 409', async () => {
    const createRes = await api('POST', '/api/bookings', {
      token: guestToken,
      body: {
        room_id: room101Id,
        check_in: isoOffset(1),
        check_out: isoOffset(3),
        guests_count: 2,
        payment_method: 'transfer',
      },
    });

    assert.equal(createRes.status, 201);
    const booking = createRes.data.booking;
    assert.equal(booking.status, 'pending');
    assert.equal(booking.total_price, 2000000);
    assert.equal(booking.payment_status, 'unpaid');
    assert.equal(booking.paid_amount, 0);
    assert.equal(booking.remaining_amount, 2000000);
    guestBookingId = booking.id;

    const overlapRes = await api('POST', '/api/bookings', {
      token: guestToken,
      body: {
        room_id: room101Id,
        check_in: isoOffset(2),
        check_out: isoOffset(4),
        guests_count: 2,
        payment_method: 'cash',
      },
    });
    assert.equal(overlapRes.status, 409);

    const myRes = await api('GET', '/api/bookings/my', { token: guestToken });
    assert.equal(myRes.status, 200);
    const mine = myRes.data.bookings.find((b) => b.id === guestBookingId);
    assert.ok(mine);
    assert.equal(mine.remaining_amount, 2000000);
  });

  it('2. syncs room status on check-in/check-out and enforces manual occupied lock', async () => {
    // Manual transition to 'occupied' is forbidden (400)
    const manualOccupied = await api('PATCH', `/api/admin/rooms/${room101Id}/status`, {
      token: staffToken,
      body: { status: 'occupied' },
    });
    assert.equal(manualOccupied.status, 400);

    // Check-in sets room to 'occupied' and stores CCCD
    const checkInRes = await api('PATCH', `/api/admin/bookings/${guestBookingId}/status`, {
      token: staffToken,
      body: { status: 'checked_in', guest_id_number: '001200012345' },
    });
    assert.equal(checkInRes.status, 200);
    assert.equal(checkInRes.data.booking.status, 'checked_in');
    assert.equal(checkInRes.data.booking.guest_id_number, '001200012345');

    let roomsRes = await api('GET', '/api/admin/rooms', { token: staffToken });
    let r101 = roomsRes.data.rooms.find((r) => r.id === room101Id);
    assert.equal(r101.status, 'occupied');

    // Changing status manually while guest is checked-in is blocked (409)
    const lockedRes = await api('PATCH', `/api/admin/rooms/${room101Id}/status`, {
      token: staffToken,
      body: { status: 'available' },
    });
    assert.equal(lockedRes.status, 409);

    // Check-out settles remaining balance and frees room
    const checkOutRes = await api('PATCH', `/api/admin/bookings/${guestBookingId}/status`, {
      token: staffToken,
      body: { status: 'completed' },
    });
    assert.equal(checkOutRes.status, 200);
    assert.equal(checkOutRes.data.booking.status, 'completed');
    assert.equal(checkOutRes.data.booking.payment_status, 'paid');
    assert.equal(checkOutRes.data.booking.remaining_amount, 0);

    roomsRes = await api('GET', '/api/admin/rooms', { token: staffToken });
    r101 = roomsRes.data.rooms.find((r) => r.id === room101Id);
    assert.equal(r101.status, 'available');
  });

  it('3. creates walk-in booking with CCCD, immediate check-in, and deposit', async () => {
    const res = await api('POST', '/api/admin/bookings/walk-in', {
      token: staffToken,
      body: {
        guest_name: 'Nguyễn Văn Walkin',
        guest_phone: '0909123456',
        guest_id_number: '079200098765',
        room_id: room102Id,
        check_in: isoOffset(0),
        check_out: isoOffset(2),
        guests_count: 2,
        payment_method: 'cash',
        initial_payment_amount: 600000,
        check_in_now: true,
        guest_note: 'Nhận phòng sớm tại quầy',
      },
    });

    assert.equal(res.status, 201);
    const booking = res.data.booking;
    assert.equal(booking.booking_source, 'walk_in');
    assert.equal(booking.status, 'checked_in');
    assert.equal(booking.guest_id_number, '079200098765');
    assert.equal(booking.total_price, 2000000);
    assert.equal(booking.payment_status, 'partial');
    assert.equal(booking.paid_amount, 600000);
    assert.equal(booking.remaining_amount, 1400000);
    walkInBookingId = booking.id;

    const roomsRes = await api('GET', '/api/admin/rooms', { token: staffToken });
    const r102 = roomsRes.data.rooms.find((r) => r.id === room102Id);
    assert.equal(r102.status, 'occupied');

    const txRes = await api('GET', `/api/admin/bookings/${walkInBookingId}/payments`, {
      token: staffToken,
    });
    assert.equal(txRes.status, 200);
    assert.equal(txRes.data.transactions.length, 1);
    assert.equal(txRes.data.transactions[0].type, 'deposit');
    assert.equal(txRes.data.transactions[0].amount, 600000);
  });

  it('4. handles payment transactions (deposit -> paid -> partial/refunded) and rejects overpay/over-refund', async () => {
    const created = await api('POST', '/api/bookings', {
      token: guestToken,
      body: {
        room_id: room101Id,
        check_in: isoOffset(10),
        check_out: isoOffset(12),
        guests_count: 2,
        payment_method: 'transfer',
      },
    });
    assert.equal(created.status, 201);
    const id = created.data.booking.id;

    // Partial deposit
    const depRes = await api('POST', `/api/admin/bookings/${id}/payments`, {
      token: staffToken,
      body: { type: 'deposit', amount: 500000, method: 'transfer', note: 'Cọc 25%' },
    });
    assert.equal(depRes.status, 201);
    assert.equal(depRes.data.booking.payment_status, 'partial');
    assert.equal(depRes.data.booking.paid_amount, 500000);
    assert.equal(depRes.data.booking.remaining_amount, 1500000);

    // Overpayment rejected (400)
    const overPay = await api('POST', `/api/admin/bookings/${id}/payments`, {
      token: staffToken,
      body: { type: 'payment', amount: 1600000, method: 'cash' },
    });
    assert.equal(overPay.status, 400);

    // Pay remaining -> paid
    const payRes = await api('POST', `/api/admin/bookings/${id}/payments`, {
      token: staffToken,
      body: { type: 'payment', amount: 1500000, method: 'cash' },
    });
    assert.equal(payRes.status, 201);
    assert.equal(payRes.data.booking.payment_status, 'paid');
    assert.equal(payRes.data.booking.paid_amount, 2000000);
    assert.equal(payRes.data.booking.remaining_amount, 0);

    // Over-refund rejected (400)
    const overRefund = await api('POST', `/api/admin/bookings/${id}/payments`, {
      token: staffToken,
      body: { type: 'refund', amount: 2100000, method: 'transfer' },
    });
    assert.equal(overRefund.status, 400);

    // Partial refund -> partial
    const partRefund = await api('POST', `/api/admin/bookings/${id}/payments`, {
      token: staffToken,
      body: { type: 'refund', amount: 500000, method: 'transfer', note: 'Hoàn một phần' },
    });
    assert.equal(partRefund.status, 201);
    assert.equal(partRefund.data.booking.payment_status, 'partial');
    assert.equal(partRefund.data.booking.paid_amount, 1500000);
    assert.equal(partRefund.data.booking.refunded_amount, 500000);
    assert.equal(partRefund.data.booking.remaining_amount, 500000);

    // Full refund of remaining net paid -> refunded
    const fullRefund = await api('POST', `/api/admin/bookings/${id}/payments`, {
      token: staffToken,
      body: { type: 'refund', amount: 1500000, method: 'transfer', note: 'Hoàn toàn bộ' },
    });
    assert.equal(fullRefund.status, 201);
    assert.equal(fullRefund.data.booking.payment_status, 'refunded');
    assert.equal(fullRefund.data.booking.paid_amount, 0);
    assert.equal(fullRefund.data.booking.refunded_amount, 2000000);
  });

  it('5. no_show transition frees date overlap for new bookings', async () => {
    const checkIn = isoOffset(20);
    const checkOut = isoOffset(22);

    const first = await api('POST', '/api/bookings', {
      token: guestToken,
      body: { room_id: room101Id, check_in: checkIn, check_out: checkOut, guests_count: 1 },
    });
    assert.equal(first.status, 201);

    // Blocked while still pending
    const blocked = await api('POST', '/api/bookings', {
      token: guestToken,
      body: { room_id: room101Id, check_in: checkIn, check_out: checkOut, guests_count: 1 },
    });
    assert.equal(blocked.status, 409);

    // Mark as no_show
    const noShowRes = await api('PATCH', `/api/admin/bookings/${first.data.booking.id}/status`, {
      token: staffToken,
      body: { status: 'no_show' },
    });
    assert.equal(noShowRes.status, 200);
    assert.equal(noShowRes.data.booking.status, 'no_show');

    // Same room and dates can now be booked
    const rebook = await api('POST', '/api/bookings', {
      token: guestToken,
      body: { room_id: room101Id, check_in: checkIn, check_out: checkOut, guests_count: 1 },
    });
    assert.equal(rebook.status, 201);
  });

  it('6. extra charges add/delete recalculates total_price, payments.amount, remaining_amount and syncs status', async () => {
    // Pay remaining 1,400,000 on walk-in booking so it becomes fully 'paid'
    const settleRes = await api('POST', `/api/admin/bookings/${walkInBookingId}/payments`, {
      token: staffToken,
      body: { type: 'payment', amount: 1400000, method: 'cash' },
    });
    assert.equal(settleRes.status, 201);
    assert.equal(settleRes.data.booking.payment_status, 'paid');

    // Add 200,000 minibar charge -> total becomes 2,200,000, status drops to 'partial'
    const addRes = await api('POST', `/api/admin/bookings/${walkInBookingId}/charges`, {
      token: staffToken,
      body: { name: 'Minibar', category: 'minibar', quantity: 2, unit_price: 100000 },
    });
    assert.equal(addRes.status, 201);
    assert.equal(addRes.data.booking.total_price, 2200000);
    assert.equal(addRes.data.booking.charges_total, 200000);
    assert.equal(addRes.data.booking.remaining_amount, 200000);
    assert.equal(addRes.data.booking.payment_status, 'partial');

    const db = await getDb();
    let paymentRow = await db.get('SELECT amount, status FROM payments WHERE booking_id = ?', [
      walkInBookingId,
    ]);
    assert.equal(paymentRow.amount, 2200000);
    assert.equal(paymentRow.status, 'partial');

    // Delete charge -> total returns to 2,000,000, status returns to 'paid'
    const chargeId = addRes.data.charge.id;
    const delRes = await api(
      'DELETE',
      `/api/admin/bookings/${walkInBookingId}/charges/${chargeId}`,
      { token: staffToken }
    );
    assert.equal(delRes.status, 200);
    assert.equal(delRes.data.booking.total_price, 2000000);
    assert.equal(delRes.data.booking.charges_total, 0);
    assert.equal(delRes.data.booking.remaining_amount, 0);
    assert.equal(delRes.data.booking.payment_status, 'paid');

    paymentRow = await db.get('SELECT amount, status FROM payments WHERE booking_id = ?', [
      walkInBookingId,
    ]);
    assert.equal(paymentRow.amount, 2000000);
    assert.equal(paymentRow.status, 'paid');
  });

  it('7. modify booking extends dates & swaps rooms while checked_in, preserving charges and syncing room statuses', async () => {
    const addCharge = await api('POST', `/api/admin/bookings/${walkInBookingId}/charges`, {
      token: staffToken,
      body: { name: 'Giặt ủi', category: 'laundry', quantity: 1, unit_price: 150000 },
    });
    assert.equal(addCharge.status, 201);

    // Extend from 2 nights to 3 nights and swap from room 102 (1,000,000) to room 201 (1,500,000)
    const modRes = await api('PATCH', `/api/admin/bookings/${walkInBookingId}/modify`, {
      token: staffToken,
      body: {
        room_id: room201Id,
        check_in: isoOffset(0),
        check_out: isoOffset(3),
        guests_count: 2,
      },
    });
    assert.equal(modRes.status, 200);
    const updated = modRes.data.booking;
    assert.equal(updated.room_id, room201Id);
    assert.equal(updated.charges_total, 150000);
    assert.equal(updated.room_total, 4500000);
    assert.equal(updated.total_price, 4650000);
    assert.equal(updated.paid_amount, 2000000);
    assert.equal(updated.remaining_amount, 2650000);
    assert.equal(updated.payment_status, 'partial');

    const roomsRes = await api('GET', '/api/admin/rooms', { token: staffToken });
    const r102 = roomsRes.data.rooms.find((r) => r.id === room102Id);
    const r201 = roomsRes.data.rooms.find((r) => r.id === room201Id);
    assert.equal(r102.status, 'available');
    assert.equal(r201.status, 'occupied');
  });

  it('8. returns hospitality KPIs (occupancy_rate, adr, revpar) and UTF-8 BOM CSV guest export with CCCD', async () => {
    const from = isoOffset(0);
    const to = isoOffset(30);

    // Staff cannot access admin-only analytics/exports
    const forbidden = await api('GET', `/api/admin/stats?from=${from}&to=${to}`, {
      token: staffToken,
    });
    assert.equal(forbidden.status, 403);

    const statsRes = await api('GET', `/api/admin/stats?from=${from}&to=${to}`, {
      token: adminToken,
    });
    assert.equal(statsRes.status, 200);
    const { kpis } = statsRes.data;
    assert.ok(kpis);
    assert.equal(kpis.from, from);
    assert.equal(kpis.to, to);
    assert.equal(typeof kpis.occupancy_rate, 'number');
    assert.equal(typeof kpis.adr, 'number');
    assert.equal(typeof kpis.revpar, 'number');
    assert.ok(kpis.occupancy_rate > 0);
    assert.ok(kpis.adr > 0);
    assert.ok(kpis.revpar > 0);
    assert.ok(kpis.room_nights_sold > 0);
    assert.ok(kpis.room_nights_available > 0);

    const csvRes = await api(
      'GET',
      `/api/admin/reports/export?type=guests&from=${from}&to=${to}`,
      { token: adminToken, expectBuffer: true }
    );
    assert.equal(csvRes.status, 200);
    assert.match(csvRes.headers.get('content-type') || '', /text\/csv/i);
    assert.deepEqual(
      [csvRes.data[0], csvRes.data[1], csvRes.data[2]],
      [0xef, 0xbb, 0xbf],
      'CSV should start with UTF-8 BOM (EF BB BF)'
    );
    const csvText = csvRes.data.toString('utf8');
    assert.ok(csvText.includes('079200098765'), 'CSV should include walk-in CCCD');
    assert.ok(csvText.includes('001200012345'), 'CSV should include check-in CCCD');
  });

  it('9. enforces RBAC: guest and staff get 403 on admin-only endpoints', async () => {
    const adminOnlyCalls = [
      ['GET', '/api/admin/stats'],
      ['GET', '/api/admin/users'],
      [
        'POST',
        '/api/admin/rooms',
        { room_number: '999', room_type_id: 1, floor: 9, status: 'available' },
      ],
    ];

    for (const token of [guestToken, staffToken]) {
      for (const [method, urlPath, body] of adminOnlyCalls) {
        const res = await api(method, urlPath, { token, body });
        assert.equal(res.status, 403, `Expected 403 for ${method} ${urlPath}`);
      }
    }
  });

  it('10. sets security headers and validates /api/chat input length with fallback reply', async () => {
    const healthRes = await api('GET', '/api/health');
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(healthRes.headers.get('cross-origin-resource-policy'), 'cross-origin');

    const emptyRes = await api('POST', '/api/chat', { body: { message: '   ' } });
    assert.equal(emptyRes.status, 400);

    const tooLongRes = await api('POST', '/api/chat', {
      body: { message: 'a'.repeat(1001) },
    });
    assert.equal(tooLongRes.status, 400);

    const okRes = await api('POST', '/api/chat', {
      body: {
        message: 'Phòng rẻ nhất là phòng nào?',
        history: [{ role: 'user', text: 'x'.repeat(1200) }],
      },
    });
    assert.equal(okRes.status, 200);
    assert.equal(typeof okRes.data.reply, 'string');
    assert.ok(okRes.data.reply.length > 0);
  });

  it('11. saves guest_note on online booking and rejects notes over 500 chars', async () => {
    const tooLongNoteRes = await api('POST', '/api/bookings', {
      token: guestToken,
      body: {
        room_id: room201Id,
        check_in: isoOffset(30),
        check_out: isoOffset(32),
        guests_count: 2,
        guest_note: 'n'.repeat(501),
      },
    });
    assert.equal(tooLongNoteRes.status, 400);

    const note = 'Cần phòng yên tĩnh tầng cao, check-in lúc 15:00';
    const createRes = await api('POST', '/api/bookings', {
      token: guestToken,
      body: {
        room_id: room201Id,
        check_in: isoOffset(30),
        check_out: isoOffset(32),
        guests_count: 2,
        payment_method: 'transfer',
        guest_note: `  ${note}  `,
      },
    });
    assert.equal(createRes.status, 201);
    const createdId = createRes.data.booking.id;
    assert.equal(createRes.data.booking.guest_note, note);
    assert.equal(createRes.data.booking.booking_source, 'online');

    const myRes = await api('GET', '/api/bookings/my', { token: guestToken });
    assert.equal(myRes.status, 200);
    const mine = myRes.data.bookings.find((b) => b.id === createdId);
    assert.ok(mine);
    assert.equal(mine.guest_note, note);

    const adminRes = await api('GET', '/api/admin/bookings', { token: adminToken });
    assert.equal(adminRes.status, 200);
    const adminBooking = adminRes.data.bookings.find((b) => b.id === createdId);
    assert.ok(adminBooking);
    assert.equal(adminBooking.guest_note, note);
  });

  it('12. creates all 7 performance indexes in SQLite schema', async () => {
    const expectedIndexes = [
      'idx_rooms_room_type_id',
      'idx_bookings_room_dates',
      'idx_bookings_user_id',
      'idx_bookings_status',
      'idx_bookings_created_at',
      'idx_booking_charges_booking_id',
      'idx_payment_transactions_booking_id',
    ];

    const db = await getDb();
    const rows = await db.all(
      `SELECT name FROM sqlite_master WHERE type = 'index'`
    );
    const existingNames = new Set(rows.map((r) => r.name));

    for (const indexName of expectedIndexes) {
      assert.ok(existingNames.has(indexName), `Missing index: ${indexName}`);
    }
  });
});
