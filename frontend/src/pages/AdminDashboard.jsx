import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { CheckCircle2, Menu, RefreshCw, UserPlus } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/useAuth';
import { UserRoleBadge } from '../components/StatusBadge';
import AdminSidebar from '../components/admin/AdminSidebar';
import { ADMIN_TABS, STAFF_TABS } from '../components/admin/adminConstants';
import ConfirmDialog from '../components/ConfirmDialog';
import RoomFormDialog from '../components/RoomFormDialog';
import RoomTypeFormDialog from '../components/RoomTypeFormDialog';
import UserFormDialog from '../components/UserFormDialog';
import InvoiceModal from '../components/InvoiceModal';
import BookingChargesDialog from '../components/BookingChargesDialog';
import BookingModifyDialog from '../components/BookingModifyDialog';
import BookingPaymentDialog from '../components/BookingPaymentDialog';
import WalkInBookingDialog from '../components/WalkInBookingDialog';
import { addDaysIso, formatDateVi, getTodayIso } from '../utils/dateUtils';
import { useDocumentTitle } from '../utils/useDocumentTitle';

const OverviewTab = lazy(() => import('../components/admin/OverviewTab'));
const BookingsTab = lazy(() => import('../components/admin/BookingsTab'));
const RoomsTab = lazy(() => import('../components/admin/RoomsTab'));
const RoomTypesTab = lazy(() => import('../components/admin/RoomTypesTab'));
const VouchersPricingTab = lazy(() => import('../components/admin/VouchersPricingTab'));
const UsersTab = lazy(() => import('../components/admin/UsersTab'));
const AuditLogsTab = lazy(() => import('../components/admin/AuditLogsTab'));
const RoomTimelineView = lazy(() => import('../components/RoomTimelineView'));

function TabLoadingFallback() {
  return (
    <div
      role="status"
      className="mt-6 flex min-h-[240px] items-center justify-center rounded-xl border border-[#E5E7EB] bg-white p-8 text-sm font-medium text-[#687176] shadow-sm"
    >
      Đang tải nội dung...
    </div>
  );
}

async function fetchDashboardPayload(isAdmin, range) {
  const requests = [api.get('/admin/bookings'), api.get('/admin/rooms')];
  if (isAdmin) {
    requests.push(
      api.get('/admin/stats', { params: { from: range.from, to: range.to } }),
      api.get('/room-types'),
      api.get('/admin/users')
    );
  }
  const results = await Promise.all(requests);
  return {
    bookings: results[0].data.bookings || [],
    rooms: results[1].data.rooms || [],
    stats: isAdmin ? results[2].data.summary || null : null,
    monthlyRevenue: isAdmin ? results[2].data.monthlyRevenue || [] : [],
    bookingsByStatus: isAdmin ? results[2].data.bookingsByStatus || [] : [],
    kpis: isAdmin ? results[2].data.kpis || null : null,
    roomTypes: isAdmin ? results[3].data.room_types || [] : [],
    users: isAdmin ? results[4].data.users || [] : [],
    syncedAt: new Date(),
  };
}

