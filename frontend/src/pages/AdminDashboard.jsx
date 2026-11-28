import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  ArrowLeft,
  BedDouble,
  Building2,
  CalendarCheck,
  CheckCircle2,
  ClipboardList,
  CreditCard,
  DollarSign,
  DoorOpen,
  KeyRound,
  Layers,
  LayoutDashboard,
  Lock,
  Menu,
  Pencil,
  Plus,
  Printer,
  Search,
  Sparkles,
  Trash2,
  Unlock,
  User,
  UserPlus,
  Users,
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
import { formatCurrencyVnd, formatDateVi } from '../utils/dateUtils';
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
];

const STATUS_CHART_COLORS = {
  pending: '#D97706',
  confirmed: '#0194F3',
  checked_in: '#4F46E5',
  completed: '#059669',
  cancelled: '#E11D48',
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
  const [searchTerm, setSearchTerm] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState('all');
  const [userSearch, setUserSearch] = useState('');
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const [stats, setStats] = useState(null);
  const [monthlyRevenue, setMonthlyRevenue] = useState([]);
  const [bookingsByStatus, setBookingsByStatus] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [roomTypes, setRoomTypes] = useState([]);
  const [users, setUsers] = useState([]);

  const [loading, setLoading] = useState(true);
  const [actionBusyId, setActionBusyId] = useState(null);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  // Dialog states
  const [confirmCancelBooking, setConfirmCancelBooking] = useState(null);
  const [invoiceBooking, setInvoiceBooking] = useState(null);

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
    async (filterStatus = statusFilter) => {
      setLoading(true);
      try {
        const requests = [
          api.get('/admin/bookings', {
            params: filterStatus !== 'all' ? { status: filterStatus } : {},
          }),
          api.get('/admin/rooms'),
        ];

        if (isAdmin) {
          requests.push(
            api.get('/admin/stats'),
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
          setRoomTypes(results[3].data.room_types || []);
          setUsers(results[4].data.users || []);
        }
      } catch (err) {
        setFeedback({
          type: 'error',
          text: err.response?.data?.message || 'Không thể tải dữ liệu quản trị.',
        });
      } finally {
        setLoading(false);
      }
    },
    [isAdmin, statusFilter]
  );

  useEffect(() => {
    loadDashboardData(statusFilter);
  }, [loadDashboardData, statusFilter]);

  const notify = useCallback((type, text) => {
    setFeedback({ type, text });
    if (type === 'success') toast.success(text);
    else if (type === 'error') toast.error(text);
  }, []);

  const handleUpdateBookingStatus = async (bookingId, nextStatus) => {
    setActionBusyId(bookingId);
    setFeedback({ type: '', text: '' });
    try {
      const res = await api.patch(`/admin/bookings/${bookingId}/status`, {
        status: nextStatus,
      });
      notify('success', res.data.message || 'Cập nhật trạng thái thành công.');
      setConfirmCancelBooking(null);
      await loadDashboardData(statusFilter);
    } catch (err) {
      notify(
        'error',
        err.response?.data?.message || 'Không thể cập nhật trạng thái đơn.'
      );
    } finally {
      setActionBusyId(null);
    }
  };

  const handleConfirmPayment = async (bookingId) => {
    setActionBusyId(bookingId);
    setFeedback({ type: '', text: '' });
    try {
      const res = await api.patch(`/admin/bookings/${bookingId}/payment`, {
        status: 'paid',
      });
      notify('success', res.data.message || 'Đã xác nhận thanh toán.');
      await loadDashboardData(statusFilter);
    } catch (err) {
      notify(
        'error',
        err.response?.data?.message || 'Không thể cập nhật thanh toán.'
      );
    } finally {
      setActionBusyId(null);
    }
  };

  const handleStaffRoomStatusChange = async (roomId, nextStatus) => {
    setActionBusyId(`room-${roomId}`);
    setFeedback({ type: '', text: '' });
    try {
      const res = await api.patch(`/admin/rooms/${roomId}/status`, {
        status: nextStatus,
      });
      notify('success', res.data.message || 'Đã cập nhật trạng thái phòng.');
      await loadDashboardData(statusFilter);
    } catch (err) {
      notify(
        'error',
        err.response?.data?.message || 'Không thể đổi trạng thái phòng.'
      );
    } finally {
      setActionBusyId(null);
    }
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
      await loadDashboardData(statusFilter);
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
      await loadDashboardData(statusFilter);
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
      await loadDashboardData(statusFilter);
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
      await loadDashboardData(statusFilter);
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
      await loadDashboardData(statusFilter);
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
      await loadDashboardData(statusFilter);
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
      await loadDashboardData(statusFilter);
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

  const normalizedQuery = searchTerm.trim().toLowerCase();
  const visibleBookings = normalizedQuery
    ? bookings.filter((b) =>
        [
          `#${b.id}`,
          b.guest_name,
          b.guest_email,
          b.room_number,
          b.room_type_name,
        ].some((val) => String(val || '').toLowerCase().includes(normalizedQuery))
      )
    : bookings;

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
          {/* Header + Mobile Sidebar Trigger */}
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
                  <p className="mt-3 tabular-nums text-xl font-extrabold text-[#FF5E1F] sm:text-[1.35rem]">
                    {formatCurrencyVnd(stats?.paid_revenue ?? 0)}
                  </p>
                  <p className="mt-1 text-xs text-[#687176]">
                    Tổng số đơn trên hệ thống: {stats?.total_bookings ?? 0}
                  </p>
                </div>
              </div>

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

                <div className="relative w-full lg:w-72">
                  <label htmlFor="admin-booking-search" className="visually-hidden">
                    Tìm đơn đặt phòng theo mã, tên khách hoặc số phòng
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
                    placeholder="Tìm mã đơn, tên khách, phòng..."
                    className="form-control w-full pl-9 text-sm"
                  />
                </div>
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
                                <p className="font-semibold text-[#03121A]">
                                  {b.guest_name}
                                </p>
                                <p className="text-xs text-[#687176]">
                                  {b.guest_email}
                                  {b.guest_phone ? ` (${b.guest_phone})` : ''}
                                </p>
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
                              className="tabular-nums font-bold text-[#FF5E1F] whitespace-nowrap"
                            >
                              {formatCurrencyVnd(b.total_price)}
                            </td>
                            <td data-label="Thanh toán">
                              <div className="flex flex-col items-end gap-1 sm:items-start">
                                <PaymentStatusBadge status={b.payment_status} />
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

                                {(b.status === 'pending' || b.status === 'confirmed') && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                      handleUpdateBookingStatus(b.id, 'checked_in')
                                    }
                                    className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
                                  >
                                    <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                                    Check-in
                                  </button>
                                )}

                                {b.status === 'checked_in' && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                      handleUpdateBookingStatus(b.id, 'completed')
                                    }
                                    className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                                  >
                                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                                    Check-out
                                  </button>
                                )}

                                {b.payment_status === 'unpaid' &&
                                  b.status !== 'cancelled' && (
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => handleConfirmPayment(b.id)}
                                      className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-[#FF5E1F] px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#E04F16] disabled:opacity-50"
                                    >
                                      <CreditCard
                                        className="h-3.5 w-3.5"
                                        aria-hidden="true"
                                      />
                                      Thanh toán
                                    </button>
                                  )}

                                <button
                                  type="button"
                                  onClick={() => setInvoiceBooking(b)}
                                  className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#03121A] transition hover:border-[#0194F3]/40 hover:bg-[#ECF8FF] hover:text-[#007CE8]"
                                >
                                  <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                                  In hóa đơn
                                </button>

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
                    {isAdmin
                      ? 'Thêm phòng mới, đổi hạng phòng hoặc chuyển trạng thái bảo trì'
                      : 'Theo dõi và cập nhật nhanh trạng thái sẵn sàng / đang có khách / bảo trì'}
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
                      <th scope="col">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rooms.map((room) => {
                      const roomBusy = actionBusyId === `room-${room.id}`;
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
                          <td data-label="Thao tác">
                            {isAdmin ? (
                              <div className="flex flex-wrap justify-end gap-2 sm:justify-start">
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditRoom(room)}
                                  aria-label={`Chỉnh sửa Phòng ${room.room_number}`}
                                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs font-semibold text-[#03121A] transition hover:border-[#0194F3]/40 hover:bg-[#ECF8FF] hover:text-[#007CE8]"
                                >
                                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                  Sửa
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteRoom(room)}
                                  aria-label={`Xóa Phòng ${room.room_number}`}
                                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
                                >
                                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  Xóa
                                </button>
                              </div>
                            ) : (
                              <select
                                aria-label={`Đổi trạng thái Phòng ${room.room_number}`}
                                disabled={roomBusy}
                                value={room.status}
                                onChange={(e) =>
                                  handleStaffRoomStatusChange(room.id, e.target.value)
                                }
                                className="rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#03121A] disabled:opacity-50"
                              >
                                <option value="available">Phòng trống</option>
                                <option value="occupied">Đang có khách</option>
                                <option value="maintenance">Đang bảo trì</option>
                              </select>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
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

      {/* Invoice Modal */}
      <InvoiceModal
        open={Boolean(invoiceBooking)}
        booking={invoiceBooking}
        onClose={() => setInvoiceBooking(null)}
      />

      {/* Create/Edit Room Dialog (Admin only) */}
      {isAdmin && (
        <RoomFormDialog
          key={`${editingRoom?.id ?? 'new'}-${roomFormOpen ? 'open' : 'closed'}`}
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
          key={`${editingRoomType?.id ?? 'new'}-${roomTypeFormOpen ? 'open' : 'closed'}`}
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
