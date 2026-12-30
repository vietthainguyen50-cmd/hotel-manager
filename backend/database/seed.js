require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const bcrypt = require('bcryptjs');
const { getDb, closeDb } = require('../src/config/db');

function formatDateOffset(offsetDays) {
  const now = new Date();
  const target = new Date(
    Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + offsetDays)
  );
  return target.toISOString().slice(0, 10);
}

/**
 * Tao ngay nam trong thang cach hien tai `monthsAgo` thang (0..3) de du lieu bieu do luon moi.
 */
function formatMonthStay(monthsAgo, dayOfMonth, nights) {
  const now = new Date();
  const clampedDay =
    monthsAgo === 0 ? Math.max(1, Math.min(dayOfMonth, now.getDate())) : dayOfMonth;
  const checkOutDate = new Date(
    Date.UTC(now.getFullYear(), now.getMonth() - monthsAgo, clampedDay)
  );
  const checkInDate = new Date(checkOutDate.getTime() - nights * 86400000);
  const checkOutIso = checkOutDate.toISOString().slice(0, 10);
  return {
    check_in: checkInDate.toISOString().slice(0, 10),
    check_out: checkOutIso,
    paid_at: `${checkOutIso} 12:00:00`,
  };
}

async function seed() {
  const db = await getDb();

  console.log('Dang khoi tao du lieu mau cho he thong khach san...');

  // 1. Tao tai khoan Admin, Le tan va Khach hang mau (idempotent)
  const isProd = process.env.NODE_ENV === 'production';
  const allowInsecureSeed =
    String(process.env.ALLOW_INSECURE_SEED || '').toLowerCase() === 'true';
  const adminPassword = String(process.env.SEED_ADMIN_PASSWORD || '').trim();
  const staffPassword = String(process.env.SEED_STAFF_PASSWORD || '').trim();
  const guestPassword = String(process.env.SEED_GUEST_PASSWORD || '').trim();

  if (isProd && !allowInsecureSeed && (!adminPassword || !staffPassword || !guestPassword)) {
    throw new Error(
      'Refusing to seed weak default passwords in production. Set SEED_ADMIN_PASSWORD, SEED_STAFF_PASSWORD, and SEED_GUEST_PASSWORD.'
    );
  }

  const adminHash = await bcrypt.hash(adminPassword || '123456', 10);
  const staffHash = await bcrypt.hash(staffPassword || '123456', 10);
  const guestHash = await bcrypt.hash(guestPassword || '123456', 10);

  await db.run(
    `INSERT OR IGNORE INTO users (full_name, email, password_hash, phone, role, is_active, email_verified)
     VALUES (?, ?, ?, ?, ?, 1, 1)`,
    ['Nguyễn Quản Trị', 'admin@hotel.com', adminHash, '0901000001', 'admin']
  );

  await db.run(
    `INSERT OR IGNORE INTO users (full_name, email, password_hash, phone, role, is_active, email_verified)
     VALUES (?, ?, ?, ?, ?, 1, 1)`,
    ['Lê Lễ Tân', 'letan@hotel.com', staffHash, '0903000003', 'staff']
  );

  await db.run(
    `INSERT OR IGNORE INTO users (full_name, email, password_hash, phone, role, is_active, email_verified)
     VALUES (?, ?, ?, ?, ?, 1, 1)`,
    ['Trần Minh Khách', 'khach@gmail.com', guestHash, '0902000002', 'guest']
  );

  const guestUser = await db.get('SELECT id FROM users WHERE email = ?', [
    'khach@gmail.com',
  ]);

  // 2. Tao 4 loai phong mau
  const roomTypes = [
    {
      name: 'Standard',
      description:
        'Phòng tiêu chuẩn thiết kế tinh tế, ấm cúng với đầy đủ tiện nghi cơ bản cho chuyến công tác hoặc nghỉ dưỡng ngắn ngày.',
      base_price: 850000,
      capacity: 2,
      amenities: JSON.stringify([
        'Wi-Fi tốc độ cao',
        'Điều hòa 2 chiều',
        'Smart TV 43 inch',
        'Bàn làm việc',
        'Phòng tắm đứng',
      ]),
      image_url:
        'https://images.unsplash.com/photo-1611892440504-42a792e24d32?auto=format&fit=crop&w=1000&q=80',
    },
    {
      name: 'Deluxe',
      description:
        'Không gian rộng rãi với ban công thoáng đãng hướng thành phố, trang bị bồn tắm thư giãn và quầy minibar cao cấp.',
      base_price: 1350000,
      capacity: 2,
      amenities: JSON.stringify([
        'Wi-Fi tốc độ cao',
        'Ban công hướng phố',
        'Bồn tắm nằm',
        'Mini Bar',
        'Smart TV 50 inch',
        'Máy pha cà phê',
      ]),
      image_url:
        'https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=1000&q=80',
    },
    {
      name: 'Family',
      description:
        'Lựa chọn lý tưởng cho gia đình hoặc nhóm bạn với 2 giường đôi cỡ lớn, khu vực sinh hoạt chung và gian bếp nhỏ tiện lợi.',
      base_price: 1950000,
      capacity: 4,
      amenities: JSON.stringify([
        '2 giường đôi King',
        'Wi-Fi tốc độ cao',
        'Phòng khách riêng',
        'Bếp nhỏ tiện nghi',
        'Tủ lạnh lớn',
        'Ban công rộng',
      ]),
      image_url:
        'https://images.unsplash.com/photo-1566665797739-1674de7a421a?auto=format&fit=crop&w=1000&q=80',
    },
    {
      name: 'VIP Suite',
      description:
        'Hạng phòng thượng lưu tại tầng cao nhất với tầm nhìn toàn cảnh, phòng khách sang trọng, bồn tắm Jacuzzi và đặc quyền phục vụ 24/7.',
      base_price: 3200000,
      capacity: 4,
      amenities: JSON.stringify([
        'Tầm nhìn toàn cảnh',
        'Bồn tắm Jacuzzi',
        'Phòng khách sang trọng',
        'Dịch vụ phòng 24/7',
        'Buffet sáng miễn phí',
        'Đưa đón sân bay',
      ]),
      image_url:
        'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?auto=format&fit=crop&w=1000&q=80',
    },
  ];

  const typeIdByName = {};
  for (const rt of roomTypes) {
    await db.run(
      `INSERT OR IGNORE INTO room_types (name, description, base_price, capacity, amenities, image_url)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [rt.name, rt.description, rt.base_price, rt.capacity, rt.amenities, rt.image_url]
    );
    const row = await db.get('SELECT id FROM room_types WHERE name = ?', [rt.name]);
    typeIdByName[rt.name] = row.id;
  }

  // 3. Tao 12 phong cu the (tang 1 -> tang 3: 101-104, 201-204, 301-304)
  const rooms = [
    { room_number: '101', type: 'Standard', floor: 1, status: 'available' },
    { room_number: '102', type: 'Standard', floor: 1, status: 'available' },
    { room_number: '103', type: 'Deluxe', floor: 1, status: 'available' },
    { room_number: '104', type: 'Family', floor: 1, status: 'available' },
    { room_number: '201', type: 'Standard', floor: 2, status: 'available' },
    { room_number: '202', type: 'Deluxe', floor: 2, status: 'available' },
    { room_number: '203', type: 'Deluxe', floor: 2, status: 'occupied' },
    { room_number: '204', type: 'Family', floor: 2, status: 'available' },
    { room_number: '301', type: 'Family', floor: 3, status: 'available' },
    { room_number: '302', type: 'Deluxe', floor: 3, status: 'available' },
    { room_number: '303', type: 'VIP Suite', floor: 3, status: 'available' },
    { room_number: '304', type: 'VIP Suite', floor: 3, status: 'available' },
  ];

  const roomByNumber = {};
  for (const r of rooms) {
    await db.run(
      `INSERT OR IGNORE INTO rooms (room_number, room_type_id, floor, status)
       VALUES (?, ?, ?, ?)`,
      [r.room_number, typeIdByName[r.type], r.floor, r.status]
    );
    const row = await db.get(
      `SELECT r.id, rt.base_price
       FROM rooms r
       JOIN room_types rt ON r.room_type_id = rt.id
       WHERE r.room_number = ?`,
      [r.room_number]
    );
    roomByNumber[r.room_number] = row;
  }

  // 4. Tao bo don dat phong mau da dang trang thai va rai deu 4 thang gan nhat
  const bookingCountRow = await db.get('SELECT COUNT(*) AS count FROM bookings');
  if (bookingCountRow.count === 0) {
    const completedSpecs = [
      // Thang T-3
      { room: '101', monthsAgo: 3, day: 8, nights: 2, guests: 2, method: 'cash' },
      { room: '103', monthsAgo: 3, day: 19, nights: 2, guests: 2, method: 'transfer' },
      // Thang T-2
      { room: '104', monthsAgo: 2, day: 7, nights: 2, guests: 3, method: 'card' },
      { room: '303', monthsAgo: 2, day: 21, nights: 2, guests: 2, method: 'transfer' },
      // Thang T-1
      { room: '102', monthsAgo: 1, day: 6, nights: 3, guests: 2, method: 'cash' },
      { room: '202', monthsAgo: 1, day: 14, nights: 2, guests: 2, method: 'transfer' },
      { room: '204', monthsAgo: 1, day: 24, nights: 2, guests: 4, method: 'card' },
      // Thang hien tai (T)
      { room: '302', monthsAgo: 0, day: 6, nights: 2, guests: 2, method: 'transfer' },
      { room: '304', monthsAgo: 0, day: 16, nights: 3, guests: 3, method: 'card' },
    ];

    const sampleBookings = completedSpecs.map((spec) => {
      const stay = formatMonthStay(spec.monthsAgo, spec.day, spec.nights);
      const room = roomByNumber[spec.room];
      return {
        user_id: guestUser.id,
        room_id: room.id,
        check_in: stay.check_in,
        check_out: stay.check_out,
        guests_count: spec.guests,
        total_price: room.base_price * spec.nights,
        status: 'completed',
        payment_method: spec.method,
        payment_status: 'paid',
        paid_at: stay.paid_at,
      };
    });

    // Cac trang thai khac nhau de bieu do tron day du mau sac
    sampleBookings.push(
      {
        user_id: guestUser.id,
        room_id: roomByNumber['203'].id,
        check_in: formatDateOffset(0),
        check_out: formatDateOffset(2),
        guests_count: 2,
        total_price: roomByNumber['203'].base_price * 2,
        status: 'checked_in',
        payment_method: 'transfer',
        payment_status: 'unpaid',
        paid_at: null,
      },
      {
        user_id: guestUser.id,
        room_id: roomByNumber['303'].id,
        check_in: formatDateOffset(3),
        check_out: formatDateOffset(6),
        guests_count: 3,
        total_price: roomByNumber['303'].base_price * 3,
        status: 'confirmed',
        payment_method: 'card',
        payment_status: 'unpaid',
        paid_at: null,
      },
      {
        user_id: guestUser.id,
        room_id: roomByNumber['301'].id,
        check_in: formatDateOffset(9),
        check_out: formatDateOffset(11),
        guests_count: 4,
        total_price: roomByNumber['301'].base_price * 2,
        status: 'confirmed',
        payment_method: 'transfer',
        payment_status: 'unpaid',
        paid_at: null,
      },
      {
        user_id: guestUser.id,
        room_id: roomByNumber['104'].id,
        check_in: formatDateOffset(5),
        check_out: formatDateOffset(7),
        guests_count: 4,
        total_price: roomByNumber['104'].base_price * 2,
        status: 'pending',
        payment_method: 'cash',
        payment_status: 'unpaid',
        paid_at: null,
      },
      {
        user_id: guestUser.id,
        room_id: roomByNumber['101'].id,
        check_in: formatDateOffset(8),
        check_out: formatDateOffset(10),
        guests_count: 2,
        total_price: roomByNumber['101'].base_price * 2,
        status: 'pending',
        payment_method: 'transfer',
        payment_status: 'unpaid',
        paid_at: null,
      },
      {
        user_id: guestUser.id,
        room_id: roomByNumber['201'].id,
        check_in: formatDateOffset(-4),
        check_out: formatDateOffset(-2),
        guests_count: 1,
        total_price: roomByNumber['201'].base_price * 2,
        status: 'cancelled',
        payment_method: 'cash',
        payment_status: 'unpaid',
        paid_at: null,
      }
    );

    for (const b of sampleBookings) {
      const result = await db.run(
        `INSERT INTO bookings (user_id, room_id, check_in, check_out, guests_count, total_price, status)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          b.user_id,
          b.room_id,
          b.check_in,
          b.check_out,
          b.guests_count,
          b.total_price,
          b.status,
        ]
      );

      await db.run(
        `INSERT INTO payments (booking_id, amount, method, status, paid_at)
         VALUES (?, ?, ?, ?, ?)`,
        [result.lastID, b.total_price, b.payment_method, b.payment_status, b.paid_at]
      );
    }
    console.log(`Da tao ${sampleBookings.length} don dat phong mau va ban ghi thanh toan.`);
  } else {
    console.log('Da co du lieu don dat phong, bo qua buoc chen don mau.');
  }

  // 5. Tao ma giam gia mau & quy tac gia cuoi tuan (idempotent)
  await db.run(
    `INSERT OR IGNORE INTO vouchers (
      code, description, discount_type, discount_value,
      min_order_amount, max_discount_amount, max_uses, max_uses_per_user, used_count, is_active
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 1)`,
    [
      'WELCOME10',
      'Giảm 10% cho đơn đặt phòng (tối đa 300.000đ)',
      'percent',
      10,
      0,
      300000,
      100,
      1,
    ]
  );

  await db.run(
    `INSERT OR IGNORE INTO vouchers (
      code, description, discount_type, discount_value,
      min_order_amount, max_discount_amount, max_uses, max_uses_per_user, used_count, is_active
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 1)`,
    [
      'AURORA200K',
      'Giảm trực tiếp 200.000đ cho đơn từ 1.500.000đ',
      'fixed',
      200000,
      1500000,
      null,
      50,
      null,
    ]
  );

  const weekendRuleName = 'Phụ thu cuối tuần (Thứ 6 - Thứ 7)';
  const existingWeekendRule = await db.get(
    "SELECT id FROM pricing_rules WHERE name = ? AND rule_type = 'weekend'",
    [weekendRuleName]
  );
  if (!existingWeekendRule) {
    await db.run(
      `INSERT INTO pricing_rules (
        name, room_type_id, rule_type, adjustment_type, adjustment_value, is_active
      ) VALUES (?, NULL, 'weekend', 'percent', 15, 1)`,
      [weekendRuleName]
    );
  }

  const summary = {
    users: (await db.get('SELECT COUNT(*) AS c FROM users')).c,
    room_types: (await db.get('SELECT COUNT(*) AS c FROM room_types')).c,
    rooms: (await db.get('SELECT COUNT(*) AS c FROM rooms')).c,
    bookings: (await db.get('SELECT COUNT(*) AS c FROM bookings')).c,
    payments: (await db.get('SELECT COUNT(*) AS c FROM payments')).c,
    vouchers: (await db.get('SELECT COUNT(*) AS c FROM vouchers')).c,
    pricing_rules: (await db.get('SELECT COUNT(*) AS c FROM pricing_rules')).c,
  };
  console.log('Hoan tat seed! Tong quan bang:', summary);
}

seed()
  .finally(async () => {
    await closeDb();
  })
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Loi khi chay seed:', err);
    process.exit(1);
  });
