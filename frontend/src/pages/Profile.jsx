import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  CalendarDays,
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Mail,
  MailWarning,
  Save,
  Send,
  Trash2,
  User,
} from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/useAuth';
import { UserRoleBadge } from '../components/StatusBadge';
import { formatDateVi } from '../utils/dateUtils';
import { getRequestErrorMessage, useFormAriaSync } from '../utils/formValidation';
import { getImageUrl } from '../utils/image';
import { useDocumentTitle } from '../utils/useDocumentTitle';

const ALLOWED_IMAGE_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
];
const MAX_AVATAR_SIZE = 5 * 1024 * 1024;

const PASSWORD_FIELDS = [
  {
    key: 'currentPassword',
    id: 'profile-current-password',
    label: 'Mật khẩu hiện tại',
    autoComplete: 'current-password',
    hint: 'Nhập mật khẩu bạn đang sử dụng',
    errorId: 'profile-current-password-error',
    errorText: 'Vui lòng nhập mật khẩu hiện tại.',
    enterKeyHint: 'next',
    minLength: undefined,
  },
  {
    key: 'newPassword',
    id: 'profile-new-password',
    label: 'Mật khẩu mới',
    autoComplete: 'new-password',
    hint: 'Tối thiểu 8 ký tự',
    errorId: 'profile-new-password-error',
    errorText: 'Mật khẩu mới phải có ít nhất 8 ký tự.',
    enterKeyHint: 'next',
    minLength: 8,
    maxLength: 128,
  },
  {
    key: 'confirmPassword',
    id: 'profile-confirm-password',
    label: 'Xác nhận mật khẩu mới',
    autoComplete: 'new-password',
    hint: 'Nhập lại chính xác mật khẩu mới',
    errorId: 'profile-confirm-password-error',
    errorText: 'Vui lòng nhập lại mật khẩu mới (ít nhất 8 ký tự).',
    enterKeyHint: 'done',
    minLength: 8,
    maxLength: 128,
  },
];

function ProfileAvatar({ avatarUrl, fullName, fallbackLetter }) {
  const [imgFailed, setImgFailed] = useState(false);

  if (avatarUrl && !imgFailed) {
    return (
      <img
        src={getImageUrl(avatarUrl)}
        alt={`Ảnh đại diện của ${fullName || 'người dùng'}`}
        onError={() => setImgFailed(true)}
        className="mx-auto h-24 w-24 rounded-full border-2 border-[#0194F3]/25 object-cover shadow-xs"
      />
    );
  }

  return (
    <div className="mx-auto flex h-24 w-24 items-center justify-center rounded-full bg-[#ECF8FF] text-3xl font-extrabold text-[#0194F3]">
      {fallbackLetter}
    </div>
  );
}

