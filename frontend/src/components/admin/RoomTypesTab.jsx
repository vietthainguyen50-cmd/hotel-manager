import { useId } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { formatCurrencyVnd } from '../../utils/dateUtils';
import { DEFAULT_ROOM_IMAGE, getImageUrl } from '../../utils/image';

export default function RoomTypesTab({
  roomTypes,
  onOpenCreateRoomType,
  onOpenEditRoomType,
  onRequestDeleteRoomType,
}) {
  const roomTypesTableTitleId = useId();

  return (
    <section className="mt-6" aria-labelledby={roomTypesTableTitleId}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#03121A]">
            Quản lý Loại phòng ({roomTypes.length})
          </h2>
          <p className="text-sm text-[#687176]">
            Thiết lập hạng phòng, giá cơ bản, sức chứa và danh sách tiện nghi
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenCreateRoomType}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#FF5E1F] px-4 py-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-[#E04F16]"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>+ Thêm loại phòng</span>
        </button>
      </div>

      <div
        tabIndex={0}
        role="region"
        aria-labelledby={roomTypesTableTitleId}
        className="table-wrapper shadow-sm"
      >
        <table className="responsive-table">
          <caption id={roomTypesTableTitleId} className="visually-hidden">
            Danh sách loại phòng khách sạn
          </caption>
          <thead>
            <tr>
              <th scope="col">Loại phòng</th>
              <th scope="col">Giá / đêm</th>
              <th scope="col">Sức chứa</th>
              <th scope="col">Tiện nghi</th>
              <th scope="col">Số phòng</th>
              <th scope="col">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {roomTypes.map((rt) => {
              const amenities = Array.isArray(rt.amenities) ? rt.amenities : [];
              return (
                <tr key={rt.id}>
                  <th scope="row">
                    <div className="flex items-center gap-3">
                      <img
                        src={getImageUrl(rt.image_url)}
                        alt={rt.name}
                        loading="lazy"
                        onError={(e) => {
                          e.currentTarget.onerror = null;
                          e.currentTarget.src = DEFAULT_ROOM_IMAGE;
                        }}
                        className="h-12 w-16 shrink-0 rounded-lg bg-[#ECF8FF] object-cover"
                      />
                      <div className="min-w-0 max-w-xs whitespace-normal">
                        <p className="font-bold text-[#03121A]">{rt.name}</p>
                        {rt.description && (
                          <p className="mt-0.5 line-clamp-1 text-xs font-normal text-[#687176]">
                            {rt.description}
                          </p>
                        )}
                      </div>
                    </div>
                  </th>
                  <td
                    data-label="Giá / đêm"
                    className="tabular-nums font-bold text-[#FF5E1F] whitespace-nowrap"
                  >
                    {formatCurrencyVnd(rt.base_price)}
                  </td>
                  <td data-label="Sức chứa" className="whitespace-nowrap">
                    {rt.capacity} khách
                  </td>
                  <td data-label="Tiện nghi">
                    <div className="flex flex-wrap gap-1.5">
                      {amenities.length === 0 ? (
                        <span className="text-xs text-[#687176]">—</span>
                      ) : (
                        amenities.map((item) => (
                          <span
                            key={item}
                            className="rounded-md bg-[#ECF8FF] px-2 py-0.5 text-xs font-medium text-[#007CE8]"
                          >
                            {item}
                          </span>
                        ))
                      )}
                    </div>
                  </td>
                  <td data-label="Số phòng" className="whitespace-nowrap">
                    <span className="tabular-nums rounded-full bg-[#F7F9FA] px-2.5 py-0.5 text-xs font-bold text-[#03121A]">
                      {rt.rooms_count ?? 0} phòng
                    </span>
                  </td>
                  <td data-label="Thao tác">
                    <div className="flex flex-wrap justify-end gap-2 sm:justify-start">
                      <button
                        type="button"
                        onClick={() => onOpenEditRoomType(rt)}
                        aria-label={`Chỉnh sửa loại phòng ${rt.name}`}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs font-semibold text-[#03121A] transition hover:border-[#0194F3]/40 hover:bg-[#ECF8FF] hover:text-[#007CE8]"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        Sửa
                      </button>
                      <button
                        type="button"
                        onClick={() => onRequestDeleteRoomType(rt)}
                        aria-label={`Xóa loại phòng ${rt.name}`}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Xóa
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
