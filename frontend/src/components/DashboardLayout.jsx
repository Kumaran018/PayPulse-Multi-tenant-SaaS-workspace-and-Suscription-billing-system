import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  Building2,
  Check,
  CheckCheck,
  ChevronsUpDown,
  ClipboardCheck,
  CreditCard,
  FileLock2,
  FolderUp,
  History,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Mail,
  MessageSquare,
  Moon,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Sun,
  Terminal,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { getRoleBadgeStyle, getRoleDescription, isManagementRole } from '../lib/roles';
import CommandPaletteModal from './CommandPaletteModal';

const SIDEBAR_LINKS = [
  { to: '/dashboard', memberTo: '/member-dashboard', label: 'Owner Dashboard', memberLabel: 'Member Dashboard', icon: LayoutDashboard },
  { to: '/assigned-tasks', label: 'Assigned Tasks', icon: ClipboardCheck, memberOnly: true },
  { to: '/team', label: 'Team & Roles', memberLabel: 'Team Directory', icon: Users },
  { to: '/messages', label: 'Messages', icon: MessageSquare },
  { to: '/transfers', label: 'File Transfers', icon: FolderUp },
  { to: '/vault', label: 'Private Vault', memberLabel: 'Shared Vault', icon: FileLock2 },
  { to: '/audit-logs', label: 'Audit Log', icon: History, adminOnly: true },
  { to: '/billing', label: 'Billing & Plan', icon: CreditCard, adminOnly: true },
  { to: '/developers', label: 'Developers & API', icon: Terminal, adminOnly: true },
];

