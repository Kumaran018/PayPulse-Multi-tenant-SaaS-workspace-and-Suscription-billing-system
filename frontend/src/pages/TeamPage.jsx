import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Check,
  CheckCircle2,
  Copy,
  Crown,
  ExternalLink,
  FileLock2,
  FolderUp,
  Link2,
  Mail,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  Share2,
  Shield,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import {
  ASSIGNABLE_ROLES,
  getRoleBadgeStyle,
  getRoleDescription,
  isManagementRole,
  ROLE_GROUPS,
} from '../lib/roles';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import UpgradeModal from '../components/UpgradeModal';

function RoleOptions({ customRoles = [], currentRole = null, allowInlineCustom = false }) {
  const knownNames = new Set([
    ...ASSIGNABLE_ROLES.map((r) => r.value),
    ...customRoles.map((r) => r.name),
  ]);
  const showFallbackCurrent =
    currentRole && currentRole !== 'Owner' && !knownNames.has(currentRole);

  return (
    <>
      {customRoles.length > 0 && (
        <optgroup label="Custom Workspace Roles">
          {customRoles.map((r) => (
            <option key={r.id || r.name} value={r.name}>
              {r.name} ({r.accessLevel})
            </option>
          ))}
        </optgroup>
      )}
      {showFallbackCurrent && (
        <optgroup label="Assigned Role">
          <option value={currentRole}>{currentRole}</option>
        </optgroup>
      )}
      {allowInlineCustom && (
        <option value="__CUSTOM__">+ Type a brand-new custom role...</option>
      )}
      {ROLE_GROUPS.map((grp) => (
        <optgroup key={grp.group} label={grp.group}>
          {grp.roles.map((r) => (
            <option key={r.value} value={r.value}>
              {r.value}
            </option>
          ))}
        </optgroup>
      ))}
    </>
  );
}

