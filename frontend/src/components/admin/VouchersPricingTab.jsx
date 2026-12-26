import { useCallback, useEffect, useId, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import {
  CalendarRange,
  Pencil,
  Plus,
  RefreshCw,
  Tag,
  ToggleLeft,
  ToggleRight,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import api from '../../services/api';
import ConfirmDialog from '../ConfirmDialog';
import { formatCurrencyVnd, formatDateVi } from '../../utils/dateUtils';
import { attachDialogLightDismissFallback } from '../../utils/polyfills';

function VoucherFormDialog({ open, editingVoucher, busy, errorMsg, onSubmit, onClose }) {
  const dialogRef = useRef(null);
  const titleId = useId();

  const [code, setCode] = useState(() => editingVoucher?.code || '');
  const [description, setDescription] = useState(
    () => editingVoucher?.description || ''
  );
  const [discountType, setDiscountType] = useState(
    () => editingVoucher?.discount_type || 'percent'
  );
  const [discountValue, setDiscountValue] = useState(() =>
    editingVoucher ? String(editingVoucher.discount_value) : ''
  );
  const [minOrderAmount, setMinOrderAmount] = useState(() =>
    editingVoucher ? String(editingVoucher.min_order_amount ?? 0) : '0'
  );
  const [maxDiscountAmount, setMaxDiscountAmount] = useState(() =>
    editingVoucher?.max_discount_amount != null
      ? String(editingVoucher.max_discount_amount)
      : ''
  );
  const [maxUses, setMaxUses] = useState(() =>
    editingVoucher?.max_uses != null ? String(editingVoucher.max_uses) : ''
  );
  const [maxUsesPerUser, setMaxUsesPerUser] = useState(() =>
    editingVoucher?.max_uses_per_user != null
      ? String(editingVoucher.max_uses_per_user)
      : ''
  );
  const [validFrom, setValidFrom] = useState(() =>
    editingVoucher?.valid_from ? String(editingVoucher.valid_from).slice(0, 10) : ''
  );
  const [validTo, setValidTo] = useState(() =>
    editingVoucher?.valid_to ? String(editingVoucher.valid_to).slice(0, 10) : ''
  );
  const [isActive, setIsActive] = useState(() =>
    editingVoucher ? Number(editingVoucher.is_active) === 1 : true
  );
  const [localError, setLocalError] = useState('');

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
    const detach = attachDialogLightDismissFallback(dialog, () => {
      dialog.close('');
    });
    return () => {
      dialog.removeEventListener('close', handleClose);
      detach();
    };
  }, [onClose]);

  const handleSubmit = (e) => {
    e.preventDefault();
    setLocalError('');
    const normalizedCode = code.trim().toUpperCase();
    if (!normalizedCode) {
      setLocalError('Vui lòng nhập mã giảm giá.');
      return;
    }
    const numericValue = Number(discountValue);
    if (!Number.isFinite(numericValue) || numericValue <= 0) {
      setLocalError('Giá trị giảm phải lớn hơn 0.');
      return;
    }
    if (discountType === 'percent' && numericValue > 100) {
      setLocalError('Phần trăm giảm giá không được vượt quá 100%.');
      return;
    }
    const numericMinOrder = Number(minOrderAmount || 0);
    if (!Number.isFinite(numericMinOrder) || numericMinOrder < 0) {
      setLocalError('Giá trị đơn tối thiểu không hợp lệ.');
      return;
    }
    if (validFrom && validTo && validFrom > validTo) {
      setLocalError('Ngày bắt đầu phải nhỏ hơn hoặc bằng ngày kết thúc.');
      return;
    }
    const trimmedMaxUsesPerUser = maxUsesPerUser.trim();
    const numericMaxUsesPerUser =
      trimmedMaxUsesPerUser !== '' ? Number(trimmedMaxUsesPerUser) : null;
    if (
      numericMaxUsesPerUser !== null &&
      (!Number.isInteger(numericMaxUsesPerUser) || numericMaxUsesPerUser < 1)
    ) {
      setLocalError('Giới hạn lượt dùng mỗi tài khoản phải là số nguyên >= 1.');
      return;
    }

    onSubmit({
      code: normalizedCode,
      description: description.trim() || null,
      discount_type: discountType,
      discount_value: numericValue,
      min_order_amount: numericMinOrder,
      max_discount_amount:
        maxDiscountAmount.trim() !== '' ? Number(maxDiscountAmount) : null,
      max_uses: maxUses.trim() !== '' ? Number(maxUses) : null,
      max_uses_per_user: numericMaxUsesPerUser,
      valid_from: validFrom || null,
      valid_to: validTo || null,
      is_active: isActive ? 1 : 0,
    });
  };

  const displayError = localError || errorMsg;

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby={titleId}
      className="app-dialog"
    >
      <form onSubmit={handleSubmit} className="p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#ECF8FF] text-[#0194F3]">
              <Tag className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 id={titleId} className="text-lg font-bold text-[#03121A]">
                {editingVoucher ? 'Chỉnh sửa mã giảm giá' : 'Thêm mã giảm giá mới'}
              </h2>
              <p className="text-xs text-[#687176]">
                Mã tự động viết hoa và áp dụng khi đặt phòng online / tại quầy
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close('cancel')}
            aria-label="Đóng hộp thoại"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[#687176] transition hover:bg-[#ECF8FF] hover:text-[#03121A]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {displayError && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-700"
          >
            {displayError}
          </div>
        )}

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="voucher-code"
              className="mb-1 block text-xs font-semibold text-[#03121A]"
            >
              Mã voucher <span className="text-rose-600">*</span>
            </label>
            <input
              id="voucher-code"
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="VD: WELCOME10"
              className="form-control w-full uppercase"
              required
            />
          </div>

          <div>
            <label
              htmlFor="voucher-type"
              className="mb-1 block text-xs font-semibold text-[#03121A]"
            >
              Loại giảm giá
            </label>
            <select
              id="voucher-type"
              value={discountType}
              onChange={(e) => setDiscountType(e.target.value)}
              className="form-control w-full"
            >
              <option value="percent">Theo phần trăm (%)</option>
              <option value="fixed">Số tiền cố định (VNĐ)</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="voucher-value"
              className="mb-1 block text-xs font-semibold text-[#03121A]"
            >
              Giá trị giảm {discountType === 'percent' ? '(%)' : '(VNĐ)'}{' '}
              <span className="text-rose-600">*</span>
            </label>
            <input
              id="voucher-value"
              type="number"
              min="0.01"
              max={discountType === 'percent' ? '100' : undefined}
              step="any"
              value={discountValue}
              onChange={(e) => setDiscountValue(e.target.value)}
              placeholder={discountType === 'percent' ? '10' : '200000'}
              className="form-control w-full tabular-nums"
              required
            />
          </div>

          <div>
            <label
              htmlFor="voucher-min-order"
              className="mb-1 block text-xs font-semibold text-[#03121A]"
            >
              Đơn tối thiểu (VNĐ)
            </label>
            <input
              id="voucher-min-order"
              type="number"
              min="0"
              step="1000"
              value={minOrderAmount}
              onChange={(e) => setMinOrderAmount(e.target.value)}
              className="form-control w-full tabular-nums"
            />
          </div>

          <div>
            <label
              htmlFor="voucher-max-discount"
              className="mb-1 block text-xs font-semibold text-[#03121A]"
            >
              Giảm tối đa (VNĐ)
            </label>
            <input
              id="voucher-max-discount"
              type="number"
              min="0"
              step="1000"
              value={maxDiscountAmount}
              onChange={(e) => setMaxDiscountAmount(e.target.value)}
              placeholder="Không giới hạn"
              className="form-control w-full tabular-nums"
            />
          </div>

          <div>
            <label
              htmlFor="voucher-max-uses"
              className="mb-1 block text-xs font-semibold text-[#03121A]"
            >
              Tổng số lượt dùng tối đa
            </label>
            <input
              id="voucher-max-uses"
              type="number"
              min="1"
              step="1"
              value={maxUses}
              onChange={(e) => setMaxUses(e.target.value)}
              placeholder="Không giới hạn"
              className="form-control w-full tabular-nums"
            />
          </div>

          <div>
            <label
              htmlFor="voucher-max-uses-per-user"
              className="mb-1 block text-xs font-semibold text-[#03121A]"
            >
              Giới hạn / tài khoản
            </label>
            <input
              id="voucher-max-uses-per-user"
              type="number"
              min="1"
              step="1"
              value={maxUsesPerUser}
              onChange={(e) => setMaxUsesPerUser(e.target.value)}
              placeholder="Để trống = không giới hạn"
              className="form-control w-full tabular-nums"
            />
          </div>

          <div>
            <label
              htmlFor="voucher-valid-from"
              className="mb-1 block text-xs font-semibold text-[#03121A]"
            >
              Hiệu lực từ ngày
            </label>
            <input
              id="voucher-valid-from"
              type="date"
              value={validFrom}
              onChange={(e) => setValidFrom(e.target.value)}
              className="form-control w-full"
            />
          </div>

          <div>
            <label
              htmlFor="voucher-valid-to"
              className="mb-1 block text-xs font-semibold text-[#03121A]"
            >
              Hiệu lực đến ngày
            </label>
            <input
              id="voucher-valid-to"
              type="date"
              value={validTo}
              onChange={(e) => setValidTo(e.target.value)}
              className="form-control w-full"
            />
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="voucher-description"
              className="mb-1 block text-xs font-semibold text-[#03121A]"
            >
              Mô tả chương trình
            </label>
            <input
              id="voucher-description"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="VD: Giảm 10% tối đa 300.000 VNĐ cho khách đặt lần đầu"
              className="form-control w-full"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-[#03121A]">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 rounded border-[#E5E7EB] accent-[#0194F3]"
              />
              <span>Kích hoạt mã giảm giá ngay</span>
            </label>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <button
            type="button"
            onClick={() => dialogRef.current?.close('cancel')}
            className="min-h-[42px] rounded-xl border border-[#E5E7EB] bg-white px-4 py-2 text-sm font-semibold text-[#03121A] transition hover:bg-[#F7F9FA]"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={busy}
            className="min-h-[42px] rounded-xl bg-[#FF5E1F] px-5 py-2 text-sm font-bold text-white transition hover:bg-[#E04F16] disabled:opacity-60"
          >
            {busy ? 'Đang lưu...' : editingVoucher ? 'Lưu thay đổi' : 'Tạo mã giảm giá'}
          </button>
        </div>
      </form>
    </dialog>
  );
}

