import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowLeftRight,
  BedDouble,
  Building2,
  CalendarCheck,
  CalendarRange,
  CheckCircle2,
  ClipboardList,
  DollarSign,
  DoorOpen,
  Download,
  KeyRound,
  Layers,
  LayoutDashboard,
  Lock,
  Menu,
  Pencil,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Unlock,
  User,
  UserPlus,
  UserX,
  Users,
  Wallet,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Pie,
  PieChart,
  ResponsiveContainer,
  Sector,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import {
  BookingStatusBadge,
  PaymentStatusBadge,
  RoomStatusBadge,
  UserAccountStatusBadge,
  UserRoleBadge,
  getPaymentMethodLabel,
} from '../components/StatusBadge';
import ConfirmDialog from '../components/ConfirmDialog';
import RoomFormDialog from '../components/RoomFormDialog';
import RoomTypeFormDialog from '../components/RoomTypeFormDialog';
import UserFormDialog from '../components/UserFormDialog';
import InvoiceModal from '../components/InvoiceModal';
import BookingChargesDialog from '../components/BookingChargesDialog';
import BookingModifyDialog from '../components/BookingModifyDialog';
import BookingPaymentDialog from '../components/BookingPaymentDialog';
import WalkInBookingDialog from '../components/WalkInBookingDialog';
import RoomTimelineView from '../components/RoomTimelineView';
import {
  addDaysIso,
  formatCurrencyVnd,
  formatDateVi,
  getTodayIso,
} from '../utils/dateUtils';
import { DEFAULT_ROOM_IMAGE, getImageUrl } from '../utils/image';
import { attachDialogLightDismissFallback } from '../utils/polyfills';
import { useDocumentTitle } from '../utils/useDocumentTitle';

const BOOKING_FILTERS = [
  { key: 'all', label: 'Tất cả' },
  { key: 'pending', label: 'Chờ duyệt' },
  { key: 'confirmed', label: 'Đã xác nhận' },
  { key: 'checked_in', label: 'Đang ở' },
  { key: 'completed', label: 'Hoàn thành' },
  { key: 'cancelled', label: 'Đã hủy' },
  { key: 'no_show', label: 'Không đến' },
];

const STATUS_CHART_COLORS = {
  pending: '#D97706',
  confirmed: '#0194F3',
  checked_in: '#4F46E5',
  completed: '#059669',
  cancelled: '#E11D48',
  no_show: '#64748B',
};

function formatCompactVnd(value) {
  const num = Number(value || 0);
  if (num >= 1_000_000) {
    return `${(num / 1_000_000).toFixed(1).replace(/\.0$/, '')}tr`;
  }
  if (num >= 1_000) {
    return `${Math.round(num / 1_000)}k`;
  }
  return String(num);
}