export default function Profile() {
  useDocumentTitle('Hồ sơ cá nhân — Aurora Hotel');

  const { user, updateUser, updateToken } = useAuth();
  const profileFormRef = useRef(null);
  const passwordFormRef = useRef(null);
  const avatarInputRef = useRef(null);

  const [fullName, setFullName] = useState(user?.full_name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);

  const [passwords, setPasswords] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [visibleMap, setVisibleMap] = useState({
    currentPassword: false,
    newPassword: false,
    confirmPassword: false,
  });
  const [changingPassword, setChangingPassword] = useState(false);
  const [sendingVerify, setSendingVerify] = useState(false);
  const [devVerifyPath, setDevVerifyPath] = useState(null);

  const handleSendVerification = async () => {
    setSendingVerify(true);
    try {
      const res = await api.post('/auth/send-verification');
      if (res.data?.dev_verify_url) {
        try {
          const parsed = new URL(res.data.dev_verify_url, window.location.origin);
          if (parsed.pathname.startsWith('/verify-email')) {
            setDevVerifyPath(`${parsed.pathname}${parsed.search}`);
          }
        } catch {
          // ignore invalid url
        }
      }
      toast.success(
        res.data?.message || 'Đã gửi liên kết xác minh tới email của bạn.'
      );
    } catch (err) {
      toast.error(
        err.response?.data?.message || 'Không thể gửi email xác minh. Vui lòng thử lại.'
      );
    } finally {
      setSendingVerify(false);
    }
  };

  useFormAriaSync(profileFormRef);
  useFormAriaSync(passwordFormRef);

  const avatarLetter =
    user?.full_name?.trim()?.charAt(0)?.toUpperCase() ||
    user?.email?.charAt(0)?.toUpperCase() ||
    'U';

  const handleAvatarChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      toast.error('Chỉ hỗ trợ ảnh định dạng JPG, PNG, WebP hoặc GIF.');
      return;
    }
    if (file.size > MAX_AVATAR_SIZE) {
      toast.error('Dung lượng ảnh tối đa là 5MB.');
      return;
    }

    const formData = new FormData();
    formData.append('image', file);

    setAvatarBusy(true);
    try {
      const uploadRes = await api.post('/upload/avatar', formData, {
        headers: { 'Content-Type': undefined },
      });
      const profileRes = await api.put('/auth/profile', {
        avatar_url: uploadRes.data.image_url,
      });
      updateUser(profileRes.data.user);
      toast.success('Cập nhật ảnh đại diện thành công!');
    } catch (err) {
      toast.error(
        getRequestErrorMessage(err, 'Không thể tải ảnh đại diện lên. Vui lòng thử lại.')
      );
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setAvatarBusy(true);
    try {
      const res = await api.put('/auth/profile', { avatar_url: null });
      updateUser(res.data.user);
      toast.success('Đã xóa ảnh đại diện.');
    } catch (err) {
      toast.error(getRequestErrorMessage(err, 'Không thể xóa ảnh đại diện.'));
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleProfileSubmit = async (e) => {
    e.preventDefault();
    if (!profileFormRef.current?.reportValidity()) {
      profileFormRef.current?.querySelector(':invalid')?.focus();
      return;
    }

    setSavingProfile(true);
    try {
      const res = await api.put('/auth/profile', {
        full_name: fullName.trim(),
        phone: phone.trim(),
      });
      updateUser(res.data.user);
      toast.success(res.data.message || 'Cập nhật thông tin thành công');
    } catch (err) {
      toast.error(
        getRequestErrorMessage(err, 'Không thể cập nhật thông tin cá nhân.')
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    if (!passwordFormRef.current?.reportValidity()) {
      passwordFormRef.current?.querySelector(':invalid')?.focus();
      return;
    }

    if (passwords.newPassword !== passwords.confirmPassword) {
      toast.error('Mật khẩu xác nhận không khớp với mật khẩu mới.');
      document.getElementById('profile-confirm-password')?.focus();
      return;
    }

    setChangingPassword(true);
    try {
      const res = await api.put('/auth/change-password', {
        currentPassword: passwords.currentPassword,
        newPassword: passwords.newPassword,
      });
      if (res.data?.token) {
        updateToken(res.data.token);
      }
      setPasswords({
        currentPassword: '',
        newPassword: '',
        confirmPassword: '',
      });
      passwordFormRef.current?.reset();
      toast.success(res.data.message || 'Đổi mật khẩu thành công');
    } catch (err) {
      toast.error(getRequestErrorMessage(err, 'Không thể đổi mật khẩu.'));
    } finally {
      setChangingPassword(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <div>
        <h1 className="text-2xl font-extrabold text-[#03121A] sm:text-3xl">
          Hồ sơ cá nhân
        </h1>
        <p className="mt-1 text-sm text-[#687176]">
          Quản lý thông tin tài khoản, ảnh đại diện và bảo mật mật khẩu đăng nhập
        </p>
      </div>

      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Cột trái: Thẻ tổng quan tài khoản */}
        <aside className="lg:col-span-4">
          <div className="rounded-xl border border-[#E5E7EB] bg-white p-6 text-center shadow-sm">
            <ProfileAvatar
              key={user?.avatar_url || 'default'}
              avatarUrl={user?.avatar_url}
              fullName={user?.full_name}
              fallbackLetter={avatarLetter}
            />

            <input
              ref={avatarInputRef}
              type="file"
              accept="image/*"
              hidden
              onChange={handleAvatarChange}
            />

            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                disabled={avatarBusy}
                onClick={() => avatarInputRef.current?.click()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#0194F3]/35 bg-[#ECF8FF] px-3 py-1.5 text-xs font-semibold text-[#007CE8] transition hover:bg-[#0194F3]/15 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{avatarBusy ? 'Đang xử lý...' : 'Đổi ảnh đại diện'}</span>
              </button>

              {user?.avatar_url && (
                <button
                  type="button"
                  disabled={avatarBusy}
                  onClick={handleRemoveAvatar}
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Xóa ảnh</span>
                </button>
              )}
            </div>

            <h2 className="mt-4 text-lg font-bold text-[#03121A]">
              {user?.full_name}
            </h2>
            <p className="mt-1 flex items-center justify-center gap-1.5 text-sm text-[#687176] break-all">
              <Mail className="h-4 w-4 shrink-0 text-[#0194F3]" aria-hidden="true" />
              <span>{user?.email}</span>
            </p>

            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <UserRoleBadge role={user?.role} />
              {user?.email_verified ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Đã xác minh email</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                  <MailWarning className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Chưa xác minh email</span>
                </span>
              )}
              {user?.google_linked && (
                <span className="inline-flex items-center gap-1 rounded-full border border-[#0194F3]/25 bg-[#ECF8FF] px-2.5 py-0.5 text-xs font-semibold text-[#007CE8]">
                  <svg className="h-3.5 w-3.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                    />
                  </svg>
                  <span>Đã liên kết Google</span>
                </span>
              )}
            </div>

            {!user?.email_verified && (
              <div className="mt-3 flex flex-col items-center gap-1.5">
                <button
                  type="button"
                  disabled={sendingVerify}
                  onClick={handleSendVerification}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-900 transition hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{sendingVerify ? 'Đang gửi...' : 'Gửi email xác minh'}</span>
                </button>
                {devVerifyPath && (
                  <Link
                    to={devVerifyPath}
                    className="text-xs font-semibold text-[#0194F3] hover:underline"
                  >
                    Mở link xác minh (Dev preview)
                  </Link>
                )}
              </div>
            )}

            <div className="mt-6 border-t border-[#E5E7EB] pt-4 text-xs text-[#687176]">
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="h-4 w-4 text-[#0194F3]" aria-hidden="true" />
                Ngày tham gia: <strong className="text-[#03121A]">{formatDateVi(user?.created_at)}</strong>
              </span>
            </div>
          </div>
        </aside>

        {/* Cột phải: 2 thẻ form tách biệt */}
        <div className="space-y-6 lg:col-span-8">
          {/* Thẻ 1: Thông tin cá nhân */}
          <section className="rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-sm">
            <div className="flex items-center gap-2.5 border-b border-[#E5E7EB] pb-4">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#ECF8FF] text-[#0194F3]">
                <User className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-lg font-bold text-[#03121A]">
                  Thông tin cá nhân
                </h2>
                <p className="text-xs text-[#687176]">
                  Cập nhật họ tên hiển thị và số điện thoại liên hệ
                </p>
              </div>
            </div>

            <form
              ref={profileFormRef}
              onSubmit={handleProfileSubmit}
              noValidate
              className="mt-5 space-y-4"
            >
              <div className="form-field">
                <label htmlFor="profile-email" className="text-sm font-semibold text-[#03121A]">
                  Email đăng nhập
                </label>
                <span id="profile-email-hint" className="form-hint">
                  Email dùng để định danh tài khoản và không thể thay đổi
                </span>
                <input
                  id="profile-email"
                  name="email"
                  type="email"
                  value={user?.email || ''}
                  disabled
                  readOnly
                  aria-describedby="profile-email-hint"
                  className="form-control cursor-not-allowed bg-[#F7F9FA] text-[#687176]"
                />
              </div>

              <div className="form-field">
                <label htmlFor="profile-full-name" className="text-sm font-semibold text-[#03121A]">
                  Họ và tên <span aria-hidden="true" className="text-rose-600">*</span>
                </label>
                <input
                  id="profile-full-name"
                  name="full_name"
                  type="text"
                  required
                  autoComplete="name"
                  enterKeyHint="next"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  data-error="profile-name-error"
                  className="form-control"
                />
                <div id="profile-name-error" className="form-error-msg">
                  <span role="img" aria-label="Lỗi">!</span> Họ và tên không được để trống.
                </div>
              </div>

              <div className="form-field">
                <label htmlFor="profile-phone" className="text-sm font-semibold text-[#03121A]">
                  Số điện thoại
                </label>
                <span id="profile-phone-hint" className="form-hint">
                  Tùy chọn — gồm 9–11 chữ số (ví dụ: 0901234567)
                </span>
                <input
                  id="profile-phone"
                  name="phone"
                  type="tel"
                  inputMode="numeric"
                  pattern="\d{9,11}"
                  autoComplete="tel"
                  enterKeyHint="done"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  aria-describedby="profile-phone-hint"
                  data-error="profile-phone-error"
                  className="form-control"
                />
                <div id="profile-phone-error" className="form-error-msg">
                  <span role="img" aria-label="Lỗi">!</span> Số điện thoại phải gồm 9–11 chữ số.
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#0194F3] px-5 py-2.5 text-sm font-bold text-white transition hover:bg-[#007CE8] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Save className="h-4 w-4" aria-hidden="true" />
                  <span>{savingProfile ? 'Đang lưu...' : 'Lưu thay đổi'}</span>
                </button>
              </div>
            </form>
          </section>

          {/* Thẻ 2: Đổi mật khẩu */}
          <section className="rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-sm">
            <div className="flex items-center gap-2.5 border-b border-[#E5E7EB] pb-4">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#FF5E1F]/10 text-[#FF5E1F]">
                <KeyRound className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-lg font-bold text-[#03121A]">Đổi mật khẩu</h2>
                <p className="text-xs text-[#687176]">
                  Sử dụng mật khẩu mạnh để bảo vệ tài khoản của bạn
                </p>
              </div>
            </div>

            <form
              ref={passwordFormRef}
              onSubmit={handlePasswordSubmit}
              noValidate
              className="mt-5 space-y-4"
            >
              {PASSWORD_FIELDS.map((field) => {
                const isVisible = visibleMap[field.key];
                const hintId = `${field.id}-hint`;
                return (
                  <div key={field.key} className="form-field">
                    <div className="flex items-center justify-between">
                      <label htmlFor={field.id} className="text-sm font-semibold text-[#03121A]">
                        {field.label} <span aria-hidden="true" className="text-rose-600">*</span>
                      </label>
                      <button
                        type="button"
                        aria-pressed={isVisible}
                        onClick={() =>
                          setVisibleMap((prev) => ({
                            ...prev,
                            [field.key]: !prev[field.key],
                          }))
                        }
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-[#0194F3] transition hover:bg-[#ECF8FF]"
                      >
                        {isVisible ? (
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
                    <span id={hintId} className="form-hint">
                      {field.hint}
                    </span>
                    <input
                      id={field.id}
                      name={field.key}
                      type={isVisible ? 'text' : 'password'}
                      required
                      minLength={field.minLength}
                      autoComplete={field.autoComplete}
                      enterKeyHint={field.enterKeyHint}
                      value={passwords[field.key]}
                      onChange={(e) =>
                        setPasswords((prev) => ({
                          ...prev,
                          [field.key]: e.target.value,
                        }))
                      }
                      aria-describedby={hintId}
                      data-error={field.errorId}
                      className="form-control"
                    />
                    <div id={field.errorId} className="form-error-msg">
                      <span role="img" aria-label="Lỗi">!</span> {field.errorText}
                    </div>
                  </div>
                );
              })}

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={changingPassword}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#FF5E1F] px-5 py-2.5 text-sm font-bold text-white transition hover:bg-[#E04F16] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <KeyRound className="h-4 w-4" aria-hidden="true" />
                  <span>{changingPassword ? 'Đang cập nhật...' : 'Đổi mật khẩu'}</span>
                </button>
              </div>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
}
