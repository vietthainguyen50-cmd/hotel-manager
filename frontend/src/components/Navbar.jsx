import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Building2,
  CalendarCheck2,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  User,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getImageUrl } from '../utils/image';

function NavUserAvatar({ avatarUrl }) {
  const [failed, setFailed] = useState(false);

  if (avatarUrl && !failed) {
    return (
      <img
        src={getImageUrl(avatarUrl)}
        alt=""
        onError={() => setFailed(true)}
        className="h-7 w-7 shrink-0 rounded-full border border-[#0194F3]/30 object-cover"
      />
    );
  }

  return <User className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
}

export default function Navbar() {
  const { user, isAuthenticated, isAdmin, isStaff, canAccessDashboard, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const headerRef = useRef(null);
  const innerRef = useRef(null);
  const menuRef = useRef(null);
  const lastWidthRef = useRef(0);
  const rafRef = useRef(null);

  const closeMenuPopover = () => {
    const menu = menuRef.current;
    if (!menu) return;
    if (menu.hasAttribute('popover') && menu.matches(':popover-open')) {
      menu.hidePopover?.();
    }
  };

  useEffect(() => {
    closeMenuPopover();
  }, [location.pathname]);

  useEffect(() => {
    const header = headerRef.current;
    const inner = innerRef.current;
    const menu = menuRef.current;
    if (!header || !inner || !menu) return undefined;

    const measure = (force = false) => {
      const currentWidth = header.clientWidth;
      const wasWide = header.classList.contains('is-wide');
      if (!force && !wasWide && currentWidth <= lastWidthRef.current) {
        return;
      }
      lastWidthRef.current = currentWidth;

      const wasOpen = menu.hasAttribute('popover') && menu.matches(':popover-open');

      header.classList.add('is-measuring');
      header.classList.add('is-wide');
      menu.removeAttribute('popover');

      const fits = inner.scrollWidth <= inner.clientWidth + 1;

      if (fits) {
        header.classList.add('is-wide');
        menu.removeAttribute('popover');
      } else {
        header.classList.remove('is-wide');
        menu.setAttribute('popover', 'auto');
        if (wasOpen) {
          try {
            menu.showPopover?.();
          } catch {
            // Bo qua neu popover chua san sang trong top layer
          }
        }
      }

      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(() => {
        header.classList.remove('is-measuring');
      });
    };

    measure(true);

    const observer = new ResizeObserver(() => measure(false));
    observer.observe(header);
    observer.observe(menu);

    return () => {
      observer.disconnect();
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [isAuthenticated, canAccessDashboard, user?.full_name, user?.role, user?.avatar_url]);

  const roleLabel = isAdmin ? 'Quản trị viên' : isStaff ? 'Lễ tân' : 'Khách hàng';

  const handleLogout = () => {
    closeMenuPopover();
    logout();
    navigate('/');
  };

  return (
    <header ref={headerRef} className="site-header">
      <a href="#main-content" className="skip-link visually-hidden">
        Bỏ qua điều hướng chính
      </a>

      <div className="header-bar">
        <div
          ref={innerRef}
          className="header-inner mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6"
        >
          <Link
            to="/"
            className="flex items-center gap-2.5 text-[#03121A] no-underline"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0194F3] text-white shadow-xs">
              <Building2 className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="flex flex-col leading-tight">
              <span className="text-base font-extrabold tracking-tight text-[#03121A] sm:text-lg">
                Aurora Hotel
              </span>
              <span className="text-[11px] font-medium text-[#687176]">
                Đặt phòng khách sạn
              </span>
            </span>
          </Link>

          <nav className="site-nav flex items-center" aria-label="Điều hướng chính">
            <button
              className="menu-button inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-sm font-semibold text-[#03121A] hover:bg-[#ECF8FF] hover:text-[#007CE8]"
              type="button"
              popoverTarget="site-menu"
              popoverTargetAction="toggle"
              aria-controls="site-menu"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
              <span>Menu</span>
            </button>

            <ul id="site-menu" ref={menuRef} className="site-menu list-none">
              <li>
                <NavLink to="/" end className="nav-link" onClick={closeMenuPopover}>
                  <span>Danh sách phòng</span>
                </NavLink>
              </li>

              {isAuthenticated && (
                <li>
                  <NavLink
                    to="/my-bookings"
                    className="nav-link"
                    onClick={closeMenuPopover}
                  >
                    <CalendarCheck2 className="h-4 w-4" aria-hidden="true" />
                    <span>Đơn đặt phòng của tôi</span>
                  </NavLink>
                </li>
              )}

              {canAccessDashboard && (
                <li>
                  <NavLink to="/admin" className="nav-link" onClick={closeMenuPopover}>
                    <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
                    <span>Quản trị</span>
                  </NavLink>
                </li>
              )}

              {!isAuthenticated ? (
                <>
                  <li>
                    <NavLink
                      to="/login"
                      className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#0194F3]/35 bg-white px-4 py-2 text-sm font-semibold text-[#0194F3] no-underline transition hover:border-[#0194F3] hover:bg-[#ECF8FF] hover:text-[#007CE8] aria-[current=page]:border-[#0194F3] aria-[current=page]:bg-[#ECF8FF] aria-[current=page]:text-[#007CE8]"
                      onClick={closeMenuPopover}
                    >
                      <LogIn className="h-4 w-4" aria-hidden="true" />
                      <span>Đăng nhập</span>
                    </NavLink>
                  </li>
                  <li>
                    <NavLink
                      to="/register"
                      className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#0194F3] px-4 py-2 text-sm font-semibold text-white no-underline transition hover:bg-[#007CE8]"
                      onClick={closeMenuPopover}
                    >
                      <UserPlus className="h-4 w-4" aria-hidden="true" />
                      <span>Đăng ký</span>
                    </NavLink>
                  </li>
                </>
              ) : (
                <li className="flex flex-wrap items-center gap-2 border-t border-[#E5E7EB] pt-2 lg:border-t-0 lg:border-s lg:pt-0 lg:ps-3">
                  <NavLink
                    to="/profile"
                    onClick={closeMenuPopover}
                    title="Hồ sơ cá nhân"
                    className="inline-flex min-h-[38px] items-center gap-2 rounded-full bg-[#ECF8FF] px-3 py-1.5 text-xs font-semibold text-[#007CE8] no-underline transition hover:bg-[#0194F3]/15 aria-[current=page]:ring-2 aria-[current=page]:ring-[#0194F3]"
                  >
                    <NavUserAvatar
                      key={user.avatar_url || 'default'}
                      avatarUrl={user.avatar_url}
                    />
                    <span>
                      {user.full_name} ({roleLabel})
                    </span>
                  </NavLink>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 text-sm font-medium text-[#03121A] transition hover:border-[#0194F3]/40 hover:bg-[#ECF8FF] hover:text-[#007CE8]"
                  >
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    <span>Đăng xuất</span>
                  </button>
                </li>
              )}
            </ul>
          </nav>
        </div>
      </div>
    </header>
  );
}
