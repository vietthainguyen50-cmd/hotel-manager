import { useEffect, useId, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import {
  ArrowLeft,
  ArrowRight,
  ImageOff,
  Images,
  Link2,
  Loader2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import api from '../services/api';
import { getImageUrl } from '../utils/image';
import { attachDialogLightDismissFallback } from '../utils/polyfills';
import { useFormAriaSync } from '../utils/formValidation';

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
const MAX_GALLERY_BATCH = 6;
const MAX_GALLERY_TOTAL = 12;

export default function RoomTypeFormDialog({
  open,
  editingRoomType,
  busy = false,
  errorMsg = '',
  onSubmit,
  onClose,
}) {
  const dialogRef = useRef(null);
  const formRef = useRef(null);
  const fileInputRef = useRef(null);
  const galleryInputRef = useRef(null);
  const titleId = useId();

  const initialImageUrl = editingRoomType?.image_url || '';
  const [name, setName] = useState(editingRoomType?.name || '');
  const [basePrice, setBasePrice] = useState(
    editingRoomType?.base_price !== undefined ? String(editingRoomType.base_price) : ''
  );
  const [capacity, setCapacity] = useState(
    editingRoomType?.capacity !== undefined ? String(editingRoomType.capacity) : '2'
  );
  const [imageUrl, setImageUrl] = useState(initialImageUrl);
  const [imageMode, setImageMode] = useState(() =>
    /^https?:\/\//i.test(initialImageUrl) ? 'url' : 'upload'
  );
  const [uploading, setUploading] = useState(false);
  const [galleryImages, setGalleryImages] = useState(() =>
    Array.isArray(editingRoomType?.gallery_images)
      ? editingRoomType.gallery_images.filter((url) => typeof url === 'string' && url.trim())
      : []
  );
  const [galleryUploading, setGalleryUploading] = useState(false);
  const [previewError, setPreviewError] = useState(false);
  const [amenitiesText, setAmenitiesText] = useState(
    Array.isArray(editingRoomType?.amenities)
      ? editingRoomType.amenities.join(', ')
      : ''
  );
  const [description, setDescription] = useState(editingRoomType?.description || '');

  useFormAriaSync(formRef);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;

    if (open) {
      if (!dialog.open) dialog.showModal();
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

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      toast.error('Chỉ hỗ trợ ảnh định dạng JPG, PNG, WebP hoặc GIF.');
      return;
    }
    if (file.size > MAX_IMAGE_SIZE) {
      toast.error('Dung lượng ảnh tối đa là 5MB.');
      return;
    }

    const formData = new FormData();
    formData.append('image', file);

    setUploading(true);
    try {
      const res = await api.post('/upload/room-type-image', formData, {
        headers: { 'Content-Type': undefined },
      });
      setImageUrl(res.data?.image_url || '');
      setPreviewError(false);
      toast.success('Tải ảnh lên thành công!');
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Không thể tải ảnh lên. Vui lòng thử lại.');
    } finally {
      setUploading(false);
    }
  };

  const handleClearImage = () => {
    setImageUrl('');
    setPreviewError(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleGalleryFilesChange = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    const remainingSlots = MAX_GALLERY_TOTAL - galleryImages.length;
    if (remainingSlots <= 0) {
      toast.error(`Bộ sưu tập tối đa ${MAX_GALLERY_TOTAL} ảnh.`);
      return;
    }

    if (files.length > MAX_GALLERY_BATCH) {
      toast.error(`Mỗi lần chỉ được tải lên tối đa ${MAX_GALLERY_BATCH} ảnh.`);
      return;
    }

    if (files.length > remainingSlots) {
      toast.error(`Chỉ có thể thêm tối đa ${remainingSlots} ảnh nữa (tối đa ${MAX_GALLERY_TOTAL} ảnh).`);
      return;
    }

    for (const file of files) {
      if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
        toast.error(`Ảnh "${file.name}" không đúng định dạng JPG, PNG, WebP hoặc GIF.`);
        return;
      }
      if (file.size > MAX_IMAGE_SIZE) {
        toast.error(`Ảnh "${file.name}" vượt quá giới hạn 5MB.`);
        return;
      }
    }

    const formData = new FormData();
    for (const file of files) {
      formData.append('images', file);
    }

    setGalleryUploading(true);
    try {
      const res = await api.post('/upload/room-type-gallery', formData, {
        headers: { 'Content-Type': undefined },
      });
      const uploadedUrls = Array.isArray(res.data?.image_urls) ? res.data.image_urls : [];
      setGalleryImages((prev) => {
        const merged = [...prev];
        for (const url of uploadedUrls) {
          if (url && !merged.includes(url) && merged.length < MAX_GALLERY_TOTAL) {
            merged.push(url);
          }
        }
        return merged;
      });
      toast.success(`Đã tải lên ${uploadedUrls.length} ảnh vào bộ sưu tập!`);
    } catch (err) {
      toast.error(
        err?.response?.data?.message || 'Không thể tải bộ sưu tập ảnh lên. Vui lòng thử lại.'
      );
    } finally {
      setGalleryUploading(false);
    }
  };

  const handleRemoveGalleryImage = (index) => {
    setGalleryImages((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleMoveGalleryImage = (index, direction) => {
    const targetIndex = index + direction;
    setGalleryImages((prev) => {
      if (targetIndex < 0 || targetIndex >= prev.length) return prev;
      const next = [...prev];
      const temp = next[index];
      next[index] = next[targetIndex];
      next[targetIndex] = temp;
      return next;
    });
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (uploading || galleryUploading) return;
    if (!formRef.current?.reportValidity()) {
      const firstInvalid = formRef.current?.querySelector(':invalid');
      firstInvalid?.focus();
      return;
    }

    const amenities = amenitiesText
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);

    onSubmit({
      name: name.trim(),
      base_price: Number(basePrice),
      capacity: Number(capacity),
      image_url: imageUrl.trim(),
      gallery_images: galleryImages,
      amenities,
      description: description.trim(),
    });
  };

  const trimmedImage = imageUrl.trim();

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby={titleId}
      className="app-dialog"
    >
      <div className="p-6">
        <div className="flex items-center justify-between gap-4 border-b border-[#E5E7EB] pb-4">
          <h1 id={titleId} className="text-lg font-bold text-[#03121A]">
            {editingRoomType
              ? `Chỉnh sửa loại phòng ${editingRoomType.name}`
              : 'Thêm loại phòng mới'}
          </h1>
          <button
            type="button"
            onClick={() => dialogRef.current?.close('cancel')}
            aria-label="Đóng hộp thoại"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[#687176] transition hover:bg-[#ECF8FF] hover:text-[#03121A]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form ref={formRef} onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700"
            >
              {errorMsg}
            </div>
          )}

          <div className="form-field">
            <label htmlFor="rt-name" className="text-sm font-semibold text-[#03121A]">
              Tên loại phòng <span aria-hidden="true" className="text-rose-600">*</span>
            </label>
            <input
              id="rt-name"
              name="name"
              type="text"
              autoFocus
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              data-error="rt-name-error"
              className="form-control"
            />
            <div id="rt-name-error" className="form-error-msg">
              <span role="img" aria-label="Lỗi">!</span> Vui lòng nhập tên loại phòng.
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="form-field">
              <label htmlFor="rt-price" className="text-sm font-semibold text-[#03121A]">
                Giá cơ bản / đêm (VNĐ) <span aria-hidden="true" className="text-rose-600">*</span>
              </label>
              <input
                id="rt-price"
                name="base_price"
                type="number"
                min="0"
                step="10000"
                required
                value={basePrice}
                onChange={(e) => setBasePrice(e.target.value)}
                data-error="rt-price-error"
                className="form-control"
              />
              <div id="rt-price-error" className="form-error-msg">
                <span role="img" aria-label="Lỗi">!</span> Giá cơ bản không hợp lệ.
              </div>
            </div>

            <div className="form-field">
              <label htmlFor="rt-capacity" className="text-sm font-semibold text-[#03121A]">
                Sức chứa (khách) <span aria-hidden="true" className="text-rose-600">*</span>
              </label>
              <input
                id="rt-capacity"
                name="capacity"
                type="number"
                min="1"
                max="20"
                required
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
                data-error="rt-capacity-error"
                className="form-control"
              />
              <div id="rt-capacity-error" className="form-error-msg">
                <span role="img" aria-label="Lỗi">!</span> Sức chứa từ 1 trở lên.
              </div>
            </div>
          </div>

          <div className="form-field">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold text-[#03121A]">Ảnh minh họa loại phòng</span>
              <div className="inline-flex rounded-lg border border-[#E5E7EB] bg-[#F7F9FA] p-0.5">
                <button
                  type="button"
                  aria-pressed={imageMode === 'upload'}
                  onClick={() => setImageMode('upload')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                    imageMode === 'upload'
                      ? 'bg-white text-[#0194F3] shadow-xs'
                      : 'text-[#687176] hover:text-[#03121A]'
                  }`}
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  Tải ảnh từ máy
                </button>
                <button
                  type="button"
                  aria-pressed={imageMode === 'url'}
                  onClick={() => setImageMode('url')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                    imageMode === 'url'
                      ? 'bg-white text-[#0194F3] shadow-xs'
                      : 'text-[#687176] hover:text-[#03121A]'
                  }`}
                >
                  <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Nhập link ảnh URL
                </button>
              </div>
            </div>

            {imageMode === 'upload' ? (
              <div className="mt-1.5">
                <input
                  ref={fileInputRef}
                  id="rt-image-file"
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={handleFileChange}
                  disabled={uploading || busy}
                  className="sr-only"
                />
                <label
                  htmlFor="rt-image-file"
                  className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-5 text-center transition ${
                    uploading
                      ? 'border-[#0194F3]/40 bg-[#ECF8FF]/60'
                      : 'border-[#E5E7EB] bg-[#F7F9FA] hover:border-[#0194F3] hover:bg-[#ECF8FF]/40'
                  }`}
                >
                  {uploading ? (
                    <>
                      <Loader2 className="h-6 w-6 animate-spin text-[#0194F3]" aria-hidden="true" />
                      <span className="mt-2 text-sm font-semibold text-[#0194F3]">
                        Đang tải ảnh lên máy chủ...
                      </span>
                    </>
                  ) : (
                    <>
                      <Upload className="h-6 w-6 text-[#0194F3]" aria-hidden="true" />
                      <span className="mt-2 text-sm font-semibold text-[#03121A]">
                        Chọn file ảnh từ máy tính
                      </span>
                      <span className="mt-0.5 text-xs text-[#687176]">
                        Hỗ trợ JPG, PNG, WebP, GIF — Tối đa 5MB
                      </span>
                    </>
                  )}
                </label>
              </div>
            ) : (
              <div className="mt-1.5">
                <label htmlFor="rt-image" className="sr-only">
                  URL ảnh minh họa
                </label>
                <input
                  id="rt-image"
                  name="image_url"
                  type="text"
                  inputMode="url"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={imageUrl}
                  onChange={(e) => {
                    setImageUrl(e.target.value);
                    setPreviewError(false);
                  }}
                  placeholder="https://images.unsplash.com/... hoặc /uploads/room-types/..."
                  className="form-control"
                />
              </div>
            )}

            {trimmedImage && (
              <div className="mt-3 overflow-hidden rounded-xl border border-[#E5E7EB] bg-[#F7F9FA]">
                <div className="relative aspect-[16/9] w-full bg-[#ECF8FF]">
                  {!previewError ? (
                    <img
                      src={getImageUrl(trimmedImage)}
                      alt="Xem trước ảnh loại phòng"
                      onError={() => setPreviewError(true)}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center px-4 text-center text-[#687176]">
                      <ImageOff className="h-7 w-7 text-rose-500" aria-hidden="true" />
                      <p className="mt-1.5 text-xs font-medium text-rose-600">
                        Không thể hiển thị ảnh xem trước từ đường dẫn này.
                      </p>
                    </div>
                  )}
                </div>
                <div className="flex items-center justify-between gap-3 border-t border-[#E5E7EB] bg-white px-3 py-2 text-xs">
                  <span className="min-w-0 truncate text-[#687176]">{trimmedImage}</span>
                  <button
                    type="button"
                    onClick={handleClearImage}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 font-semibold text-rose-600 transition hover:bg-rose-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Xóa ảnh
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="form-field">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#03121A]">
                <Images className="h-4 w-4 text-[#0194F3]" aria-hidden="true" />
                Bộ sưu tập ảnh bổ sung ({galleryImages.length}/{MAX_GALLERY_TOTAL})
              </span>
              <span className="text-xs text-[#687176]">Tối đa 6 ảnh/lần, 5MB/ảnh</span>
            </div>

            <div className="mt-1.5">
              <input
                ref={galleryInputRef}
                id="rt-gallery-files"
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={handleGalleryFilesChange}
                disabled={galleryUploading || busy || galleryImages.length >= MAX_GALLERY_TOTAL}
                className="sr-only"
              />
              <label
                htmlFor="rt-gallery-files"
                className={`flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-3.5 text-center text-sm transition ${
                  galleryUploading || galleryImages.length >= MAX_GALLERY_TOTAL
                    ? 'cursor-not-allowed border-[#E5E7EB] bg-[#F7F9FA] text-[#687176]'
                    : 'border-[#E5E7EB] bg-[#F7F9FA] font-semibold text-[#03121A] hover:border-[#0194F3] hover:bg-[#ECF8FF]/40'
                }`}
              >
                {galleryUploading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin text-[#0194F3]" aria-hidden="true" />
                    <span className="text-[#0194F3]">Đang tải bộ sưu tập ảnh...</span>
                  </>
                ) : (
                  <>
                    <Upload className="h-4 w-4 text-[#0194F3]" aria-hidden="true" />
                    <span>
                      {galleryImages.length >= MAX_GALLERY_TOTAL
                        ? 'Đã đạt giới hạn 12 ảnh bộ sưu tập'
                        : 'Chọn nhiều ảnh để thêm vào bộ sưu tập'}
                    </span>
                  </>
                )}
              </label>
            </div>

            {galleryImages.length > 0 && (
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                {galleryImages.map((url, idx) => (
                  <div
                    key={`${url}-${idx}`}
                    className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white"
                  >
                    <div className="relative aspect-[4/3] w-full bg-[#ECF8FF]">
                      <img
                        src={getImageUrl(url)}
                        alt={`Ảnh bộ sưu tập ${idx + 1}`}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                      <span className="absolute top-1.5 left-1.5 rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                        #{idx + 1}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-1 border-t border-[#E5E7EB] px-1.5 py-1.5">
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => handleMoveGalleryImage(idx, -1)}
                          aria-label={`Di chuyển ảnh ${idx + 1} sang trái`}
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-[#03121A] transition hover:bg-[#ECF8FF] hover:text-[#0194F3] disabled:opacity-30 disabled:hover:bg-transparent"
                        >
                          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === galleryImages.length - 1}
                          onClick={() => handleMoveGalleryImage(idx, 1)}
                          aria-label={`Di chuyển ảnh ${idx + 1} sang phải`}
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-[#03121A] transition hover:bg-[#ECF8FF] hover:text-[#0194F3] disabled:opacity-30 disabled:hover:bg-transparent"
                        >
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveGalleryImage(idx)}
                        aria-label={`Xóa ảnh ${idx + 1}`}
                        className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-rose-600 transition hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Xóa</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="form-field">
            <label htmlFor="rt-amenities" className="text-sm font-semibold text-[#03121A]">
              Tiện nghi nổi bật
            </label>
            <span id="rt-amenities-hint" className="form-hint">
              Nhập các tiện nghi cách nhau bởi dấu phẩy (ví dụ: Wi-Fi tốc độ cao, Bồn tắm nằm, Mini Bar)
            </span>
            <input
              id="rt-amenities"
              name="amenities"
              type="text"
              aria-describedby="rt-amenities-hint"
              value={amenitiesText}
              onChange={(e) => setAmenitiesText(e.target.value)}
              className="form-control"
            />
          </div>

          <div className="form-field">
            <label htmlFor="rt-description" className="text-sm font-semibold text-[#03121A]">
              Mô tả chi tiết
            </label>
            <textarea
              id="rt-description"
              name="description"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="form-control py-2"
            />
          </div>

          <div className="flex justify-end gap-3 border-t border-[#E5E7EB] pt-4">
            <button
              type="button"
              onClick={() => dialogRef.current?.close('cancel')}
              className="min-h-[42px] rounded-xl border border-[#E5E7EB] bg-white px-4 py-2 text-sm font-semibold text-[#03121A] transition hover:bg-[#F7F9FA]"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={busy || uploading || galleryUploading}
              className="min-h-[42px] rounded-xl bg-[#0194F3] px-5 py-2 text-sm font-semibold text-white transition hover:bg-[#007CE8] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {busy
                ? 'Đang lưu...'
                : uploading || galleryUploading
                  ? 'Đang tải ảnh...'
                  : editingRoomType
                    ? 'Lưu thay đổi'
                    : 'Thêm loại phòng'}
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}
