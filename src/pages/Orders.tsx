import React, { useMemo, useState } from 'react';
import {
  Download,
  Edit2,
  History,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { useBusinessData } from '../context/BusinessDataContext';
import {
  createOrderDuplicateSafe,
  deleteOrderRecord,
  updateOrderRecord,
} from '../services/dataStore';
import {
  ORDER_STATUSES,
  PAYMENT_STATUSES,
  type Marketplace,
  type Order,
  type OrderStatus,
  type PaymentStatus,
} from '../types/models';
import {
  formatDisplayDate,
  formatIndianNumber,
  formatINR,
  getTodayIST,
  round2,
} from '../utils/formatters';
import { exportToCSV, exportToExcel } from '../utils/exportUtils';
import { Modal } from '../components/common/Modal';
import { ConfirmDialog } from '../components/common/ConfirmDialog';

interface OrderFormState {
  orderDate: string;
  orderId: string;
  sellerAccountId: string;
  productId: string;
  productName: string;
  sku: string;
  quantity: string;
  sellingPrice: string;
  productPurchaseCost: string;
  shippingCharge: string;
  marketplaceCommission: string;
  otherPlatformFees: string;
  orderStatus: OrderStatus;
  paymentStatus: PaymentStatus;
  remarks: string;
  autoDeductStock: boolean;
}

const PAGE_SIZE = 20;

export function Orders() {
  const {
    dataCtx,
    firms,
    sellerAccounts,
    products,
    filteredOrders,
    firmMap,
    sellerAccountMap,
    settings,
    refreshData,
  } = useBusinessData();

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | OrderStatus>('ALL');
  const [sourceFilter, setSourceFilter] = useState<'ALL' | 'manual' | 'imported'>('ALL');
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [historyOrder, setHistoryOrder] = useState<Order | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Order | null>(null);
  const [statusModalOrder, setStatusModalOrder] = useState<Order | null>(null);
  const [nextStatusValue, setNextStatusValue] = useState<OrderStatus>('Shipped');
  const [statusNote, setStatusNote] = useState('');

  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const defaultAccount = sellerAccounts[0];

  const [form, setForm] = useState<OrderFormState>({
    orderDate: getTodayIST(),
    orderId: '',
    sellerAccountId: defaultAccount?.id || '',
    productId: '',
    productName: '',
    sku: '',
    quantity: '1',
    sellingPrice: '',
    productPurchaseCost: '',
    shippingCharge: String(settings.defaultShippingCharge || 65),
    marketplaceCommission: '',
    otherPlatformFees: String(settings.defaultOtherPlatformFee || 15),
    orderStatus: 'New',
    paymentStatus: 'Pending',
    remarks: '',
    autoDeductStock: true,
  });

  const visibleOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return filteredOrders.filter((o) => {
      if (statusFilter !== 'ALL' && o.orderStatus !== statusFilter) return false;
      if (sourceFilter !== 'ALL' && o.source !== sourceFilter) return false;
      if (!q) return true;
      return (
        o.orderId.toLowerCase().includes(q) ||
        o.sku.toLowerCase().includes(q) ||
        o.productName.toLowerCase().includes(q) ||
        o.sellerAccountName.toLowerCase().includes(q) ||
        o.firmName.toLowerCase().includes(q)
      );
    });
  }, [filteredOrders, searchQuery, statusFilter, sourceFilter]);

  const totalPages = Math.max(1, Math.ceil(visibleOrders.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedOrders = visibleOrders.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const openAddModal = () => {
    const acc = sellerAccounts[0];
    setEditingOrder(null);
    setFormError(null);
    setForm({
      orderDate: getTodayIST(),
      orderId: '',
      sellerAccountId: acc?.id || '',
      productId: '',
      productName: '',
      sku: '',
      quantity: '1',
      sellingPrice: '',
      productPurchaseCost: '',
      shippingCharge: String(acc?.defaultShippingCharge ?? settings.defaultShippingCharge ?? 65),
      marketplaceCommission: '',
      otherPlatformFees: String(settings.defaultOtherPlatformFee ?? 15),
      orderStatus: 'New',
      paymentStatus: 'Pending',
      remarks: '',
      autoDeductStock: true,
    });
    setModalOpen(true);
  };

  const openEditModal = (o: Order) => {
    setEditingOrder(o);
    setFormError(null);
    setForm({
      orderDate: o.orderDate,
      orderId: o.orderId,
      sellerAccountId: o.sellerAccountId,
      productId: o.productId || '',
      productName: o.productName,
      sku: o.sku,
      quantity: String(o.quantity),
      sellingPrice: String(o.sellingPrice),
      productPurchaseCost: String(o.productPurchaseCost),
      shippingCharge: String(o.shippingCharge),
      marketplaceCommission: String(o.marketplaceCommission),
      otherPlatformFees: String(o.otherPlatformFees),
      orderStatus: o.orderStatus,
      paymentStatus: o.paymentStatus,
      remarks: o.remarks || '',
      autoDeductStock: false,
    });
    setModalOpen(true);
  };

  const handleSelectProduct = (prodId: string) => {
    const prod = products.find((p) => p.id === prodId);
    if (!prod) {
      setForm((prev) => ({ ...prev, productId: '' }));
      return;
    }
    const qty = Math.max(1, Number(form.quantity) || 1);
    const acc = sellerAccountMap.get(form.sellerAccountId);
    const commPct = acc?.defaultCommissionPct ?? 15;
    const totalSale = prod.sellingPrice * qty;
    setForm((prev) => ({
      ...prev,
      productId: prod.id,
      productName: prod.name,
      sku: prod.sku,
      sellingPrice: String(prod.sellingPrice),
      productPurchaseCost: String(round2(prod.purchasePrice * qty)),
      marketplaceCommission: String(round2((totalSale * commPct) / 100)),
    }));
  };

  const handleAccountChange = (accId: string) => {
    const acc = sellerAccountMap.get(accId);
    const qty = Math.max(1, Number(form.quantity) || 1);
    const sp = Number(form.sellingPrice) || 0;
    const commPct = acc?.defaultCommissionPct ?? 15;
    setForm((prev) => ({
      ...prev,
      sellerAccountId: accId,
      shippingCharge: acc ? String(acc.defaultShippingCharge) : prev.shippingCharge,
      marketplaceCommission: sp > 0 ? String(round2((sp * qty * commPct) / 100)) : prev.marketplaceCommission,
    }));
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const acc = sellerAccountMap.get(form.sellerAccountId);
    if (!acc) {
      setFormError('Select a valid Seller Account.');
      return;
    }
    const firm = firmMap.get(acc.firmId);
    if (!form.orderId.trim() || !form.productName.trim() || !form.sku.trim()) {
      setFormError('Order ID, Product Name, and SKU are required.');
      return;
    }

    const quantity = Math.max(1, Math.round(Number(form.quantity) || 1));
    const sellingPrice = round2(Math.max(0, Number(form.sellingPrice) || 0));
    const matchedProduct =
      products.find((p) => p.id === form.productId) ||
      products.find((p) => p.sku.toUpperCase() === form.sku.trim().toUpperCase());

    setSaving(true);
    try {
      const payload = {
        orderDate: form.orderDate,
        orderId: form.orderId.trim(),
        marketplace: acc.marketplace as Marketplace,
        firmId: acc.firmId,
        firmName: firm?.name || 'Firm',
        sellerAccountId: acc.id,
        sellerAccountName: acc.accountName,
        productId: matchedProduct?.id || '',
        productName: form.productName.trim(),
        sku: form.sku.trim().toUpperCase(),
        quantity,
        sellingPrice,
        productPurchaseCost: round2(Math.max(0, Number(form.productPurchaseCost) || 0)),
        shippingCharge: round2(Math.max(0, Number(form.shippingCharge) || 0)),
        marketplaceCommission: round2(Math.max(0, Number(form.marketplaceCommission) || 0)),
        otherPlatformFees: round2(Math.max(0, Number(form.otherPlatformFees) || 0)),
        orderStatus: form.orderStatus,
        paymentStatus: form.paymentStatus,
        remarks: form.remarks.trim(),
        source: 'manual' as const,
      };

      if (editingOrder) {
        await updateOrderRecord(dataCtx, editingOrder, payload, 'Edited order details');
        setFeedback(`Updated order ${editingOrder.orderId}.`);
      } else {
        const res = await createOrderDuplicateSafe(
          dataCtx,
          payload,
          matchedProduct,
          form.autoDeductStock
        );
        if (res.duplicate) {
          setFormError(
            `Duplicate prevented: Order "${form.orderId.trim()}" already exists for ${acc.marketplace} (${acc.accountName}). Edit the existing order to update its status.`
          );
          setSaving(false);
          return;
        }
        setFeedback(`Saved order ${payload.orderId}.`);
      }

      await refreshData();
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save order.');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!statusModalOrder) return;
    setSaving(true);
    try {
      await updateOrderRecord(
        dataCtx,
        statusModalOrder,
        { orderStatus: nextStatusValue },
        statusNote.trim() || `Status changed to ${nextStatusValue}`
      );
      await refreshData();
      setFeedback(`Order ${statusModalOrder.orderId} moved to ${nextStatusValue} (history recorded).`);
      setStatusModalOrder(null);
      setStatusNote('');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to update status.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await deleteOrderRecord(dataCtx, deleteTarget.id);
      await refreshData();
      setFeedback(`Deleted order ${deleteTarget.orderId}.`);
      setDeleteTarget(null);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to delete order.');
    } finally {
      setSaving(false);
    }
  };

  const buildExportRows = () =>
    visibleOrders.map((o) => ({
      'Order Date': formatDisplayDate(o.orderDate),
      'Order ID': o.orderId,
      Marketplace: o.marketplace,
      Firm: o.firmName,
      'Seller Account': o.sellerAccountName,
      'Product Name': o.productName,
      SKU: o.sku,
      Quantity: o.quantity,
      'Selling Price (INR)': o.sellingPrice,
      'Total Amount (INR)': o.totalAmount,
      'Purchase Cost (INR)': o.productPurchaseCost,
      'Shipping Charge (INR)': o.shippingCharge,
      'Commission (INR)': o.marketplaceCommission,
      'Other Fees (INR)': o.otherPlatformFees,
      'Order Status': o.orderStatus,
      'Payment Status': o.paymentStatus,
      Source: o.source === 'imported' ? 'Imported' : 'Manual',
      Remarks: o.remarks || '',
    }));

  const statusTextColor = (s: OrderStatus) => {
    switch (s) {
      case 'Delivered':
        return 'text-emerald-600 dark:text-emerald-400 font-semibold';
      case 'Shipped':
      case 'Packed':
      case 'Confirmed':
        return 'text-blue-600 dark:text-blue-400 font-medium';
      case 'New':
        return 'text-slate-800 dark:text-slate-200 font-medium';
      case 'Customer Returned':
        return 'text-amber-600 dark:text-amber-400 font-semibold';
      case 'RTO':
        return 'text-red-600 dark:text-red-400 font-semibold';
      case 'Cancelled':
        return 'text-slate-400 line-through';
    }
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search Order ID, SKU, Product..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as 'ALL' | OrderStatus);
              setPage(1);
            }}
            aria-label="Filter by order status"
            className="px-3 py-2 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100"
          >
            <option value="ALL">All Statuses</option>
            {ORDER_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            value={sourceFilter}
            onChange={(e) => {
              setSourceFilter(e.target.value as 'ALL' | 'manual' | 'imported');
              setPage(1);
            }}
            aria-label="Filter by record source"
            className="px-3 py-2 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100"
          >
            <option value="ALL">Manual & Imported</option>
            <option value="manual">Manual Entries</option>
            <option value="imported">Imported Records</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => exportToCSV(`orders_${getTodayIST()}.csv`, buildExportRows())}
            disabled={visibleOrders.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 rounded-lg whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={() => exportToExcel(`orders_${getTodayIST()}.xlsx`, 'Orders', buildExportRows())}
            disabled={visibleOrders.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 rounded-lg whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Excel
          </button>
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Add Order
          </button>
        </div>
      </div>

      {feedback && (
        <div className="px-4 py-2.5 rounded-lg bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-900 text-xs text-blue-800 dark:text-blue-200 flex items-center justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} className="font-semibold underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Orders Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>
            Showing <strong className="text-slate-800 dark:text-slate-200">{visibleOrders.length}</strong>{' '}
            unique orders (deduplicated by Marketplace + Seller Account + Order ID)
          </span>
          <span className="font-mono tabular-nums">
            Total Gross:{' '}
            <strong className="text-slate-900 dark:text-white">
              {formatINR(
                visibleOrders
                  .filter((o) => o.orderStatus !== 'Cancelled')
                  .reduce((s, o) => s + o.totalAmount, 0)
              )}
            </strong>
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
              <tr>
                <th className="px-3.5 py-3 font-semibold whitespace-nowrap">Date</th>
                <th className="px-3.5 py-3 font-semibold whitespace-nowrap">Order ID & Source</th>
                <th className="px-3.5 py-3 font-semibold whitespace-nowrap">Firm / Account</th>
                <th className="px-3.5 py-3 font-semibold">Product & SKU</th>
                <th className="px-3.5 py-3 font-semibold text-right">Qty</th>
                <th className="px-3.5 py-3 font-semibold text-right whitespace-nowrap">Total Sale</th>
                <th className="px-3.5 py-3 font-semibold text-right whitespace-nowrap">COGS</th>
                <th className="px-3.5 py-3 font-semibold text-right whitespace-nowrap">Charges</th>
                <th className="px-3.5 py-3 font-semibold whitespace-nowrap">Order Status</th>
                <th className="px-3.5 py-3 font-semibold whitespace-nowrap">Payment</th>
                <th className="px-3.5 py-3 font-semibold text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {paginatedOrders.length === 0 ? (
                <tr>
                  <td colSpan={11} className="px-6 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                    No orders match your filters. Click <strong>Add Order</strong> or import a CSV report.
                  </td>
                </tr>
              ) : (
                paginatedOrders.map((o) => {
                  const totalCharges =
                    (o.marketplaceCommission || 0) +
                    (o.shippingCharge || 0) +
                    (o.otherPlatformFees || 0);
                  return (
                    <tr
                      key={o.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="px-3.5 py-3 font-mono tabular-nums whitespace-nowrap text-slate-700 dark:text-slate-300">
                        {formatDisplayDate(o.orderDate)}
                      </td>
                      <td className="px-3.5 py-3">
                        <div className="font-mono font-semibold text-slate-900 dark:text-white">
                          {o.orderId}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {o.marketplace} · {o.source === 'imported' ? 'Imported' : 'Manual'}
                        </div>
                      </td>
                      <td className="px-3.5 py-3">
                        <div className="font-medium text-slate-800 dark:text-slate-200">
                          {o.sellerAccountName}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {o.firmName}
                        </div>
                      </td>
                      <td className="px-3.5 py-3 max-w-[220px]">
                        <div className="font-medium text-slate-900 dark:text-white truncate">
                          {o.productName}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          SKU: {o.sku}
                        </div>
                      </td>
                      <td className="px-3.5 py-3 text-right font-mono tabular-nums">
                        {formatIndianNumber(o.quantity)}
                      </td>
                      <td className="px-3.5 py-3 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-white">
                        {formatINR(o.totalAmount)}
                      </td>
                      <td className="px-3.5 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {formatINR(o.productPurchaseCost)}
                      </td>
                      <td className="px-3.5 py-3 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400">
                        {formatINR(totalCharges)}
                      </td>
                      <td className="px-3.5 py-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setStatusModalOrder(o);
                            setNextStatusValue(o.orderStatus);
                            setStatusNote('');
                          }}
                          className={`hover:underline text-left ${statusTextColor(o.orderStatus)}`}
                          title="Click to update order status (preserves history)"
                        >
                          {o.orderStatus}
                        </button>
                      </td>
                      <td className="px-3.5 py-3 whitespace-nowrap text-slate-600 dark:text-slate-300">
                        {o.paymentStatus}
                      </td>
                      <td className="px-3.5 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setHistoryOrder(o)}
                            className="p-1.5 text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 rounded"
                            title="View status history"
                          >
                            <History className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(o)}
                            className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white rounded"
                            title="Edit order"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(o)}
                            className="p-1.5 text-slate-500 hover:text-red-600 dark:hover:text-red-400 rounded"
                            title="Delete order"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
            <span className="text-slate-500 dark:text-slate-400 tabular-nums">
              Page {safePage} of {totalPages}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded-md disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded-md disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Add / Edit Order Modal */}
      <Modal
        open={modalOpen}
        title={editingOrder ? `Edit Order ${editingOrder.orderId}` : 'Add New Order'}
        subtitle="Unique check enforced on Marketplace + Seller Account + Order ID"
        onClose={() => setModalOpen(false)}
        maxWidthClass="max-w-3xl"
      >
        <form onSubmit={handleSubmitOrder} className="space-y-4">
          {formError && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Order Date *
              </label>
              <input
                type="date"
                required
                value={form.orderDate}
                onChange={(e) => setForm({ ...form, orderDate: e.target.value })}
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
                disabled={Boolean(editingOrder)}
                value={form.orderId}
                onChange={(e) => setForm({ ...form, orderId: e.target.value })}
                placeholder="e.g. 408-1234567-8901234"
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Seller Account (Firm · Marketplace) *
              </label>
              <select
                required
                disabled={Boolean(editingOrder)}
                value={form.sellerAccountId}
                onChange={(e) => handleAccountChange(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-60"
              >
                {sellerAccounts.map((a) => {
                  const f = firms.find((x) => x.id === a.firmId);
                  return (
                    <option key={a.id} value={a.id}>
                      {a.accountName} ({f?.name || 'Firm'} · {a.marketplace})
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Link Existing Product (Optional)
              </label>
              <select
                value={form.productId}
                onChange={(e) => handleSelectProduct(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                <option value="">Manual entry</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.sku} — {p.name}
                  </option>
                ))}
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

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Quantity *
              </label>
              <input
                type="number"
                min={1}
                required
                value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Unit Selling Price (₹) *
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                required
                value={form.sellingPrice}
                onChange={(e) => setForm({ ...form, sellingPrice: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Total Purchase Cost (₹)
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={form.productPurchaseCost}
                onChange={(e) => setForm({ ...form, productPurchaseCost: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Shipping Charge (₹)
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={form.shippingCharge}
                onChange={(e) => setForm({ ...form, shippingCharge: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Marketplace Commission (₹)
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={form.marketplaceCommission}
                onChange={(e) => setForm({ ...form, marketplaceCommission: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Other Platform Fees (₹)
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={form.otherPlatformFees}
                onChange={(e) => setForm({ ...form, otherPlatformFees: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Order Status *
              </label>
              <select
                value={form.orderStatus}
                onChange={(e) => setForm({ ...form, orderStatus: e.target.value as OrderStatus })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                {ORDER_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Payment Status *
              </label>
              <select
                value={form.paymentStatus}
                onChange={(e) => setForm({ ...form, paymentStatus: e.target.value as PaymentStatus })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                {PAYMENT_STATUSES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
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
              placeholder="Optional order notes or courier tracking reference"
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>

          {!editingOrder && (
            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                checked={form.autoDeductStock}
                onChange={(e) => setForm({ ...form, autoDeductStock: e.target.checked })}
                className="rounded border-slate-300"
              />
              Automatically deduct quantity from matching product stock and record stock movement
            </label>
          )}

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg"
            >
              {saving ? 'Saving...' : editingOrder ? 'Save Changes' : 'Create Order'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Quick Status Transition Modal */}
      <Modal
        open={Boolean(statusModalOrder)}
        title={`Update Status — ${statusModalOrder?.orderId || ''}`}
        subtitle="Status transitions are logged in history without creating duplicate orders"
        onClose={() => setStatusModalOrder(null)}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleStatusUpdate} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              New Order Status
            </label>
            <select
              value={nextStatusValue}
              onChange={(e) => setNextStatusValue(e.target.value as OrderStatus)}
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
            >
              {ORDER_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Transition Note (Optional)
            </label>
            <input
              type="text"
              value={statusNote}
              onChange={(e) => setStatusNote(e.target.value)}
              placeholder="e.g. Dispatched via Easy Ship / Delivered to customer"
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setStatusModalOrder(null)}
              className="px-4 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
            >
              {saving ? 'Updating...' : 'Update Status'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Order Status History Modal */}
      <Modal
        open={Boolean(historyOrder)}
        title={`Order History — ${historyOrder?.orderId || ''}`}
        subtitle={`${historyOrder?.firmName || ''} · ${historyOrder?.sellerAccountName || ''} (${historyOrder?.marketplace || ''})`}
        onClose={() => setHistoryOrder(null)}
        maxWidthClass="max-w-lg"
      >
        {historyOrder && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 text-xs p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
              <div>
                <span className="text-slate-500 dark:text-slate-400">Product:</span>{' '}
                <span className="font-medium text-slate-900 dark:text-white">
                  {historyOrder.productName} ({historyOrder.sku})
                </span>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400">Amount:</span>{' '}
                <span className="font-mono font-semibold text-slate-900 dark:text-white">
                  {formatINR(historyOrder.totalAmount)}
                </span>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400">Current Status:</span>{' '}
                <span className="font-semibold text-blue-600 dark:text-blue-400">
                  {historyOrder.orderStatus}
                </span>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400">Source:</span>{' '}
                <span>{historyOrder.source === 'imported' ? 'Imported Report' : 'Manual Entry'}</span>
              </div>
            </div>

            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Status Timeline ({historyOrder.statusHistory?.length || 0} events)
              </h3>
              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                {(historyOrder.statusHistory || []).map((entry, idx) => (
                  <div key={idx} className="px-3.5 py-2.5 flex items-start justify-between gap-3 text-xs">
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">{entry.status}</p>
                      {entry.note && (
                        <p className="text-slate-500 dark:text-slate-400 mt-0.5">{entry.note}</p>
                      )}
                    </div>
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {entry.changedAt}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Order"
        message={`Are you sure you want to permanently delete Order ${deleteTarget?.orderId} (${deleteTarget?.sellerAccountName})? This cannot be undone.`}
        loading={saving}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
