import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Code2,
  CreditCard,
  Database,
  ExternalLink,
  Lock,
  Receipt,
  ShieldCheck,
  Sparkles,
  Users,
  Webhook,
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getPlanConfig, PLANS } from '../lib/plans';

export default function HomePage() {
  const { isAuthenticated } = useAuth();
  const [previewPlan, setPreviewPlan] = useState('PRO');
  const [selectedPricingPlan, setSelectedPricingPlan] = useState('PRO');
  const [autoCycle, setAutoCycle] = useState(true);

  useEffect(() => {
    if (!autoCycle) return undefined;
    const planIds = PLANS.map((p) => p.id);
    const timer = setInterval(() => {
      setPreviewPlan((prev) => {
        const idx = planIds.indexOf(prev);
        return planIds[(idx + 1) % planIds.length];
      });
    }, 3200);
    return () => clearInterval(timer);
  }, [autoCycle]);

  const activePreview = getPlanConfig(previewPlan);
  const previewSeatsUsed = {
    FREE: '8 / 10',
    PRO: '18 / 30',
    BUSINESS: '44 / 60',
    ENTERPRISE: '96 / 120',
    UNLIMITED: '250+ / ∞',
  }[previewPlan];
  const previewTasksUsed = {
    FREE: '14 / 25',
    PRO: '48 / 150',
    BUSINESS: '210 / 400',
    ENTERPRISE: '640 / 1000',
    UNLIMITED: '1,420 / ∞',
  }[previewPlan];
  const previewSeatBar = {
    FREE: 'w-[80%] bg-amber-400',
    PRO: 'w-[60%] bg-[#D9F94C]',
    BUSINESS: 'w-[73%] bg-[#D9F94C]',
    ENTERPRISE: 'w-[80%] bg-[#D9F94C]',
    UNLIMITED: 'w-full bg-[#D9F94C]',
  }[previewPlan];
  const previewTaskBar = {
    FREE: 'w-[56%] bg-[#C9C4FF]',
    PRO: 'w-[42%] bg-emerald-400',
    BUSINESS: 'w-[52%] bg-emerald-400',
    ENTERPRISE: 'w-[64%] bg-emerald-400',
    UNLIMITED: 'w-full bg-[#D9F94C]',
  }[previewPlan];

  return (
    <div className="relative overflow-hidden bg-slate-50 dark:bg-[#120B18] text-slate-900 dark:text-slate-100">
      {/* Ambient Plum-Violet & Lime Glows + Subtle Dot Grid */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[720px] overflow-hidden">
        <div className="animate-pulse-glow absolute -top-24 right-1/4 w-[680px] h-[480px] rounded-full bg-purple-700/20 dark:bg-[#4A2563]/40 blur-3xl" />
        <div className="absolute top-36 -left-24 w-[480px] h-[420px] rounded-full bg-indigo-500/10 dark:bg-[#2E1A47]/45 blur-3xl" />
        <div className="absolute top-28 right-12 w-[320px] h-[320px] rounded-full bg-[#D9F94C]/10 blur-3xl animate-pulse-glow" />
      </div>

      {/* HERO SECTION */}
      <section className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 min-h-[calc(100vh-4rem)] flex items-center py-12">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-10 items-center">
          {/* Left Editorial Column */}
          <div className="lg:col-span-6 space-y-6 animate-fade-up">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-slate-200 dark:border-white/15 bg-white/80 dark:bg-white/5 backdrop-blur-sm text-xs font-medium text-slate-700 dark:text-[#C9C4FF]">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 dark:bg-[#D9F94C] opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500 dark:bg-[#D9F94C]" />
              </span>
              Multi-Tenant Workspaces & Subscription Billing
            </div>

            <h1 className="font-serif font-medium text-5xl sm:text-6xl lg:text-[66px] leading-[1.08] tracking-[0.015em] text-slate-900 dark:text-[#C9C4FF]">
              All Your Teams.
              <br />
              One Platform.
            </h1>

            <p className="text-sm sm:text-base text-slate-600 dark:text-[#B4AEC4] max-w-lg leading-relaxed">
              Automate isolated company workspaces, role permissions, and
              real-time subscription billing in one simple dashboard.
            </p>

            <div className="pt-1 flex flex-wrap items-center gap-3.5">
              <Link
                to={isAuthenticated ? '/dashboard' : '/signup'}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full bg-[#D9F94C] hover:bg-[#e5ff6e] text-[#120B18] font-semibold text-xs sm:text-sm shadow-lg shadow-[#D9F94C]/25 hover:-translate-y-0.5 transition-all"
              >
                {isAuthenticated ? 'Go to Dashboard' : 'Get Started'}
                <ArrowRight className="w-4 h-4" />
              </Link>
              <a
                href="#features"
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full border border-slate-300 dark:border-white/15 bg-white/80 dark:bg-white/10 hover:bg-slate-100 dark:hover:bg-white/15 text-slate-800 dark:text-white font-medium text-xs sm:text-sm transition-all"
              >
                Explore Our Platform
              </a>
            </div>
          </div>

          {/* Right Animated PayPulse Billing & Multi-Tenant Showcase */}
          <div className="lg:col-span-6 relative flex justify-center lg:justify-end animate-fade-up-delay-1">
            <div className="relative w-full max-w-[490px]">
              {/* Main Animated Glass Workspace & Pulse Card */}
              <div className="relative rounded-3xl border border-slate-200 dark:border-white/15 bg-white/95 dark:bg-gradient-to-b dark:from-[#1E132B]/95 dark:to-[#130B1D]/95 backdrop-blur-xl shadow-2xl p-5 sm:p-6 space-y-5 overflow-hidden">
                <div className="bg-dot-matrix absolute inset-0 opacity-40 pointer-events-none" />

                {/* Card Header + Live Interactive Tier Switcher */}
                <div className="relative flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#D9F94C] to-emerald-400 flex items-center justify-center shadow-md shadow-[#D9F94C]/20">
                      <Activity className="w-5 h-5 text-[#120B18]" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        PayPulse Live Telemetry
                      </p>
                      <p className="text-[11px] font-mono text-slate-500 dark:text-[#A8A3B8]">
                        org_692f · Real-time billing pulse
                      </p>
                    </div>
                  </div>

                  {/* Interactive 5-Tier Preview Toggle */}
                  <div className="flex flex-wrap justify-end gap-1 rounded-2xl p-1 border border-slate-200 dark:border-white/15 bg-slate-100 dark:bg-[#120B18]">
                    {PLANS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setAutoCycle(false);
                          setPreviewPlan(p.id);
                          setSelectedPricingPlan(p.id);
                        }}
                        className={`px-2 py-1 rounded-full text-[10px] font-bold transition-all ${
                          previewPlan === p.id
                            ? 'bg-[#D9F94C] text-[#120B18] shadow-sm'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {p.id === 'ENTERPRISE' ? 'ENT' : p.id === 'UNLIMITED' ? 'UNLTD' : p.id}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Animated PayPulse Heartbeat / Throughput Waveform */}
                <div className="relative rounded-2xl border border-slate-200/80 dark:border-white/10 bg-slate-50/90 dark:bg-[#0E0815]/90 p-4 overflow-hidden">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-[#A8A3B8]">
                      Subscription Pulse
                    </span>
                    <span className="text-xs font-bold text-amber-600 dark:text-[#D9F94C] transition-all">
                      ₹{activePreview.price.toLocaleString('en-IN')}/mo · {activePreview.name}
                    </span>
                  </div>

                  <svg
                    viewBox="0 0 360 88"
                    className="w-full h-20 overflow-visible"
                    aria-hidden="true"
                  >
                    <defs>
                      <linearGradient id="pulseStroke" x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="#C9C4FF" />
                        <stop offset="55%" stopColor="#D9F94C" />
                        <stop offset="100%" stopColor="#34D399" />
                      </linearGradient>
                      <linearGradient id="pulseFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#D9F94C" stopOpacity="0.24" />
                        <stop offset="100%" stopColor="#D9F94C" stopOpacity="0" />
                      </linearGradient>
                    </defs>

                    {/* Baseline */}
                    <line
                      x1="0"
                      y1="62"
                      x2="360"
                      y2="62"
                      stroke="rgba(201,196,255,0.14)"
                      strokeWidth="1"
                      strokeDasharray="4 4"
                    />

                    {/* Soft Area Under Wave */}
                    <path
                      d="M0 62 L55 62 L78 46 L98 68 L124 18 L148 74 L172 34 L196 62 L245 62 L268 38 L292 70 L318 24 L340 62 L360 62 L360 88 L0 88 Z"
                      fill="url(#pulseFill)"
                    />

                    {/* Subtle Static Ghost Track */}
                    <path
                      d="M0 62 L55 62 L78 46 L98 68 L124 18 L148 74 L172 34 L196 62 L245 62 L268 38 L292 70 L318 24 L340 62 L360 62"
                      fill="none"
                      stroke="rgba(201,196,255,0.22)"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />

                    {/* Animated Glowing Pulse Path */}
                    <path
                      d="M0 62 L55 62 L78 46 L98 68 L124 18 L148 74 L172 34 L196 62 L245 62 L268 38 L292 70 L318 24 L340 62 L360 62"
                      fill="none"
                      stroke="url(#pulseStroke)"
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="animate-pulse-wave"
                    />
                  </svg>
                </div>

                {/* Live Animated Quota Bars (Team Seats & Workspace Tasks) */}
                <div className="relative grid grid-cols-2 gap-3">
                  <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 p-3">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-500 dark:text-[#A8A3B8]">Team Seats</span>
                      <span className="font-mono font-bold text-slate-900 dark:text-white">
                        {previewSeatsUsed}
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-700 ${previewSeatBar}`}
                      />
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 p-3">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-500 dark:text-[#A8A3B8]">Active Tasks</span>
                      <span className="font-mono font-bold text-slate-900 dark:text-white">
                        {previewTasksUsed}
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-700 ${previewTaskBar}`}
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

      </section>

      {/* FEATURES SECTION */}
      <section
        id="features"
        className="scroll-mt-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 border-t border-slate-200/70 dark:border-white/10"
      >
        <div className="max-w-2xl mb-10">
          <span className="text-xs font-mono uppercase tracking-widest text-emerald-600 dark:text-[#D9F94C]">
            Features
          </span>
          <h2 className="mt-2 font-serif text-3xl sm:text-4xl text-slate-900 dark:text-[#C9C4FF]">
            Built for strict multi-tenant SaaS operations
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[
            {
              icon: Lock,
              title: '100% Tenant Isolation',
              desc: 'Every task, member, and invoice query filters by the authenticated JWT organizationId so companies never overlap.',
            },
            {
              icon: Users,
              title: 'Owner, Admin & Member RBAC',
              desc: 'Owners manage subscriptions, Admins assign tasks and invite seats, and Members update task status cleanly.',
            },
            {
              icon: Receipt,
              title: 'Automated Billing & Receipts',
              desc: 'Enforce FREE tier seat & task quotas automatically, then upgrade to PRO with instant PAID invoices.',
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="p-6 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024]/70 hover:border-[#D9F94C]/50 transition-all hover:-translate-y-1 shadow-sm hover:shadow-xl"
              >
                <div className="w-10 h-10 rounded-xl bg-emerald-500/10 dark:bg-[#D9F94C]/15 border border-emerald-500/20 dark:border-[#D9F94C]/30 flex items-center justify-center mb-4">
                  <Icon className="w-5 h-5 text-emerald-600 dark:text-[#D9F94C]" />
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {item.title}
                </h3>
                <p className="mt-2 text-xs text-slate-600 dark:text-[#B4AEC4] leading-relaxed">
                  {item.desc}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* PRICING SECTION */}
      <section
        id="pricing"
        className="scroll-mt-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 border-t border-slate-200/70 dark:border-white/10"
      >
        <div className="text-center max-w-xl mx-auto mb-10">
          <span className="text-xs font-mono uppercase tracking-widest text-amber-600 dark:text-[#D9F94C]">
            Pricing
          </span>
          <h2 className="mt-2 font-serif text-3xl sm:text-4xl text-slate-900 dark:text-[#C9C4FF]">
            Start free with 10 members, or go Unlimited
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
          {PLANS.map((plan) => {
            const isHighlighted = selectedPricingPlan === plan.id;
            return (
              <div
                key={plan.id}
                role="button"
                tabIndex={0}
                onClick={() => {
                  setAutoCycle(false);
                  setSelectedPricingPlan(plan.id);
                  setPreviewPlan(plan.id);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setAutoCycle(false);
                    setSelectedPricingPlan(plan.id);
                    setPreviewPlan(plan.id);
                  }
                }}
                className={`p-6 rounded-2xl flex flex-col justify-between cursor-pointer transition-all ${
                  isHighlighted
                    ? 'border-2 border-amber-500/80 dark:border-[#D9F94C] bg-gradient-to-b from-amber-400/10 to-white dark:from-[#D9F94C]/15 dark:to-[#1A1024] shadow-xl shadow-[#D9F94C]/10 -translate-y-1'
                    : 'border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024]/70 hover:border-amber-500/40 dark:hover:border-[#D9F94C]/40'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      {plan.id !== 'FREE' && (
                        <Zap className="w-4 h-4 text-amber-500 dark:text-[#D9F94C]" />
                      )}
                      {plan.title}
                    </h3>
                    <span
                      className={`text-[10px] px-2.5 py-0.5 rounded-full font-bold ${
                        isHighlighted
                          ? 'bg-[#D9F94C] text-[#120B18]'
                          : 'bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {isHighlighted ? 'Selected' : plan.badge}
                    </span>
                  </div>
                  <div className="mt-4 flex items-baseline gap-1">
                    <span className="text-3xl font-extrabold text-slate-900 dark:text-white">
                      ₹{plan.price.toLocaleString('en-IN')}
                    </span>
                    <span className="text-xs text-slate-500">/month</span>
                  </div>
                  <ul className="mt-5 space-y-2.5 text-xs text-slate-600 dark:text-slate-300">
                    {plan.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-amber-500 dark:text-[#D9F94C] shrink-0" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <Link
                  to={
                    isAuthenticated
                      ? `/billing?plan=${plan.id}`
                      : `/signup?plan=${plan.id}`
                  }
                  onClick={(e) => e.stopPropagation()}
                  className={`mt-7 w-full py-2.5 rounded-full text-center text-xs font-bold transition-all inline-flex items-center justify-center gap-1.5 ${
                    isHighlighted
                      ? 'bg-[#D9F94C] hover:bg-[#e5ff6e] text-[#120B18] shadow-lg shadow-[#D9F94C]/15'
                      : 'border border-slate-300 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10 text-slate-800 dark:text-white'
                  }`}
                >
                  {isAuthenticated
                    ? `Manage ${plan.name}`
                    : plan.id === 'FREE'
                    ? 'Start Free'
                    : `Choose ${plan.name}`}
                  {isHighlighted && <ArrowRight className="w-3.5 h-3.5" />}
                </Link>
              </div>
            );
          })}
        </div>
      </section>

      {/* INTEGRATIONS SECTION */}
      <section
        id="integrations"
        className="scroll-mt-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 border-t border-slate-200/70 dark:border-white/10"
      >
        <div className="max-w-2xl mb-10">
          <span className="text-xs font-mono uppercase tracking-widest text-emerald-600 dark:text-[#D9F94C]">
            Integrations
          </span>
          <h2 className="mt-2 font-serif text-3xl sm:text-4xl text-slate-900 dark:text-[#C9C4FF]">
            Connected to your modern SaaS infrastructure
          </h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-[#B4AEC4]">
            Built-in database isolation, JWT identity claims, and instant billing settlement out of the box.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {[
            {
              icon: Database,
              name: 'MongoDB Engine',
              status: 'Connected',
              desc: 'Indexed multi-tenant collections scoped strictly by organizationId.',
            },
            {
              icon: ShieldCheck,
              name: 'JWT & RBAC',
              status: 'Built-in',
              desc: 'Stateless Bearer tokens enforcing Owner, Admin, and Member permissions.',
            },
            {
              icon: CreditCard,
              name: 'Instant Checkout',
              status: 'PRO Ready',
              desc: 'One-click FREE to PRO (₹999/mo) upgrade with automatic invoice generation.',
            },
            {
              icon: Webhook,
              name: 'REST API Hooks',
              status: 'Live',
              desc: 'Clean FastAPI endpoints under /api/* with interactive OpenAPI docs.',
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.name}
                className="p-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024]/70 hover:border-[#D9F94C]/50 transition-all hover:-translate-y-1 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <div className="w-9 h-9 rounded-xl bg-emerald-500/10 dark:bg-[#D9F94C]/15 border border-emerald-500/20 dark:border-[#D9F94C]/30 flex items-center justify-center">
                      <Icon className="w-4 h-4 text-emerald-600 dark:text-[#D9F94C]" />
                    </div>
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 dark:bg-[#D9F94C]/15 text-emerald-700 dark:text-[#D9F94C]">
                      {item.status}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {item.name}
                  </h3>
                  <p className="mt-1.5 text-xs text-slate-600 dark:text-[#B4AEC4] leading-relaxed">
                    {item.desc}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* RESOURCES SECTION */}
      <section
        id="resources"
        className="scroll-mt-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 border-t border-slate-200/70 dark:border-white/10"
      >
        <div className="max-w-2xl mb-10">
          <span className="text-xs font-mono uppercase tracking-widest text-emerald-600 dark:text-[#D9F94C]">
            Resources
          </span>
          <h2 className="mt-2 font-serif text-3xl sm:text-4xl text-slate-900 dark:text-[#C9C4FF]">
            Developer docs, architecture & quickstart
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-10">
          <a
            href={`${(import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000').replace(/\/$/, '')}/docs`}
            target="_blank"
            rel="noreferrer"
            className="group p-6 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024]/70 hover:border-[#D9F94C]/50 transition-all hover:-translate-y-1 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between mb-4">
                <Code2 className="w-5 h-5 text-emerald-600 dark:text-[#D9F94C]" />
                <ExternalLink className="w-4 h-4 text-slate-400 group-hover:text-[#D9F94C] transition-colors" />
              </div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Interactive API Docs
              </h3>
              <p className="mt-2 text-xs text-slate-600 dark:text-[#B4AEC4] leading-relaxed">
                Explore and test every /api/auth, /api/tasks, /api/team, and /api/billing endpoint in Swagger UI.
              </p>
            </div>
            <span className="mt-4 text-xs font-semibold text-emerald-600 dark:text-[#D9F94C]">
              Open Swagger Docs →
            </span>
          </a>

          <Link
            to="/signup"
            className="group p-6 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024]/70 hover:border-[#D9F94C]/50 transition-all hover:-translate-y-1 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between mb-4">
                <BookOpen className="w-5 h-5 text-emerald-600 dark:text-[#D9F94C]" />
                <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-[#D9F94C] transition-colors" />
              </div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Workspace Quickstart
              </h3>
              <p className="mt-2 text-xs text-slate-600 dark:text-[#B4AEC4] leading-relaxed">
                Create an isolated company workspace on the FREE plan (2 seats, 5 tasks) and invite your first Admin.
              </p>
            </div>
            <span className="mt-4 text-xs font-semibold text-emerald-600 dark:text-[#D9F94C]">
              Create Workspace →
            </span>
          </Link>

          <Link
            to="/login"
            className="group p-6 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024]/70 hover:border-[#D9F94C]/50 transition-all hover:-translate-y-1 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between mb-4">
                <Lock className="w-5 h-5 text-emerald-600 dark:text-[#D9F94C]" />
                <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-[#D9F94C] transition-colors" />
              </div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Member Portal Access
              </h3>
              <p className="mt-2 text-xs text-slate-600 dark:text-[#B4AEC4] leading-relaxed">
                Already invited to an organization? Sign in with your workspace email to open your Dashboard.
              </p>
            </div>
            <span className="mt-4 text-xs font-semibold text-emerald-600 dark:text-[#D9F94C]">
              Go to Log In →
            </span>
          </Link>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024]/70 p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-xs font-mono text-emerald-600 dark:text-[#D9F94C]">
              <Sparkles className="w-3.5 h-3.5" />
              Ready to launch your company workspace?
            </div>
            <h3 className="font-serif text-2xl sm:text-3xl text-slate-900 dark:text-[#C9C4FF]">
              Set up multi-tenant billing in under 30 seconds.
            </h3>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <Link
              to="/login"
              className="px-5 py-2.5 rounded-full border border-slate-300 dark:border-white/15 text-xs sm:text-sm font-medium text-slate-800 dark:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"
            >
              Log In
            </Link>
            <Link
              to="/signup"
              className="px-5 py-2.5 rounded-full bg-[#D9F94C] hover:bg-[#e5ff6e] text-xs sm:text-sm font-bold text-[#120B18] transition-colors"
            >
              Get Started
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
