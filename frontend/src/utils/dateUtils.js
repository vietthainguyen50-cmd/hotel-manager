/**
 * Tien ich xu ly ngay dat phong theo lich dia phuong bang Temporal.PlainDate
 * de tranh lech mui gio khi luu/hien thi ngay YYYY-MM-DD.
 */

export function getTodayPlainDate() {
  return globalThis.Temporal.Now.plainDateISO();
}

export function getTodayIso() {
  return getTodayPlainDate().toString();
}

export function addDaysIso(isoDateStr, days) {
  const plain = globalThis.Temporal.PlainDate.from(isoDateStr);
  return plain.add({ days }).toString();
}

/**
 * Tinh so dem luu tru giua checkIn va checkOut (>= 1), hoac 0 neu khong hop le.
 */
export function calculateNights(checkInStr, checkOutStr) {
  if (!checkInStr || !checkOutStr) return 0;
  try {
    const start = globalThis.Temporal.PlainDate.from(checkInStr);
    const end = globalThis.Temporal.PlainDate.from(checkOutStr);
    if (globalThis.Temporal.PlainDate.compare(end, start) <= 0) {
      return 0;
    }
    return start.until(end, { largestUnit: 'day' }).days;
  } catch {
    return 0;
  }
}

/**
 * So sanh hai chuoi ngay YYYY-MM-DD (< 0, 0, > 0).
 */
export function compareIsoDates(dateA, dateB) {
  const a = globalThis.Temporal.PlainDate.from(dateA);
  const b = globalThis.Temporal.PlainDate.from(dateB);
  return globalThis.Temporal.PlainDate.compare(a, b);
}

/**
 * Dinh dang ngay YYYY-MM-DD sang DD/MM/YYYY doc truc tiep tu PlainDate.
 */
export function formatDateVi(isoDateStr) {
  if (!isoDateStr) return '—';
  try {
    const d = globalThis.Temporal.PlainDate.from(String(isoDateStr).slice(0, 10));
    const day = String(d.day).padStart(2, '0');
    const month = String(d.month).padStart(2, '0');
    return `${day}/${month}/${d.year}`;
  } catch {
    return String(isoDateStr);
  }
}

/**
 * Dinh dang tien te VNĐ chuan Viet Nam (vi du: 1.200.000 VNĐ).
 */
export function formatCurrencyVnd(amount) {
  const numeric = Math.round(Number(amount || 0));
  return `${new Intl.NumberFormat('vi-VN').format(numeric)} VNĐ`;
}
