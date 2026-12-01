import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  Download,
  Edit2,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { useBusinessData } from '../context/BusinessDataContext';
import {
  adjustProductStock,
  createProduct,
  deleteProduct,
  updateProduct,
} from '../services/dataStore';
import type { Marketplace, Product, StockMovementType } from '../types/models';
import { buildProductPerformance } from '../utils/accountingEngine';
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

type TabKey = 'catalog' | 'movements' | 'performance';

export function ProductsInventory() {
  const {
    dataCtx,
    firms,
    sellerAccounts,
    filteredProducts,
    filteredStockMovements,
    filteredOrders,
    filteredReturns,
    firmMap,
    sellerAccountMap,
    settings,
    refreshData,
  } = useBusinessData();

  const [tab, setTab] = useState<TabKey>('catalog');
  const [searchQuery, setSearchQuery] = useState('');
  const [stockFilter, setStockFilter] = useState<'ALL' | 'LOW' | 'OUT'>('ALL');

  const [prodModalOpen, setProdModalOpen] = useState(false);
  const [editingProd, setEditingProd] = useState<Product | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);

  const [stockModalProd, setStockModalProd] = useState<Product | null>(null);
  const [stockForm, setStockForm] = useState({
    movementType: 'Stock In' as StockMovementType,
    quantity: '1',
    date: getTodayIST(),
    reason: '',
    referenceId: '',
  });

  const [prodForm, setProdForm] = useState({
    name: '',
    sku: '',
    category: 'General',
    purchasePrice: '',
    sellingPrice: '',
    openingStock: '0',
    currentStock: '0',
    reorderLevel: String(settings.lowStockDefaultThreshold || 10),
    marketplace: 'Both' as Marketplace | 'Both',
    firmId: firms[0]?.id || '',
    sellerAccountId: '',
    description: '',
  });

  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const summary = useMemo(() => {
    const totalSkus = filteredProducts.length;
    const totalCurrent = filteredProducts.reduce((s, p) => s + (p.currentStock || 0), 0);
    const totalDamaged = filteredProducts.reduce((s, p) => s + (p.damagedStock || 0), 0);
    const totalReturned = filteredProducts.reduce((s, p) => s + (p.returnedStock || 0), 0);
    const lowStock = filteredProducts.filter(
      (p) => p.currentStock > 0 && p.currentStock <= p.reorderLevel
    ).length;
    const outOfStock = filteredProducts.filter((p) => p.currentStock === 0).length;
    const stockValuation = round2(
      filteredProducts.reduce((s, p) => s + (p.currentStock || 0) * (p.purchasePrice || 0), 0)
    );
    return { totalSkus, totalCurrent, totalDamaged, totalReturned, lowStock, outOfStock, stockValuation };
  }, [filteredProducts]);

  const visibleProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return filteredProducts.filter((p) => {
      if (stockFilter === 'LOW' && !(p.currentStock > 0 && p.currentStock <= p.reorderLevel)) {
        return false;
      }
      if (stockFilter === 'OUT' && p.currentStock !== 0) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [filteredProducts, searchQuery, stockFilter]);

  const performanceRows = useMemo(
    () =>
      buildProductPerformance({
        products: filteredProducts,
        orders: filteredOrders,
        returns: filteredReturns,
      }),
    [filteredProducts, filteredOrders, filteredReturns]
  );

  const openAddProduct = () => {
    setEditingProd(null);
    setFormError(null);
    setProdForm({
      name: '',
      sku: '',
      category: 'General',
      purchasePrice: '',
      sellingPrice: '',
      openingStock: '0',
      currentStock: '0',
      reorderLevel: String(settings.lowStockDefaultThreshold || 10),
      marketplace: 'Both',
      firmId: firms[0]?.id || '',
      sellerAccountId: '',
      description: '',
    });
    setProdModalOpen(true);
  };

  const openEditProduct = (p: Product) => {
    setEditingProd(p);
    setFormError(null);
    setProdForm({
      name: p.name,
      sku: p.sku,
      category: p.category || 'General',
      purchasePrice: String(p.purchasePrice),
      sellingPrice: String(p.sellingPrice),
      openingStock: String(p.openingStock),
      currentStock: String(p.currentStock),
      reorderLevel: String(p.reorderLevel),
      marketplace: p.marketplace,
      firmId: p.firmId,
      sellerAccountId: p.sellerAccountId || '',
      description: p.description || '',
    });
    setProdModalOpen(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!prodForm.name.trim() || !prodForm.sku.trim() || !prodForm.firmId) {
      setFormError('Product Name, SKU, and Firm are required.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: prodForm.name.trim(),
        sku: prodForm.sku.trim().toUpperCase(),
        category: prodForm.category.trim() || 'General',
        purchasePrice: round2(Math.max(0, Number(prodForm.purchasePrice) || 0)),
        sellingPrice: round2(Math.max(0, Number(prodForm.sellingPrice) || 0)),
        openingStock: Math.max(0, Math.round(Number(prodForm.openingStock) || 0)),
        currentStock: Math.max(
          0,
          Math.round(
            Number(editingProd ? prodForm.currentStock : prodForm.openingStock) || 0
          )
        ),
        reorderLevel: Math.max(0, Math.round(Number(prodForm.reorderLevel) || 5)),
        marketplace: prodForm.marketplace,
        firmId: prodForm.firmId,
        sellerAccountId: prodForm.sellerAccountId,
        description: prodForm.description.trim(),
      };

      if (editingProd) {
        await updateProduct(dataCtx, editingProd.id, payload);
        setFeedback(`Updated product ${payload.sku}.`);
      } else {
        await createProduct(dataCtx, payload);
        setFeedback(`Added product ${payload.sku} with opening stock ${payload.openingStock}.`);
      }
      await refreshData();
      setProdModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save product.');
    } finally {
      setSaving(false);
    }
  };

  const handleStockAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stockModalProd) return;
    setSaving(true);
    try {
      await adjustProductStock(dataCtx, stockModalProd, {
        movementType: stockForm.movementType,
        quantity: Math.max(1, Math.round(Number(stockForm.quantity) || 1)),
        date: stockForm.date,
        reason: stockForm.reason.trim() || stockForm.movementType,
        referenceId: stockForm.referenceId.trim(),
      });
      await refreshData();
      setFeedback(`Recorded ${stockForm.movementType} for ${stockModalProd.sku}.`);
      setStockModalProd(null);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to update stock.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteProduct = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await deleteProduct(dataCtx, deleteTarget.id);
      await refreshData();
      setFeedback(`Deleted product ${deleteTarget.sku}.`);
      setDeleteTarget(null);
    } finally {
      setSaving(false);
    }
  };

  const exportRows = () =>
    visibleProducts.map((p) => ({
      'Product Name': p.name,
      SKU: p.sku,
      Category: p.category,
      Firm: firmMap.get(p.firmId)?.name || '',
      'Seller Account': sellerAccountMap.get(p.sellerAccountId)?.accountName || 'All Accounts',
      Marketplace: p.marketplace,
      'Purchase Price (INR)': p.purchasePrice,
      'Selling Price (INR)': p.sellingPrice,
      'Opening Stock': p.openingStock,
      'Current Stock': p.currentStock,
      'Damaged Stock': p.damagedStock,
      'Returned Stock': p.returnedStock,
      'Reorder Level': p.reorderLevel,
    }));

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-7 gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Total Products</p>
          <p className="mt-1.5 text-xl font-bold font-mono tabular-nums">{formatIndianNumber(summary.totalSkus)}</p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Current Stock</p>
          <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
            {formatIndianNumber(summary.totalCurrent)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Stock Valuation</p>
          <p className="mt-1.5 text-lg font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
            {formatINR(summary.stockValuation, false)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Returned Stock</p>
          <p className="mt-1.5 text-xl font-bold font-mono tabular-nums">{formatIndianNumber(summary.totalReturned)}</p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Damaged Stock</p>
          <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-red-600 dark:text-red-400">
            {formatIndianNumber(summary.totalDamaged)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Low Stock Alerts</p>
          <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
            {formatIndianNumber(summary.lowStock)}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Out of Stock</p>
          <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-red-600 dark:text-red-400">
            {formatIndianNumber(summary.outOfStock)}
          </p>
        </div>
      </div>

      {/* Tabs + Action Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg">
            {[
              { key: 'catalog', label: 'Products & Stock' },
              { key: 'movements', label: `Stock Movements (${filteredStockMovements.length})` },
              { key: 'performance', label: 'Product Sales & Profit' },
            ].map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key as TabKey)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  tab === item.key
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {tab === 'catalog' && (
            <>
              <div className="relative min-w-[200px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search SKU, Product, Category..."
                  className="w-full pl-9 pr-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>
              <select
                value={stockFilter}
                onChange={(e) => setStockFilter(e.target.value as 'ALL' | 'LOW' | 'OUT')}
                className="px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                <option value="ALL">All Stock Levels</option>
                <option value="LOW">Low Stock Only</option>
                <option value="OUT">Out of Stock Only</option>
              </select>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => exportToCSV(`products_${getTodayIST()}.csv`, exportRows())}
            disabled={visibleProducts.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
          <button
            type="button"
            onClick={() => exportToExcel(`products_${getTodayIST()}.xlsx`, 'Products', exportRows())}
            disabled={visibleProducts.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" /> Excel
          </button>
          <button
            type="button"
            onClick={openAddProduct}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg whitespace-nowrap"
          >
            <Plus className="w-4 h-4" /> Add Product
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

      {/* TAB 1: Products & Stock */}
      {tab === 'catalog' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3 font-semibold">Product & SKU</th>
                  <th className="px-4 py-3 font-semibold">Firm / Account</th>
                  <th className="px-4 py-3 font-semibold text-right">Purchase</th>
                  <th className="px-4 py-3 font-semibold text-right">Selling</th>
                  <th className="px-4 py-3 font-semibold text-right">Opening</th>
                  <th className="px-4 py-3 font-semibold text-right">Current</th>
                  <th className="px-4 py-3 font-semibold text-right">Returned</th>
                  <th className="px-4 py-3 font-semibold text-right">Damaged</th>
                  <th className="px-4 py-3 font-semibold text-right">Stock Actions</th>
                  <th className="px-4 py-3 font-semibold text-right">Edit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {visibleProducts.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-6 py-12 text-center text-sm text-slate-500">
                      No products found. Click <strong>Add Product</strong> to create your SKU catalog.
                    </td>
                  </tr>
                ) : (
                  visibleProducts.map((p) => {
                    const isOut = p.currentStock === 0;
                    const isLow = p.currentStock > 0 && p.currentStock <= p.reorderLevel;
                    return (
                      <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3 max-w-[230px]">
                          <div className="font-medium text-slate-900 dark:text-white truncate">
                            {p.name}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            {p.sku} · {p.category} · {p.marketplace}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="text-slate-800 dark:text-slate-200">
                            {firmMap.get(p.firmId)?.name || '—'}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {sellerAccountMap.get(p.sellerAccountId)?.accountName || 'All Accounts'}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          {formatINR(p.purchasePrice)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          {formatINR(p.sellingPrice)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500">
                          {formatIndianNumber(p.openingStock)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold">
                          <span
                            className={
                              isOut
                                ? 'text-red-600 dark:text-red-400'
                                : isLow
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-emerald-600 dark:text-emerald-400'
                            }
                          >
                            {formatIndianNumber(p.currentStock)}
                          </span>
                          {(isOut || isLow) && (
                            <span className="block text-[10px] font-sans font-medium">
                              {isOut ? 'Out of stock' : `Low (≤${p.reorderLevel})`}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          {formatIndianNumber(p.returnedStock || 0)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-red-600 dark:text-red-400">
                          {formatIndianNumber(p.damagedStock || 0)}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setStockModalProd(p);
                                setStockForm({
                                  movementType: 'Stock In',
                                  quantity: '10',
                                  date: getTodayIST(),
                                  reason: 'Supplier purchase / restock',
                                  referenceId: '',
                                });
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 rounded"
                            >
                              <ArrowUpCircle className="w-3 h-3" /> In
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setStockModalProd(p);
                                setStockForm({
                                  movementType: 'Stock Out',
                                  quantity: '1',
                                  date: getTodayIST(),
                                  reason: 'Manual dispatch / removal',
                                  referenceId: '',
                                });
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 rounded"
                            >
                              <ArrowDownCircle className="w-3 h-3" /> Out
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setStockModalProd(p);
                                setStockForm({
                                  movementType: 'Damaged',
                                  quantity: '1',
                                  date: getTodayIST(),
                                  reason: 'Warehouse / transit damage',
                                  referenceId: '',
                                });
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 hover:bg-red-100 rounded"
                            >
                              <AlertTriangle className="w-3 h-3" /> Dmg
                            </button>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openEditProduct(p)}
                            className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white"
                            title="Edit product"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(p)}
                            className="p-1.5 text-slate-500 hover:text-red-600"
                            title="Delete product"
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
      )}

      {/* TAB 2: Stock Movements */}
      {tab === 'movements' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3 font-semibold">Date</th>
                  <th className="px-4 py-3 font-semibold">Product & SKU</th>
                  <th className="px-4 py-3 font-semibold">Movement Type</th>
                  <th className="px-4 py-3 font-semibold text-right">Qty Delta</th>
                  <th className="px-4 py-3 font-semibold text-right">Prev → New Stock</th>
                  <th className="px-4 py-3 font-semibold">Reason & Reference</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredStockMovements.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-10 text-center text-slate-500">
                      No stock movements recorded in the selected date range.
                    </td>
                  </tr>
                ) : (
                  filteredStockMovements.map((m) => (
                    <tr key={m.id}>
                      <td className="px-4 py-3 font-mono tabular-nums whitespace-nowrap">
                        {formatDisplayDate(m.date)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900 dark:text-white">{m.productName}</div>
                        <div className="font-mono text-[11px] text-slate-500">{m.sku}</div>
                      </td>
                      <td className="px-4 py-3 font-medium">{m.movementType}</td>
                      <td
                        className={`px-4 py-3 text-right font-mono tabular-nums font-semibold ${
                          m.quantityDelta > 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : m.quantityDelta < 0
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-slate-500'
                        }`}
                      >
                        {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {m.previousStock} → {m.newStock}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                        {m.reason}
                        {m.referenceId ? ` (Ref: ${m.referenceId})` : ''}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: Product-wise Sales, Returns & Profit */}
      {tab === 'performance' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3 font-semibold">Product & SKU</th>
                  <th className="px-4 py-3 font-semibold text-right">Units Sold</th>
                  <th className="px-4 py-3 font-semibold text-right">Gross Sales</th>
                  <th className="px-4 py-3 font-semibold text-right">Cust. Returns</th>
                  <th className="px-4 py-3 font-semibold text-right">RTO</th>
                  <th className="px-4 py-3 font-semibold text-right">Refunds</th>
                  <th className="px-4 py-3 font-semibold text-right">Product Cost</th>
                  <th className="px-4 py-3 font-semibold text-right">Platform Fees</th>
                  <th className="px-4 py-3 font-semibold text-right">Est. Profit</th>
                  <th className="px-4 py-3 font-semibold text-right">Stock</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {performanceRows.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-6 py-10 text-center text-slate-500">
                      Add products and orders to view SKU-wise sales, returns, and profit.
                    </td>
                  </tr>
                ) : (
                  performanceRows.map((row) => (
                    <tr key={row.sku} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900 dark:text-white">{row.productName}</div>
                        <div className="font-mono text-[11px] text-slate-500">{row.sku}</div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {formatIndianNumber(row.unitsSold)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {formatINR(row.grossSales)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-amber-600 dark:text-amber-400">
                        {formatIndianNumber(row.returnCount)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-red-600 dark:text-red-400">
                        {formatIndianNumber(row.rtoCount)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {formatINR(row.refunds)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {formatINR(row.productCost)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {formatINR(row.marketplaceCharges)}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-mono font-semibold tabular-nums ${
                          row.estimatedProfit >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {formatINR(row.estimatedProfit)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {formatIndianNumber(row.currentStock)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add / Edit Product Modal */}
      <Modal
        open={prodModalOpen}
        title={editingProd ? `Edit Product — ${editingProd.sku}` : 'Add New Product'}
        onClose={() => setProdModalOpen(false)}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSaveProduct} className="space-y-4">
          {formError && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Product Name *
              </label>
              <input
                type="text"
                required
                value={prodForm.name}
                onChange={(e) => setProdForm({ ...prodForm, name: e.target.value })}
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
                value={prodForm.sku}
                onChange={(e) => setProdForm({ ...prodForm, sku: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono uppercase bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Category
              </label>
              <input
                type="text"
                value={prodForm.category}
                onChange={(e) => setProdForm({ ...prodForm, category: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Firm *
              </label>
              <select
                required
                value={prodForm.firmId}
                onChange={(e) => setProdForm({ ...prodForm, firmId: e.target.value })}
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
                value={prodForm.sellerAccountId}
                onChange={(e) => setProdForm({ ...prodForm, sellerAccountId: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                <option value="">All Accounts under Firm</option>
                {sellerAccounts
                  .filter((a) => !prodForm.firmId || a.firmId === prodForm.firmId)
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.accountName} ({a.marketplace})
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Purchase Price (₹) *
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                required
                value={prodForm.purchasePrice}
                onChange={(e) => setProdForm({ ...prodForm, purchasePrice: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Selling Price (₹) *
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                required
                value={prodForm.sellingPrice}
                onChange={(e) => setProdForm({ ...prodForm, sellingPrice: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {editingProd ? 'Current Stock' : 'Opening Stock'}
              </label>
              <input
                type="number"
                min={0}
                value={editingProd ? prodForm.currentStock : prodForm.openingStock}
                onChange={(e) =>
                  setProdForm(
                    editingProd
                      ? { ...prodForm, currentStock: e.target.value }
                      : { ...prodForm, openingStock: e.target.value }
                  )
                }
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Low Stock Alert
              </label>
              <input
                type="number"
                min={0}
                value={prodForm.reorderLevel}
                onChange={(e) => setProdForm({ ...prodForm, reorderLevel: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Marketplace
              </label>
              <select
                value={prodForm.marketplace}
                onChange={(e) =>
                  setProdForm({ ...prodForm, marketplace: e.target.value as Marketplace | 'Both' })
                }
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                <option value="Both">Both (Amazon & Flipkart)</option>
                <option value="Amazon">Amazon</option>
                <option value="Flipkart">Flipkart</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Product Description
              </label>
              <input
                type="text"
                value={prodForm.description}
                onChange={(e) => setProdForm({ ...prodForm, description: e.target.value })}
                placeholder="HSN, variant specs, or supplier details"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setProdModalOpen(false)}
              className="px-4 py-2 text-sm font-medium border border-slate-300 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
            >
              {saving ? 'Saving...' : editingProd ? 'Update Product' : 'Add Product'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Stock Movement Modal */}
      <Modal
        open={Boolean(stockModalProd)}
        title={`Stock Update — ${stockModalProd?.sku || ''}`}
        subtitle={`Current Stock: ${stockModalProd?.currentStock ?? 0} units`}
        onClose={() => setStockModalProd(null)}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleStockAdjustment} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Movement Type
              </label>
              <select
                value={stockForm.movementType}
                onChange={(e) =>
                  setStockForm({ ...stockForm, movementType: e.target.value as StockMovementType })
                }
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                <option value="Stock In">Stock In (+)</option>
                <option value="Stock Out">Stock Out (-)</option>
                <option value="Damaged">Damaged Stock (-)</option>
                <option value="Returned">Returned Stock (+)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Quantity *
              </label>
              <input
                type="number"
                min={1}
                required
                value={stockForm.quantity}
                onChange={(e) => setStockForm({ ...stockForm, quantity: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Date *
              </label>
              <input
                type="date"
                required
                value={stockForm.date}
                onChange={(e) => setStockForm({ ...stockForm, date: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Reference (Optional)
              </label>
              <input
                type="text"
                value={stockForm.referenceId}
                onChange={(e) => setStockForm({ ...stockForm, referenceId: e.target.value })}
                placeholder="PO / Invoice / Order ID"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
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
              value={stockForm.reason}
              onChange={(e) => setStockForm({ ...stockForm, reason: e.target.value })}
              placeholder="e.g. Received supplier lot #12"
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setStockModalProd(null)}
              className="px-4 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
            >
              {saving ? 'Updating...' : 'Record Movement'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Product"
        message={`Delete product ${deleteTarget?.name} (${deleteTarget?.sku})? Existing orders will retain their snapshots.`}
        loading={saving}
        onConfirm={() => void handleDeleteProduct()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
