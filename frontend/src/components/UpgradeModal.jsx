import React from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, ArrowRight, CheckCircle2, Sparkles, X } from 'lucide-react';

export default function UpgradeModal({
  isOpen,
  onClose,
  title = 'Seat Limit Reached — Upgrade to Pro',
  description,
  userRole,
}) {
  const navigate = useNavigate();

  if (!isOpen) return null;

  const isOwner = userRole === 'Owner';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-[#D9F94C]/30 bg-white dark:bg-[#1A1024] shadow-2xl overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-200 dark:border-white/10 flex items-start justify-between gap-4 bg-gradient-to-r from-[#D9F94C]/10 to-transparent">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-amber-500" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {title}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                FREE plan quota reached
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {description ||
              'Your organization has reached its current FREE plan limit. Upgrade to PayPulse PRO to unlock higher team capacity and workspace throughput.'}
          </p>

          <div className="rounded-xl border border-amber-500/25 dark:border-[#D9F94C]/25 bg-amber-400/5 dark:bg-[#D9F94C]/5 p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-sm font-bold text-amber-700 dark:text-[#D9F94C]">
                <Sparkles className="w-4 h-4" />
                PayPulse PRO Plan
              </span>
              <span className="text-base font-extrabold text-slate-900 dark:text-white">
                ₹999<span className="text-xs font-normal text-slate-500">/mo</span>
              </span>
            </div>
            <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-amber-500 dark:text-[#D9F94C] shrink-0" />
                30 (₹999), 60 (₹2,500), 120 (₹5,000), or Unlimited (₹12,000)
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-amber-500 dark:text-[#D9F94C] shrink-0" />
                Higher task & vault limits, CSV Export & GST invoices
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-amber-500 dark:text-[#D9F94C] shrink-0" />
                Instant activation with itemized invoice receipt
              </li>
            </ul>
          </div>

          {!isOwner && (
            <div className="text-xs rounded-lg px-3 py-2.5 bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
              Only the workspace <strong>Owner</strong> can complete billing upgrades. Ask your Owner to upgrade on the Billing page.
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                navigate('/billing');
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold bg-[#D9F94C] hover:bg-[#e5ff6e] text-[#120B18] shadow-lg shadow-[#D9F94C]/20 transition-colors"
            >
              {isOwner ? 'Upgrade to Pro' : 'View Billing Plan'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
