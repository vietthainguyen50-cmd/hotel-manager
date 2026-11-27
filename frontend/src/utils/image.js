const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
const BACKEND_ORIGIN = API_BASE_URL.replace(/\/api\/?$/, '');

export const DEFAULT_ROOM_IMAGE = '/hotel-hero.jpg';

/**
 * Chuan hoa duong dan anh phong (giu nguyen URL ngoai, ghep domain backend cho /uploads/).
 */
export function getImageUrl(url) {
  const trimmed = String(url || '').trim();
  if (!trimmed) return DEFAULT_ROOM_IMAGE;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/uploads/')) return `${BACKEND_ORIGIN}${trimmed}`;
  if (trimmed.startsWith('uploads/')) return `${BACKEND_ORIGIN}/${trimmed}`;
  return trimmed;
}
