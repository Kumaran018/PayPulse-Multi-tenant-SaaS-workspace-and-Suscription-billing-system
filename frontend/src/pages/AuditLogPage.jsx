import React, { useCallback, useEffect, useState } from 'react';
import { History, RefreshCw, Search, ShieldCheck } from 'lucide-react';
import { api } from '../lib/api';

const ACTION_FILTERS = [
  'ALL',
  'WORKSPACE_CREATED',
  'TASK_CREATED',
  'TASK_ASSIGNED',
  'TASK_UPDATED',
  'TASK_DELETED',
  'MEMBER_INVITED',
  'ROLE_CREATED',
  'ROLE_UPDATED',
  'VAULT_NOTE_CREATED',
  'TRANSFER_CREATED',
  'TRANSFER_DELETED',
  'PLAN_UPGRADED',
  'PAYMENT_CAPTURED',
  'PLAN_DOWNGRADED',
  'DEMO_DATA_SEEDED',
  'API_KEY_CREATED',
  'API_KEY_REVOKED',
  'WEBHOOK_TESTED',
];

const ACTION_BADGE = {
  WORKSPACE_CREATED: 'bg-purple-500/15 text-purple-600 dark:text-[#C9C4FF] border-purple-500/30',
  TASK_CREATED: 'bg-amber-400/15 dark:bg-[#D9F94C]/15 text-amber-700 dark:text-[#D9F94C] border-amber-500/30 dark:border-[#D9F94C]/30',
  TASK_ASSIGNED: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  TASK_UPDATED: 'bg-sky-500/15 text-sky-600 dark:text-sky-300 border-sky-500/30',
  TASK_DELETED: 'bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/30',
  MEMBER_INVITED: 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border-indigo-500/30',
  ROLE_CREATED: 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 border-cyan-500/30',
  ROLE_UPDATED: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  VAULT_NOTE_CREATED: 'bg-teal-500/15 text-teal-600 dark:text-teal-300 border-teal-500/30',
  TRANSFER_CREATED: 'bg-blue-500/15 text-blue-600 dark:text-blue-300 border-blue-500/30',
  TRANSFER_DELETED: 'bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/30',
  PLAN_UPGRADED: 'bg-amber-400/20 dark:bg-[#D9F94C]/20 text-amber-700 dark:text-[#D9F94C] border-amber-500/40 dark:border-[#D9F94C]/40',
  PAYMENT_CAPTURED: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30',
  PLAN_DOWNGRADED: 'bg-slate-500/15 text-slate-600 dark:text-slate-300 border-slate-500/30',
  DEMO_DATA_SEEDED: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30',
  API_KEY_CREATED: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30',
  API_KEY_REVOKED: 'bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/30',
  WEBHOOK_TESTED: 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 border-cyan-500/30',
};

export default function AuditLogPage() {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionFilter, setActionFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.getAuditLogs({ action: actionFilter, search });
      setLogs(data);
    } catch (err) {
      setError(err.message || 'Failed to load audit logs');
    } finally {
      setLoading(false);
    }
  }, [actionFilter, search]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Immutable Audit Log
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Tamper-evident chronological trail of workspace, team, vault, and billing events.
          </p>
        </div>

        <button
          type="button"
          onClick={loadLogs}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#1A1024] hover:border-amber-500/40 dark:hover:border-[#D9F94C]/40 text-xs font-semibold text-slate-700 dark:text-slate-200"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh
        </button>
      </div>

      {/* Filters */}
      <div className="p-4 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024] flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3 flex-1">
          <History className="w-4 h-4 text-amber-600 dark:text-[#D9F94C] shrink-0" />
          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            aria-label="Filter audit action"
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-xs font-semibold text-slate-800 dark:text-slate-200"
          >
            {ACTION_FILTERS.map((act) => (
              <option key={act} value={act}>
                {act === 'ALL' ? 'All Event Types' : act}
              </option>
            ))}
          </select>
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search actor or details..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-xs text-slate-900 dark:text-white"
          />
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 text-sm">
          {error}
        </div>
      )}

      {/* Table */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024] overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-[#120B18] text-xs uppercase text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-white/10">
              <tr>
                <th className="text-left px-5 py-3.5 font-semibold">Timestamp</th>
                <th className="text-left px-5 py-3.5 font-semibold">Event</th>
                <th className="text-left px-5 py-3.5 font-semibold">Actor</th>
                <th className="text-left px-5 py-3.5 font-semibold">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-white/10">
              {loading ? (
                <tr>
                  <td colSpan={4} className="px-5 py-10 text-center text-xs text-slate-400">
                    Loading audit trail...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-5 py-10 text-center text-xs text-slate-400">
                    No matching audit events found.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70 dark:hover:bg-white/5">
                    <td className="px-5 py-3.5 text-xs font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {new Date(log.timestamp).toLocaleString('en-IN', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-md text-[11px] font-mono font-bold border ${
                          ACTION_BADGE[log.action] || ACTION_BADGE.TASK_UPDATED
                        }`}
                      >
                        {log.action}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-slate-900 dark:text-white">
                          {log.actorName}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300">
                          <ShieldCheck className="w-2.5 h-2.5" />
                          {log.actorRole}
                        </span>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-600 dark:text-slate-300">
                      {log.details}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
