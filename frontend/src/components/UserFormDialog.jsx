import { useEffect, useId, useRef, useState } from 'react';
import { Eye, EyeOff, X } from 'lucide-react';
import { attachDialogLightDismissFallback } from '../utils/polyfills';
import { useFormAriaSync } from '../utils/formValidation';

export default function UserFormDialog({
  open,
  busy = false,
  errorMsg = '',
  onSubmit,
  onClose,
}) {
  const dialogRef = useRef(null);
  const formRef = useRef(null);
  const titleId = useId();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('staff');
  const [showPassword, setShowPassword] = useState(false);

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

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!formRef.current?.reportValidity()) {
      const firstInvalid = formRef.current?.querySelector(':invalid');
      firstInvalid?.focus();
      return;
    }

    onSubmit({
      full_name: fullName.trim(),
      email: email.trim(),
      phone: phone.trim(),
      password,
      role,
    });
  };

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
            Thêm tài khoản nhân viên / người dùng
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
            <label htmlFor="user-full-name" className="text-sm font-semibold text-[#03121A]">
              Họ và tên <span aria-hidden="true" className="text-rose-600">*</span>
            </label>
            <input
              id="user-full-name"
              name="full_name"
              type="text"
              autoFocus
              required
              autoComplete="name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              data-error="user-name-error"
              className="form-control"
            />
            <div id="user-name-error" className="form-error-msg">
              <span role="img" aria-label="Lỗi">!</span> Vui lòng nhập họ và tên.
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="form-field">
              <label htmlFor="user-email" className="text-sm font-semibold text-[#03121A]">
                Email <span aria-hidden="true" className="text-rose-600">*</span>
              </label>
              <input
                id="user-email"
                name="email"
                type="email"
                required
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                data-error="user-email-error"
                className="form-control"
              />
              <div id="user-email-error" className="form-error-msg">
                <span role="img" aria-label="Lỗi">!</span> Email không hợp lệ.
              </div>
            </div>

            <div className="form-field">
              <label htmlFor="user-phone" className="text-sm font-semibold text-[#03121A]">
                Số điện thoại
              </label>
              <input
                id="user-phone"
                name="phone"
                type="tel"
                inputMode="tel"
                autoComplete="off"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="form-control"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="form-field">
              <div className="flex items-center justify-between">
                <label htmlFor="user-password" className="text-sm font-semibold text-[#03121A]">
                  Mật khẩu <span aria-hidden="true" className="text-rose-600">*</span>
                </label>
                <button
                  type="button"
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((p) => !p)}
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-semibold text-[#0194F3] hover:bg-[#ECF8FF]"
                >
                  {showPassword ? (
                    <>
                      <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Ẩn</span>
                    </>
                  ) : (
                    <>
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Hiện</span>
                    </>
                  )}
                </button>
              </div>
              <input
                id="user-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={8}
                maxLength={128}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                data-error="user-password-error"
                className="form-control"
              />
              <div id="user-password-error" className="form-error-msg">
                <span role="img" aria-label="Lỗi">!</span> Tối thiểu 8 ký tự.
              </div>
            </div>

            <div className="form-field">
              <label htmlFor="user-role" className="text-sm font-semibold text-[#03121A]">
                Vai trò <span aria-hidden="true" className="text-rose-600">*</span>
              </label>
              <select
                id="user-role"
                name="role"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="form-control"
              >
                <option value="staff">Lễ tân (staff)</option>
                <option value="admin">Quản trị viên (admin)</option>
                <option value="guest">Khách hàng (guest)</option>
              </select>
            </div>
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
              disabled={busy}
              className="min-h-[42px] rounded-xl bg-[#FF5E1F] px-5 py-2 text-sm font-bold text-white transition hover:bg-[#E04F16] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {busy ? 'Đang tạo...' : 'Tạo tài khoản'}
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}
