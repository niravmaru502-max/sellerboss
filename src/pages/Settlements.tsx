import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Edit2, Plus, Search, Trash2, Upload } from 'lucide-react';
import { useBusinessData } from '../context/BusinessDataContext';
import {
  createSettlementDuplicateSafe,
  deleteSettlementRecord,
  updateSettlementRecord,
} from '../services/dataStore';
import type { Marketplace, SettlementRecord } from '../types/models';
import {
  computeNetSettlement,
  computeSettlementDifference,
} from '../utils/accountingEngine';
import {
  formatDisplayDate,
  formatINR,
  getTodayIST,
  round2,
} from '../utils/formatters';
import { exportToCSV, exportToExcel } from '../utils/exportUtils';
import { Modal } from '../components/common/Modal';
import { ConfirmDialog } from '../components/common/ConfirmDialog';

export function Settlements() {
  const {
    dataCtx,
    firms,
    sellerAccounts,
    filteredSettlements,
    firmMap,
    sellerAccountMap,
    refreshData,
  } = useBusinessData();

  const [searchQuery, setSearchQuery] = useState('');
  const [reconFilter, setReconFilter] = useState<'ALL' | 'MATCHED' | 'DIFF'>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SettlementRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SettlementRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [form, setForm] = useState({
    settlementDate: getTodayIST(),
    sellerAccountId: sellerAccounts[0]?.id || '',
    settlementId: '',
    grossOrderAmount: '0',
    refunds: '0',
    commission: '0',
    shippingCharges: '0',
    closingFees: '0',
    otherMarketplaceCharges: '0',
    adjustments: '0',
    tdsTcs: '0',
    actualBankCredit: '0',
    paymentReference: '',
    remarks: '',
  });

  const liveNetSettlement = useMemo(
    () =>
      computeNetSettlement({
        grossOrderAmount: Number(form.grossOrderAmount) || 0,
        refunds: Number(form.refunds) || 0,
        commission: Number(form.commission) || 0,
        shippingCharges: Number(form.shippingCharges) || 0,
        closingFees: Number(form.closingFees) || 0,
        otherMarketplaceCharges: Number(form.otherMarketplaceCharges) || 0,
        adjustments: Number(form.adjustments) || 0,
        tdsTcs: Number(form.tdsTcs) || 0,
      }),
    [form]
  );

  const liveDiff = useMemo(
    () => computeSettlementDifference(Number(form.actualBankCredit) || 0, liveNetSettlement),
    [form.actualBankCredit, liveNetSettlement]
  );

  const visibleSettlements = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return filteredSettlements.filter((s) => {
      if (reconFilter === 'MATCHED' && Math.abs(s.difference) >= 1) return false;
      if (reconFilter === 'DIFF' && Math.abs(s.difference) < 1) return false;
      if (!q) return true;
      return (
        s.settlementId.toLowerCase().includes(q) ||
        (s.paymentReference || '').toLowerCase().includes(q) ||
        s.sellerAccountName.toLowerCase().includes(q) ||
        s.firmName.toLowerCase().includes(q)
      );
    });
  }, [filteredSettlements, searchQuery, reconFilter]);

  const summary = useMemo(() => {
    const expected = round2(visibleSettlements.reduce((s, r) => s + r.netSettlement, 0));
    const credited = round2(visibleSettlements.reduce((s, r) => s + r.actualBankCredit, 0));
    const totalFees = round2(
      visibleSettlements.reduce(
        (s, r) =>
          s +
          r.commission +
          r.shippingCharges +
          r.closingFees +
          r.otherMarketplaceCharges +
          r.tdsTcs,
        0
      )
    );
    const diff = round2(credited - expected);
    const mismatchedCount = visibleSettlements.filter((r) => Math.abs(r.difference) >= 1).length;
    return { expected, credited, totalFees, diff, mismatchedCount };
  }, [visibleSettlements]);

  const openAdd = () => {
    setEditing(null);
    setFormError(null);
    setForm({
      settlementDate: getTodayIST(),
      sellerAccountId: sellerAccounts[0]?.id || '',
      settlementId: '',
      grossOrderAmount: '0',
      refunds: '0',
      commission: '0',
      shippingCharges: '0',
      closingFees: '0',
      otherMarketplaceCharges: '0',
      adjustments: '0',
      tdsTcs: '0',
      actualBankCredit: '0',
      paymentReference: '',
      remarks: '',
    });
    setModalOpen(true);
  };

  const openEdit = (s: SettlementRecord) => {
    setEditing(s);
    setFormError(null);
    setForm({
      settlementDate: s.settlementDate,
      sellerAccountId: s.sellerAccountId,
      settlementId: s.settlementId,
      grossOrderAmount: String(s.grossOrderAmount),
      refunds: String(s.refunds),
      commission: String(s.commission),
      shippingCharges: String(s.shippingCharges),
      closingFees: String(s.closingFees),
      otherMarketplaceCharges: String(s.otherMarketplaceCharges),
      adjustments: String(s.adjustments),
      tdsTcs: String(s.tdsTcs),
      actualBankCredit: String(s.actualBankCredit),
      paymentReference: s.paymentReference || '',
      remarks: s.remarks || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const acc = sellerAccountMap.get(form.sellerAccountId);
    if (!acc) {
      setFormError('Select a valid Seller Account.');
      return;
    }
    if (!form.settlementId.trim()) {
      setFormError('Settlement ID is required.');
      return;
    }
    const firm = firmMap.get(acc.firmId);

    const payload = {
      settlementDate: form.settlementDate,
      marketplace: acc.marketplace as Marketplace,
      firmId: acc.firmId,
      firmName: firm?.name || 'Firm',
      sellerAccountId: acc.id,
      sellerAccountName: acc.accountName,
      settlementId: form.settlementId.trim(),
      grossOrderAmount: round2(Number(form.grossOrderAmount) || 0),
      refunds: round2(Number(form.refunds) || 0),
      commission: round2(Number(form.commission) || 0),
      shippingCharges: round2(Number(form.shippingCharges) || 0),
      closingFees: round2(Number(form.closingFees) || 0),
      otherMarketplaceCharges: round2(Number(form.otherMarketplaceCharges) || 0),
      adjustments: round2(Number(form.adjustments) || 0),
      tdsTcs: round2(Number(form.tdsTcs) || 0),
      actualBankCredit: round2(Number(form.actualBankCredit) || 0),
      paymentReference: form.paymentReference.trim(),
      remarks: form.remarks.trim(),
      source: 'manual' as const,
    };

    setSaving(true);
    try {
      if (editing) {
        await updateSettlementRecord(dataCtx, editing.id, payload);
        setFeedback(`Updated settlement ${payload.settlementId}.`);
      } else {
        const res = await createSettlementDuplicateSafe(dataCtx, payload);
        if (res.duplicate) {
          setFormError(
            `Duplicate prevented: Settlement ID "${payload.settlementId}" already exists for ${acc.accountName}.`
          );
          setSaving(false);
          return;
        }
        setFeedback(`Recorded settlement ${payload.settlementId}.`);
      }
      await refreshData();
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save settlement.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await deleteSettlementRecord(dataCtx, deleteTarget.id);
      await refreshData();
      setFeedback(`Deleted settlement ${deleteTarget.settlementId}.`);
      setDeleteTarget(null);
    } finally {
      setSaving(false);
    }
  };

  const exportRows = () =>
    visibleSettlements.map((s) => ({
      Date: formatDisplayDate(s.settlementDate),
      'Settlement ID': s.settlementId,
      Marketplace: s.marketplace,
      Firm: s.firmName,
      'Seller Account': s.sellerAccountName,
      'Gross Order Amount': s.grossOrderAmount,
      Refunds: s.refunds,
      Commission: s.commission,
      'Shipping Charges': s.shippingCharges,
      'Closing Fees': s.closingFees,
      'Other Charges': s.otherMarketplaceCharges,
      Adjustments: s.adjustments,
      'TDS/TCS': s.tdsTcs,
      'Net Settlement': s.netSettlement,
      'Actual Bank Credit': s.actualBankCredit,
      Difference: s.difference,
      'Payment Reference': s.paymentReference || '',
      Remarks: s.remarks || '',
      Source: s.source === 'imported' ? 'Imported' : 'Manual',
    }));

  return (
    <div className="space-y-5">
      {/* Accounting Notice */}
      <div className="px-4 py-3 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
        <strong>Accounting Principle:</strong> Marketplace settlements track bank payouts and
        deductions for cash reconciliation. Settlements are never treated as sales revenue or profit
        in the Profit & Loss statement.
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Expected Net Settlement</p>
          <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {formatINR(summary.expected)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Actual Bank Credit Received</p>
          <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
            {formatINR(summary.credited)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Bank Reconciliation Difference</p>
          <p
            className={`mt-1.5 text-xl font-bold font-mono tabular-nums ${
              Math.abs(summary.diff) < 1
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-red-600 dark:text-red-400'
            }`}
          >
            {formatINR(summary.diff)}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">
            {summary.mismatchedCount} settlement{summary.mismatchedCount === 1 ? '' : 's'} with variance
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Total Settlement Deductions</p>
          <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
            {formatINR(summary.totalFees)}
          </p>
        </div>
      </div>

      {/* Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Settlement ID, UTR/Ref..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>
          <select
            value={reconFilter}
            onChange={(e) => setReconFilter(e.target.value as 'ALL' | 'MATCHED' | 'DIFF')}
            className="px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
          >
            <option value="ALL">All Settlements</option>
            <option value="MATCHED">Reconciled (Zero Diff)</option>
            <option value="DIFF">Variance / Pending Credit</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/import-export"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" /> Import Report
          </Link>
          <button
            type="button"
            onClick={() => exportToCSV(`settlements_${getTodayIST()}.csv`, exportRows())}
            disabled={visibleSettlements.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
          <button
            type="button"
            onClick={() =>
              exportToExcel(`settlements_${getTodayIST()}.xlsx`, 'Settlements', exportRows())
            }
            disabled={visibleSettlements.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" /> Excel
          </button>
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg whitespace-nowrap"
          >
            <Plus className="w-4 h-4" /> Add Settlement
          </button>
        </div>
      </div>

      {feedback && (
        <div className="px-4 py-2.5 rounded-lg bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-900 text-xs text-blue-800 dark:text-blue-200 flex items-center justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} className="underline font-medium">
            Dismiss
          </button>
        </div>
      )}

      {/* Settlements Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
              <tr>
                <th className="px-3 py-3 font-semibold whitespace-nowrap">Date</th>
                <th className="px-3 py-3 font-semibold whitespace-nowrap">Settlement ID</th>
                <th className="px-3 py-3 font-semibold">Firm / Account</th>
                <th className="px-3 py-3 font-semibold text-right">Gross</th>
                <th className="px-3 py-3 font-semibold text-right">Refunds</th>
                <th className="px-3 py-3 font-semibold text-right">Fees + Ship</th>
                <th className="px-3 py-3 font-semibold text-right">TDS/TCS</th>
                <th className="px-3 py-3 font-semibold text-right">Net Expected</th>
                <th className="px-3 py-3 font-semibold text-right">Bank Credit</th>
                <th className="px-3 py-3 font-semibold text-right">Difference</th>
                <th className="px-3 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {visibleSettlements.length === 0 ? (
                <tr>
                  <td colSpan={11} className="px-6 py-12 text-center text-sm text-slate-500">
                    No settlement entries yet. Add manually or import Amazon/Flipkart settlement CSVs.
                  </td>
                </tr>
              ) : (
                visibleSettlements.map((s) => {
                  const totalCharges =
                    s.commission + s.shippingCharges + s.closingFees + s.otherMarketplaceCharges;
                  const isMatched = Math.abs(s.difference) < 1;
                  return (
                    <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-3 py-3 font-mono tabular-nums whitespace-nowrap">
                        {formatDisplayDate(s.settlementDate)}
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-mono font-semibold text-slate-900 dark:text-white">
                          {s.settlementId}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {s.paymentReference || s.marketplace} · {s.source === 'imported' ? 'Imported' : 'Manual'}
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-medium text-slate-800 dark:text-slate-200">
                          {s.sellerAccountName}
                        </div>
                        <div className="text-[11px] text-slate-500">{s.firmName}</div>
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums">
                        {formatINR(s.grossOrderAmount)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-red-600 dark:text-red-400">
                        {formatINR(s.refunds)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400">
                        {formatINR(totalCharges)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums">
                        {formatINR(s.tdsTcs)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums">
                        {formatINR(s.netSettlement)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                        {formatINR(s.actualBankCredit)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums">
                        <span
                          className={
                            isMatched
                              ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                              : 'text-red-600 dark:text-red-400 font-semibold'
                          }
                        >
                          {isMatched ? 'Matched' : formatINR(s.difference)}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEdit(s)}
                          className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white"
                          title="Edit"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(s)}
                          className="p-1.5 text-slate-500 hover:text-red-600"
                          title="Delete"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Settlement Modal */}
      <Modal
        open={modalOpen}
        title={editing ? `Edit Settlement ${editing.settlementId}` : 'Record Marketplace Settlement'}
        subtitle="Net Settlement and Bank Reconciliation Difference calculate automatically"
        onClose={() => setModalOpen(false)}
        maxWidthClass="max-w-3xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          {formError && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Settlement Date *
              </label>
              <input
                type="date"
                required
                value={form.settlementDate}
                onChange={(e) => setForm({ ...form, settlementDate: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Seller Account *
              </label>
              <select
                disabled={Boolean(editing)}
                value={form.sellerAccountId}
                onChange={(e) => setForm({ ...form, sellerAccountId: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-60"
              >
                {sellerAccounts.map((a) => {
                  const f = firms.find((x) => x.id === a.firmId);
                  return (
                    <option key={a.id} value={a.id}>
                      {a.accountName} ({f?.name} · {a.marketplace})
                    </option>
                  );
                })}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Settlement ID *
              </label>
              <input
                type="text"
                required
                disabled={Boolean(editing)}
                value={form.settlementId}
                onChange={(e) => setForm({ ...form, settlementId: e.target.value })}
                placeholder="e.g. NEFT-202611-001"
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-60"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Gross Order Amount (₹)
              </label>
              <input
                type="number"
                step="0.01"
                value={form.grossOrderAmount}
                onChange={(e) => setForm({ ...form, grossOrderAmount: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Refunds (₹)
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={form.refunds}
                onChange={(e) => setForm({ ...form, refunds: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Commission (₹)
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={form.commission}
                onChange={(e) => setForm({ ...form, commission: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Shipping Charges (₹)
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={form.shippingCharges}
                onChange={(e) => setForm({ ...form, shippingCharges: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Closing Fees (₹)
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={form.closingFees}
                onChange={(e) => setForm({ ...form, closingFees: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Other Charges (₹)
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={form.otherMarketplaceCharges}
                onChange={(e) => setForm({ ...form, otherMarketplaceCharges: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Adjustments (+/- ₹)
              </label>
              <input
                type="number"
                step="0.01"
                value={form.adjustments}
                onChange={(e) => setForm({ ...form, adjustments: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                TDS / TCS (₹)
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={form.tdsTcs}
                onChange={(e) => setForm({ ...form, tdsTcs: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>

          {/* Auto Calculation Summary Box */}
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Calculated Net Settlement</p>
              <p className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {formatINR(liveNetSettlement)}
              </p>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Actual Bank Credit (₹)
              </label>
              <input
                type="number"
                step="0.01"
                value={form.actualBankCredit}
                onChange={(e) => setForm({ ...form, actualBankCredit: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Reconciliation Difference</p>
              <p
                className={`mt-1 text-lg font-bold font-mono tabular-nums ${
                  Math.abs(liveDiff) < 1
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-red-600 dark:text-red-400'
                }`}
              >
                {formatINR(liveDiff)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Bank Payment Reference / UTR
              </label>
              <input
                type="text"
                value={form.paymentReference}
                onChange={(e) => setForm({ ...form, paymentReference: e.target.value })}
                placeholder="NEFT / IMPS UTR number"
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Remarks
              </label>
              <input
                type="text"
                value={form.remarks}
                onChange={(e) => setForm({ ...form, remarks: e.target.value })}
                placeholder="Reserve held, adjustment notes, etc."
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm font-medium border border-slate-300 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
            >
              {saving ? 'Saving...' : editing ? 'Update Settlement' : 'Save Settlement'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Settlement Record"
        message={`Delete settlement ${deleteTarget?.settlementId} (${deleteTarget?.sellerAccountName})?`}
        loading={saving}
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
