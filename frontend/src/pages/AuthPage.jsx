import React, { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Crown,
  KeyRound,
  Lock,
  Moon,
  ShieldCheck,
  Sun,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { isManagementRole } from '../lib/roles';

export default function AuthPage({ defaultMode = 'login' }) {
  const { user, isAuthenticated, register, registerMember, login, logout } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();

  const [mode, setMode] = useState(defaultMode);
  const [loginPortal, setLoginPortal] = useState(() =>
    new URLSearchParams(location.search).get('portal') === 'member'
      ? 'member'
      : 'owner'
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    name: '',
    companyName: '',
    email: '',
    password: '',
  });

  const selectedPlan = new URLSearchParams(location.search).get('plan');

  useEffect(() => {
    const portalParam = new URLSearchParams(location.search).get('portal');
    if (portalParam === 'member') {
      setLoginPortal('member');
    } else if (portalParam === 'owner') {
      setLoginPortal('owner');
    }
    if (location.pathname === '/signup') {
      setMode('register');
    } else if (location.pathname === '/login') {
      setMode('login');
    }
    setError('');
  }, [location.pathname, location.search]);

  if (isAuthenticated) {
    return (
      <Navigate
        to={user?.role === 'Owner' ? '/dashboard' : '/member-dashboard'}
        replace
      />
    );
  }

  const handleChange = (e) => {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
    if (error) setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      let signedRole = 'Owner';
      if (mode === 'register' && loginPortal === 'owner') {
        const regData = await register({
          name: form.name,
          companyName: form.companyName,
          email: form.email,
          password: form.password,
        });
        signedRole = regData?.user?.role || 'Owner';
      } else if (mode === 'register' && loginPortal === 'member') {
        const regData = await registerMember({
          name: form.name,
          companyName: form.companyName,
          email: form.email,
          password: form.password,
        });
        signedRole = regData?.user?.role || 'Member';
      } else {
        const authData = await login({
          email: form.email,
          password: form.password,
          portal: loginPortal,
        });
        signedRole = authData?.user?.role || 'Member';
        if (loginPortal === 'owner' && signedRole !== 'Owner') {
          logout();
          setError(
            `This account (${signedRole}) is a Member account and can only sign in via Member Login.`
          );
          setSubmitting(false);
          return;
        }
        if (loginPortal === 'member' && signedRole === 'Owner') {
          logout();
          setError(
            'Workspace Owner accounts can only sign in via Owner Login.'
          );
          setSubmitting(false);
          return;
        }
      }
      const homeRoute =
        signedRole === 'Owner' ? '/dashboard' : '/member-dashboard';
      const defaultTarget =
        mode === 'register' && selectedPlan && selectedPlan !== 'FREE'
          ? `/billing?plan=${encodeURIComponent(selectedPlan)}`
          : homeRoute;
      const requestedFrom = location.state?.from;
      const target =
        requestedFrom &&
        !(signedRole !== 'Owner' && requestedFrom === '/dashboard')
          ? requestedFrom
          : defaultTarget;
      navigate(target, { replace: true });
    } catch (err) {
      setError(err.message || 'Authentication failed. Please check your details.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 h-screen w-screen flex items-center justify-center px-4 bg-slate-50 dark:bg-[#120B18] overflow-hidden select-none">
      {/* Static Ambient Plum-Violet Glow */}
      <div className="pointer-events-none absolute -top-28 left-1/2 -translate-x-1/2 w-[680px] h-[400px] rounded-full bg-purple-600/20 blur-3xl" />

      {/* Minimal Top-Right Theme Toggle (No Navbar!) */}
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
        className="fixed top-5 right-5 w-9 h-9 rounded-full border border-slate-200 dark:border-white/15 bg-white dark:bg-white/5 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"
      >
        {isDark ? <Sun className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4" />}
      </button>

      <div className="relative w-full max-w-md space-y-4">
        <div className="flex items-center justify-between">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-[#D9F94C] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to PAYPULSE
          </Link>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-emerald-600 dark:text-[#D9F94C]">
            <Lock className="w-3 h-3" />
            Tenant-Isolated Auth
          </span>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024] shadow-2xl overflow-hidden">
          {/* Primary Portal Switcher: Owner Login vs Member Login */}
          <div className="grid grid-cols-2 border-b border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#140C1C]">
            <button
              type="button"
              onClick={() => {
                setLoginPortal('owner');
                setError('');
                navigate(
                  mode === 'register' ? '/signup?portal=owner' : '/login?portal=owner',
                  { replace: true }
                );
              }}
              className={`py-3.5 text-sm font-semibold transition-colors flex items-center justify-center gap-2 ${
                loginPortal === 'owner'
                  ? 'bg-white dark:bg-[#1A1024] text-slate-900 dark:text-[#D9F94C] border-b-2 border-emerald-500 dark:border-[#D9F94C]'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Crown className="w-4 h-4" />
              Owner Login
            </button>
            <button
              type="button"
              onClick={() => {
                setLoginPortal('member');
                setError('');
                navigate(
                  mode === 'register' ? '/signup?portal=member' : '/login?portal=member',
                  { replace: true }
                );
              }}
              className={`py-3.5 text-sm font-semibold transition-colors flex items-center justify-center gap-2 ${
                loginPortal === 'member'
                  ? 'bg-white dark:bg-[#1A1024] text-emerald-700 dark:text-emerald-400 border-b-2 border-emerald-500'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Users className="w-4 h-4" />
              Member Login
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-3.5 select-text">
            <div>
              <h1 className="font-serif text-3xl text-slate-900 dark:text-[#C9C4FF] tracking-tight">
                {loginPortal === 'member'
                  ? mode === 'register'
                    ? 'Join Your Team.'
                    : 'Member Login.'
                  : mode === 'register'
                  ? 'Create Your Workspace.'
                  : 'Owner Login.'}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {loginPortal === 'member'
                  ? mode === 'register'
                    ? 'Sign up into an existing company workspace or paste your invite link.'
                    : 'Sign in with your invited Gmail & password to view your tasks and team chat.'
                  : mode === 'register'
                  ? 'Starts on FREE (10 seats, 25 tasks) with Owner access.'
                  : 'Sign in with your Workspace Owner account to manage company operations.'}
              </p>
            </div>

            {/* Log In / Sign Up Switcher (available for both Owner Login and Member Login) */}
            <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-[#120B18] border border-slate-200 dark:border-white/10">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                  navigate(`/login?portal=${loginPortal}`, { replace: true });
                }}
                className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                  mode === 'login'
                    ? 'bg-[#D9F94C] text-[#120B18] shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5" />
                Log In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError('');
                  navigate(`/signup?portal=${loginPortal}`, { replace: true });
                }}
                className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                  mode === 'register'
                    ? 'bg-[#D9F94C] text-[#120B18] shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Building2 className="w-3.5 h-3.5" />
                Sign Up
              </button>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs font-medium">
                {error}
              </div>
            )}

            {mode === 'register' && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Your Full Name
                  </label>
                  <input
                    type="text"
                    name="name"
                    required
                    minLength={2}
                    value={form.name}
                    onChange={handleChange}
                    placeholder="Aarav Mehta"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#120B18] text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-[#D9F94C]/50 focus:border-[#D9F94C]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    {loginPortal === 'member'
                      ? 'Company Name or Invite Link'
                      : 'Company / Organization Name'}
                  </label>
                  <input
                    type="text"
                    name="companyName"
                    required
                    minLength={2}
                    value={form.companyName}
                    onChange={handleChange}
                    placeholder={
                      loginPortal === 'member'
                        ? 'BOSCH Private Limited (or invite link)'
                        : 'Acme FinTech Pvt Ltd'
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#120B18] text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-[#D9F94C]/50 focus:border-[#D9F94C]"
                  />
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Work Email
              </label>
              <input
                type="email"
                name="email"
                required
                value={form.email}
                onChange={handleChange}
                placeholder="founder@company.com"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#120B18] text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-[#D9F94C]/50 focus:border-[#D9F94C]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Password
              </label>
              <input
                type="password"
                name="password"
                required
                minLength={6}
                value={form.password}
                onChange={handleChange}
                placeholder="Minimum 6 characters"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#120B18] text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-[#D9F94C]/50 focus:border-[#D9F94C]"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-full bg-[#D9F94C] hover:bg-[#e5ff6e] disabled:opacity-60 text-[#120B18] font-bold text-sm shadow-lg shadow-[#D9F94C]/20 flex items-center justify-center gap-2 transition-all"
            >
              {submitting
                ? mode === 'register'
                  ? loginPortal === 'member'
                    ? 'Joining Workspace...'
                    : 'Creating Workspace...'
                  : 'Signing In...'
                : mode === 'register'
                ? loginPortal === 'member'
                  ? 'Sign Up as Member'
                  : 'Get Started'
                : loginPortal === 'member'
                ? 'Log In as Member'
                : 'Log In as Owner'}
              <ArrowRight className="w-4 h-4" />
            </button>

            <div className="pt-2 border-t border-slate-200 dark:border-white/10 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 dark:text-[#D9F94C]" />
                JWT Multi-Tenant Auth
              </span>
              <span className="inline-flex items-center gap-1">
                <Users className="w-3.5 h-3.5 text-emerald-500 dark:text-[#D9F94C]" />
                RBAC Enabled
              </span>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
