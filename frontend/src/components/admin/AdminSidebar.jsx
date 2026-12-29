import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  BedDouble,
  Building2,
  CalendarCheck,
  CalendarRange,
  History,
  Layers,
  LayoutDashboard,
  Tag,
  User,
  Users,
  X,
} from 'lucide-react';
import { UserRoleBadge } from '../StatusBadge';
import { attachDialogLightDismissFallback } from '../../utils/polyfills';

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
            <span className="flex items-center gap-2.5 whitespace-nowrap">
              <CalendarCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Đơn đặt phòng</span>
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
            <span className="flex items-center gap-2.5 whitespace-nowrap">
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
              <span className="flex items-center gap-2.5 whitespace-nowrap">
                <Layers className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Loại phòng</span>
              </span>
              <span className={pillClass(activeView === 'room_types')}>
                {roomTypesCount}
              </span>
            </button>
          )}

          {isAdmin && (
            <button
              type="button"
              aria-current={activeView === 'vouchers' ? 'page' : undefined}
              onClick={() => {
                onSelectView('vouchers');
                onCloseMobile?.();
              }}
              className={navBtnClass(activeView === 'vouchers')}
            >
              <span className="flex items-center gap-2.5">
                <Tag className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Khuyến mãi &amp; Giá</span>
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
              <span className="flex items-center gap-2.5 whitespace-nowrap">
                <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Người dùng</span>
              </span>
              <span className={pillClass(activeView === 'users')}>
                {usersCount}
              </span>
            </button>
          )}

          {isAdmin && (
            <button
              type="button"
              aria-current={activeView === 'audit_logs' ? 'page' : undefined}
              onClick={() => {
                onSelectView('audit_logs');
                onCloseMobile?.();
              }}
              className={navBtnClass(activeView === 'audit_logs')}
            >
              <span className="flex items-center gap-2.5">
                <History className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Nhật ký hệ thống</span>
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

export default function AdminSidebar({
  isAdmin,
  currentUser,
  activeView,
  bookingsCount,
  roomsCount,
  roomTypesCount,
  usersCount,
  mobileDrawerOpen,
  onSelectView,
  onCloseMobile,
}) {
  const drawerRef = useRef(null);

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
      onCloseMobile();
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
  }, [onCloseMobile]);

  return (
    <>
      {/* Fixed Left Sidebar (Desktop) */}
      <aside
        aria-label="Thanh điều hướng quản trị"
        className="hidden lg:fixed lg:top-16 lg:bottom-0 lg:start-0 lg:z-30 lg:block lg:w-64 lg:overflow-y-auto lg:border-e lg:border-[#E5E7EB] lg:bg-white"
      >
        <SidebarContent
          isAdmin={isAdmin}
          currentUser={currentUser}
          activeView={activeView}
          bookingsCount={bookingsCount}
          roomsCount={roomsCount}
          roomTypesCount={roomTypesCount}
          usersCount={usersCount}
          onSelectView={onSelectView}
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
          activeView={activeView}
          bookingsCount={bookingsCount}
          roomsCount={roomsCount}
          roomTypesCount={roomTypesCount}
          usersCount={usersCount}
          onSelectView={onSelectView}
          onCloseMobile={onCloseMobile}
        />
      </dialog>
    </>
  );
}