export default function TeamPage() {
  const {
    user,
    organization,
    workspaceStats,
    customRoles,
    refreshWorkspace,
    refreshCustomRoles,
  } = useAuth();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [members, setMembers] = useState([]);
  const [invites, setInvites] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copiedId, setCopiedId] = useState(null);
  const [recentAddedMember, setRecentAddedMember] = useState(null);
  const [recentInvite, setRecentInvite] = useState(null);
  const [resendingInviteId, setResendingInviteId] = useState(null);
  const [deletingInviteId, setDeletingInviteId] = useState(null);
  const [copiedMsgId, setCopiedMsgId] = useState(null);

  // Auto-Email (Gmail SMTP) modal state
  const [smtpModalOpen, setSmtpModalOpen] = useState(false);
  const [smtpConfigured, setSmtpConfigured] = useState(false);
  const [savingSmtp, setSavingSmtp] = useState(false);
  const [smtpError, setSmtpError] = useState('');
  const [smtpForm, setSmtpForm] = useState({
    smtpHost: 'smtp.gmail.com',
    smtpPort: 587,
    smtpUser: '',
    smtpPassword: '',
  });

  // Add Member modal
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [memberForm, setMemberForm] = useState({
    name: '',
    email: '',
    tempPassword: '',
    role: 'Member',
    customRoleName: '',
    customAccessLevel: 'Contributor',
  });

  // Tokenized Invite modal
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [inviteForm, setInviteForm] = useState({
    email: '',
    phone: '',
    role: 'Member',
    customRoleName: '',
    customAccessLevel: 'Contributor',
  });

  // Custom Role Builder modal
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [savingRole, setSavingRole] = useState(false);
  const [deletingRoleId, setDeletingRoleId] = useState(null);
  const [roleForm, setRoleForm] = useState({
    name: '',
    accessLevel: 'Contributor',
    description: '',
  });

  // New Task Assignment modal (in Team & Roles)
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [savingTask, setSavingTask] = useState(false);
  const [taskForm, setTaskForm] = useState({
    title: '',
    description: '',
    privateNotes: '',
    assignedTo: '',
    status: 'Todo',
  });

  // Automatic Seat Limit / Plan Limit modal
  const [seatLimitModal, setSeatLimitModal] = useState({
    open: false,
    title: 'Seat Limit Reached — Upgrade to Pro',
    message: '',
  });

  const canManageTeam = user?.role === 'Owner';

  const loadTeam = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [memberList, inviteList, smtpStatus] = await Promise.all([
        api.getTeam(),
        canManageTeam ? api.getInvites().catch(() => []) : Promise.resolve([]),
        canManageTeam ? api.getSmtpConfig().catch(() => null) : Promise.resolve(null),
      ]);
      setMembers(memberList);
      setInvites(inviteList);
      if (smtpStatus) {
        setSmtpConfigured(Boolean(smtpStatus.configured));
        setSmtpForm((prev) => ({
          ...prev,
          smtpHost: smtpStatus.smtpHost || 'smtp.gmail.com',
          smtpPort: smtpStatus.smtpPort || 587,
          smtpUser: smtpStatus.smtpUser || prev.smtpUser,
        }));
      }
      await refreshWorkspace();
    } catch (err) {
      setError(err.message || 'Failed to load team members');
    } finally {
      setLoading(false);
    }
  }, [canManageTeam, refreshWorkspace]);

  useEffect(() => {
    loadTeam();
  }, [loadTeam]);

  useEffect(() => {
    const action = searchParams.get('action');
    if (action === 'invite' && canManageTeam) {
      setError('');
      setInviteModalOpen(true);
      setSearchParams({}, { replace: true });
    } else if (action === 'new-task' && canManageTeam) {
      setError('');
      setTaskModalOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [canManageTeam, searchParams, setSearchParams]);

  const handleCreateTask = async (e) => {
    e.preventDefault();
    setSavingTask(true);
    setError('');
    try {
      const created = await api.createTask({
        title: taskForm.title,
        description: taskForm.description,
        privateNotes: taskForm.privateNotes,
        assignedTo: taskForm.assignedTo || null,
        status: taskForm.status,
      });
      setTaskModalOpen(false);
      setTaskForm({
        title: '',
        description: '',
        privateNotes: '',
        assignedTo: '',
        status: 'Todo',
      });
      await refreshWorkspace();
      toast.success(
        'Task Created',
        created.assigneeName
          ? `"${created.title}" assigned to ${created.assigneeName}.`
          : `"${created.title}" added to Dashboard.`
      );
    } catch (err) {
      if (err.code === 'PLAN_LIMIT_REACHED') {
        setTaskModalOpen(false);
        setSeatLimitModal({
          open: true,
          title: 'Task Limit Reached — Upgrade to Pro',
          message: err.message,
        });
      } else {
        setError(err.message || 'Unable to create task');
      }
    } finally {
      setSavingTask(false);
    }
  };

  const handleAddMember = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    const isInlineCustom = memberForm.role === '__CUSTOM__';
    const resolvedRole = isInlineCustom
      ? memberForm.customRoleName.trim()
      : memberForm.role;
    if (!resolvedRole) {
      setError('Please enter a custom role title.');
      setSubmitting(false);
      return;
    }
    try {
      const payload = {
        name: memberForm.name,
        email: memberForm.email,
        tempPassword: memberForm.tempPassword,
        role: resolvedRole,
        ...(isInlineCustom ? { accessLevel: memberForm.customAccessLevel } : {}),
      };
      const created = await api.addMember(payload);
      setMembers((prev) => [...prev, created]);
      setRecentAddedMember(created);
      setAddModalOpen(false);
      toast.success('Member Added', `${created.name} joined as ${created.role}.`);
      setMemberForm({
        name: '',
        email: '',
        tempPassword: '',
        role: 'Member',
        customRoleName: '',
        customAccessLevel: 'Contributor',
      });
      await Promise.all([refreshWorkspace(), refreshCustomRoles()]);
    } catch (err) {
      if (err.code === 'SEAT_LIMIT_REACHED') {
        setAddModalOpen(false);
        setSeatLimitModal({ open: true, message: err.message });
      } else {
        setError(err.message || 'Unable to add team member');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateInvite = async (e) => {
    e.preventDefault();
    setInviting(true);
    setError('');
    const isInlineCustom = inviteForm.role === '__CUSTOM__';
    const resolvedRole = isInlineCustom
      ? inviteForm.customRoleName.trim()
      : inviteForm.role;
    if (!resolvedRole) {
      setError('Please enter a custom role title.');
      setInviting(false);
      return;
    }
    try {
      const payload = {
        email: inviteForm.email,
        role: resolvedRole,
        frontendOrigin: window.location.origin,
        ...(inviteForm.phone.trim() ? { phone: inviteForm.phone.trim() } : {}),
        ...(isInlineCustom ? { accessLevel: inviteForm.customAccessLevel } : {}),
      };
      const created = await api.createInvite(payload);
      setInvites((prev) => [created, ...prev]);
      setRecentInvite(created);
      setInviteModalOpen(false);
      if (created.emailSent) {
        toast.success(
          'Invitation Email Sent',
          created.emailMessage || `Delivered to ${created.email}.`
        );
      } else {
        toast.info(
          'Invite Link Created',
          'Use Open Mail App, WhatsApp, or Copy Link to deliver it to mobile/laptop.'
        );
      }
      setInviteForm({
        email: '',
        phone: '',
        role: 'Member',
        customRoleName: '',
        customAccessLevel: 'Contributor',
      });
      await refreshCustomRoles();
    } catch (err) {
      if (err.code === 'SEAT_LIMIT_REACHED') {
        setInviteModalOpen(false);
        setSeatLimitModal({ open: true, message: err.message });
      } else {
        setError(err.message || 'Unable to generate invite link');
      }
    } finally {
      setInviting(false);
    }
  };

  const handleCreateCustomRole = async (e) => {
    e.preventDefault();
    setSavingRole(true);
    setError('');
    try {
      await api.createCustomRole({
        name: roleForm.name.trim(),
        accessLevel: roleForm.accessLevel,
        description: roleForm.description.trim() || null,
      });
      toast.success('Custom Role Created', `"${roleForm.name.trim()}" (${roleForm.accessLevel}) is ready.`);
      setRoleModalOpen(false);
      setRoleForm({ name: '', accessLevel: 'Contributor', description: '' });
      await refreshCustomRoles();
    } catch (err) {
      setError(err.message || 'Could not create custom role');
    } finally {
      setSavingRole(false);
    }
  };

  const handleDeleteCustomRole = async (roleId) => {
    setDeletingRoleId(roleId);
    setError('');
    try {
      await api.deleteCustomRole(roleId);
      await refreshCustomRoles();
      toast.info('Custom Role Deleted', 'Removed custom role from workspace.');
    } catch (err) {
      setError(err.message || 'Could not remove custom role');
    } finally {
      setDeletingRoleId(null);
    }
  };

  const handleDeleteInvite = async (inv) => {
    setDeletingInviteId(inv.id);
    setError('');
    try {
      await api.deleteInvite(inv.id);
      setInvites((prev) => prev.filter((item) => item.id !== inv.id));
      if (recentInvite?.id === inv.id) {
        setRecentInvite(null);
      }
      await refreshWorkspace();
      toast.info('Invite Deleted', `Removed invite link for ${inv.email}.`);
    } catch (err) {
      setError(err.message || 'Could not delete invite link');
    } finally {
      setDeletingInviteId(null);
    }
  };

  const getInviteUrl = (inv) =>
    inv.inviteUrl || `${window.location.origin}/accept-invite/${inv.token}`;

  const getInviteText = (inv) => {
    const url = getInviteUrl(inv);
    const company =
      inv.companyName || organization?.companyName || 'PayPulse Workspace';
    return `Hi! You have been invited to join ${company} on PayPulse as ${inv.role}.\n\nOpen this link on your laptop or mobile browser to accept and join:\n${url}`;
  };

  const getGmailComposeHref = (inv) => {
    const company =
      inv.companyName || organization?.companyName || 'PayPulse Workspace';
    const subject = encodeURIComponent(
      `Invitation to join ${company} on PayPulse (${inv.role})`
    );
    const body = encodeURIComponent(getInviteText(inv));
    return `https://mail.google.com/mail/u/0/?view=cm&fs=1&tf=1&to=${encodeURIComponent(
      inv.email
    )}&su=${subject}&body=${body}`;
  };

  const getOutlookComposeHref = (inv) => {
    const company =
      inv.companyName || organization?.companyName || 'PayPulse Workspace';
    const subject = encodeURIComponent(
      `Invitation to join ${company} on PayPulse (${inv.role})`
    );
    const body = encodeURIComponent(getInviteText(inv));
    return `https://outlook.live.com/mail/0/deeplink/compose?to=${encodeURIComponent(
      inv.email
    )}&subject=${subject}&body=${body}`;
  };

  const getWhatsAppAppHref = (inv) => {
    const phoneDigits = (inv.phone || '').replace(/\D/g, '');
    const phonePart = phoneDigits ? `phone=${phoneDigits}&` : '';
    const text = encodeURIComponent(getInviteText(inv));
    return `whatsapp://send?${phonePart}text=${text}`;
  };

  const getWhatsAppApiHref = (inv) => {
    const phoneDigits = (inv.phone || '').replace(/\D/g, '');
    const phonePart = phoneDigits ? `phone=${phoneDigits}&` : '';
    const text = encodeURIComponent(getInviteText(inv));
    return `https://api.whatsapp.com/send?${phonePart}text=${text}`;
  };

  const handleNativeShare = async (inv) => {
    if (!navigator.share) {
      handleCopyInviteMessage(inv);
      return;
    }
    try {
      await navigator.share({
        title: `PayPulse Invite (${inv.role})`,
        text: getInviteText(inv),
        url: getInviteUrl(inv),
      });
    } catch {
      // user cancelled share sheet
    }
  };

  const handleCopyInviteMessage = async (inv) => {
    const text = getInviteText(inv);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsgId(inv.id);
      toast.success('Full Invite Message Copied', 'Paste it directly into WhatsApp, Gmail, or SMS.');
      setTimeout(() => setCopiedMsgId(null), 2000);
    } catch {
      setError(text);
    }
  };

  const handleSaveSmtp = async (e) => {
    e.preventDefault();
    setSavingSmtp(true);
    setSmtpError('');
    try {
      const saved = await api.saveSmtpConfig({
        smtpHost: smtpForm.smtpHost,
        smtpPort: Number(smtpForm.smtpPort) || 587,
        smtpUser: smtpForm.smtpUser,
        smtpPassword: smtpForm.smtpPassword,
        useTls: Number(smtpForm.smtpPort) !== 465,
      });
      setSmtpConfigured(Boolean(saved.configured));
      setSmtpModalOpen(false);
      setSmtpForm((p) => ({ ...p, smtpPassword: '' }));
      toast.success(
        'Gmail Auto-Email Verified & Saved',
        'Now click Send Real Email Now or Send Invite Link to deliver real emails.'
      );
    } catch (err) {
      setSmtpError(err.message || 'Could not verify SMTP settings');
    } finally {
      setSavingSmtp(false);
    }
  };

  const handleCopyInvite = async (inv) => {
    const url = getInviteUrl(inv);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(inv.id);
      toast.success('Invite Link Copied', 'Share this link with your teammate.');
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setError(`Invite link: ${url}`);
    }
  };

  const handleResendInvite = async (inv) => {
    setResendingInviteId(inv.id);
    setError('');
    try {
      const updated = await api.resendInviteEmail(inv.id);
      setInvites((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
      setRecentInvite(updated);
      if (updated.emailSent) {
        toast.success('Invitation Email Sent', updated.emailMessage);
      } else {
        toast.info('SMTP Not Configured', updated.emailMessage);
      }
    } catch (err) {
      setError(err.message || 'Unable to resend invitation email');
    } finally {
      setResendingInviteId(null);
    }
  };

  const handleRoleChange = async (memberId, nextRole) => {
    setError('');
    try {
      const updated = await api.updateMemberRole(memberId, nextRole);
      setMembers((prev) =>
        prev.map((m) => (m.id === updated.id ? updated : m))
      );
      toast.success('Role Updated', `${updated.name} is now ${updated.role}.`);
    } catch (err) {
      setError(err.message || 'Could not update role');
    }
  };

  const memberCount = workspaceStats?.memberCount ?? members.length;
  const memberLimit =
    workspaceStats?.memberLimit ?? organization?.memberLimit ?? 10;
  const isUnlimitedSeats = memberLimit < 0;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            {canManageTeam ? 'Team & Role Permissions' : 'Team Directory'}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {canManageTeam ? (
              <>
                Manage members and tokenized invite links in{' '}
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  {organization?.companyName}
                </span>{' '}
                · {memberCount}/{isUnlimitedSeats ? 'Unlimited' : memberLimit} seats used ({organization?.plan || 'FREE'} plan)
              </>
            ) : (
              <>
                View active teammates in{' '}
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  {organization?.companyName}
                </span>{' '}
                and start 1-on-1 direct chats.
              </>
            )}
          </p>
        </div>

        {canManageTeam && (
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setError('');
                setTaskForm({
                  title: '',
                  description: '',
                  privateNotes: '',
                  assignedTo: '',
                  status: 'Todo',
                });
                setTaskModalOpen(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white font-bold text-xs sm:text-sm shadow-lg shadow-emerald-500/20 transition-colors"
            >
              <Plus className="w-4 h-4" />
              New Task
            </button>
            <button
              type="button"
              onClick={() => {
                setError('');
                setRoleModalOpen(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#1A1024] hover:border-amber-500/50 dark:hover:border-[#D9F94C]/50 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors"
            >
              <Sparkles className="w-4 h-4 text-amber-600 dark:text-[#D9F94C]" />
              Create Custom Role
            </button>
            <button
              type="button"
              onClick={() => {
                setError('');
                setInviteModalOpen(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#1A1024] hover:border-amber-500/50 dark:hover:border-[#D9F94C]/50 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors"
            >
              <Link2 className="w-4 h-4 text-amber-600 dark:text-[#D9F94C]" />
              Send Invite Link
            </button>
            <button
              type="button"
              onClick={() => {
                setError('');
                setAddModalOpen(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#D9F94C] hover:bg-[#e7ff75] text-[#120B18] font-bold text-sm shadow-lg shadow-[#D9F94C]/20 transition-colors"
            >
              <UserPlus className="w-4 h-4" />
              Add Member
            </button>
          </div>
        )}
      </div>

      {/* Seat Capacity Strip (Owner Only) */}
      {canManageTeam && (
      <div className="p-4 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-400/10 dark:bg-[#D9F94C]/10 border border-amber-500/25 dark:border-[#D9F94C]/25 flex items-center justify-center">
            <Users className="w-5 h-5 text-amber-600 dark:text-[#D9F94C]" />
          </div>
          <div>
            <p className="text-sm font-bold text-slate-900 dark:text-white">
              {isUnlimitedSeats
                ? `Workspace Seat Quota: ${memberCount} active members (Unlimited seats)`
                : `Workspace Seat Quota: ${memberCount} of ${memberLimit} seats occupied`}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isUnlimitedSeats
                ? 'Corporate UNLIMITED plan active — add as many team members as needed.'
                : memberCount >= memberLimit
                ? 'Seat limit reached — upgrade your plan in Billing for more team seats.'
                : `${memberLimit - memberCount} seat(s) available on your ${organization?.plan || 'FREE'} plan.`}
            </p>
          </div>
        </div>
        <div className="w-full sm:w-48 h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all ${
              !isUnlimitedSeats && memberCount >= memberLimit
                ? 'bg-amber-500'
                : 'bg-[#D9F94C]'
            }`}
            style={{
              width: `${
                isUnlimitedSeats
                  ? 100
                  : Math.min(100, Math.round((memberCount / memberLimit) * 100))
              }%`,
            }}
          />
        </div>
      </div>
      )}

      {recentAddedMember && (
        <div className="p-3.5 rounded-xl bg-amber-400/10 dark:bg-[#D9F94C]/10 border border-amber-500/30 dark:border-[#D9F94C]/30 text-sm flex flex-wrap items-center justify-between gap-3">
          <div className="text-slate-800 dark:text-slate-100 text-xs sm:text-sm">
            <span className="font-bold">{recentAddedMember.name}</span> ({recentAddedMember.role}) added to workspace.
          </div>
          <div className="flex items-center gap-2">
            <Link
              to={`/messages?peer=${recentAddedMember.id}`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D9F94C] hover:bg-[#e7ff75] text-[#120B18] text-xs font-bold shadow-sm transition-colors"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              Message {recentAddedMember.name}
            </Link>
            <button
              type="button"
              onClick={() => setRecentAddedMember(null)}
              className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {recentInvite && (
        <div
          className={`p-4 rounded-2xl border text-xs sm:text-sm space-y-3 ${
            recentInvite.emailSent
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-900 dark:text-emerald-200'
              : 'bg-amber-500/10 border-amber-500/30 text-amber-900 dark:text-amber-200'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <p className="font-bold">
                {recentInvite.emailSent
                  ? `Email sent to ${recentInvite.email}`
                  : `Invite link ready for ${recentInvite.email} (${recentInvite.role})`}
              </p>
              <p className="text-xs opacity-90">
                {recentInvite.emailMessage ||
                  'Share this tokenized link directly via Mail App, WhatsApp, or Copy Link.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setRecentInvite(null)}
              className="p-1 rounded-lg opacity-70 hover:opacity-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="px-3 py-2 rounded-xl bg-white/80 dark:bg-[#120B18] border border-black/10 dark:border-white/10 font-mono text-[11px] text-slate-800 dark:text-[#D9F94C] break-all select-all">
            {getInviteUrl(recentInvite)}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href={getGmailComposeHref(recentInvite)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D9F94C] hover:bg-[#e7ff75] text-[#120B18] text-xs font-bold shadow-sm transition-colors"
            >
              <Mail className="w-3.5 h-3.5" />
              Gmail Compose
              <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href={getWhatsAppAppHref(recentInvite)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-white text-xs font-bold shadow-sm transition-colors"
            >
              <Share2 className="w-3.5 h-3.5" />
              WhatsApp App
            </a>
            <button
              type="button"
              onClick={() => handleCopyInvite(recentInvite)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-black/15 dark:border-white/15 bg-white/70 dark:bg-[#1A1024] text-slate-800 dark:text-slate-100 text-xs font-semibold"
            >
              {copiedId === recentInvite.id ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                  Copied!
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy Link
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-sm flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Member Table */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024] shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-[#120B18] text-xs uppercase text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-white/10">
              <tr>
                <th className="text-left px-6 py-3.5 font-semibold">Member</th>
                <th className="text-left px-6 py-3.5 font-semibold">Email</th>
                <th className="text-left px-6 py-3.5 font-semibold">Role</th>
                <th className="text-right px-6 py-3.5 font-semibold">
                  Permissions / Role Control
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-white/10">
              {loading ? (
                <tr>
                  <td
                    colSpan={4}
                    className="px-6 py-10 text-center text-xs text-slate-400"
                  >
                    Loading team members...
                  </td>
                </tr>
              ) : (
                members.map((member) => {
                  const isOwner = member.role === 'Owner';
                  const isSelf = member.id === user?.id;
                  return (
                    <tr
                      key={member.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                    >
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-full bg-amber-400/15 dark:bg-[#D9F94C]/15 border border-amber-500/30 dark:border-[#D9F94C]/30 text-amber-700 dark:text-[#D9F94C] font-bold text-xs flex items-center justify-center uppercase">
                            {member.name.slice(0, 2)}
                          </div>
                          <div>
                            <p className="font-semibold text-slate-900 dark:text-white">
                              {member.name}{' '}
                              {isSelf && (
                                <span className="text-[11px] font-normal text-amber-600 dark:text-[#D9F94C]">
                                  (You)
                                </span>
                              )}
                            </p>
                            <p className="text-[11px] font-mono text-slate-400">
                              ID: {member.id.slice(-8)}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-slate-600 dark:text-slate-300">
                        <span className="inline-flex items-center gap-1.5 text-xs">
                          <Mail className="w-3.5 h-3.5 text-slate-400" />
                          {member.email}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${getRoleBadgeStyle(
                            member.role,
                            customRoles
                          )}`}
                        >
                          {isOwner ? (
                            <Crown className="w-3.5 h-3.5" />
                          ) : isManagementRole(member.role, customRoles) ? (
                            <ShieldCheck className="w-3.5 h-3.5" />
                          ) : (
                            <Shield className="w-3.5 h-3.5" />
                          )}
                          {member.role}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-2">
                          {isOwner ? (
                            <span className="text-xs text-slate-400 italic">
                              Workspace Owner (locked)
                            </span>
                          ) : canManageTeam ? (
                            <select
                              value={member.role}
                              onChange={(e) =>
                                handleRoleChange(member.id, e.target.value)
                              }
                              aria-label={`Change role for ${member.name}`}
                              className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#D9F94C]/40"
                            >
                              <RoleOptions
                                customRoles={customRoles}
                                currentRole={member.role}
                              />
                            </select>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-100/70 dark:bg-[#120B18] text-[11px] font-medium text-slate-500 dark:text-slate-400 cursor-not-allowed">
                              Role Locked ({member.role})
                            </span>
                          )}

                          {!isSelf && (
                            <>
                              <Link
                                to={`/transfers?recipient=${member.id}`}
                                title={`Send files directly to ${member.name}`}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500 text-emerald-700 dark:text-emerald-300 hover:text-white text-xs font-bold transition-colors"
                              >
                                <FolderUp className="w-3.5 h-3.5" />
                                Send File
                              </Link>
                              <Link
                                to={`/messages?peer=${member.id}`}
                                title={`Message ${member.name} privately`}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-500/30 dark:border-[#D9F94C]/30 bg-amber-400/10 dark:bg-[#D9F94C]/10 hover:bg-[#D9F94C] text-amber-700 dark:text-[#D9F94C] hover:text-[#120B18] text-xs font-bold transition-colors"
                              >
                                <MessageSquare className="w-3.5 h-3.5" />
                                Message
                              </Link>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pending & Recent Invitations Table */}
      {canManageTeam && (
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024] shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Link2 className="w-4 h-4 text-amber-600 dark:text-[#D9F94C]" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Tokenized Invite Links
              </h2>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {invites.length} invite(s)
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-[#120B18] text-xs uppercase text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-white/10">
                <tr>
                  <th className="text-left px-6 py-3 font-semibold">Email</th>
                  <th className="text-left px-6 py-3 font-semibold">Role</th>
                  <th className="text-left px-6 py-3 font-semibold">Status</th>
                  <th className="text-right px-6 py-3 font-semibold">Invite URL</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-white/10">
                {invites.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="px-6 py-8 text-center text-xs text-slate-400"
                    >
                      No invite links created yet. Click &quot;Send Invite Link&quot; to generate one.
                    </td>
                  </tr>
                ) : (
                  invites.map((inv) => (
                    <tr key={inv.id} className="hover:bg-slate-50/70 dark:hover:bg-white/5">
                      <td className="px-6 py-3.5 text-xs font-semibold text-slate-900 dark:text-white">
                        {inv.email}
                      </td>
                      <td className="px-6 py-3.5 text-xs text-slate-600 dark:text-slate-300">
                        {inv.role}
                      </td>
                      <td className="px-6 py-3.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                              inv.status === 'PENDING'
                                ? 'bg-amber-400/15 dark:bg-[#D9F94C]/15 text-amber-700 dark:text-[#D9F94C]'
                                : 'bg-slate-200 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {inv.status}
                          </span>
                          {inv.emailSent ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30">
                              Email Sent
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 dark:bg-white/5 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-white/10">
                              Manual / Mail App
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-3.5 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          <a
                            href={getGmailComposeHref(inv)}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={`Send invite to ${inv.email} via Gmail`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#D9F94C]/15 hover:bg-[#D9F94C] text-amber-700 dark:text-[#D9F94C] hover:text-[#120B18] border border-amber-500/30 dark:border-[#D9F94C]/30 text-xs font-semibold transition-colors"
                          >
                            <Mail className="w-3.5 h-3.5" />
                            Gmail Compose
                          </a>
                          <a
                            href={getWhatsAppAppHref(inv)}
                            title="Open WhatsApp App with pre-filled invite"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500 text-emerald-700 dark:text-emerald-300 hover:text-white border border-emerald-500/30 text-xs font-semibold transition-colors"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                            WhatsApp App
                          </a>
                          <button
                            type="button"
                            onClick={() => handleCopyInvite(inv)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/15 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-amber-500/50 dark:hover:border-[#D9F94C]/50"
                          >
                            {copiedId === inv.id ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-amber-600 dark:text-[#D9F94C]" />
                                Copied!
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                Copy Link
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteInvite(inv)}
                            disabled={deletingInviteId === inv.id}
                            title={
                              inv.status === 'PENDING'
                                ? 'Delete pending invite link'
                                : 'Delete invite link'
                            }
                            aria-label={`Delete invite link for ${inv.email}`}
                            className="inline-flex items-center justify-center p-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500 text-rose-600 dark:text-rose-400 hover:text-white disabled:opacity-50 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Unlimited Custom Workspace Roles Directory (Owner Only) */}
      {canManageTeam && (
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024] shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-4 h-4 text-amber-600 dark:text-[#D9F94C]" />
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Custom Workspace Roles (Unlimited)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                36 built-in department presets + unlimited custom titles for your company structure.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {customRoles.length} custom role(s)
            </span>
            {canManageTeam && (
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setRoleModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-500/30 dark:border-[#D9F94C]/30 bg-amber-400/10 dark:bg-[#D9F94C]/10 text-xs font-bold text-amber-700 dark:text-[#D9F94C] hover:bg-amber-400/20 dark:hover:bg-[#D9F94C]/20 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                New Role
              </button>
            )}
          </div>
        </div>

        <div className="p-6">
          {customRoles.length === 0 ? (
            <div className="text-center py-6 text-xs text-slate-500 dark:text-slate-400">
              No custom roles defined yet. Click &quot;Create Custom Role&quot; or type a new role while adding/inviting members to create unlimited roles.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {customRoles.map((cr) => (
                <div
                  key={cr.id}
                  className="p-3.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-[#120B18] flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {cr.name}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                          cr.accessLevel === 'Management'
                            ? 'bg-purple-500/15 text-purple-700 dark:text-[#C9C4FF] border-purple-500/30'
                            : 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/30'
                        }`}
                      >
                        {cr.accessLevel}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                      {cr.description ||
                        (cr.accessLevel === 'Management'
                          ? 'Full task, team, and admin vault access.'
                          : 'Contributor task & workspace note access.')}
                    </p>
                  </div>
                  {canManageTeam && (
                    <button
                      type="button"
                      disabled={deletingRoleId === cr.id}
                      onClick={() => handleDeleteCustomRole(cr.id)}
                      title={`Delete custom role ${cr.name}`}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors shrink-0 disabled:opacity-40"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      )}

      {/* Direct Add Member Modal */}
      {addModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#1A1024] shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Add Team Member Directly
              </h3>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddMember} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={memberForm.name}
                  onChange={(e) =>
                    setMemberForm((p) => ({ ...p, name: e.target.value }))
                  }
                  placeholder="Priya Nair"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-slate-900 dark:text-white text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Work Email
                </label>
                <input
                  type="email"
                  required
                  value={memberForm.email}
                  onChange={(e) =>
                    setMemberForm((p) => ({ ...p, email: e.target.value }))
                  }
                  placeholder="priya@company.com"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-slate-900 dark:text-white text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Temporary Password
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={memberForm.tempPassword}
                  onChange={(e) =>
                    setMemberForm((p) => ({ ...p, tempPassword: e.target.value }))
                  }
                  placeholder="Minimum 6 characters"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-slate-900 dark:text-white text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Assigned Role
                </label>
                <select
                  value={memberForm.role}
                  onChange={(e) =>
                    setMemberForm((p) => ({ ...p, role: e.target.value }))
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-slate-900 dark:text-white text-sm"
                >
                  <RoleOptions customRoles={customRoles} allowInlineCustom />
                </select>
                {memberForm.role === '__CUSTOM__' ? (
                  <div className="mt-3 p-3 rounded-xl border border-amber-500/30 dark:border-[#D9F94C]/30 bg-amber-400/5 dark:bg-[#D9F94C]/5 space-y-2.5">
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={60}
                      value={memberForm.customRoleName}
                      onChange={(e) =>
                        setMemberForm((p) => ({
                          ...p,
                          customRoleName: e.target.value,
                        }))
                      }
                      placeholder="e.g. SAP Lead Architect, Delivery Head..."
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/15 bg-white dark:bg-[#120B18] text-slate-900 dark:text-white text-xs"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        Permission Tier:
                      </span>
                      <select
                        value={memberForm.customAccessLevel}
                        onChange={(e) =>
                          setMemberForm((p) => ({
                            ...p,
                            customAccessLevel: e.target.value,
                          }))
                        }
                        className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/15 bg-white dark:bg-[#120B18] text-slate-900 dark:text-white text-xs font-semibold"
                      >
                        <option value="Contributor">Contributor (Tasks & Vault Read)</option>
                        <option value="Management">Management (Admin & Team Control)</option>
                      </select>
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
                    {getRoleDescription(memberForm.role, customRoles)}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setAddModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#D9F94C] hover:bg-[#e7ff75] disabled:opacity-60 text-[#120B18] font-bold text-sm"
                >
                  <UserPlus className="w-4 h-4" />
                  {submitting ? 'Adding...' : 'Add Member'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Send Tokenized Invite Modal */}
      {inviteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#1A1024] shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Generate Tokenized Invite Link
              </h3>
              <button
                type="button"
                onClick={() => setInviteModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateInvite} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Recipient Email
                </label>
                <input
                  type="email"
                  required
                  value={inviteForm.email}
                  onChange={(e) =>
                    setInviteForm((p) => ({ ...p, email: e.target.value }))
                  }
                  placeholder="teammate@company.com"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-slate-900 dark:text-white text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  WhatsApp Mobile Number (optional, with country code)
                </label>
                <input
                  type="tel"
                  value={inviteForm.phone}
                  onChange={(e) =>
                    setInviteForm((p) => ({ ...p, phone: e.target.value }))
                  }
                  placeholder="e.g. 919876543210"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-slate-900 dark:text-white text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Role
                </label>
                <select
                  value={inviteForm.role}
                  onChange={(e) =>
                    setInviteForm((p) => ({ ...p, role: e.target.value }))
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-slate-900 dark:text-white text-sm"
                >
                  <RoleOptions customRoles={customRoles} allowInlineCustom />
                </select>
                {inviteForm.role === '__CUSTOM__' ? (
                  <div className="mt-3 p-3 rounded-xl border border-amber-500/30 dark:border-[#D9F94C]/30 bg-amber-400/5 dark:bg-[#D9F94C]/5 space-y-2.5">
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={60}
                      value={inviteForm.customRoleName}
                      onChange={(e) =>
                        setInviteForm((p) => ({
                          ...p,
                          customRoleName: e.target.value,
                        }))
                      }
                      placeholder="e.g. Cloud Security Specialist..."
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-white/15 bg-white dark:bg-[#120B18] text-slate-900 dark:text-white text-xs"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        Permission Tier:
                      </span>
                      <select
                        value={inviteForm.customAccessLevel}
                        onChange={(e) =>
                          setInviteForm((p) => ({
                            ...p,
                            customAccessLevel: e.target.value,
                          }))
                        }
                        className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/15 bg-white dark:bg-[#120B18] text-slate-900 dark:text-white text-xs font-semibold"
                      >
                        <option value="Contributor">Contributor (Tasks & Vault Read)</option>
                        <option value="Management">Management (Admin & Team Control)</option>
                      </select>
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
                    {getRoleDescription(inviteForm.role, customRoles)}
                  </p>
                )}
              </div>
              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setInviteModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={inviting}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#D9F94C] hover:bg-[#e7ff75] disabled:opacity-60 text-[#120B18] font-bold text-sm"
                >
                  <Send className="w-4 h-4" />
                  {inviting ? 'Generating...' : 'Create Invite Link'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Unlimited Custom Role Modal */}
      {roleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#1A1024] shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-600 dark:text-[#D9F94C]" />
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Create Custom Role
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setRoleModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateCustomRole} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Role Title
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={60}
                  value={roleForm.name}
                  onChange={(e) =>
                    setRoleForm((p) => ({ ...p, name: e.target.value }))
                  }
                  placeholder="e.g. Cloud Architect, Payroll Lead, Intern..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-slate-900 dark:text-white text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Permission Level
                </label>
                <select
                  value={roleForm.accessLevel}
                  onChange={(e) =>
                    setRoleForm((p) => ({ ...p, accessLevel: e.target.value }))
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-slate-900 dark:text-white text-sm"
                >
                  <option value="Contributor">
                    Contributor — View assigned tasks, update status, read team vault
                  </option>
                  <option value="Management">
                    Management — Create/delete tasks, manage members, admin vault access
                  </option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Description (optional)
                </label>
                <textarea
                  rows={2}
                  maxLength={240}
                  value={roleForm.description}
                  onChange={(e) =>
                    setRoleForm((p) => ({ ...p, description: e.target.value }))
                  }
                  placeholder="Responsibilities for this company role..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-slate-900 dark:text-white text-sm"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setRoleModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingRole}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#D9F94C] hover:bg-[#e7ff75] disabled:opacity-60 text-[#120B18] font-bold text-sm"
                >
                  <Plus className="w-4 h-4" />
                  {savingRole ? 'Saving...' : 'Create Role'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* New Workspace Task Modal (Assign to Team Members) */}
      {taskModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#1A1024] shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Create &amp; Assign Workspace Task
              </h3>
              <button
                type="button"
                onClick={() => setTaskModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateTask} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Task Title
                </label>
                <input
                  type="text"
                  required
                  value={taskForm.title}
                  onChange={(e) =>
                    setTaskForm((p) => ({ ...p, title: e.target.value }))
                  }
                  placeholder="Implement webhook signature verification"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-slate-900 dark:text-white text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={taskForm.description}
                  onChange={(e) =>
                    setTaskForm((p) => ({ ...p, description: e.target.value }))
                  }
                  placeholder="Scope, deliverables, or acceptance criteria..."
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-slate-900 dark:text-white text-sm"
                />
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-[#D9F94C] mb-1.5">
                  <FileLock2 className="w-3.5 h-3.5" />
                  Private Workspace Notes (Company-only)
                </label>
                <textarea
                  rows={2}
                  value={taskForm.privateNotes}
                  onChange={(e) =>
                    setTaskForm((p) => ({ ...p, privateNotes: e.target.value }))
                  }
                  placeholder="Internal runbook links, credentials reminder, or private notes..."
                  className="w-full px-3.5 py-2 rounded-xl border border-amber-500/30 dark:border-[#D9F94C]/30 bg-amber-400/5 dark:bg-[#D9F94C]/5 text-slate-900 dark:text-white text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Assign To
                  </label>
                  <select
                    value={taskForm.assignedTo}
                    onChange={(e) =>
                      setTaskForm((p) => ({
                        ...p,
                        assignedTo: e.target.value,
                      }))
                    }
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-slate-900 dark:text-white text-sm"
                  >
                    <option value="">Unassigned</option>
                    {members.map((m) => (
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
                    <option value="Todo">Todo</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Done">Done</option>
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
                  {savingTask ? 'Creating...' : 'Create Task'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Auto-Email (Gmail SMTP) Configuration Modal */}
      {smtpModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#1A1024] shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-emerald-500" />
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Setup Automatic Invite Emails (Gmail)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSmtpModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSmtp} className="p-6 space-y-4">
              {smtpError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs">
                  {smtpError}
                </div>
              )}

              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-[11px] text-slate-700 dark:text-slate-200 leading-relaxed space-y-1.5">
                <p>
                  Enter your Gmail address and a <strong>16-character Google App Password</strong> (tested live before saving) to send real invitation emails automatically.
                </p>
                <a
                  href="https://myaccount.google.com/apppasswords"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-bold text-emerald-700 dark:text-[#D9F94C] hover:underline"
                >
                  Open Google App Passwords
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    SMTP Host
                  </label>
                  <input
                    type="text"
                    required
                    value={smtpForm.smtpHost}
                    onChange={(e) =>
                      setSmtpForm((p) => ({ ...p, smtpHost: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Port
                  </label>
                  <input
                    type="number"
                    required
                    value={smtpForm.smtpPort}
                    onChange={(e) =>
                      setSmtpForm((p) => ({ ...p, smtpPort: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-xs text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Sender Gmail Address
                </label>
                <input
                  type="email"
                  required
                  value={smtpForm.smtpUser}
                  onChange={(e) =>
                    setSmtpForm((p) => ({ ...p, smtpUser: e.target.value }))
                  }
                  placeholder="your-email@gmail.com"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-sm text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Gmail App Password (16 characters)
                </label>
                <input
                  type="password"
                  required
                  minLength={4}
                  value={smtpForm.smtpPassword}
                  onChange={(e) =>
                    setSmtpForm((p) => ({ ...p, smtpPassword: e.target.value }))
                  }
                  placeholder="abcd efgh ijkl mnop"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-sm text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setSmtpModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingSmtp}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-white font-bold text-sm"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {savingSmtp ? 'Saving...' : 'Save Auto-Email'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Automatic Seat / Task Limit Reached Modal */}
      <UpgradeModal
        isOpen={seatLimitModal.open}
        onClose={() =>
          setSeatLimitModal({
            open: false,
            title: 'Seat Limit Reached — Upgrade to Pro',
            message: '',
          })
        }
        title={seatLimitModal.title || 'Seat Limit Reached — Upgrade to Pro'}
        description={seatLimitModal.message}
        userRole={user?.role}
      />
    </div>
  );
}
