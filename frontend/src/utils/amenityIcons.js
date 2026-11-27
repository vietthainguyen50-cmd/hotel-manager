import {
  Bath,
  BedDouble,
  BellRing,
  Briefcase,
  Check,
  Coffee,
  Eye,
  Plane,
  Refrigerator,
  Sun,
  Tv,
  Utensils,
  Wifi,
  Wind,
  Wine,
} from 'lucide-react';

const AMENITY_ICON_RULES = [
  { match: ['wi-fi', 'wifi', 'internet'], Icon: Wifi },
  { match: ['điều hòa', 'máy lạnh'], Icon: Wind },
  { match: ['tv', 'tivi'], Icon: Tv },
  { match: ['bàn làm việc', 'làm việc'], Icon: Briefcase },
  { match: ['bồn tắm', 'jacuzzi', 'phòng tắm'], Icon: Bath },
  { match: ['cà phê'], Icon: Coffee },
  { match: ['mini bar', 'minibar'], Icon: Wine },
  { match: ['giường'], Icon: BedDouble },
  { match: ['bếp', 'buffet', 'sáng'], Icon: Utensils },
  { match: ['tủ lạnh'], Icon: Refrigerator },
  { match: ['tầm nhìn', 'hướng phố', 'ban công'], Icon: Sun },
  { match: ['24/7', 'dịch vụ phòng'], Icon: BellRing },
  { match: ['sân bay', 'đưa đón'], Icon: Plane },
  { match: ['phòng khách'], Icon: Eye },
];

/**
 * Tra ve component icon lucide-react phu hop voi ten tien nghi phong.
 */
export function getAmenityIcon(label) {
  const normalized = String(label || '').toLowerCase();
  const found = AMENITY_ICON_RULES.find((rule) =>
    rule.match.some((keyword) => normalized.includes(keyword))
  );
  return found ? found.Icon : Check;
}
