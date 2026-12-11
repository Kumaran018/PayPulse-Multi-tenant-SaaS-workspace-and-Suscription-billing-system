import React from 'react';
import { CheckCircle2, Download, Printer, X, Zap } from 'lucide-react';

export default function ReceiptModal({ invoice, organization, onClose }) {
  if (!invoice) return null;

  const formattedDate = new Date(invoice.createdAt).toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const subtotal = Number(invoice.subtotal ?? 846.61).toFixed(2);
  const taxRate = invoice.taxRate ?? 18;
  const taxAmount = Number(invoice.taxAmount ?? 152.39).toFixed(2);
  const totalAmount = Number(invoice.amount ?? 999).toFixed(2);
  const paymentMethodLabel = invoice.paymentMethod
    ? `${invoice.paymentMethod}${invoice.paymentDetails ? ` · ${invoice.paymentDetails}` : ''}`
    : 'Online Subscription';
  const transactionId = invoice.paymentId || 'Instant Settlement';
  const utrRef = invoice.utrNumber ? ` · UTR ${invoice.utrNumber}` : '';

  const handlePrint = () => {
    window.print();
  };

  const handleDownload = () => {
    const company = invoice.companyName || organization?.companyName || 'Workspace';
    const receiptHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>PayPulse Tax Invoice ${invoice.invoiceNumber}</title>
  <style>
    body { font-family: Inter, system-ui, sans-serif; color: #0f172a; margin: 40px; }
    .card { max-width: 680px; margin: 0 auto; border: 1px solid #cbd5e1; border-radius: 12px; padding: 32px; }
    .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #e2e8f0; padding-bottom: 20px; }
    .brand { font-size: 22px; font-weight: 800; color: #0f172a; }
    .badge { background: #dcfce7; color: #166534; padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; }
    .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin: 24px 0; font-size: 14px; }
    table { width: 100%; border-collapse: collapse; margin-top: 16px; }
    th, td { text-align: left; padding: 12px 8px; border-bottom: 1px solid #e2e8f0; font-size: 14px; }
    .right { text-align: right; }
    .total { font-size: 18px; font-weight: 800; color: #0f172a; }
  </style>
</head>
<body>
  <div class="card">
    <div class="header">
      <div class="brand">PayPulse Tax Receipt</div>
      <span class="badge">${invoice.status}</span>
    </div>
    <div class="meta">
      <div><strong>Billed To:</strong><br />${company}<br /><small>Org ID: ${invoice.organizationId}</small></div>
      <div class="right"><strong>Invoice #:</strong> ${invoice.invoiceNumber}<br /><strong>Date:</strong> ${formattedDate}<br /><strong>Payment:</strong> ${paymentMethodLabel}<br /><strong>Txn ID:</strong> ${transactionId}${utrRef}</div>
    </div>
    <table>
      <thead>
        <tr><th>Description</th><th>Plan</th><th class="right">Amount (INR)</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>${invoice.description || 'PayPulse PRO Monthly Subscription'}</td>
          <td>${invoice.planName}</td>
          <td class="right">₹${subtotal}</td>
        </tr>
        <tr>
          <td colspan="2" class="right">GST (${taxRate}%)</td>
          <td class="right">₹${taxAmount}</td>
        </tr>
        <tr>
          <td colspan="2" class="right"><strong>Total Paid (Incl. GST)</strong></td>
          <td class="right total">₹${totalAmount}</td>
        </tr>
      </tbody>
    </table>
  </div>
</body>
</html>`;

    const blob = new Blob([receiptHtml], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${invoice.invoiceNumber}.html`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm">
      <div
        id="printable-receipt"
        className="w-full max-w-xl rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#1A1024] shadow-2xl overflow-hidden"
      >
        <div className="px-6 py-5 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#D9F94C] flex items-center justify-center">
              <Zap className="w-4 h-4 text-[#120B18]" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Tax Invoice & Payment Receipt
              </h3>
              <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                {invoice.invoiceNumber}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-400/15 dark:bg-[#D9F94C]/15 text-amber-700 dark:text-[#D9F94C] border border-amber-500/30 dark:border-[#D9F94C]/30">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {invoice.status}
            </span>
            <button
              type="button"
              onClick={onClose}
              className="no-print p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-6 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#120B18] border border-slate-200 dark:border-white/10">
              <p className="text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400 font-semibold">
                Billed Organization
              </p>
              <p className="font-bold text-slate-900 dark:text-white mt-1">
                {invoice.companyName || organization?.companyName}
              </p>
              <p className="text-xs font-mono text-slate-500 mt-0.5 truncate">
                Tenant: {invoice.organizationId}
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#120B18] border border-slate-200 dark:border-white/10">
              <p className="text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400 font-semibold">
                Billing &amp; Transaction
              </p>
              <p className="font-semibold text-slate-900 dark:text-white mt-1">
                {formattedDate}
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                {paymentMethodLabel}
              </p>
              <p className="text-[11px] font-mono text-emerald-600 dark:text-[#D9F94C] mt-0.5 truncate">
                Txn: {transactionId}{utrRef}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-white/10 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-[#120B18] text-xs uppercase text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="text-left px-4 py-3 font-semibold">Line Item</th>
                  <th className="text-left px-4 py-3 font-semibold">Plan</th>
                  <th className="text-right px-4 py-3 font-semibold">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-white/10">
                <tr>
                  <td className="px-4 py-3.5 text-slate-700 dark:text-slate-200">
                    {invoice.description ||
                      'PayPulse PRO Plan — 20 Team Seats & 100 Tasks'}
                  </td>
                  <td className="px-4 py-3.5 font-mono text-xs font-bold text-amber-600 dark:text-[#D9F94C]">
                    {invoice.planName}
                  </td>
                  <td className="px-4 py-3.5 text-right font-semibold text-slate-900 dark:text-white">
                    ₹{subtotal}
                  </td>
                </tr>
                <tr>
                  <td colSpan={2} className="px-4 py-2.5 text-right text-xs text-slate-500 dark:text-slate-400">
                    GST ({taxRate}%)
                  </td>
                  <td className="px-4 py-2.5 text-right text-xs font-semibold text-slate-700 dark:text-slate-300">
                    ₹{taxAmount}
                  </td>
                </tr>
              </tbody>
              <tfoot className="bg-slate-50 dark:bg-[#120B18] border-t border-slate-200 dark:border-white/10">
                <tr>
                  <td
                    colSpan={2}
                    className="px-4 py-3.5 text-right font-bold text-slate-700 dark:text-slate-300"
                  >
                    Total Paid (INR)
                  </td>
                  <td className="px-4 py-3.5 text-right text-lg font-extrabold text-amber-600 dark:text-[#D9F94C]">
                    ₹{totalAmount}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 pt-2 no-print">
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"
            >
              <Download className="w-4 h-4" />
              Download Receipt
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold bg-[#D9F94C] hover:bg-[#e7ff75] text-[#120B18] transition-colors"
            >
              <Printer className="w-4 h-4" />
              Print Receipt
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
