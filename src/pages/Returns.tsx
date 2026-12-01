import React, { useMemo, useState } from 'react';
import { Download, Edit2, Plus, Search, Trash2 } from 'lucide-react';
import { useBusinessData } from '../context/BusinessDataContext';
import {
  createReturnRecordDuplicateSafe,
  deleteReturnRecord,
  updateReturnRecord,
} from '../services/dataStore';
import type {
  InventoryDisposition,
  Marketplace,
  ProductCondition,
  ReturnRecord,
  ReturnType,
} from '../types/models';
import {
  formatDisplayDate,
  formatIndianNumber,
  formatINR,
  formatPercent,
  getTodayIST,
  round2,
} from '../utils/formatters';
import { exportToCSV, exportToExcel } from '../utils/exportUtils';
import { Modal } from '../components/common/Modal';
import { ConfirmDialog } from '../components/common/ConfirmDialog';

const CONDITIONS: ProductCondition[] = [
  'Sellable',
  'Damaged',
  'Missing Parts',
  'Unopened',
  'Pending Inspection',
];
const DISPOSITIONS: InventoryDisposition[] = ['Restocked', 'Damaged', 'Pending'];

export function Returns() {
  const {
    dataCtx,
    firms,
    sellerAccounts,
    products,
    filteredOrders,
    filteredReturns,
    firmMap,
    sellerAccountMap,
    refreshData,
  } = useBusinessData();

  const [tab, setTab] = useState<'ALL' | ReturnType>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ReturnRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ReturnRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [form, setForm] = useState({
    orderId: '',
    returnDate: getTodayIST(),
    sellerAccountId: sellerAccounts[0]?.id || '',
    productName: '',
    sku: '',
    returnType: 'Customer Return' as ReturnType,
    returnReason: '',
    productCondition: 'Sellable' as ProductCondition,
    refundAmount: '0',
    returnedQuantity: '1',
    inventoryDisposition: 'Restocked' as InventoryDisposition,
    returnShippingCharges: '0',
    damagedLoss: '0',
    remarks: '',
  });

  // Deduplicated return KPIs
  const metrics = useMemo(() => {
    const customerReturns = filteredReturns.filter((r) => r.returnType === 'Customer Return');
    const rtoList = filteredReturns.filter((r) => r.returnType === 'RTO');

    const nonCancelledOrders = filteredOrders.filter((o) => o.orderStatus !== 'Cancelled').length;
    const deliveredDenominator = filteredOrders.filter(
      (o) =>
        o.orderStatus === 'Delivered' ||
        o.orderStatus === 'Customer Returned'
    ).length;

    const custReturnPct =
      deliveredDenominator > 0 ? (customerReturns.length / deliveredDenominator) * 100 : 0;
    const rtoPct = nonCancelledOrders > 0 ? (rtoList.length / nonCancelledOrders) * 100 : 0;

    const returnLoss = round2(
      filteredReturns.reduce(
        (sum, r) => sum + (r.returnShippingCharges || 0) + (r.damagedLoss || 0),
        0
      )
    );
    const damagedLoss = round2(
      filteredReturns.reduce((sum, r) => sum + (r.damagedLoss || 0), 0)
    );
    const totalRefunds = round2(
      filteredReturns.reduce((sum, r) => sum + (r.refundAmount || 0), 0)
    );

    return {
      totalCustomerReturns: customerReturns.length,
      totalRto: rtoList.length,
      custReturnPct,
      rtoPct,
      returnLoss,
      damagedLoss,
      totalRefunds,
    };
  }, [filteredReturns, filteredOrders]);

  const visibleReturns = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return filteredReturns.filter((r) => {
      if (tab !== 'ALL' && r.returnType !== tab) return false;
      if (!q) return true;
      return (
        r.orderId.toLowerCase().includes(q) ||
        r.sku.toLowerCase().includes(q) ||
        r.productName.toLowerCase().includes(q) ||
        r.returnReason.toLowerCase().includes(q) ||
        r.sellerAccountName.toLowerCase().includes(q)
      );
    });
  }, [filteredReturns, tab, searchQuery]);

  const openAdd = (defaultType: ReturnType = 'Customer Return') => {
    setEditing(null);
    setFormError(null);
    setForm({
      orderId: '',
      returnDate: getTodayIST(),
      sellerAccountId: sellerAccounts[0]?.id || '',
      productName: '',
      sku: '',
      returnType: defaultType,
      returnReason: defaultType === 'RTO' ? 'Customer unavailable / Address issue' : '',
      productCondition: defaultType === 'RTO' ? 'Unopened' : 'Sellable',
      refundAmount: '0',
      returnedQuantity: '1',
      inventoryDisposition: 'Restocked',
      returnShippingCharges: '0',
      damagedLoss: '0',
      remarks: '',
    });
    setModalOpen(true);
  };

  const openEdit = (r: ReturnRecord) => {
    setEditing(r);
    setFormError(null);
    setForm({
      orderId: r.orderId,
      returnDate: r.returnDate,
      sellerAccountId: r.sellerAccountId,
      productName: r.productName,
      sku: r.sku,
      returnType: r.returnType,
      returnReason: r.returnReason,
      productCondition: r.productCondition,
      refundAmount: String(r.refundAmount),
      returnedQuantity: String(r.returnedQuantity),
      inventoryDisposition: r.inventoryDisposition,
      returnShippingCharges: String(r.returnShippingCharges),
      damagedLoss: String(r.damagedLoss),
      remarks: r.remarks || '',
    });
    setModalOpen(true);
  };

  const handleOrderAutoFill = (orderIdVal: string) => {
    setForm((prev) => ({ ...prev, orderId: orderIdVal }));
    const match = filteredOrders.find(
      (o) => o.orderId.toUpperCase() === orderIdVal.trim().toUpperCase()
    );
    if (match) {
      setForm((prev) => ({
        ...prev,
        orderId: match.orderId,
        sellerAccountId: match.sellerAccountId,
        productName: match.productName,
        sku: match.sku,
        returnedQuantity: String(match.quantity),
        refundAmount: String(match.totalAmount),
      }));
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const acc = sellerAccountMap.get(form.sellerAccountId);
    if (!acc) {
      setFormError('Select a valid Seller Account.');
      return;
    }
    if (!form.orderId.trim() || !form.productName.trim() || !form.sku.trim()) {
      setFormError('Order ID, Product Name, and SKU are required.');
      return;
    }

    const firm = firmMap.get(acc.firmId);
    const matchedProduct = products.find(
      (p) => p.sku.toUpperCase() === form.sku.trim().toUpperCase()
    );

    const payload = {
      orderId: form.orderId.trim(),
      returnDate: form.returnDate,
      productId: matchedProduct?.id || '',
      productName: form.productName.trim(),
      sku: form.sku.trim().toUpperCase(),
      marketplace: acc.marketplace as Marketplace,
      firmId: acc.firmId,
      firmName: firm?.name || 'Firm',
      sellerAccountId: acc.id,
      sellerAccountName: acc.accountName,
      returnType: form.returnType,
      returnReason: form.returnReason.trim() || form.returnType,
      productCondition: form.productCondition,
      refundAmount: round2(Math.max(0, Number(form.refundAmount) || 0)),
      returnedQuantity: Math.max(1, Math.round(Number(form.returnedQuantity) || 1)),
      inventoryDisposition: form.inventoryDisposition,
      returnShippingCharges: round2(Math.max(0, Number(form.returnShippingCharges) || 0)),
      damagedLoss: round2(Math.max(0, Number(form.damagedLoss) || 0)),
      remarks: form.remarks.trim(),
      source: 'manual' as const,
    };

    setSaving(true);
    try {
      if (editing) {
        await updateReturnRecord(dataCtx, editing.id, payload);
        setFeedback(`Updated ${payload.returnType} for Order ${payload.orderId}.`);
      } else {
        const res = await createReturnRecordDuplicateSafe(dataCtx, payload, matchedProduct);
        if (res.duplicate) {
          setFormError(
            `Duplicate prevented: A ${payload.returnType} entry for Order ${payload.orderId} already exists on ${acc.accountName}. Edit the existing entry instead.`
          );
          setSaving(false);
          return;
        }
        setFeedback(`Recorded ${payload.returnType} for Order ${payload.orderId}.`);
      }
      await refreshData();
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save return entry.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await deleteReturnRecord(dataCtx, deleteTarget.id);
      await refreshData();
      setFeedback(`Deleted ${deleteTarget.returnType} for Order ${deleteTarget.orderId}.`);
      setDeleteTarget(null);
    } finally {
      setSaving(false);
    }
  };

  const buildExportRows = () =>
    visibleReturns.map((r) => ({
      'Return Date': formatDisplayDate(r.returnDate),
      'Order ID': r.orderId,
      'Return Type': r.returnType,
      Marketplace: r.marketplace,
      Firm: r.firmName,
      'Seller Account': r.sellerAccountName,
      'Product Name': r.productName,
      SKU: r.sku,
      Quantity: r.returnedQuantity,
      Reason: r.returnReason,
      Condition: r.productCondition,
      'Inventory Status': r.inventoryDisposition,
      'Refund Amount (INR)': r.refundAmount,
      'Return Shipping (INR)': r.returnShippingCharges,
      'Damaged Loss (INR)': r.damagedLoss,
      Remarks: r.remarks || '',
    }));

  return (
    <div className="space-y-5">
      {/* 6 Separate Return & RTO Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Total Customer Returns</p>
          <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
            {formatIndianNumber(metrics.totalCustomerReturns)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Total RTO</p>
          <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-red-600 dark:text-red-400">
            {formatIndianNumber(metrics.totalRto)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Return Percentage</p>
          <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {formatPercent(metrics.custReturnPct)}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">of delivered orders</p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">RTO Percentage</p>
          <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {formatPercent(metrics.rtoPct)}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">of shipped/active orders</p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Total Return Loss</p>
          <p className="mt-1.5 text-lg font-bold font-mono tabular-nums text-red-600 dark:text-red-400">
            {formatINR(metrics.returnLoss, false)}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">Shipping + Damage</p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Damaged Product Loss</p>
          <p className="mt-1.5 text-lg font-bold font-mono tabular-nums text-red-600 dark:text-red-400">
            {formatINR(metrics.damagedLoss, false)}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">Refunds: {formatINR(metrics.totalRefunds, false)}</p>
        </div>
      </div>

      {/* Tabs + Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg">
            {(['ALL', 'Customer Return', 'RTO'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  tab === t
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {t === 'ALL' ? 'All Entries' : t === 'Customer Return' ? 'Customer Returns' : 'RTO Report'}
              </button>
            ))}
          </div>

          <div className="relative min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Order ID, SKU, Reason..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => exportToCSV(`returns_rto_${getTodayIST()}.csv`, buildExportRows())}
            disabled={visibleReturns.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
          <button
            type="button"
            onClick={() =>
              exportToExcel(`returns_rto_${getTodayIST()}.xlsx`, 'Returns_RTO', buildExportRows())
            }
            disabled={visibleReturns.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" /> Excel
          </button>
          <button
            type="button"
            onClick={() => openAdd('Customer Return')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" /> Add Return
          </button>
          <button
            type="button"
            onClick={() => openAdd('RTO')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" /> Add RTO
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

      {/* Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
              <tr>
                <th className="px-3.5 py-3 font-semibold whitespace-nowrap">Return Date</th>
                <th className="px-3.5 py-3 font-semibold whitespace-nowrap">Order ID & Type</th>
                <th className="px-3.5 py-3 font-semibold">Firm / Account</th>
                <th className="px-3.5 py-3 font-semibold">Product & SKU</th>
                <th className="px-3.5 py-3 font-semibold">Reason & Condition</th>
                <th className="px-3.5 py-3 font-semibold text-right">Qty</th>
                <th className="px-3.5 py-3 font-semibold">Stock Action</th>
                <th className="px-3.5 py-3 font-semibold text-right">Refund</th>
                <th className="px-3.5 py-3 font-semibold text-right">Ret. Shipping</th>
                <th className="px-3.5 py-3 font-semibold text-right">Damaged Loss</th>
                <th className="px-3.5 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {visibleReturns.length === 0 ? (
                <tr>
                  <td colSpan={11} className="px-6 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                    No Customer Returns or RTO records for the active filters.
                  </td>
                </tr>
              ) : (
                visibleReturns.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-3.5 py-3 font-mono tabular-nums whitespace-nowrap">
                      {formatDisplayDate(r.returnDate)}
                    </td>
                    <td className="px-3.5 py-3">
                      <div className="font-mono font-semibold text-slate-900 dark:text-white">
                        {r.orderId}
                      </div>
                      <div
                        className={`text-[11px] font-medium ${
                          r.returnType === 'RTO'
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {r.returnType} · {r.marketplace}
                      </div>
                    </td>
                    <td className="px-3.5 py-3">
                      <div className="font-medium text-slate-800 dark:text-slate-200">
                        {r.sellerAccountName}
                      </div>
                      <div className="text-[11px] text-slate-500">{r.firmName}</div>
                    </td>
                    <td className="px-3.5 py-3 max-w-[180px]">
                      <div className="font-medium text-slate-900 dark:text-white truncate">
                        {r.productName}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500">{r.sku}</div>
                    </td>
                    <td className="px-3.5 py-3 max-w-[180px]">
                      <div className="truncate text-slate-800 dark:text-slate-200">
                        {r.returnReason}
                      </div>
                      <div className="text-[11px] text-slate-500">{r.productCondition}</div>
                    </td>
                    <td className="px-3.5 py-3 text-right font-mono tabular-nums">
                      {formatIndianNumber(r.returnedQuantity)}
                    </td>
                    <td className="px-3.5 py-3 whitespace-nowrap">
                      <span
                        className={
                          r.inventoryDisposition === 'Restocked'
                            ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                            : r.inventoryDisposition === 'Damaged'
                              ? 'text-red-600 dark:text-red-400 font-medium'
                              : 'text-slate-500'
                        }
                      >
                        {r.inventoryDisposition}
                      </span>
                    </td>
                    <td className="px-3.5 py-3 text-right font-mono tabular-nums">
                      {formatINR(r.refundAmount)}
                    </td>
                    <td className="px-3.5 py-3 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400">
                      {formatINR(r.returnShippingCharges)}
                    </td>
                    <td className="px-3.5 py-3 text-right font-mono tabular-nums text-red-600 dark:text-red-400">
                      {formatINR(r.damagedLoss)}
                    </td>
                    <td className="px-3.5 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEdit(r)}
                        className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white"
                        title="Edit"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(r)}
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

      {/* Add / Edit Return Modal */}
      <Modal
        open={modalOpen}
        title={editing ? `Edit ${editing.returnType} (${editing.orderId})` : 'Record Return / RTO'}
        subtitle="Customer Returns and RTO are tracked separately and linked to order & inventory"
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
                Return Type *
              </label>
              <select
                value={form.returnType}
                onChange={(e) => setForm({ ...form, returnType: e.target.value as ReturnType })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                <option value="Customer Return">Customer Return</option>
                <option value="RTO">RTO (Return to Origin)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Return Date *
              </label>
              <input
                type="date"
                required
                value={form.returnDate}
                onChange={(e) => setForm({ ...form, returnDate: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Order ID *
              </label>
              <input
                type="text"
                required
                disabled={Boolean(editing)}
                value={form.orderId}
                onChange={(e) => handleOrderAutoFill(e.target.value)}
                placeholder="Type existing Order ID to autofill"
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-60"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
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
                Product Name *
              </label>
              <input
                type="text"
                required
                value={form.productName}
                onChange={(e) => setForm({ ...form, productName: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                SKU *
              </label>
              <input
                type="text"
                required
                value={form.sku}
                onChange={(e) => setForm({ ...form, sku: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono uppercase bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Return Reason *
              </label>
              <input
                type="text"
                required
                value={form.returnReason}
                onChange={(e) => setForm({ ...form, returnReason: e.target.value })}
                placeholder="e.g. Defective, Size issue, Undelivered"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Product Condition
              </label>
              <select
                value={form.productCondition}
                onChange={(e) =>
                  setForm({ ...form, productCondition: e.target.value as ProductCondition })
                }
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                {CONDITIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Inventory Restocked or Damaged
              </label>
              <select
                value={form.inventoryDisposition}
                onChange={(e) =>
                  setForm({
                    ...form,
                    inventoryDisposition: e.target.value as InventoryDisposition,
                  })
                }
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                {DISPOSITIONS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Returned Qty *
              </label>
              <input
                type="number"
                min={1}
                required
                value={form.returnedQuantity}
                onChange={(e) => setForm({ ...form, returnedQuantity: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Refund Amount (₹)
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={form.refundAmount}
                onChange={(e) => setForm({ ...form, refundAmount: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Return Shipping (₹)
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={form.returnShippingCharges}
                onChange={(e) => setForm({ ...form, returnShippingCharges: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Damaged Product Loss (₹)
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={form.damagedLoss}
                onChange={(e) => setForm({ ...form, damagedLoss: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Remarks
            </label>
            <input
              type="text"
              value={form.remarks}
              onChange={(e) => setForm({ ...form, remarks: e.target.value })}
              placeholder="SAFE-T / SPF claim ID or inspection notes"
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
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Save Return / RTO'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Return / RTO Record"
        message={`Delete ${deleteTarget?.returnType} for Order ${deleteTarget?.orderId}?`}
        loading={saving}
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
