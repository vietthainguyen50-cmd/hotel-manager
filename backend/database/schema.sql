PRAGMA foreign_keys = ON;

-- 1. Bang nguoi dung (Khach hang, Le tan & Quan tri vien)
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  phone TEXT,
  avatar_url TEXT,
  role TEXT NOT NULL DEFAULT 'guest' CHECK(role IN ('guest', 'staff', 'admin')),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0, 1)),
  email_verified INTEGER NOT NULL DEFAULT 0 CHECK(email_verified IN (0, 1)),
  google_id TEXT,
  token_version INTEGER NOT NULL DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 2. Bang loai phong
CREATE TABLE IF NOT EXISTS room_types (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  description TEXT,
  base_price REAL NOT NULL CHECK(base_price >= 0),
  capacity INTEGER NOT NULL CHECK(capacity >= 1),
  amenities TEXT NOT NULL DEFAULT '[]',
  image_url TEXT,
  gallery_images TEXT NOT NULL DEFAULT '[]'
);

-- 3. Bang phong cu the
CREATE TABLE IF NOT EXISTS rooms (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room_number TEXT NOT NULL UNIQUE,
  room_type_id INTEGER NOT NULL,
  floor INTEGER NOT NULL CHECK(floor >= 1),
  status TEXT NOT NULL DEFAULT 'available' CHECK(status IN ('available', 'occupied', 'maintenance')),
  housekeeping_status TEXT NOT NULL DEFAULT 'clean' CHECK(housekeeping_status IN ('clean', 'dirty', 'inspecting')),
  FOREIGN KEY (room_type_id) REFERENCES room_types(id) ON DELETE RESTRICT ON UPDATE CASCADE
);

-- 3b. Bang ma giam gia / voucher (khai bao truoc bookings de dam bao thu tu FK)
CREATE TABLE IF NOT EXISTS vouchers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  description TEXT,
  discount_type TEXT NOT NULL CHECK(discount_type IN ('percent', 'fixed')),
  discount_value REAL NOT NULL CHECK(discount_value > 0),
  min_order_amount REAL NOT NULL DEFAULT 0 CHECK(min_order_amount >= 0),
  max_discount_amount REAL CHECK(max_discount_amount IS NULL OR max_discount_amount >= 0),
  max_uses INTEGER CHECK(max_uses IS NULL OR max_uses >= 1),
  max_uses_per_user INTEGER CHECK(max_uses_per_user IS NULL OR max_uses_per_user >= 1),
  used_count INTEGER NOT NULL DEFAULT 0 CHECK(used_count >= 0),
  valid_from DATE,
  valid_to DATE,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0, 1)),
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 4. Bang don dat phong
CREATE TABLE IF NOT EXISTS bookings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  room_id INTEGER NOT NULL,
  check_in DATE NOT NULL,
  check_out DATE NOT NULL,
  guests_count INTEGER NOT NULL CHECK(guests_count >= 1),
  total_price REAL NOT NULL CHECK(total_price >= 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'confirmed', 'checked_in', 'completed', 'cancelled', 'no_show')),
  guest_id_number TEXT,
  guest_note TEXT,
  booking_source TEXT NOT NULL DEFAULT 'online' CHECK(booking_source IN ('online', 'walk_in')),
  voucher_id INTEGER REFERENCES vouchers(id) ON DELETE SET NULL,
  voucher_code TEXT,
  discount_amount REAL NOT NULL DEFAULT 0 CHECK(discount_amount >= 0),
  room_subtotal REAL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE RESTRICT ON UPDATE CASCADE
);

-- 5. Bang thanh toan
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_id INTEGER NOT NULL UNIQUE,
  amount REAL NOT NULL CHECK(amount >= 0),
  paid_amount REAL NOT NULL DEFAULT 0 CHECK(paid_amount >= 0),
  refunded_amount REAL NOT NULL DEFAULT 0 CHECK(refunded_amount >= 0),
  method TEXT NOT NULL DEFAULT 'cash' CHECK(method IN ('cash', 'transfer', 'card')),
  status TEXT NOT NULL DEFAULT 'unpaid' CHECK(status IN ('unpaid', 'partial', 'paid', 'refunded')),
  paid_at DATETIME,
  FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE ON UPDATE CASCADE
);

