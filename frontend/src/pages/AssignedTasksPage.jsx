import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Columns3,
  FileLock2,
  List,
  Search,
  User,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

const STATUS_COLUMNS = ['Todo', 'In Progress', 'Done'];

const STATUS_BADGE = {
  Todo: 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30',
  'In Progress':
    'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  Done: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
};

export default function AssignedTasksPage() {
  const { user, organization } = useAuth();
  const toast = useToast();

  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [statusFilter, setStatusFilter] = useState('All');
  const [viewMode, setViewMode] = useState('kanban');
  const [searchQuery, setSearchQuery] = useState('');

  const [selectedTask, setSelectedTask] = useState(null);
  const [modalStatus, setModalStatus] = useState('Todo');
  const [saving, setSaving] = useState(false);

  const loadAssignedTasks = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const list = await api.getTasks();
      setTasks(list);
    } catch (err) {
      setError(err.message || 'Failed to load assigned tasks');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAssignedTasks();
  }, [loadAssignedTasks]);

  const myTasks = useMemo(
    () => tasks.filter((t) => t.assignedTo?.userId === user?.id),
    [tasks, user?.id]
  );

  const stats = useMemo(
    () => ({
      total: myTasks.length,
      todo: myTasks.filter((t) => t.status === 'Todo').length,
      inProgress: myTasks.filter((t) => t.status === 'In Progress').length,
      done: myTasks.filter((t) => t.status === 'Done').length,
    }),
    [myTasks]
  );

  const filteredTasks = useMemo(() => {
    return myTasks.filter((t) => {
      const matchesStatus = statusFilter === 'All' || t.status === statusFilter;
      const q = searchQuery.trim().toLowerCase();
      const matchesSearch =
        !q ||
        t.title.toLowerCase().includes(q) ||
        (t.description || '').toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [myTasks, statusFilter, searchQuery]);

  const handleQuickStatusChange = async (taskId, nextStatus) => {
    setError('');
    try {
      const updated = await api.updateTask(taskId, { status: nextStatus });
      setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      toast.success('Task Updated', `"${updated.title}" → ${nextStatus}`);
    } catch (err) {
      setError(err.message || 'Could not update task status');
    }
  };

  const handleSaveModalStatus = async (e) => {
    e.preventDefault();
    if (!selectedTask) return;
    setSaving(true);
    setError('');
    try {
      const updated = await api.updateTask(selectedTask.id, { status: modalStatus });
      setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      setSelectedTask(null);
      toast.success('Task Updated', `"${updated.title}" → ${modalStatus}`);
    } catch (err) {
      setError(err.message || 'Unable to update task');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white flex items-center gap-2.5">
            <ClipboardCheck className="w-6 h-6 text-emerald-500 dark:text-[#D9F94C]" />
            Assigned Tasks
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Tasks specifically assigned to{' '}
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              {user?.name}
            </span>{' '}
            in {organization?.companyName || 'Workspace'}.
          </p>
        </div>

        <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-bold self-start sm:self-auto">
          <User className="w-3.5 h-3.5" />
          {stats.total} Task{stats.total === 1 ? '' : 's'} Assigned to You
        </span>
      </div>

      {/* Status Counts Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024]">
          <p className="text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
            Total Assigned
          </p>
          <p className="text-2xl font-extrabold font-mono text-slate-900 dark:text-white mt-1">
            {stats.total}
          </p>
        </div>
        <div className="p-4 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024]">
          <p className="text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
            Todo
          </p>
          <p className="text-2xl font-extrabold font-mono text-[#C9C4FF] mt-1">
            {stats.todo}
          </p>
        </div>
        <div className="p-4 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024]">
          <p className="text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
            In Progress
          </p>
          <p className="text-2xl font-extrabold font-mono text-amber-500 mt-1">
            {stats.inProgress}
          </p>
        </div>
        <div className="p-4 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024]">
          <p className="text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
            Done
          </p>
          <p className="text-2xl font-extrabold font-mono text-emerald-500 mt-1">
            {stats.done}
          </p>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-sm flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Filter & View Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-4 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024]">
        <div className="flex flex-wrap items-center gap-2">
          {['All', ...STATUS_COLUMNS].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                statusFilter === st
                  ? 'bg-[#D9F94C] text-[#120B18]'
                  : 'bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3">
          <div className="relative flex-1 sm:w-56">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search your tasks..."
              className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
          </div>

          <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/15 p-0.5 bg-slate-100 dark:bg-[#120B18]">
            <button
              type="button"
              onClick={() => setViewMode('kanban')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium ${
                viewMode === 'kanban'
                  ? 'bg-white dark:bg-[#1A1024] text-emerald-600 dark:text-[#D9F94C] shadow-sm'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Columns3 className="w-3.5 h-3.5" />
              Kanban
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium ${
                viewMode === 'list'
                  ? 'bg-white dark:bg-[#1A1024] text-emerald-600 dark:text-[#D9F94C] shadow-sm'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              List
            </button>
          </div>
        </div>
      </div>

      {/* Tasks View */}
      {loading ? (
        <div className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
          Loading tasks assigned to you...
        </div>
      ) : viewMode === 'kanban' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {STATUS_COLUMNS.filter(
            (col) => statusFilter === 'All' || statusFilter === col
          ).map((columnStatus) => {
            const colTasks = filteredTasks.filter((t) => t.status === columnStatus);
            return (
              <div
                key={columnStatus}
                className="rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-100/70 dark:bg-[#140C1C] p-4 flex flex-col gap-3 min-h-[280px]"
              >
                <div className="flex items-center justify-between pb-1">
                  <span
                    className={`text-xs font-bold px-2.5 py-0.5 rounded-md border ${STATUS_BADGE[columnStatus]}`}
                  >
                    {columnStatus}
                  </span>
                  <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                    {colTasks.length}
                  </span>
                </div>

                {colTasks.length === 0 ? (
                  <div className="flex-1 flex items-center justify-center rounded-xl border border-dashed border-slate-300 dark:border-white/10 p-6 text-xs text-slate-400 text-center">
                    No {columnStatus.toLowerCase()} tasks assigned to you
                  </div>
                ) : (
                  colTasks.map((task) => (
                    <div
                      key={task.id}
                      className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024] p-4 shadow-sm hover:border-emerald-500/40 transition-colors space-y-3"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedTask(task);
                          setModalStatus(task.status);
                        }}
                        className="text-left text-sm font-bold text-slate-900 dark:text-white hover:text-emerald-500 dark:hover:text-[#D9F94C] transition-colors"
                      >
                        {task.title}
                      </button>

                      {task.description && (
                        <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                          {task.description}
                        </p>
                      )}

                      {task.privateNotes && (
                        <div className="rounded-lg px-2.5 py-2 bg-amber-400/5 dark:bg-[#D9F94C]/5 border border-amber-500/20 dark:border-[#D9F94C]/20 text-[11px] text-amber-700 dark:text-[#D9F94C] flex items-start gap-1.5">
                          <FileLock2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span className="line-clamp-2">{task.privateNotes}</span>
                        </div>
                      )}

                      <div className="pt-2 border-t border-slate-100 dark:border-white/10 flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                          <User className="w-3 h-3" />
                          Assigned to You
                        </span>

                        <select
                          value={task.status}
                          onChange={(e) =>
                            handleQuickStatusChange(task.id, e.target.value)
                          }
                          aria-label={`Change status for ${task.title}`}
                          className="text-[11px] font-semibold px-2 py-1 rounded-md border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-slate-700 dark:text-slate-200"
                        >
                          {STATUS_COLUMNS.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  ))
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-[#120B18] text-xs uppercase text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-white/10">
                <tr>
                  <th className="text-left px-5 py-3.5 font-semibold">Task</th>
                  <th className="text-left px-5 py-3.5 font-semibold">Workspace Notes</th>
                  <th className="text-left px-5 py-3.5 font-semibold">Status</th>
                  <th className="text-right px-5 py-3.5 font-semibold">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-white/10">
                {filteredTasks.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="px-5 py-10 text-center text-xs text-slate-400"
                    >
                      No tasks assigned to you yet.
                    </td>
                  </tr>
                ) : (
                  filteredTasks.map((task) => (
                    <tr key={task.id} className="hover:bg-slate-50/70 dark:hover:bg-white/5">
                      <td className="px-5 py-4">
                        <p className="font-semibold text-slate-900 dark:text-white">
                          {task.title}
                        </p>
                        {task.description && (
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">
                            {task.description}
                          </p>
                        )}
                      </td>
                      <td className="px-5 py-4 text-xs text-slate-600 dark:text-slate-300">
                        {task.privateNotes ? (
                          <span className="inline-flex items-center gap-1 text-amber-600 dark:text-[#D9F94C]">
                            <FileLock2 className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate max-w-[200px]">{task.privateNotes}</span>
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-5 py-4">
                        <select
                          value={task.status}
                          onChange={(e) =>
                            handleQuickStatusChange(task.id, e.target.value)
                          }
                          className="text-xs font-semibold px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-slate-700 dark:text-slate-200"
                        >
                          {STATUS_COLUMNS.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-5 py-4 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedTask(task);
                            setModalStatus(task.status);
                          }}
                          className="text-xs font-semibold text-emerald-600 dark:text-[#D9F94C] hover:underline"
                        >
                          View
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Task Detail Modal */}
      {selectedTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#1A1024] shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Assigned Task Details
              </h3>
              <button
                type="button"
                onClick={() => setSelectedTask(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveModalStatus} className="p-6 space-y-4">
              <div>
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Title
                </p>
                <p className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                  {selectedTask.title}
                </p>
              </div>

              {selectedTask.description && (
                <div>
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Description
                  </p>
                  <p className="text-xs text-slate-700 dark:text-slate-300 mt-1 leading-relaxed">
                    {selectedTask.description}
                  </p>
                </div>
              )}

              {selectedTask.privateNotes && (
                <div className="p-3 rounded-xl bg-amber-400/5 dark:bg-[#D9F94C]/5 border border-amber-500/20 dark:border-[#D9F94C]/20 text-xs text-amber-800 dark:text-[#D9F94C]">
                  <p className="font-bold mb-1 flex items-center gap-1.5">
                    <FileLock2 className="w-3.5 h-3.5" />
                    Workspace Notes
                  </p>
                  <p>{selectedTask.privateNotes}</p>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Status
                </label>
                <select
                  value={modalStatus}
                  onChange={(e) => setModalStatus(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-slate-900 dark:text-white text-sm"
                >
                  {STATUS_COLUMNS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedTask(null)}
                  className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-white font-bold text-sm"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {saving ? 'Updating...' : 'Update Status'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
