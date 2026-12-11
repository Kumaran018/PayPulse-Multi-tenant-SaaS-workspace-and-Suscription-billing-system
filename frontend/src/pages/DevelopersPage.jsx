import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Plus,
  Send,
  ShieldAlert,
  Terminal,
  Trash2,
  Webhook,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { isManagementRole } from '../lib/roles';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

const WEBHOOK_EVENTS = [
  { value: 'task.created', label: 'task.created — New workspace task created' },
  { value: 'member.invited', label: 'member.invited — Team invitation generated' },
  { value: 'billing.upgraded', label: 'billing.upgraded — Plan tier upgraded + GST invoice' },
  { value: 'vault.note.created', label: 'vault.note.created — Secret note stored in vault' },
  { value: 'workspace.demo', label: 'workspace.demo — Demo verification ping' },
];

const ALL_SCOPES = ['tasks:read', 'tasks:write', 'webhooks:send', 'audit:read'];

function formatUtc(iso) {
  if (!iso) return 'Never';
  const raw = String(iso).trim();
  const hasTz = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw);
  const d = new Date(hasTz ? raw : `${raw}Z`);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString();
}

export default function DevelopersPage() {
  const { user, organization, customRoles } = useAuth();
  const toast = useToast();
  const canManageKeys = isManagementRole(user?.role, customRoles);

  const [keys, setKeys] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Create API key state
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [keyName, setKeyName] = useState('');
  const [selectedScopes, setSelectedScopes] = useState([
    'tasks:read',
    'tasks:write',
    'webhooks:send',
  ]);
  const [revealedSecret, setRevealedSecret] = useState(null);
  const [copiedKey, setCopiedKey] = useState(false);

  // Webhook Tester state
  const [targetUrl, setTargetUrl] = useState('https://hooks.paypulse.example/webhook');
  const [eventType, setEventType] = useState('task.created');
  const [sendingWebhook, setSendingWebhook] = useState(false);
  const [webhookResult, setWebhookResult] = useState(null);
  const [copiedPayload, setCopiedPayload] = useState(false);

  const loadKeys = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const list = await api.getApiKeys();
      setKeys(list);
    } catch (err) {
      setError(err.message || 'Failed to load workspace API keys');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadKeys();
  }, [loadKeys]);

  const toggleScope = (scope) => {
    setSelectedScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]
    );
  };

  const handleCreateKey = async (e) => {
    e.preventDefault();
    if (!keyName.trim()) return;
    setCreating(true);
    setError('');
    try {
      const created = await api.createApiKey({
        name: keyName.trim(),
        scopes: selectedScopes.length ? selectedScopes : ['tasks:read'],
      });
      setKeys((prev) => [created, ...prev]);
      setRevealedSecret(created);
      setCreateOpen(false);
      setKeyName('');
      toast.success('API Key Generated', `Copy "${created.name}" now — secret shown once.`);
    } catch (err) {
      setError(err.message || 'Could not generate API key');
    } finally {
      setCreating(false);
    }
  };

  const handleRevokeKey = async (key) => {
    try {
      await api.revokeApiKey(key.id);
      setKeys((prev) => prev.filter((k) => k.id !== key.id));
      if (revealedSecret?.id === key.id) setRevealedSecret(null);
      toast.info('API Key Revoked', `"${key.name}" (${key.prefix}) deactivated.`);
    } catch (err) {
      setError(err.message || 'Could not revoke API key');
    }
  };

  const handleCopySecret = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(true);
      toast.success('Secret Copied', 'API key copied to clipboard.');
      setTimeout(() => setCopiedKey(false), 2000);
    } catch {
      toast.error('Copy Failed', 'Please copy the key manually.');
    }
  };

  const handleSendTestWebhook = async (e) => {
    e.preventDefault();
    setSendingWebhook(true);
    setError('');
    try {
      const result = await api.testWebhook({
        targetUrl: targetUrl.trim(),
        event: eventType,
      });
      setWebhookResult(result);
      toast.success(
        `Webhook ${result.statusCode} ${result.statusText}`,
        `${result.event} simulated in ${result.latencyMs}ms.`
      );
    } catch (err) {
      setError(err.message || 'Could not dispatch test webhook');
    } finally {
      setSendingWebhook(false);
    }
  };

  const handleCopyPayload = async () => {
    if (!webhookResult) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(webhookResult.payload, null, 2));
      setCopiedPayload(true);
      toast.success('Payload Copied', 'JSON webhook payload copied.');
      setTimeout(() => setCopiedPayload(false), 2000);
    } catch {
      toast.error('Copy Failed', 'Unable to copy JSON payload.');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white flex items-center gap-2.5">
            <Terminal className="w-6 h-6 text-emerald-500 dark:text-[#D9F94C]" />
            Developers &amp; API
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Manage tenant-scoped API keys and test signed event webhooks for{' '}
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              {organization?.companyName}
            </span>{' '}
            (<span className="font-mono text-xs">{organization?.id}</span>).
          </p>
        </div>

        {canManageKeys && (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#D9F94C] hover:bg-[#e7ff75] text-[#120B18] font-bold text-sm shadow-lg shadow-[#D9F94C]/20 transition-colors self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            Generate API Key
          </button>
        )}
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-sm flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* One-Time Secret Reveal Banner */}
      {revealedSecret && (
        <div className="p-5 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 dark:bg-emerald-500/10 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 font-bold text-sm">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              New API Key Created: {revealedSecret.name}
            </div>
            <button
              type="button"
              onClick={() => setRevealedSecret(null)}
              className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
            >
              Dismiss
            </button>
          </div>
          <p className="text-xs text-slate-700 dark:text-slate-200">
            Copy this full secret key now. For security, PayPulse only stores its SHA-256 hash and masked prefix after you dismiss this notice.
          </p>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <code className="flex-1 px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#120B18] border border-emerald-500/30 font-mono text-xs text-emerald-700 dark:text-[#D9F94C] break-all select-all">
              {revealedSecret.secretKey}
            </code>
            <button
              type="button"
              onClick={() => handleCopySecret(revealedSecret.secretKey)}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white font-bold text-xs transition-colors shrink-0"
            >
              {copiedKey ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {copiedKey ? 'Copied!' : 'Copy Secret'}
            </button>
          </div>
        </div>
      )}

      {/* API Keys Table */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024] shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-emerald-500 dark:text-[#D9F94C]" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Workspace API Keys ({keys.length})
            </h2>
          </div>
          {!canManageKeys && (
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
              <ShieldAlert className="w-3.5 h-3.5" />
              Owner / Management required to generate or revoke keys
            </span>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-[#120B18] text-xs uppercase text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-white/10">
              <tr>
                <th className="text-left px-6 py-3 font-semibold">Key Name</th>
                <th className="text-left px-6 py-3 font-semibold">Masked Prefix</th>
                <th className="text-left px-6 py-3 font-semibold">Scopes</th>
                <th className="text-left px-6 py-3 font-semibold">Created</th>
                <th className="text-right px-6 py-3 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-white/10">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-6 py-10 text-center text-xs text-slate-400">
                    Loading API keys...
                  </td>
                </tr>
              ) : keys.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-10 text-center text-xs text-slate-400">
                    No API keys generated for this workspace yet.
                  </td>
                </tr>
              ) : (
                keys.map((k) => (
                  <tr key={k.id} className="hover:bg-slate-50/70 dark:hover:bg-white/5">
                    <td className="px-6 py-4 font-semibold text-slate-900 dark:text-white text-xs">
                      {k.name}
                      <p className="text-[11px] font-normal text-slate-400 mt-0.5">
                        Created by {k.createdBy}
                      </p>
                    </td>
                    <td className="px-6 py-4 font-mono text-xs text-emerald-700 dark:text-[#D9F94C]">
                      {k.prefix}
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex flex-wrap gap-1.5">
                        {(k.scopes || []).map((s) => (
                          <span
                            key={s}
                            className="px-2 py-0.5 rounded-md text-[10px] font-mono bg-slate-100 dark:bg-[#120B18] border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300"
                          >
                            {s}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-6 py-4 text-xs text-slate-500 dark:text-slate-400">
                      {formatUtc(k.createdAt)}
                    </td>
                    <td className="px-6 py-4 text-right">
                      {canManageKeys ? (
                        <button
                          type="button"
                          onClick={() => handleRevokeKey(k)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-xs font-semibold transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Revoke
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400 italic">Read-only</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Interactive Webhook Event Tester */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleSendTestWebhook}
          className="lg:col-span-5 p-6 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024] shadow-sm space-y-4"
        >
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
              <Webhook className="w-4 h-4 text-emerald-500" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Webhook Delivery Tester
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Simulate signed JSON event payloads
              </p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Target Endpoint URL
            </label>
            <input
              type="url"
              required
              value={targetUrl}
              onChange={(e) => setTargetUrl(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-xs font-mono text-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Event Trigger
            </label>
            <select
              value={eventType}
              onChange={(e) => setEventType(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-xs text-slate-900 dark:text-white"
            >
              {WEBHOOK_EVENTS.map((ev) => (
                <option key={ev.value} value={ev.value}>
                  {ev.label}
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            disabled={sendingWebhook || !canManageKeys}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-white font-bold text-xs shadow-md shadow-emerald-500/20 transition-colors"
          >
            <Send className="w-3.5 h-3.5" />
            {sendingWebhook ? 'Dispatching...' : 'Send Test Webhook'}
          </button>
        </form>

        <div className="lg:col-span-7 p-6 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024] shadow-sm flex flex-col space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              HTTP Response Preview
            </span>
            {webhookResult && (
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                  HTTP {webhookResult.statusCode} {webhookResult.statusText} ·{' '}
                  {webhookResult.latencyMs}ms
                </span>
                <button
                  type="button"
                  onClick={handleCopyPayload}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/15 text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                >
                  {copiedPayload ? (
                    <Check className="w-3 h-3 text-emerald-500" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  Copy JSON
                </button>
              </div>
            )}
          </div>

          {webhookResult ? (
            <div className="space-y-2.5 flex-1">
              <div className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#120B18] border border-slate-200 dark:border-white/10 text-[11px] font-mono text-slate-600 dark:text-slate-300 space-y-1">
                <p>
                  <span className="text-slate-400">Delivery-ID:</span>{' '}
                  {webhookResult.deliveryId}
                </p>
                <p className="truncate">
                  <span className="text-slate-400">X-PayPulse-Signature:</span>{' '}
                  {webhookResult.signature}
                </p>
              </div>
              <pre className="p-4 rounded-xl bg-[#120B18] text-emerald-300 text-xs font-mono overflow-x-auto max-h-60 border border-white/10">
                {JSON.stringify(webhookResult.payload, null, 2)}
              </pre>
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center py-12 text-center text-xs text-slate-400 space-y-2 border border-dashed border-slate-200 dark:border-white/10 rounded-xl">
              <Webhook className="w-7 h-7 opacity-60" />
              <p>
                Click &quot;Send Test Webhook&quot; to inspect a signed JSON delivery and HTTP 200 OK response preview.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Create API Key Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#1A1024] shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Generate Workspace API Key
              </h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateKey} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Key Label / Environment
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={60}
                  value={keyName}
                  onChange={(e) => setKeyName(e.target.value)}
                  placeholder="e.g. CI/CD Deployment Bot, GitHub Sync..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-sm text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  Permission Scopes
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {ALL_SCOPES.map((sc) => {
                    const checked = selectedScopes.includes(sc);
                    return (
                      <button
                        key={sc}
                        type="button"
                        onClick={() => toggleScope(sc)}
                        className={`px-3 py-2 rounded-xl border text-xs font-mono text-left transition-colors ${
                          checked
                            ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'border-slate-200 dark:border-white/10 text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {checked ? '✓ ' : '+ '}
                        {sc}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#D9F94C] hover:bg-[#e7ff75] disabled:opacity-60 text-[#120B18] font-bold text-sm"
                >
                  <KeyRound className="w-4 h-4" />
                  {creating ? 'Creating...' : 'Create Secret Key'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