function formatNotifTime(iso) {
  if (!iso) return '';
  const raw = String(iso).trim();
  const hasTz = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw);
  const d = new Date(hasTz ? raw : `${raw}Z`);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export default function DashboardLayout({ children }) {
  const {
    user,
    organization,
    workspaceStats,
    workspaces,
    customRoles,
    createNewWorkspace,
    switchWorkspace,
    logout,
  } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const toast = useToast();
  const location = useLocation();
  const navigate = useNavigate();

  const [profileOpen, setProfileOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [newWsModalOpen, setNewWsModalOpen] = useState(false);
  const [newCompanyName, setNewCompanyName] = useState('');
  const [creatingWs, setCreatingWs] = useState(false);
  const [wsError, setWsError] = useState('');
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [receivedTransfersCount, setReceivedTransfersCount] = useState(0);

  // Command Palette (Ctrl+K) & Top-Navbar Notification Bell
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [recentLogs, setRecentLogs] = useState([]);
  const [seenIds, setSeenIds] = useState([]);
  const mainScrollRef = useRef(null);

  const isOwner = user?.role === 'Owner';
  const canManage = isManagementRole(user?.role, customRoles);
  const visibleSidebarLinks = useMemo(
    () =>
      SIDEBAR_LINKS.filter(
        (item) => (!item.adminOnly || isOwner) && (!item.memberOnly || !isOwner)
      ),
    [isOwner]
  );

  useEffect(() => {
    if (mainScrollRef.current) {
      mainScrollRef.current.scrollTop = 0;
    }
  }, [location.pathname]);

  const notifStorageKey = organization?.id
    ? `paypulse-notif-seen-${organization.id}`
    : null;

  useEffect(() => {
    if (!notifStorageKey) {
      setSeenIds([]);
      return;
    }
    try {
      const saved = localStorage.getItem(notifStorageKey);
      setSeenIds(saved ? JSON.parse(saved) : []);
    } catch {
      setSeenIds([]);
    }
  }, [notifStorageKey]);

  const loadNotifications = useCallback(async () => {
    if (!user?.id || !organization?.id || !isOwner) {
      setRecentLogs([]);
      return;
    }
    try {
      const logs = await api.getAuditLogs();
      setRecentLogs(Array.isArray(logs) ? logs.slice(0, 8) : []);
    } catch {
      // ignore transient errors
    }
  }, [user?.id, organization?.id, isOwner]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications, location.pathname]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const unreadNotifCount = useMemo(
    () => recentLogs.filter((l) => !seenIds.includes(l.id)).length,
    [recentLogs, seenIds]
  );

  const handleMarkAllRead = () => {
    const ids = recentLogs.map((l) => l.id);
    const merged = Array.from(new Set([...seenIds, ...ids])).slice(-50);
    setSeenIds(merged);
    if (notifStorageKey) {
      localStorage.setItem(notifStorageKey, JSON.stringify(merged));
    }
  };

  useEffect(() => {
    if (!user?.id || !organization?.id) {
      setUnreadMessages(0);
      setReceivedTransfersCount(0);
      return;
    }
    let active = true;
    const fetchUnread = async () => {
      try {
        const [msgRes, trRes] = await Promise.all([
          api.getUnreadMessageCount().catch(() => null),
          api.getUnreadTransferCount().catch(() => null),
        ]);
        if (active) {
          setUnreadMessages(msgRes?.unreadCount || 0);
          setReceivedTransfersCount(
            location.pathname === '/transfers' ? 0 : trRes?.unseenCount || 0
          );
        }
      } catch {
        // ignore transient polling errors
      }
    };
    fetchUnread();
    const timer = setInterval(fetchUnread, 6000);
    window.addEventListener('paypulse:transfers-updated', fetchUnread);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener('paypulse:transfers-updated', fetchUnread);
    };
  }, [user?.id, organization?.id, location.pathname]);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const handleSwitchWorkspace = async (orgId) => {
    setSwitcherOpen(false);
    if (orgId === organization?.id) return;
    try {
      const data = await switchWorkspace(orgId);
      toast.success(
        'Workspace Switched',
        `Now operating in ${data?.organization?.companyName || 'selected workspace'}.`
      );
      navigate(location.pathname, { replace: true });
    } catch {
      // handled gracefully
    }
  };

  const handleCreateWorkspace = async (e) => {
    e.preventDefault();
    setCreatingWs(true);
    setWsError('');
    try {
      const data = await createNewWorkspace(newCompanyName);
      setNewCompanyName('');
      setNewWsModalOpen(false);
      toast.success(
        'Workspace Created',
        `${data?.organization?.companyName || newCompanyName} is ready.`
      );
      navigate('/dashboard');
    } catch (err) {
      setWsError(err.message || 'Could not create workspace');
    } finally {
      setCreatingWs(false);
    }
  };

  const initials = (user?.name || 'U')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden flex bg-slate-50 dark:bg-[#120B18] text-slate-900 dark:text-slate-100">
      {/* Dedicated Steady Dashboard Sidebar (Desktop) */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:h-screen lg:overflow-y-auto border-r border-slate-200 dark:border-white/10 bg-white dark:bg-[#140C1C] no-print">
        <div className="h-16 shrink-0 px-5 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#D9F94C] flex items-center justify-center shadow-md shadow-[#D9F94C]/20">
              <Zap className="w-4 h-4 text-[#120B18]" />
            </div>
            <span className="font-extrabold text-sm tracking-wide uppercase text-slate-900 dark:text-white">
              PAY<span className="text-amber-600 dark:text-[#D9F94C]">PULSE</span>
            </span>
          </Link>
          <span
            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
              organization?.plan === 'PRO'
                ? 'bg-[#D9F94C] text-[#120B18]'
                : 'bg-slate-200 dark:bg-white/10 text-slate-700 dark:text-slate-300'
            }`}
          >
            {organization?.plan || 'FREE'}
          </span>
        </div>

        {/* Interactive Multi-Workspace Switcher */}
        <div className="p-4 relative">
          <button
            type="button"
            onClick={() => setSwitcherOpen((p) => !p)}
            className="w-full p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#1A1024] hover:border-amber-500/40 dark:hover:border-[#D9F94C]/40 transition-colors flex items-center justify-between gap-2 text-left"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                <Building2 className="w-4 h-4 text-amber-600 dark:text-[#D9F94C] shrink-0" />
                <span className="truncate">
                  {organization?.companyName || 'Workspace'}
                </span>
              </div>
              <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-1 truncate">
                Role: {user?.role} · {workspaces.length || 1} org(s)
              </p>
            </div>
            <ChevronsUpDown className="w-4 h-4 text-slate-400 shrink-0" />
          </button>

          {switcherOpen && (
            <div className="absolute left-4 right-4 top-[78px] z-40 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#1A1024] shadow-2xl overflow-hidden">
              <div className="px-3 py-2 border-b border-slate-200 dark:border-white/10 text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Switch Workspace
              </div>
              <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-white/5">
                {workspaces.map((ws) => (
                  <button
                    key={ws.organizationId}
                    type="button"
                    onClick={() => handleSwitchWorkspace(ws.organizationId)}
                    className="w-full px-3 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-white/5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                        {ws.companyName}
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">
                        {ws.role} · {ws.plan}
                      </p>
                    </div>
                    {ws.organizationId === organization?.id && (
                      <Check className="w-3.5 h-3.5 text-amber-600 dark:text-[#D9F94C] shrink-0" />
                    )}
                  </button>
                ))}
              </div>
              {isOwner && (
                <button
                  type="button"
                  onClick={() => {
                    setSwitcherOpen(false);
                    setWsError('');
                    setNewWsModalOpen(true);
                  }}
                  className="w-full px-3 py-2.5 border-t border-slate-200 dark:border-white/10 bg-amber-400/5 dark:bg-[#D9F94C]/5 hover:bg-amber-400/15 dark:hover:bg-[#D9F94C]/15 text-xs font-semibold text-amber-700 dark:text-[#D9F94C] flex items-center gap-2 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Create New Workspace
                </button>
              )}
            </div>
          )}
        </div>

        {/* Sidebar Navigation */}
        <nav className="px-3 space-y-1">
          {visibleSidebarLinks.map(({ to, memberTo, label, memberLabel, icon: Icon }) => {
            const targetTo = !isOwner && memberTo ? memberTo : to;
            const active = location.pathname === targetTo;
            const displayLabel = !isOwner && memberLabel ? memberLabel : label;
            return (
              <Link
                key={targetTo}
                to={targetTo}
                className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium border transition-colors ${
                  active
                    ? 'bg-amber-400/15 dark:bg-[#D9F94C]/15 text-amber-700 dark:text-[#D9F94C] border-amber-500/25 dark:border-[#D9F94C]/30'
                    : 'border-transparent text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4" />
                  {displayLabel}
                </span>
                {to === '/messages' && unreadMessages > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#D9F94C] text-[#120B18]">
                    {unreadMessages}
                  </span>
                )}
                {to === '/transfers' && receivedTransfersCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-600 dark:text-[#D9F94C]">
                    {receivedTransfersCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {/* Sign Out positioned cleanly in the lower sidebar area */}
        <div className="mt-auto px-3 pt-3 pb-6 border-t border-slate-200 dark:border-white/10">
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content Area (Scrolls independently while keeping sidebar steady) */}
      <div
        ref={mainScrollRef}
        className="flex-1 flex flex-col min-w-0 lg:h-screen lg:overflow-y-auto [scrollbar-gutter:stable]"
      >
        {/* Dashboard Topbar */}
        <header className="sticky top-0 z-30 h-16 shrink-0 border-b border-slate-200 dark:border-white/10 bg-white/85 dark:bg-[#120B18]/90 backdrop-blur-md px-4 sm:px-6 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3">
            <Link to="/" className="lg:hidden flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-[#D9F94C] flex items-center justify-center">
                <Zap className="w-4 h-4 text-[#120B18]" />
              </div>
              <span className="font-bold text-sm text-slate-900 dark:text-white">
                PAYPULSE
              </span>
            </Link>
            <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-[#D9F94C]" />
              <span>Authenticated Workspace Session</span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5">
            {/* Global Ctrl+K Command Palette Button */}
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              title="Open Command Palette (Ctrl+K)"
              className="hidden sm:inline-flex items-center gap-2.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#1A1024] hover:border-emerald-500/50 dark:hover:border-[#D9F94C]/50 text-xs text-slate-500 dark:text-slate-400 transition-colors"
            >
              <Search className="w-3.5 h-3.5 text-emerald-500 dark:text-[#D9F94C]" />
              <span>Command Palette...</span>
              <kbd className="px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded bg-white dark:bg-[#120B18] border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300">
                Ctrl K
              </kbd>
            </button>
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Command Palette"
              className="sm:hidden p-2 rounded-lg border border-slate-200 dark:border-white/15 bg-slate-100 dark:bg-[#1A1024] text-slate-700 dark:text-slate-200"
            >
              <Search className="w-4 h-4" />
            </button>

            {/* Top-Navbar Notification Bell (Owner Audit Stream) */}
            {isOwner && (
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  const next = !notifOpen;
                  setNotifOpen(next);
                  if (next) loadNotifications();
                }}
                aria-label="Workspace Notifications"
                className="relative p-2 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#1A1024] hover:border-emerald-500/50 dark:hover:border-[#D9F94C]/50 text-slate-700 dark:text-slate-200 transition-colors"
              >
                <Bell className="w-4 h-4" />
                {unreadNotifCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-emerald-500 dark:bg-[#D9F94C] text-white dark:text-[#120B18] text-[10px] font-extrabold flex items-center justify-center shadow">
                    {unreadNotifCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#1A1024] shadow-2xl overflow-hidden z-50">
                  <div className="px-4 py-3 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Bell className="w-3.5 h-3.5 text-emerald-500 dark:text-[#D9F94C]" />
                      <span className="text-xs font-bold text-slate-900 dark:text-white">
                        Workspace Activity ({recentLogs.length})
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleMarkAllRead}
                      disabled={unreadNotifCount === 0}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-[#D9F94C] hover:underline disabled:opacity-40"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      Mark all as read
                    </button>
                  </div>

                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-white/5">
                    {recentLogs.length === 0 ? (
                      <div className="py-8 text-center text-xs text-slate-400">
                        No recent workspace events.
                      </div>
                    ) : (
                      recentLogs.map((log) => {
                        const isUnread = !seenIds.includes(log.id);
                        return (
                          <div
                            key={log.id}
                            className={`px-4 py-3 text-xs space-y-1 ${
                              isUnread
                                ? 'bg-emerald-500/5 dark:bg-[#D9F94C]/5'
                                : ''
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#120B18] text-slate-700 dark:text-[#D9F94C]">
                                {log.action}
                              </span>
                              <span className="text-[10px] text-slate-400">
                                {formatNotifTime(log.timestamp)}
                              </span>
                            </div>
                            <p className="text-slate-700 dark:text-slate-200 leading-snug">
                              {log.details}
                            </p>
                            <p className="text-[10px] text-slate-400">
                              By {log.actorName} ({log.actorRole})
                            </p>
                          </div>
                        );
                      })
                    )}
                  </div>

                  <div className="px-4 py-2.5 border-t border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#120B18] flex items-center justify-between">
                    <Link
                      to="/audit-logs"
                      onClick={() => setNotifOpen(false)}
                      className="text-[11px] font-semibold text-emerald-600 dark:text-[#D9F94C] hover:underline"
                    >
                      View full Audit Log →
                    </Link>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-[11px] text-slate-400 hover:text-slate-600 dark:hover:text-white"
                    >
                      Close
                    </button>
                  </div>
                </div>
              )}
            </div>
            )}

            {user && (
              <button
                type="button"
                onClick={() => setProfileOpen(true)}
                title="View My Profile"
                className="flex items-center gap-2 px-2.5 py-1 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#1A1024] hover:border-amber-500/50 dark:hover:border-[#D9F94C]/50 transition-colors cursor-pointer"
              >
                <span className="text-xs font-medium text-slate-700 dark:text-slate-200 max-w-[120px] truncate">
                  {user.name}
                </span>
                <span
                  className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md border ${getRoleBadgeStyle(
                    user.role,
                    customRoles
                  )}`}
                >
                  <ShieldCheck className="w-3 h-3" />
                  {user.role}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-white/15 bg-slate-100 hover:bg-slate-200 dark:bg-[#1A1024] dark:hover:bg-white/10 text-slate-700 dark:text-slate-200 text-xs font-medium transition-colors"
            >
              {isDark ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-slate-700" />
              )}
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="lg:hidden inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 text-rose-600 dark:text-rose-400 text-xs font-medium"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Mobile Bottom-of-Topbar Tabs + Switcher */}
        <div className="lg:hidden border-b border-slate-200 dark:border-white/10 px-3 py-2 flex items-center gap-2 overflow-x-auto bg-white dark:bg-[#140C1C] no-print">
          {visibleSidebarLinks.map(({ to, memberTo, label, memberLabel, icon: Icon }) => {
            const targetTo = !isOwner && memberTo ? memberTo : to;
            const active = location.pathname === targetTo;
            const displayLabel = !isOwner && memberLabel ? memberLabel : label;
            return (
              <Link
                key={targetTo}
                to={targetTo}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${
                  active
                    ? 'bg-amber-400/15 dark:bg-[#D9F94C]/15 text-amber-700 dark:text-[#D9F94C]'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {displayLabel}
                {to === '/messages' && unreadMessages > 0 && (
                  <span className="ml-0.5 px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-[#D9F94C] text-[#120B18]">
                    {unreadMessages}
                  </span>
                )}
              </Link>
            );
          })}
          {isOwner && (
            <button
              type="button"
              onClick={() => setNewWsModalOpen(true)}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-amber-700 dark:text-[#D9F94C] whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              New Org
            </button>
          )}
        </div>

        <main className="flex-1" key={organization?.id || 'active-org'}>
          {children}
        </main>
      </div>

      {/* Create New Workspace Modal */}
      {newWsModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm no-print"
          onClick={() => setNewWsModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#1A1024] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Building2 className="w-5 h-5 text-amber-600 dark:text-[#D9F94C]" />
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Create Additional Workspace
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setNewWsModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateWorkspace} className="p-6 space-y-4">
              {wsError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs">
                  {wsError}
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  New Company / Organization Name
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={newCompanyName}
                  onChange={(e) => setNewCompanyName(e.target.value)}
                  placeholder="PayPulse Labs Inc"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-slate-900 dark:text-white text-sm"
                />
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
                  Creates a separate 100% isolated FREE workspace with you as Owner.
                </p>
              </div>
              <div className="flex items-center justify-end gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setNewWsModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingWs}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#D9F94C] hover:bg-[#e7ff75] disabled:opacity-60 text-[#120B18] font-bold text-sm"
                >
                  <Plus className="w-4 h-4" />
                  {creatingWs ? 'Creating...' : 'Create & Switch'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* User Profile Modal */}
      {profileOpen && user && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm no-print"
          onClick={() => setProfileOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#1A1024] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between bg-amber-400/5 dark:bg-[#D9F94C]/5">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-full bg-[#D9F94C] text-[#120B18] font-extrabold text-sm flex items-center justify-center shadow-md shadow-[#D9F94C]/20">
                  {initials}
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    {user.name}
                  </h3>
                  <span
                    className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md border mt-0.5 ${getRoleBadgeStyle(
                      user.role,
                      customRoles
                    )}`}
                  >
                    <ShieldCheck className="w-3 h-3" />
                    {user.role}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setProfileOpen(false)}
                aria-label="Close profile"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#120B18] p-4 space-y-3 text-xs">
                <div className="flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                    <Mail className="w-3.5 h-3.5 text-amber-600 dark:text-[#D9F94C]" />
                    Email
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-white truncate">
                    {user.email}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                    <Building2 className="w-3.5 h-3.5 text-amber-600 dark:text-[#D9F94C]" />
                    Organization
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-white truncate">
                    {organization?.companyName}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                    <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-[#D9F94C]" />
                    Active Plan
                  </span>
                  <span className="font-mono font-bold text-amber-600 dark:text-[#D9F94C]">
                    {organization?.plan || 'FREE'} (
                    {(organization?.memberLimit ?? 10) < 0
                      ? 'Unlimited seats'
                      : `${workspaceStats?.memberCount ?? '—'}/${organization?.memberLimit ?? 10} seats`}
                    )
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                    <KeyRound className="w-3.5 h-3.5 text-amber-600 dark:text-[#D9F94C]" />
                    User ID
                  </span>
                  <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                    {user.id}
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-amber-500/20 dark:border-[#D9F94C]/20 bg-amber-400/5 dark:bg-[#D9F94C]/5 p-3.5 text-xs text-slate-700 dark:text-slate-200">
                <p className="font-semibold text-amber-700 dark:text-[#D9F94C] mb-1">
                  Role Permissions ({user.role})
                </p>
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                  {getRoleDescription(user.role, customRoles)}
                </p>
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setProfileOpen(false);
                    handleLogout();
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-xs font-semibold transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign Out
                </button>
                <button
                  type="button"
                  onClick={() => setProfileOpen(false)}
                  className="px-4 py-2 rounded-xl bg-[#D9F94C] hover:bg-[#e7ff75] text-[#120B18] text-xs font-bold transition-colors"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Global Command Palette (Ctrl+K / Cmd+K) */}
      <CommandPaletteModal
        isOpen={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onOpenCreateWorkspace={() => {
          setWsError('');
          setNewWsModalOpen(true);
        }}
      />
    </div>
  );
}
