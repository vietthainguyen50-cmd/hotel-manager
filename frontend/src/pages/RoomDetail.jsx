import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  ArrowLeft,
  BedDouble,
  CalendarCheck,
  ChevronRight,
  Info,
  Layers,
  ShieldCheck,
  Users,
} from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/useAuth';
import { RoomStatusBadge } from '../components/StatusBadge';
import {
  addDaysIso,
  calculateNights,
  formatCurrencyVnd,
  formatDateVi,
  getTodayIso,
} from '../utils/dateUtils';
import { getAmenityIcon } from '../utils/amenityIcons';
import { useFormAriaSync } from '../utils/formValidation';
import { getImageUrl } from '../utils/image';
import { useDocumentTitle } from '../utils/useDocumentTitle';

export default function RoomDetail() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { isAuthenticated } = useAuth();
  const formRef = useRef(null);

  const todayIso = getTodayIso();
  const defaultCheckIn = searchParams.get('check_in') || todayIso;
  const defaultCheckOut =
    searchParams.get('check_out') || addDaysIso(defaultCheckIn, 1);
  const defaultGuests = searchParams.get('guests_count') || '1';

  const [room, setRoom] = useState(null);
  const [bookedRanges, setBookedRanges] = useState([]);
  const [loading, setLoading] = useState(true);
  const [imgError, setImgError] = useState(false);

  const [checkIn, setCheckIn] = useState(defaultCheckIn);
  const [checkOut, setCheckOut] = useState(defaultCheckOut);
  const [guestsCount, setGuestsCount] = useState(defaultGuests);
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [guestNote, setGuestNote] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useDocumentTitle(
    room
      ? `Phòng ${room.room_number} (${room.room_type_name}) — Aurora Hotel`
      : 'Chi tiết phòng — Aurora Hotel'
  );

  useFormAriaSync(formRef);

  useEffect(() => {
    let cancelled = false;

    async function loadRoom() {
      setLoading(true);
      setError('');
      try {
        const res = await api.get(`/rooms/${id}`);
        if (!cancelled) {
          setRoom(res.data.room);
          setBookedRanges(res.data.booked_ranges || []);
          setGuestsCount((prev) => {
            const num = Number(prev);
            return Number.isFinite(num) && num >= 1 ? String(Math.floor(num)) : '1';
          });
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err.response?.data?.message || 'Không tìm thấy thông tin phòng yêu cầu.'
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadRoom();
    return () => {
      cancelled = true;
    };
  }, [id]);

  const nights = calculateNights(checkIn, checkOut);
  const totalPrice = room ? nights * room.base_price : 0;
  const parsedGuests = Number(guestsCount);
  const exceedsCapacity = Boolean(
    room && guestsCount !== '' && Number.isFinite(parsedGuests) && parsedGuests > room.capacity
  );

  const handleCheckInChange = (val) => {
    setCheckIn(val);
    if (val && (!checkOut || calculateNights(val, checkOut) <= 0)) {
      setCheckOut(addDaysIso(val, 1));
    }
  };

  const handleBookingSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!isAuthenticated) {
      navigate('/login', { state: { from: location } });
      return;
    }

    if (checkIn && checkIn < todayIso) {
      const msg = 'Ngày nhận phòng không được nhỏ hơn ngày hôm nay.';
      setError(msg);
      toast.error(msg);
      return;
    }

    if (nights <= 0) {
      const msg = 'Ngày trả phòng phải sau ngày nhận phòng ít nhất 1 ngày.';
      setError(msg);
      toast.error(msg);
      return;
    }

    if (!Number.isInteger(parsedGuests) || parsedGuests < 1) {
      const msg = 'Số lượng khách phải là số nguyên từ 1 trở lên.';
      setError(msg);
      toast.error(msg);
      return;
    }

    if (exceedsCapacity) {
      const msg = `Phòng ${room.room_number} (${room.room_type_name}) chỉ chứa tối đa ${room.capacity} khách.`;
      setError(msg);
      toast.error(msg);
      return;
    }

    if (!formRef.current?.reportValidity()) {
      const firstInvalid = formRef.current?.querySelector(':invalid');
      firstInvalid?.focus();
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.post('/bookings', {
        room_id: Number(id),
        check_in: checkIn,
        check_out: checkOut,
        guests_count: parsedGuests,
        payment_method: paymentMethod,
        guest_note: guestNote.trim(),
      });

      const okMsg =
        res.data.message || 'Đặt phòng thành công! Đơn của bạn đang chờ xác nhận.';
      toast.success(okMsg);
      navigate('/my-bookings', {
        state: {
          flashMessage: okMsg,
          createdBooking: res.data.booking || null,
        },
      });
    } catch (err) {
      const msg =
        err.response?.data?.message || 'Không thể đặt phòng. Vui lòng kiểm tra lại.';
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="h-[520px] animate-pulse rounded-xl border border-[#E5E7EB] bg-white lg:col-span-8" />
          <div className="h-[460px] animate-pulse rounded-xl border border-[#E5E7EB] bg-white lg:col-span-4" />
        </div>
      </div>
    );
  }

  if (!room) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <h1 className="text-2xl font-bold text-[#03121A]">Không tìm thấy phòng</h1>
        <p className="mt-2 text-sm text-[#687176]">{error}</p>
        <Link
          to="/"
          className="mt-6 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#0194F3] px-5 py-2.5 text-sm font-semibold text-white no-underline transition hover:bg-[#007CE8]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Quay lại danh sách phòng
        </Link>
      </div>
    );
  }

  const amenities = Array.isArray(room.amenities) ? room.amenities : [];
  const isMaintenance = room.status === 'maintenance';

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10">
      <nav aria-label="Đường dẫn" className="flex flex-wrap items-center gap-2 text-sm text-[#687176]">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 font-semibold text-[#0194F3] no-underline hover:text-[#007CE8] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Danh sách phòng</span>
        </Link>
        <ChevronRight className="h-4 w-4 text-[#687176]/60" aria-hidden="true" />
        <span>Hạng {room.room_type_name}</span>
        <ChevronRight className="h-4 w-4 text-[#687176]/60" aria-hidden="true" />
        <span className="font-semibold text-[#03121A]">Phòng {room.room_number}</span>
      </nav>

      <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left 8 columns: Gallery, Details & Amenities Grid */}
        <div className="space-y-6 lg:col-span-8">
          <div className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white shadow-sm">
            <div className="aspect-[16/10] w-full bg-[#F7F9FA]">
              {!imgError ? (
                <img
                  src={getImageUrl(room.image_url)}
                  alt={`Phòng ${room.room_number} hạng ${room.room_type_name}`}
                  fetchPriority="high"
                  onError={() => setImgError(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center bg-[#ECF8FF] text-[#0194F3]">
                  <BedDouble className="h-14 w-14" aria-hidden="true" />
                </div>
              )}
            </div>

            <div className="p-6 sm:p-8">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-[#ECF8FF] px-3 py-1 text-xs font-semibold text-[#0194F3]">
                      Hạng {room.room_type_name}
                    </span>
                    <RoomStatusBadge status={room.status} />
                  </div>
                  <h1 className="mt-3 text-2xl font-extrabold text-[#03121A] sm:text-3xl">
                    Phòng {room.room_number}
                  </h1>
                </div>

                <div className="text-left sm:text-right">
                  <p className="text-xs font-medium text-[#687176]">Giá niêm yết</p>
                  <p className="tabular-nums text-2xl font-extrabold text-[#FF5E1F]">
                    {formatCurrencyVnd(room.base_price)}
                  </p>
                  <p className="text-xs text-[#687176]">/ đêm</p>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap gap-6 border-y border-[#E5E7EB] py-4 text-sm font-medium text-[#03121A]">
                <span className="inline-flex items-center gap-2">
                  <Layers className="h-4 w-4 text-[#0194F3]" aria-hidden="true" />
                  Tầng {room.floor}
                </span>
                <span className="inline-flex items-center gap-2">
                  <Users className="h-4 w-4 text-[#0194F3]" aria-hidden="true" />
                  Sức chứa tối đa {room.capacity} khách
                </span>
              </div>

              <div className="mt-6">
                <h2 className="text-base font-bold text-[#03121A]">Giới thiệu phòng</h2>
                <p className="prose-pretty mt-2 text-sm leading-relaxed text-[#687176] sm:text-base">
                  {room.description}
                </p>
              </div>

              <div className="mt-7">
                <h2 className="text-base font-bold text-[#03121A]">
                  Tiện nghi trong phòng
                </h2>
                <ul className="mt-3 grid grid-cols-1 gap-3 list-none p-0 sm:grid-cols-2 md:grid-cols-3">
                  {amenities.map((item) => {
                    const AmenityIcon = getAmenityIcon(item);
                    return (
                      <li
                        key={item}
                        className="flex items-center gap-2.5 rounded-xl border border-[#E5E7EB] bg-[#F7F9FA] px-3.5 py-2.5 text-sm font-medium text-[#03121A]"
                      >
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#ECF8FF] text-[#0194F3]">
                          <AmenityIcon className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <span>{item}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>

              {bookedRanges.length > 0 && (
                <div className="mt-7 rounded-xl border border-amber-200 bg-amber-50 p-4">
                  <div className="flex items-center gap-2 text-sm font-semibold text-amber-900">
                    <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Các khoảng ngày phòng đã được đặt trước</span>
                  </div>
                  <ul className="mt-2 space-y-1 text-xs font-medium text-amber-800 list-disc pl-5">
                    {bookedRanges.map((b, idx) => (
                      <li key={`${b.check_in}-${b.check_out}-${idx}`}>
                        Từ {formatDateVi(b.check_in)} đến {formatDateVi(b.check_out)}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right 4 columns: Sticky Booking Card */}
        <div className="lg:col-span-4">
          <div className="sticky top-24 rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-sm">
            <div className="flex items-baseline justify-between gap-2 border-b border-[#E5E7EB] pb-4">
              <div>
                <h2 className="text-lg font-bold text-[#03121A]">Đặt phòng ngay</h2>
                <p className="mt-0.5 text-xs text-[#687176]">
                  Tự động kiểm tra lịch trống theo ngày
                </p>
              </div>
              <div className="text-right">
                <span className="tabular-nums text-lg font-extrabold text-[#FF5E1F]">
                  {formatCurrencyVnd(room.base_price)}
                </span>
                <span className="block text-[11px] text-[#687176]">mỗi đêm</span>
              </div>
            </div>

            {isMaintenance && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800"
              >
                Phòng này hiện đang bảo trì, tạm thời chưa nhận đặt mới.
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700"
              >
                {error}
              </div>
            )}

            <form
              ref={formRef}
              onSubmit={handleBookingSubmit}
              noValidate
              className="mt-5 space-y-4"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                <div className="form-field">
                  <label
                    htmlFor="booking-check-in"
                    className="text-xs font-semibold text-[#03121A]"
                  >
                    Ngày nhận phòng <span aria-hidden="true" className="text-rose-600">*</span>
                  </label>
                  <input
                    id="booking-check-in"
                    name="check_in"
                    type="date"
                    min={todayIso}
                    required
                    value={checkIn}
                    onChange={(e) => handleCheckInChange(e.target.value)}
                    data-error="booking-checkin-error"
                    className="form-control"
                  />
                  <div id="booking-checkin-error" className="form-error-msg">
                    <span role="img" aria-label="Lỗi">!</span> Chọn ngày nhận phòng hợp lệ.
                  </div>
                </div>

                <div className="form-field">
                  <label
                    htmlFor="booking-check-out"
                    className="text-xs font-semibold text-[#03121A]"
                  >
                    Ngày trả phòng <span aria-hidden="true" className="text-rose-600">*</span>
                  </label>
                  <input
                    id="booking-check-out"
                    name="check_out"
                    type="date"
                    min={checkIn ? addDaysIso(checkIn, 1) : addDaysIso(todayIso, 1)}
                    required
                    value={checkOut}
                    onChange={(e) => setCheckOut(e.target.value)}
                    data-error="booking-checkout-error"
                    className="form-control"
                  />
                  <div id="booking-checkout-error" className="form-error-msg">
                    <span role="img" aria-label="Lỗi">!</span> Chọn ngày trả phòng sau ngày nhận.
                  </div>
                </div>
              </div>

              <div className="form-field">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="booking-guests"
                    className="text-xs font-semibold text-[#03121A]"
                  >
                    Số lượng khách <span aria-hidden="true" className="text-rose-600">*</span>
                  </label>
                  <span className="text-xs font-medium text-[#687176]">
                    Tối đa {room.capacity} khách
                  </span>
                </div>
                <input
                  id="booking-guests"
                  name="guests_count"
                  type="number"
                  min="1"
                  max={room.capacity}
                  required
                  value={guestsCount}
                  onChange={(e) => setGuestsCount(e.target.value)}
                  data-error="booking-guests-error"
                  className="form-control"
                />
                <div id="booking-guests-error" className="form-error-msg">
                  <span role="img" aria-label="Lỗi">!</span> Nhập số khách từ 1 đến {room.capacity}.
                </div>
                {exceedsCapacity && (
                  <p
                    role="alert"
                    className="mt-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700"
                  >
                    Số khách ({guestsCount}) vượt quá sức chứa tối đa của phòng ({room.capacity} khách).
                  </p>
                )}
              </div>

              <fieldset className="rounded-xl border border-[#E5E7EB] p-3.5">
                <legend className="px-1 text-xs font-semibold text-[#03121A]">
                  Phương thức thanh toán
                </legend>
                <div className="mt-1.5 space-y-2">
                  {[
                    { value: 'cash', label: 'Tiền mặt khi nhận phòng' },
                    { value: 'transfer', label: 'Chuyển khoản ngân hàng' },
                    { value: 'card', label: 'Thẻ tín dụng / Ghi nợ' },
                  ].map((opt) => (
                    <label
                      key={opt.value}
                      className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1 text-sm text-[#03121A] hover:bg-[#F7F9FA]"
                    >
                      <input
                        type="radio"
                        name="payment_method"
                        value={opt.value}
                        checked={paymentMethod === opt.value}
                        onChange={(e) => setPaymentMethod(e.target.value)}
                        className="h-4 w-4 accent-[#0194F3]"
                      />
                      <span>{opt.label}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <div className="form-field">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="booking-guest-note"
                    className="text-xs font-semibold text-[#03121A]"
                  >
                    Ghi chú / Yêu cầu đặc biệt (tùy chọn)
                  </label>
                  <span className="tabular-nums text-[11px] font-medium text-[#687176]">
                    {guestNote.length}/500
                  </span>
                </div>
                <textarea
                  id="booking-guest-note"
                  name="guest_note"
                  rows={3}
                  maxLength={500}
                  value={guestNote}
                  onChange={(e) => setGuestNote(e.target.value)}
                  placeholder="Ví dụ: Nhận phòng sớm, ưu tiên tầng cao, không hút thuốc..."
                  className="form-control resize-y"
                />
              </div>

              {/* Price Calculation Summary */}
              <div className="rounded-xl border border-[#E5E7EB] bg-[#F7F9FA] p-4">
                <div className="flex items-center justify-between text-sm text-[#687176]">
                  <span className="tabular-nums">
                    {formatCurrencyVnd(room.base_price)} × {nights} đêm
                  </span>
                  <span className="tabular-nums font-semibold text-[#03121A]">
                    {formatCurrencyVnd(totalPrice)}
                  </span>
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-[#E5E7EB] pt-3">
                  <span className="text-sm font-bold text-[#03121A]">Tổng cộng</span>
                  <span className="tabular-nums text-xl font-extrabold text-[#FF5E1F]">
                    {formatCurrencyVnd(totalPrice)}
                  </span>
                </div>
              </div>

              {isAuthenticated ? (
                <button
                  type="submit"
                  disabled={submitting || isMaintenance}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#FF5E1F] px-5 py-3 text-base font-bold text-white shadow-xs transition hover:bg-[#E04F16] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <CalendarCheck className="h-5 w-5" aria-hidden="true" />
                  <span>{submitting ? 'Đang xử lý đặt phòng...' : 'Đặt phòng ngay'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => navigate('/login', { state: { from: location } })}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#0194F3] px-5 py-3 text-base font-bold text-white transition hover:bg-[#007CE8]"
                >
                  <span>Đăng nhập để đặt phòng</span>
                </button>
              )}

              <p className="flex items-center justify-center gap-1.5 text-xs text-[#687176]">
                <ShieldCheck className="h-4 w-4 text-[#0194F3]" aria-hidden="true" />
                Miễn phí hủy đơn khi còn ở trạng thái Chờ duyệt hoặc Đã xác nhận
              </p>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