function SidebarContent({
  isAdmin,
  currentUser,
  activeView,
  bookingsCount,
  roomsCount,
  roomTypesCount,
  usersCount,
  onSelectView,
  onCloseMobile,
}) {
  const navBtnClass = (active) =>
    `flex min-h-[44px] w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-semibold transition ${
      active
        ? 'bg-[#ECF8FF] text-[#0194F3]'
        : 'text-[#03121A] hover:bg-[#F7F9FA]'
    }`;

  const pillClass = (active) =>
    `tabular-nums rounded-full px-2 py-0.5 text-xs font-bold ${
      active ? 'bg-[#0194F3] text-white' : 'bg-[#F7F9FA] text-[#687176]'
    }`;

  return (
    <div className="flex h-full flex-col justify-between p-4">
      <div>
        <div className="border-b border-[#E5E7EB] pb-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#ECF8FF] text-[#0194F3]">
                <Building2 className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-[#03121A]">
                  {currentUser?.full_name || 'Aurora Hotel'}
                </p>
                <p className="text-xs text-[#687176]">Aurora Hotel</p>
              </div>
            </div>

            {onCloseMobile && (
              <button
                type="button"
                autoFocus
                onClick={onCloseMobile}
                aria-label="Đóng menu quản trị"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#687176] hover:bg-[#ECF8FF] hover:text-[#03121A]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="mt-3 flex items-center justify-between gap-2 rounded-lg bg-[#F7F9FA] px-2.5 py-1.5">
            <span className="text-xs font-medium text-[#687176]">Vai trò</span>
            <UserRoleBadge role={currentUser?.role} />
          </div>
        </div>

        <nav aria-label="Điều hướng quản trị" className="mt-4 space-y-1.5">
          {isAdmin && (
            <button
              type="button"
              aria-current={activeView === 'overview' ? 'page' : undefined}
              onClick={() => {
                onSelectView('overview');
                onCloseMobile?.();
              }}
              className={navBtnClass(activeView === 'overview')}
            >
              <span className="flex items-center gap-2.5">
                <LayoutDashboard className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Tổng quan</span>
              </span>
            </button>
          )}

          <button
            type="button"
            aria-current={activeView === 'bookings' ? 'page' : undefined}
            onClick={() => {
              onSelectView('bookings');
              onCloseMobile?.();
            }}
            className={navBtnClass(activeView === 'bookings')}
          >
            <span className="flex items-center gap-2.5">
              <CalendarCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Quản lý Đơn đặt phòng</span>
            </span>
            <span className={pillClass(activeView === 'bookings')}>
              {bookingsCount}
            </span>
          </button>

          <button
            type="button"
            aria-current={activeView === 'rooms' ? 'page' : undefined}
            onClick={() => {
              onSelectView('rooms');
              onCloseMobile?.();
            }}
            className={navBtnClass(activeView === 'rooms')}
          >
            <span className="flex items-center gap-2.5">
              <BedDouble className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{isAdmin ? 'Quản lý Phòng' : 'Tình trạng phòng'}</span>
            </span>
            <span className={pillClass(activeView === 'rooms')}>
              {roomsCount}
            </span>
          </button>

          <button
            type="button"
            aria-current={activeView === 'timeline' ? 'page' : undefined}
            onClick={() => {
              onSelectView('timeline');
              onCloseMobile?.();
            }}
            className={navBtnClass(activeView === 'timeline')}
          >
            <span className="flex items-center gap-2.5">
              <CalendarRange className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Lịch phòng</span>
            </span>
          </button>

          {isAdmin && (
            <button
              type="button"
              aria-current={activeView === 'room_types' ? 'page' : undefined}
              onClick={() => {
                onSelectView('room_types');
                onCloseMobile?.();
              }}
              className={navBtnClass(activeView === 'room_types')}
            >
              <span className="flex items-center gap-2.5">
                <Layers className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Quản lý Loại phòng</span>
              </span>
              <span className={pillClass(activeView === 'room_types')}>
                {roomTypesCount}
              </span>
            </button>
          )}

          {isAdmin && (
            <button
              type="button"
              aria-current={activeView === 'users' ? 'page' : undefined}
              onClick={() => {
                onSelectView('users');
                onCloseMobile?.();
              }}
              className={navBtnClass(activeView === 'users')}
            >
              <span className="flex items-center gap-2.5">
                <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Quản lý Người dùng</span>
              </span>
              <span className={pillClass(activeView === 'users')}>
                {usersCount}
              </span>
            </button>
          )}

          <div className="space-y-1.5 border-t border-[#E5E7EB] pt-3">
            <Link
              to="/profile"
              onClick={() => onCloseMobile?.()}
              className="flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-3.5 py-2 text-sm font-semibold text-[#03121A] no-underline transition hover:bg-[#ECF8FF] hover:text-[#007CE8]"
            >
              <User className="h-4 w-4 shrink-0 text-[#0194F3]" aria-hidden="true" />
              <span>Hồ sơ cá nhân</span>
            </Link>

            <Link
              to="/"
              onClick={() => onCloseMobile?.()}
              className="flex min-h-[44px] w-full items-center gap-2.5 rounded-xl border border-[#E5E7EB] bg-white px-3.5 py-2.5 text-sm font-semibold text-[#03121A] no-underline transition hover:border-[#0194F3]/40 hover:bg-[#ECF8FF] hover:text-[#007CE8]"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Quay lại trang chủ</span>
            </Link>
          </div>
        </nav>
      </div>
    </div>
  );
}

export default function AdminDashboard() {
  const { user: currentUser, isAdmin } = useAuth();

  useDocumentTitle(
    isAdmin ? 'Quản trị Khách sạn — Aurora Hotel' : 'Quầy Lễ tân — Aurora Hotel'
  );

  const [activeView, setActiveView] = useState(() =>
    isAdmin ? 'overview' : 'bookings'
  );
  const [statusFilter, setStatusFilter] = useState('all');
  const [scheduleFilter, setScheduleFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState('all');
  const [userSearch, setUserSearch] = useState('');
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const [stats, setStats] = useState(null);
  const [kpis, setKpis] = useState(null);
  const [reportFrom, setReportFrom] = useState(() => addDaysIso(getTodayIso(), -29));
  const [reportTo, setReportTo] = useState(() => getTodayIso());
  const [kpiLoading, setKpiLoading] = useState(false);
  const [exportingType, setExportingType] = useState('');
  const [monthlyRevenue, setMonthlyRevenue] = useState([]);
  const [bookingsByStatus, setBookingsByStatus] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [roomTypes, setRoomTypes] = useState([]);
  const [users, setUsers] = useState([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const [actionBusyId, setActionBusyId] = useState(null);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  // Dialog states
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [walkInBusy, setWalkInBusy] = useState(false);
  const [walkInError, setWalkInError] = useState('');
  const [paymentBooking, setPaymentBooking] = useState(null);
  const [confirmNoShowBooking, setConfirmNoShowBooking] = useState(null);
  const [confirmCancelBooking, setConfirmCancelBooking] = useState(null);
  const [confirmCheckInBooking, setConfirmCheckInBooking] = useState(null);
  const [confirmCheckOutBooking, setConfirmCheckOutBooking] = useState(null);
  const [confirmMaintenanceRoom, setConfirmMaintenanceRoom] = useState(null);
  const [invoiceBooking, setInvoiceBooking] = useState(null);
  const [chargesBooking, setChargesBooking] = useState(null);
  const [modifyBookingTarget, setModifyBookingTarget] = useState(null);
  const [modifyBusy, setModifyBusy] = useState(false);
  const [modifyError, setModifyError] = useState('');

  const [roomFormOpen, setRoomFormOpen] = useState(false);
  const [editingRoom, setEditingRoom] = useState(null);
  const [roomFormBusy, setRoomFormBusy] = useState(false);
  const [roomFormError, setRoomFormError] = useState('');
  const [confirmDeleteRoom, setConfirmDeleteRoom] = useState(null);
  const [deleteRoomBusy, setDeleteRoomBusy] = useState(false);

  const [roomTypeFormOpen, setRoomTypeFormOpen] = useState(false);
  const [editingRoomType, setEditingRoomType] = useState(null);
  const [roomTypeFormBusy, setRoomTypeFormBusy] = useState(false);
  const [roomTypeFormError, setRoomTypeFormError] = useState('');
  const [confirmDeleteRoomType, setConfirmDeleteRoomType] = useState(null);
  const [deleteRoomTypeBusy, setDeleteRoomTypeBusy] = useState(false);

  const [userFormOpen, setUserFormOpen] = useState(false);
  const [userFormBusy, setUserFormBusy] = useState(false);
  const [userFormError, setUserFormError] = useState('');
  const [confirmToggleUser, setConfirmToggleUser] = useState(null);
  const [userActionBusyId, setUserActionBusyId] = useState(null);

  const drawerRef = useRef(null);
  const didMountRef = useRef(false);
  const kpiRequestSeqRef = useRef(0);
  const reportRangeRef = useRef({ from: reportFrom, to: reportTo });
  const isOverlayOrBusyRef = useRef(false);
  const bookingsTableTitleId = useId();
  const roomsTableTitleId = useId();
  const roomTypesTableTitleId = useId();
  const usersTableTitleId = useId();

  useEffect(() => {
    const drawer = drawerRef.current;
    if (!drawer) return undefined;

    if (mobileDrawerOpen) {
      if (!drawer.open) drawer.showModal();
    } else if (drawer.open) {
      drawer.close('');
    }
    return undefined;
  }, [mobileDrawerOpen]);

  useEffect(() => {
    const drawer = drawerRef.current;
    if (!drawer) return undefined;

    const handleClose = () => {
      drawer.returnValue = '';
      setMobileDrawerOpen(false);
    };
    drawer.addEventListener('close', handleClose);
    const detachFallback = attachDialogLightDismissFallback(drawer, () => {
      drawer.close('');
    });

    const desktopMq = window.matchMedia('(min-width: 1024px)');
    const handleViewportChange = (e) => {
      if (e.matches && drawer.open) {
        drawer.close('');
      }
    };
    desktopMq.addEventListener('change', handleViewportChange);

    return () => {
      drawer.removeEventListener('close', handleClose);
      desktopMq.removeEventListener('change', handleViewportChange);
      detachFallback();
    };
  }, []);

  const loadDashboardData = useCallback(
    async ({ silent = false } = {}) => {
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      try {
        const requests = [api.get('/admin/bookings'), api.get('/admin/rooms')];

        if (isAdmin) {
          const { from, to } = reportRangeRef.current;
          requests.push(
            api.get('/admin/stats', { params: { from, to } }),
            api.get('/room-types'),
            api.get('/admin/users')
          );
        }

        const results = await Promise.all(requests);
        setBookings(results[0].data.bookings || []);
        setRooms(results[1].data.rooms || []);

        if (isAdmin) {
          setStats(results[2].data.summary || null);
          setMonthlyRevenue(results[2].data.monthlyRevenue || []);
          setBookingsByStatus(results[2].data.bookingsByStatus || []);
          setKpis(results[2].data.kpis || null);
          setRoomTypes(results[3].data.room_types || []);
          setUsers(results[4].data.users || []);
        }
        setLastSyncedAt(new Date());
      } catch (err) {
        if (!silent) {
          setFeedback({
            type: 'error',
            text: err.response?.data?.message || 'Không thể tải dữ liệu quản trị.',
          });
        }
      } finally {
        if (silent) {
          setRefreshing(false);
        } else {
          setLoading(false);
        }
      }
    },
    [isAdmin]
  );

  useEffect(() => {
    loadDashboardData({ silent: false });
  }, [loadDashboardData]);

  useEffect(() => {
    isOverlayOrBusyRef.current = Boolean(
      actionBusyId ||
        walkInOpen ||
        paymentBooking ||
        confirmNoShowBooking ||
        roomFormOpen ||
        roomTypeFormOpen ||
        userFormOpen ||
        confirmCancelBooking ||
        confirmCheckInBooking ||
        confirmCheckOutBooking ||
        confirmMaintenanceRoom ||
        confirmDeleteRoom ||
        confirmDeleteRoomType ||
        confirmToggleUser ||
        invoiceBooking ||
        chargesBooking ||
        modifyBookingTarget
    );
  }, [
    actionBusyId,
    walkInOpen,
    paymentBooking,
    confirmNoShowBooking,
    roomFormOpen,
    roomTypeFormOpen,
    userFormOpen,
    confirmCancelBooking,
    confirmCheckInBooking,
    confirmCheckOutBooking,
    confirmMaintenanceRoom,
    confirmDeleteRoom,
    confirmDeleteRoomType,
    confirmToggleUser,
    invoiceBooking,
    chargesBooking,
    modifyBookingTarget,
  ]);

  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    loadDashboardData({ silent: true });
  }, [activeView, loadDashboardData]);

  useEffect(() => {
    const refreshIfVisible = () => {
      if (document.visibilityState === 'visible' && !isOverlayOrBusyRef.current) {
        loadDashboardData({ silent: true });
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        refreshIfVisible();
      }
    };

    window.addEventListener('focus', refreshIfVisible);
    document.addEventListener('visibilitychange', handleVisibility);
    const intervalId = window.setInterval(refreshIfVisible, 15000);

    return () => {
      window.removeEventListener('focus', refreshIfVisible);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.clearInterval(intervalId);
    };
  }, [loadDashboardData]);

  const notify = useCallback((type, text) => {
    setFeedback({ type, text });
    if (type === 'success') toast.success(text);
    else if (type === 'error') toast.error(text);
  }, []);

  const todayIso = getTodayIso();

  const handleUpdateBookingStatus = async (bookingId, nextStatus) => {
    setActionBusyId(bookingId);
    setFeedback({ type: '', text: '' });
    try {
      const res = await api.patch(`/admin/bookings/${bookingId}/status`, {
        status: nextStatus,
      });
      notify('success', res.data.message || 'Cập nhật trạng thái thành công.');
      setConfirmCancelBooking(null);
      setConfirmNoShowBooking(null);
      setConfirmCheckInBooking(null);
      setConfirmCheckOutBooking(null);
      await loadDashboardData({ silent: true });
    } catch (err) {
      notify(
        'error',
        err.response?.data?.message || 'Không thể cập nhật trạng thái đơn.'
      );
    } finally {
      setActionBusyId(null);
    }
  };

  const requestCheckIn = (booking) => {
    if (!booking) return;
    if (booking.check_in && todayIso < booking.check_in) {
      setConfirmCheckInBooking({
        booking,
        reason: `Hôm nay (${formatDateVi(todayIso)}) sớm hơn ngày nhận phòng dự kiến (${formatDateVi(booking.check_in)}). Bạn vẫn muốn Check-in cho khách ${booking.guest_name} vào Phòng ${booking.room_number}?`,
      });
      return;
    }
    if (booking.check_out && todayIso >= booking.check_out) {
      setConfirmCheckInBooking({
        booking,
        reason: `Đơn #${booking.id} đã đến/quá ngày trả phòng (${formatDateVi(booking.check_out)}). Bạn có chắc chắn muốn thực hiện Check-in cho Phòng ${booking.room_number}?`,
      });
      return;
    }
    handleUpdateBookingStatus(booking.id, 'checked_in');
  };

  const requestCheckOut = (booking) => {
    if (!booking) return;
    setConfirmCheckOutBooking(booking);
  };

  const handleChargesChanged = (updatedBooking) => {
    if (updatedBooking) {
      setChargesBooking(updatedBooking);
    }
    loadDashboardData({ silent: true });
  };

  const handleOpenModifyBooking = (booking) => {
    setModifyError('');
    setModifyBookingTarget(booking);
  };

  const handleModifyBookingSubmit = async (payload) => {
    if (!modifyBookingTarget) return;
    setModifyBusy(true);
    setModifyError('');
    try {
      const res = await api.patch(
        `/admin/bookings/${modifyBookingTarget.id}/modify`,
        payload
      );
      setModifyBookingTarget(null);
      notify(
        'success',
        res.data?.message || 'Đã cập nhật phòng / thời gian lưu trú thành công.'
      );
      await loadDashboardData({ silent: true });
    } catch (err) {
      setModifyError(
        err.response?.data?.message || 'Không thể cập nhật đơn đặt phòng.'
      );
    } finally {
      setModifyBusy(false);
    }
  };

  const handleJumpToBookingsFilter = (nextScheduleFilter) => {
    setStatusFilter('all');
    setScheduleFilter(nextScheduleFilter);
    setActiveView('bookings');
  };

  const handleOpenWalkIn = () => {
    setWalkInError('');
    setWalkInOpen(true);
  };

  const handleWalkInSubmit = async (payload) => {
    setWalkInBusy(true);
    setWalkInError('');
    try {
      const res = await api.post('/admin/bookings/walk-in', payload);
      setWalkInOpen(false);
      notify('success', res.data?.message || 'Đã tạo đơn tại quầy thành công.');
      await loadDashboardData({ silent: true });
    } catch (err) {
      setWalkInError(
        err.response?.data?.message || 'Không thể tạo đơn đặt phòng tại quầy.'
      );
    } finally {
      setWalkInBusy(false);
    }
  };

  const handlePaymentChanged = (updatedBooking) => {
    if (updatedBooking) {
      setPaymentBooking(updatedBooking);
    }
    loadDashboardData({ silent: true });
  };

  const handleReportRangeChange = async (nextFrom, nextTo) => {
    setReportFrom(nextFrom);
    setReportTo(nextTo);
    reportRangeRef.current = { from: nextFrom, to: nextTo };
    if (!isAdmin || !nextFrom || !nextTo || nextFrom > nextTo) return;
    const reqId = kpiRequestSeqRef.current + 1;
    kpiRequestSeqRef.current = reqId;
    setKpiLoading(true);
    try {
      const res = await api.get('/admin/stats', {
        params: { from: nextFrom, to: nextTo },
      });
      if (reqId !== kpiRequestSeqRef.current) return;
      setStats(res.data.summary || null);
      setMonthlyRevenue(res.data.monthlyRevenue || []);
      setBookingsByStatus(res.data.bookingsByStatus || []);
      setKpis(res.data.kpis || null);
    } catch (err) {
      if (reqId !== kpiRequestSeqRef.current) return;
      toast.error(
        err.response?.data?.message ||
          'Không thể tải chỉ số kinh doanh cho khoảng ngày đã chọn.'
      );
    } finally {
      if (reqId === kpiRequestSeqRef.current) {
        setKpiLoading(false);
      }
    }
  };

  const handleExportCsv = async (type) => {
    if (!reportFrom || !reportTo || reportFrom > reportTo) {
      notify('error', 'Ngày bắt đầu phải nhỏ hơn hoặc bằng ngày kết thúc.');
      return;
    }
    setExportingType(type);
    try {
      const res = await api.get('/admin/reports/export', {
        params: { type, from: reportFrom, to: reportTo },
        responseType: 'blob',
      });
      const disposition = res.headers?.['content-disposition'] || '';
      const filenameMatch = disposition.match(
        /filename\*?=(?:UTF-8''|")?([^";\n]+)/i
      );
      const filename = filenameMatch?.[1]
        ? decodeURIComponent(filenameMatch[1].replace(/"/g, '').trim())
        : `aurora-${type}-${reportFrom}-${reportTo}.csv`;
      const blobUrl = window.URL.createObjectURL(res.data);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(blobUrl);
      toast.success('Đã tải xuống báo cáo CSV.');
    } catch (err) {
      notify(
        'error',
        err.response?.data?.message || 'Không thể xuất báo cáo CSV.'
      );
    } finally {
      setExportingType('');
    }
  };

  const handleStaffRoomStatusChange = async (roomId, nextStatus) => {
    setActionBusyId(`room-${roomId}`);
    setFeedback({ type: '', text: '' });
    try {
      const res = await api.patch(`/admin/rooms/${roomId}/status`, {
        status: nextStatus,
      });
      setConfirmMaintenanceRoom(null);
      notify('success', res.data.message || 'Đã cập nhật trạng thái phòng.');
      await loadDashboardData({ silent: true });
    } catch (err) {
      notify(
        'error',
        err.response?.data?.message || 'Không thể đổi trạng thái phòng.'
      );
    } finally {
      setActionBusyId(null);
    }
  };

  const requestToggleMaintenance = (room, nextStatus) => {
    if (!room) return;
    if (nextStatus === 'maintenance' && (room.upcoming_bookings_count || 0) > 0) {
      setConfirmMaintenanceRoom(room);
      return;
    }
    handleStaffRoomStatusChange(room.id, nextStatus);
  };

  const handleOpenCreateRoom = () => {
    setEditingRoom(null);
    setRoomFormError('');
    setRoomFormOpen(true);
  };

  const handleOpenEditRoom = (room) => {
    setEditingRoom(room);
    setRoomFormError('');
    setRoomFormOpen(true);
  };

  const handleRoomFormSubmit = async (payload) => {
    setRoomFormBusy(true);
    setRoomFormError('');
    try {
      const res = editingRoom
        ? await api.put(`/admin/rooms/${editingRoom.id}`, payload)
        : await api.post('/admin/rooms', payload);

      setRoomFormOpen(false);
      notify('success', res.data.message || 'Đã lưu thông tin phòng.');
      await loadDashboardData({ silent: true });
    } catch (err) {
      setRoomFormError(
        err.response?.data?.message || 'Không thể lưu thông tin phòng.'
      );
    } finally {
      setRoomFormBusy(false);
    }
  };

  const handleConfirmDeleteRoom = async () => {
    if (!confirmDeleteRoom) return;
    setDeleteRoomBusy(true);
    setFeedback({ type: '', text: '' });
    try {
      const res = await api.delete(`/admin/rooms/${confirmDeleteRoom.id}`);
      setConfirmDeleteRoom(null);
      notify('success', res.data.message || 'Đã xóa phòng thành công.');
      await loadDashboardData({ silent: true });
    } catch (err) {
      setConfirmDeleteRoom(null);
      notify('error', err.response?.data?.message || 'Không thể xóa phòng này.');
    } finally {
      setDeleteRoomBusy(false);
    }
  };

  const handleOpenCreateRoomType = () => {
    setEditingRoomType(null);
    setRoomTypeFormError('');
    setRoomTypeFormOpen(true);
  };

  const handleOpenEditRoomType = (rt) => {
    setEditingRoomType(rt);
    setRoomTypeFormError('');
    setRoomTypeFormOpen(true);
  };

  const handleRoomTypeFormSubmit = async (payload) => {
    setRoomTypeFormBusy(true);
    setRoomTypeFormError('');
    try {
      const res = editingRoomType
        ? await api.put(`/room-types/${editingRoomType.id}`, payload)
        : await api.post('/room-types', payload);

      setRoomTypeFormOpen(false);
      notify('success', res.data.message || 'Đã lưu thông tin loại phòng.');
      await loadDashboardData({ silent: true });
    } catch (err) {
      setRoomTypeFormError(
        err.response?.data?.message || 'Không thể lưu loại phòng.'
      );
    } finally {
      setRoomTypeFormBusy(false);
    }
  };

  const handleConfirmDeleteRoomType = async () => {
    if (!confirmDeleteRoomType) return;
    setDeleteRoomTypeBusy(true);
    setFeedback({ type: '', text: '' });
    try {
      const res = await api.delete(`/room-types/${confirmDeleteRoomType.id}`);
      setConfirmDeleteRoomType(null);
      notify('success', res.data.message || 'Đã xóa loại phòng thành công.');
      await loadDashboardData({ silent: true });
    } catch (err) {
      setConfirmDeleteRoomType(null);
      notify(
        'error',
        err.response?.data?.message || 'Không thể xóa loại phòng này.'
      );
    } finally {
      setDeleteRoomTypeBusy(false);
    }
  };

  const handleCreateUser = async (payload) => {
    setUserFormBusy(true);
    setUserFormError('');
    try {
      const res = await api.post('/admin/users', payload);
      setUserFormOpen(false);
      notify('success', res.data.message || 'Đã tạo tài khoản mới thành công.');
      await loadDashboardData({ silent: true });
    } catch (err) {
      setUserFormError(
        err.response?.data?.message || 'Không thể tạo tài khoản người dùng.'
      );
    } finally {
      setUserFormBusy(false);
    }
  };

  const handleChangeUserRole = async (userId, nextRole) => {
    setUserActionBusyId(userId);
    setFeedback({ type: '', text: '' });
    try {
      const res = await api.patch(`/admin/users/${userId}/role`, { role: nextRole });
      notify('success', res.data.message || 'Đã cập nhật vai trò người dùng.');
      await loadDashboardData({ silent: true });
    } catch (err) {
      notify(
        'error',
        err.response?.data?.message || 'Không thể đổi vai trò người dùng.'
      );
    } finally {
      setUserActionBusyId(null);
    }
  };

  const handleUpdateUserStatus = async (targetUser, nextActive) => {
    setUserActionBusyId(targetUser.id);
    setFeedback({ type: '', text: '' });
    try {
      const res = await api.patch(`/admin/users/${targetUser.id}/status`, {
        is_active: nextActive,
      });
      setConfirmToggleUser(null);
      notify('success', res.data.message || 'Đã cập nhật trạng thái tài khoản.');
      await loadDashboardData({ silent: true });
    } catch (err) {
      setConfirmToggleUser(null);
      notify(
        'error',
        err.response?.data?.message || 'Không thể cập nhật trạng thái tài khoản.'
      );
    } finally {
      setUserActionBusyId(null);
    }
  };

  const currentView =
    !isAdmin &&
    (activeView === 'users' ||
      activeView === 'overview' ||
      activeView === 'room_types')
      ? 'bookings'
      : activeView;

  const arrivalsTodayCount = bookings.filter(
    (b) =>
      b.check_in === todayIso &&
      (b.status === 'pending' || b.status === 'confirmed')
  ).length;
  const departuresTodayCount = bookings.filter(
    (b) => b.check_out === todayIso && b.status === 'checked_in'
  ).length;
  const overdueCount = bookings.filter(
    (b) => b.check_out < todayIso && b.status === 'checked_in'
  ).length;

  const scheduleFilterPills = [
    { key: 'all', label: 'Tất cả lịch', count: bookings.length },
    { key: 'arrivals_today', label: 'Đến hôm nay', count: arrivalsTodayCount },
    {
      key: 'departures_today',
      label: 'Trả phòng hôm nay',
      count: departuresTodayCount,
    },
    { key: 'overdue', label: 'Quá hạn trả phòng', count: overdueCount },
  ];

  const normalizedQuery = searchTerm.trim().toLowerCase();
  const visibleBookings = bookings.filter((b) => {
    const matchStatus = statusFilter === 'all' || b.status === statusFilter;
    const matchSchedule =
      scheduleFilter === 'all'
        ? true
        : scheduleFilter === 'arrivals_today'
          ? b.check_in === todayIso &&
            (b.status === 'pending' || b.status === 'confirmed')
          : scheduleFilter === 'departures_today'
            ? b.check_out === todayIso && b.status === 'checked_in'
            : scheduleFilter === 'overdue'
              ? b.check_out < todayIso && b.status === 'checked_in'
              : true;
    const matchQuery =
      !normalizedQuery ||
      [
        `#${b.id}`,
        b.guest_name,
        b.guest_email,
        b.guest_phone,
        b.guest_id_number,
        b.room_number,
        b.room_type_name,
      ].some((val) => String(val || '').toLowerCase().includes(normalizedQuery));
    return matchStatus && matchSchedule && matchQuery;
  });

  const normalizedUserQuery = userSearch.trim().toLowerCase();
  const visibleUsers = users.filter((u) => {
    const matchRole = userRoleFilter === 'all' || u.role === userRoleFilter;
    const matchQuery =
      !normalizedUserQuery ||
      [u.full_name, u.email, u.phone].some((val) =>
        String(val || '').toLowerCase().includes(normalizedUserQuery)
      );
    return matchRole && matchQuery;
  });

  const pendingBookings = bookings.filter((b) => b.status === 'pending');
  const pieChartData = bookingsByStatus
    .filter((item) => item.count > 0)
    .map((item) => ({
      ...item,
      fill: STATUS_CHART_COLORS[item.status] || '#687176',
    }));

  return (
    <div className="min-h-[calc(100dvh-4rem)] bg-[#F7F9FA]">
      {/* Fixed Left Sidebar (Desktop) */}
      <aside
        aria-label="Thanh điều hướng quản trị"
        className="hidden lg:fixed lg:top-16 lg:bottom-0 lg:start-0 lg:z-30 lg:block lg:w-64 lg:overflow-y-auto lg:border-e lg:border-[#E5E7EB] lg:bg-white"
      >
        <SidebarContent
          isAdmin={isAdmin}
          currentUser={currentUser}
          activeView={currentView}
          bookingsCount={bookings.length}
          roomsCount={rooms.length}
          roomTypesCount={roomTypes.length}
          usersCount={users.length}
          onSelectView={setActiveView}
        />
      </aside>

      {/* Mobile Drawer (<dialog> top-layer) */}
      <dialog
        ref={drawerRef}
        closedby="any"
        aria-label="Menu quản trị khách sạn"
        className="admin-drawer lg:hidden"
      >
        <SidebarContent
          isAdmin={isAdmin}
          currentUser={currentUser}
          activeView={currentView}
          bookingsCount={bookings.length}
          roomsCount={rooms.length}
          roomTypesCount={roomTypes.length}
          usersCount={users.length}
          onSelectView={setActiveView}
          onCloseMobile={() => setMobileDrawerOpen(false)}
        />
      </dialog>

      {/* Main Content Area */}
      <div className="lg:pl-64">
        <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
          {/* Header + Refresh & Mobile Sidebar Trigger */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl font-extrabold text-[#03121A] sm:text-3xl">
                  {isAdmin ? 'Bảng điều khiển Quản trị' : 'Khu vực Lễ tân'}
                </h1>
                <UserRoleBadge role={currentUser?.role} />
              </div>
              <p className="mt-1 text-sm text-[#687176]">
                {isAdmin
                  ? 'Quản lý thống kê doanh thu, loại phòng, phòng nghỉ, đơn đặt phòng và tài khoản'
                  : 'Xử lý đơn đặt phòng, check-in/check-out, thanh toán, in hóa đơn và tình trạng phòng'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {lastSyncedAt && (
                <span className="text-xs font-medium text-[#687176] tabular-nums">
                  Đồng bộ lúc{' '}
                  {lastSyncedAt.toLocaleTimeString('vi-VN', {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  })}
                </span>
              )}
              <button
                type="button"
                onClick={handleOpenWalkIn}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#FF5E1F] px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-[#E04F16]"
              >
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                <span>Tạo đơn tại quầy</span>
              </button>

              <button
                type="button"
                disabled={refreshing || loading}
                onClick={() => loadDashboardData({ silent: true })}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-[#E5E7EB] bg-white px-3.5 py-2 text-xs font-semibold text-[#03121A] shadow-xs transition hover:border-[#0194F3]/40 hover:bg-[#ECF8FF] hover:text-[#007CE8] disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-4 w-4 ${refreshing ? 'animate-spin text-[#0194F3]' : ''}`}
                  aria-hidden="true"
                />
                <span>{refreshing ? 'Đang đồng bộ...' : 'Làm mới'}</span>
              </button>

              <button
                type="button"
                onClick={() => setMobileDrawerOpen(true)}
                aria-expanded={mobileDrawerOpen}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-[#E5E7EB] bg-white px-4 py-2 text-sm font-semibold text-[#03121A] shadow-xs transition hover:bg-[#ECF8FF] hover:text-[#007CE8] lg:hidden"
              >
                <Menu className="h-4 w-4" aria-hidden="true" />
                <span>Menu quản trị</span>
              </button>
            </div>
          </div>

          {feedback.text && (
            <div
              role={feedback.type === 'error' ? 'alert' : 'status'}
              className={`mt-6 flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-medium ${
                feedback.type === 'error'
                  ? 'border-rose-200 bg-rose-50 text-rose-700'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-800'
              }`}
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{feedback.text}</span>
            </div>
          )}

          {/* View 0: Overview (Admin only) */}
          {currentView === 'overview' && isAdmin && (
            <div className="mt-6 space-y-6">
              {/* 4 Quick Stat Cards */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <div className="rounded-xl border border-[#E5E7EB] bg-white p-5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#687176]">
                      Tổng số phòng
                    </span>
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#ECF8FF] text-[#0194F3]">
                      <BedDouble className="h-5 w-5" aria-hidden="true" />
                    </span>
                  </div>
                  <p className="mt-3 tabular-nums text-2xl font-extrabold text-[#03121A]">
                    {stats ? stats.total_rooms : '—'}
                  </p>
                  <p className="mt-1 text-xs text-[#687176]">
                    Đang có khách: {stats?.occupied_rooms ?? 0}, bảo trì:{' '}
                    {stats?.maintenance_rooms ?? 0}
                  </p>
                </div>

                <div className="rounded-xl border border-[#E5E7EB] bg-white p-5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#687176]">
                      Phòng trống
                    </span>
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-100 text-emerald-800">
                      <DoorOpen className="h-5 w-5" aria-hidden="true" />
                    </span>
                  </div>
                  <p className="mt-3 tabular-nums text-2xl font-extrabold text-emerald-700">
                    {stats ? stats.available_rooms : '—'}
                  </p>
                  <p className="mt-1 text-xs text-[#687176]">
                    Sẵn sàng đón khách nhận phòng
                  </p>
                </div>

                <div className="rounded-xl border border-[#E5E7EB] bg-white p-5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#687176]">
                      Đơn chờ duyệt
                    </span>
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-100 text-amber-800">
                      <ClipboardList className="h-5 w-5" aria-hidden="true" />
                    </span>
                  </div>
                  <p className="mt-3 tabular-nums text-2xl font-extrabold text-amber-700">
                    {stats?.pending_bookings ?? 0}
                  </p>
                  <p className="mt-1 text-xs text-[#687176]">
                    Đã xác nhận: {stats?.confirmed_bookings ?? 0}, đang ở:{' '}
                    {stats?.checked_in_bookings ?? 0}
                  </p>
                </div>

                <div className="rounded-xl border border-[#E5E7EB] bg-white p-5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#687176]">
                      Tổng doanh thu
                    </span>
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#FFF3EE] text-[#FF5E1F]">
                      <DollarSign className="h-5 w-5" aria-hidden="true" />
                    </span>
                  </div>
                  <p className="mt-3 whitespace-nowrap tabular-nums text-xl font-extrabold text-[#FF5E1F] xl:text-lg 2xl:text-xl">
                    {formatCurrencyVnd(stats?.paid_revenue ?? 0)}
                  </p>
                  <p className="mt-1 text-xs text-[#687176]">
                    Tổng số đơn trên hệ thống: {stats?.total_bookings ?? 0}
                  </p>
                </div>
              </div>

              {/* Unified Hospitality KPI Ledger + Export Bar */}
              <section
                aria-label="Hiệu suất kinh doanh và báo cáo"
                className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white shadow-sm"
              >
                <div className="flex flex-col gap-3 border-b border-[#E5E7EB] px-5 py-4 xl:flex-row xl:items-center xl:justify-between">
                  <div>
                    <h2 className="text-base font-bold text-[#03121A]">
                      Hiệu suất kinh doanh &amp; Báo cáo
                    </h2>
                    <p className="mt-0.5 tabular-nums text-xs text-[#687176]">
                      Kỳ {formatDateVi(kpis?.from || reportFrom)} –{' '}
                      {formatDateVi(kpis?.to || reportTo)}
                      {kpis?.period_days ? ` (${kpis.period_days} ngày)` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex flex-wrap items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-[#F7F9FA] px-2 py-1">
                      <label htmlFor="report-from-date" className="text-xs font-medium text-[#687176]">
                        Từ
                      </label>
                      <input
                        id="report-from-date"
                        type="date"
                        value={reportFrom}
                        max={reportTo}
                        onChange={(e) => {
                          if (e.target.value) {
                            handleReportRangeChange(e.target.value, reportTo);
                          }
                        }}
                        className="rounded-md border border-[#E5E7EB] bg-white px-2 py-1 text-xs font-semibold text-[#03121A] tabular-nums"
                      />
                      <label htmlFor="report-to-date" className="text-xs font-medium text-[#687176]">
                        đến
                      </label>
                      <input
                        id="report-to-date"
                        type="date"
                        value={reportTo}
                        min={reportFrom}
                        onChange={(e) => {
                          if (e.target.value) {
                            handleReportRangeChange(reportFrom, e.target.value);
                          }
                        }}
                        className="rounded-md border border-[#E5E7EB] bg-white px-2 py-1 text-xs font-semibold text-[#03121A] tabular-nums"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {[
                        { type: 'bookings', label: 'Xuất đơn (.csv)' },
                        { type: 'revenue', label: 'Xuất doanh thu (.csv)' },
                        { type: 'guests', label: 'DS lưu trú CCCD (.csv)' },
                      ].map((btn) => (
                        <button
                          key={btn.type}
                          type="button"
                          disabled={Boolean(exportingType)}
                          onClick={() => handleExportCsv(btn.type)}
                          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#03121A] transition hover:border-[#0194F3]/40 hover:bg-[#ECF8FF] hover:text-[#007CE8] disabled:opacity-50"
                        >
                          <Download className="h-3.5 w-3.5 text-[#0194F3]" aria-hidden="true" />
                          <span>
                            {exportingType === btn.type ? 'Đang xuất...' : btn.label}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div
                  className={`grid grid-cols-1 divide-y divide-[#E5E7EB] sm:grid-cols-2 sm:divide-y-0 sm:divide-x lg:grid-cols-4 transition-opacity ${
                    kpiLoading ? 'opacity-60' : ''
                  }`}
                >
                  <div className="px-5 py-4">
                    <p className="text-xs font-medium text-[#687176]">
                      Tỷ lệ lấp đầy
                    </p>
                    <p className="mt-1.5 tabular-nums text-2xl font-extrabold text-[#0194F3]">
                      {kpis
                        ? `${Number(kpis.occupancy_rate || 0)
                            .toFixed(1)
                            .replace(/\.0$/, '')}%`
                        : '—'}
                    </p>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#ECF8FF]">
                      <div
                        className="h-full rounded-full bg-[#0194F3] transition-all"
                        style={{
                          width: `${Math.min(
                            100,
                            Math.max(0, Number(kpis?.occupancy_rate || 0))
                          )}%`,
                        }}
                      />
                    </div>
                    <p className="mt-1.5 tabular-nums text-xs text-[#687176]">
                      {kpis?.room_nights_sold ?? 0}/{kpis?.room_nights_available ?? 0}{' '}
                      đêm phòng
                    </p>
                  </div>

                  <div className="px-5 py-4">
                    <p className="text-xs font-medium text-[#687176]">
                      Giá phòng TB (ADR)
                    </p>
                    <p className="mt-1.5 whitespace-nowrap tabular-nums text-xl font-extrabold text-[#03121A] sm:text-2xl lg:text-base xl:text-lg 2xl:text-xl">
                      {kpis ? formatCurrencyVnd(kpis.adr) : '—'}
                    </p>
                    <p className="mt-2 text-xs text-[#687176]">
                      Doanh thu phòng bình quân mỗi đêm bán
                    </p>
                  </div>

                  <div className="px-5 py-4 sm:border-t sm:border-[#E5E7EB] lg:border-t-0">
                    <p className="text-xs font-medium text-[#687176]">
                      Doanh thu/phòng (RevPAR)
                    </p>
                    <p className="mt-1.5 whitespace-nowrap tabular-nums text-xl font-extrabold text-[#03121A] sm:text-2xl lg:text-base xl:text-lg 2xl:text-xl">
                      {kpis ? formatCurrencyVnd(kpis.revpar) : '—'}
                    </p>
                    <p className="mt-2 text-xs text-[#687176]">
                      Hiệu suất sinh lời trên tổng quỹ phòng
                    </p>
                  </div>

                  <div className="px-5 py-4 sm:border-t sm:border-[#E5E7EB] lg:border-t-0">
                    <p className="text-xs font-medium text-[#687176]">
                      Thực thu kỳ này
                    </p>
                    <p className="mt-1.5 whitespace-nowrap tabular-nums text-xl font-extrabold text-[#FF5E1F] sm:text-2xl lg:text-base xl:text-lg 2xl:text-xl">
                      {kpis ? formatCurrencyVnd(kpis.period_revenue) : '—'}
                    </p>
                    <p className="mt-2 tabular-nums text-xs text-[#687176]">
                      Tiền phòng: {formatCurrencyVnd(kpis?.period_room_revenue ?? 0)}
                    </p>
                  </div>
                </div>
              </section>

              {/* 2 Responsive Recharts Panels */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <figure className="rounded-xl border border-[#E5E7EB] bg-white p-5 shadow-sm">
                  <div className="mb-4 flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-bold text-[#03121A]">
                        Doanh thu theo tháng
                      </h2>
                      <p className="text-xs text-[#687176]">
                        Thống kê từ các đơn đã thanh toán (VNĐ)
                      </p>
                    </div>
                  </div>
                  <figcaption className="visually-hidden">
                    Biểu đồ cột doanh thu theo từng tháng tính bằng VNĐ
                  </figcaption>

                  {monthlyRevenue.length === 0 ? (
                    <div className="flex h-[280px] items-center justify-center rounded-xl border border-dashed border-[#E5E7EB] bg-[#F7F9FA] px-4 text-center text-sm text-[#687176]">
                      Chưa có đơn thanh toán hoàn tất để hiển thị biểu đồ doanh thu.
                    </div>
                  ) : (
                    <div className="h-[280px] w-full">
                      <ResponsiveContainer width="100%" height={280} minWidth={0}>
                        <BarChart
                          data={monthlyRevenue}
                          margin={{ top: 10, right: 16, left: 4, bottom: 4 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                          <XAxis
                            dataKey="month"
                            tick={{ fill: '#687176', fontSize: 12 }}
                          />
                          <YAxis
                            tickFormatter={formatCompactVnd}
                            tick={{ fill: '#687176', fontSize: 12 }}
                          />
                          <Tooltip
                            formatter={(value) => [
                              formatCurrencyVnd(value),
                              'Doanh thu',
                            ]}
                            contentStyle={{
                              borderRadius: '0.75rem',
                              borderColor: '#E5E7EB',
                              fontSize: '0.8125rem',
                            }}
                          />
                          <Bar
                            dataKey="revenue"
                            name="Doanh thu"
                            fill="#0194F3"
                            radius={[6, 6, 0, 0]}
                            maxBarSize={52}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </figure>

                <figure className="rounded-xl border border-[#E5E7EB] bg-white p-5 shadow-sm">
                  <div className="mb-4">
                    <h2 className="text-base font-bold text-[#03121A]">
                      Tỷ lệ đơn đặt phòng theo trạng thái
                    </h2>
                    <p className="text-xs text-[#687176]">
                      Phân bố tổng số {stats?.total_bookings ?? 0} đơn trong hệ thống
                    </p>
                  </div>
                  <figcaption className="visually-hidden">
                    Biểu đồ tròn phân bố đơn đặt phòng theo trạng thái
                  </figcaption>

                  {pieChartData.length === 0 ? (
                    <div className="flex h-[240px] items-center justify-center rounded-xl border border-dashed border-[#E5E7EB] bg-[#F7F9FA] px-4 text-center text-sm text-[#687176]">
                      Chưa có đơn đặt phòng nào trong hệ thống.
                    </div>
                  ) : (
                    <div className="h-[220px] w-full">
                      <ResponsiveContainer width="100%" height={220} minWidth={0}>
                        <PieChart>
                          <Pie
                            data={pieChartData}
                            dataKey="count"
                            nameKey="label"
                            cx="50%"
                            cy="50%"
                            innerRadius={52}
                            outerRadius={86}
                            paddingAngle={3}
                            shape={(props) => (
                              <Sector
                                {...props}
                                fill={props.payload?.fill || props.fill}
                              />
                            )}
                          />
                          <Tooltip
                            formatter={(value, name) => [`${value} đơn`, name]}
                            contentStyle={{
                              borderRadius: '0.75rem',
                              borderColor: '#E5E7EB',
                              fontSize: '0.8125rem',
                            }}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                  )}

                  <ul className="mt-3 flex flex-wrap gap-2 list-none p-0">
                    {bookingsByStatus.map((item) => (
                      <li
                        key={item.status}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#E5E7EB] bg-[#F7F9FA] px-2.5 py-1 text-xs font-medium text-[#03121A]"
                      >
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{
                            backgroundColor:
                              STATUS_CHART_COLORS[item.status] || '#687176',
                          }}
                          aria-hidden="true"
                        />
                        <span>
                          {item.label}:{' '}
                          <strong className="tabular-nums">{item.count}</strong>
                        </span>
                      </li>
                    ))}
                  </ul>
                </figure>
              </div>

              {/* Quick Pending Queue + Room Snapshot */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <div className="rounded-xl border border-[#E5E7EB] bg-white p-5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-bold text-[#03121A]">
                      Đơn chờ duyệt ({pendingBookings.length})
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveView('bookings')}
                      className="text-xs font-semibold text-[#0194F3] hover:underline"
                    >
                      Xem tất cả đơn
                    </button>
                  </div>
                  {pendingBookings.length === 0 ? (
                    <p className="mt-4 text-sm text-[#687176]">
                      Hiện không có đơn nào đang chờ duyệt.
                    </p>
                  ) : (
                    <ul className="mt-4 divide-y divide-[#E5E7EB] list-none p-0">
                      {pendingBookings.slice(0, 5).map((b) => (
                        <li
                          key={b.id}
                          className="flex flex-wrap items-center justify-between gap-3 py-3"
                        >
                          <div>
                            <p className="text-sm font-semibold text-[#03121A]">
                              #{b.id} — {b.guest_name} (Phòng {b.room_number})
                            </p>
                            <p className="text-xs text-[#687176]">
                              {formatDateVi(b.check_in)} đến{' '}
                              {formatDateVi(b.check_out)}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={actionBusyId === b.id}
                            onClick={() =>
                              handleUpdateBookingStatus(b.id, 'confirmed')
                            }
                            className="rounded-lg bg-[#0194F3] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#007CE8]"
                          >
                            Duyệt ngay
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="rounded-xl border border-[#E5E7EB] bg-white p-5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-bold text-[#03121A]">
                      Tình trạng phòng ({rooms.length})
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveView('rooms')}
                      className="text-xs font-semibold text-[#0194F3] hover:underline"
                    >
                      Quản lý phòng
                    </button>
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    {rooms.map((room) => (
                      <div
                        key={room.id}
                        className="rounded-lg border border-[#E5E7EB] bg-[#F7F9FA] p-2.5"
                      >
                        <p className="text-xs font-bold text-[#03121A]">
                          Phòng {room.room_number}
                        </p>
                        <p className="text-[11px] text-[#687176]">
                          {room.room_type_name}
                        </p>
                        <div className="mt-1.5">
                          <RoomStatusBadge status={room.status} />
                        </div>
                        {room.active_booking && (
                          <p className="mt-1 truncate text-[11px] font-medium text-indigo-700">
                            Khách: {room.active_booking.guest_name}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* View 1: Bookings Management (Admin & Staff) */}
          {currentView === 'bookings' && (
            <section className="mt-6" aria-labelledby={bookingsTableTitleId}>
              <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex flex-wrap gap-2">
                  {BOOKING_FILTERS.map((f) => {
                    const active = statusFilter === f.key;
                    return (
                      <button
                        key={f.key}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setStatusFilter(f.key)}
                        className={`min-h-[36px] rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                          active
                            ? 'bg-[#0194F3] text-white'
                            : 'border border-[#E5E7EB] bg-white text-[#03121A] hover:bg-[#ECF8FF] hover:text-[#007CE8]'
                        }`}
                      >
                        {f.label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <div className="relative w-full sm:w-64 lg:w-72">
                    <label htmlFor="admin-booking-search" className="visually-hidden">
                      Tìm đơn đặt phòng theo mã, tên khách, CCCD hoặc số phòng
                    </label>
                    <Search
                      className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#687176]"
                      aria-hidden="true"
                    />
                    <input
                      id="admin-booking-search"
                      type="search"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="Tìm mã đơn, tên khách, CCCD, phòng..."
                      className="form-control w-full pl-9 text-sm"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleOpenWalkIn}
                    className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#FF5E1F] px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-[#E04F16]"
                  >
                    <UserPlus className="h-4 w-4" aria-hidden="true" />
                    <span>Tạo đơn tại quầy</span>
                  </button>
                </div>
              </div>

              <div className="mb-4 flex flex-wrap items-center gap-2">
                {scheduleFilterPills.map((pill) => {
                  const active = scheduleFilter === pill.key;
                  const isOverduePill = pill.key === 'overdue';
                  return (
                    <button
                      key={pill.key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setScheduleFilter(pill.key)}
                      className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition ${
                        active
                          ? isOverduePill
                            ? 'bg-rose-600 text-white'
                            : 'bg-[#03121A] text-white'
                          : isOverduePill && pill.count > 0
                            ? 'border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                            : 'border border-[#E5E7EB] bg-white text-[#687176] hover:border-[#0194F3]/40 hover:bg-[#ECF8FF] hover:text-[#007CE8]'
                      }`}
                    >
                      <span>{pill.label}</span>
                      <span
                        className={`tabular-nums rounded-full px-1.5 py-0.5 text-[11px] leading-none font-bold ${
                          active
                            ? 'bg-white/20 text-white'
                            : isOverduePill && pill.count > 0
                              ? 'bg-rose-600 text-white'
                              : 'bg-[#F7F9FA] text-[#03121A]'
                        }`}
                      >
                        {pill.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div
                tabIndex={0}
                role="region"
                aria-labelledby={bookingsTableTitleId}
                className="table-wrapper shadow-sm"
              >
                <table className="responsive-table">
                  <caption id={bookingsTableTitleId} className="visually-hidden">
                    Danh sách đơn đặt phòng khách sạn
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Mã đơn</th>
                      <th scope="col">Khách hàng</th>
                      <th scope="col">Phòng</th>
                      <th scope="col">Nhận / Trả phòng</th>
                      <th scope="col">Tổng tiền</th>
                      <th scope="col">Thanh toán</th>
                      <th scope="col">Trạng thái</th>
                      <th scope="col">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading && visibleBookings.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-10 text-center text-[#687176]">
                          Đang tải danh sách đơn đặt phòng...
                        </td>
                      </tr>
                    ) : visibleBookings.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-10 text-center text-[#687176]">
                          Không có đơn đặt phòng nào phù hợp.
                        </td>
                      </tr>
                    ) : (
                      visibleBookings.map((b) => {
                        const busy = actionBusyId === b.id;
                        return (
                          <tr key={b.id}>
                            <th scope="row" className="tabular-nums">
                              #{b.id}
                            </th>
                            <td data-label="Khách hàng">
                              <div className="text-right sm:text-left">
                                <div className="flex flex-wrap items-center justify-end gap-1.5 sm:justify-start">
                                  <p className="font-semibold text-[#03121A]">
                                    {b.guest_name}
                                  </p>
                                  {b.booking_source === 'walk_in' && (
                                    <span className="rounded-full border border-[#0194F3]/25 bg-[#ECF8FF] px-2 py-0.5 text-[10px] font-semibold text-[#007CE8]">
                                      Tại quầy
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-[#687176]">
                                  {b.guest_email}
                                  {b.guest_phone ? ` (${b.guest_phone})` : ''}
                                </p>
                                {b.guest_id_number && (
                                  <p className="mt-0.5 tabular-nums text-[11px] text-[#687176]">
                                    CCCD/HC: {b.guest_id_number}
                                  </p>
                                )}
                              </div>
                            </td>
                            <td data-label="Phòng">
                              <div className="text-right sm:text-left">
                                <p className="font-semibold text-[#03121A]">
                                  Phòng {b.room_number}
                                </p>
                                <p className="text-xs text-[#687176]">
                                  {b.room_type_name} ({b.guests_count} khách)
                                </p>
                                {(b.status === 'pending' || b.status === 'confirmed') &&
                                  b.room_status &&
                                  b.room_status !== 'available' && (
                                    <p
                                      className={`mt-1 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${
                                        b.room_status === 'maintenance'
                                          ? 'bg-slate-100 text-slate-700'
                                          : 'bg-amber-100 text-amber-800'
                                      }`}
                                    >
                                      <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                                      <span>
                                        {b.room_status === 'maintenance'
                                          ? 'Phòng đang bảo trì'
                                          : 'Phòng đang có khách'}
                                      </span>
                                    </p>
                                  )}
                              </div>
                            </td>
                            <td data-label="Nhận / Trả phòng">
                              <div className="text-right sm:text-left tabular-nums">
                                <p className="font-medium text-[#03121A]">
                                  {formatDateVi(b.check_in)}
                                </p>
                                <p className="text-xs text-[#687176]">
                                  đến {formatDateVi(b.check_out)}
                                </p>
                              </div>
                            </td>
                            <td
                              data-label="Tổng tiền"
                              className="tabular-nums whitespace-nowrap"
                            >
                              <div className="text-right sm:text-left">
                                <p className="font-bold text-[#FF5E1F]">
                                  {formatCurrencyVnd(b.total_price)}
                                </p>
                                {Number(b.charges_total || 0) > 0 && (
                                  <p className="text-[11px] font-medium text-[#687176]">
                                    +{formatCurrencyVnd(b.charges_total)} phụ thu
                                  </p>
                                )}
                              </div>
                            </td>
                            <td data-label="Thanh toán">
                              <div className="flex flex-col items-end gap-1 sm:items-start">
                                <PaymentStatusBadge status={b.payment_status} />
                                {(b.payment_status === 'partial' ||
                                  b.payment_status === 'refunded') && (() => {
                                  const paidAmount = Number(b.paid_amount || 0);
                                  const remainingAmount = Math.max(
                                    0,
                                    Number(b.total_price || 0) - paidAmount
                                  );
                                  return (
                                    <div className="tabular-nums text-[11px] leading-tight text-right sm:text-left">
                                      <p className="font-medium text-[#03121A]">
                                        Đã thu: {formatCurrencyVnd(paidAmount)}
                                      </p>
                                      <p className="text-[#687176]">
                                        Còn lại: {formatCurrencyVnd(remainingAmount)}
                                      </p>
                                    </div>
                                  );
                                })()}
                                <span className="text-xs text-[#687176]">
                                  {getPaymentMethodLabel(b.payment_method)}
                                </span>
                              </div>
                            </td>
                            <td data-label="Trạng thái">
                              <BookingStatusBadge status={b.status} />
                            </td>
                            <td data-label="Thao tác">
                              <div className="flex flex-wrap justify-end gap-1.5 sm:justify-start">
                                {b.status === 'pending' && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                      handleUpdateBookingStatus(b.id, 'confirmed')
                                    }
                                    className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-[#0194F3] px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#007CE8] disabled:opacity-50"
                                  >
                                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                    Duyệt đơn
                                  </button>
                                )}

                                {(b.status === 'pending' || b.status === 'confirmed') && (() => {
                                  const roomUnavailableForCheckIn =
                                    b.room_status === 'maintenance' ||
                                    b.room_status === 'occupied';
                                  return (
                                    <button
                                      type="button"
                                      disabled={busy || roomUnavailableForCheckIn}
                                      title={
                                        b.room_status === 'maintenance'
                                          ? 'Phòng đang bảo trì, không thể Check-in'
                                          : b.room_status === 'occupied'
                                            ? 'Phòng đang có khách khác chưa Check-out'
                                            : undefined
                                      }
                                      onClick={() => requestCheckIn(b)}
                                      className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                                    >
                                      <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                                      Check-in
                                    </button>
                                  );
                                })()}

                                {b.status === 'checked_in' && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => requestCheckOut(b)}
                                    className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                                  >
                                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                                    Check-out
                                  </button>
                                )}

                                {((b.status !== 'cancelled' && b.status !== 'no_show') ||
                                  Number(b.paid_amount || 0) > 0) && (() => {
                                  const needsPayment =
                                    b.status !== 'cancelled' &&
                                    b.status !== 'no_show' &&
                                    (b.payment_status === 'unpaid' ||
                                      b.payment_status === 'partial');
                                  return (
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => setPaymentBooking(b)}
                                      className={`inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
                                        needsPayment
                                          ? 'bg-[#FF5E1F] text-white hover:bg-[#E04F16]'
                                          : 'border border-[#E5E7EB] bg-white text-[#03121A] hover:border-[#0194F3]/40 hover:bg-[#ECF8FF] hover:text-[#007CE8]'
                                      }`}
                                    >
                                      <Wallet
                                        className="h-3.5 w-3.5"
                                        aria-hidden="true"
                                      />
                                      <span>Thu tiền / Cọc</span>
                                    </button>
                                  );
                                })()}

                                {['pending', 'confirmed', 'checked_in'].includes(
                                  b.status
                                ) && (
                                  <>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => setChargesBooking(b)}
                                      className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 transition hover:bg-amber-100 disabled:opacity-50"
                                    >
                                      <Receipt
                                        className="h-3.5 w-3.5"
                                        aria-hidden="true"
                                      />
                                      <span>Phụ thu</span>
                                      {Array.isArray(b.charges) &&
                                        b.charges.length > 0 && (
                                          <span className="tabular-nums rounded-full bg-amber-600 px-1.5 py-0.5 text-[10px] leading-none font-bold text-white">
                                            {b.charges.length}
                                          </span>
                                        )}
                                    </button>

                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => handleOpenModifyBooking(b)}
                                      className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#03121A] transition hover:border-[#0194F3]/40 hover:bg-[#ECF8FF] hover:text-[#007CE8] disabled:opacity-50"
                                    >
                                      <ArrowLeftRight
                                        className="h-3.5 w-3.5"
                                        aria-hidden="true"
                                      />
                                      <span>Đổi / Gia hạn</span>
                                    </button>
                                  </>
                                )}

                                <button
                                  type="button"
                                  onClick={() => setInvoiceBooking(b)}
                                  className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#03121A] transition hover:border-[#0194F3]/40 hover:bg-[#ECF8FF] hover:text-[#007CE8]"
                                >
                                  <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                                  In hóa đơn
                                </button>

                                {(b.status === 'pending' || b.status === 'confirmed') &&
                                  b.check_in &&
                                  b.check_in <= todayIso && (
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => setConfirmNoShowBooking(b)}
                                      className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-slate-300 bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-200 disabled:opacity-50"
                                    >
                                      <UserX className="h-3.5 w-3.5" aria-hidden="true" />
                                      <span>Không đến</span>
                                    </button>
                                  )}

                                {(b.status === 'pending' || b.status === 'confirmed') && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => setConfirmCancelBooking(b)}
                                    className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50"
                                  >
                                    <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                    Hủy
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* View 2: Rooms CRUD (Admin) / Room Status (Staff) */}
          {currentView === 'rooms' && (
            <section className="mt-6" aria-labelledby={roomsTableTitleId}>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-[#03121A]">
                    {isAdmin
                      ? `Quản lý Phòng khách sạn (${rooms.length})`
                      : `Tình trạng phòng hiện tại (${rooms.length})`}
                  </h2>
                  <p className="text-sm text-[#687176]">
                    Trạng thái &ldquo;Đang có khách&rdquo; đồng bộ tự động theo Check-in / Check-out; có thể Check-in / Check-out nhanh hoặc chuyển Bảo trì trực tiếp
                  </p>
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={handleOpenCreateRoom}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#FF5E1F] px-4 py-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-[#E04F16]"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    <span>Thêm phòng mới</span>
                  </button>
                )}
              </div>

              <div
                tabIndex={0}
                role="region"
                aria-labelledby={roomsTableTitleId}
                className="table-wrapper shadow-sm"
              >
                <table className="responsive-table">
                  <caption id={roomsTableTitleId} className="visually-hidden">
                    Danh sách tất cả phòng khách sạn
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Số phòng</th>
                      <th scope="col">Tầng</th>
                      <th scope="col">Loại phòng</th>
                      <th scope="col">Sức chứa</th>
                      <th scope="col">Giá / đêm</th>
                      <th scope="col">Trạng thái</th>
                      <th scope="col">Khách / Đơn liên kết</th>
                      <th scope="col">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rooms.map((room) => {
                      const roomBusy = actionBusyId === `room-${room.id}`;
                      const activeBooking = room.active_booking;
                      const fullActiveBooking = activeBooking
                        ? bookings.find((b) => b.id === activeBooking.id) ||
                          activeBooking
                        : null;
                      const nextBooking = room.next_booking;
                      const activeBookingBusy = Boolean(
                        activeBooking && actionBusyId === activeBooking.id
                      );
                      const nextBookingBusy = Boolean(
                        nextBooking && actionBusyId === nextBooking.id
                      );
                      const isOverdue = Boolean(
                        activeBooking?.check_out && todayIso > activeBooking.check_out
                      );

                      return (
                        <tr key={room.id}>
                          <th scope="row">Phòng {room.room_number}</th>
                          <td data-label="Tầng">Tầng {room.floor}</td>
                          <td data-label="Loại phòng">
                            <span className="rounded-md bg-[#ECF8FF] px-2.5 py-0.5 text-xs font-semibold text-[#0194F3]">
                              {room.room_type_name}
                            </span>
                          </td>
                          <td data-label="Sức chứa">{room.capacity} khách</td>
                          <td
                            data-label="Giá / đêm"
                            className="tabular-nums font-bold text-[#FF5E1F] whitespace-nowrap"
                          >
                            {formatCurrencyVnd(room.base_price)}
                          </td>
                          <td data-label="Trạng thái">
                            <RoomStatusBadge status={room.status} />
                          </td>
                          <td data-label="Khách / Đơn liên kết">
                            {activeBooking ? (
                              <div className="space-y-1 text-right sm:text-left">
                                <p className="text-xs font-bold text-[#03121A]">
                                  #{activeBooking.id} — {activeBooking.guest_name}
                                </p>
                                <p className="tabular-nums text-[11px] text-[#687176]">
                                  {formatDateVi(activeBooking.check_in)} →{' '}
                                  {formatDateVi(activeBooking.check_out)}
                                </p>
                                <div className="flex flex-wrap items-center justify-end gap-1.5 sm:justify-start">
                                  <PaymentStatusBadge status={activeBooking.payment_status} />
                                  {isOverdue && (
                                    <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                                      <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                                      Quá hạn trả phòng
                                    </span>
                                  )}
                                </div>
                              </div>
                            ) : nextBooking ? (
                              <div className="space-y-1 text-right sm:text-left">
                                <p className="text-xs font-semibold text-[#03121A]">
                                  Sắp nhận: #{nextBooking.id} — {nextBooking.guest_name}
                                </p>
                                <p className="tabular-nums text-[11px] text-[#687176]">
                                  {formatDateVi(nextBooking.check_in)} →{' '}
                                  {formatDateVi(nextBooking.check_out)}
                                </p>
                                <div className="flex flex-wrap items-center justify-end gap-1.5 sm:justify-start">
                                  <BookingStatusBadge status={nextBooking.status} />
                                  {(room.upcoming_bookings_count || 0) > 1 && (
                                    <span className="text-[11px] font-medium text-[#687176]">
                                      (+{room.upcoming_bookings_count - 1} đơn khác)
                                    </span>
                                  )}
                                </div>
                              </div>
                            ) : (
                              <span className="text-xs text-[#687176]">Chưa có lịch đặt</span>
                            )}
                          </td>
                          <td data-label="Thao tác">
                            <div className="flex flex-wrap justify-end gap-1.5 sm:justify-start">
                              {activeBooking ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={activeBookingBusy}
                                    onClick={() => requestCheckOut(activeBooking)}
                                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                                  >
                                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                                    Check-out
                                  </button>
                                  <button
                                    type="button"
                                    disabled={activeBookingBusy}
                                    onClick={() =>
                                      setChargesBooking(fullActiveBooking)
                                    }
                                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 transition hover:bg-amber-100 disabled:opacity-50"
                                  >
                                    <Receipt className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>Phụ thu</span>
                                    {Array.isArray(fullActiveBooking?.charges) &&
                                      fullActiveBooking.charges.length > 0 && (
                                        <span className="tabular-nums rounded-full bg-amber-600 px-1.5 py-0.5 text-[10px] leading-none font-bold text-white">
                                          {fullActiveBooking.charges.length}
                                        </span>
                                      )}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={activeBookingBusy}
                                    onClick={() =>
                                      handleOpenModifyBooking(fullActiveBooking)
                                    }
                                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#03121A] transition hover:border-[#0194F3]/40 hover:bg-[#ECF8FF] hover:text-[#007CE8] disabled:opacity-50"
                                  >
                                    <ArrowLeftRight
                                      className="h-3.5 w-3.5"
                                      aria-hidden="true"
                                    />
                                    <span>Đổi / Gia hạn</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setInvoiceBooking(fullActiveBooking)
                                    }
                                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#03121A] transition hover:border-[#0194F3]/40 hover:bg-[#ECF8FF] hover:text-[#007CE8]"
                                  >
                                    <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                                    In hóa đơn
                                  </button>
                                </>
                              ) : (
                                <>
                                  {room.status === 'available' && nextBooking && (
                                    <button
                                      type="button"
                                      disabled={nextBookingBusy}
                                      onClick={() => requestCheckIn(nextBooking)}
                                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
                                    >
                                      <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                                      Check-in
                                    </button>
                                  )}

                                  {room.status === 'available' && (
                                    <button
                                      type="button"
                                      disabled={roomBusy}
                                      onClick={() =>
                                        requestToggleMaintenance(room, 'maintenance')
                                      }
                                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
                                    >
                                      <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
                                      Bảo trì
                                    </button>
                                  )}

                                  {room.status === 'maintenance' && (
                                    <button
                                      type="button"
                                      disabled={roomBusy}
                                      onClick={() =>
                                        handleStaffRoomStatusChange(room.id, 'available')
                                      }
                                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-50"
                                    >
                                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                      Mở phòng
                                    </button>
                                  )}
                                </>
                              )}

                              {isAdmin && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenEditRoom(room)}
                                    aria-label={`Chỉnh sửa Phòng ${room.room_number}`}
                                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#03121A] transition hover:border-[#0194F3]/40 hover:bg-[#ECF8FF] hover:text-[#007CE8]"
                                  >
                                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                    Sửa
                                  </button>
                                  <button
                                    type="button"
                                    disabled={Boolean(activeBooking)}
                                    title={
                                      activeBooking
                                        ? 'Không thể xóa phòng đang có khách lưu trú'
                                        : undefined
                                    }
                                    onClick={() => setConfirmDeleteRoom(room)}
                                    aria-label={`Xóa Phòng ${room.room_number}`}
                                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                    Xóa
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* View 2.5: Room Timeline (Admin & Staff) */}
          {currentView === 'timeline' && (
            <section className="mt-6" aria-label="Lịch phòng theo ngày">
              <RoomTimelineView
                rooms={rooms}
                bookings={bookings}
                todayIso={todayIso}
                onCheckIn={requestCheckIn}
                onCheckOut={requestCheckOut}
                onOpenCharges={(b) => setChargesBooking(b)}
                onOpenModify={handleOpenModifyBooking}
                onOpenInvoice={(b) => setInvoiceBooking(b)}
                onOpenWalkIn={handleOpenWalkIn}
                onJumpToBookingsFilter={handleJumpToBookingsFilter}
              />
            </section>
          )}

          {/* View 3: Room Types CRUD (Admin only) */}
          {currentView === 'room_types' && isAdmin && (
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
                  onClick={handleOpenCreateRoomType}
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
                                onClick={() => handleOpenEditRoomType(rt)}
                                aria-label={`Chỉnh sửa loại phòng ${rt.name}`}
                                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs font-semibold text-[#03121A] transition hover:border-[#0194F3]/40 hover:bg-[#ECF8FF] hover:text-[#007CE8]"
                              >
                                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                Sửa
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteRoomType(rt)}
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
          )}

          {/* View 4: User Management (Admin only) */}
          {currentView === 'users' && isAdmin && (
            <section className="mt-6" aria-labelledby={usersTableTitleId}>
              <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex flex-1 flex-wrap items-center gap-3">
                  <div className="relative w-full sm:w-72">
                    <label htmlFor="admin-user-search" className="visually-hidden">
                      Tìm kiếm người dùng theo họ tên hoặc email
                    </label>
                    <Search
                      className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#687176]"
                      aria-hidden="true"
                    />
                    <input
                      id="admin-user-search"
                      type="search"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="Tìm theo tên hoặc email..."
                      className="form-control w-full pl-9 text-sm"
                    />
                  </div>

                  <div>
                    <label htmlFor="admin-user-role-filter" className="visually-hidden">
                      Lọc theo vai trò
                    </label>
                    <select
                      id="admin-user-role-filter"
                      value={userRoleFilter}
                      onChange={(e) => setUserRoleFilter(e.target.value)}
                      className="form-control text-sm"
                    >
                      <option value="all">Tất cả vai trò</option>
                      <option value="admin">Quản trị viên</option>
                      <option value="staff">Lễ tân</option>
                      <option value="guest">Khách hàng</option>
                    </select>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setUserFormError('');
                    setUserFormOpen(true);
                  }}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#FF5E1F] px-4 py-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-[#E04F16]"
                >
                  <UserPlus className="h-4 w-4" aria-hidden="true" />
                  <span>+ Thêm nhân viên</span>
                </button>
              </div>

              <div
                tabIndex={0}
                role="region"
                aria-labelledby={usersTableTitleId}
                className="table-wrapper shadow-sm"
              >
                <table className="responsive-table">
                  <caption id={usersTableTitleId} className="visually-hidden">
                    Danh sách người dùng hệ thống
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Họ tên</th>
                      <th scope="col">Email</th>
                      <th scope="col">SĐT</th>
                      <th scope="col">Vai trò</th>
                      <th scope="col">Trạng thái</th>
                      <th scope="col">Ngày tạo</th>
                      <th scope="col">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleUsers.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-10 text-center text-[#687176]">
                          Không tìm thấy tài khoản nào phù hợp.
                        </td>
                      </tr>
                    ) : (
                      visibleUsers.map((u) => {
                        const isSelf = u.id === currentUser?.id;
                        const isActive = Number(u.is_active) === 1;
                        const busy = userActionBusyId === u.id;

                        return (
                          <tr key={u.id}>
                            <th scope="row">
                              <div className="flex items-center gap-2">
                                <span>{u.full_name}</span>
                                {isSelf && (
                                  <span className="rounded-full bg-[#ECF8FF] px-2 py-0.5 text-[11px] font-semibold text-[#0194F3]">
                                    Bạn
                                  </span>
                                )}
                              </div>
                            </th>
                            <td data-label="Email" className="text-[#03121A]">
                              {u.email}
                            </td>
                            <td data-label="SĐT" className="tabular-nums text-[#687176]">
                              {u.phone || '—'}
                            </td>
                            <td data-label="Vai trò">
                              <UserRoleBadge role={u.role} />
                            </td>
                            <td data-label="Trạng thái">
                              <UserAccountStatusBadge isActive={u.is_active} />
                            </td>
                            <td data-label="Ngày tạo" className="tabular-nums text-[#687176]">
                              {formatDateVi(u.created_at)}
                            </td>
                            <td data-label="Thao tác">
                              <div className="flex flex-wrap items-center justify-end gap-2 sm:justify-start">
                                <select
                                  aria-label={`Đổi vai trò của ${u.full_name}`}
                                  disabled={isSelf || busy}
                                  value={u.role}
                                  onChange={(e) =>
                                    handleChangeUserRole(u.id, e.target.value)
                                  }
                                  className="min-h-[34px] rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1 text-xs font-semibold text-[#03121A] disabled:cursor-not-allowed disabled:bg-slate-100 disabled:opacity-60"
                                >
                                  <option value="guest">Khách hàng</option>
                                  <option value="staff">Lễ tân</option>
                                  <option value="admin">Quản trị viên</option>
                                </select>

                                <button
                                  type="button"
                                  disabled={isSelf || busy}
                                  onClick={() =>
                                    isActive
                                      ? setConfirmToggleUser(u)
                                      : handleUpdateUserStatus(u, 1)
                                  }
                                  className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                                    isActive
                                      ? 'border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                                      : 'border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                  }`}
                                >
                                  {isActive ? (
                                    <>
                                      <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                                      <span>Khóa</span>
                                    </>
                                  ) : (
                                    <>
                                      <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                                      <span>Mở khóa</span>
                                    </>
                                  )}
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
            </section>
          )}
        </div>
      </div>

      {/* Confirm early/late check-in dialog */}
      <ConfirmDialog
        open={Boolean(confirmCheckInBooking)}
        title="Xác nhận Check-in khác ngày dự kiến"
        message={confirmCheckInBooking?.reason || ''}
        confirmLabel="Vẫn Check-in"
        cancelLabel="Đóng"
        danger={false}
        busy={Boolean(
          confirmCheckInBooking &&
            actionBusyId === confirmCheckInBooking.booking?.id
        )}
        onConfirm={() =>
          confirmCheckInBooking?.booking &&
          handleUpdateBookingStatus(confirmCheckInBooking.booking.id, 'checked_in')
        }
        onClose={() => setConfirmCheckInBooking(null)}
      />

      {/* Confirm check-out dialog */}
      <ConfirmDialog
        open={Boolean(confirmCheckOutBooking)}
        title="Xác nhận Check-out trả phòng"
        message={
          confirmCheckOutBooking
            ? `Xác nhận trả Phòng ${confirmCheckOutBooking.room_number} cho khách ${confirmCheckOutBooking.guest_name} (đơn #${confirmCheckOutBooking.id})? ${
                confirmCheckOutBooking.payment_status === 'unpaid'
                  ? 'Hệ thống sẽ tự động xác nhận đã thanh toán và chuyển phòng về trạng thái Phòng trống.'
                  : 'Phòng sẽ được chuyển về trạng thái Phòng trống.'
              }`
            : ''
        }
        confirmLabel="Xác nhận Check-out"
        cancelLabel="Đóng"
        danger={false}
        busy={Boolean(
          confirmCheckOutBooking && actionBusyId === confirmCheckOutBooking.id
        )}
        onConfirm={() =>
          confirmCheckOutBooking &&
          handleUpdateBookingStatus(confirmCheckOutBooking.id, 'completed')
        }
        onClose={() => setConfirmCheckOutBooking(null)}
      />

      {/* Confirm maintenance with upcoming bookings dialog */}
      <ConfirmDialog
        open={Boolean(confirmMaintenanceRoom)}
        title="Xác nhận chuyển phòng sang Bảo trì"
        message={
          confirmMaintenanceRoom
            ? `Phòng ${confirmMaintenanceRoom.room_number} hiện đang có ${confirmMaintenanceRoom.upcoming_bookings_count} đơn đặt sắp tới${
                confirmMaintenanceRoom.next_booking
                  ? ` (gần nhất: đơn #${confirmMaintenanceRoom.next_booking.id} của khách ${confirmMaintenanceRoom.next_booking.guest_name}, nhận phòng ${formatDateVi(confirmMaintenanceRoom.next_booking.check_in)})`
                  : ''
              }. Khi bật Bảo trì, các đơn này sẽ không thể Check-in cho đến khi mở lại phòng. Bạn vẫn muốn tiếp tục?`
            : ''
        }
        confirmLabel="Chuyển sang Bảo trì"
        cancelLabel="Hủy"
        danger
        busy={Boolean(
          confirmMaintenanceRoom &&
            actionBusyId === `room-${confirmMaintenanceRoom.id}`
        )}
        onConfirm={() =>
          confirmMaintenanceRoom &&
          handleStaffRoomStatusChange(confirmMaintenanceRoom.id, 'maintenance')
        }
        onClose={() => setConfirmMaintenanceRoom(null)}
      />

      {/* Confirm cancel booking dialog */}
      <ConfirmDialog
        open={Boolean(confirmCancelBooking)}
        title="Xác nhận hủy đơn đặt phòng"
        message={
          confirmCancelBooking
            ? `Bạn có chắc chắn muốn hủy đơn #${confirmCancelBooking.id} của khách ${confirmCancelBooking.guest_name} (Phòng ${confirmCancelBooking.room_number})?`
            : ''
        }
        confirmLabel="Xác nhận hủy"
        cancelLabel="Đóng"
        danger
        busy={Boolean(confirmCancelBooking && actionBusyId === confirmCancelBooking.id)}
        onConfirm={() =>
          confirmCancelBooking &&
          handleUpdateBookingStatus(confirmCancelBooking.id, 'cancelled')
        }
        onClose={() => setConfirmCancelBooking(null)}
      />

      {/* Confirm no-show booking dialog */}
      <ConfirmDialog
        open={Boolean(confirmNoShowBooking)}
        title="Xác nhận khách không đến"
        message={
          confirmNoShowBooking
            ? `Đánh dấu đơn #${confirmNoShowBooking.id} của khách ${confirmNoShowBooking.guest_name} (Phòng ${confirmNoShowBooking.room_number}) là Không đến? Phòng sẽ được mở lại cho khách khác.`
            : ''
        }
        confirmLabel="Xác nhận không đến"
        cancelLabel="Đóng"
        danger
        busy={Boolean(confirmNoShowBooking && actionBusyId === confirmNoShowBooking.id)}
        onConfirm={() =>
          confirmNoShowBooking &&
          handleUpdateBookingStatus(confirmNoShowBooking.id, 'no_show')
        }
        onClose={() => setConfirmNoShowBooking(null)}
      />

      {/* Walk-in Booking Dialog */}
      <WalkInBookingDialog
        key={walkInOpen ? 'walk-in-open' : 'walk-in-closed'}
        open={walkInOpen}
        rooms={rooms}
        busy={walkInBusy}
        errorMsg={walkInError}
        onSubmit={handleWalkInSubmit}
        onClose={() => setWalkInOpen(false)}
      />

      {/* Booking Payment / Deposit Dialog */}
      <BookingPaymentDialog
        open={Boolean(paymentBooking)}
        booking={paymentBooking}
        onChanged={handlePaymentChanged}
        onClose={() => setPaymentBooking(null)}
      />

      {/* Invoice Modal */}
      <InvoiceModal
        open={Boolean(invoiceBooking)}
        booking={invoiceBooking}
        onClose={() => setInvoiceBooking(null)}
      />

      {/* Booking Charges Dialog */}
      <BookingChargesDialog
        open={Boolean(chargesBooking)}
        booking={chargesBooking}
        onChanged={handleChargesChanged}
        onClose={() => setChargesBooking(null)}
      />

      {/* Booking Modify Dialog */}
      <BookingModifyDialog
        key={`modify-${modifyBookingTarget?.id ?? 'none'}-${modifyBookingTarget ? 'open' : 'closed'}`}
        open={Boolean(modifyBookingTarget)}
        booking={modifyBookingTarget}
        rooms={rooms}
        busy={modifyBusy}
        errorMsg={modifyError}
        onSubmit={handleModifyBookingSubmit}
        onClose={() => setModifyBookingTarget(null)}
      />

      {/* Create/Edit Room Dialog (Admin only) */}
      {isAdmin && (
        <RoomFormDialog
          key={`room-${editingRoom?.id ?? 'new'}-${roomFormOpen ? 'open' : 'closed'}`}
          open={roomFormOpen}
          roomTypes={roomTypes}
          editingRoom={editingRoom}
          busy={roomFormBusy}
          errorMsg={roomFormError}
          onSubmit={handleRoomFormSubmit}
          onClose={() => setRoomFormOpen(false)}
        />
      )}

      {/* Confirm delete room dialog (Admin only) */}
      <ConfirmDialog
        open={Boolean(confirmDeleteRoom)}
        title="Xác nhận xóa phòng"
        message={
          confirmDeleteRoom
            ? `Bạn có chắc chắn muốn xóa Phòng ${confirmDeleteRoom.room_number}? Thao tác này không thể hoàn tác.`
            : ''
        }
        confirmLabel="Xóa phòng"
        cancelLabel="Hủy"
        danger
        busy={deleteRoomBusy}
        onConfirm={handleConfirmDeleteRoom}
        onClose={() => setConfirmDeleteRoom(null)}
      />

      {/* Create/Edit Room Type Dialog (Admin only) */}
      {isAdmin && (
        <RoomTypeFormDialog
          key={`room-type-${editingRoomType?.id ?? 'new'}-${roomTypeFormOpen ? 'open' : 'closed'}`}
          open={roomTypeFormOpen}
          editingRoomType={editingRoomType}
          busy={roomTypeFormBusy}
          errorMsg={roomTypeFormError}
          onSubmit={handleRoomTypeFormSubmit}
          onClose={() => setRoomTypeFormOpen(false)}
        />
      )}

      {/* Confirm delete room type dialog (Admin only) */}
      <ConfirmDialog
        open={Boolean(confirmDeleteRoomType)}
        title="Xác nhận xóa loại phòng"
        message={
          confirmDeleteRoomType
            ? `Bạn có chắc chắn muốn xóa loại phòng "${confirmDeleteRoomType.name}"?`
            : ''
        }
        confirmLabel="Xóa loại phòng"
        cancelLabel="Hủy"
        danger
        busy={deleteRoomTypeBusy}
        onConfirm={handleConfirmDeleteRoomType}
        onClose={() => setConfirmDeleteRoomType(null)}
      />

      {/* Create User Dialog (Admin only) */}
      {isAdmin && (
        <UserFormDialog
          key={userFormOpen ? 'user-open' : 'user-closed'}
          open={userFormOpen}
          busy={userFormBusy}
          errorMsg={userFormError}
          onSubmit={handleCreateUser}
          onClose={() => setUserFormOpen(false)}
        />
      )}

      {/* Confirm lock user account dialog */}
      <ConfirmDialog
        open={Boolean(confirmToggleUser)}
        title="Xác nhận khóa tài khoản"
        message={
          confirmToggleUser
            ? `Bạn có chắc chắn muốn khóa tài khoản ${confirmToggleUser.full_name} (${confirmToggleUser.email})? Người dùng này sẽ không thể đăng nhập cho đến khi được mở khóa.`
            : ''
        }
        confirmLabel="Khóa tài khoản"
        cancelLabel="Hủy"
        danger
        busy={Boolean(confirmToggleUser && userActionBusyId === confirmToggleUser.id)}
        onConfirm={() =>
          confirmToggleUser && handleUpdateUserStatus(confirmToggleUser, 0)
        }
        onClose={() => setConfirmToggleUser(null)}
      />
    </div>
  );
}
