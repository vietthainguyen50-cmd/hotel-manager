import {
  BadgeCheck,
  Ban,
  Brush,
  CheckCircle2,
  Clock,
  CreditCard,
  DoorClosed,
  KeyRound,
  Lock,
  RotateCcw,
  SearchCheck,
  ShieldCheck,
  Sparkles,
  User,
  UserX,
  Wallet,
  Wrench,
} from 'lucide-react';

const BOOKING_STATUS_MAP = {
  pending: {
    label: 'Chờ duyệt',
    classes: 'bg-amber-100 text-amber-800 border-amber-200',
    Icon: Clock,
  },
  confirmed: {
    label: 'Đã xác nhận',
    classes: 'bg-sky-100 text-sky-800 border-sky-200',
    Icon: CheckCircle2,
  },
  checked_in: {
    label: 'Đang ở',
    classes: 'bg-indigo-100 text-indigo-800 border-indigo-200',
    Icon: KeyRound,
  },
  completed: {
    label: 'Hoàn thành',
    classes: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    Icon: Sparkles,
  },
  cancelled: {
    label: 'Đã hủy',
    classes: 'bg-rose-100 text-rose-800 border-rose-200',
    Icon: Ban,
  },
  no_show: {
    label: 'Không đến',
    classes: 'bg-slate-100 text-slate-700 border-slate-200',
    Icon: UserX,
  },
};

const ROOM_STATUS_MAP = {
  available: {
    label: 'Phòng trống',
    classes: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    Icon: CheckCircle2,
  },
  occupied: {
    label: 'Đang có khách',
    classes: 'bg-amber-100 text-amber-800 border-amber-200',
    Icon: DoorClosed,
  },
  maintenance: {
    label: 'Đang bảo trì',
    classes: 'bg-slate-100 text-slate-700 border-slate-200',
    Icon: Wrench,
  },
};

const PAYMENT_STATUS_MAP = {
  paid: {
    label: 'Đã thanh toán',
    classes: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    Icon: CheckCircle2,
  },
  partial: {
    label: 'Đã đặt cọc',
    classes: 'bg-amber-100 text-amber-800 border-amber-200',
    Icon: Wallet,
  },
  unpaid: {
    label: 'Chưa thanh toán',
    classes: 'bg-slate-100 text-slate-700 border-slate-200',
    Icon: CreditCard,
  },
  refunded: {
    label: 'Đã hoàn tiền',
    classes: 'bg-purple-100 text-purple-800 border-purple-200',
    Icon: RotateCcw,
  },
};

export function BookingStatusBadge({ status }) {
  const cfg = BOOKING_STATUS_MAP[status] || {
    label: status,
    classes: 'bg-slate-100 text-slate-700 border-slate-200',
    Icon: Clock,
  };
  const Icon = cfg.Icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${cfg.classes}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{cfg.label}</span>
    </span>
  );
}

export function RoomStatusBadge({ status }) {
  const cfg = ROOM_STATUS_MAP[status] || {
    label: status,
    classes: 'bg-slate-100 text-slate-700 border-slate-200',
    Icon: CheckCircle2,
  };
  const Icon = cfg.Icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${cfg.classes}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{cfg.label}</span>
    </span>
  );
}

export function PaymentStatusBadge({ status }) {
  const cfg = PAYMENT_STATUS_MAP[status] || PAYMENT_STATUS_MAP.unpaid;
  const Icon = cfg.Icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${cfg.classes}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{cfg.label}</span>
    </span>
  );
}

const USER_ROLE_MAP = {
  admin: {
    label: 'Quản trị viên',
    classes: 'bg-purple-100 text-purple-800 border-purple-200',
    Icon: ShieldCheck,
  },
  staff: {
    label: 'Lễ tân',
    classes: 'bg-[#ECF8FF] text-[#0194F3] border-[#0194F3]/25',
    Icon: BadgeCheck,
  },
  guest: {
    label: 'Khách hàng',
    classes: 'bg-slate-100 text-slate-700 border-slate-200',
    Icon: User,
  },
};

export function UserRoleBadge({ role }) {
  const cfg = USER_ROLE_MAP[role] || USER_ROLE_MAP.guest;
  const Icon = cfg.Icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${cfg.classes}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{cfg.label}</span>
    </span>
  );
}

export function UserAccountStatusBadge({ isActive }) {
  const active = Number(isActive) === 1 || isActive === true;
  const Icon = active ? CheckCircle2 : Lock;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${
        active
          ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
          : 'bg-rose-100 text-rose-800 border-rose-200'
      }`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{active ? 'Hoạt động' : 'Đã khóa'}</span>
    </span>
  );
}

const HOUSEKEEPING_STATUS_MAP = {
  clean: {
    label: 'Sạch sẽ',
    classes: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    Icon: Sparkles,
  },
  dirty: {
    label: 'Cần dọn',
    classes: 'bg-rose-100 text-rose-800 border-rose-200',
    Icon: Brush,
  },
  inspecting: {
    label: 'Đang kiểm tra',
    classes: 'bg-sky-100 text-sky-800 border-sky-200',
    Icon: SearchCheck,
  },
};

export function HousekeepingStatusBadge({ status }) {
  const key = status || 'clean';
  const cfg = HOUSEKEEPING_STATUS_MAP[key] || {
    label: key,
    classes: 'bg-slate-100 text-slate-700 border-slate-200',
    Icon: Clock,
  };
  const Icon = cfg.Icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${cfg.classes}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{cfg.label}</span>
    </span>
  );
}
