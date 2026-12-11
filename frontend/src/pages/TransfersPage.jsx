import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Archive,
  Check,
  Crown,
  Download,
  File,
  FileArchive,
  FileSpreadsheet,
  FileText,
  FolderUp,
  Plus,
  Presentation,
  RefreshCw,
  Search,
  Send,
  Trash2,
  UploadCloud,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

const FORMAT_FILTERS = ['ALL', 'WORD', 'EXCEL', 'PPT', 'PDF', 'ZIP', 'FILE'];

const FORMAT_META = {
  WORD: {
    label: 'WORD',
    badgeClass:
      'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/35',
    chipActiveClass: 'bg-blue-600 text-white border-blue-600',
    icon: FileText,
  },
  EXCEL: {
    label: 'EXCEL',
    badgeClass:
      'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35',
    chipActiveClass: 'bg-emerald-600 text-white border-emerald-600',
    icon: FileSpreadsheet,
  },
  PPT: {
    label: 'PPT',
    badgeClass:
      'bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/35',
    chipActiveClass: 'bg-orange-500 text-white border-orange-500',
    icon: Presentation,
  },
  PDF: {
    label: 'PDF',
    badgeClass:
      'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/35',
    chipActiveClass: 'bg-rose-600 text-white border-rose-600',
    icon: FileText,
  },
  ZIP: {
    label: 'ZIP',
    badgeClass:
      'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/35',
    chipActiveClass: 'bg-purple-600 text-white border-purple-600',
    icon: FileArchive,
  },
  FILE: {
    label: 'FILE',
    badgeClass:
      'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30',
    chipActiveClass: 'bg-[#D9F94C] text-[#120B18] border-[#D9F94C]',
    icon: File,
  },
};

function detectFormatCategory(filename = '', backendCategory = null) {
  if (backendCategory && FORMAT_META[backendCategory]) {
    return backendCategory;
  }
  const lower = String(filename).toLowerCase();
  if (/\.(docx?|docm|dotx)$/i.test(lower)) return 'WORD';
  if (/\.(xlsx?|xlsm|xlsb|csv)$/i.test(lower)) return 'EXCEL';
  if (/\.(pptx?|pptm)$/i.test(lower)) return 'PPT';
  if (/\.pdf$/i.test(lower)) return 'PDF';
  if (/\.(zip|rar|7z|tar|gz)$/i.test(lower)) return 'ZIP';
  return 'FILE';
}

