import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  ArrowLeft,
  BedDouble,
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  Info,
  Layers,
  Loader2,
  ShieldCheck,
  Star,
  Tag,
  Ticket,
  Users,
  X,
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
  const [activeImgIndex, setActiveImgIndex] = useState(0);
  const [failedImgUrls, setFailedImgUrls] = useState({});

  const [checkIn, setCheckIn] = useState(defaultCheckIn);
  const [checkOut, setCheckOut] = useState(defaultCheckOut);
  const [guestsCount, setGuestsCount] = useState(defaultGuests);
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [guestNote, setGuestNote] = useState('');

  const [voucherCode, setVoucherCode] = useState('');
  const [appliedVoucherCode, setAppliedVoucherCode] = useState('');
  const [voucherInputError, setVoucherInputError] = useState('');
  const [quoteState, setQuoteState] = useState({ key: '', data: null, error: '' });

  const [reviewsState, setReviewsState] = useState({
    roomTypeId: null,
    reviews: [],
    summary: { average_rating: null, total_reviews: 0 },
    error: '',
  });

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
  const currentQuoteKey =
    room && nights > 0
      ? `${room.id}|${checkIn}|${checkOut}|${appliedVoucherCode}`
      : '';
  const quoteLoading = Boolean(currentQuoteKey && quoteState.key !== currentQuoteKey);
  const quote =
    currentQuoteKey && quoteState.key === currentQuoteKey ? quoteState.data : null;
  const quoteError =
    currentQuoteKey && quoteState.key === currentQuoteKey ? quoteState.error : '';

  const baseSubtotal = quote
    ? Number(quote.base_subtotal || 0)
    : room
      ? nights * Number(room.base_price || 0)
      : 0;
  const dynamicAdjustment = quote ? Number(quote.dynamic_adjustment || 0) : 0;
  const appliedRules = Array.isArray(quote?.applied_rules) ? quote.applied_rules : [];
  const discountAmount = quote ? Number(quote.discount_amount || 0) : 0;
  const appliedVoucher = quote?.voucher || null;
  const totalPrice = quote
    ? Number(quote.total_price ?? Math.max(0, baseSubtotal + dynamicAdjustment - discountAmount))
    : baseSubtotal;

  useEffect(() => {
    if (!currentQuoteKey || !room || nights <= 0) return undefined;
    let cancelled = false;

    (async () => {
      try {
        const res = await api.post('/pricing/quote', {
          room_id: Number(id),
          check_in: checkIn,
          check_out: checkOut,
          voucher_code: appliedVoucherCode || undefined,
        });
        if (!cancelled) {
          setQuoteState({
            key: currentQuoteKey,
            data: res.data,
            error: '',
          });
        }
      } catch (err) {
        if (!cancelled) {
          setQuoteState({
            key: currentQuoteKey,
            data: null,
            error:
              err.response?.data?.message ||
              'Không thể tính báo giá tự động lúc này.',
          });
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [currentQuoteKey, room, nights, id, checkIn, checkOut, appliedVoucherCode]);

  const roomTypeId = room?.room_type_id ?? null;
  useEffect(() => {
    if (!roomTypeId) return undefined;
    let cancelled = false;

    (async () => {
      try {
        const res = await api.get(`/reviews?room_type_id=${roomTypeId}`);
        if (!cancelled) {
          setReviewsState({
            roomTypeId,
            reviews: Array.isArray(res.data?.reviews) ? res.data.reviews : [],
            summary: res.data?.summary || { average_rating: null, total_reviews: 0 },
            error: '',
          });
        }
      } catch (err) {
        if (!cancelled) {
          setReviewsState({
            roomTypeId,
            reviews: [],
            summary: { average_rating: null, total_reviews: 0 },
            error:
              err.response?.data?.message || 'Không thể tải danh sách đánh giá.',
          });
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [roomTypeId]);

  const parsedGuests = Number(guestsCount);
  const exceedsCapacity = Boolean(
    room && guestsCount !== '' && Number.isFinite(parsedGuests) && parsedGuests > room.capacity
  );

  const handleApplyVoucher = () => {
    const normalized = voucherCode.trim().toUpperCase();
    if (!normalized) {
      setVoucherInputError('Vui lòng nhập mã giảm giá trước khi áp dụng.');
      return;
    }
    setVoucherInputError('');
    setVoucherCode(normalized);
    setAppliedVoucherCode(normalized);
  };

  const handleClearVoucher = () => {
    setVoucherCode('');
    setAppliedVoucherCode('');
    setVoucherInputError('');
  };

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
        voucher_code: appliedVoucherCode || undefined,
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

  const gallery = [];
  const rawCandidates = [
    room.image_url,
    ...(Array.isArray(room.gallery_images) ? room.gallery_images : []),
  ];
  for (const candidate of rawCandidates) {
    if (typeof candidate !== 'string') continue;
    const trimmed = candidate.trim();
    if (trimmed && !gallery.includes(trimmed)) {
      gallery.push(trimmed);
    }
  }
  const hasMultipleImages = gallery.length > 1;
  const safeImgIndex = gallery.length > 0 ? activeImgIndex % gallery.length : 0;
  const activeImageUrl = gallery[safeImgIndex] || '';
  const activeImageFailed = !activeImageUrl || Boolean(failedImgUrls[activeImageUrl]);

  const handlePrevImage = () => {
    if (!hasMultipleImages) return;
    setActiveImgIndex((prev) => (prev - 1 + gallery.length) % gallery.length);
  };

  const handleNextImage = () => {
    if (!hasMultipleImages) return;
    setActiveImgIndex((prev) => (prev + 1) % gallery.length);
  };

  const handleGalleryKeyDown = (e) => {
    if (!hasMultipleImages) return;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      handlePrevImage();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      handleNextImage();
    }
  };

  const reviewsLoading = Boolean(roomTypeId && reviewsState.roomTypeId !== roomTypeId);
  const reviews = reviewsState.roomTypeId === roomTypeId ? reviewsState.reviews : [];
  const reviewsError = reviewsState.roomTypeId === roomTypeId ? reviewsState.error : '';
  const reviewSummary =
    reviewsState.roomTypeId === roomTypeId
      ? reviewsState.summary
      : {
          average_rating: room.average_rating ?? null,
          total_reviews: Number(room.review_count || 0),
        };
  const totalReviews = Number(reviewSummary.total_reviews || 0);
  const avgRating =
    totalReviews > 0 && reviewSummary.average_rating !== null && reviewSummary.average_rating !== undefined
      ? Number(reviewSummary.average_rating).toFixed(1)
      : null;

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
            <div
              className="group relative aspect-[16/10] w-full bg-[#F7F9FA] outline-none"
              tabIndex={hasMultipleImages ? 0 : undefined}
              onKeyDown={handleGalleryKeyDown}
              aria-label={
                hasMultipleImages
                  ? `Bộ sưu tập ảnh phòng ${room.room_number} (${safeImgIndex + 1}/${gallery.length})`
                  : undefined
              }
            >
              {!activeImageFailed ? (
                <img
                  src={getImageUrl(activeImageUrl)}
                  alt={`Phòng ${room.room_number} hạng ${room.room_type_name} — ảnh ${safeImgIndex + 1}`}
                  fetchPriority="high"
                  onError={() =>
                    setFailedImgUrls((prev) => ({ ...prev, [activeImageUrl]: true }))
                  }
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center bg-[#ECF8FF] text-[#0194F3]">
                  <BedDouble className="h-14 w-14" aria-hidden="true" />
                </div>
              )}

              {hasMultipleImages && (
                <>
                  <button
                    type="button"
                    onClick={handlePrevImage}
                    aria-label="Ảnh trước"
                    className="absolute top-1/2 left-3 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[#03121A] shadow-md transition hover:bg-white focus:ring-2 focus:ring-[#0194F3] focus:outline-none"
                  >
                    <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={handleNextImage}
                    aria-label="Ảnh tiếp theo"
                    className="absolute top-1/2 right-3 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[#03121A] shadow-md transition hover:bg-white focus:ring-2 focus:ring-[#0194F3] focus:outline-none"
                  >
                    <ChevronRight className="h-5 w-5" aria-hidden="true" />
                  </button>
                  <div className="absolute right-3 bottom-3 rounded-full bg-black/60 px-3 py-1 text-xs font-semibold text-white tabular-nums">
                    {safeImgIndex + 1} / {gallery.length}
                  </div>
                </>
              )}
            </div>

            {hasMultipleImages && (
              <div
                className="flex gap-2.5 overflow-x-auto border-t border-[#E5E7EB] bg-[#F7F9FA] p-3"
                role="tablist"
                aria-label="Chọn ảnh phòng"
              >
                {gallery.map((url, idx) => {
                  const isActive = idx === safeImgIndex;
                  const thumbFailed = Boolean(failedImgUrls[url]);
                  return (
                    <button
                      key={`${url}-${idx}`}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      aria-label={`Xem ảnh ${idx + 1}`}
                      onClick={() => setActiveImgIndex(idx)}
                      className={`relative h-16 w-24 shrink-0 overflow-hidden rounded-lg bg-[#ECF8FF] transition focus:outline-none ${
                        isActive
                          ? 'ring-2 ring-[#0194F3] ring-offset-1'
                          : 'opacity-75 hover:opacity-100'
                      }`}
                    >
                      {!thumbFailed ? (
                        <img
                          src={getImageUrl(url)}
                          alt=""
                          loading="lazy"
                          onError={() =>
                            setFailedImgUrls((prev) => ({ ...prev, [url]: true }))
                          }
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-[#0194F3]">
                          <BedDouble className="h-5 w-5" aria-hidden="true" />
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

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

          {/* Guest Reviews Section */}
          <section
            aria-labelledby="room-reviews-heading"
            className="rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-sm sm:p-8"
          >
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E5E7EB] pb-4">
              <div>
                <h2
                  id="room-reviews-heading"
                  className="text-lg font-bold text-[#03121A]"
                >
                  Đánh giá từ khách lưu trú
                </h2>
                <p className="mt-0.5 text-xs text-[#687176]">
                  Nhận xét thực tế cho hạng phòng {room.room_type_name}
                </p>
              </div>

              {avgRating !== null && (
                <div className="inline-flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2">
                  <Star
                    className="h-5 w-5 fill-amber-400 text-amber-400"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="tabular-nums text-base font-extrabold leading-none text-[#03121A]">
                      {avgRating} <span className="text-xs font-semibold text-[#687176]">/ 5</span>
                    </p>
                    <p className="mt-0.5 text-[11px] font-medium text-amber-900">
                      Từ {totalReviews} đánh giá
                    </p>
                  </div>
                </div>
              )}
            </div>

            {reviewsError ? (
              <p role="alert" className="mt-4 text-sm font-medium text-rose-700">
                {reviewsError}
              </p>
            ) : reviewsLoading ? (
              <div className="mt-5 space-y-3">
                {[1, 2].map((idx) => (
                  <div
                    key={idx}
                    className="h-20 animate-pulse rounded-xl border border-[#E5E7EB] bg-[#F7F9FA]"
                  />
                ))}
              </div>
            ) : reviews.length === 0 ? (
              <div className="mt-5 rounded-xl border border-dashed border-[#E5E7EB] bg-[#F7F9FA] px-5 py-8 text-center">
                <Star className="mx-auto h-7 w-7 text-[#CBD5E1]" aria-hidden="true" />
                <p className="mt-2 text-sm font-semibold text-[#03121A]">
                  Chưa có đánh giá nào cho hạng phòng này
                </p>
                <p className="mt-1 text-xs text-[#687176]">
                  Hãy là người đầu tiên chia sẻ trải nghiệm sau khi hoàn thành kỳ nghỉ!
                </p>
              </div>
            ) : (
              <ul className="mt-5 space-y-4 list-none p-0">
                {reviews.map((rev) => (
                  <li
                    key={rev.id}
                    className="rounded-xl border border-[#E5E7EB] bg-[#F7F9FA] p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#ECF8FF] text-xs font-bold text-[#0194F3]">
                          {(rev.reviewer_name || 'K').trim().charAt(0).toUpperCase()}
                        </span>
                        <div>
                          <p className="text-sm font-bold text-[#03121A]">
                            {rev.reviewer_name || 'Khách hàng'}
                          </p>
                          <p className="text-[11px] text-[#687176]">
                            {formatDateVi(rev.created_at)}
                          </p>
                        </div>
                      </div>
                      <div
                        className="inline-flex items-center gap-0.5 rounded-full bg-white px-2.5 py-1 border border-[#E5E7EB]"
                        aria-label={`${rev.rating} trên 5 sao`}
                      >
                        {[1, 2, 3, 4, 5].map((starValue) => (
                          <Star
                            key={starValue}
                            className={`h-3.5 w-3.5 ${
                              starValue <= Number(rev.rating)
                                ? 'fill-amber-400 text-amber-400'
                                : 'text-[#CBD5E1]'
                            }`}
                            aria-hidden="true"
                          />
                        ))}
                        <span className="ml-1 tabular-nums text-xs font-bold text-[#03121A]">
                          {rev.rating}/5
                        </span>
                      </div>
                    </div>
                    {rev.comment && (
                      <p className="mt-2.5 text-sm leading-relaxed text-[#03121A] break-words">
                        {rev.comment}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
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

              {/* Voucher Code Input */}
              <div className="form-field">
                <label
                  htmlFor="booking-voucher-code"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#03121A]"
                >
                  <Ticket className="h-3.5 w-3.5 text-[#0194F3]" aria-hidden="true" />
                  Mã giảm giá / Voucher (tùy chọn)
                </label>
                <div className="mt-1 flex gap-2">
                  <input
                    id="booking-voucher-code"
                    type="text"
                    value={voucherCode}
                    onChange={(e) => {
                      setVoucherCode(e.target.value.toUpperCase());
                      if (voucherInputError) setVoucherInputError('');
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleApplyVoucher();
                      }
                    }}
                    placeholder="VD: WELCOME10"
                    className="form-control min-w-0 flex-1 uppercase"
                  />
                  {appliedVoucherCode ? (
                    <button
                      type="button"
                      onClick={handleClearVoucher}
                      className="inline-flex min-h-[42px] shrink-0 items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3.5 text-xs font-bold text-rose-700 transition hover:bg-rose-100"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                      Gỡ
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleApplyVoucher}
                      disabled={quoteLoading || nights <= 0}
                      className="min-h-[42px] shrink-0 rounded-xl bg-[#0194F3] px-4 text-xs font-bold text-white transition hover:bg-[#007CE8] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Áp dụng
                    </button>
                  )}
                </div>
                {voucherInputError && (
                  <p role="alert" className="mt-1 text-xs font-medium text-rose-600">
                    {voucherInputError}
                  </p>
                )}
                {appliedVoucherCode && quote?.voucher_error && (
                  <p role="alert" className="mt-1 text-xs font-medium text-rose-600">
                    {quote.voucher_error}
                  </p>
                )}
                {appliedVoucher && !quote?.voucher_error && (
                  <p className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                    <Tag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    Đã áp dụng mã {appliedVoucher.code}
                    {appliedVoucher.description ? ` — ${appliedVoucher.description}` : ''}
                  </p>
                )}
              </div>

              {/* Price Calculation Summary */}
              <div className="rounded-xl border border-[#E5E7EB] bg-[#F7F9FA] p-4">
                <div className="flex items-center justify-between text-sm text-[#687176]">
                  <span className="tabular-nums">
                    Giá gốc ({formatCurrencyVnd(room.base_price)} × {nights} đêm)
                  </span>
                  <span className="tabular-nums font-semibold text-[#03121A]">
                    {formatCurrencyVnd(baseSubtotal)}
                  </span>
                </div>

                {appliedRules.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {appliedRules.map((rule) => (
                      <span
                        key={rule.id}
                        className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800"
                      >
                        {rule.name}
                        {rule.adjustment_type === 'percent'
                          ? ` (${rule.adjustment_value >= 0 ? '+' : ''}${rule.adjustment_value}%)`
                          : ''}
                      </span>
                    ))}
                  </div>
                )}

                {dynamicAdjustment !== 0 && (
                  <div className="mt-2 flex items-center justify-between text-sm">
                    <span className="text-[#687176]">
                      {dynamicAdjustment > 0 ? 'Phụ thu cao điểm / cuối tuần' : 'Ưu đãi theo ngày'}
                    </span>
                    <span
                      className={`tabular-nums font-semibold ${
                        dynamicAdjustment > 0 ? 'text-amber-700' : 'text-emerald-700'
                      }`}
                    >
                      {dynamicAdjustment > 0 ? '+' : ''}
                      {formatCurrencyVnd(dynamicAdjustment)}
                    </span>
                  </div>
                )}

                {discountAmount > 0 && (
                  <div className="mt-2 flex items-center justify-between text-sm">
                    <span className="text-emerald-700">
                      Giảm giá{appliedVoucher?.code ? ` (${appliedVoucher.code})` : ''}
                    </span>
                    <span className="tabular-nums font-bold text-emerald-700">
                      -{formatCurrencyVnd(discountAmount)}
                    </span>
                  </div>
                )}

                {quoteError && (
                  <p role="alert" className="mt-2 text-xs font-medium text-amber-700">
                    {quoteError}
                  </p>
                )}

                <div className="mt-3 flex items-center justify-between border-t border-[#E5E7EB] pt-3">
                  <span className="inline-flex items-center gap-2 text-sm font-bold text-[#03121A]">
                    Tổng cộng
                    {quoteLoading && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0194F3]" aria-hidden="true" />
                    )}
                  </span>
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
