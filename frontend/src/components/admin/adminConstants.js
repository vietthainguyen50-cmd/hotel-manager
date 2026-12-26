export const ADMIN_TABS = [
  'overview',
  'bookings',
  'rooms',
  'timeline',
  'room_types',
  'vouchers',
  'users',
  'audit_logs',
];

export const STAFF_TABS = ['bookings', 'rooms', 'timeline'];

export const HOUSEKEEPING_FILTERS = [
  { key: 'all', label: 'Tất cả' },
  { key: 'clean', label: 'Sạch sẽ' },
  { key: 'dirty', label: 'Cần dọn' },
  { key: 'inspecting', label: 'Đang kiểm tra' },
];

export const BOOKING_FILTERS = [
  { key: 'all', label: 'Tất cả' },
  { key: 'pending', label: 'Chờ duyệt' },
  { key: 'confirmed', label: 'Đã xác nhận' },
  { key: 'checked_in', label: 'Đang ở' },
  { key: 'completed', label: 'Hoàn thành' },
  { key: 'cancelled', label: 'Đã hủy' },
  { key: 'no_show', label: 'Không đến' },
];

export const STATUS_CHART_COLORS = {
  pending: '#D97706',
  confirmed: '#0194F3',
  checked_in: '#4F46E5',
  completed: '#059669',
  cancelled: '#E11D48',
  no_show: '#64748B',
};

export function formatCompactVnd(value) {
  const num = Number(value || 0);
  if (num >= 1_000_000) {
    return `${(num / 1_000_000).toFixed(1).replace(/\.0$/, '')}tr`;
  }
  if (num >= 1_000) {
    return `${Math.round(num / 1_000)}k`;
  }
  return String(num);
}