function formatBytes(bytes = 0) {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(2)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

function formatTransferTime(iso) {
  if (!iso) return '';
  const raw = String(iso).trim();
  const hasTz = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw);
  const d = new Date(hasTz ? raw : `${raw}Z`);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString([], {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function TransfersPage() {
  const { user, organization, refreshWorkspace } = useAuth();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const fileInputRef = useRef(null);
  const hasChosenRecipientRef = useRef(Boolean(searchParams.get('recipient')));

  const [transfers, setTransfers] = useState([]);
  const [teamMembers, setTeamMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Upload composer state
  const [queuedFiles, setQueuedFiles] = useState([]);
  const [dragActive, setDragActive] = useState(false);
  const [sendMode, setSendMode] = useState(() =>
    searchParams.get('recipient') ? 'SPECIFIC' : 'ALL'
  ); // 'ALL' | 'SPECIFIC'
  const [selectedMemberIds, setSelectedMemberIds] = useState(() => {
    const initial = searchParams.get('recipient');
    return initial ? [initial] : [];
  });
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [uploading, setUploading] = useState(false);

  // Filters
  const [scopeFilter, setScopeFilter] = useState('all'); // 'all' | 'sent' | 'received'
  const [formatFilter, setFormatFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [busyKey, setBusyKey] = useState(null);

  const isOwner = user?.role === 'Owner';
  const ownerMember = useMemo(
    () => teamMembers.find((m) => m.role === 'Owner' && m.id !== user?.id) || null,
    [teamMembers, user?.id]
  );
  const otherMembers = useMemo(
    () => teamMembers.filter((m) => m.id !== user?.id),
    [teamMembers, user?.id]
  );
  const selectedMembers = useMemo(
    () => otherMembers.filter((m) => selectedMemberIds.includes(m.id)),
    [otherMembers, selectedMemberIds]
  );

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const [transferList, memberList] = await Promise.all([
        api.getTransfers(),
        api.getTeam().catch(() => []),
      ]);
      const hasUnseen = transferList.some(
        (t) => t.senderId !== user?.id && !t.isSeen
      );
      if (hasUnseen) {
        setTransfers(
          transferList.map((t) =>
            t.senderId !== user?.id ? { ...t, isSeen: true } : t
          )
        );
        await api.markAllTransfersSeen().catch(() => {});
        window.dispatchEvent(new Event('paypulse:transfers-updated'));
      } else {
        setTransfers(transferList);
      }
      setTeamMembers(memberList);
    } catch (err) {
      if (!silent) {
        setError(err.message || 'Failed to load workspace file transfers');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    loadData(false);
    const timer = setInterval(() => loadData(true), 8000);
    const onFocus = () => loadData(true);
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [loadData]);

  useEffect(() => {
    const paramRecip = searchParams.get('recipient');
    if (paramRecip) {
      hasChosenRecipientRef.current = true;
      setSendMode('SPECIFIC');
      setSelectedMemberIds([paramRecip]);
    } else if (!hasChosenRecipientRef.current && otherMembers.length > 0) {
      hasChosenRecipientRef.current = true;
      setSendMode('SPECIFIC');
      setSelectedMemberIds([(!isOwner && ownerMember?.id) || otherMembers[0].id]);
    }
  }, [searchParams, isOwner, ownerMember?.id, otherMembers]);

  const toggleMemberRecipient = (memberId) => {
    hasChosenRecipientRef.current = true;
    setSendMode('SPECIFIC');
    setSelectedMemberIds((prev) =>
      prev.includes(memberId)
        ? prev.filter((id) => id !== memberId)
        : [...prev, memberId]
    );
  };

  const selectAllMode = () => {
    hasChosenRecipientRef.current = true;
    setSendMode('ALL');
    setSelectedMemberIds([]);
  };

  const appendFiles = useCallback((fileList) => {
    const incoming = Array.from(fileList || []);
    if (incoming.length === 0) return;
    setQueuedFiles((prev) => [
      ...prev,
      ...incoming.map((file, idx) => ({
        uid: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        formatCategory: detectFormatCategory(file.name),
      })),
    ]);
  }, []);

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer?.files?.length) {
      appendFiles(e.dataTransfer.files);
    }
  };

  const handleRemoveQueued = (uid) => {
    setQueuedFiles((prev) => prev.filter((item) => item.uid !== uid));
  };

  const handleUploadSubmit = async (e) => {
    e.preventDefault();
    if (queuedFiles.length === 0) {
      setError('Please select or drop at least one file to transfer.');
      return;
    }
    if (sendMode === 'SPECIFIC' && selectedMemberIds.length === 0) {
      setError('Please select at least one team member, or switch to "All Workspace Members".');
      return;
    }

    setUploading(true);
    setError('');
    try {
      const fd = new FormData();
      for (const item of queuedFiles) {
        fd.append('files', item.file, item.file.name);
      }
      if (title.trim()) fd.append('title', title.trim());
      if (message.trim()) fd.append('message', message.trim());
      if (sendMode === 'SPECIFIC' && selectedMemberIds.length > 0) {
        if (selectedMemberIds.length === 1) {
          fd.append('recipientId', selectedMemberIds[0]);
        }
        fd.append('recipientIds', JSON.stringify(selectedMemberIds));
      }

      const created = await api.uploadTransfer(fd);
      setTransfers((prev) => [created, ...prev]);
      setQueuedFiles([]);
      setTitle('');
      setMessage('');
      if (searchParams.get('recipient')) {
        setSearchParams({}, { replace: true });
      }
      await refreshWorkspace();
      toast.success(
        'Files Transferred',
        `Shared ${created.fileCount} file(s) with ${created.recipientName}.`
      );
    } catch (err) {
      setError(err.message || 'Failed to upload file transfer');
    } finally {
      setUploading(false);
    }
  };

  const markSeen = useCallback(
    async (transferId) => {
      const target = transfers.find((t) => t.id === transferId);
      if (target && !target.isSeen && target.senderId !== user?.id) {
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
      }
    },
    [transfers, user?.id]
  );

  const handleMarkAllSeen = async () => {
    setTransfers((prev) => prev.map((item) => ({ ...item, isSeen: true })));
    try {
      await api.markAllTransfersSeen();
    } catch {
      // ignore
    }
    window.dispatchEvent(new Event('paypulse:transfers-updated'));
  };

  const handleDownloadFile = async (transferId, fileItem) => {
    const key = `${transferId}-${fileItem.id}`;
    setBusyKey(key);
    setError('');
    try {
      await api.downloadTransferFile(
        transferId,
        fileItem.id,
        fileItem.originalName
      );
      setTransfers((prev) =>
        prev.map((item) =>
          item.id === transferId ? { ...item, isSeen: true } : item
        )
      );
      window.dispatchEvent(new Event('paypulse:transfers-updated'));
      toast.info('Download Started', `${fileItem.originalName}`);
    } catch (err) {
      setError(err.message || 'Unable to download file');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDownloadZip = async (transfer) => {
    const key = `zip-${transfer.id}`;
    setBusyKey(key);
    setError('');
    try {
      const safeZip = `${(transfer.title || 'paypulse-transfer').replace(/[^\w.-]+/g, '-')}.zip`;
      await api.downloadTransferZip(transfer.id, safeZip);
      setTransfers((prev) =>
        prev.map((item) =>
          item.id === transfer.id ? { ...item, isSeen: true } : item
        )
      );
      window.dispatchEvent(new Event('paypulse:transfers-updated'));
      toast.success('ZIP Bundle Downloaded', `${transfer.fileCount} file(s) archived cleanly.`);
    } catch (err) {
      setError(err.message || 'Unable to download ZIP bundle');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteTransfer = async (transfer) => {
    const key = `del-${transfer.id}`;
    setBusyKey(key);
    setError('');
    try {
      await api.deleteTransfer(transfer.id);
      setTransfers((prev) => prev.filter((item) => item.id !== transfer.id));
      await refreshWorkspace();
      toast.info('Transfer Deleted', `"${transfer.title}" removed.`);
    } catch (err) {
      setError(err.message || 'Unable to delete transfer');
    } finally {
      setBusyKey(null);
    }
  };

  const unseenCount = useMemo(
    () => transfers.filter((t) => t.senderId !== user?.id && !t.isSeen).length,
    [transfers, user?.id]
  );

  // Format counts across all visible transfers
  const formatCounts = useMemo(() => {
    const counts = { ALL: 0, WORD: 0, EXCEL: 0, PPT: 0, PDF: 0, ZIP: 0, FILE: 0 };
    for (const tr of transfers) {
      counts.ALL += tr.files?.length || 0;
      for (const f of tr.files || []) {
        const cat = detectFormatCategory(f.originalName, f.formatCategory);
        counts[cat] = (counts[cat] || 0) + 1;
      }
    }
    return counts;
  }, [transfers]);

  const filteredTransfers = useMemo(() => {
    return transfers.filter((tr) => {
      if (scopeFilter === 'sent' && tr.senderId !== user?.id) return false;
      if (scopeFilter === 'received' && tr.senderId === user?.id) return false;

      if (formatFilter !== 'ALL') {
        const hasFmt = (tr.files || []).some(
          (f) =>
            detectFormatCategory(f.originalName, f.formatCategory) === formatFilter
        );
        if (!hasFmt) return false;
      }

      const q = searchQuery.trim().toLowerCase();
      if (!q) return true;
      return (
        (tr.title || '').toLowerCase().includes(q) ||
        (tr.message || '').toLowerCase().includes(q) ||
        (tr.senderName || '').toLowerCase().includes(q) ||
        (tr.recipientName || '').toLowerCase().includes(q) ||
        (tr.files || []).some((f) =>
          (f.originalName || '').toLowerCase().includes(q)
        )
      );
    });
  }, [transfers, scopeFilter, formatFilter, searchQuery, user?.id]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white flex items-center gap-2.5">
            <FolderUp className="w-7 h-7 text-amber-600 dark:text-[#D9F94C]" />
            Workspace File Transfers
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Share Word, Excel, PowerPoint, PDF, ZIP archives, and media across{' '}
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              {organization?.companyName || 'your workspace'}
            </span>{' '}
            with zero format corruption.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          {unseenCount > 0 && (
            <button
              type="button"
              onClick={handleMarkAllSeen}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#D9F94C] hover:bg-[#e7ff75] text-[#120B18] font-bold transition-colors"
            >
              <Check className="w-3.5 h-3.5" />
              Mark {unseenCount} Seen
            </button>
          )}
          <button
            type="button"
            onClick={() => loadData(false)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#1A1024] hover:border-amber-500/40 dark:hover:border-[#D9F94C]/40 font-semibold text-slate-700 dark:text-slate-200 transition-colors"
            title="Check for newly received files"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <span className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#1A1024] font-semibold text-slate-700 dark:text-slate-200 font-mono">
            {transfers.length} transfer{transfers.length === 1 ? '' : 's'}
          </span>
          <span className="px-3 py-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-bold font-mono">
            {formatCounts.ALL} file{formatCounts.ALL === 1 ? '' : 's'}
          </span>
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

      {/* Upload & Drag-and-Drop Composer */}
      <form
        onSubmit={handleUploadSubmit}
        className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024] p-5 shadow-sm space-y-4"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Transfer Title (Optional)
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Q4 Financial Sheet & Proposal"
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D9F94C]/40"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Note (Optional)
            </label>
            <input
              type="text"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Updated spreadsheet & signed PDF attached"
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D9F94C]/40"
            />
          </div>
        </div>

        {/* Universal Dropzone (NO accept attribute so OS picker shows all files) */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setDragActive(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setDragActive(false);
          }}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className={`cursor-pointer rounded-2xl border-2 border-dashed p-7 text-center transition-all space-y-3 ${
            dragActive
              ? 'border-[#D9F94C] bg-[#D9F94C]/10'
              : 'border-slate-300 dark:border-white/15 bg-slate-50/70 dark:bg-[#120B18] hover:border-amber-500/60 dark:hover:border-[#D9F94C]/60'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              appendFiles(e.target.files);
              e.target.value = '';
            }}
          />

          <div className="w-12 h-12 rounded-2xl bg-amber-400/15 dark:bg-[#D9F94C]/15 border border-amber-500/30 dark:border-[#D9F94C]/30 flex items-center justify-center mx-auto">
            <UploadCloud className="w-6 h-6 text-amber-600 dark:text-[#D9F94C]" />
          </div>

          <div className="space-y-1">
            <p className="text-sm font-bold text-slate-900 dark:text-white">
              Drag &amp; drop files here, or{' '}
              <span className="text-amber-600 dark:text-[#D9F94C] underline">
                browse from your device
              </span>
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Supports unlimited files of any format — Word (.docx), Excel (.xlsx), PDF, ZIP, Media &amp; more
            </p>
          </div>

          {/* Explicit Format Badges Showcase */}
          <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
            <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${FORMAT_META.WORD.badgeClass}`}>
              WORD (.doc, .docx)
            </span>
            <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${FORMAT_META.EXCEL.badgeClass}`}>
              EXCEL (.xls, .xlsx, .csv)
            </span>
            <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${FORMAT_META.PPT.badgeClass}`}>
              PPT (.ppt, .pptx)
            </span>
            <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${FORMAT_META.PDF.badgeClass}`}>
              PDF
            </span>
            <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${FORMAT_META.ZIP.badgeClass}`}>
              ZIP / RAR
            </span>
            <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${FORMAT_META.FILE.badgeClass}`}>
              ANY FILE
            </span>
          </div>
        </div>

        {/* Queued Files List */}
        {queuedFiles.length > 0 && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                Ready to Transfer ({queuedFiles.length} file
                {queuedFiles.length === 1 ? '' : 's'} ·{' '}
                {formatBytes(
                  queuedFiles.reduce((acc, q) => acc + (q.file.size || 0), 0)
                )}
                )
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/15 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-[#D9F94C]/50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add More
                </button>
                <button
                  type="button"
                  onClick={() => setQueuedFiles([])}
                  className="text-xs font-semibold text-rose-500 hover:underline"
                >
                  Clear All
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-60 overflow-y-auto pr-1">
              {queuedFiles.map((item) => {
                const meta = FORMAT_META[item.formatCategory] || FORMAT_META.FILE;
                const IconComp = meta.icon;
                return (
                  <div
                    key={item.uid}
                    className="flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#120B18]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <IconComp className="w-4 h-4 text-slate-500 dark:text-slate-300 shrink-0" />
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-extrabold border shrink-0 ${meta.badgeClass}`}
                      >
                        {meta.label}
                      </span>
                      <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                        {item.file.name}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        {formatBytes(item.file.size)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveQueued(item.uid)}
                        aria-label={`Remove ${item.file.name}`}
                        className="p-1 rounded-md text-slate-400 hover:text-rose-500 hover:bg-rose-500/10"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Team Members / All Selector Bar right beside the Send button */}
        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-[#120B18] p-3.5 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mr-1">
              <UserCheck className="w-3.5 h-3.5 text-emerald-500 dark:text-[#D9F94C]" />
              Send To Team Member(s):
            </span>

            {!isOwner && ownerMember && (
              <button
                type="button"
                onClick={() => toggleMemberRecipient(ownerMember.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${
                  sendMode === 'SPECIFIC' && selectedMemberIds.includes(ownerMember.id)
                    ? 'bg-emerald-500 text-white border-emerald-500 shadow-sm'
                    : 'bg-amber-400/10 text-amber-700 dark:text-[#D9F94C] border-amber-500/30 dark:border-[#D9F94C]/30 hover:bg-amber-400/20'
                }`}
              >
                {sendMode === 'SPECIFIC' && selectedMemberIds.includes(ownerMember.id) ? (
                  <Check className="w-3 h-3" />
                ) : (
                  <Crown className="w-3 h-3" />
                )}
                Owner: {ownerMember.name}
              </button>
            )}

            {otherMembers
              .filter((m) => isOwner || m.id !== ownerMember?.id)
              .map((m) => {
                const isChecked =
                  sendMode === 'SPECIFIC' && selectedMemberIds.includes(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => toggleMemberRecipient(m.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                      isChecked
                        ? 'bg-emerald-500 text-white border-emerald-500 shadow-sm'
                        : 'bg-white dark:bg-[#1A1024] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-white/10 hover:border-emerald-500/50'
                    }`}
                  >
                    {isChecked && <Check className="w-3 h-3" />}
                    <span>{m.name}</span>
                    <span className="text-[10px] opacity-75">({m.role})</span>
                  </button>
                );
              })}

            <button
              type="button"
              onClick={selectAllMode}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${
                sendMode === 'ALL'
                  ? 'bg-[#D9F94C] text-[#120B18] border-[#D9F94C] shadow-sm'
                  : 'bg-white dark:bg-[#1A1024] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-white/15 hover:border-amber-500/40'
              }`}
            >
              <Users className="w-3 h-3" />
              All Workspace Members
            </button>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-200/70 dark:border-white/10">
            <div className="flex items-center gap-2.5 flex-1 min-w-0">
              <label
                htmlFor="transfer-recipient-select"
                className="text-xs font-semibold text-slate-600 dark:text-slate-300 shrink-0"
              >
                Member Dropdown:
              </label>
              <select
                id="transfer-recipient-select"
                value={
                  sendMode === 'ALL'
                    ? 'ALL'
                    : selectedMemberIds.length === 1
                    ? selectedMemberIds[0]
                    : selectedMemberIds.length > 1
                    ? '__MULTI__'
                    : ''
                }
                onChange={(e) => {
                  const val = e.target.value;
                  hasChosenRecipientRef.current = true;
                  if (val === 'ALL') {
                    selectAllMode();
                  } else if (val && val !== '__MULTI__') {
                    setSendMode('SPECIFIC');
                    setSelectedMemberIds([val]);
                  }
                }}
                className="w-full sm:max-w-xs px-3 py-1.5 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#1A1024] text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D9F94C]/40"
              >
                {sendMode === 'SPECIFIC' && selectedMemberIds.length === 0 && (
                  <option value="" disabled>
                    -- Choose a Team Member --
                  </option>
                )}
                {selectedMemberIds.length > 1 && (
                  <option value="__MULTI__">
                    {selectedMemberIds.length} Selected ({selectedMembers.map((m) => m.name).join(', ')})
                  </option>
                )}
                {!isOwner && ownerMember && (
                  <option value={ownerMember.id}>
                    Owner: {ownerMember.name} (Workspace Owner)
                  </option>
                )}
                {otherMembers
                  .filter((m) => isOwner || m.id !== ownerMember?.id)
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.role})
                    </option>
                  ))}
                <option value="ALL">All Workspace Members</option>
              </select>
            </div>

            <button
              type="submit"
              disabled={uploading || queuedFiles.length === 0}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#D9F94C] hover:bg-[#e7ff75] disabled:opacity-50 text-[#120B18] font-bold text-sm shadow-lg shadow-[#D9F94C]/15 transition-colors shrink-0"
            >
              <Send className="w-4 h-4" />
              {uploading
                ? 'Uploading Files...'
                : sendMode === 'SPECIFIC' && selectedMembers.length > 0
                ? `Send to ${
                    selectedMembers.length === 1
                      ? selectedMembers[0].name
                      : `${selectedMembers.length} Members`
                  } (${queuedFiles.length})`
                : `Send to All (${queuedFiles.length})`}
            </button>
          </div>
        </div>
      </form>

      {/* Filter Bar & Format Chips */}
      <div className="p-4 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024] space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Scope Tabs */}
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: 'all', label: 'All Transfers' },
              { id: 'sent', label: 'Sent by Me' },
              { id: 'received', label: 'Shared with Me' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setScopeFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  scopeFilter === tab.id
                    ? 'bg-[#D9F94C] text-[#120B18]'
                    : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/10'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Search */}
          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search filename, sender, title..."
              className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D9F94C]/40"
            />
          </div>
        </div>

        {/* Color-Coded Format Filter Chips */}
        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100 dark:border-white/10">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mr-1">
            Filter Format:
          </span>
          {FORMAT_FILTERS.map((fmt) => {
            const active = formatFilter === fmt;
            const meta = FORMAT_META[fmt];
            const activeStyle =
              fmt === 'ALL'
                ? 'bg-[#D9F94C] text-[#120B18] border-[#D9F94C]'
                : meta?.chipActiveClass;
            const inactiveStyle =
              fmt === 'ALL'
                ? 'bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-white/10'
                : meta?.badgeClass;
            return (
              <button
                key={fmt}
                type="button"
                onClick={() => setFormatFilter(fmt)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all ${
                  active ? activeStyle : `${inactiveStyle} opacity-80 hover:opacity-100`
                }`}
              >
                <span>{fmt === 'ALL' ? 'ALL FILES' : fmt}</span>
                <span className="font-mono opacity-80">
                  ({formatCounts[fmt] || 0})
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Transfers List */}
      {loading ? (
        <div className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
          Loading workspace file transfers...
        </div>
      ) : filteredTransfers.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-white/15 bg-white/50 dark:bg-[#1A1024]/50 p-12 text-center space-y-2">
          <UploadCloud className="w-8 h-8 text-amber-600 dark:text-[#D9F94C] mx-auto" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            No file transfers found
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Drop Word, Excel, PowerPoint, PDF, ZIP, or any files above to share cleanly across your workspace.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredTransfers.map((tr) => {
            const visibleFiles =
              formatFilter === 'ALL'
                ? tr.files || []
                : (tr.files || []).filter(
                    (f) =>
                      detectFormatCategory(f.originalName, f.formatCategory) ===
                      formatFilter
                  );
            const canDelete = isOwner || tr.senderId === user?.id;
            const isDirectToMe =
              tr.senderId !== user?.id &&
              !tr.isBroadcast &&
              (tr.recipientId === user?.id ||
                (tr.recipientIds || []).includes(user?.id));
            const isUnseen = tr.senderId !== user?.id && !tr.isSeen;

            return (
              <div
                key={tr.id}
                onClick={() => markSeen(tr.id)}
                className={`rounded-2xl border bg-white dark:bg-[#1A1024] p-5 shadow-sm space-y-4 transition-colors ${
                  isUnseen
                    ? 'border-amber-500/50 dark:border-[#D9F94C]/50 cursor-pointer'
                    : 'border-slate-200 dark:border-white/10'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">
                        {tr.title}
                      </h3>
                      {isUnseen && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-500 text-white">
                          NEW
                        </span>
                      )}
                      {isDirectToMe && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-[#D9F94C] text-[#120B18]">
                          Direct to You
                        </span>
                      )}
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 font-mono">
                        {tr.fileCount} file{tr.fileCount === 1 ? '' : 's'} ·{' '}
                        {formatBytes(tr.totalSizeBytes)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span>
                        From{' '}
                        <strong className="text-slate-800 dark:text-slate-200">
                          {tr.senderName}
                        </strong>{' '}
                        ({tr.senderRole})
                      </span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1">
                        <Users className="w-3 h-3 text-amber-600 dark:text-[#D9F94C]" />
                        To{' '}
                        <strong className="text-slate-800 dark:text-slate-200">
                          {tr.recipientName}
                        </strong>
                        {tr.recipientRole ? ` (${tr.recipientRole})` : ''}
                      </span>
                      <span>·</span>
                      <span>{formatTransferTime(tr.createdAt)}</span>
                    </div>

                    {tr.message && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 pt-1">
                        {tr.message}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleDownloadZip(tr)}
                      disabled={busyKey === `zip-${tr.id}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#D9F94C] hover:bg-[#e7ff75] disabled:opacity-60 text-[#120B18] font-bold text-xs transition-colors"
                    >
                      <Archive className="w-3.5 h-3.5" />
                      {busyKey === `zip-${tr.id}` ? 'Packing...' : 'Download ZIP'}
                    </button>

                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => handleDeleteTransfer(tr)}
                        disabled={busyKey === `del-${tr.id}`}
                        title="Delete transfer"
                        className="p-2 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500 text-rose-600 dark:text-rose-400 hover:text-white disabled:opacity-50 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Files List with Explicit Color-Coded Format Badges */}
                <div className="divide-y divide-slate-200 dark:divide-white/10 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-[#120B18] overflow-hidden">
                  {visibleFiles.map((fileItem) => {
                    const fmtCat = detectFormatCategory(
                      fileItem.originalName,
                      fileItem.formatCategory
                    );
                    const meta = FORMAT_META[fmtCat] || FORMAT_META.FILE;
                    const IconComp = meta.icon;
                    const fileBusy = busyKey === `${tr.id}-${fileItem.id}`;

                    return (
                      <div
                        key={fileItem.id}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-2.5 hover:bg-white/70 dark:hover:bg-white/5 transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <IconComp className="w-4 h-4 text-slate-500 dark:text-slate-300 shrink-0" />
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-extrabold border shrink-0 ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
                          <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                            {fileItem.originalName}
                          </span>
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            {formatBytes(fileItem.sizeBytes)}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDownloadFile(tr.id, fileItem)}
                            disabled={fileBusy}
                            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-slate-200 dark:border-white/15 bg-white dark:bg-[#1A1024] hover:border-amber-500/50 dark:hover:border-[#D9F94C]/50 text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-50"
                          >
                            <Download className="w-3.5 h-3.5 text-amber-600 dark:text-[#D9F94C]" />
                            {fileBusy ? 'Downloading...' : 'Download'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
