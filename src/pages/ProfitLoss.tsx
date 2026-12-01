import React, { useMemo, useState } from 'react';
import { Download, Edit2, Plus, Trash2 } from 'lucide-react';
import { useBusinessData } from '../context/BusinessDataContext';
import {
  createAccountingAdjustment,
  deleteAccountingAdjustment,
  updateAccountingAdjustment,
} from '../services/dataStore';
import type { AccountingAdjustment } from '../types/models';
import { calculateProfitLoss } from '../utils/accountingEngine';
import {
  formatDisplayDate,
  formatINR,
  formatPercent,
  getTodayIST,
  round2,
} from '../utils/formatters';
import { exportTableToPDF, exportToExcel } from '../utils/exportUtils';
import { Modal } from '../components/common/Modal';
import { ConfirmDialog } from '../components/common/ConfirmDialog';

export function ProfitLoss() {
  const {
    dataCtx,
    firms,
    sellerAccounts,
    products,
    filteredOrders,
    filteredReturns,
    filteredExpenses,
    filteredSettlements,
    filteredAdjustments,
    firmMap,
    sellerAccountMap,
    dateRange,
    refreshData,
  } = useBusinessData();

  const [adjModalOpen, setAdjModalOpen] = useState(false);
  const [editingAdj, setEditingAdj] = useState<AccountingAdjustment | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AccountingAdjustment | null>(null);
  const [saving, setSaving] = useState(false);

  const [adjForm, setAdjForm] = useState({
    date: getTodayIST(),
    firmId: firms[0]?.id || '',
    sellerAccountId: '',
    type: 'Addition' as 'Addition' | 'Deduction',
    category: 'Claim Reimbursement',
    amount: '',
    reason: '',
    notes: '',
  });

  const pnl = useMemo(
    () =>
      calculateProfitLoss({
        orders: filteredOrders,
        returns: filteredReturns,
        expenses: filteredExpenses,
        settlements: filteredSettlements,
        adjustments: filteredAdjustments,
        products,
      }),
    [
      filteredOrders,
      filteredReturns,
      filteredExpenses,
      filteredSettlements,
      filteredAdjustments,
      products,
    ]
  );

  const firmBreakdown = useMemo(() => {
    return firms.map((firm) => {
      const fPnl = calculateProfitLoss({
        orders: filteredOrders.filter((o) => o.firmId === firm.id),
        returns: filteredReturns.filter((r) => r.firmId === firm.id),
        expenses: filteredExpenses.filter((e) => e.firmId === firm.id),
        settlements: filteredSettlements.filter((s) => s.firmId === firm.id),
        adjustments: filteredAdjustments.filter((a) => a.firmId === firm.id),
        products,
      });
      return { firm, pnl: fPnl };
    });
  }, [
    firms,
    filteredOrders,
    filteredReturns,
    filteredExpenses,
    filteredSettlements,
    filteredAdjustments,
    products,
  ]);

  const openAddAdj = () => {
    setEditingAdj(null);
    setAdjForm({
      date: getTodayIST(),
      firmId: firms[0]?.id || '',
      sellerAccountId: '',
      type: 'Addition',
      category: 'Claim Reimbursement',
      amount: '',
      reason: '',
      notes: '',
    });
    setAdjModalOpen(true);
  };

  const openEditAdj = (a: AccountingAdjustment) => {
    setEditingAdj(a);
    setAdjForm({
      date: a.date,
      firmId: a.firmId,
      sellerAccountId: a.sellerAccountId || '',
      type: a.type,
      category: a.category,
      amount: String(a.amount),
      reason: a.reason,
      notes: a.notes || '',
    });
    setAdjModalOpen(true);
  };

  const handleSaveAdj = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjForm.firmId || !adjForm.reason.trim() || Number(adjForm.amount) <= 0) return;
    setSaving(true);
    try {
      const payload = {
        date: adjForm.date,
        firmId: adjForm.firmId,
        sellerAccountId: adjForm.sellerAccountId,
        type: adjForm.type,
        category: adjForm.category.trim() || 'Adjustment',
        amount: round2(Number(adjForm.amount)),
        reason: adjForm.reason.trim(),
        notes: adjForm.notes.trim(),
      };
      if (editingAdj) {
        await updateAccountingAdjustment(dataCtx, editingAdj.id, payload);
      } else {
        await createAccountingAdjustment(dataCtx, payload);
      }
      await refreshData();
      setAdjModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAdj = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await deleteAccountingAdjustment(dataCtx, deleteTarget.id);
      await refreshData();
      setDeleteTarget(null);
    } finally {
      setSaving(false);
    }
  };

  const statementLines: Array<{
    label: string;
    formula?: string;
    amount: number;
    kind: 'normal' | 'deduction' | 'subtotal' | 'total';
  }> = [
    { label: 'Gross Sales (Excluding Cancelled Orders)', amount: pnl.grossSales, kind: 'normal' },
    { label: 'Less: Sales Returns & Refunds', amount: -pnl.salesRefunds, kind: 'deduction' },
    {
      label: 'Net Sales',
      formula: 'Gross Sales − Sales Refunds',
      amount: pnl.netSales,
      kind: 'subtotal',
    },
    { label: 'Less: Gross Product Cost of Goods Sold (COGS)', amount: -pnl.grossCogs, kind: 'deduction' },
    {
      label: 'Add: Restocked Returned Inventory Recovery',
      formula: 'Returned sellable units restored to stock',
      amount: pnl.restockedInventoryRecovery,
      kind: 'normal',
    },
    {
      label: 'Gross Profit',
      formula: 'Net Sales − Net COGS',
      amount: pnl.grossProfit,
      kind: 'subtotal',
    },
    { label: 'Less: Marketplace Commission', amount: -pnl.marketplaceCommission, kind: 'deduction' },
    { label: 'Less: Order Shipping Charges', amount: -pnl.shippingCharges, kind: 'deduction' },
    { label: 'Less: Other Platform Fees', amount: -pnl.otherPlatformCharges, kind: 'deduction' },
    { label: 'Less: Return / RTO Shipping Charges', amount: -pnl.returnShippingCharges, kind: 'deduction' },
    { label: 'Less: Advertising Expenses', amount: -pnl.advertisingExpenses, kind: 'deduction' },
    {
      label: 'Less: Operating Expenses (Packaging, Salary, Rent, Electricity, Internet, Office)',
      amount: -pnl.operatingExpenses,
      kind: 'deduction',
    },
    {
      label: 'Operating Profit',
      formula: 'Gross Profit − Marketplace Charges − Advertising − Operating Expenses',
      amount: pnl.operatingProfit,
      kind: 'subtotal',
    },
    { label: 'Less: Other Applicable Expenses', amount: -pnl.otherExpenses, kind: 'deduction' },
    {
      label: 'Less: Damaged Returned Product Loss',
      formula: 'Tracked separately from restocked inventory',
      amount: -pnl.damagedProductLoss,
      kind: 'deduction',
    },
    {
      label: 'Add / Less: Traceable Accounting Adjustments (Net)',
      formula: `+${formatINR(pnl.adjustmentAdditions, false)} / −${formatINR(pnl.adjustmentDeductions, false)}`,
      amount: pnl.netAdjustments,
      kind: 'normal',
    },
    {
      label: 'Final Net Profit / Loss',
      formula: `Profit Margin: ${formatPercent(pnl.profitMarginPct)}`,
      amount: pnl.finalNetProfit,
      kind: 'total',
    },
  ];

  const handleExportPDF = () => {
    exportTableToPDF({
      filename: `profit_loss_${getTodayIST()}.pdf`,
      title: 'Profit & Loss Accounting Statement',
      subtitle: `Period: ${
        dateRange.preset === 'all'
          ? 'All Time'
          : `${formatDisplayDate(dateRange.startDate)} to ${formatDisplayDate(dateRange.endDate)}`
      } (IST)`,
      columns: ['Line Item', 'Formula / Note', 'Amount (INR)'],
      rows: statementLines.map((l) => [l.label, l.formula || '', formatINR(l.amount)]),
      orientation: 'portrait',
    });
  };

  const handleExportExcel = () => {
    exportToExcel(
      `profit_loss_${getTodayIST()}.xlsx`,
      'Profit_Loss',
      statementLines.map((l) => ({
        'Line Item': l.label,
        'Formula / Note': l.formula || '',
        'Amount (INR)': l.amount,
      }))
    );
  };

  return (
    <div className="space-y-6">
      {/* Top KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Net Sales</p>
          <p className="mt-1.5 text-lg font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
            {formatINR(pnl.netSales, false)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Gross Profit</p>
          <p className="mt-1.5 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {formatINR(pnl.grossProfit, false)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Operating Profit</p>
          <p className="mt-1.5 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {formatINR(pnl.operatingProfit, false)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Final Net Profit / Loss</p>
          <p
            className={`mt-1.5 text-lg font-bold font-mono tabular-nums ${
              pnl.finalNetProfit >= 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-red-600 dark:text-red-400'
            }`}
          >
            {formatINR(pnl.finalNetProfit, false)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Profit Margin</p>
          <p
            className={`mt-1.5 text-lg font-bold font-mono tabular-nums ${
              pnl.profitMarginPct >= 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-red-600 dark:text-red-400'
            }`}
          >
            {formatPercent(pnl.profitMarginPct)}
          </p>
        </div>
      </div>

      {/* Main Statement Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Transparent Profit & Loss Statement
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Inventory purchase expenses ({formatINR(pnl.productPurchaseOutlayExcluded)}) are
              excluded to avoid double-counting with order COGS.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Download className="w-3.5 h-3.5" /> Excel
            </button>
            <button
              type="button"
              onClick={handleExportPDF}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 rounded-lg"
            >
              <Download className="w-3.5 h-3.5" /> PDF
            </button>
          </div>
        </div>

        <table className="w-full text-left text-xs">
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {statementLines.map((line, i) => (
              <tr
                key={i}
                className={
                  line.kind === 'total'
                    ? 'bg-slate-900 text-white dark:bg-slate-800'
                    : line.kind === 'subtotal'
                      ? 'bg-slate-50 dark:bg-slate-800/60 font-semibold'
                      : ''
                }
              >
                <td className="px-5 py-3">
                  <div className={line.kind === 'total' ? 'text-sm font-bold' : ''}>{line.label}</div>
                  {line.formula && (
                    <div
                      className={`text-[11px] mt-0.5 ${
                        line.kind === 'total' ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {line.formula}
                    </div>
                  )}
                </td>
                <td
                  className={`px-5 py-3 text-right font-mono tabular-nums whitespace-nowrap ${
                    line.kind === 'total'
                      ? `text-base font-bold ${
                          line.amount >= 0 ? 'text-emerald-400' : 'text-red-400'
                        }`
                      : line.kind === 'deduction' && line.amount < 0
                        ? 'text-red-600 dark:text-red-400'
                        : line.amount >= 0
                          ? 'text-slate-900 dark:text-white'
                          : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {formatINR(line.amount)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Firm-wise P&L Summary */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Firm-wise P&L Summary</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
              <tr>
                <th className="px-4 py-3 font-semibold">Firm</th>
                <th className="px-4 py-3 font-semibold text-right">Net Sales</th>
                <th className="px-4 py-3 font-semibold text-right">Net COGS</th>
                <th className="px-4 py-3 font-semibold text-right">Marketplace Fees</th>
                <th className="px-4 py-3 font-semibold text-right">Expenses</th>
                <th className="px-4 py-3 font-semibold text-right">Net Profit</th>
                <th className="px-4 py-3 font-semibold text-right">Margin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {firmBreakdown.map(({ firm, pnl: fp }) => (
                <tr key={firm.id}>
                  <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">{firm.name}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{formatINR(fp.netSales)}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{formatINR(fp.netCogs)}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {formatINR(fp.totalMarketplaceCharges)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {formatINR(fp.advertisingExpenses + fp.operatingExpenses + fp.otherExpenses)}
                  </td>
                  <td
                    className={`px-4 py-3 text-right font-mono font-semibold tabular-nums ${
                      fp.finalNetProfit >= 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {formatINR(fp.finalNetProfit)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {formatPercent(fp.profitMarginPct)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Traceable Accounting Adjustments */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Editable & Traceable Accounting Adjustments
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Record SAFE-T / SPF claims, supplier credit notes, or manual accounting corrections
            </p>
          </div>
          <button
            type="button"
            onClick={openAddAdj}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" /> Add Adjustment
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
              <tr>
                <th className="px-4 py-3 font-semibold">Date</th>
                <th className="px-4 py-3 font-semibold">Firm / Account</th>
                <th className="px-4 py-3 font-semibold">Type & Category</th>
                <th className="px-4 py-3 font-semibold">Reason & Notes</th>
                <th className="px-4 py-3 font-semibold text-right">Amount</th>
                <th className="px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredAdjustments.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-slate-500">
                    No accounting adjustments in this period.
                  </td>
                </tr>
              ) : (
                filteredAdjustments.map((a) => (
                  <tr key={a.id}>
                    <td className="px-4 py-3 font-mono tabular-nums whitespace-nowrap">
                      {formatDisplayDate(a.date)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900 dark:text-white">
                        {firmMap.get(a.firmId)?.name || 'Firm'}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {a.sellerAccountId
                          ? sellerAccountMap.get(a.sellerAccountId)?.accountName
                          : 'Firm-level'}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={
                          a.type === 'Addition'
                            ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                            : 'text-red-600 dark:text-red-400 font-semibold'
                        }
                      >
                        {a.type}
                      </span>{' '}
                      · {a.category}
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-slate-900 dark:text-white">{a.reason}</div>
                      {a.notes && <div className="text-[11px] text-slate-500">{a.notes}</div>}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono font-semibold tabular-nums ${
                        a.type === 'Addition'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {a.type === 'Addition' ? '+' : '−'}
                      {formatINR(a.amount)}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEditAdj(a)}
                        className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(a)}
                        className="p-1.5 text-slate-500 hover:text-red-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Adjustment Modal */}
      <Modal
        open={adjModalOpen}
        title={editingAdj ? 'Edit Accounting Adjustment' : 'Add Accounting Adjustment'}
        onClose={() => setAdjModalOpen(false)}
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleSaveAdj} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Date *
              </label>
              <input
                type="date"
                required
                value={adjForm.date}
                onChange={(e) => setAdjForm({ ...adjForm, date: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Type *
              </label>
              <select
                value={adjForm.type}
                onChange={(e) =>
                  setAdjForm({ ...adjForm, type: e.target.value as 'Addition' | 'Deduction' })
                }
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                <option value="Addition">Addition (+ Profit / Claim Reimbursement)</option>
                <option value="Deduction">Deduction (− Penalty / Write-off)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Firm *
              </label>
              <select
                required
                value={adjForm.firmId}
                onChange={(e) =>
                  setAdjForm({ ...adjForm, firmId: e.target.value, sellerAccountId: '' })
                }
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                {firms.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Seller Account (Optional)
              </label>
              <select
                value={adjForm.sellerAccountId}
                onChange={(e) => setAdjForm({ ...adjForm, sellerAccountId: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                <option value="">Firm-level</option>
                {sellerAccounts
                  .filter((a) => a.firmId === adjForm.firmId)
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.accountName}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Category
              </label>
              <input
                type="text"
                value={adjForm.category}
                onChange={(e) => setAdjForm({ ...adjForm, category: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Amount (₹) *
              </label>
              <input
                type="number"
                min="0.01"
                step="0.01"
                required
                value={adjForm.amount}
                onChange={(e) => setAdjForm({ ...adjForm, amount: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Reason *
            </label>
            <input
              type="text"
              required
              value={adjForm.reason}
              onChange={(e) => setAdjForm({ ...adjForm, reason: e.target.value })}
              placeholder="e.g. Amazon SAFE-T reimbursement approved"
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Audit Notes
            </label>
            <input
              type="text"
              value={adjForm.notes}
              onChange={(e) => setAdjForm({ ...adjForm, notes: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAdjModalOpen(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
            >
              {saving ? 'Saving...' : 'Save Adjustment'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Accounting Adjustment"
        message={`Delete adjustment "${deleteTarget?.reason}" (${formatINR(deleteTarget?.amount || 0)})?`}
        loading={saving}
        onConfirm={() => void handleDeleteAdj()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
