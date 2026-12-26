import { useId } from 'react';
import { Lock, Search, Unlock, UserPlus } from 'lucide-react';
import { UserAccountStatusBadge, UserRoleBadge } from '../StatusBadge';
import { formatDateVi } from '../../utils/dateUtils';

export default function UsersTab({
  users,
  currentUser,
  userRoleFilter,
  userSearch,
  userActionBusyId,
  onUserRoleFilterChange,
  onUserSearchChange,
  onOpenCreateUser,
  onChangeUserRole,
  onRequestLockUser,
  onUnlockUser,
}) {
  const usersTableTitleId = useId();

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

  return (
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
              onChange={(e) => onUserSearchChange(e.target.value)}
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
              onChange={(e) => onUserRoleFilterChange(e.target.value)}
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
          onClick={onOpenCreateUser}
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
                    <td
                      data-label="SĐT"
                      className="tabular-nums text-[#687176]"
                    >
                      {u.phone || '—'}
                    </td>
                    <td data-label="Vai trò">
                      <UserRoleBadge role={u.role} />
                    </td>
                    <td data-label="Trạng thái">
                      <UserAccountStatusBadge isActive={u.is_active} />
                    </td>
                    <td
                      data-label="Ngày tạo"
                      className="tabular-nums text-[#687176]"
                    >
                      {formatDateVi(u.created_at)}
                    </td>
                    <td data-label="Thao tác">
                      <div className="flex flex-wrap items-center justify-end gap-2 sm:justify-start">
                        <select
                          aria-label={`Đổi vai trò của ${u.full_name}`}
                          disabled={isSelf || busy}
                          value={u.role}
                          onChange={(e) => onChangeUserRole(u.id, e.target.value)}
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
                            isActive ? onRequestLockUser(u) : onUnlockUser(u)
                          }
                          className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                            isActive
                              ? 'border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                              : 'border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                          }`}
                        >
                          {isActive ? (
                            <>
                              <Lock
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              <span>Khóa</span>
                            </>
                          ) : (
                            <>
                              <Unlock
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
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
  );
}