export default function AdminDashboard() {
  const { user: currentUser, isAdmin } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  useDocumentTitle(
    isAdmin ? 'Quản trị Khách sạn — Aurora Hotel' : 'Quầy Lễ tân — Aurora Hotel'
  );

  const allowedTabs = isAdmin ? ADMIN_TABS : STAFF_TABS;
  const defaultTab = isAdmin ? 'overview' : 'bookings';
  const rawTab = searchParams.get('tab');
  const currentView =
    rawTab && allowedTabs.includes(rawTab) ? rawTab : defaultTab;

  useEffect(() => {
    if (rawTab !== null && !allowedTabs.includes(rawTab)) {
      setSearchParams({ tab: defaultTab }, { replace: true });
    }
  }, [rawTab, allowedTabs, defaultTab, setSearchParams]);

  const handleSelectView = useCallback(
    (nextTab) => {
      const safeTab = allowedTabs.includes(nextTab) ? nextTab : defaultTab;
      setSearchParams({ tab: safeTab }, { replace: true });
    },
    [allowedTabs, defaultTab, setSearchParams]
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
  const [simulatorEnabled, setSimulatorEnabled] = useState(false);

  // Dialog states
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [walkInBusy, setWalkInBusy] = useState(false);
  const [walkInError, setWalkInError] = useState('');
  const [paymentBooking, setPaymentBooking] = useState(null);
  const [confirmNoShowBooking, setConfirmNoShowBooking] = useState(null);
  const [confirmCancelBooking, setConfirmCancelBooking] = useState(null);
  const [confirmCheckInBooking, setConfirmCheckInBooking] = useState(null);
  const [confirmDirtyCheckIn, setConfirmDirtyCheckIn] = useState(null);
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

  const didMountRef = useRef(false);
  const kpiRequestSeqRef = useRef(0);
  const reportRangeRef = useRef({ from: reportFrom, to: reportTo });
  const isOverlayOrBusyRef = useRef(false);

  const closeMobileDrawer = useCallback(() => {
    setMobileDrawerOpen(false);
  }, []);

  const applyDashboardPayload = useCallback(
    (payload) => {
      setBookings(payload.bookings);
      setRooms(payload.rooms);
      if (isAdmin) {
        setStats(payload.stats);
        setMonthlyRevenue(payload.monthlyRevenue);
        setBookingsByStatus(payload.bookingsByStatus);
        setKpis(payload.kpis);
        setRoomTypes(payload.roomTypes);
        setUsers(payload.users);
      }
      setLastSyncedAt(payload.syncedAt);
    },
    [isAdmin]
  );

  const loadDashboardData = useCallback(
    async ({ silent = false } = {}) => {
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      try {
        const payload = await fetchDashboardPayload(
          isAdmin,
          reportRangeRef.current
        );
        applyDashboardPayload(payload);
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
    [isAdmin, applyDashboardPayload]
  );

  // Initial mount fetch (async IIFE with cancelled flag to avoid setState in effect)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const payload = await fetchDashboardPayload(
          isAdmin,
          reportRangeRef.current
        );
        if (!cancelled) {
          applyDashboardPayload(payload);
        }
      } catch (err) {
        if (!cancelled) {
          setFeedback({
            type: 'error',
            text: err.response?.data?.message || 'Không thể tải dữ liệu quản trị.',
          });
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
  }, [isAdmin, applyDashboardPayload]);

  // Fetch VietQR config once asynchronously on mount to know if webhook simulator is enabled
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await api.get('/payments/vietqr-config');
        if (!cancelled) {
          setSimulatorEnabled(Boolean(res.data?.simulator_enabled));
        }
      } catch {
        // Keep simulator disabled if config endpoint is unavailable
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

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
        confirmDirtyCheckIn ||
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
    confirmDirtyCheckIn,
    confirmCheckOutBooking,
    confirmMaintenanceRoom,
    confirmDeleteRoom,
    confirmDeleteRoomType,
    confirmToggleUser,
    invoiceBooking,
    chargesBooking,
    modifyBookingTarget,
  ]);

  // Silent background refresh when switching tabs
  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return undefined;
    }
    let cancelled = false;
    (async () => {
      try {
        const payload = await fetchDashboardPayload(
          isAdmin,
          reportRangeRef.current
        );
        if (!cancelled) {
          applyDashboardPayload(payload);
        }
      } catch {
        // Silent background refresh ignores transient errors
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [currentView, isAdmin, applyDashboardPayload]);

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

  const handleUpdateBookingStatus = async (bookingId, nextStatus, extraOptions = {}) => {
    setActionBusyId(bookingId);
    setFeedback({ type: '', text: '' });
    try {
      const res = await api.patch(`/admin/bookings/${bookingId}/status`, {
        status: nextStatus,
        ...extraOptions,
      });
      notify('success', res.data.message || 'Cập nhật trạng thái thành công.');
      setConfirmCancelBooking(null);
      setConfirmNoShowBooking(null);
      setConfirmCheckInBooking(null);
      setConfirmDirtyCheckIn(null);
      setConfirmCheckOutBooking(null);
      await loadDashboardData({ silent: true });
    } catch (err) {
      if (
        nextStatus === 'checked_in' &&
        err.response?.status === 409 &&
        err.response?.data?.code === 'ROOM_NOT_CLEAN'
      ) {
        setConfirmCheckInBooking(null);
        setConfirmDirtyCheckIn({
          bookingId,
          housekeepingStatus: err.response.data.housekeeping_status,
          message:
            err.response.data.message ||
            'Phòng hiện chưa sạch (cần dọn/đang kiểm tra). Bạn có muốn bỏ qua cảnh báo để Check-in ngay?',
        });
        return;
      }
      notify(
        'error',
        err.response?.data?.message || 'Không thể cập nhật trạng thái đơn.'
      );
    } finally {
      setActionBusyId(null);
    }
  };

  const handleSimulateWebhook = async (booking) => {
    if (!booking) return;
    setActionBusyId(booking.id);
    setFeedback({ type: '', text: '' });
    try {
      const res = await api.post(`/admin/bookings/${booking.id}/simulate-webhook`);
      notify(
        'success',
        res.data?.message ||
          `Đã xác nhận thanh toán VietQR tự động cho đơn #${booking.id}.`
      );
      await loadDashboardData({ silent: true });
    } catch (err) {
      notify(
        'error',
        err.response?.data?.message || 'Không thể giả lập webhook thanh toán QR.'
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
    handleSelectView('bookings');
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

  const handleUpdateHousekeeping = async (roomId, nextStatus) => {
    setActionBusyId(`hk-${roomId}`);
    setFeedback({ type: '', text: '' });
    try {
      const res = await api.patch(`/admin/rooms/${roomId}/housekeeping`, {
        housekeeping_status: nextStatus,
      });
      notify(
        'success',
        res.data?.message || 'Đã cập nhật trạng thái vệ sinh phòng.'
      );
      await loadDashboardData({ silent: true });
    } catch (err) {
      notify(
        'error',
        err.response?.data?.message || 'Không thể cập nhật trạng thái vệ sinh phòng.'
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

  const pendingBookings = bookings.filter((b) => b.status === 'pending');

  return (
    <div className="min-h-[calc(100dvh-4rem)] bg-[#F7F9FA]">
      <AdminSidebar
        isAdmin={isAdmin}
        currentUser={currentUser}
        activeView={currentView}
        bookingsCount={bookings.length}
        roomsCount={rooms.length}
        roomTypesCount={roomTypes.length}
        usersCount={users.length}
        mobileDrawerOpen={mobileDrawerOpen}
        onSelectView={handleSelectView}
        onCloseMobile={closeMobileDrawer}
      />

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

          {/* Lazy-loaded Tab Views */}
          <Suspense fallback={<TabLoadingFallback />}>
            {currentView === 'overview' && isAdmin && (
              <OverviewTab
                stats={stats}
                kpis={kpis}
                reportFrom={reportFrom}
                reportTo={reportTo}
                kpiLoading={kpiLoading}
                exportingType={exportingType}
                monthlyRevenue={monthlyRevenue}
                bookingsByStatus={bookingsByStatus}
                pendingBookings={pendingBookings}
                rooms={rooms}
                actionBusyId={actionBusyId}
                onReportRangeChange={handleReportRangeChange}
                onExportCsv={handleExportCsv}
                onSelectView={handleSelectView}
                onApproveBooking={(id) =>
                  handleUpdateBookingStatus(id, 'confirmed')
                }
              />
            )}

            {currentView === 'bookings' && (
              <BookingsTab
                bookings={bookings}
                loading={loading}
                todayIso={todayIso}
                statusFilter={statusFilter}
                scheduleFilter={scheduleFilter}
                searchTerm={searchTerm}
                actionBusyId={actionBusyId}
                onStatusFilterChange={setStatusFilter}
                onScheduleFilterChange={setScheduleFilter}
                onSearchTermChange={setSearchTerm}
                onOpenWalkIn={handleOpenWalkIn}
                onApproveBooking={(id) =>
                  handleUpdateBookingStatus(id, 'confirmed')
                }
                onRequestCheckIn={requestCheckIn}
                onRequestCheckOut={requestCheckOut}
                onOpenPayment={setPaymentBooking}
                onOpenCharges={setChargesBooking}
                onOpenModify={handleOpenModifyBooking}
                onOpenInvoice={setInvoiceBooking}
                onRequestNoShow={setConfirmNoShowBooking}
                onRequestCancel={setConfirmCancelBooking}
                simulatorEnabled={simulatorEnabled}
                onSimulateWebhook={handleSimulateWebhook}
              />
            )}

            {currentView === 'rooms' && (
              <RoomsTab
                isAdmin={isAdmin}
                rooms={rooms}
                bookings={bookings}
                todayIso={todayIso}
                actionBusyId={actionBusyId}
                onOpenCreateRoom={handleOpenCreateRoom}
                onOpenEditRoom={handleOpenEditRoom}
                onRequestDeleteRoom={setConfirmDeleteRoom}
                onRequestCheckIn={requestCheckIn}
                onRequestCheckOut={requestCheckOut}
                onRequestToggleMaintenance={requestToggleMaintenance}
                onChangeRoomStatus={handleStaffRoomStatusChange}
                onUpdateHousekeeping={handleUpdateHousekeeping}
                onOpenCharges={setChargesBooking}
                onOpenModify={handleOpenModifyBooking}
                onOpenInvoice={setInvoiceBooking}
              />
            )}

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

            {currentView === 'room_types' && isAdmin && (
              <RoomTypesTab
                roomTypes={roomTypes}
                onOpenCreateRoomType={handleOpenCreateRoomType}
                onOpenEditRoomType={handleOpenEditRoomType}
                onRequestDeleteRoomType={setConfirmDeleteRoomType}
              />
            )}

            {currentView === 'vouchers' && isAdmin && (
              <VouchersPricingTab roomTypes={roomTypes} />
            )}

            {currentView === 'users' && isAdmin && (
              <UsersTab
                users={users}
                currentUser={currentUser}
                userRoleFilter={userRoleFilter}
                userSearch={userSearch}
                userActionBusyId={userActionBusyId}
                onUserRoleFilterChange={setUserRoleFilter}
                onUserSearchChange={setUserSearch}
                onOpenCreateUser={() => {
                  setUserFormError('');
                  setUserFormOpen(true);
                }}
                onChangeUserRole={handleChangeUserRole}
                onRequestLockUser={setConfirmToggleUser}
                onUnlockUser={(u) => handleUpdateUserStatus(u, 1)}
              />
            )}

            {currentView === 'audit_logs' && isAdmin && <AuditLogsTab />}
          </Suspense>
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

      {/* Confirm forced check-in when room is dirty / inspecting */}
      <ConfirmDialog
        open={Boolean(confirmDirtyCheckIn)}
        title="Cảnh báo: Phòng chưa sẵn sàng vệ sinh"
        message={confirmDirtyCheckIn?.message || ''}
        confirmLabel="Vẫn Check-in (bỏ qua cảnh báo)"
        cancelLabel="Hủy để dọn phòng"
        danger
        busy={Boolean(
          confirmDirtyCheckIn && actionBusyId === confirmDirtyCheckIn.bookingId
        )}
        onConfirm={() =>
          confirmDirtyCheckIn &&
          handleUpdateBookingStatus(
            confirmDirtyCheckIn.bookingId,
            'checked_in',
            { force_dirty_checkin: true }
          )
        }
        onClose={() => setConfirmDirtyCheckIn(null)}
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
