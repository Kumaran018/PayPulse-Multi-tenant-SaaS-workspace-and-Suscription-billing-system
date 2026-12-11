import React, { useEffect, useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Building2,
  CheckCircle2,
  Copy,
  Check,
  CreditCard,
  ExternalLink,
  FileText,
  Landmark,
  Loader2,
  Lock,
  QrCode,
  ShieldCheck,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import { api } from '../lib/api';

const BANKS = [
  { id: 'HDFC Bank', code: 'HDFC', color: 'from-blue-600 to-indigo-700' },
  { id: 'ICICI Bank', code: 'ICICI', color: 'from-orange-500 to-amber-600' },
  { id: 'SBI', code: 'SBI', color: 'from-sky-500 to-blue-700' },
  { id: 'Axis Bank', code: 'AXIS', color: 'from-rose-600 to-purple-700' },
];

const UPI_APPS = [
  {
    id: 'GPay',
    pillClass: 'border-sky-500/40 text-sky-600 dark:text-sky-300 bg-sky-500/10',
  },
  {
    id: 'PhonePe',
    pillClass:
      'border-purple-500/40 text-purple-600 dark:text-purple-300 bg-purple-500/10',
  },
  {
    id: 'Paytm',
    pillClass: 'border-cyan-500/40 text-cyan-600 dark:text-cyan-300 bg-cyan-500/10',
  },
];

function formatCardDisplay(digits) {
  const clean = (digits || '').replace(/\D/g, '').slice(0, 16);
  const parts = clean.match(/.{1,4}/g) || [];
  return parts.join(' ');
}

export default function SecureCheckoutModal({
  plan,
  organization,
  user,
  idempotencyKey,
  onClose,
  onSuccess,
  onViewReceipt,
}) {
  const [stage, setStage] = useState('creating'); // 'creating' | 'form' | 'processing' | 'success'
  const [orderData, setOrderData] = useState(null);
  const [orderError, setOrderError] = useState('');
  const [activeTab, setActiveTab] = useState('upi'); // 'upi' | 'card' | 'netbanking'

  // UPI Direct QR + UTR state
  const [selectedUpiApp, setSelectedUpiApp] = useState('GPay');
  const [utrNumber, setUtrNumber] = useState('');
  const [copiedUpi, setCopiedUpi] = useState(false);

  // Card state
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [cardHolder, setCardHolder] = useState(user?.name || '');

  // NetBanking state
  const [selectedBank, setSelectedBank] = useState('HDFC Bank');

  // Result state
  const [verifiedResult, setVerifiedResult] = useState(null);

  useEffect(() => {
    if (!plan) return undefined;
    let active = true;
    setStage('creating');
    setOrderError('');
    setVerifiedResult(null);
    setUtrNumber('');

    (async () => {
      try {
        const order = await api.createBillingOrder({
          plan: plan.id,
          idempotencyKey,
        });
        if (active) {
          setOrderData(order);
          setStage('form');
        }
      } catch (err) {
        if (active) {
          setOrderError(err.message || 'Unable to initialize payment gateway order');
          setStage('form');
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [plan, idempotencyKey]);

  const merchantUpiId = orderData?.merchantUpiId || 'YOUR_UPI_ID_HERE';
  const merchantName = orderData?.merchantName || 'PayPulse';
  const totalAmount = Number(orderData?.totalAmount ?? plan?.price ?? 0);

  const effectiveUpiUri = useMemo(() => {
    if (orderData?.upiUri) return orderData.upiUri;
    const tn = orderData?.orderId || 'PAYPULSE';
    return `upi://pay?pa=${encodeURIComponent(merchantUpiId)}&pn=${encodeURIComponent(
      merchantName
    )}&am=${totalAmount}&cu=INR&tn=${encodeURIComponent(tn)}`;
  }, [orderData?.upiUri, orderData?.orderId, merchantUpiId, merchantName, totalAmount]);

  if (!plan) return null;

  const subtotal = Number(orderData?.subtotal ?? plan.subtotal).toFixed(2);
  const gstAmount = Number(orderData?.gstAmount ?? plan.taxAmount).toFixed(2);
  const currentPlanId = organization?.plan || 'FREE';

  const handleCopyUpi = async () => {
    try {
      await navigator.clipboard.writeText(merchantUpiId);
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleFillTestCard = () => {
    setCardNumber('4242 4242 4242 4242');
    setCardExpiry('12/28');
    setCardCvv('424');
    setCardHolder((user?.name || 'JOHN DOE').toUpperCase());
    setOrderError('');
  };

  const submitPaymentVerification = async ({
    method,
    details,
    utr = null,
    isDemoSimulation = false,
  }) => {
    if (!orderData?.orderId) {
      setOrderError('Payment order is not initialized yet. Please close and retry.');
      return;
    }
    setOrderError('');
    setStage('processing');

    const minDelay = new Promise((resolve) => setTimeout(resolve, 1500));
    const paymentId = utr
      ? `pay_utr_${utr}`
      : `pay_demo_${Date.now().toString(36)}_${Math.random()
          .toString(36)
          .slice(2, 7)}`;

    try {
      const [res] = await Promise.all([
        api.verifyPayment({
          orderId: orderData.orderId,
          paymentId,
          signature: null,
          utrNumber: utr,
          isDemoSimulation,
          paymentMethod: method,
          paymentDetails: details,
          idempotencyKey,
        }),
        minDelay,
      ]);
      setVerifiedResult(res);
      setStage('success');
      if (onSuccess) onSuccess(res);
    } catch (err) {
      await minDelay;
      setOrderError(err.message || 'Payment verification failed');
      setStage('form');
    }
  };

  const handleVerifyUtrSubmit = (e) => {
    e.preventDefault();
    const cleanUtr = utrNumber.replace(/\D/g, '');
    if (cleanUtr.length !== 12) {
      setOrderError(
        'Enter the exact 12-digit UPI UTR / Reference Number from your GPay, PhonePe, or Paytm receipt.'
      );
      return;
    }
    submitPaymentVerification({
      method: 'UPI',
      details: `${selectedUpiApp} · UTR ${cleanUtr}`,
      utr: cleanUtr,
      isDemoSimulation: false,
    });
  };

  const handleDemoInstantUpi = () => {
    submitPaymentVerification({
      method: 'UPI',
      details: `${selectedUpiApp} · Demo Instant Pay`,
      utr: null,
      isDemoSimulation: true,
    });
  };

  const handleCardPay = (e) => {
    e.preventDefault();
    const digits = cardNumber.replace(/\D/g, '');
    if (digits.length < 12) {
      setOrderError('Enter a valid 16-digit card number or click "Fill Test Card".');
      return;
    }
    if (!/^\d{2}\/\d{2}$/.test(cardExpiry.trim())) {
      setOrderError('Enter expiry in MM/YY format (example: 12/28).');
      return;
    }
    if (cardCvv.replace(/\D/g, '').length < 3) {
      setOrderError('Enter a valid 3-digit CVV.');
      return;
    }
    if (!cardHolder.trim()) {
      setOrderError('Enter cardholder name.');
      return;
    }
    const last4 = digits.slice(-4);
    submitPaymentVerification({
      method: 'Card',
      details: `•••• ${last4}`,
      utr: null,
      isDemoSimulation: true,
    });
  };

  const handleNetBankingPay = () => {
    submitPaymentVerification({
      method: 'NetBanking',
      details: selectedBank,
      utr: null,
      isDemoSimulation: true,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#1A1024] shadow-2xl overflow-hidden my-auto">
        <div className="grid grid-cols-1 md:grid-cols-12">
          {/* Left Order Summary Panel */}
          <div className="md:col-span-5 bg-slate-900 dark:bg-[#120B18] text-white p-6 flex flex-col justify-between space-y-6 border-b md:border-b-0 md:border-r border-white/10">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-[#D9F94C] flex items-center justify-center">
                    <Sparkles className="w-4 h-4 text-[#120B18]" />
                  </div>
                  <div>
                    <p className="text-xs font-extrabold tracking-wide text-[#D9F94C]">
                      PAYPULSE PAY
                    </p>
                    <p className="text-[10px] text-slate-400">
                      Secure Gateway Checkout
                    </p>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  {orderData?.gatewayMode === 'RAZORPAY' ? 'Razorpay' : 'Direct UPI'}
                </span>
              </div>

              <div className="p-3.5 rounded-xl bg-white/5 border border-white/10 space-y-1.5">
                <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                  <Building2 className="w-3.5 h-3.5 text-[#D9F94C]" />
                  <span className="truncate">
                    {organization?.companyName || 'Workspace'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-white">{plan.title}</span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#D9F94C] text-[#120B18]">
                    Monthly
                  </span>
                </div>
                <p className="text-[11px] text-slate-400">
                  Upgrade: {currentPlanId} → {plan.name} (
                  {plan.memberLimit < 0 ? 'Unlimited' : plan.memberLimit} seats)
                </p>
              </div>

              <div className="space-y-2 pt-2 text-xs">
                <div className="flex items-center justify-between text-slate-300">
                  <span>Subtotal</span>
                  <span className="font-mono">₹{subtotal}</span>
                </div>
                <div className="flex items-center justify-between text-slate-300">
                  <span>GST (18%)</span>
                  <span className="font-mono">₹{gstAmount}</span>
                </div>
                <div className="pt-2 border-t border-white/15 flex items-baseline justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
                    Total Payable
                  </span>
                  <span className="text-2xl font-extrabold text-[#D9F94C] font-mono">
                    ₹{totalAmount.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-2 pt-3 border-t border-white/10">
              {orderData?.orderId && (
                <p className="text-[10px] font-mono text-slate-400 truncate">
                  Order: {orderData.orderId}
                </p>
              )}
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-400">
                <Lock className="w-3.5 h-3.5" />
                256-bit SSL Encrypted Checkout
              </div>
            </div>
          </div>

          {/* Right Payment Methods & Checkout Stages */}
          <div className="md:col-span-7 p-6 flex flex-col justify-between">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-white/10">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {stage === 'success'
                  ? 'Payment Confirmed'
                  : stage === 'processing'
                  ? 'Authorizing Payment'
                  : 'Select Payment Method'}
              </h3>
              <button
                type="button"
                onClick={onClose}
                disabled={stage === 'processing'}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 disabled:opacity-40"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {stage === 'creating' && (
              <div className="py-16 text-center space-y-3">
                <Loader2 className="w-8 h-8 animate-spin text-emerald-500 dark:text-[#D9F94C] mx-auto" />
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                  Initializing Secure Order...
                </p>
                <p className="text-xs text-slate-400">
                  Preparing 18% GST tax calculation &amp; NPCI UPI QR
                </p>
              </div>
            )}

            {stage === 'processing' && (
              <div className="py-16 text-center space-y-4">
                <div className="w-16 h-16 rounded-full bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center mx-auto">
                  <Loader2 className="w-8 h-8 animate-spin text-emerald-500 dark:text-[#D9F94C]" />
                </div>
                <div className="space-y-1">
                  <p className="text-base font-bold text-slate-900 dark:text-white">
                    Connecting to Bank / Verifying Payment...
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Do not refresh or close this window. Authorizing ₹
                    {totalAmount.toLocaleString('en-IN')}.
                  </p>
                </div>
              </div>
            )}

            {stage === 'success' && verifiedResult && (
              <div className="py-8 text-center space-y-5">
                <div className="w-16 h-16 rounded-full bg-emerald-500/20 border-2 border-emerald-500 flex items-center justify-center mx-auto animate-bounce">
                  <CheckCircle2 className="w-9 h-9 text-emerald-500" />
                </div>

                <div className="space-y-1.5">
                  <h4 className="text-lg font-extrabold text-slate-900 dark:text-white">
                    Payment Successful
                  </h4>
                  <p className="text-xs font-mono text-emerald-600 dark:text-[#D9F94C] font-bold">
                    Transaction ID: {verifiedResult.invoice?.paymentId}
                  </p>
                  {verifiedResult.invoice?.utrNumber && (
                    <p className="text-xs font-mono text-slate-600 dark:text-slate-300">
                      UPI UTR: {verifiedResult.invoice.utrNumber}
                    </p>
                  )}
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Workspace upgraded to{' '}
                    <strong className="text-slate-800 dark:text-white">
                      {verifiedResult.organization?.plan}
                    </strong>{' '}
                    · Invoice {verifiedResult.invoice?.invoiceNumber}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      if (onViewReceipt && verifiedResult.invoice) {
                        onViewReceipt(verifiedResult.invoice);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 dark:border-white/15 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-amber-500/50"
                  >
                    <FileText className="w-3.5 h-3.5 text-amber-600 dark:text-[#D9F94C]" />
                    View GST Receipt
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#D9F94C] hover:bg-[#e7ff75] text-[#120B18] text-xs font-bold"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Done
                  </button>
                </div>
              </div>
            )}

            {stage === 'form' && (
              <div className="pt-4 space-y-4">
                {orderError && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs font-medium">
                    {orderError}
                  </div>
                )}

                {/* Method Tabs */}
                <div className="grid grid-cols-3 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-[#120B18] border border-slate-200 dark:border-white/10">
                  {[
                    { id: 'upi', label: 'UPI / QR', icon: QrCode },
                    { id: 'card', label: 'Card', icon: CreditCard },
                    { id: 'netbanking', label: 'NetBanking', icon: Landmark },
                  ].map((tab) => {
                    const IconComp = tab.icon;
                    const active = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          setActiveTab(tab.id);
                          setOrderError('');
                        }}
                        className={`py-2 px-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                          active
                            ? 'bg-white dark:bg-[#1A1024] text-emerald-700 dark:text-[#D9F94C] shadow-sm border border-emerald-500/30 dark:border-[#D9F94C]/30'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        <IconComp className="w-3.5 h-3.5" />
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                {/* Tab 1: Scannable NPCI UPI QR + 12-Digit UTR Verification */}
                {activeTab === 'upi' && (
                  <form onSubmit={handleVerifyUtrSubmit} className="space-y-3.5">
                    <div className="flex flex-col sm:flex-row items-center gap-4 p-3.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#120B18]">
                      <div className="p-2.5 rounded-xl bg-white border border-slate-200 shadow-sm shrink-0">
                        <QRCodeSVG
                          value={effectiveUpiUri}
                          size={128}
                          bgColor="#ffffff"
                          fgColor="#120B18"
                          level="M"
                          includeMargin={false}
                        />
                      </div>

                      <div className="space-y-2 text-center sm:text-left min-w-0 flex-1">
                        <p className="text-xs font-bold text-slate-900 dark:text-white flex items-center justify-center sm:justify-start gap-1.5">
                          <Smartphone className="w-3.5 h-3.5 text-emerald-500" />
                          Scan QR with GPay, PhonePe, or Paytm
                        </p>

                        <div className="flex flex-wrap items-center justify-center sm:justify-start gap-1.5">
                          {UPI_APPS.map((app) => (
                            <button
                              key={app.id}
                              type="button"
                              onClick={() => setSelectedUpiApp(app.id)}
                              className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold border transition-all ${
                                selectedUpiApp === app.id
                                  ? 'ring-2 ring-[#D9F94C] ' + app.pillClass
                                  : app.pillClass
                              }`}
                            >
                              {app.id}
                            </button>
                          ))}
                        </div>

                        <div className="pt-0.5 space-y-1">
                          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-[#1A1024] border border-slate-200 dark:border-white/15 text-[11px] font-mono text-slate-800 dark:text-[#D9F94C] max-w-full">
                            <span className="truncate">
                              Paying to: <strong>{merchantUpiId}</strong>
                            </span>
                            <button
                              type="button"
                              onClick={handleCopyUpi}
                              title="Copy UPI ID"
                              className="text-slate-400 hover:text-emerald-500 shrink-0"
                            >
                              {copiedUpi ? (
                                <Check className="w-3.5 h-3.5 text-emerald-500" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>

                          <div>
                            <a
                              href={effectiveUpiUri}
                              className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline"
                            >
                              <ExternalLink className="w-3 h-3" />
                              Open UPI App on Mobile (₹{totalAmount.toLocaleString('en-IN')})
                            </a>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                        12-Digit UPI UTR / Reference Number
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={12}
                        value={utrNumber}
                        onChange={(e) => {
                          setUtrNumber(e.target.value.replace(/\D/g, '').slice(0, 12));
                          if (orderError) setOrderError('');
                        }}
                        placeholder="Enter 12-digit UTR after paying (e.g. 432910582714)"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-sm font-mono tracking-wider text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#D9F94C]/40"
                      />
                    </div>

                    <div className="space-y-2">
                      <button
                        type="submit"
                        className="w-full py-2.5 px-4 rounded-xl bg-[#D9F94C] hover:bg-[#e7ff75] text-[#120B18] font-bold text-sm shadow-lg shadow-[#D9F94C]/20 flex items-center justify-center gap-2 transition-colors"
                      >
                        <ShieldCheck className="w-4 h-4" />
                        Verify UTR &amp; Activate Plan
                      </button>

                      <button
                        type="button"
                        onClick={handleDemoInstantUpi}
                        className="w-full py-2 px-4 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] hover:border-emerald-500/40 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors"
                      >
                        Demo Instant Pay (Skip Scan) — ₹{totalAmount.toLocaleString('en-IN')}
                      </button>
                    </div>
                  </form>
                )}

                {/* Tab 2: Credit / Debit Card */}
                {activeTab === 'card' && (
                  <form onSubmit={handleCardPay} className="space-y-3.5">
                    <div className="rounded-xl p-4 bg-gradient-to-br from-[#1A1024] via-[#261638] to-emerald-950 text-white border border-white/15 shadow-inner space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-mono uppercase tracking-widest text-[#D9F94C]">
                          PayPulse Corporate Card
                        </span>
                        <span className="text-xs font-extrabold italic text-white/90">
                          VISA
                        </span>
                      </div>
                      <p className="font-mono text-base tracking-widest">
                        {cardNumber || '4242 •••• •••• 4242'}
                      </p>
                      <div className="flex items-center justify-between text-[11px] text-slate-300">
                        <span className="uppercase truncate max-w-[180px]">
                          {cardHolder || 'CARDHOLDER NAME'}
                        </span>
                        <span className="font-mono">{cardExpiry || 'MM/YY'}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Card Details
                      </span>
                      <button
                        type="button"
                        onClick={handleFillTestCard}
                        className="text-[11px] font-bold text-emerald-600 dark:text-[#D9F94C] hover:underline"
                      >
                        Fill Test Card
                      </button>
                    </div>

                    <input
                      type="text"
                      inputMode="numeric"
                      value={cardNumber}
                      onChange={(e) =>
                        setCardNumber(formatCardDisplay(e.target.value))
                      }
                      placeholder="4242 4242 4242 4242"
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-sm font-mono text-slate-900 dark:text-white"
                    />

                    <div className="grid grid-cols-2 gap-3">
                      <input
                        type="text"
                        maxLength={5}
                        value={cardExpiry}
                        onChange={(e) => {
                          let v = e.target.value.replace(/[^\d/]/g, '');
                          if (v.length === 2 && !v.includes('/') && cardExpiry.length === 1) {
                            v = `${v}/`;
                          }
                          setCardExpiry(v);
                        }}
                        placeholder="MM/YY (12/28)"
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-sm font-mono text-slate-900 dark:text-white"
                      />
                      <input
                        type="password"
                        maxLength={4}
                        value={cardCvv}
                        onChange={(e) =>
                          setCardCvv(e.target.value.replace(/\D/g, '').slice(0, 4))
                        }
                        placeholder="CVV"
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-sm font-mono text-slate-900 dark:text-white"
                      />
                    </div>

                    <input
                      type="text"
                      value={cardHolder}
                      onChange={(e) => setCardHolder(e.target.value)}
                      placeholder="Cardholder Name"
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] text-sm text-slate-900 dark:text-white"
                    />

                    <button
                      type="submit"
                      className="w-full py-2.5 px-4 rounded-xl bg-[#D9F94C] hover:bg-[#e7ff75] text-[#120B18] font-bold text-sm shadow-lg shadow-[#D9F94C]/20 flex items-center justify-center gap-2 transition-colors"
                    >
                      <CreditCard className="w-4 h-4" />
                      Pay ₹{totalAmount.toLocaleString('en-IN')} Securely
                    </button>
                  </form>
                )}

                {/* Tab 3: NetBanking */}
                {activeTab === 'netbanking' && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-2.5">
                      {BANKS.map((bank) => {
                        const active = selectedBank === bank.id;
                        return (
                          <button
                            key={bank.id}
                            type="button"
                            onClick={() => setSelectedBank(bank.id)}
                            className={`p-3 rounded-xl border text-left flex items-center gap-2.5 transition-all ${
                              active
                                ? 'border-emerald-500 dark:border-[#D9F94C] bg-emerald-500/10 dark:bg-[#D9F94C]/10'
                                : 'border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#120B18] hover:border-slate-300'
                            }`}
                          >
                            <span
                              className={`w-8 h-8 rounded-lg bg-gradient-to-br ${bank.color} text-white text-[10px] font-extrabold flex items-center justify-center shrink-0`}
                            >
                              {bank.code}
                            </span>
                            <span className="text-xs font-bold text-slate-800 dark:text-white">
                              {bank.id}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={handleNetBankingPay}
                      className="w-full py-2.5 px-4 rounded-xl bg-[#D9F94C] hover:bg-[#e7ff75] text-[#120B18] font-bold text-sm shadow-lg shadow-[#D9F94C]/20 flex items-center justify-center gap-2 transition-colors"
                    >
                      <Landmark className="w-4 h-4" />
                      Pay via {selectedBank} — ₹{totalAmount.toLocaleString('en-IN')}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