function PricingRuleFormDialog({
  open,
  editingRule,
  roomTypes,
  busy,
  errorMsg,
  onSubmit,
  onClose,
}) {
  const dialogRef = useRef(null);
  const titleId = useId();

  const [name, setName] = useState(() => editingRule?.name || '');
  const [roomTypeId, setRoomTypeId] = useState(() =>
    editingRule?.room_type_id != null ? String(editingRule.room_type_id) : ''
  );
  const [ruleType, setRuleType] = useState(
    () => editingRule?.rule_type || 'weekend'
  );
  const [adjustmentType, setAdjustmentType] = useState(
    () => editingRule?.adjustment_type || 'percent'
  );
  const [adjustmentValue, setAdjustmentValue] = useState(() =>
    editingRule ? String(editingRule.adjustment_value) : '15'
  );
  const [startDate, setStartDate] = useState(() =>
    editingRule?.start_date ? String(editingRule.start_date).slice(0, 10) : ''
  );
  const [endDate, setEndDate] = useState(() =>
    editingRule?.end_date ? String(editingRule.end_date).slice(0, 10) : ''
  );
  const [isActive, setIsActive] = useState(() =>
    editingRule ? Number(editingRule.is_active) === 1 : true
  );
  const [localError, setLocalError] = useState('');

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
    const detach = attachDialogLightDismissFallback(dialog, () => {
      dialog.close('');
    });
    return () => {
      dialog.removeEventListener('close', handleClose);
      detach();
    };
  }, [onClose]);

  const handleSubmit = (e) => {
    e.preventDefault();
    setLocalError('');
    if (!name.trim()) {
      setLocalError('Vui lòng nhập tên quy tắc giá.');
      return;
    }
    const numericVal = Number(adjustmentValue);
    if (!Number.isFinite(numericVal) || numericVal === 0) {
      setLocalError('Mức điều chỉnh phải là số khác 0 (dương: phụ thu, âm: giảm giá).');
      return;
    }
    if (ruleType === 'date_range') {
      if (!startDate || !endDate) {
        setLocalError('Vui lòng chọn ngày bắt đầu và kết thúc cho quy tắc theo khoảng ngày.');
        return;
      }
      if (startDate > endDate) {
        setLocalError('Ngày bắt đầu phải nhỏ hơn hoặc bằng ngày kết thúc.');
        return;
      }
    }

    onSubmit({
      name: name.trim(),
      room_type_id: roomTypeId ? Number(roomTypeId) : null,
      rule_type: ruleType,
      adjustment_type: adjustmentType,
      adjustment_value: numericVal,
      start_date: ruleType === 'date_range' ? startDate : null,
      end_date: ruleType === 'date_range' ? endDate : null,
      is_active: isActive ? 1 : 0,
    });
  };

  const displayError = localError || errorMsg;

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby={titleId}
      className="app-dialog"
    >
      <form onSubmit={handleSubmit} className="p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <TrendingUp className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 id={titleId} className="text-lg font-bold text-[#03121A]">
                {editingRule ? 'Chỉnh sửa quy tắc giá' : 'Thêm quy tắc giá linh hoạt'}
              </h2>
              <p className="text-xs text-[#687176]">
                Điều chỉnh giá tự động theo cuối tuần hoặc mùa cao điểm / lễ Tết
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close('cancel')}
            aria-label="Đóng hộp thoại"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[#687176] transition hover:bg-[#ECF8FF] hover:text-[#03121A]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {displayError && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-700"
          >
            {displayError}
          </div>
        )}

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label
              htmlFor="rule-name"
              className="mb-1 block text-xs font-semibold text-[#03121A]"
            >
              Tên quy tắc <span className="text-rose-600">*</span>
            </label>
            <input
              id="rule-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="VD: Phụ thu cuối tuần (T6–T7)"
              className="form-control w-full"
              required
            />
          </div>

          <div>
            <label
              htmlFor="rule-type"
              className="mb-1 block text-xs font-semibold text-[#03121A]"
            >
              Điều kiện áp dụng
            </label>
            <select
              id="rule-type"
              value={ruleType}
              onChange={(e) => setRuleType(e.target.value)}
              className="form-control w-full"
            >
              <option value="weekend">Cuối tuần (đêm T6–T7)</option>
              <option value="date_range">Khoảng ngày cụ thể</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="rule-room-type"
              className="mb-1 block text-xs font-semibold text-[#03121A]"
            >
              Loại phòng áp dụng
            </label>
            <select
              id="rule-room-type"
              value={roomTypeId}
              onChange={(e) => setRoomTypeId(e.target.value)}
              className="form-control w-full"
            >
              <option value="">Tất cả loại phòng</option>
              {roomTypes.map((rt) => (
                <option key={rt.id} value={rt.id}>
                  {rt.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="rule-adj-type"
              className="mb-1 block text-xs font-semibold text-[#03121A]"
            >
              Kiểu điều chỉnh
            </label>
            <select
              id="rule-adj-type"
              value={adjustmentType}
              onChange={(e) => setAdjustmentType(e.target.value)}
              className="form-control w-full"
            >
              <option value="percent">Phần trăm (%)</option>
              <option value="fixed">Số tiền cố định / đêm (VNĐ)</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="rule-adj-value"
              className="mb-1 block text-xs font-semibold text-[#03121A]"
            >
              Mức điều chỉnh {adjustmentType === 'percent' ? '(%)' : '(VNĐ)'}{' '}
              <span className="text-rose-600">*</span>
            </label>
            <input
              id="rule-adj-value"
              type="number"
              step="any"
              value={adjustmentValue}
              onChange={(e) => setAdjustmentValue(e.target.value)}
              placeholder="15 (hoặc -10 để giảm)"
              className="form-control w-full tabular-nums"
              required
            />
          </div>

          {ruleType === 'date_range' && (
            <>
              <div>
                <label
                  htmlFor="rule-start-date"
                  className="mb-1 block text-xs font-semibold text-[#03121A]"
                >
                  Từ ngày <span className="text-rose-600">*</span>
                </label>
                <input
                  id="rule-start-date"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="form-control w-full"
                  required
                />
              </div>

              <div>
                <label
                  htmlFor="rule-end-date"
                  className="mb-1 block text-xs font-semibold text-[#03121A]"
                >
                  Đến ngày <span className="text-rose-600">*</span>
                </label>
                <input
                  id="rule-end-date"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="form-control w-full"
                  required
                />
              </div>
            </>
          )}

          <div className="sm:col-span-2">
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-[#03121A]">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 rounded border-[#E5E7EB] accent-[#0194F3]"
              />
              <span>Áp dụng quy tắc ngay</span>
            </label>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <button
            type="button"
            onClick={() => dialogRef.current?.close('cancel')}
            className="min-h-[42px] rounded-xl border border-[#E5E7EB] bg-white px-4 py-2 text-sm font-semibold text-[#03121A] transition hover:bg-[#F7F9FA]"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={busy}
            className="min-h-[42px] rounded-xl bg-[#FF5E1F] px-5 py-2 text-sm font-bold text-white transition hover:bg-[#E04F16] disabled:opacity-60"
          >
            {busy ? 'Đang lưu...' : editingRule ? 'Lưu thay đổi' : 'Tạo quy tắc'}
          </button>
        </div>
      </form>
    </dialog>
  );
}

export default function VouchersPricingTab({ roomTypes = [] }) {
  const sectionTitleId = useId();
  const [subTab, setSubTab] = useState('vouchers');
  const [vouchers, setVouchers] = useState([]);
  const [rules, setRules] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [voucherDialogOpen, setVoucherDialogOpen] = useState(false);
  const [editingVoucher, setEditingVoucher] = useState(null);
  const [voucherFormBusy, setVoucherFormBusy] = useState(false);
  const [voucherFormError, setVoucherFormError] = useState('');
  const [confirmDeleteVoucher, setConfirmDeleteVoucher] = useState(null);
  const [deleteVoucherBusy, setDeleteVoucherBusy] = useState(false);

  const [ruleDialogOpen, setRuleDialogOpen] = useState(false);
  const [editingRule, setEditingRule] = useState(null);
  const [ruleFormBusy, setRuleFormBusy] = useState(false);
  const [ruleFormError, setRuleFormError] = useState('');
  const [confirmDeleteRule, setConfirmDeleteRule] = useState(null);
  const [deleteRuleBusy, setDeleteRuleBusy] = useState(false);

  const [toggleBusyKey, setToggleBusyKey] = useState('');

  const loadData = useCallback(async ({ silent = false } = {}) => {
    if (silent) setRefreshing(true);
    try {
      const [vRes, rRes] = await Promise.all([
        api.get('/admin/vouchers'),
        api.get('/admin/pricing-rules'),
      ]);
      setVouchers(vRes.data.vouchers || []);
      setRules(rRes.data.pricing_rules || rRes.data.rules || []);
    } catch (err) {
      toast.error(
        err.response?.data?.message || 'Không thể tải dữ liệu khuyến mãi & giá.'
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [vRes, rRes] = await Promise.all([
          api.get('/admin/vouchers'),
          api.get('/admin/pricing-rules'),
        ]);
        if (!cancelled) {
          setVouchers(vRes.data.vouchers || []);
          setRules(rRes.data.pricing_rules || rRes.data.rules || []);
        }
      } catch (err) {
        if (!cancelled) {
          toast.error(
            err.response?.data?.message ||
              'Không thể tải dữ liệu khuyến mãi & giá.'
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

  const roomTypeNameMap = new Map(roomTypes.map((rt) => [Number(rt.id), rt.name]));

  // Voucher handlers
  const handleVoucherSubmit = async (payload) => {
    setVoucherFormBusy(true);
    setVoucherFormError('');
    try {
      const res = editingVoucher
        ? await api.put(`/admin/vouchers/${editingVoucher.id}`, payload)
        : await api.post('/admin/vouchers', payload);
      setVoucherDialogOpen(false);
      toast.success(res.data?.message || 'Đã lưu mã giảm giá.');
      await loadData({ silent: true });
    } catch (err) {
      setVoucherFormError(
        err.response?.data?.message || 'Không thể lưu mã giảm giá.'
      );
    } finally {
      setVoucherFormBusy(false);
    }
  };

  const handleToggleVoucher = async (v) => {
    const key = `v-${v.id}`;
    setToggleBusyKey(key);
    try {
      const nextActive = Number(v.is_active) === 1 ? 0 : 1;
      await api.put(`/admin/vouchers/${v.id}`, {
        code: v.code,
        description: v.description || null,
        discount_type: v.discount_type,
        discount_value: v.discount_value,
        min_order_amount: v.min_order_amount ?? 0,
        max_discount_amount: v.max_discount_amount ?? null,
        max_uses: v.max_uses ?? null,
        max_uses_per_user: v.max_uses_per_user ?? null,
        valid_from: v.valid_from ? String(v.valid_from).slice(0, 10) : null,
        valid_to: v.valid_to ? String(v.valid_to).slice(0, 10) : null,
        is_active: nextActive,
      });
      toast.success(
        nextActive
          ? `Đã bật mã ${v.code}.`
          : `Đã tạm ngừng mã ${v.code}.`
      );
      await loadData({ silent: true });
    } catch (err) {
      toast.error(
        err.response?.data?.message || 'Không thể đổi trạng thái mã giảm giá.'
      );
    } finally {
      setToggleBusyKey('');
    }
  };

  const handleConfirmDeleteVoucher = async () => {
    if (!confirmDeleteVoucher) return;
    setDeleteVoucherBusy(true);
    try {
      const res = await api.delete(`/admin/vouchers/${confirmDeleteVoucher.id}`);
      setConfirmDeleteVoucher(null);
      toast.success(res.data?.message || 'Đã xóa mã giảm giá.');
      await loadData({ silent: true });
    } catch (err) {
      setConfirmDeleteVoucher(null);
      toast.error(
        err.response?.data?.message || 'Không thể xóa mã giảm giá.'
      );
    } finally {
      setDeleteVoucherBusy(false);
    }
  };

  // Pricing rule handlers
  const handleRuleSubmit = async (payload) => {
    setRuleFormBusy(true);
    setRuleFormError('');
    try {
      const res = editingRule
        ? await api.put(`/admin/pricing-rules/${editingRule.id}`, payload)
        : await api.post('/admin/pricing-rules', payload);
      setRuleDialogOpen(false);
      toast.success(res.data?.message || 'Đã lưu quy tắc giá.');
      await loadData({ silent: true });
    } catch (err) {
      setRuleFormError(
        err.response?.data?.message || 'Không thể lưu quy tắc giá.'
      );
    } finally {
      setRuleFormBusy(false);
    }
  };

  const handleToggleRule = async (r) => {
    const key = `r-${r.id}`;
    setToggleBusyKey(key);
    try {
      const nextActive = Number(r.is_active) === 1 ? 0 : 1;
      await api.put(`/admin/pricing-rules/${r.id}`, {
        name: r.name,
        room_type_id: r.room_type_id ?? null,
        rule_type: r.rule_type,
        adjustment_type: r.adjustment_type,
        adjustment_value: r.adjustment_value,
        start_date: r.start_date ? String(r.start_date).slice(0, 10) : null,
        end_date: r.end_date ? String(r.end_date).slice(0, 10) : null,
        is_active: nextActive,
      });
      toast.success(
        nextActive
          ? `Đã bật quy tắc "${r.name}".`
          : `Đã tạm ngừng quy tắc "${r.name}".`
      );
      await loadData({ silent: true });
    } catch (err) {
      toast.error(
        err.response?.data?.message || 'Không thể đổi trạng thái quy tắc giá.'
      );
    } finally {
      setToggleBusyKey('');
    }
  };

  const handleConfirmDeleteRule = async () => {
    if (!confirmDeleteRule) return;
    setDeleteRuleBusy(true);
    try {
      const res = await api.delete(`/admin/pricing-rules/${confirmDeleteRule.id}`);
      setConfirmDeleteRule(null);
      toast.success(res.data?.message || 'Đã xóa quy tắc giá.');
      await loadData({ silent: true });
    } catch (err) {
      setConfirmDeleteRule(null);
      toast.error(
        err.response?.data?.message || 'Không thể xóa quy tắc giá.'
      );
    } finally {
      setDeleteRuleBusy(false);
    }
  };

  return (
    <section className="mt-6" aria-labelledby={sectionTitleId}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id={sectionTitleId} className="text-lg font-bold text-[#03121A]">
            Khuyến mãi &amp; Quy tắc giá linh hoạt
          </h2>
          <p className="text-sm text-[#687176]">
            Quản lý mã giảm giá (voucher) và phụ thu/ưu đãi theo cuối tuần hoặc mùa cao điểm
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={refreshing || loading}
            onClick={() => loadData({ silent: true })}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-white px-3.5 py-2 text-xs font-semibold text-[#03121A] transition hover:bg-[#ECF8FF] hover:text-[#007CE8] disabled:opacity-60"
          >
            <RefreshCw
              className={`h-4 w-4 ${refreshing ? 'animate-spin text-[#0194F3]' : ''}`}
              aria-hidden="true"
            />
            <span>Làm mới</span>
          </button>

          {subTab === 'vouchers' ? (
            <button
              type="button"
              onClick={() => {
                setEditingVoucher(null);
                setVoucherFormError('');
                setVoucherDialogOpen(true);
              }}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#FF5E1F] px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-[#E04F16]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Thêm mã giảm giá</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setEditingRule(null);
                setRuleFormError('');
                setRuleDialogOpen(true);
              }}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#FF5E1F] px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-[#E04F16]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Thêm quy tắc giá</span>
            </button>
          )}
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="mb-4 inline-flex rounded-xl border border-[#E5E7EB] bg-white p-1 shadow-xs">
        <button
          type="button"
          aria-pressed={subTab === 'vouchers'}
          onClick={() => setSubTab('vouchers')}
          className={`inline-flex min-h-[38px] items-center gap-2 rounded-lg px-4 py-1.5 text-sm font-semibold transition ${
            subTab === 'vouchers'
              ? 'bg-[#0194F3] text-white'
              : 'text-[#687176] hover:text-[#03121A]'
          }`}
        >
          <Tag className="h-4 w-4" aria-hidden="true" />
          <span>Mã giảm giá ({vouchers.length})</span>
        </button>
        <button
          type="button"
          aria-pressed={subTab === 'pricing_rules'}
          onClick={() => setSubTab('pricing_rules')}
          className={`inline-flex min-h-[38px] items-center gap-2 rounded-lg px-4 py-1.5 text-sm font-semibold transition ${
            subTab === 'pricing_rules'
              ? 'bg-[#0194F3] text-white'
              : 'text-[#687176] hover:text-[#03121A]'
          }`}
        >
          <TrendingUp className="h-4 w-4" aria-hidden="true" />
          <span>Quy tắc giá linh hoạt ({rules.length})</span>
        </button>
      </div>

      {subTab === 'vouchers' ? (
        <div
          tabIndex={0}
          role="region"
          aria-label="Danh sách mã giảm giá"
          className="table-wrapper shadow-sm"
        >
          <table className="responsive-table">
            <thead>
              <tr>
                <th scope="col">Mã</th>
                <th scope="col">Mức giảm</th>
                <th scope="col">Điều kiện</th>
                <th scope="col">Lượt dùng</th>
                <th scope="col">Thời hạn</th>
                <th scope="col">Trạng thái</th>
                <th scope="col">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {loading && vouchers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-[#687176]">
                    Đang tải danh sách mã giảm giá...
                  </td>
                </tr>
              ) : vouchers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-[#687176]">
                    Chưa có mã giảm giá nào. Nhấn &ldquo;Thêm mã giảm giá&rdquo; để tạo mới.
                  </td>
                </tr>
              ) : (
                vouchers.map((v) => {
                  const active = Number(v.is_active) === 1;
                  const busy = toggleBusyKey === `v-${v.id}`;
                  return (
                    <tr key={v.id}>
                      <th scope="row">
                        <div className="text-right sm:text-left">
                          <span className="inline-flex items-center gap-1 rounded-md border border-[#0194F3]/25 bg-[#ECF8FF] px-2.5 py-0.5 text-xs font-extrabold tracking-wide text-[#007CE8]">
                            {v.code}
                          </span>
                          {v.description && (
                            <p className="mt-1 max-w-[240px] text-xs font-normal text-[#687176] break-words">
                              {v.description}
                            </p>
                          )}
                        </div>
                      </th>
                      <td
                        data-label="Mức giảm"
                        className="tabular-nums font-bold text-[#FF5E1F] whitespace-nowrap"
                      >
                        {v.discount_type === 'percent'
                          ? `${v.discount_value}%`
                          : formatCurrencyVnd(v.discount_value)}
                        {v.discount_type === 'percent' &&
                          v.max_discount_amount != null && (
                            <p className="text-[11px] font-medium text-[#687176]">
                              Tối đa {formatCurrencyVnd(v.max_discount_amount)}
                            </p>
                          )}
                      </td>
                      <td data-label="Điều kiện" className="tabular-nums text-xs text-[#687176]">
                        {Number(v.min_order_amount || 0) > 0
                          ? `Đơn từ ${formatCurrencyVnd(v.min_order_amount)}`
                          : 'Không yêu cầu'}
                      </td>
                      <td data-label="Lượt dùng" className="tabular-nums text-xs font-semibold text-[#03121A]">
                        {v.used_count ?? 0} / {v.max_uses ?? '∞'}
                        {v.max_uses_per_user != null && (
                          <p className="text-[11px] font-normal text-[#687176]">
                            Tối đa {v.max_uses_per_user}/tài khoản
                          </p>
                        )}
                      </td>
                      <td data-label="Thời hạn" className="tabular-nums text-xs text-[#687176] whitespace-nowrap">
                        {v.valid_from || v.valid_to ? (
                          <span>
                            {v.valid_from ? formatDateVi(v.valid_from) : '…'} →{' '}
                            {v.valid_to ? formatDateVi(v.valid_to) : '…'}
                          </span>
                        ) : (
                          <span>Không giới hạn</span>
                        )}
                      </td>
                      <td data-label="Trạng thái">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleToggleVoucher(v)}
                          aria-label={
                            active
                              ? `Tạm ngừng mã ${v.code}`
                              : `Kích hoạt mã ${v.code}`
                          }
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold transition disabled:opacity-50 ${
                            active
                              ? 'border-emerald-200 bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                              : 'border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          {active ? (
                            <ToggleRight className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <ToggleLeft className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>{active ? 'Đang bật' : 'Đã tắt'}</span>
                        </button>
                      </td>
                      <td data-label="Thao tác">
                        <div className="flex flex-wrap justify-end gap-1.5 sm:justify-start">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingVoucher(v);
                              setVoucherFormError('');
                              setVoucherDialogOpen(true);
                            }}
                            aria-label={`Chỉnh sửa mã ${v.code}`}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#03121A] transition hover:border-[#0194F3]/40 hover:bg-[#ECF8FF] hover:text-[#007CE8]"
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Sửa</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteVoucher(v)}
                            aria-label={`Xóa mã ${v.code}`}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Xóa</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div
          tabIndex={0}
          role="region"
          aria-label="Danh sách quy tắc giá linh hoạt"
          className="table-wrapper shadow-sm"
        >
          <table className="responsive-table">
            <thead>
              <tr>
                <th scope="col">Tên quy tắc</th>
                <th scope="col">Loại phòng</th>
                <th scope="col">Điều kiện</th>
                <th scope="col">Điều chỉnh</th>
                <th scope="col">Trạng thái</th>
                <th scope="col">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {loading && rules.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-[#687176]">
                    Đang tải danh sách quy tắc giá...
                  </td>
                </tr>
              ) : rules.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-[#687176]">
                    Chưa có quy tắc giá linh hoạt nào. Nhấn &ldquo;Thêm quy tắc giá&rdquo; để tạo mới.
                  </td>
                </tr>
              ) : (
                rules.map((r) => {
                  const active = Number(r.is_active) === 1;
                  const busy = toggleBusyKey === `r-${r.id}`;
                  const adjVal = Number(r.adjustment_value || 0);
                  const isPositive = adjVal >= 0;
                  const rtName = r.room_type_id
                    ? r.room_type_name ||
                      roomTypeNameMap.get(Number(r.room_type_id)) ||
                      `Loại #${r.room_type_id}`
                    : 'Tất cả loại phòng';

                  return (
                    <tr key={r.id}>
                      <th scope="row">{r.name}</th>
                      <td data-label="Loại phòng">
                        <span className="rounded-md bg-[#ECF8FF] px-2.5 py-0.5 text-xs font-semibold text-[#007CE8]">
                          {rtName}
                        </span>
                      </td>
                      <td data-label="Điều kiện" className="text-xs text-[#03121A]">
                        {r.rule_type === 'weekend' ? (
                          <span className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-700">
                            <CalendarRange className="h-3.5 w-3.5" aria-hidden="true" />
                            Cuối tuần (T6–T7)
                          </span>
                        ) : (
                          <span className="tabular-nums font-medium">
                            {formatDateVi(r.start_date)} → {formatDateVi(r.end_date)}
                          </span>
                        )}
                      </td>
                      <td
                        data-label="Điều chỉnh"
                        className={`tabular-nums font-bold whitespace-nowrap ${
                          isPositive ? 'text-[#FF5E1F]' : 'text-emerald-700'
                        }`}
                      >
                        {isPositive ? '+' : ''}
                        {r.adjustment_type === 'percent'
                          ? `${adjVal}%`
                          : formatCurrencyVnd(adjVal)}
                      </td>
                      <td data-label="Trạng thái">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleToggleRule(r)}
                          aria-label={
                            active
                              ? `Tạm ngừng quy tắc ${r.name}`
                              : `Kích hoạt quy tắc ${r.name}`
                          }
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold transition disabled:opacity-50 ${
                            active
                              ? 'border-emerald-200 bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                              : 'border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          {active ? (
                            <ToggleRight className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <ToggleLeft className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>{active ? 'Đang bật' : 'Đã tắt'}</span>
                        </button>
                      </td>
                      <td data-label="Thao tác">
                        <div className="flex flex-wrap justify-end gap-1.5 sm:justify-start">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingRule(r);
                              setRuleFormError('');
                              setRuleDialogOpen(true);
                            }}
                            aria-label={`Chỉnh sửa quy tắc ${r.name}`}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#03121A] transition hover:border-[#0194F3]/40 hover:bg-[#ECF8FF] hover:text-[#007CE8]"
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Sửa</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteRule(r)}
                            aria-label={`Xóa quy tắc ${r.name}`}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Xóa</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      <VoucherFormDialog
        key={`voucher-${editingVoucher?.id ?? 'new'}-${voucherDialogOpen ? 'open' : 'closed'}`}
        open={voucherDialogOpen}
        editingVoucher={editingVoucher}
        busy={voucherFormBusy}
        errorMsg={voucherFormError}
        onSubmit={handleVoucherSubmit}
        onClose={() => setVoucherDialogOpen(false)}
      />

      <PricingRuleFormDialog
        key={`rule-${editingRule?.id ?? 'new'}-${ruleDialogOpen ? 'open' : 'closed'}`}
        open={ruleDialogOpen}
        editingRule={editingRule}
        roomTypes={roomTypes}
        busy={ruleFormBusy}
        errorMsg={ruleFormError}
        onSubmit={handleRuleSubmit}
        onClose={() => setRuleDialogOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(confirmDeleteVoucher)}
        title="Xác nhận xóa mã giảm giá"
        message={
          confirmDeleteVoucher
            ? `Bạn có chắc chắn muốn xóa mã giảm giá "${confirmDeleteVoucher.code}"? Các đơn đã áp dụng trước đó vẫn giữ nguyên thông tin giảm giá.`
            : ''
        }
        confirmLabel="Xóa mã"
        cancelLabel="Hủy"
        danger
        busy={deleteVoucherBusy}
        onConfirm={handleConfirmDeleteVoucher}
        onClose={() => setConfirmDeleteVoucher(null)}
      />

      <ConfirmDialog
        open={Boolean(confirmDeleteRule)}
        title="Xác nhận xóa quy tắc giá"
        message={
          confirmDeleteRule
            ? `Bạn có chắc chắn muốn xóa quy tắc "${confirmDeleteRule.name}"?`
            : ''
        }
        confirmLabel="Xóa quy tắc"
        cancelLabel="Hủy"
        danger
        busy={deleteRuleBusy}
        onConfirm={handleConfirmDeleteRule}
        onClose={() => setConfirmDeleteRule(null)}
      />
    </section>
  );
}
