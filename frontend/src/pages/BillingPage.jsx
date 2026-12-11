import React, { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDownCircle,
  CheckCircle2,
  FileText,
  Lock,
  Receipt,
  ShieldCheck,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import { api } from '../lib/api';
import { getPlanConfig, PLAN_ORDER, PLANS } from '../lib/plans';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import ReceiptModal from '../components/ReceiptModal';
import SecureCheckoutModal from '../components/SecureCheckoutModal';

function makeIdempotencyKey() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `pp-idem-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function BillingPage() {
  const { user, organization, updateOrganization, refreshWorkspace } = useAuth();
  const toast = useToast();
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [downgradeBlockMsg, setDowngradeBlockMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Interactive gateway checkout + selected target plan + idempotency key
  const [checkoutPlan, setCheckoutPlan] = useState(null);
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [downgradingPlan, setDowngradingPlan] = useState(null);

  // Printable/downloadable receipt modal
  const [selectedInvoice, setSelectedInvoice] = useState(null);

  const location = useLocation();
  const isOwner = user?.role === 'Owner';
  const currentPlanId = organization?.plan || 'FREE';
  const currentRank = PLAN_ORDER[currentPlanId] ?? 0;

  const loadBilling = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const list = await api.getInvoices();
      setInvoices(list);
      await refreshWorkspace();
    } catch (err) {
      setError(err.message || 'Failed to load billing history');
    } finally {
      setLoading(false);
    }
  }, [refreshWorkspace]);

  useEffect(() => {
    loadBilling();
  }, [loadBilling]);

  useEffect(() => {
    const requestedPlanId = new URLSearchParams(location.search).get('plan');
    if (
      requestedPlanId &&
      isOwner &&
      PLAN_ORDER[requestedPlanId] > currentRank &&
      !checkoutPlan
    ) {
      const target = getPlanConfig(requestedPlanId);
      if (target && target.id === requestedPlanId) {
        setIdempotencyKey(makeIdempotencyKey());
        setCheckoutPlan(target);
      }
    }
  }, [location.search, isOwner, currentRank, checkoutPlan]);

  const openCheckout = (plan) => {
    setIdempotencyKey(makeIdempotencyKey());
    setError('');
    setDowngradeBlockMsg('');
    setCheckoutPlan(plan);
  };

  const handleGatewaySuccess = async (result) => {
    updateOrganization(result.organization);
    setInvoices((prev) => {
      const exists = prev.some((inv) => inv.id === result.invoice.id);
      return exists ? prev : [result.invoice, ...prev];
    });
    setSuccessMsg(
      `Payment captured (${result.invoice.paymentId})! Upgraded to PayPulse ${result.invoice.planName}.`
    );
    toast.success(
      `Upgraded to ${result.invoice.planName}`,
      `Payment ${result.invoice.paymentId} · Invoice ${result.invoice.invoiceNumber} ready.`
    );
    await refreshWorkspace();
  };

  const handleDowngrade = async (targetPlanId) => {
    setDowngradingPlan(targetPlanId);
    setError('');
    setDowngradeBlockMsg('');
    setSuccessMsg('');
    try {
      const result = await api.downgradePlan(targetPlanId);
      updateOrganization(result.organization);
      setSuccessMsg(`Workspace downgraded to the ${targetPlanId} plan.`);
      toast.info('Plan Downgraded', `Switched workspace to ${targetPlanId}.`);
      await refreshWorkspace();
    } catch (err) {
      if (err.code === 'DOWNGRADE_BLOCKED') {
        setDowngradeBlockMsg(err.message);
      } else {
        setError(err.message || 'Downgrade failed');
      }
    } finally {
      setDowngradingPlan(null);
    }
  };

  const activeCfg = getPlanConfig(currentPlanId);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Subscription & Billing
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Scale from 10 free members up to Unlimited members for large enterprises with 18% GST tax invoices.
          </p>
        </div>

        <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white dark:bg-[#1A1024] border border-slate-200 dark:border-white/10 text-xs font-semibold">
          <span className="text-slate-500 dark:text-slate-400">Active Plan:</span>
          <span
            className={`px-2.5 py-0.5 rounded-full font-bold ${
              currentPlanId !== 'FREE'
                ? 'bg-[#D9F94C] text-[#120B18]'
                : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
            }`}
          >
            {currentPlanId} ({(organization?.memberLimit ?? activeCfg.memberLimit) < 0 ? 'Unlimited seats' : `${organization?.memberLimit ?? activeCfg.memberLimit} seats`})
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

      {downgradeBlockMsg && (
        <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-300 text-sm flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Downgrade Blocked (Smart Protection)</p>
              <p className="text-xs mt-0.5">{downgradeBlockMsg}</p>
            </div>
          </div>
          <button type="button" onClick={() => setDowngradeBlockMsg('')}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {successMsg && (
        <div className="p-3.5 rounded-xl bg-amber-400/10 dark:bg-[#D9F94C]/10 border border-amber-500/30 dark:border-[#D9F94C]/30 text-amber-700 dark:text-[#D9F94C] text-sm flex items-center justify-between">
          <span className="inline-flex items-center gap-2 font-medium">
            <CheckCircle2 className="w-4 h-4 text-amber-500 dark:text-[#D9F94C]" />
            {successMsg}
          </span>
          <button type="button" onClick={() => setSuccessMsg('')}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 5-Tier Plan Comparison Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
        {PLANS.map((plan) => {
          const planRank = PLAN_ORDER[plan.id];
          const isCurrent = plan.id === currentPlanId;
          const isUpgrade = planRank > currentRank;
          const isDowngrade = planRank < currentRank;

          return (
            <div
              key={plan.id}
              className={`rounded-2xl p-6 border flex flex-col justify-between transition-all ${
                isCurrent
                  ? 'border-2 border-amber-500 dark:border-[#D9F94C] bg-gradient-to-b from-amber-400/10 dark:from-[#D9F94C]/10 to-white dark:to-[#1A1024] shadow-xl shadow-[#D9F94C]/10'
                  : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024] hover:border-amber-500/40 dark:hover:border-[#D9F94C]/40'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    {plan.id !== 'FREE' && (
                      <Zap className="w-4 h-4 text-amber-500 dark:text-[#D9F94C]" />
                    )}
                    {plan.title}
                  </h2>
                  {isCurrent ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#D9F94C] text-[#120B18]">
                      <Sparkles className="w-3 h-3" />
                      Active
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300">
                      {plan.badge}
                    </span>
                  )}
                </div>

                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
                  {plan.tagline}
                </p>

                <div className="mt-4 flex items-baseline gap-1">
                  <span className="text-3xl font-extrabold text-slate-900 dark:text-white">
                    ₹{plan.price.toLocaleString('en-IN')}
                  </span>
                  <span className="text-xs text-slate-500">/month</span>
                </div>

                <ul className="mt-5 space-y-2.5 text-xs text-slate-700 dark:text-slate-200">
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-amber-500 dark:text-[#D9F94C] shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-6 pt-4 border-t border-slate-100 dark:border-white/10">
                {isCurrent ? (
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-600 dark:text-[#D9F94C]">
                    <ShieldCheck className="w-4 h-4" />
                    Current Active Tier
                  </div>
                ) : !isOwner ? (
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    Owner-only billing action
                  </div>
                ) : isUpgrade ? (
                  <button
                    type="button"
                    onClick={() => openCheckout(plan)}
                    className="w-full py-2.5 px-3 rounded-xl bg-[#D9F94C] hover:bg-[#e7ff75] text-[#120B18] font-bold text-xs shadow-lg shadow-[#D9F94C]/20 flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Upgrade to {plan.name} — ₹{plan.price.toLocaleString('en-IN')}
                  </button>
                ) : isDowngrade ? (
                  <button
                    type="button"
                    disabled={downgradingPlan === plan.id}
                    onClick={() => handleDowngrade(plan.id)}
                    className="w-full py-2.5 px-3 rounded-xl border border-slate-300 dark:border-white/15 hover:border-rose-500/40 hover:text-rose-500 text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <ArrowDownCircle className="w-3.5 h-3.5" />
                    {downgradingPlan === plan.id
                      ? 'Checking quotas...'
                      : `Downgrade to ${plan.name}`}
                  </button>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>

      {/* Billing History Table */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1024] shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Receipt className="w-4 h-4 text-amber-500 dark:text-[#D9F94C]" />
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Billing History & Tax Invoices
            </h3>
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {invoices.length} record(s)
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-[#120B18] text-xs uppercase text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-white/10">
              <tr>
                <th className="text-left px-5 py-3.5 font-semibold">Invoice #</th>
                <th className="text-left px-5 py-3.5 font-semibold">Plan</th>
                <th className="text-left px-5 py-3.5 font-semibold">Payment Method</th>
                <th className="text-left px-5 py-3.5 font-semibold">Transaction ID</th>
                <th className="text-left px-5 py-3.5 font-semibold">Date</th>
                <th className="text-left px-5 py-3.5 font-semibold">Status</th>
                <th className="text-right px-5 py-3.5 font-semibold">Subtotal + 18% GST</th>
                <th className="text-right px-5 py-3.5 font-semibold">Total</th>
                <th className="text-right px-5 py-3.5 font-semibold">Receipt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-white/10">
              {loading ? (
                <tr>
                  <td
                    colSpan={9}
                    className="px-6 py-10 text-center text-xs text-slate-400"
                  >
                    Loading invoices...
                  </td>
                </tr>
              ) : invoices.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    className="px-6 py-10 text-center text-xs text-slate-400"
                  >
                    No invoices yet. Upgrade to a paid plan to generate your first itemized GST tax invoice.
                  </td>
                </tr>
              ) : (
                invoices.map((inv) => (
                  <tr
                    key={inv.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                  >
                    <td className="px-5 py-4 font-mono text-xs font-semibold text-slate-900 dark:text-white">
                      {inv.invoiceNumber}
                    </td>
                    <td className="px-5 py-4">
                      <span className="px-2 py-0.5 rounded-md text-xs font-bold bg-amber-400/15 dark:bg-[#D9F94C]/15 text-amber-700 dark:text-[#D9F94C]">
                        {inv.planName}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-xs text-slate-700 dark:text-slate-200">
                      {inv.paymentMethod ? (
                        <span>
                          <strong>{inv.paymentMethod}</strong>
                          {inv.paymentDetails ? (
                            <span className="text-slate-500 dark:text-slate-400">
                              {' '}
                              · {inv.paymentDetails}
                            </span>
                          ) : null}
                        </span>
                      ) : (
                        <span className="text-slate-400">Direct Upgrade</span>
                      )}
                    </td>
                    <td className="px-5 py-4 font-mono text-[11px] text-emerald-600 dark:text-emerald-300">
                      <div>{inv.paymentId || '—'}</div>
                      {inv.utrNumber && (
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">
                          UTR: {inv.utrNumber}
                        </div>
                      )}
                    </td>
                    <td className="px-5 py-4 text-xs text-slate-600 dark:text-slate-300">
                      {new Date(inv.createdAt).toLocaleDateString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </td>
                    <td className="px-5 py-4">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-400/15 dark:bg-[#D9F94C]/15 text-amber-700 dark:text-[#D9F94C]">
                        <CheckCircle2 className="w-3 h-3" />
                        {inv.status}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-right text-xs text-slate-500 dark:text-slate-400 font-mono">
                      ₹{Number(inv.subtotal ?? 846.61).toFixed(2)} + ₹
                      {Number(inv.taxAmount ?? 152.39).toFixed(2)}
                    </td>
                    <td className="px-5 py-4 text-right font-bold text-slate-900 dark:text-white">
                      ₹{Number(inv.amount).toFixed(2)}
                    </td>
                    <td className="px-5 py-4 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedInvoice(inv)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:border-amber-500/50 dark:hover:border-[#D9F94C]/50 hover:text-amber-600 dark:hover:text-[#D9F94C] transition-colors"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        Download Receipt
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* PayPulse Secure Online Payment Gateway Modal */}
      {checkoutPlan && (
        <SecureCheckoutModal
          plan={checkoutPlan}
          organization={organization}
          user={user}
          idempotencyKey={idempotencyKey}
          onClose={() => setCheckoutPlan(null)}
          onSuccess={handleGatewaySuccess}
          onViewReceipt={(inv) => setSelectedInvoice(inv)}
        />
      )}

      {/* Printable / Downloadable Receipt Modal */}
      <ReceiptModal
        invoice={selectedInvoice}
        organization={organization}
        onClose={() => setSelectedInvoice(null)}
      />
    </div>
  );
}
