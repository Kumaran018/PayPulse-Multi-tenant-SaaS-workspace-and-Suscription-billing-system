import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Check,
  CheckCheck,
  MessageSquare,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { api } from '../lib/api';
import { getRoleBadgeStyle } from '../lib/roles';
import { useAuth } from '../context/AuthContext';

function parseUtcDate(iso) {
  if (!iso) return null;
  const raw = String(iso).trim();
  const hasTz = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw);
  const d = new Date(hasTz ? raw : `${raw}Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

function formatTime(iso) {
  const d = parseUtcDate(iso);
  if (!d) return '';
  return d.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDayTime(iso) {
  const d = parseUtcDate(iso);
  if (!d) return '';
  return d.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function MessagesPage() {
  const { user, organization, customRoles } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedPeerId = searchParams.get('peer') || '';

  const [threads, setThreads] = useState([]);
  const [selectedPeerId, setSelectedPeerId] = useState(requestedPeerId);
  const [messages, setMessages] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [draft, setDraft] = useState('');

  const [loadingThreads, setLoadingThreads] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const feedRef = useRef(null);
  const prevCountRef = useRef(0);

  const loadThreads = useCallback(async (quiet = false) => {
    if (!quiet) setLoadingThreads(true);
    try {
      const list = await api.getMessageThreads();
      setThreads(list);
      setSelectedPeerId((current) => {
        if (requestedPeerId && list.some((t) => t.peerId === requestedPeerId)) {
          return requestedPeerId;
        }
        if (current && list.some((t) => t.peerId === current)) {
          return current;
        }
        return list.length > 0 ? list[0].peerId : '';
      });
    } catch (err) {
      if (!quiet) setError(err.message || 'Failed to load workspace contacts');
    } finally {
      if (!quiet) setLoadingThreads(false);
    }
  }, [requestedPeerId]);

  const loadMessages = useCallback(
    async (peerId, quiet = false) => {
      if (!peerId) {
        setMessages([]);
        return;
      }
      if (!quiet) setLoadingMessages(true);
      try {
        const list = await api.getDirectMessages(peerId);
        setMessages(list);
        // Clear unread badge on that thread locally once opened
        setThreads((prev) =>
          prev.map((t) =>
            t.peerId === peerId ? { ...t, unreadCount: 0 } : t
          )
        );
      } catch (err) {
        if (!quiet) setError(err.message || 'Unable to load conversation');
      } finally {
        if (!quiet) setLoadingMessages(false);
      }
    },
    []
  );

  // Sync URL query param (?peer=...) when user clicks Message on Team page
  useEffect(() => {
    if (requestedPeerId) {
      setSelectedPeerId(requestedPeerId);
    }
  }, [requestedPeerId]);

  // Initial load + 3-second real-time sync for active conversation & threads
  useEffect(() => {
    loadThreads(false);
    const interval = setInterval(() => {
      loadThreads(true);
    }, 3000);
    return () => clearInterval(interval);
  }, [loadThreads]);

  useEffect(() => {
    if (!selectedPeerId) {
      setMessages([]);
      return;
    }
    loadMessages(selectedPeerId, false);
    const interval = setInterval(() => {
      loadMessages(selectedPeerId, true);
    }, 3000);
    return () => clearInterval(interval);
  }, [selectedPeerId, loadMessages]);

  // Scroll only the internal chat feed (never the page window) when new messages arrive
  useEffect(() => {
    if (messages.length !== prevCountRef.current) {
      if (feedRef.current) {
        feedRef.current.scrollTop = feedRef.current.scrollHeight;
      }
      prevCountRef.current = messages.length;
    }
  }, [messages.length, selectedPeerId]);

  const selectPeer = (peerId) => {
    setError('');
    setSelectedPeerId(peerId);
    setSearchParams({ peer: peerId });
    prevCountRef.current = 0;
  };

  const handleSend = async (e) => {
    e.preventDefault();
    const content = draft.trim();
    if (!content || !selectedPeerId || sending) return;

    setSending(true);
    setError('');
    try {
      const sent = await api.sendDirectMessage(selectedPeerId, content);
      setMessages((prev) => [...prev, sent]);
      setDraft('');
      setThreads((prev) =>
        prev.map((t) =>
          t.peerId === selectedPeerId
            ? {
                ...t,
                lastMessage: sent.content,
                lastMessageAt: sent.createdAt,
                lastSenderId: sent.senderId,
              }
            : t
        )
      );
    } catch (err) {
      setError(err.message || 'Failed to send message');
    } finally {
      setSending(false);
    }
  };

  const filteredThreads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return threads;
    return threads.filter(
      (t) =>
        t.peerName.toLowerCase().includes(q) ||
        t.peerEmail.toLowerCase().includes(q) ||
        t.peerRole.toLowerCase().includes(q)
    );
  }, [threads, searchQuery]);

  const activePeer = useMemo(
    () => threads.find((t) => t.peerId === selectedPeerId) || null,
    [threads, selectedPeerId]
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white flex items-center gap-2.5">
            <MessageSquare className="w-6 h-6 text-amber-600 dark:text-[#D9F94C]" />
            Direct Team Messages
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Private 1-on-1 workspace chat inside{' '}
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              {organization?.companyName}
            </span>{' '}
            — message any added member directly and reply in real time.
          </p>
        </div>

        <Link
          to="/team"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#1A1024] hover:border-amber-500/50 dark:hover:border-[#D9F94C]/50 text-xs font-semibold text-slate-700 dark:text-slate-200 self-start sm:self-auto"
        >
          <Users className="w-4 h-4 text-amber-600 dark:text-[#D9F94C]" />
          Manage Team Members
        </Link>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs flex items-center justify-between">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError('')}
            className="underline font-semibold"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Two-Column Chat Container */}
      <div className="grid grid-cols-1 lg:grid-cols-12 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024] shadow-sm overflow-hidden h-[520px] lg:h-[calc(100vh-235px)] min-h-[440px] max-h-[680px]">
        {/* Left Member Directory / Conversations */}
        <aside className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-white/10 flex flex-col min-h-0">
          <div className="p-4 border-b border-slate-200 dark:border-white/10 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Workspace Members ({threads.length})
              </span>
              <button
                type="button"
                onClick={() => loadThreads(false)}
                title="Refresh conversations"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search teammate or role..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#120B18] text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D9F94C]/40"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-white/5">
            {loadingThreads ? (
              <div className="p-6 text-center text-xs text-slate-400">
                Loading teammates...
              </div>
            ) : filteredThreads.length === 0 ? (
              <div className="p-6 text-center space-y-3">
                <UserPlus className="w-8 h-8 mx-auto text-slate-400" />
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {threads.length === 0
                    ? 'No other team members in this workspace yet. Add a member in Team & Roles to start a 1-on-1 chat.'
                    : 'No teammate matches your search.'}
                </p>
                {threads.length === 0 && (
                  <Link
                    to="/team"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D9F94C] text-[#120B18] text-xs font-bold"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    Go to Team & Roles
                  </Link>
                )}
              </div>
            ) : (
              filteredThreads.map((t) => {
                const isSelected = t.peerId === selectedPeerId;
                return (
                  <button
                    key={t.peerId}
                    type="button"
                    onClick={() => selectPeer(t.peerId)}
                    className={`w-full px-4 py-3.5 text-left flex items-start gap-3 transition-colors border-l-2 ${
                      isSelected
                        ? 'bg-amber-400/15 dark:bg-[#D9F94C]/10 border-amber-500 dark:border-[#D9F94C]'
                        : 'border-transparent hover:bg-slate-50 dark:hover:bg-white/5'
                    }`}
                  >
                    <div className="w-10 h-10 rounded-full bg-amber-400/15 dark:bg-[#D9F94C]/15 border border-amber-500/30 dark:border-[#D9F94C]/30 text-amber-700 dark:text-[#D9F94C] font-bold text-xs flex items-center justify-center uppercase shrink-0">
                      {t.peerName.slice(0, 2)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {t.peerName}
                        </p>
                        {t.lastMessageAt && (
                          <span className="text-[10px] text-slate-400 shrink-0">
                            {formatTime(t.lastMessageAt)}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-2 mt-0.5">
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded border ${getRoleBadgeStyle(
                            t.peerRole,
                            customRoles
                          )}`}
                        >
                          {t.peerRole}
                        </span>
                        {t.unreadCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded-full text-[10px] font-extrabold bg-[#D9F94C] text-[#120B18]">
                            {t.unreadCount}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-1.5">
                        {t.lastMessage
                          ? `${t.lastSenderId === user?.id ? 'You: ' : ''}${t.lastMessage}`
                          : 'No messages yet — say hello'}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Right Chat Window */}
        <section className="lg:col-span-8 flex flex-col bg-slate-50/50 dark:bg-[#120B18]/60 min-h-0">
          {activePeer ? (
            <>
              {/* Active Peer Header */}
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024] flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-full bg-[#D9F94C] text-[#120B18] font-extrabold text-xs flex items-center justify-center uppercase shrink-0">
                    {activePeer.peerName.slice(0, 2)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {activePeer.peerName}
                      </h2>
                      <span
                        className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border ${getRoleBadgeStyle(
                          activePeer.peerRole,
                          customRoles
                        )}`}
                      >
                        <ShieldCheck className="w-3 h-3" />
                        {activePeer.peerRole}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {activePeer.peerEmail} · End-to-end workspace scoped
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => loadMessages(activePeer.peerId, false)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:border-[#D9F94C]/50 shrink-0"
                >
                  <RefreshCw className="w-3 h-3" />
                  Sync
                </button>
              </div>

              {/* Message Feed */}
              <div ref={feedRef} className="flex-1 overflow-y-auto p-5 space-y-3">
                {loadingMessages ? (
                  <div className="h-full flex items-center justify-center text-xs text-slate-400">
                    Loading conversation...
                  </div>
                ) : messages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center max-w-sm mx-auto space-y-2 py-10">
                    <div className="w-12 h-12 rounded-2xl bg-amber-400/15 dark:bg-[#D9F94C]/15 border border-amber-500/25 dark:border-[#D9F94C]/25 flex items-center justify-center">
                      <MessageSquare className="w-6 h-6 text-amber-600 dark:text-[#D9F94C]" />
                    </div>
                    <p className="text-sm font-bold text-slate-900 dark:text-white">
                      Start chatting with {activePeer.peerName}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Messages sent here are private between you and{' '}
                      {activePeer.peerName}. Both of you can reply directly anytime.
                    </p>
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isMine = msg.senderId === user?.id;
                    return (
                      <div
                        key={msg.id}
                        className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`max-w-[78%] sm:max-w-[70%] rounded-2xl px-4 py-2.5 shadow-sm ${
                            isMine
                              ? 'bg-[#D9F94C] text-[#120B18] rounded-br-sm'
                              : 'bg-white dark:bg-[#1A1024] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-white/10 rounded-bl-sm'
                          }`}
                        >
                          {!isMine && (
                            <p className="text-[10px] font-bold text-amber-700 dark:text-[#C9C4FF] mb-1">
                              {msg.senderName} · {msg.senderRole}
                            </p>
                          )}
                          <p className="text-sm whitespace-pre-wrap break-words leading-relaxed">
                            {msg.content}
                          </p>
                          <div
                            className={`flex items-center justify-end gap-1 mt-1 text-[10px] ${
                              isMine
                                ? 'text-[#120B18]/70 font-medium'
                                : 'text-slate-400'
                            }`}
                          >
                            <span>{formatDayTime(msg.createdAt)}</span>
                            {isMine &&
                              (msg.isRead ? (
                                <CheckCheck className="w-3 h-3" />
                              ) : (
                                <Check className="w-3 h-3" />
                              ))}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Message Composer */}
              <form
                onSubmit={handleSend}
                className="p-4 border-t border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024] flex items-end gap-3"
              >
                <textarea
                  rows={1}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSend(e);
                    }
                  }}
                  placeholder={`Message ${activePeer.peerName}... (Enter to send)`}
                  className="flex-1 resize-none px-4 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D9F94C]/40"
                />
                <button
                  type="submit"
                  disabled={sending || !draft.trim()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#D9F94C] hover:bg-[#e7ff75] disabled:opacity-50 text-[#120B18] font-bold text-sm shadow-md shadow-[#D9F94C]/15 transition-colors shrink-0"
                >
                  <Send className="w-4 h-4" />
                  {sending ? 'Sending...' : 'Send'}
                </button>
              </form>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-2">
              <MessageSquare className="w-10 h-10 text-slate-400" />
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                Select a teammate to start chatting
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm">
                Choose any workspace member on the left or add a new member in Team & Roles to message them personally.
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
