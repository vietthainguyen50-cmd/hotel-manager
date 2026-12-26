import { useCallback, useEffect, useState } from 'react';
import {
  ArrowUpDown,
  BedDouble,
  CalendarDays,
  CheckCircle2,
  Filter,
  RotateCcw,
  Search,
  ShieldCheck,
  Users,
} from 'lucide-react';
import api from '../services/api';
import RoomCard from '../components/RoomCard';
import {
  addDaysIso,
  calculateNights,
  formatCurrencyVnd,
  formatDateVi,
  getTodayIso,
} from '../utils/dateUtils';
import { useDocumentTitle } from '../utils/useDocumentTitle';

const PRICE_RANGE_OPTIONS = [
  { key: 'all', label: 'Tất cả mức giá' },
  { key: 'under_1m', label: 'Dưới 1.000.000 VNĐ' },
  { key: '1m_to_2m', label: '1.000.000 – 2.000.000 VNĐ' },
  { key: 'over_2m', label: 'Trên 2.000.000 VNĐ' },
];

const SORT_OPTIONS = [
  { key: 'default', label: 'Mặc định' },
  { key: 'price_asc', label: 'Giá tăng dần' },
  { key: 'price_desc', label: 'Giá giảm dần' },
];

function matchesPriceRange(price, rangeKey) {
  const amount = Number(price || 0);
  if (rangeKey === 'under_1m') return amount < 1_000_000;
  if (rangeKey === '1m_to_2m') return amount >= 1_000_000 && amount <= 2_000_000;
  if (rangeKey === 'over_2m') return amount > 2_000_000;
  return true;
}

