import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BedDouble, Layers, Star, Users } from 'lucide-react';
import { formatCurrencyVnd } from '../utils/dateUtils';
import { getAmenityIcon } from '../utils/amenityIcons';
import { RoomStatusBadge } from './StatusBadge';
import { getImageUrl } from '../utils/image';

export default function RoomCard({ room, searchParamsQuery = '' }) {
  const [imgError, setImgError] = useState(false);
  const amenities = Array.isArray(room.amenities) ? room.amenities : [];
  const visibleAmenities = amenities.slice(0, 3);
  const extraCount = Math.max(0, amenities.length - 3);
  const detailUrl = `/rooms/${room.id}${searchParamsQuery ? `?${searchParamsQuery}` : ''}`;
  const reviewCount = Number(room.review_count || 0);
  const hasRating = reviewCount > 0 && room.average_rating !== null && room.average_rating !== undefined;

  return (
    <article className="group flex flex-col overflow-hidden rounded-xl border border-[#E5E7EB] bg-white shadow-sm transition hover:border-[#0194F3]/40 hover:shadow-md">
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#F7F9FA]">
        {!imgError ? (
          <img
            src={getImageUrl(room.image_url)}
            alt={`Phòng ${room.room_number} hạng ${room.room_type_name}`}
            loading="lazy"
            onError={() => setImgError(true)}
            className="room-card-image h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center bg-[#ECF8FF] text-[#0194F3]">
            <BedDouble className="h-10 w-10" aria-hidden="true" />
            <span className="mt-1.5 text-xs font-semibold">Phòng {room.room_number}</span>
          </div>
        )}
        {hasRating && (
          <div className="absolute top-3 left-3 inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-xs font-bold text-[#03121A] shadow-xs backdrop-blur-xs">
            <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-hidden="true" />
            <span className="tabular-nums">{Number(room.average_rating).toFixed(1)}</span>
            <span className="tabular-nums font-medium text-[#687176]">({reviewCount})</span>
          </div>
        )}
        <div className="absolute top-3 right-3">
          <RoomStatusBadge status={room.status} />
        </div>
      </div>

      <div className="flex flex-1 flex-col p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center rounded-md bg-[#ECF8FF] px-2.5 py-1 text-xs font-semibold text-[#0194F3]">
            {room.room_type_name}
          </span>
          <div className="flex items-center gap-3 text-xs font-medium text-[#687176]">
            <span className="inline-flex items-center gap-1">
              <Layers className="h-3.5 w-3.5 text-[#0194F3]" aria-hidden="true" />
              Tầng {room.floor}
            </span>
            <span className="inline-flex items-center gap-1">
              <Users className="h-3.5 w-3.5 text-[#0194F3]" aria-hidden="true" />
              {room.capacity} khách
            </span>
          </div>
        </div>

        <h3 className="mt-2.5 text-lg font-bold text-[#03121A]">
          <Link
            to={detailUrl}
            className="text-[#03121A] no-underline transition hover:text-[#0194F3]"
          >
            Phòng {room.room_number}
          </Link>
        </h3>

        <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-[#687176]">
          {room.description}
        </p>

        <ul className="mt-4 mb-5 flex flex-wrap gap-2 list-none p-0">
          {visibleAmenities.map((item) => {
            const AmenityIcon = getAmenityIcon(item);
            return (
              <li
                key={item}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#F7F9FA] px-2.5 py-1 text-xs font-medium text-[#03121A]"
              >
                <AmenityIcon className="h-3.5 w-3.5 shrink-0 text-[#0194F3]" aria-hidden="true" />
                <span>{item}</span>
              </li>
            );
          })}
          {extraCount > 0 && (
            <li className="inline-flex items-center rounded-lg bg-[#ECF8FF] px-2.5 py-1 text-xs font-semibold text-[#0194F3]">
              +{extraCount} tiện nghi
            </li>
          )}
        </ul>

        <div className="mt-auto flex items-end justify-between gap-3 border-t border-[#E5E7EB] pt-4">
          <div>
            <p className="text-xs font-medium text-[#687176]">Giá mỗi đêm</p>
            <p className="tabular-nums text-lg font-extrabold text-[#FF5E1F]">
              {formatCurrencyVnd(room.base_price)}
            </p>
          </div>

          <Link
            to={detailUrl}
            className="inline-flex min-h-[42px] shrink-0 items-center justify-center rounded-lg bg-[#0194F3] px-4 py-2 text-sm font-semibold text-white no-underline transition hover:bg-[#007CE8]"
          >
            Chọn phòng
          </Link>
        </div>
      </div>
    </article>
  );
}
