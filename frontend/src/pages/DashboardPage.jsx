import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  BarChart3,
  CheckCircle2,
  ClipboardList,
  Columns3,
  Database,
  Download,
  Edit3,
  FileLock2,
  FolderUp,
  List,
  Plus,
  Search,
  Sparkles,
  Trash2,
  User,
  Users,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { getPlanConfig } from '../lib/plans';
import { isManagementRole } from '../lib/roles';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import UpgradeModal from '../components/UpgradeModal';
import WorkspaceInsightsCharts from '../components/WorkspaceInsightsCharts';

const STATUS_COLUMNS = ['Todo', 'In Progress', 'Done'];

const STATUS_BADGE = {
  Todo: 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30',
  'In Progress':
    'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  Done: 'bg-amber-400/15 dark:bg-[#D9F94C]/15 text-amber-700 dark:text-[#D9F94C] border-amber-500/30 dark:border-[#D9F94C]/30',
};

export default function DashboardPage() {
  const { user, organization, workspaceStats, customRoles, refreshWorkspace } = useAuth();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [tasks, setTasks] = useState([]);
  const [teamMembers, setTeamMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exportingCsv, setExportingCsv] = useState(false);
  const [seedingDemo, setSeedingDemo] = useState(false);

  const [statusFilter, setStatusFilter] = useState('All');
  const [assignedToMeOnly, setAssignedToMeOnly] = useState(false);
  const [assigneeFilter, setAssigneeFilter] = useState('ALL');
  const [viewMode, setViewMode] = useState('kanban'); // 'kanban' | 'list'
  const [searchQuery, setSearchQuery] = useState('');

  // Create / Edit Task modal
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState(null);
  const [taskForm, setTaskForm] = useState({
    title: '',
    description: '',
    privateNotes: '',
    assignedToUserId: '',
    status: 'Todo',
  });
  const [savingTask, setSavingTask] = useState(false);

  // Plan Limit / Pro Feature modal
  const [limitModal, setLimitModal] = useState({
    open: false,
    title: 'Task Limit Reached — Upgrade to Pro',
    message: '',
  });

  const canManageTasks = isManagementRole(user?.role, customRoles);

  useEffect(() => {
    if (!canManageTasks) {
      setAssignedToMeOnly(true);
    }
  }, [canManageTasks]);

  const loadDashboardData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [taskList, memberList] = await Promise.all([
        api.getTasks(),
        api.getTeam(),
      ]);
      setTasks(taskList);
      setTeamMembers(memberList);
      await refreshWorkspace();
    } catch (err) {
      setError(err.message || 'Failed to load workspace dashboard');
    } finally {
      setLoading(false);
    }
  }, [refreshWorkspace]);

  useEffect(() => {
    loadDashboardData();
  }, [loadDashboardData]);

  useEffect(() => {
    if (searchParams.get('action') === 'new-task' && canManageTasks) {
      setEditingTask(null);
      setTaskForm({
        title: '',
        description: '',
        privateNotes: '',
        assignedToUserId: '',
        status: 'Todo',
      });
      setTaskModalOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [canManageTasks, searchParams, setSearchParams]);

  const assignedToMeCount = useMemo(
    () => tasks.filter((t) => t.assignedTo?.userId === user?.id).length,
    [tasks, user?.id]
  );

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      const matchesStatus = statusFilter === 'All' || t.status === statusFilter;
      const matchesMe =
        !assignedToMeOnly || (user?.id && t.assignedTo?.userId === user.id);
      const matchesAssignee =
        assigneeFilter === 'ALL'
          ? true
          : assigneeFilter === 'UNASSIGNED'
          ? !t.assignedTo?.userId
          : t.assignedTo?.userId === assigneeFilter;
      const q = searchQuery.trim().toLowerCase();
      const matchesSearch =
        !q ||
        t.title.toLowerCase().includes(q) ||
        (t.description || '').toLowerCase().includes(q) ||
        (t.assigneeName || t.assignedTo?.name || '').toLowerCase().includes(q) ||
        (t.assigneeRole || t.assignedTo?.role || '').toLowerCase().includes(q);
      return matchesStatus && matchesMe && matchesAssignee && matchesSearch;
    });
  }, [tasks, statusFilter, assignedToMeOnly, assigneeFilter, user?.id, searchQuery]);

  // Workspace Analytics & Per-Member Task Assignments
  const analytics = useMemo(() => {
    const total = tasks.length;
    const statusCounts = {
      Todo: tasks.filter((t) => t.status === 'Todo').length,
      'In Progress': tasks.filter((t) => t.status === 'In Progress').length,
      Done: tasks.filter((t) => t.status === 'Done').length,
    };

    const byMemberId = new Map();
    for (const member of teamMembers) {
      byMemberId.set(member.id, {
        id: member.id,
        name: member.name,
        role: member.role,
        email: member.email,
        tasks: [],
        count: 0,
      });
    }
    const unassignedTasks = [];

    for (const t of tasks) {
      const uid = t.assignedTo?.userId;
      if (!uid) {
        unassignedTasks.push(t);
        continue;
      }
      if (!byMemberId.has(uid)) {
        byMemberId.set(uid, {
          id: uid,
          name: t.assigneeName || t.assignedTo?.name || 'Member',
          role: t.assigneeRole || t.assignedTo?.role || 'Member',
          email: '',
          tasks: [],
          count: 0,
        });
      }
      const entry = byMemberId.get(uid);
      entry.tasks.push(t);
      entry.count += 1;
    }

    const memberAssignments = Array.from(byMemberId.values()).sort(
      (a, b) => b.count - a.count || a.name.localeCompare(b.name)
    );

    const workloadList = [
      ...memberAssignments.map((m) => ({
        id: m.id,
        name: m.name,
        role: m.role,
        count: m.count,
        tasks: m.tasks,
      })),
      ...(unassignedTasks.length > 0
        ? [
            {
              id: 'UNASSIGNED',
              name: 'Unassigned',
              role: '',
              count: unassignedTasks.length,
              tasks: unassignedTasks,
            },
          ]
        : []),
    ].sort((a, b) => b.count - a.count);

    const maxWorkload = Math.max(1, ...workloadList.map((w) => w.count));

    return {
      total,
      statusCounts,
      workloadList,
      maxWorkload,
      memberAssignments,
      unassignedTasks,
      assignedTotal: total - unassignedTasks.length,
    };
  }, [tasks, teamMembers]);

  const openNewTaskModal = () => {
    setEditingTask(null);
    setTaskForm({
      title: '',
      description: '',
      privateNotes: '',
      assignedToUserId: '',
      status: 'Todo',
    });
    setTaskModalOpen(true);
  };

  const openTaskDetailModal = (task) => {
    setEditingTask(task);
    setTaskForm({
      title: task.title,
      description: task.description || '',
      privateNotes: task.privateNotes || '',
      assignedToUserId: task.assignedTo?.userId || '',
      status: task.status,
    });
    setTaskModalOpen(true);
  };

  const handleSaveTask = async (e) => {
    e.preventDefault();
    setSavingTask(true);
    setError('');
    try {
      if (editingTask) {
        const payload = canManageTasks
          ? {
              title: taskForm.title,
              description: taskForm.description,
              privateNotes: taskForm.privateNotes,
              assignedTo: taskForm.assignedToUserId || null,
              status: taskForm.status,
            }
          : { status: taskForm.status };
        const updated = await api.updateTask(editingTask.id, payload);
        setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
        toast.success('Task Updated', `"${updated.title}" saved.`);
      } else {
        const created = await api.createTask({
          title: taskForm.title,
          description: taskForm.description,
          privateNotes: taskForm.privateNotes,
          assignedTo: taskForm.assignedToUserId || null,
          status: taskForm.status,
        });
        setTasks((prev) => [created, ...prev]);
        toast.success(
          'Task Created',
          created.assigneeName
            ? `"${created.title}" assigned to ${created.assigneeName}.`
            : `"${created.title}" added to board.`
        );
      }
      setTaskModalOpen(false);
      await refreshWorkspace();
    } catch (err) {
      if (err.code === 'PLAN_LIMIT_REACHED') {
        setTaskModalOpen(false);
        setLimitModal({
          open: true,
          title: 'Task Limit Reached — Upgrade to Pro',
          message: err.message,
        });
      } else {
        setError(err.message || 'Unable to save task');
      }
    } finally {
      setSavingTask(false);
    }
  };

  const handleQuickStatusChange = async (taskId, nextStatus) => {
    try {
      const updated = await api.updateTask(taskId, { status: nextStatus });
      setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      toast.info('Status Changed', `"${updated.title}" → ${nextStatus}`);
    } catch (err) {
      setError(err.message || 'Could not update task status');
    }
  };

  const handleQuickAssign = async (taskId, nextUserId) => {
    setError('');
    try {
      const updated = await api.updateTask(taskId, {
        assignedTo: nextUserId || null,
      });
      setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      if (updated.assigneeName) {
        toast.success(
          'Task Assigned',
          `"${updated.title}" → ${updated.assigneeName}`
        );
      } else {
        toast.info('Task Unassigned', `"${updated.title}" is now unassigned.`);
      }
    } catch (err) {
      setError(err.message || 'Could not reassign task');
    }
  };

  const handleDeleteTask = async (taskId) => {
    try {
      await api.deleteTask(taskId);
      setTasks((prev) => prev.filter((t) => t.id !== taskId));
      await refreshWorkspace();
      toast.info('Task Deleted', 'Removed from workspace board.');
    } catch (err) {
      setError(err.message || 'Could not delete task');
    }
  };

  const handleExportCsv = async () => {
    setExportingCsv(true);
    setError('');
    try {
      await api.exportTasksCsv();
      toast.success('CSV Exported', 'Workspace tasks downloaded.');
    } catch (err) {
      if (err.code === 'PRO_FEATURE_REQUIRED') {
        setLimitModal({
          open: true,
          title: 'PRO Feature Required — Upgrade to Pro',
          message: err.message,
        });
      } else {
        setError(err.message || 'Unable to export tasks CSV');
      }
    } finally {
      setExportingCsv(false);
    }
  };

  const handleSeedDemo = async () => {
    setSeedingDemo(true);
    setError('');
    try {
      const res = await api.seedDemoData();
      await loadDashboardData();
      toast.success('Demo Data Loaded', res.message);
    } catch (err) {
      if (err.code === 'PLAN_LIMIT_REACHED') {
        setLimitModal({
          open: true,
          title: 'Workspace Quota Reached',
          message: err.message,
        });
      } else {
        setError(err.message || 'Unable to seed demo data');
      }
    } finally {
      setSeedingDemo(false);
    }
  };

  const currentPlan = organization?.plan || 'FREE';
  const planCfg = getPlanConfig(currentPlan);
  const memberCount = workspaceStats?.memberCount ?? teamMembers.length;
  const memberLimit =
    workspaceStats?.memberLimit ?? organization?.memberLimit ?? planCfg.memberLimit;
  const taskCount = workspaceStats?.taskCount ?? tasks.length;
  const taskLimit =
    workspaceStats?.taskLimit ?? organization?.taskLimit ?? planCfg.taskLimit;
  const vaultLimit =
    workspaceStats?.vaultLimit ?? organization?.vaultLimit ?? planCfg.vaultLimit;

  const seatPct =
    memberLimit < 0
      ? 100
      : Math.min(100, Math.round((memberCount / memberLimit) * 100));
  const taskPct =
    taskLimit < 0
      ? 100
      : Math.min(100, Math.round((taskCount / taskLimit) * 100));

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            {canManageTasks
              ? `${organization?.companyName || 'Workspace'} Dashboard`
              : `My Tasks — ${user?.name || 'Member'}`}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {canManageTasks
              ? 'Manage isolated company tasks, analytics, private notes, and live plan quotas.'
              : `${organization?.companyName || 'Workspace'} · ${user?.role || 'Member'} Portal — track your assigned work and update statuses.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {canManageTasks && (
            <>
              <Link
                to="/transfers"
                className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-[#D9F94C] hover:bg-[#e7ff75] text-xs font-bold text-[#120B18] transition-colors"
              >
                <FolderUp className="w-4 h-4" />
                Transfer Files
              </Link>

              <button
                type="button"
                onClick={handleSeedDemo}
                disabled={seedingDemo}
                className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-xs font-bold text-emerald-700 dark:text-emerald-400 transition-colors disabled:opacity-60"
              >
                <Database className="w-4 h-4" />
                {seedingDemo ? 'Loading Demo...' : 'Load Demo Data'}
              </button>

              <button
                type="button"
                onClick={handleExportCsv}
                disabled={exportingCsv}
                className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#1A1024] hover:border-amber-500/50 dark:hover:border-[#D9F94C]/50 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors"
              >
                <Download className="w-4 h-4 text-amber-600 dark:text-[#D9F94C]" />
                {exportingCsv ? 'Exporting...' : 'Export CSV'}
                {currentPlan === 'FREE' && (
                  <span className="px-1.5 py-0.5 rounded bg-[#D9F94C]/20 text-amber-700 dark:text-[#D9F94C] text-[10px] font-bold">
                    PRO
                  </span>
                )}
              </button>
            </>
          )}

          {!canManageTasks && (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
              <User className="w-3.5 h-3.5" />
              Member Portal ({user?.role})
            </span>
          )}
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

      {canManageTasks ? (
        <>
          {/* Owner / Management KPI Summary Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {/* Plan Card */}
        <div className="p-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024] shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Current Plan
            </span>
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold ${
                currentPlan === 'PRO'
                  ? 'bg-[#D9F94C] text-[#120B18]'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
              }`}
            >
              {currentPlan === 'PRO' && <Sparkles className="w-3 h-3" />}
              {currentPlan}
            </span>
          </div>
          <div className="mt-4 flex items-end justify-between">
            <div>
              <p className="text-2xl font-extrabold text-slate-900 dark:text-white">
                ₹{planCfg.price.toLocaleString('en-IN')}/mo
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {memberLimit < 0 ? 'Unlimited seats' : `${memberLimit} seats`} ·{' '}
                {taskLimit < 0 ? 'Unlimited tasks' : `${taskLimit} tasks`} ·{' '}
                {vaultLimit < 0 ? 'Unlimited vault' : `${vaultLimit} vault notes`}
              </p>
            </div>
            <Link
              to="/billing"
              className="text-xs font-semibold text-amber-600 dark:text-[#D9F94C] hover:underline"
            >
              {currentPlan === 'FREE' ? 'Upgrade →' : 'Invoices →'}
            </Link>
          </div>
        </div>

        {/* Team Seats Card */}
        <div className="p-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024] shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Team Seats Used
            </span>
            <Users className="w-4 h-4 text-amber-500 dark:text-[#D9F94C]" />
          </div>
          <div className="mt-4 flex items-baseline justify-between">
            <p className="text-2xl font-extrabold text-slate-900 dark:text-white font-mono">
              {memberCount}/{memberLimit < 0 ? '∞' : memberLimit}
            </p>
            <Link
              to="/team"
              className="text-xs font-semibold text-amber-600 dark:text-[#D9F94C] hover:underline"
            >
              Manage Team →
            </Link>
          </div>
          <div className="mt-3 h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                memberLimit > 0 && seatPct >= 100 ? 'bg-amber-500' : 'bg-[#D9F94C]'
              }`}
              style={{ width: `${seatPct}%` }}
            />
          </div>
        </div>

        {/* Active Tasks Card */}
        <div className="p-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024] shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Active Tasks
            </span>
            <ClipboardList className="w-4 h-4 text-amber-500 dark:text-[#D9F94C]" />
          </div>
          <div className="mt-4 flex items-baseline justify-between">
            <p className="text-2xl font-extrabold text-slate-900 dark:text-white font-mono">
              {taskCount}/{taskLimit < 0 ? '∞' : taskLimit}
            </p>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {analytics.statusCounts.Done} completed
            </span>
          </div>
          <div className="mt-3 h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                taskPct >= 100 ? 'bg-amber-500' : 'bg-[#D9F94C]'
              }`}
              style={{ width: `${taskPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Team Task Assignments Overview (Who has what task) */}
      <div className="p-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-400/15 dark:bg-[#D9F94C]/15 border border-amber-500/30 dark:border-[#D9F94C]/30 flex items-center justify-center shrink-0">
              <ClipboardList className="w-4 h-4 text-amber-600 dark:text-[#D9F94C]" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                Assigned Tasks by Owner
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Live breakdown of every task assigned across your workspace team.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 font-semibold font-mono">
              {analytics.assignedTotal} Assigned
            </span>
            {analytics.unassignedTasks.length > 0 && (
              <button
                type="button"
                onClick={() => setAssigneeFilter('UNASSIGNED')}
                className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 font-semibold font-mono hover:border-amber-500/40"
              >
                {analytics.unassignedTasks.length} Unassigned
              </button>
            )}
            {assigneeFilter !== 'ALL' && (
              <button
                type="button"
                onClick={() => setAssigneeFilter('ALL')}
                className="px-2.5 py-1 rounded-lg bg-[#D9F94C] text-[#120B18] font-bold"
              >
                Show All
              </button>
            )}
          </div>
        </div>

        {tasks.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 dark:border-white/10 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
            No workspace tasks created yet. Use <span className="font-semibold">+ New Task</span> in Team &amp; Roles to create and assign tasks to members.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {analytics.memberAssignments
              .filter((m) => m.tasks.length > 0)
              .map((member) => {
                const isSelected = assigneeFilter === member.id;
                const initials = member.name
                  .split(' ')
                  .filter(Boolean)
                  .slice(0, 2)
                  .map((p) => p[0])
                  .join('');
                return (
                  <div
                    key={member.id}
                    className={`rounded-xl border p-4 space-y-3 transition-colors ${
                      isSelected
                        ? 'border-amber-500 dark:border-[#D9F94C] bg-amber-400/5 dark:bg-[#D9F94C]/5'
                        : 'border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-[#120B18]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-8 h-8 rounded-full bg-emerald-500/15 dark:bg-[#D9F94C]/20 border border-emerald-500/30 dark:border-[#D9F94C]/35 text-emerald-700 dark:text-[#D9F94C] text-xs font-extrabold flex items-center justify-center uppercase shrink-0">
                          {initials}
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                            {member.name}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {member.role}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <Link
                          to={`/transfers?recipient=${member.id}`}
                          title={`Send files to ${member.name}`}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-white/15 bg-white dark:bg-[#1A1024] text-emerald-600 dark:text-[#D9F94C] hover:border-amber-500/50"
                        >
                          <FolderUp className="w-3.5 h-3.5" />
                        </Link>
                        <button
                          type="button"
                          onClick={() =>
                            setAssigneeFilter(isSelected ? 'ALL' : member.id)
                          }
                          className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-white dark:bg-[#1A1024] border border-slate-200 dark:border-white/15 text-slate-700 dark:text-[#D9F94C] hover:border-amber-500/50 dark:hover:border-[#D9F94C]/50 shrink-0"
                          title="Filter board by this member"
                        >
                          {member.count} task{member.count === 1 ? '' : 's'}
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5">
                      {member.tasks.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => openTaskDetailModal(t)}
                          className="w-full text-left px-3 py-2 rounded-lg border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#1A1024] hover:border-amber-500/40 dark:hover:border-[#D9F94C]/40 transition-colors flex items-center justify-between gap-2"
                        >
                          <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                            {t.title}
                          </span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded border shrink-0 ${
                              STATUS_BADGE[t.status] || STATUS_BADGE.Todo
                            }`}
                          >
                            {t.status}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}

            {analytics.unassignedTasks.length > 0 && (
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-white/15 p-4 space-y-3 bg-slate-50/40 dark:bg-[#120B18]/60">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-8 h-8 rounded-full bg-slate-200 dark:bg-white/10 text-slate-600 dark:text-slate-300 text-xs font-bold flex items-center justify-center shrink-0">
                      <User className="w-4 h-4" />
                    </span>
                    <div>
                      <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                        Unassigned Tasks
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Click a task to assign a member
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-white dark:bg-[#1A1024] border border-slate-200 dark:border-white/15 text-slate-600 dark:text-slate-300 shrink-0">
                    {analytics.unassignedTasks.length} task
                    {analytics.unassignedTasks.length === 1 ? '' : 's'}
                  </span>
                </div>

                <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5">
                  {analytics.unassignedTasks.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => openTaskDetailModal(t)}
                      className="w-full text-left px-3 py-2 rounded-lg border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#1A1024] hover:border-amber-500/40 dark:hover:border-[#D9F94C]/40 transition-colors flex items-center justify-between gap-2"
                    >
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                        {t.title}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded border shrink-0 ${
                          STATUS_BADGE[t.status] || STATUS_BADGE.Todo
                        }`}
                      >
                        {t.status}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {analytics.assignedTotal === 0 && tasks.length > 0 && (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            All {tasks.length} task(s) are currently unassigned. Click any task card above or use its Reassign dropdown on the board below to assign it to a team member.
          </p>
        )}
      </div>

      {/* Workspace Insights SVG Charts */}
      <WorkspaceInsightsCharts
        tasks={tasks}
        analytics={analytics}
        memberCount={memberCount}
        memberLimit={memberLimit}
        seatPct={seatPct}
      />

      {/* Workspace Analytics Section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Status Breakdown */}
        <div className="p-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024] space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-amber-500 dark:text-[#D9F94C]" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Workspace Analytics · Status Breakdown
              </h2>
            </div>
            <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
              {analytics.total} total
            </span>
          </div>

          <div className="space-y-3">
            {STATUS_COLUMNS.map((st) => {
              const count = analytics.statusCounts[st];
              const ratio = analytics.total
                ? Math.round((count / analytics.total) * 100)
                : 0;
              const barColor =
                st === 'Done'
                  ? 'bg-[#D9F94C]'
                  : st === 'In Progress'
                  ? 'bg-amber-400'
                  : 'bg-[#C9C4FF]';
              return (
                <div key={st} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      {st}
                    </span>
                    <span className="font-mono text-slate-500 dark:text-slate-400">
                      {count} ({ratio}%)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-[#120B18] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${barColor}`}
                      style={{ width: `${ratio}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Assignee Workload Bars */}
        <div className="p-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024] space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-amber-500 dark:text-[#D9F94C]" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Assignee Workload Distribution
              </h2>
            </div>
            <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
              {teamMembers.length} member(s)
            </span>
          </div>

          {analytics.workloadList.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">
              No tasks assigned yet.
            </p>
          ) : (
            <div className="space-y-3 max-h-52 overflow-y-auto pr-1">
              {analytics.workloadList.map((entry) => {
                const widthPct = Math.round(
                  (entry.count / analytics.maxWorkload) * 100
                );
                return (
                  <div key={entry.id || entry.name} className="space-y-1">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="font-medium text-slate-700 dark:text-slate-200 truncate">
                        {entry.name}
                        {entry.role ? (
                          <span className="ml-1.5 text-[10px] text-slate-400">
                            ({entry.role})
                          </span>
                        ) : null}
                      </span>
                      <span className="font-mono text-slate-500 dark:text-slate-400 shrink-0">
                        {entry.count} task{entry.count === 1 ? '' : 's'}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-[#120B18] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#D9F94C] transition-all duration-500"
                        style={{ width: `${entry.count === 0 ? 0 : widthPct}%` }}
                      />
                    </div>
                    {entry.tasks && entry.tasks.length > 0 && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        Assigned: {entry.tasks.map((t) => `${t.title} (${t.status})`).join(' · ')}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
        </>
      ) : (
        /* Member Personal KPI Summary Cards */
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="p-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024] shadow-sm">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Assigned to Me
            </span>
            <p className="text-2xl font-extrabold text-slate-900 dark:text-white font-mono mt-3">
              {assignedToMeCount}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Tasks assigned to {user?.name}
            </p>
          </div>
          <div className="p-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024] shadow-sm">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              My In Progress
            </span>
            <p className="text-2xl font-extrabold text-amber-500 font-mono mt-3">
              {tasks.filter((t) => t.assignedTo?.userId === user?.id && t.status === 'In Progress').length}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Active items you are working on
            </p>
          </div>
          <div className="p-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024] shadow-sm">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              My Completed Tasks
            </span>
            <p className="text-2xl font-extrabold text-emerald-500 font-mono mt-3">
              {tasks.filter((t) => t.assignedTo?.userId === user?.id && t.status === 'Done').length}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Finished tasks assigned to you
            </p>
          </div>
        </div>
      )}

      {/* Filters & Board Controls */}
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
          <button
            type="button"
            onClick={() => setAssignedToMeOnly((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
              assignedToMeOnly
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#120B18] text-slate-600 dark:text-slate-300 hover:border-emerald-500/40'
            }`}
          >
            <User className="w-3.5 h-3.5" />
            Assigned to Me
            <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-black/10 dark:bg-white/10">
              {assignedToMeCount}
            </span>
          </button>

          {canManageTasks && (
            <select
              value={assigneeFilter}
              onChange={(e) => setAssigneeFilter(e.target.value)}
              aria-label="Filter tasks by assignee"
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#D9F94C]/40"
            >
              <option value="ALL">All Assignees</option>
              <option value="UNASSIGNED">Unassigned Only</option>
              {teamMembers.map((m) => (
                <option key={m.id} value={m.id}>
                  Assigned: {m.name} ({m.role})
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex items-center gap-3">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tasks or assignee..."
              className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D9F94C]/40"
            />
          </div>

          <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/15 p-0.5 bg-slate-100 dark:bg-[#120B18]">
            <button
              type="button"
              onClick={() => setViewMode('kanban')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium ${
                viewMode === 'kanban'
                  ? 'bg-white dark:bg-[#1A1024] text-amber-600 dark:text-[#D9F94C] shadow-sm'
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
                  ? 'bg-white dark:bg-[#1A1024] text-amber-600 dark:text-[#D9F94C] shadow-sm'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              List
            </button>
          </div>
        </div>
      </div>

      {/* Task Board */}
      {loading ? (
        <div className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
          Loading workspace tasks...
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
                className="rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-100/70 dark:bg-[#140C1C] p-4 flex flex-col gap-3 min-h-[300px]"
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
                  <div className="flex-1 flex items-center justify-center rounded-xl border border-dashed border-slate-300 dark:border-white/10 p-6 text-xs text-slate-400">
                    No {columnStatus.toLowerCase()} tasks
                  </div>
                ) : (
                  colTasks.map((task) => (
                    <div
                      key={task.id}
                      className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024] p-4 shadow-sm hover:border-amber-500/40 dark:hover:border-[#D9F94C]/40 transition-colors space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => openTaskDetailModal(task)}
                          className="text-left text-sm font-bold text-slate-900 dark:text-white hover:text-amber-600 dark:hover:text-[#D9F94C] transition-colors"
                        >
                          {task.title}
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => openTaskDetailModal(task)}
                            title="View details & private notes"
                            className="p-1 rounded-md text-slate-400 hover:text-amber-500 dark:hover:text-[#D9F94C] hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          {canManageTasks && (
                            <button
                              type="button"
                              onClick={() => handleDeleteTask(task.id)}
                              title="Delete task"
                              className="p-1 rounded-md text-slate-400 hover:text-rose-500 hover:bg-rose-500/10"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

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

                      <div className="pt-2 border-t border-slate-100 dark:border-white/10 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="inline-flex items-center gap-1.5 min-w-0">
                            {task.assignedTo ? (
                              <>
                                <span className="w-6 h-6 rounded-full bg-emerald-500/15 dark:bg-[#D9F94C]/20 border border-emerald-500/30 dark:border-[#D9F94C]/35 text-emerald-700 dark:text-[#D9F94C] text-[10px] font-extrabold flex items-center justify-center uppercase shrink-0">
                                  {(task.assigneeName || task.assignedTo.name)
                                    .split(' ')
                                    .filter(Boolean)
                                    .slice(0, 2)
                                    .map((p) => p[0])
                                    .join('')}
                                </span>
                                <div className="min-w-0 leading-tight">
                                  <span className="block text-[11px] font-semibold text-slate-800 dark:text-slate-100 truncate">
                                    {task.assigneeName || task.assignedTo.name}
                                  </span>
                                  {(task.assigneeRole || task.assignedTo.role) && (
                                    <span className="block text-[10px] text-slate-500 dark:text-slate-400 truncate">
                                      {task.assigneeRole || task.assignedTo.role}
                                    </span>
                                  )}
                                </div>
                              </>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 italic">
                                <User className="w-3 h-3 shrink-0" />
                                Unassigned
                              </span>
                            )}
                          </div>

                          <select
                            value={task.status}
                            onChange={(e) =>
                              handleQuickStatusChange(task.id, e.target.value)
                            }
                            aria-label={`Change status for ${task.title}`}
                            className="text-[11px] font-semibold px-2 py-1 rounded-md border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-[#D9F94C]"
                          >
                            {STATUS_COLUMNS.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        </div>

                        {canManageTasks && (
                          <select
                            value={task.assignedTo?.userId || ''}
                            onChange={(e) =>
                              handleQuickAssign(task.id, e.target.value)
                            }
                            aria-label={`Reassign ${task.title}`}
                            className="w-full text-[11px] px-2 py-1 rounded-md border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-[#120B18]/80 text-slate-600 dark:text-slate-300 focus:outline-none focus:ring-1 focus:ring-emerald-500/50"
                          >
                            <option value="">Unassigned</option>
                            {teamMembers.map((m) => (
                              <option key={m.id} value={m.id}>
                                Reassign: {m.name} ({m.role})
                              </option>
                            ))}
                          </select>
                        )}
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
                  <th className="text-left px-5 py-3.5 font-semibold">Private Notes</th>
                  <th className="text-left px-5 py-3.5 font-semibold">Assignee</th>
                  <th className="text-left px-5 py-3.5 font-semibold">Status</th>
                  <th className="text-right px-5 py-3.5 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-white/10">
                {filteredTasks.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-5 py-10 text-center text-xs text-slate-400"
                    >
                      No tasks match your filters.
                    </td>
                  </tr>
                ) : (
                  filteredTasks.map((task) => (
                    <tr
                      key={task.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                    >
                      <td className="px-5 py-4">
                        <button
                          type="button"
                          onClick={() => openTaskDetailModal(task)}
                          className="font-semibold text-slate-900 dark:text-white hover:text-amber-500 dark:hover:text-[#D9F94C] text-left"
                        >
                          {task.title}
                        </button>
                        {task.description && (
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">
                            {task.description}
                          </p>
                        )}
                      </td>
                      <td className="px-5 py-4 text-xs text-slate-600 dark:text-slate-300 max-w-xs">
                        {task.privateNotes ? (
                          <span className="inline-flex items-center gap-1 text-amber-600 dark:text-[#D9F94C]">
                            <FileLock2 className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate max-w-[180px]">
                              {task.privateNotes}
                            </span>
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-5 py-4 text-xs text-slate-700 dark:text-slate-300">
                        <div className="flex flex-col gap-1.5">
                          <div className="inline-flex items-center gap-2">
                            {task.assignedTo ? (
                              <>
                                <span className="w-6 h-6 rounded-full bg-emerald-500/15 dark:bg-[#D9F94C]/20 border border-emerald-500/30 dark:border-[#D9F94C]/35 text-emerald-700 dark:text-[#D9F94C] text-[10px] font-extrabold flex items-center justify-center uppercase shrink-0">
                                  {(task.assigneeName || task.assignedTo.name)
                                    .split(' ')
                                    .filter(Boolean)
                                    .slice(0, 2)
                                    .map((p) => p[0])
                                    .join('')}
                                </span>
                                <div className="min-w-0">
                                  <span className="font-semibold text-slate-900 dark:text-white">
                                    {task.assigneeName || task.assignedTo.name}
                                  </span>
                                  {(task.assigneeRole || task.assignedTo.role) && (
                                    <span className="ml-1.5 text-[10px] text-slate-400">
                                      ({task.assigneeRole || task.assignedTo.role})
                                    </span>
                                  )}
                                </div>
                              </>
                            ) : (
                              <span className="text-slate-400 italic">Unassigned</span>
                            )}
                          </div>
                          {canManageTasks && (
                            <select
                              value={task.assignedTo?.userId || ''}
                              onChange={(e) =>
                                handleQuickAssign(task.id, e.target.value)
                              }
                              aria-label={`Reassign ${task.title}`}
                              className="max-w-[190px] text-[11px] px-2 py-1 rounded-md border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-slate-700 dark:text-slate-200"
                            >
                              <option value="">Unassigned</option>
                              {teamMembers.map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.name} ({m.role})
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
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
                      <td className="px-5 py-4 text-right space-x-2">
                        <button
                          type="button"
                          onClick={() => openTaskDetailModal(task)}
                          className="text-xs font-semibold text-amber-600 dark:text-[#D9F94C] hover:underline"
                        >
                          Open
                        </button>
                        {canManageTasks && (
                          <button
                            type="button"
                            onClick={() => handleDeleteTask(task.id)}
                            className="text-xs font-semibold text-rose-500 hover:underline"
                          >
                            Delete
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* New / Edit Task Modal */}
      {taskModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#1A1024] shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {editingTask ? 'Task & Private Workspace Notes' : 'Create Workspace Task'}
              </h3>
              <button
                type="button"
                onClick={() => setTaskModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveTask} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Task Title
                </label>
                <input
                  type="text"
                  required
                  disabled={!canManageTasks}
                  value={taskForm.title}
                  onChange={(e) =>
                    setTaskForm((p) => ({ ...p, title: e.target.value }))
                  }
                  placeholder="Implement webhook signature verification"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-slate-900 dark:text-white text-sm disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Description
                </label>
                <textarea
                  rows={2}
                  disabled={!canManageTasks}
                  value={taskForm.description}
                  onChange={(e) =>
                    setTaskForm((p) => ({ ...p, description: e.target.value }))
                  }
                  placeholder="Scope, deliverables, or acceptance criteria..."
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-slate-900 dark:text-white text-sm disabled:opacity-60"
                />
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-[#D9F94C] mb-1.5">
                  <FileLock2 className="w-3.5 h-3.5" />
                  Private Workspace Notes (Company-only)
                </label>
                <textarea
                  rows={2}
                  disabled={!canManageTasks}
                  value={taskForm.privateNotes}
                  onChange={(e) =>
                    setTaskForm((p) => ({ ...p, privateNotes: e.target.value }))
                  }
                  placeholder="Internal runbook links, credentials reminder, or private notes..."
                  className="w-full px-3.5 py-2 rounded-xl border border-amber-500/30 dark:border-[#D9F94C]/30 bg-amber-400/5 dark:bg-[#D9F94C]/5 text-slate-900 dark:text-white text-sm disabled:opacity-60"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Assign To
                  </label>
                  <select
                    disabled={!canManageTasks}
                    value={taskForm.assignedToUserId}
                    onChange={(e) =>
                      setTaskForm((p) => ({
                        ...p,
                        assignedToUserId: e.target.value,
                      }))
                    }
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-slate-900 dark:text-white text-sm disabled:opacity-60"
                  >
                    <option value="">Unassigned</option>
                    {teamMembers.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.role})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Status
                  </label>
                  <select
                    value={taskForm.status}
                    onChange={(e) =>
                      setTaskForm((p) => ({ ...p, status: e.target.value }))
                    }
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-slate-900 dark:text-white text-sm"
                  >
                    {STATUS_COLUMNS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setTaskModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingTask}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#D9F94C] hover:bg-[#e7ff75] disabled:opacity-60 text-[#120B18] font-bold text-sm"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {savingTask
                    ? 'Saving...'
                    : editingTask
                    ? 'Save Changes'
                    : 'Create Task'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Plan Limit / PRO Feature Modal */}
      <UpgradeModal
        isOpen={limitModal.open}
        onClose={() =>
          setLimitModal({
            open: false,
            title: 'Task Limit Reached — Upgrade to Pro',
            message: '',
          })
        }
        title={limitModal.title}
        description={limitModal.message}
        userRole={user?.role}
      />
    </div>
  );
}
