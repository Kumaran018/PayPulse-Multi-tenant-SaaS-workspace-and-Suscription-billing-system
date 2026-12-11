import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Building2,
  ClipboardCheck,
  CornerDownLeft,
  CreditCard,
  Database,
  FileLock2,
  FolderUp,
  History,
  LayoutDashboard,
  MessageSquare,
  Moon,
  Plus,
  Search,
  Sun,
  Terminal,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import { isManagementRole } from '../lib/roles';

export default function CommandPaletteModal({
  isOpen,
  onClose,
  onOpenCreateWorkspace,
}) {
  const navigate = useNavigate();
  const {
    user,
    organization,
    workspaces,
    customRoles,
    switchWorkspace,
    refreshWorkspace,
  } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const toast = useToast();

  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef(null);

  const isOwner = user?.role === 'Owner';
  const canManage = isManagementRole(user?.role, customRoles);

  const actions = useMemo(() => {
    const items = [
      {
        id: 'nav-dashboard',
        group: 'Navigation',
        label: isOwner ? 'Go to Owner Dashboard' : 'Go to Member Dashboard',
        hint: isOwner
          ? 'Tasks, SVG charts & workspace insights'
          : 'Your assigned tasks and team updates',
        icon: LayoutDashboard,
        run: () => navigate(isOwner ? '/dashboard' : '/member-dashboard'),
      },
      ...(!isOwner
        ? [
            {
              id: 'nav-assigned-tasks',
              group: 'Navigation',
              label: 'Go to Assigned Tasks',
              hint: 'View and update tasks assigned to you',
              icon: ClipboardCheck,
              run: () => navigate('/assigned-tasks'),
            },
          ]
        : []),
      {
        id: 'nav-team',
        group: 'Navigation',
        label: isOwner ? 'Go to Team & Roles' : 'Go to Team Directory',
        hint: isOwner
          ? 'Members, custom roles & invite links'
          : 'View teammates and message directly',
        icon: Users,
        run: () => navigate('/team'),
      },
      {
        id: 'nav-messages',
        group: 'Navigation',
        label: 'Go to Direct Messages',
        hint: '1-on-1 personal team chat',
        icon: MessageSquare,
        run: () => navigate('/messages'),
      },
      {
        id: 'nav-transfers',
        group: 'Navigation',
        label: 'Go to File Transfers',
        hint: 'Share Word, Excel, PDF, ZIP & unlimited files',
        icon: FolderUp,
        run: () => navigate('/transfers'),
      },
      {
        id: 'nav-vault',
        group: 'Navigation',
        label: isOwner ? 'Go to Private Vault' : 'Go to Shared Vault',
        hint: 'Workspace secrets & notes',
        icon: FileLock2,
        run: () => navigate('/vault'),
      },
      ...(isOwner
        ? [
            {
              id: 'nav-audit',
              group: 'Navigation',
              label: 'Go to Audit Log',
              hint: 'Immutable workspace activity trail',
              icon: History,
              run: () => navigate('/audit-logs'),
            },
            {
              id: 'nav-billing',
              group: 'Navigation',
              label: 'Go to Billing & Plan',
              hint: 'Plans, GST invoices & receipts',
              icon: CreditCard,
              run: () => navigate('/billing'),
            },
            {
              id: 'nav-developers',
              group: 'Navigation',
              label: 'Go to Developers & API',
              hint: 'Workspace API keys & webhook tester',
              icon: Terminal,
              run: () => navigate('/developers'),
            },
          ]
        : []),
    ];

    if (canManage) {
      items.push(
        {
          id: 'act-new-task',
          group: 'Quick Actions',
          label: 'New Task',
          hint: 'Open Team & Roles task creation modal',
          icon: Plus,
          run: () => navigate('/team?action=new-task'),
        },
        {
          id: 'act-invite-member',
          group: 'Quick Actions',
          label: 'Invite Team Member',
          hint: 'Open Team modal to add or invite member',
          icon: UserPlus,
          run: () => navigate('/team?action=invite'),
        },
        {
          id: 'act-seed-demo',
          group: 'Quick Actions',
          label: 'Load Demo Data',
          hint: 'Seed sample tasks, vault notes & audit trail',
          icon: Database,
          run: async () => {
            try {
              const res = await api.seedDemoData();
              await refreshWorkspace();
              toast.success('Demo Workspace Loaded', res.message);
              navigate('/dashboard');
            } catch (err) {
              toast.error('Demo Seed Blocked', err.message || 'Plan limit reached');
            }
          },
        }
      );
    }

    items.push(
      {
        id: 'act-theme',
        group: 'Preferences',
        label: isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode',
        hint: 'Toggle obsidian / light theme across all pages',
        icon: isDark ? Sun : Moon,
        run: () => {
          toggleTheme();
          toast.info(
            isDark ? 'Light Theme Enabled' : 'Obsidian Dark Theme Enabled'
          );
        },
      },
      ...(isOwner
        ? [
            {
              id: 'act-new-org',
              group: 'Workspaces',
              label: 'Create New Workspace',
              hint: 'Spin up an additional isolated organization',
              icon: Plus,
              run: () => onOpenCreateWorkspace?.(),
            },
          ]
        : [])
    );

    workspaces.forEach((ws) => {
      if (ws.organizationId !== organization?.id) {
        items.push({
          id: `switch-${ws.organizationId}`,
          group: 'Switch Organization',
          label: `Switch to ${ws.companyName}`,
          hint: `${ws.role} · ${ws.plan} plan`,
          icon: Building2,
          run: async () => {
            await switchWorkspace(ws.organizationId);
            toast.success('Workspace Switched', `Active org: ${ws.companyName}`);
            navigate('/dashboard');
          },
        });
      }
    });

    return items;
  }, [
    canManage,
    isDark,
    isOwner,
    navigate,
    onOpenCreateWorkspace,
    organization?.id,
    refreshWorkspace,
    switchWorkspace,
    toast,
    toggleTheme,
    workspaces,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        a.hint.toLowerCase().includes(q) ||
        a.group.toLowerCase().includes(q)
    );
  }, [actions, query]);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [isOpen]);

  useEffect(() => {
    if (selectedIndex >= filtered.length) {
      setSelectedIndex(0);
    }
  }, [filtered.length, selectedIndex]);

  if (!isOpen) return null;

  const executeItem = (item) => {
    if (!item) return;
    onClose();
    item.run();
  };

  const handleKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((i) => (filtered.length ? (i + 1) % filtered.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((i) =>
        filtered.length ? (i - 1 + filtered.length) % filtered.length : 0
      );
    } else if (e.key === 'Enter') {
      e.preventDefault();
      executeItem(filtered[selectedIndex]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-start justify-center pt-[12vh] px-4 bg-slate-950/75 backdrop-blur-sm no-print"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#140C1C] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-white/10 flex items-center gap-3">
          <Search className="w-4 h-4 text-emerald-500 dark:text-[#D9F94C] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            placeholder="Type a command or search pages, actions, workspaces..."
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
            aria-label="Close command palette"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 space-y-1">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              No matching commands found.
            </div>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              const active = idx === selectedIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => executeItem(item)}
                  className={`w-full px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-3 text-left transition-colors ${
                    active
                      ? 'bg-emerald-500/15 dark:bg-[#D9F94C]/15 text-emerald-800 dark:text-[#D9F94C] border border-emerald-500/30 dark:border-[#D9F94C]/30'
                      : 'border border-transparent hover:bg-slate-100 dark:hover:bg-white/5 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                        active
                          ? 'bg-emerald-500 dark:bg-[#D9F94C] text-white dark:text-[#120B18]'
                          : 'bg-slate-100 dark:bg-[#1A1024] text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold truncate">{item.label}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {item.hint}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-slate-100 dark:bg-white/5 text-slate-500 dark:text-slate-400">
                      {item.group}
                    </span>
                    {active && <CornerDownLeft className="w-3.5 h-3.5 opacity-75" />}
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2.5 border-t border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#120B18] flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
          <span>Use ↑ ↓ to navigate · Enter to execute · Esc to close</span>
          <span className="font-mono font-semibold">Ctrl+K</span>
        </div>
      </div>
    </div>
  );
}
