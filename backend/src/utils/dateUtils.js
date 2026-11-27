const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Kiem tra chuoi ngay YYYY-MM-DD hop le va tra ve UTC timestamp (ms),
 * hoac null neu ngay khong ton tai (vd: 2026-02-31).
 */
function parseIsoDateUtcMs(dateStr) {
  if (typeof dateStr !== 'string' || !ISO_DATE_REGEX.test(dateStr)) {
    return null;
  }
  const [year, month, day] = dateStr.split('-').map(Number);
  const utcMs = Date.UTC(year, month - 1, day);
  const check = new Date(utcMs);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return utcMs;
}

/**
 * Tinh so dem giua check_in va check_out. Tra ve null neu khong hop le hoac <= 0.
 */
function calculateNights(checkIn, checkOut) {
  const startMs = parseIsoDateUtcMs(checkIn);
  const endMs = parseIsoDateUtcMs(checkOut);
  if (startMs === null || endMs === null || endMs <= startMs) {
    return null;
  }
  return Math.round((endMs - startMs) / 86400000);
}

/**
 * Lay ngay hom nay theo lich dia phuong dang YYYY-MM-DD.
 */
function getTodayIsoDate() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

module.exports = {
  parseIsoDateUtcMs,
  calculateNights,
  getTodayIsoDate,
};
