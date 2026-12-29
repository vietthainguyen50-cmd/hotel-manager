import { useCallback, useEffect, useId, useState } from 'react';
import toast from 'react-hot-toast';
import { History, RefreshCw, Search } from 'lucide-react';
import api from '../../services/api';
import { UserRoleBadge } from '../StatusBadge';

const ENTITY_FILTER_OPTIONS = [
  { key: 'all', label: 'Tất cả đối tượng' },
  { key: 'booking', label: 'Đơn đặt phòng' },
  { key: 'room', label: 'Phòng' },
  { key: 'user', label: 'Người dùng' },
  { key: 'voucher', label: 'Mã giảm giá' },
  { key: 'pricing_rule', label: 'Quy tắc giá' },
  { key: 'review', label: 'Đánh giá' },
  { key: 'system', label: 'Hệ thống' },
];

const ENTITY_BADGE_MAP = {
  booking: {
    label: 'Đơn đặt',
    classes: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  room: {
    label: 'Phòng',
    classes: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  user: {
    label: 'Người dùng',
    classes: 'bg-purple-50 text-purple-700 border-purple-200',
  },
  voucher: {
    label: 'Voucher',
    classes: 'bg-pink-50 text-pink-700 border-pink-200',
  },
  pricing_rule: {
    label: 'Quy tắc giá',
    classes: 'bg-orange-50 text-orange-700 border-orange-200',
  },
  review: {
    label: 'Đánh giá',
    classes: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  system: {
    label: 'Hệ thống',
    classes: 'bg-slate-50 text-slate-700 border-slate-200',
  },
};

function formatAuditTimestamp(raw) {
  if (!raw) return '—';
  const normalized = String(raw).includes('T')
    ? String(raw)
    : `${String(raw).replace(' ', 'T')}Z`;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return String(raw);
  return d.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function getActionBadgeClasses(action) {
  const act = String(action || '');
  if (act.includes('delete')) return 'bg-rose-50 text-rose-700 border-rose-200';
  if (act.includes('create') || act.includes('walk_in') || act.includes('add'))
    return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  if (act.includes('webhook'))
    return 'bg-indigo-50 text-indigo-700 border-indigo-200';
  if (act.includes('housekeeping'))
    return 'bg-sky-50 text-sky-700 border-sky-200';
  return 'bg-slate-100 text-slate-700 border-slate-200';
}

export default function AuditLogsTab() {
  const titleId = useId();
  const [logs, setLogs] = useState([]);
  const [entityType, setEntityType] = useState('all');
  const [actionQuery, setActionQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchLogs = useCallback(async ({ entity, action, silent = false }) => {
    if (silent) setRefreshing(true);
    try {
      const params = { limit: 100 };
      if (entity && entity !== 'all') params.entity_type = entity;
      if (action && action.trim()) params.action = action.trim();
      const res = await api.get('/admin/audit-logs', { params });
      setLogs(res.data.logs || []);
    } catch (err) {
      toast.error(
        err.response?.data?.message || 'Không thể tải nhật ký hoạt động.'
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const params = { limit: 100 };
        if (entityType !== 'all') params.entity_type = entityType;
        if (actionQuery.trim()) params.action = actionQuery.trim();
        const res = await api.get('/admin/audit-logs', { params });
        if (!cancelled) {
          setLogs(res.data.logs || []);
        }
      } catch (err) {
        if (!cancelled) {
          toast.error(
            err.response?.data?.message || 'Không thể tải nhật ký hoạt động.'
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }, 200);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [entityType, actionQuery]);

  return (
    <section className="mt-6" aria-labelledby={titleId}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#ECF8FF] text-[#0194F3]">
            <History className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 id={titleId} className="text-lg font-bold text-[#03121A]">
              Nhật ký hệ thống ({logs.length})
            </h2>
            <p className="text-sm text-[#687176]">
              Theo dõi 100 thao tác quản trị và lễ tân gần nhất (thanh toán, phòng, đặt phòng, voucher, tài khoản)
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={refreshing || loading}
          onClick={() =>
            fetchLogs({ entity: entityType, action: actionQuery, silent: true })
          }
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-white px-3.5 py-2 text-xs font-semibold text-[#03121A] shadow-xs transition hover:border-[#0194F3]/40 hover:bg-[#ECF8FF] hover:text-[#007CE8] disabled:opacity-60"
        >
          <RefreshCw
            className={`h-4 w-4 ${refreshing ? 'animate-spin text-[#0194F3]' : ''}`}
            aria-hidden="true"
          />
          <span>{refreshing ? 'Đang tải...' : 'Làm mới'}</span>
        </button>
      </div>

      {/* Filters */}
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative w-full sm:w-72">
          <label htmlFor="audit-action-search" className="visually-hidden">
            Tìm theo mã hành động
          </label>
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#687176]"
            aria-hidden="true"
          />
          <input
            id="audit-action-search"
            type="search"
            value={actionQuery}
            onChange={(e) => setActionQuery(e.target.value)}
            placeholder="Lọc action (vd: payment, room, voucher)..."
            className="form-control w-full pl-9 text-sm"
          />
        </div>

        <div>
          <label htmlFor="audit-entity-filter" className="visually-hidden">
            Lọc theo loại đối tượng
          </label>
          <select
            id="audit-entity-filter"
            value={entityType}
            onChange={(e) => setEntityType(e.target.value)}
            className="form-control text-sm"
          >
            {ENTITY_FILTER_OPTIONS.map((opt) => (
              <option key={opt.key} value={opt.key}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div
        tabIndex={0}
        role="region"
        aria-labelledby={titleId}
        className="table-wrapper shadow-sm"
      >
        <table className="responsive-table">
          <thead>
            <tr>
              <th scope="col">Thời gian</th>
              <th scope="col">Người thực hiện</th>
              <th scope="col">Hành động</th>
              <th scope="col">Đối tượng</th>
              <th scope="col">Chi tiết</th>
            </tr>
          </thead>
          <tbody>
            {loading && logs.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-10 text-center text-[#687176]">
                  Đang tải nhật ký hệ thống...
                </td>
              </tr>
            ) : logs.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-10 text-center text-[#687176]">
                  Không có bản ghi nhật ký nào phù hợp.
                </td>
              </tr>
            ) : (
              logs.map((log) => {
                const entityCfg = ENTITY_BADGE_MAP[log.entity_type] || {
                  label: log.entity_type || 'Khác',
                  classes: 'bg-slate-100 text-slate-700 border-slate-200',
                };
                return (
                  <tr key={log.id}>
                    <th scope="row" className="tabular-nums text-xs font-medium text-[#687176] whitespace-nowrap">
                      {formatAuditTimestamp(log.created_at)}
                    </th>
                    <td data-label="Người thực hiện">
                      <div className="flex flex-col items-end gap-1 sm:items-start">
                        <span className="text-xs font-semibold text-[#03121A]">
                          {log.actor_name || 'Hệ thống tự động'}
                        </span>
                        {log.actor_role && (
                          <UserRoleBadge role={log.actor_role} />
                        )}
                      </div>
                    </td>
                    <td data-label="Hành động">
                      <span
                        className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold whitespace-nowrap ${getActionBadgeClasses(log.action)}`}
                      >
                        {log.action}
                      </span>
                    </td>
                    <td data-label="Đối tượng">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${entityCfg.classes}`}
                      >
                        <span>{entityCfg.label}</span>
                        {log.entity_id != null && (
                          <span className="tabular-nums">#{log.entity_id}</span>
                        )}
                      </span>
                    </td>
                    <td
                      data-label="Chi tiết"
                      className="max-w-md text-xs leading-relaxed text-[#03121A] whitespace-normal break-words"
                    >
                      {log.summary}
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
