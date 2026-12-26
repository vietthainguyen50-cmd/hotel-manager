import { useEffect, useId, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Star, X } from 'lucide-react';
import api from '../services/api';
import { attachDialogLightDismissFallback } from '../utils/polyfills';

const RATING_LABELS = {
  1: 'Rất tệ',
  2: 'Chưa hài lòng',
  3: 'Bình thường',
  4: 'Hài lòng',
  5: 'Tuyệt vời',
};

export default function ReviewDialog({ open, booking, onClose, onSubmitted }) {
  const dialogRef = useRef(null);
  const titleId = useId();
  const commentId = useId();

  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState(0);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;

    if (open) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close('');
    }
    return undefined;
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;

    const handleClose = () => {
      dialog.returnValue = '';
      setRating(5);
      setHoverRating(0);
      setComment('');
      setError('');
      onClose?.();
    };

    dialog.addEventListener('close', handleClose);
    const detachFallback = attachDialogLightDismissFallback(dialog, () => {
      dialog.close('');
    });

    return () => {
      dialog.removeEventListener('close', handleClose);
      detachFallback();
    };
  }, [onClose]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!booking || submitting) return;

    const trimmedComment = comment.trim();
    if (trimmedComment.length > 1000) {
      setError('Nội dung đánh giá không được vượt quá 1.000 ký tự.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const res = await api.post('/reviews', {
        booking_id: booking.id,
        rating,
        comment: trimmedComment,
      });
      toast.success(res.data?.message || 'Cảm ơn bạn đã gửi đánh giá!');
      onSubmitted?.(res.data?.review || null);
      dialogRef.current?.close('submitted');
    } catch (err) {
      const msg =
        err.response?.data?.message || 'Không thể gửi đánh giá. Vui lòng thử lại.';
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const activeStar = hoverRating || rating;

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby={titleId}
      className="app-dialog"
    >
      <div className="p-6">
        <div className="flex items-start justify-between gap-4 border-b border-[#E5E7EB] pb-4">
          <div>
            <h1 id={titleId} className="text-lg font-bold text-[#03121A]">
              Đánh giá kỳ nghỉ
            </h1>
            {booking && (
              <p className="mt-0.5 text-xs text-[#687176]">
                Đơn #{booking.id} · Phòng {booking.room_number} — {booking.room_type_name}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close('cancel')}
            aria-label="Đóng hộp thoại đánh giá"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#687176] transition hover:bg-[#ECF8FF] hover:text-[#03121A]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-5">
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700"
            >
              {error}
            </div>
          )}

          <div>
            <p className="text-sm font-semibold text-[#03121A]">
              Mức độ hài lòng của bạn
            </p>
            <div
              role="radiogroup"
              aria-label="Chọn số sao đánh giá"
              onMouseLeave={() => setHoverRating(0)}
              className="mt-2.5 flex flex-wrap items-center gap-1.5"
            >
              {[1, 2, 3, 4, 5].map((starValue) => {
                const filled = starValue <= activeStar;
                return (
                  <button
                    key={starValue}
                    type="button"
                    role="radio"
                    aria-checked={rating === starValue}
                    aria-label={`${starValue} sao - ${RATING_LABELS[starValue]}`}
                    onMouseEnter={() => setHoverRating(starValue)}
                    onFocus={() => setHoverRating(starValue)}
                    onBlur={() => setHoverRating(0)}
                    onClick={() => setRating(starValue)}
                    className="flex h-11 w-11 items-center justify-center rounded-xl border border-transparent transition hover:bg-amber-50 focus:border-[#0194F3] focus:outline-none"
                  >
                    <Star
                      className={`h-7 w-7 transition ${
                        filled
                          ? 'fill-amber-400 text-amber-400'
                          : 'text-[#CBD5E1]'
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                );
              })}
              <span className="ml-2 inline-flex items-center rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800">
                {activeStar}/5 · {RATING_LABELS[activeStar]}
              </span>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor={commentId}
                className="text-sm font-semibold text-[#03121A]"
              >
                Chia sẻ trải nghiệm (tùy chọn)
              </label>
              <span className="tabular-nums text-xs font-medium text-[#687176]">
                {comment.length}/1000
              </span>
            </div>
            <textarea
              id={commentId}
              rows={4}
              maxLength={1000}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Phòng sạch sẽ, nhân viên nhiệt tình, vị trí thuận tiện..."
              className="mt-1.5 w-full resize-y rounded-xl border border-[#E5E7EB] bg-white px-3.5 py-2.5 text-sm text-[#03121A] placeholder:text-[#687176]/70 focus:border-[#0194F3] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap justify-end gap-3 border-t border-[#E5E7EB] pt-4">
            <button
              type="button"
              disabled={submitting}
              onClick={() => dialogRef.current?.close('cancel')}
              className="min-h-[42px] rounded-xl border border-[#E5E7EB] bg-white px-4 py-2 text-sm font-semibold text-[#03121A] transition hover:bg-[#F7F9FA] disabled:opacity-50"
            >
              Đóng
            </button>
            <button
              type="submit"
              disabled={submitting || !booking}
              className="min-h-[42px] rounded-xl bg-[#FF5E1F] px-5 py-2 text-sm font-bold text-white transition hover:bg-[#E04F16] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? 'Đang gửi...' : 'Gửi đánh giá'}
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}
