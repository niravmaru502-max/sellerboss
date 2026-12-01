import React, { useMemo, useState } from 'react';
import { Download, Edit2, Plus, Search, Trash2 } from 'lucide-react';
import { useBusinessData } from '../context/BusinessDataContext';
import {
  createExpenseRecord,
  deleteExpenseRecord,
  updateExpenseRecord,
} from '../services/dataStore';
import {
  EXPENSE_CATEGORIES,
  PAYMENT_METHODS,
  type ExpenseCategory,
  type ExpenseRecord,
} from '../types/models';
import {
  formatDisplayDate,
  formatINR,
  getMonthLabel,
  getTodayIST,
  round2,
} from '../utils/formatters';
import { exportToCSV, exportToExcel } from '../utils/exportUtils';
import { Modal } from '../components/common/Modal';
import { ConfirmDialog } from '../components/common/ConfirmDialog';

type ReportTab = 'ledger' | 'daily' | 'monthly' | 'firm' | 'account' | 'category';

export function Expenses() {
  const {
    dataCtx,
    firms,
    sellerAccounts,
    filteredExpenses,
    firmMap,
    sellerAccountMap,
    refreshData,
  } = useBusinessData();

  const [tab, setTab] = useState<ReportTab>('ledger');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | ExpenseCategory>('ALL');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ExpenseRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ExpenseRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [form, setForm] = useState({
    expenseDate: getTodayIST(),
    firmId: firms[0]?.id || '',
    sellerAccountId: '',
    category: 'Packaging Material' as ExpenseCategory,
    description: '',
    amount: '',
    paymentMethod: 'Bank Transfer',
    invoiceNumber: '',
    notes: '',
  });

  const visibleExpenses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return filteredExpenses.filter((e) => {
      if (categoryFilter !== 'ALL' && e.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        e.description.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q) ||
        (e.invoiceNumber || '').toLowerCase().includes(q) ||
        e.firmName.toLowerCase().includes(q) ||
        (e.sellerAccountName || '').toLowerCase().includes(q)
      );
    });
  }, [filteredExpenses, searchQuery, categoryFilter]);

  const totals = useMemo(() => {
    const allTotal = round2(visibleExpenses.reduce((s, e) => s + e.amount, 0));
    const purchaseTotal = round2(
      visibleExpenses
        .filter((e) => e.category === 'Product Purchase')
        .reduce((s, e) => s + e.amount, 0)
    );
    const operatingTotal = round2(allTotal - purchaseTotal);
    return { allTotal, purchaseTotal, operatingTotal };
  }, [visibleExpenses]);

  const dailyReport = useMemo(() => {
    const map = new Map<string, { key: string; label: string; count: number; total: number }>();
    visibleExpenses.forEach((e) => {
      const existing = map.get(e.expenseDate) || {
        key: e.expenseDate,
        label: formatDisplayDate(e.expenseDate),
        count: 0,
        total: 0,
      };
      existing.count += 1;
      existing.total = round2(existing.total + e.amount);
      map.set(e.expenseDate, existing);
    });
    return Array.from(map.values()).sort((a, b) => b.key.localeCompare(a.key));
  }, [visibleExpenses]);

  const monthlyReport = useMemo(() => {
    const map = new Map<string, { key: string; label: string; count: number; total: number }>();
    visibleExpenses.forEach((e) => {
      const ym = e.expenseDate.slice(0, 7);
      const existing = map.get(ym) || {
        key: ym,
        label: getMonthLabel(ym),
        count: 0,
        total: 0,
      };
      existing.count += 1;
      existing.total = round2(existing.total + e.amount);
      map.set(ym, existing);
    });
    return Array.from(map.values()).sort((a, b) => b.key.localeCompare(a.key));
  }, [visibleExpenses]);

  const firmReport = useMemo(() => {
    const map = new Map<string, { key: string; label: string; count: number; total: number }>();
    visibleExpenses.forEach((e) => {
      const label = firmMap.get(e.firmId)?.name || e.firmName || 'Unknown Firm';
      const existing = map.get(e.firmId) || { key: e.firmId, label, count: 0, total: 0 };
      existing.count += 1;
      existing.total = round2(existing.total + e.amount);
      map.set(e.firmId, existing);
    });
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [visibleExpenses, firmMap]);

  const accountReport = useMemo(() => {
    const map = new Map<string, { key: string; label: string; count: number; total: number }>();
    visibleExpenses.forEach((e) => {
      const key = e.sellerAccountId || `firm_shared_${e.firmId}`;
      const label = e.sellerAccountId
        ? sellerAccountMap.get(e.sellerAccountId)?.accountName || e.sellerAccountName || 'Account'
        : `${firmMap.get(e.firmId)?.name || e.firmName} (Firm-level Shared)`;
      const existing = map.get(key) || { key, label, count: 0, total: 0 };
      existing.count += 1;
      existing.total = round2(existing.total + e.amount);
      map.set(key, existing);
    });
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [visibleExpenses, firmMap, sellerAccountMap]);

  const categoryReport = useMemo(() => {
    const map = new Map<string, { key: string; label: string; count: number; total: number }>();
    visibleExpenses.forEach((e) => {
      const existing = map.get(e.category) || {
        key: e.category,
        label: e.category,
        count: 0,
        total: 0,
      };
      existing.count += 1;
      existing.total = round2(existing.total + e.amount);
      map.set(e.category, existing);
    });
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [visibleExpenses]);

  const openAdd = () => {
    setEditing(null);
    setFormError(null);
    setForm({
      expenseDate: getTodayIST(),
      firmId: firms[0]?.id || '',
      sellerAccountId: '',
      category: 'Packaging Material',
      description: '',
      amount: '',
      paymentMethod: 'Bank Transfer',
      invoiceNumber: '',
      notes: '',
    });
    setModalOpen(true);
  };

  const openEdit = (e: ExpenseRecord) => {
    setEditing(e);
    setFormError(null);
    setForm({
      expenseDate: e.expenseDate,
      firmId: e.firmId,
      sellerAccountId: e.sellerAccountId || '',
      category: e.category,
      description: e.description,
      amount: String(e.amount),
      paymentMethod: e.paymentMethod,
      invoiceNumber: e.invoiceNumber || '',
      notes: e.notes || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setFormError(null);
    if (!form.firmId || !form.description.trim() || Number(form.amount) <= 0) {
      setFormError('Firm, Description, and a positive Amount are required.');
      return;
    }

    const firm = firmMap.get(form.firmId);
    const acc = form.sellerAccountId ? sellerAccountMap.get(form.sellerAccountId) : undefined;
    const payload = {
      expenseDate: form.expenseDate,
      firmId: form.firmId,
      firmName: firm?.name || 'Firm',
      sellerAccountId: acc?.id || '',
      sellerAccountName: acc?.accountName || '',
      category: form.category,
      description: form.description.trim(),
      amount: round2(Number(form.amount)),
      paymentMethod: form.paymentMethod,
      invoiceNumber: form.invoiceNumber.trim(),
      notes: form.notes.trim(),
      source: 'manual' as const,
    };

    setSaving(true);
    try {
      if (editing) {
        await updateExpenseRecord(dataCtx, editing.id, payload);
        setFeedback(`Updated expense "${payload.description}".`);
      } else {
        await createExpenseRecord(dataCtx, payload);
        setFeedback(`Recorded expense "${payload.description}" (${formatINR(payload.amount)}).`);
      }
      await refreshData();
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save expense.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await deleteExpenseRecord(dataCtx, deleteTarget.id);
      await refreshData();
      setFeedback(`Deleted expense "${deleteTarget.description}".`);
      setDeleteTarget(null);
    } finally {
      setSaving(false);
    }
  };

  const exportRows = () =>
    visibleExpenses.map((e) => ({
      Date: formatDisplayDate(e.expenseDate),
      Firm: e.firmName,
      'Seller Account': e.sellerAccountName || 'Firm-level',
      Category: e.category,
      Description: e.description,
      'Amount (INR)': e.amount,
      'Payment Method': e.paymentMethod,
      'Invoice Number': e.invoiceNumber || '',
      Notes: e.notes || '',
      Source: e.source === 'imported' ? 'Imported' : 'Manual',
    }));

  const renderSummaryTable = (
    rows: Array<{ key: string; label: string; count: number; total: number }>,
    colTitle: string
  ) => (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
      <table className="w-full text-left text-xs">
        <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
          <tr>
            <th className="px-4 py-3 font-semibold">{colTitle}</th>
            <th className="px-4 py-3 font-semibold text-right">Entries</th>
            <th className="px-4 py-3 font-semibold text-right">Total Amount</th>
            <th className="px-4 py-3 font-semibold text-right">Share</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {rows.length === 0 ? (
            <tr>
              <td colSpan={4} className="px-6 py-10 text-center text-slate-500">
                No expenses recorded for this period.
              </td>
            </tr>
          ) : (
            rows.map((r) => (
              <tr key={r.key} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">{r.label}</td>
                <td className="px-4 py-3 text-right font-mono tabular-nums">{r.count}</td>
                <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                  {formatINR(r.total)}
                </td>
                <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500">
                  {totals.allTotal > 0 ? `${((r.total / totals.allTotal) * 100).toFixed(1)}%` : '0.0%'}
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="space-y-5">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Operating & Business Expenses (P&L)</p>
          <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-red-600 dark:text-red-400">
            {formatINR(totals.operatingTotal)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Inventory / Product Purchases (Tracked Separately from COGS)
          </p>
          <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {formatINR(totals.purchaseTotal)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Total Cash Outflow ({visibleExpenses.length} entries)</p>
          <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
            {formatINR(totals.allTotal)}
          </p>
        </div>
      </div>

      {/* Report Tabs + Actions */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg">
          {(
            [
              ['ledger', 'All Expenses'],
              ['daily', 'Daily Report'],
              ['monthly', 'Monthly Report'],
              ['firm', 'Firm-wise'],
              ['account', 'Account-wise'],
              ['category', 'Category-wise'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === key
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => exportToCSV(`expenses_${getTodayIST()}.csv`, exportRows())}
            disabled={visibleExpenses.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
          <button
            type="button"
            onClick={() => exportToExcel(`expenses_${getTodayIST()}.xlsx`, 'Expenses', exportRows())}
            disabled={visibleExpenses.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" /> Excel
          </button>
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg whitespace-nowrap"
          >
            <Plus className="w-4 h-4" /> Add Expense
          </button>
        </div>
      </div>

      {/* Filters for Ledger */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative min-w-[220px] flex-1 max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search description, invoice, firm..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | ExpenseCategory)}
          className="px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
        >
          <option value="ALL">All 10 Categories</option>
          {EXPENSE_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      {feedback && (
        <div className="px-4 py-2.5 rounded-lg bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-900 text-xs text-blue-800 dark:text-blue-200 flex items-center justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} className="underline font-medium">
            Dismiss
          </button>
        </div>
      )}

      {tab === 'ledger' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3 font-semibold">Date</th>
                  <th className="px-4 py-3 font-semibold">Firm & Account</th>
                  <th className="px-4 py-3 font-semibold">Category</th>
                  <th className="px-4 py-3 font-semibold">Description & Notes</th>
                  <th className="px-4 py-3 font-semibold">Payment & Invoice</th>
                  <th className="px-4 py-3 font-semibold text-right">Amount</th>
                  <th className="px-4 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {visibleExpenses.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-6 py-12 text-center text-sm text-slate-500">
                      No expenses match your filters. Click <strong>Add Expense</strong> to log one.
                    </td>
                  </tr>
                ) : (
                  visibleExpenses.map((e) => (
                    <tr key={e.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3 font-mono tabular-nums whitespace-nowrap">
                        {formatDisplayDate(e.expenseDate)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900 dark:text-white">{e.firmName}</div>
                        <div className="text-[11px] text-slate-500">
                          {e.sellerAccountName || 'Firm-level'} · {e.source === 'imported' ? 'Imported' : 'Manual'}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-800 dark:text-slate-200">
                        {e.category}
                      </td>
                      <td className="px-4 py-3 max-w-[260px]">
                        <div className="text-slate-900 dark:text-white">{e.description}</div>
                        {e.notes && <div className="text-[11px] text-slate-500 truncate">{e.notes}</div>}
                      </td>
                      <td className="px-4 py-3">
                        <div>{e.paymentMethod}</div>
                        {e.invoiceNumber && (
                          <div className="font-mono text-[11px] text-slate-500">
                            Inv: {e.invoiceNumber}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-red-600 dark:text-red-400">
                        {formatINR(e.amount)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEdit(e)}
                          className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white"
                          title="Edit"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(e)}
                          className="p-1.5 text-slate-500 hover:text-red-600"
                          title="Delete"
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
      )}

      {tab === 'daily' && renderSummaryTable(dailyReport, 'Date')}
      {tab === 'monthly' && renderSummaryTable(monthlyReport, 'Month')}
      {tab === 'firm' && renderSummaryTable(firmReport, 'Business Firm')}
      {tab === 'account' && renderSummaryTable(accountReport, 'Seller Account / Firm Pool')}
      {tab === 'category' && renderSummaryTable(categoryReport, 'Expense Category')}

      {/* Add / Edit Expense Modal */}
      <Modal
        open={modalOpen}
        title={editing ? 'Edit Expense Entry' : 'Add Expense Entry'}
        onClose={() => setModalOpen(false)}
        maxWidthClass="max-w-2xl"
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
                Expense Date *
              </label>
              <input
                type="date"
                required
                value={form.expenseDate}
                onChange={(e) => setForm({ ...form, expenseDate: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Firm *
              </label>
              <select
                required
                value={form.firmId}
                onChange={(e) =>
                  setForm({ ...form, firmId: e.target.value, sellerAccountId: '' })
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
                value={form.sellerAccountId}
                onChange={(e) => setForm({ ...form, sellerAccountId: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                <option value="">Firm-level (Shared)</option>
                {sellerAccounts
                  .filter((a) => a.firmId === form.firmId)
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.accountName} ({a.marketplace})
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Expense Category *
              </label>
              <select
                value={form.category}
                onChange={(e) =>
                  setForm({ ...form, category: e.target.value as ExpenseCategory })
                }
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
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
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Payment Method *
              </label>
              <select
                value={form.paymentMethod}
                onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                {PAYMENT_METHODS.map((pm) => (
                  <option key={pm} value={pm}>
                    {pm}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Description *
              </label>
              <input
                type="text"
                required
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="e.g. Corrugated shipping boxes (500 pcs)"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Invoice Number
              </label>
              <input
                type="text"
                value={form.invoiceNumber}
                onChange={(e) => setForm({ ...form, invoiceNumber: e.target.value })}
                placeholder="Optional bill no."
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Notes
            </label>
            <input
              type="text"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
            />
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
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Save Expense'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Expense"
        message={`Delete expense "${deleteTarget?.description}" (${formatINR(deleteTarget?.amount || 0)})?`}
        loading={saving}
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
