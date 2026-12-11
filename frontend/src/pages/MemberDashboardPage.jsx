import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  ClipboardList,
  Columns3,
  Download,
  FileLock2,
  FolderUp,
  List,
  MessageSquare,
  Search,
  User,
  Users,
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

export default function MemberDashboardPage() {
  const { user, organization, refreshWorkspace } = useAuth();
  const toast = useToast();

  const [tasks, setTasks] = useState([]);
  const [teamMembers, setTeamMembers] = useState([]);
  const [transfers, setTransfers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [downloadingFileKey, setDownloadingFileKey] = useState(null);

  const [statusFilter, setStatusFilter] = useState('All');
  const [assignedToMeOnly, setAssignedToMeOnly] = useState(true);
  const [viewMode, setViewMode] = useState('kanban');
  const [searchQuery, setSearchQuery] = useState('');

  // Task Detail Modal (Member can inspect details and update status)
  const [selectedTask, setSelectedTask] = useState(null);
  const [modalStatus, setModalStatus] = useState('Todo');
  const [saving, setSaving] = useState(false);

  const loadMemberData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const [taskList, memberList, transferList] = await Promise.all([
        api.getTasks(),
        api.getTeam(),
        api.getTransfers().catch(() => []),
      ]);
      setTasks(taskList);
      setTeamMembers(memberList);
      setTransfers(transferList);
      if (!silent) {
        await refreshWorkspace();
      }
    } catch (err) {
      if (!silent) {
        setError(err.message || 'Failed to load your member dashboard');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [refreshWorkspace]);

  useEffect(() => {
    loadMemberData(false);
    const timer = setInterval(() => loadMemberData(true), 10000);
    const onFocus = () => loadMemberData(true);
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [loadMemberData]);

  const myTasks = useMemo(
    () => tasks.filter((t) => t.assignedTo?.userId === user?.id),
    [tasks, user?.id]
  );

  const myStats = useMemo(
    () => ({
      total: myTasks.length,
      todo: myTasks.filter((t) => t.status === 'Todo').length,
      inProgress: myTasks.filter((t) => t.status === 'In Progress').length,
      done: myTasks.filter((t) => t.status === 'Done').length,
    }),
    [myTasks]
  );

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      const matchesScope =
        !assignedToMeOnly || (user?.id && t.assignedTo?.userId === user.id);
      const matchesStatus = statusFilter === 'All' || t.status === statusFilter;
      const q = searchQuery.trim().toLowerCase();
      const matchesSearch =
        !q ||
        t.title.toLowerCase().includes(q) ||
        (t.description || '').toLowerCase().includes(q) ||
        (t.assigneeName || t.assignedTo?.name || '').toLowerCase().includes(q);
      return matchesScope && matchesStatus && matchesSearch;
    });
  }, [tasks, assignedToMeOnly, user?.id, statusFilter, searchQuery]);

  const handleQuickStatusChange = async (taskId, nextStatus) => {
    setError('');
    try {
      const updated = await api.updateTask(taskId, { status: nextStatus });
      setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      toast.success('Status Updated', `"${updated.title}" → ${nextStatus}`);
    } catch (err) {
      setError(err.message || 'Could not update task status');
    }
  };

  const openTaskModal = (task) => {
    setSelectedTask(task);
    setModalStatus(task.status);
  };

  const handleSaveStatusModal = async (e) => {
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

  const otherTeammates = useMemo(
    () => teamMembers.filter((m) => m.id !== user?.id),
    [teamMembers, user?.id]
  );
  const ownerMember = useMemo(
    () => teamMembers.find((m) => m.role === 'Owner' && m.id !== user?.id) || null,
    [teamMembers, user?.id]
  );
  const receivedTransfers = useMemo(
    () => transfers.filter((tr) => tr.senderId !== user?.id),
    [transfers, user?.id]
  );

  const handleDownloadReceivedFile = async (transferId, fileItem) => {
    const key = `${transferId}-${fileItem.id}`;
    setDownloadingFileKey(key);
    try {
      await api.downloadTransferFile(transferId, fileItem.id, fileItem.originalName);
      setTransfers((prev) =>
        prev.map((item) =>
          item.id === transferId ? { ...item, isSeen: true } : item
        )
      );
      window.dispatchEvent(new Event('paypulse:transfers-updated'));
      toast.info('Download Started', fileItem.originalName);
    } catch (err) {
      setError(err.message || 'Unable to download file');
    } finally {
      setDownloadingFileKey(null);
    }
  };

  const handleTouchTransfer = async (transferId) => {
    const tr = transfers.find((t) => t.id === transferId);
    if (!tr || tr.isSeen) return;
    setTransfers((prev) =>
      prev.map((item) =>
        item.id === transferId ? { ...item, isSeen: true } : item
      )
    );
    try {
      await api.markTransferSeen(transferId);
    } catch {
      // ignore
    }
    window.dispatchEvent(new Event('paypulse:transfers-updated'));
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-7">
      {/* Member Portal Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 mb-2">
            <User className="w-3 h-3" />
            Member Dashboard · {user?.role || 'Member'}
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Welcome, {user?.name}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {organization?.companyName || 'Workspace'} — focus on tasks assigned to you and message your teammates directly.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          <Link
            to={ownerMember ? `/transfers?recipient=${ownerMember.id}` : '/transfers'}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#D9F94C] hover:bg-[#e7ff75] text-[#120B18] font-bold text-xs sm:text-sm shadow-lg shadow-[#D9F94C]/15 transition-colors"
          >
            <FolderUp className="w-4 h-4" />
            {ownerMember ? `Send File to Owner (${ownerMember.name})` : 'Transfer Files'}
          </Link>

          <Link
            to="/messages"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white font-bold text-xs sm:text-sm shadow-lg shadow-emerald-500/20 transition-colors"
          >
            <MessageSquare className="w-4 h-4" />
            Open Personal Chat
          </Link>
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

      {/* Personal Member KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="p-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024] shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Assigned to Me
            </span>
            <ClipboardList className="w-4 h-4 text-emerald-500" />
          </div>
          <p className="text-2xl font-extrabold text-slate-900 dark:text-white font-mono mt-3">
            {myStats.total}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {myStats.todo} waiting in Todo
          </p>
        </div>

        <div className="p-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024] shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              In Progress
            </span>
            <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
          </div>
          <p className="text-2xl font-extrabold text-amber-500 font-mono mt-3">
            {myStats.inProgress}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Active tasks you are working on
          </p>
        </div>

        <div className="p-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024] shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Completed
            </span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <p className="text-2xl font-extrabold text-emerald-500 font-mono mt-3">
            {myStats.done}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Finished tasks assigned to you
          </p>
        </div>
      </div>

      {/* Quick Message Teammates Strip */}
      {otherTeammates.length > 0 && (
        <div className="p-4 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
            <Users className="w-4 h-4 text-emerald-500" />
            <span>Quick Chat with Team:</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {otherTeammates.slice(0, 6).map((m) => (
              <Link
                key={m.id}
                to={`/messages?peer=${m.id}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] hover:border-emerald-500/50 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors"
              >
                <span className="w-5 h-5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 text-[10px] font-bold flex items-center justify-center uppercase">
                  {m.name.slice(0, 2)}
                </span>
                <span>{m.name}</span>
                <span className="text-[10px] text-slate-400">({m.role})</span>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Files Shared With You (Received from Owner or Teammates) */}
      <div className="p-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-amber-400/15 dark:bg-[#D9F94C]/15 border border-amber-500/30 dark:border-[#D9F94C]/30 flex items-center justify-center">
              <FolderUp className="w-4 h-4 text-amber-600 dark:text-[#D9F94C]" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Files Shared With You ({receivedTransfers.length})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Files sent directly to you or shared with the workspace appear here immediately.
              </p>
            </div>
          </div>

          <Link
            to="/transfers"
            className="text-xs font-bold text-amber-600 dark:text-[#D9F94C] hover:underline"
          >
            Open File Transfers →
          </Link>
        </div>

        {receivedTransfers.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 dark:border-white/10 p-5 text-center text-xs text-slate-400">
            No files have been sent to you yet.
          </div>
        ) : (
          <div className="space-y-3">
            {receivedTransfers.slice(0, 4).map((tr) => {
              const isDirect =
                !tr.isBroadcast &&
                (tr.recipientId === user?.id ||
                  (tr.recipientIds || []).includes(user?.id));
              return (
                <div
                  key={tr.id}
                  onClick={() => handleTouchTransfer(tr.id)}
                  className={`rounded-xl border bg-slate-50/70 dark:bg-[#120B18] p-3.5 space-y-2 transition-colors ${
                    !tr.isSeen
                      ? 'border-amber-500/50 dark:border-[#D9F94C]/50 cursor-pointer'
                      : 'border-slate-200 dark:border-white/10'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-slate-900 dark:text-white">
                        {tr.title}
                      </span>
                      {!tr.isSeen && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-500 text-white">
                          NEW
                        </span>
                      )}
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          isDirect
                            ? 'bg-[#D9F94C] text-[#120B18]'
                            : 'bg-slate-200 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {isDirect ? 'Direct to You' : 'All Workspace'}
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      From <strong className="text-slate-700 dark:text-slate-200">{tr.senderName}</strong> ({tr.senderRole})
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {(tr.files || []).map((f) => {
                      const key = `${tr.id}-${f.id}`;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => handleDownloadReceivedFile(tr.id, f)}
                          disabled={downloadingFileKey === key}
                          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/15 bg-white dark:bg-[#1A1024] hover:border-amber-500/50 dark:hover:border-[#D9F94C]/50 text-xs font-semibold text-slate-800 dark:text-slate-100 disabled:opacity-50"
                        >
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-[#D9F94C] text-[10px] font-extrabold">
                            {f.formatCategory || 'FILE'}
                          </span>
                          <span className="truncate max-w-[200px]">{f.originalName}</span>
                          <Download className="w-3.5 h-3.5 text-amber-600 dark:text-[#D9F94C]" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Filters & Board Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-4 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024]">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setAssignedToMeOnly(true)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
              assignedToMeOnly
                ? 'bg-emerald-500 text-white'
                : 'bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300'
            }`}
          >
            <User className="w-3.5 h-3.5" />
            Assigned to Me ({myStats.total})
          </button>
          <button
            type="button"
            onClick={() => setAssignedToMeOnly(false)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              !assignedToMeOnly
                ? 'bg-[#D9F94C] text-[#120B18]'
                : 'bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300'
            }`}
          >
            All Company Tasks ({tasks.length})
          </button>

          <span className="h-4 w-px bg-slate-200 dark:bg-white/10 mx-1 hidden sm:inline-block" />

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
              placeholder="Search tasks..."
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

      {/* Member Task Board */}
      {loading ? (
        <div className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
          Loading your assigned tasks...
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
                    {assignedToMeOnly
                      ? `No ${columnStatus.toLowerCase()} tasks assigned to you`
                      : `No ${columnStatus.toLowerCase()} tasks`}
                  </div>
                ) : (
                  colTasks.map((task) => (
                    <div
                      key={task.id}
                      className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024] p-4 shadow-sm hover:border-emerald-500/40 transition-colors space-y-3"
                    >
                      <button
                        type="button"
                        onClick={() => openTaskModal(task)}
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
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 truncate">
                          <User className="w-3 h-3 text-emerald-500 shrink-0" />
                          {task.assigneeName || task.assignedTo?.name || 'Unassigned'}
                        </span>

                        <select
                          value={task.status}
                          onChange={(e) =>
                            handleQuickStatusChange(task.id, e.target.value)
                          }
                          aria-label={`Update status for ${task.title}`}
                          className="text-[11px] font-semibold px-2 py-1 rounded-md border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-emerald-500"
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
                  <th className="text-left px-5 py-3.5 font-semibold">Assignee</th>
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
                      No tasks match your current filters.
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
                        {task.assigneeName || task.assignedTo?.name || 'Unassigned'}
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
                          onClick={() => openTaskModal(task)}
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

      {/* Task Details & Status Update Modal */}
      {selectedTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#1A1024] shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Task Details
              </h3>
              <button
                type="button"
                onClick={() => setSelectedTask(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveStatusModal} className="p-6 space-y-4">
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
                  Update Your Progress Status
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
