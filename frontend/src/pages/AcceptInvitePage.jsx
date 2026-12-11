import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Building2, CheckCircle2, Mail, Moon, ShieldCheck, Sun, Zap } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

export default function AcceptInvitePage() {
  const { token } = useParams();
  const navigate = useNavigate();
  const { persistSession, refreshWorkspace } = useAuth();
  const { isDark, toggleTheme } = useTheme();

  const [inviteInfo, setInviteInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [form, setForm] = useState({ email: '', name: '', password: '' });

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const info = await api.getInviteInfo(token);
        if (active) {
          setInviteInfo(info);
          setForm((p) => ({ ...p, email: info.email || '' }));
        }
      } catch (err) {
        if (active) setError(err.message || 'Invalid invitation link');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [token]);

  const handleAccept = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const payload = {
        email: form.email.trim(),
        password: form.password,
        ...(form.name.trim() ? { name: form.name.trim() } : {}),
      };
      const authData = await api.acceptInvite(token, payload);
      persistSession(authData);
      await refreshWorkspace();
      navigate('/member-dashboard', { replace: true });
    } catch (err) {
      setError(err.message || 'Unable to accept invitation');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 min-h-screen w-screen flex items-center justify-center px-4 py-8 bg-slate-50 dark:bg-[#120B18] overflow-y-auto">
      <button
        type="button"
        onClick={toggleTheme}
        aria-label="Toggle Theme"
        className="fixed top-5 right-5 w-9 h-9 rounded-full border border-slate-200 dark:border-white/15 bg-white dark:bg-white/5 flex items-center justify-center text-slate-700 dark:text-slate-200"
      >
        {isDark ? <Sun className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4" />}
      </button>

      <div className="w-full max-w-md space-y-4">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-[#D9F94C]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to PAYPULSE
        </Link>

        <div className="rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#1A1024] shadow-2xl p-6 space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#D9F94C] flex items-center justify-center">
              <Zap className="w-5 h-5 text-[#120B18]" />
            </div>
            <div>
              <h1 className="font-serif text-2xl text-slate-900 dark:text-[#C9C4FF]">
                Workspace Invitation
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Join an isolated PayPulse organization
              </p>
            </div>
          </div>

          {loading ? (
            <p className="text-xs text-slate-500">Verifying invitation token...</p>
          ) : error && !inviteInfo ? (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs">
              {error}
            </div>
          ) : inviteInfo ? (
            <form onSubmit={handleAccept} className="space-y-4">
              {error && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs">
                  {error}
                </div>
              )}

              <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#120B18] border border-slate-200 dark:border-white/10 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-amber-600 dark:text-[#D9F94C]" />
                    Workspace
                  </span>
                  <span className="font-bold text-slate-900 dark:text-white">
                    {inviteInfo.companyName}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-amber-600 dark:text-[#D9F94C]" />
                    Invited Email
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {inviteInfo.email}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-amber-600 dark:text-[#D9F94C]" />
                    Assigned Role
                  </span>
                  <span className="font-bold text-amber-600 dark:text-[#D9F94C]">
                    {inviteInfo.role}
                  </span>
                </div>
              </div>

              {inviteInfo.status !== 'PENDING' ? (
                <div className="p-3 rounded-xl bg-amber-400/10 border border-amber-500/30 text-xs text-amber-700 dark:text-[#D9F94C]">
                  This invitation has already been accepted. Please{' '}
                  <Link to="/login" className="underline font-bold">
                    Log In
                  </Link>
                  .
                </div>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Gmail / Work Email
                    </label>
                    <input
                      type="email"
                      required
                      value={form.email}
                      onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                      placeholder={inviteInfo.email}
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      {inviteInfo.userExists ? 'Your Account Password' : 'Password'}
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={form.password}
                      onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
                      placeholder="Minimum 6 characters"
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                  {!inviteInfo.userExists && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Your Name <span className="font-normal text-slate-400">(optional)</span>
                      </label>
                      <input
                        type="text"
                        value={form.name}
                        onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                        placeholder="Defaults from your Gmail if left blank"
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-sm text-slate-900 dark:text-white"
                      />
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 px-4 rounded-full bg-[#D9F94C] hover:bg-[#e7ff75] disabled:opacity-60 text-[#120B18] font-bold text-sm flex items-center justify-center gap-2"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {submitting ? 'Joining Workspace...' : `Accept & Join ${inviteInfo.companyName}`}
                  </button>
                </>
              )}
            </form>
          ) : null}
        </div>
      </div>
    </div>
  );
}