export default function Home() {
  useDocumentTitle('Aurora Hotel — Đặt phòng & Quản lý Khách sạn');

  const todayIso = getTodayIso();

  const [rooms, setRooms] = useState([]);
  const [roomTypes, setRoomTypes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [checkIn, setCheckIn] = useState('');
  const [checkOut, setCheckOut] = useState('');
  const [guestsCount, setGuestsCount] = useState('');
  const [roomTypeId, setRoomTypeId] = useState('');
  const [priceRange, setPriceRange] = useState('all');
  const [sortBy, setSortBy] = useState('default');
  const [activeFilterLabel, setActiveFilterLabel] = useState('');

  const fetchRooms = useCallback(async (params = {}) => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/rooms', { params });
      setRooms(res.data.rooms || []);
    } catch (err) {
      setError(
        err.response?.data?.message || 'Không thể tải danh sách phòng. Vui lòng thử lại.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const res = await api.get('/room-types');
        if (!cancelled) {
          setRoomTypes(res.data.room_types || []);
        }
      } catch {
        // Khong chan trang chu neu chi loi tai danh muc loai phong
      }
    })();

    (async () => {
      try {
        const res = await api.get('/rooms');
        if (!cancelled) {
          setRooms(res.data.rooms || []);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err.response?.data?.message || 'Không thể tải danh sách phòng. Vui lòng thử lại.'
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const buildFilterSummary = useCallback(
    (nextCheckIn, nextCheckOut, nextGuests, nextTypeId) => {
      const parts = [];
      if (nextCheckIn && nextCheckOut) {
        const nights = calculateNights(nextCheckIn, nextCheckOut);
        if (nights > 0) {
          parts.push(
            `${nights} đêm (${formatDateVi(nextCheckIn)} đến ${formatDateVi(nextCheckOut)})`
          );
        }
      }
      if (nextGuests) parts.push(`Từ ${nextGuests} khách`);
      if (nextTypeId) {
        const found = roomTypes.find((rt) => String(rt.id) === String(nextTypeId));
        if (found) parts.push(`Hạng ${found.name}`);
      }
      return parts.join(', ');
    },
    [roomTypes]
  );

  const handleCheckInChange = (val) => {
    setCheckIn(val);
    if (val && checkOut && calculateNights(val, checkOut) === 0) {
      setCheckOut(addDaysIso(val, 1));
    }
  };

  const applySearch = (nextCheckIn, nextCheckOut, nextGuests, nextTypeId) => {
    setError('');

    if ((nextCheckIn && !nextCheckOut) || (!nextCheckIn && nextCheckOut)) {
      setError('Vui lòng chọn đầy đủ cả ngày nhận phòng và ngày trả phòng.');
      return;
    }

    if (nextCheckIn && nextCheckIn < todayIso) {
      setError('Ngày nhận phòng không được nhỏ hơn ngày hôm nay.');
      return;
    }

    if (nextCheckIn && nextCheckOut && calculateNights(nextCheckIn, nextCheckOut) <= 0) {
      setError('Ngày trả phòng phải sau ngày nhận phòng ít nhất 1 đêm.');
      return;
    }

    const params = {};
    if (nextCheckIn && nextCheckOut) {
      params.check_in = nextCheckIn;
      params.check_out = nextCheckOut;
    }
    if (nextGuests) params.guests_count = nextGuests;
    if (nextTypeId) params.room_type_id = nextTypeId;

    setActiveFilterLabel(
      buildFilterSummary(nextCheckIn, nextCheckOut, nextGuests, nextTypeId)
    );
    fetchRooms(params);
  };

  const handleSearch = (e) => {
    e.preventDefault();
    applySearch(checkIn, checkOut, guestsCount, roomTypeId);
  };

  const handleQuickRoomTypeSelect = (nextTypeId) => {
    setRoomTypeId(nextTypeId);
    applySearch(checkIn, checkOut, guestsCount, nextTypeId);
  };

  const handleReset = () => {
    setCheckIn('');
    setCheckOut('');
    setGuestsCount('');
    setRoomTypeId('');
    setPriceRange('all');
    setSortBy('default');
    setActiveFilterLabel('');
    setError('');
    fetchRooms();
  };

  const displayedRooms = (() => {
    const filtered = rooms.filter((room) => matchesPriceRange(room.base_price, priceRange));
    if (sortBy === 'price_asc') {
      return [...filtered].sort((a, b) => Number(a.base_price) - Number(b.base_price));
    }
    if (sortBy === 'price_desc') {
      return [...filtered].sort((a, b) => Number(b.base_price) - Number(a.base_price));
    }
    return filtered;
  })();

  const hasAnyFilter = Boolean(
    activeFilterLabel || priceRange !== 'all' || sortBy !== 'default'
  );

  const searchQueryString = (() => {
    const sp = new URLSearchParams();
    if (checkIn && checkOut && calculateNights(checkIn, checkOut) > 0) {
      sp.set('check_in', checkIn);
      sp.set('check_out', checkOut);
    }
    if (guestsCount) sp.set('guests_count', guestsCount);
    return sp.toString();
  })();

  const minCheckOut = checkIn ? addDaysIso(checkIn, 1) : addDaysIso(todayIso, 1);
  const selectedNights = calculateNights(checkIn, checkOut);
  const lowestPrice =
    roomTypes.length > 0 ? Math.min(...roomTypes.map((rt) => Number(rt.base_price || 0))) : 0;

  return (
    <div>
      {/* Hero Banner */}
      <section className="relative overflow-hidden bg-[#03121A] text-white">
        <img
          src="/hotel-hero.jpg"
          alt="Toàn cảnh kiến trúc và hồ bơi tại Aurora Hotel lúc hoàng hôn"
          width="1408"
          height="792"
          fetchPriority="high"
          className="absolute inset-0 h-full w-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-black/40" aria-hidden="true" />
        <div
          className="absolute inset-0 bg-gradient-to-r from-[#03121A]/75 via-[#03121A]/35 to-transparent"
          aria-hidden="true"
        />

        <div className="relative z-10 mx-auto max-w-7xl px-4 pt-14 pb-24 sm:px-6 sm:pt-20 sm:pb-28">
          <div className="max-w-2xl">
            <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-5xl">
              Tìm phòng nghỉ ưng ý tại Aurora Hotel
            </h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-white/90 sm:text-lg">
              Kiểm tra phòng trống theo ngày nhận trả thực tế, giá niêm yết rõ ràng và xác nhận đặt phòng nhanh chóng.
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm font-medium text-white/95">
              <span className="inline-flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-[#0194F3]" aria-hidden="true" />
                Kiểm tra lịch trống tức thì
              </span>
              <span className="inline-flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#0194F3]" aria-hidden="true" />
                Không phụ phí ẩn
              </span>
              {lowestPrice > 0 && (
                <span className="inline-flex items-center gap-2">
                  <BedDouble className="h-4 w-4 text-[#FF5E1F]" aria-hidden="true" />
                  Giá từ {formatCurrencyVnd(lowestPrice)}/đêm
                </span>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Overlapping Search Card */}
      <div className="relative z-20 mx-auto -mt-14 max-w-7xl px-4 sm:-mt-16 sm:px-6">
        <search className="block">
          <form
            onSubmit={handleSearch}
            className="rounded-xl border border-[#E5E7EB] bg-white p-4 shadow-lg sm:p-6"
          >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-12">
              <div className="form-field lg:col-span-3">
                <label
                  htmlFor="search-check-in"
                  className="flex items-center gap-1.5 text-xs font-semibold text-[#687176]"
                >
                  <CalendarDays className="h-3.5 w-3.5 text-[#0194F3]" aria-hidden="true" />
                  Ngày nhận phòng
                </label>
                <input
                  id="search-check-in"
                  name="check_in"
                  type="date"
                  min={todayIso}
                  value={checkIn}
                  onChange={(e) => handleCheckInChange(e.target.value)}
                  className="form-control"
                />
              </div>

              <div className="form-field lg:col-span-3">
                <label
                  htmlFor="search-check-out"
                  className="flex items-center gap-1.5 text-xs font-semibold text-[#687176]"
                >
                  <CalendarDays className="h-3.5 w-3.5 text-[#0194F3]" aria-hidden="true" />
                  Ngày trả phòng
                </label>
                <input
                  id="search-check-out"
                  name="check_out"
                  type="date"
                  min={minCheckOut}
                  value={checkOut}
                  onChange={(e) => setCheckOut(e.target.value)}
                  className="form-control"
                />
              </div>

              <div className="form-field lg:col-span-2">
                <label
                  htmlFor="search-guests"
                  className="flex items-center gap-1.5 text-xs font-semibold text-[#687176]"
                >
                  <Users className="h-3.5 w-3.5 text-[#0194F3]" aria-hidden="true" />
                  Số khách
                </label>
                <select
                  id="search-guests"
                  name="guests_count"
                  value={guestsCount}
                  onChange={(e) => setGuestsCount(e.target.value)}
                  className="form-control"
                >
                  <option value="">Tất cả</option>
                  <option value="1">Từ 1 khách</option>
                  <option value="2">Từ 2 khách</option>
                  <option value="3">Từ 3 khách</option>
                  <option value="4">4 khách</option>
                </select>
              </div>

              <div className="form-field lg:col-span-2">
                <label
                  htmlFor="search-room-type"
                  className="flex items-center gap-1.5 text-xs font-semibold text-[#687176]"
                >
                  <BedDouble className="h-3.5 w-3.5 text-[#0194F3]" aria-hidden="true" />
                  Hạng phòng
                </label>
                <select
                  id="search-room-type"
                  name="room_type_id"
                  value={roomTypeId}
                  onChange={(e) => setRoomTypeId(e.target.value)}
                  className="form-control"
                >
                  <option value="">Tất cả hạng</option>
                  {roomTypes.map((rt) => (
                    <option key={rt.id} value={rt.id}>
                      {rt.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-2">
                <button
                  type="submit"
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#FF5E1F] px-4 py-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-[#E04F16]"
                >
                  <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Tìm phòng</span>
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  aria-label="Đặt lại bộ lọc tìm kiếm"
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[#E5E7EB] bg-white px-3 text-[#687176] transition hover:border-[#0194F3]/40 hover:bg-[#ECF8FF] hover:text-[#0194F3]"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            {selectedNights > 0 && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#E5E7EB] pt-3 text-xs text-[#687176]">
                <span>
                  Thời gian lưu trú đã chọn:{' '}
                  <strong className="text-[#0194F3]">{selectedNights} đêm</strong>
                </span>
                <span>Giá hiển thị trên mỗi phòng là đơn giá cho 1 đêm</span>
              </div>
            )}
          </form>
        </search>
      </div>

      {/* Room Listing Section */}
      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-12">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-2xl font-bold text-[#03121A]">
              {activeFilterLabel ? 'Phòng trống phù hợp' : 'Danh sách phòng tại Aurora Hotel'}
            </h2>
            <p className="mt-1 text-sm text-[#687176]">
              {activeFilterLabel
                ? `Bộ lọc: ${activeFilterLabel} — Tìm thấy ${displayedRooms.length} phòng phù hợp`
                : `Tìm thấy ${displayedRooms.length} phòng phù hợp từ tầng 1 đến tầng 3`}
            </p>
          </div>

          {hasAnyFilter && (
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex min-h-[40px] items-center gap-1.5 self-start rounded-xl border border-[#E5E7EB] bg-white px-4 py-2 text-sm font-semibold text-[#0194F3] transition hover:bg-[#ECF8FF] sm:self-auto"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Đặt lại bộ lọc</span>
            </button>
          )}
        </div>

        {/* Secondary Filter & Sort Bar */}
        <div className="mt-5 flex flex-col gap-4 rounded-xl border border-[#E5E7EB] bg-white p-4 shadow-xs lg:flex-row lg:items-center lg:justify-between">
          <div
            className="flex flex-wrap items-center gap-2"
            role="group"
            aria-label="Lọc nhanh theo loại phòng"
          >
            <button
              type="button"
              aria-pressed={roomTypeId === ''}
              onClick={() => handleQuickRoomTypeSelect('')}
              className={`min-h-[36px] rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                roomTypeId === ''
                  ? 'bg-[#0194F3] text-white'
                  : 'border border-[#E5E7EB] bg-white text-[#03121A] hover:border-[#0194F3]/40 hover:bg-[#ECF8FF] hover:text-[#007CE8]'
              }`}
            >
              Tất cả
            </button>
            {roomTypes.map((rt) => {
              const active = String(roomTypeId) === String(rt.id);
              return (
                <button
                  key={rt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleQuickRoomTypeSelect(String(rt.id))}
                  className={`min-h-[36px] rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'bg-[#0194F3] text-white'
                      : 'border border-[#E5E7EB] bg-white text-[#03121A] hover:border-[#0194F3]/40 hover:bg-[#ECF8FF] hover:text-[#007CE8]'
                  }`}
                >
                  {rt.name}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <label
                htmlFor="filter-price-range"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#687176]"
              >
                <Filter className="h-3.5 w-3.5 text-[#0194F3]" aria-hidden="true" />
                <span>Khoảng giá</span>
              </label>
              <select
                id="filter-price-range"
                value={priceRange}
                onChange={(e) => setPriceRange(e.target.value)}
                className="min-h-[38px] rounded-lg border border-[#E5E7EB] bg-[#F7F9FA] px-3 py-1.5 text-xs font-semibold text-[#03121A]"
              >
                {PRICE_RANGE_OPTIONS.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <label
                htmlFor="sort-rooms-by"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#687176]"
              >
                <ArrowUpDown className="h-3.5 w-3.5 text-[#0194F3]" aria-hidden="true" />
                <span>Sắp xếp</span>
              </label>
              <select
                id="sort-rooms-by"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="min-h-[38px] rounded-lg border border-[#E5E7EB] bg-[#F7F9FA] px-3 py-1.5 text-xs font-semibold text-[#03121A]"
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700"
          >
            {error}
          </div>
        )}

        {loading ? (
          <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map((idx) => (
              <div
                key={idx}
                className="h-[420px] animate-pulse rounded-xl border border-[#E5E7EB] bg-white"
              />
            ))}
          </div>
        ) : displayedRooms.length === 0 ? (
          <div className="mt-8 rounded-xl border border-dashed border-[#E5E7EB] bg-white p-12 text-center">
            <p className="text-lg font-bold text-[#03121A]">
              Không tìm thấy phòng phù hợp
            </p>
            <p className="mt-2 text-sm text-[#687176]">
              Hãy thử điều chỉnh khoảng giá, hạng phòng hoặc ngày nhận/trả phòng khác.
            </p>
            <button
              type="button"
              onClick={handleReset}
              className="mt-5 inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#0194F3] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#007CE8]"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Đặt lại bộ lọc</span>
            </button>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {displayedRooms.map((room) => (
              <RoomCard
                key={room.id}
                room={room}
                searchParamsQuery={searchQueryString}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
