import React, { useCallback, useEffect, useState } from 'react';
import {
  Eye,
  EyeOff,
  FileLock2,
  Lock,
  Plus,
  ShieldAlert,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import UpgradeModal from '../components/UpgradeModal';

export default function VaultPage() {
  const { user, organization, workspaceStats, refreshWorkspace } = useAuth();
  const toast = useToast();
  const [notes, setNotes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revealedIds, setRevealedIds] = useState({});

  // Create Note Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    title: '',
    content: '',
    visibility: 'ALL_MEMBERS',
  });

  // Quota Upgrade Modal
  const [limitModal, setLimitModal] = useState({ open: false, message: '' });

  const isOwner = user?.role === 'Owner';
  const canManageAdminNotes = isOwner;
  const vaultCount = workspaceStats?.vaultCount ?? notes.length;
  const vaultLimit =
    workspaceStats?.vaultLimit ??
    organization?.vaultLimit ??
    (organization?.plan === 'FREE' ? 5 : 50);
  const isUnlimitedVault = vaultLimit < 0;

  const loadVault = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const list = await api.getVaultNotes();
      setNotes(list);
      await refreshWorkspace();
    } catch (err) {
      setError(err.message || 'Failed to load private vault notes');
    } finally {
      setLoading(false);
    }
  }, [refreshWorkspace]);

  useEffect(() => {
    loadVault();
  }, [loadVault]);

  const toggleReveal = (id) => {
    setRevealedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleCreateNote = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const created = await api.createVaultNote(form);
      setNotes((prev) => [created, ...prev]);
      setModalOpen(false);
      setForm({ title: '', content: '', visibility: 'ALL_MEMBERS' });
      await refreshWorkspace();
      toast.success('Vault Note Saved', `"${created.title}" encrypted in vault.`);
    } catch (err) {
      if (err.code === 'PLAN_LIMIT_REACHED') {
        setModalOpen(false);
        setLimitModal({ open: true, message: err.message });
      } else {
        setError(err.message || 'Unable to save vault note');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteNote = async (noteId) => {
    setError('');
    try {
      await api.deleteVaultNote(noteId);
      setNotes((prev) => prev.filter((n) => n.id !== noteId));
      await refreshWorkspace();
      toast.info('Vault Note Deleted', 'Removed from private vault.');
    } catch (err) {
      setError(err.message || 'Could not delete vault note');
    }
  };

  const pct = isUnlimitedVault
    ? 100
    : Math.min(100, Math.round((vaultCount / vaultLimit) * 100));

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            {isOwner ? 'Private Company Vault' : 'Shared Vault'}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {isOwner
              ? 'Store confidential credentials, API keys, and runbooks with role-gated visibility.'
              : 'Access shared team credentials and runbooks available to workspace members.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setError('');
            setForm({
              title: '',
              content: '',
              visibility: canManageAdminNotes ? 'ADMIN_ONLY' : 'ALL_MEMBERS',
            });
            setModalOpen(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#D9F94C] hover:bg-[#e7ff75] text-[#120B18] font-bold text-sm shadow-lg shadow-[#D9F94C]/20 transition-colors"
        >
          <Plus className="w-4 h-4" />
          New Vault Note
        </button>
      </div>

      {/* Vault Quota Bar */}
      <div className="p-4 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-400/10 dark:bg-[#D9F94C]/10 border border-amber-500/25 dark:border-[#D9F94C]/25 flex items-center justify-center">
            <FileLock2 className="w-5 h-5 text-amber-600 dark:text-[#D9F94C]" />
          </div>
          <div>
            <p className="text-sm font-bold text-slate-900 dark:text-white">
              {isOwner
                ? `Vault Storage Quota: ${vaultCount} / ${isUnlimitedVault ? 'Unlimited' : vaultLimit} notes`
                : `Shared Member Vault: ${notes.filter((n) => n.visibility !== 'ADMIN_ONLY').length} shared note(s)`}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {!canManageAdminNotes
                ? 'Member access: showing ALL_MEMBERS shared notes only (admin-only vault items are hidden).'
                : 'Owner access: viewing both ADMIN_ONLY and ALL_MEMBERS vault entries.'}
            </p>
          </div>
        </div>
        <div className="w-full sm:w-48 h-2.5 rounded-full bg-slate-100 dark:bg-white/10 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all ${
              !isUnlimitedVault && vaultCount >= vaultLimit ? 'bg-amber-500' : 'bg-[#D9F94C]'
            }`}
            style={{ width: `${pct}%` }}
          />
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

      {/* Vault Grid */}
      {loading ? (
        <div className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
          Unlocking vault entries...
        </div>
      ) : notes.filter((n) => isOwner || n.visibility !== 'ADMIN_ONLY').length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-white/15 bg-white/50 dark:bg-[#1A1024]/50 p-12 text-center space-y-2">
          <Lock className="w-8 h-8 text-amber-600 dark:text-[#D9F94C] mx-auto" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            {isOwner ? 'No vault notes yet' : 'No shared vault notes yet'}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isOwner
              ? 'Add your first confidential credential, webhook secret, or team runbook.'
              : 'Shared credentials or team runbooks posted for all members will appear here.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {notes
            .filter((n) => isOwner || n.visibility !== 'ADMIN_ONLY')
            .map((note) => {
            const isRevealed = Boolean(revealedIds[note.id]);
            const isAdminOnly = note.visibility === 'ADMIN_ONLY';
            return (
              <div
                key={note.id}
                className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024] p-5 shadow-sm flex flex-col justify-between space-y-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">
                        {note.title}
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Created by {note.createdBy} ·{' '}
                        {new Date(note.createdAt).toLocaleDateString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                          isAdminOnly
                            ? 'bg-rose-500/10 text-rose-600 dark:text-rose-300 border-rose-500/30'
                            : 'bg-amber-400/15 dark:bg-[#D9F94C]/15 text-amber-700 dark:text-[#D9F94C] border-amber-500/30 dark:border-[#D9F94C]/30'
                        }`}
                      >
                        {isAdminOnly ? (
                          <ShieldAlert className="w-3 h-3" />
                        ) : (
                          <Users className="w-3 h-3" />
                        )}
                        {note.visibility}
                      </span>

                      {canManageAdminNotes && (
                        <button
                          type="button"
                          onClick={() => handleDeleteNote(note.id)}
                          title="Delete vault note"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#120B18] p-3.5 flex items-start justify-between gap-3">
                    <pre className="text-xs font-mono text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-all flex-1">
                      {isRevealed ? note.content : '••••••••••••••••••••••••••••'}
                    </pre>
                    <button
                      type="button"
                      onClick={() => toggleReveal(note.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/15 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:text-amber-600 dark:hover:text-[#D9F94C] shrink-0"
                    >
                      {isRevealed ? (
                        <>
                          <EyeOff className="w-3.5 h-3.5" />
                          Hide
                        </>
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5" />
                          Reveal
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Vault Note Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#1A1024] shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Add Confidential Vault Note
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateNote} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Title
                </label>
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                  placeholder="Stripe Webhook Signing Secret"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-slate-900 dark:text-white text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Secret / Note Content
                </label>
                <textarea
                  rows={3}
                  required
                  value={form.content}
                  onChange={(e) => setForm((p) => ({ ...p, content: e.target.value }))}
                  placeholder="whsec_live_98a7f6..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-slate-900 dark:text-white text-sm font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Visibility Scope
                </label>
                <select
                  value={form.visibility}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, visibility: e.target.value }))
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-slate-900 dark:text-white text-sm"
                >
                  <option value="ALL_MEMBERS">ALL_MEMBERS (Visible to entire team)</option>
                  {canManageAdminNotes && (
                    <option value="ADMIN_ONLY">
                      ADMIN_ONLY (Owner only — hidden from workspace members)
                    </option>
                  )}
                </select>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#D9F94C] hover:bg-[#e7ff75] disabled:opacity-60 text-[#120B18] font-bold text-sm"
                >
                  <Lock className="w-4 h-4" />
                  {saving ? 'Saving...' : 'Save to Vault'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <UpgradeModal
        isOpen={limitModal.open}
        onClose={() => setLimitModal({ open: false, message: '' })}
        title="Vault Limit Reached — Upgrade to Pro"
        description={limitModal.message}
        userRole={user?.role}
      />
    </div>
  );
}