-- 6. Bang dich vu phat sinh & phu thu cho tung don dat phong
CREATE TABLE IF NOT EXISTS booking_charges (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'service' CHECK(category IN ('service', 'minibar', 'laundry', 'food', 'surcharge', 'other')),
  quantity INTEGER NOT NULL DEFAULT 1 CHECK(quantity >= 1),
  unit_price REAL NOT NULL CHECK(unit_price >= 0),
  amount REAL NOT NULL CHECK(amount >= 0),
  note TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE ON UPDATE CASCADE
);

-- 7. Bang lich su giao dich thanh toan / dat coc / hoan tien
CREATE TABLE IF NOT EXISTS payment_transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_id INTEGER NOT NULL,
  type TEXT NOT NULL CHECK(type IN ('deposit', 'payment', 'refund')),
  amount REAL NOT NULL CHECK(amount > 0),
  method TEXT NOT NULL DEFAULT 'cash' CHECK(method IN ('cash', 'transfer', 'card')),
  note TEXT,
  external_ref TEXT,
  created_by INTEGER,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
);

-- 8. Bang nhat ky hoat dong he thong (Audit Log)
CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id INTEGER,
  actor_name TEXT,
  actor_role TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id INTEGER,
  summary TEXT NOT NULL,
  metadata TEXT NOT NULL DEFAULT '{}',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL
);

-- 9. Bang quy tac gia dong (theo cuoi tuan hoac khoang ngay)
CREATE TABLE IF NOT EXISTS pricing_rules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  room_type_id INTEGER,
  rule_type TEXT NOT NULL CHECK(rule_type IN ('weekend', 'date_range')),
  adjustment_type TEXT NOT NULL CHECK(adjustment_type IN ('percent', 'fixed')),
  adjustment_value REAL NOT NULL,
  start_date DATE,
  end_date DATE,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0, 1)),
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (room_type_id) REFERENCES room_types(id) ON DELETE CASCADE ON UPDATE CASCADE
);

-- 10. Bang danh gia cua khach hang sau khi hoan tat luu tru
CREATE TABLE IF NOT EXISTS reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_id INTEGER NOT NULL UNIQUE,
  user_id INTEGER NOT NULL,
  room_type_id INTEGER NOT NULL,
  rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
  comment TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (room_type_id) REFERENCES room_types(id) ON DELETE CASCADE ON UPDATE CASCADE
);

-- 11. Bang token dat lai mat khau
CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  used_at DATETIME,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE
);

-- 12. Bang token xac minh email dang ky
CREATE TABLE IF NOT EXISTS email_verification_tokens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  used_at DATETIME,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE
);

-- Indexes toi uu truy van
CREATE INDEX IF NOT EXISTS idx_rooms_room_type_id ON rooms(room_type_id);
CREATE INDEX IF NOT EXISTS idx_bookings_room_dates ON bookings(room_id, status, check_in, check_out);
CREATE INDEX IF NOT EXISTS idx_bookings_user_id ON bookings(user_id);
CREATE INDEX IF NOT EXISTS idx_bookings_user_voucher ON bookings(user_id, voucher_id) WHERE voucher_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings(status);
CREATE INDEX IF NOT EXISTS idx_bookings_created_at ON bookings(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_booking_charges_booking_id ON booking_charges(booking_id);
CREATE INDEX IF NOT EXISTS idx_payment_transactions_booking_id ON payment_transactions(booking_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_tx_external_ref ON payment_transactions(external_ref) WHERE external_ref IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_vouchers_code ON vouchers(code);
CREATE INDEX IF NOT EXISTS idx_pricing_rules_room_type_active ON pricing_rules(room_type_id, is_active);
CREATE INDEX IF NOT EXISTS idx_reviews_room_type_created ON reviews(room_type_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_user_id ON password_reset_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_email_verification_tokens_user_id ON email_verification_tokens(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_id ON users(google_id) WHERE google_id IS NOT NULL;
