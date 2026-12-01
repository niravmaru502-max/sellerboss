import React, { useMemo, useState } from 'react';
import { BookOpen, Download, FileSpreadsheet, Printer } from 'lucide-react';
import { useBusinessData } from '../context/BusinessDataContext';
import type { MarketplaceFilter } from '../types/models';
import { buildDailyRegisterRows, matchesScope } from '../utils/accountingEngine';
import { exportTableToPDF, exportToExcel } from '../utils/exportUtils';
import {
  formatDisplayDate,
  formatINR,
  getNowTimestampIST,
  getPresetDateRange,
  isDateInRange,
  round2,
} from '../utils/formatters';

type RegisterTab = 'daily' | 'orders' | 'returns' | 'expenses' | 'settlements';

const REGISTER_TABS: Array<{ id: RegisterTab; label: string; title: string }> = [
  { id: 'daily', label: 'Daily Register', title: 'Daily Business Summary Register' },
  { id: 'orders', label: 'Order Register', title: 'Order Register' },
  { id: 'returns', label: 'Return & RTO Register', title: 'Return & RTO Register' },
  { id: 'expenses', label: 'Expense Register', title: 'Business Expense Register' },
  { id: 'settlements', label: 'Settlement Register', title: 'Marketplace Settlement Register' },
];

export function NotebookRegister() {
  const {
    firms,
    sellerAccounts,
    sellerAccountMap,
    firmMap,
    orders,
    returns,
    expenses,
    settlements,
    settings,
  } = useBusinessData();

  const defaultMonth = getPresetDateRange('thisMonth');

  const [activeTab, setActiveTab] = useState<RegisterTab>('daily');
  const [firmId, setFirmId] = useState<string>('ALL');
  const [marketplace, setMarketplace] = useState<MarketplaceFilter>('All');
  const [sellerAccountId, setSellerAccountId] = useState<string>('ALL');
  const [startDate, setStartDate] = useState<string>(defaultMonth.startDate);
  const [endDate, setEndDate] = useState<string>(defaultMonth.endDate);
  const [allTime, setAllTime] = useState<boolean>(false);
  const [blankRows, setBlankRows] = useState<number>(8);
  const [orientation, setOrientation] = useState<'landscape' | 'portrait'>('landscape');

  const localScope = useMemo(
    () => ({ firmId, marketplace, sellerAccountId }),
    [firmId, marketplace, sellerAccountId]
  );

  const localDateRange = useMemo(
    () => ({
      preset: allTime ? ('all' as const) : ('custom' as const),
      startDate,
      endDate,
    }),
    [allTime, startDate, endDate]
  );

  const availableAccounts = useMemo(
    () =>
      sellerAccounts.filter((acc) => {
        if (firmId !== 'ALL' && acc.firmId !== firmId) return false;
        if (marketplace !== 'All' && acc.marketplace !== marketplace) return false;
        return true;
      }),
    [sellerAccounts, firmId, marketplace]
  );

  const scopedOrders = useMemo(
    () =>
      orders.filter(
        (o) => matchesScope(o, localScope, sellerAccountMap) && isDateInRange(o.orderDate, localDateRange)
      ),
    [orders, localScope, sellerAccountMap, localDateRange]
  );

  const scopedReturns = useMemo(
    () =>
      returns.filter(
        (r) => matchesScope(r, localScope, sellerAccountMap) && isDateInRange(r.returnDate, localDateRange)
      ),
    [returns, localScope, sellerAccountMap, localDateRange]
  );

  const scopedExpenses = useMemo(
    () =>
      expenses.filter(
        (e) =>
          matchesScope(e, localScope, sellerAccountMap) && isDateInRange(e.expenseDate, localDateRange)
      ),
    [expenses, localScope, sellerAccountMap, localDateRange]
  );

  const scopedSettlements = useMemo(
    () =>
      settlements.filter(
        (s) =>
          matchesScope(s, localScope, sellerAccountMap) &&
          isDateInRange(s.settlementDate, localDateRange)
      ),
    [settlements, localScope, sellerAccountMap, localDateRange]
  );

  const dailyRows = useMemo(
    () =>
      buildDailyRegisterRows({
        orders: scopedOrders,
        returns: scopedReturns,
        expenses: scopedExpenses,
        settlements: scopedSettlements,
        firms,
        sellerAccounts,
      }),
    [scopedOrders, scopedReturns, scopedExpenses, scopedSettlements, firms, sellerAccounts]
  );

  const scopeSummaryText = useMemo(() => {
    const fLabel = firmId === 'ALL' ? 'All Firms' : firmMap.get(firmId)?.name || 'Selected Firm';
    const mLabel = marketplace === 'All' ? 'All Marketplaces' : marketplace;
    const aLabel =
      sellerAccountId === 'ALL'
        ? 'All Accounts'
        : sellerAccountMap.get(sellerAccountId)?.accountName || 'Selected Account';
    return `${fLabel} • ${mLabel} • ${aLabel}`;
  }, [firmId, marketplace, sellerAccountId, firmMap, sellerAccountMap]);

  const periodText = allTime
    ? 'All Dates'
    : `${formatDisplayDate(startDate)} to ${formatDisplayDate(endDate)}`;

  const currentTabMeta = REGISTER_TABS.find((t) => t.id === activeTab) || REGISTER_TABS[0];

  const tableSpec = useMemo(() => {
    if (activeTab === 'daily') {
      const columns = [
        'Date',
        'Firm / Account',
        'Mkt',
        'New',
        'Ship',
        'Deliv',
        'Canc',
        'Ret',
        'RTO',
        'Sales (₹)',
        'Expenses (₹)',
        'Settlement (₹)',
        'Remarks',
      ];
      const rows = dailyRows.map((r) => [
        formatDisplayDate(r.date),
        `${r.firmName} — ${r.sellerAccountName}`,
        r.marketplace,
        r.newOrders,
        r.shipped,
        r.delivered,
        r.cancelled,
        r.customerReturns,
        r.rto,
        formatINR(r.salesAmount),
        formatINR(r.expenses),
        formatINR(r.settlementReceived),
        r.remarks || '',
      ]);
      const totals = [
        'TOTAL',
        `${dailyRows.length} entries`,
        '',
        dailyRows.reduce((s, r) => s + r.newOrders, 0),
        dailyRows.reduce((s, r) => s + r.shipped, 0),
        dailyRows.reduce((s, r) => s + r.delivered, 0),
        dailyRows.reduce((s, r) => s + r.cancelled, 0),
        dailyRows.reduce((s, r) => s + r.customerReturns, 0),
        dailyRows.reduce((s, r) => s + r.rto, 0),
        formatINR(round2(dailyRows.reduce((s, r) => s + r.salesAmount, 0))),
        formatINR(round2(dailyRows.reduce((s, r) => s + r.expenses, 0))),
        formatINR(round2(dailyRows.reduce((s, r) => s + r.settlementReceived, 0))),
        '',
      ];
      return { columns, rows, totals };
    }

    if (activeTab === 'orders') {
      const columns = [
        'Date',
        'Order ID',
        'Firm / Account',
        'Mkt',
        'Product & SKU',
        'Qty',
        'Sale (₹)',
        'Cost (₹)',
        'Mkt Fees (₹)',
        'Status',
        'Payment',
        'Remarks',
      ];
      const rows = scopedOrders.map((o) => {
        const fees = round2(
          (o.marketplaceCommission || 0) + (o.shippingCharge || 0) + (o.otherPlatformFees || 0)
        );
        return [
          formatDisplayDate(o.orderDate),
          o.orderId,
          `${o.firmName} / ${o.sellerAccountName}`,
          o.marketplace,
          `${o.productName} (${o.sku})`,
          o.quantity,
          formatINR(o.totalAmount),
          formatINR(o.productPurchaseCost),
          formatINR(fees),
          o.orderStatus,
          o.paymentStatus,
          o.remarks || '',
        ];
      });
      const totalFees = round2(
        scopedOrders.reduce(
          (s, o) =>
            s + (o.marketplaceCommission || 0) + (o.shippingCharge || 0) + (o.otherPlatformFees || 0),
          0
        )
      );
      const totals = [
        'TOTAL',
        `${scopedOrders.length} orders`,
        '',
        '',
        '',
        scopedOrders.reduce((s, o) => s + o.quantity, 0),
        formatINR(round2(scopedOrders.reduce((s, o) => s + o.totalAmount, 0))),
        formatINR(round2(scopedOrders.reduce((s, o) => s + o.productPurchaseCost, 0))),
        formatINR(totalFees),
        '',
        '',
        '',
      ];
      return { columns, rows, totals };
    }

    if (activeTab === 'returns') {
      const columns = [
        'Return Date',
        'Order ID',
        'Firm / Account',
        'Type',
        'Product & SKU',
        'Qty',
        'Condition',
        'Disposition',
        'Refund (₹)',
        'Ret. Ship (₹)',
        'Damaged Loss (₹)',
        'Remarks',
      ];
      const rows = scopedReturns.map((r) => [
        formatDisplayDate(r.returnDate),
        r.orderId,
        `${r.firmName} / ${r.sellerAccountName}`,
        r.returnType,
        `${r.productName} (${r.sku})`,
        r.returnedQuantity,
        r.productCondition,
        r.inventoryDisposition,
        formatINR(r.refundAmount),
        formatINR(r.returnShippingCharges),
        formatINR(r.damagedLoss),
        r.remarks || r.returnReason || '',
      ]);
      const totals = [
        'TOTAL',
        `${scopedReturns.length} records`,
        '',
        '',
        '',
        scopedReturns.reduce((s, r) => s + r.returnedQuantity, 0),
        '',
        '',
        formatINR(round2(scopedReturns.reduce((s, r) => s + r.refundAmount, 0))),
        formatINR(round2(scopedReturns.reduce((s, r) => s + r.returnShippingCharges, 0))),
        formatINR(round2(scopedReturns.reduce((s, r) => s + r.damagedLoss, 0))),
        '',
      ];
      return { columns, rows, totals };
    }

    if (activeTab === 'expenses') {
      const columns = [
        'Date',
        'Firm',
        'Account',
        'Category',
        'Description',
        'Payment Method',
        'Invoice #',
        'Amount (₹)',
        'Notes',
      ];
      const rows = scopedExpenses.map((e) => [
        formatDisplayDate(e.expenseDate),
        e.firmName,
        e.sellerAccountName || 'Firm-level',
        e.category,
        e.description,
        e.paymentMethod,
        e.invoiceNumber || '—',
        formatINR(e.amount),
        e.notes || '',
      ]);
      const totals = [
        'TOTAL',
        `${scopedExpenses.length} expenses`,
        '',
        '',
        '',
        '',
        '',
        formatINR(round2(scopedExpenses.reduce((s, e) => s + e.amount, 0))),
        '',
      ];
      return { columns, rows, totals };
    }

    // settlements
    const columns = [
      'Date',
      'Settlement ID',
      'Firm / Account',
      'Mkt',
      'Gross (₹)',
      'Refunds (₹)',
      'Charges & TDS (₹)',
      'Net Settlement (₹)',
      'Bank Credit (₹)',
      'Diff (₹)',
      'Bank Ref / Remarks',
    ];
    const rows = scopedSettlements.map((s) => {
      const deductions = round2(
        s.commission + s.shippingCharges + s.closingFees + s.otherMarketplaceCharges + s.tdsTcs
      );
      return [
        formatDisplayDate(s.settlementDate),
        s.settlementId,
        `${s.firmName} / ${s.sellerAccountName}`,
        s.marketplace,
        formatINR(s.grossOrderAmount),
        formatINR(s.refunds),
        formatINR(deductions),
        formatINR(s.netSettlement),
        formatINR(s.actualBankCredit),
        formatINR(s.difference),
        [s.paymentReference, s.remarks].filter(Boolean).join(' • '),
      ];
    });
    const totalDeductions = round2(
      scopedSettlements.reduce(
        (acc, s) =>
          acc + s.commission + s.shippingCharges + s.closingFees + s.otherMarketplaceCharges + s.tdsTcs,
        0
      )
    );
    const totals = [
      'TOTAL',
      `${scopedSettlements.length} settlements`,
      '',
      '',
      formatINR(round2(scopedSettlements.reduce((a, s) => a + s.grossOrderAmount, 0))),
      formatINR(round2(scopedSettlements.reduce((a, s) => a + s.refunds, 0))),
      formatINR(totalDeductions),
      formatINR(round2(scopedSettlements.reduce((a, s) => a + s.netSettlement, 0))),
      formatINR(round2(scopedSettlements.reduce((a, s) => a + s.actualBankCredit, 0))),
      formatINR(round2(scopedSettlements.reduce((a, s) => a + s.difference, 0))),
      '',
    ];
    return { columns, rows, totals };
  }, [activeTab, dailyRows, scopedOrders, scopedReturns, scopedExpenses, scopedSettlements]);

  const handlePrint = () => {
    window.print();
  };

  const handleExportPDF = () => {
    const emptyRows = Array.from({ length: blankRows }, () =>
      tableSpec.columns.map(() => '')
    );
    exportTableToPDF({
      filename: `${activeTab}_register_${allTime ? 'all' : `${startDate}_to_${endDate}`}`,
      title: `${settings.businessName || 'Seller Books'} — ${currentTabMeta.title}`,
      subtitle: `Scope: ${scopeSummaryText} | Period: ${periodText} | Printed: ${getNowTimestampIST()}`,
      columns: tableSpec.columns,
      rows: [...tableSpec.rows, ...emptyRows, tableSpec.totals],
      orientation,
    });
  };

  const handleExportExcel = () => {
    const objects = tableSpec.rows.map((r) => {
      const obj: Record<string, unknown> = {};
      tableSpec.columns.forEach((col, idx) => {
        obj[col] = r[idx];
      });
      return obj;
    });
    exportToExcel(
      `${activeTab}_register_${allTime ? 'all' : `${startDate}_to_${endDate}`}`,
      currentTabMeta.label,
      objects
    );
  };

  return (
    <div className="space-y-5">
      {/* Dynamic Print Page Orientation Rule */}
      <style>{`@media print { @page { size: A4 ${orientation}; margin: 10mm; } }`}</style>

      {/* Controls Header (Hidden on Print) */}
      <div className="no-print bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-blue-600" />
              Printable A4 Notebook & Daily Registers
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Format clean A4 sheets for physical filing, CA review, or daily handwritten notebook tracking.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
            >
              <Printer className="w-4 h-4" />
              Print Register (A4)
            </button>
            <button
              type="button"
              onClick={handleExportPDF}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors"
            >
              <Download className="w-4 h-4" />
              Export PDF
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Export Excel
            </button>
          </div>
        </div>

        {/* Register Type Tabs */}
        <div className="flex flex-wrap gap-1.5 border-b border-slate-200 dark:border-slate-800 pb-3">
          {REGISTER_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                activeTab === tab.id
                  ? 'bg-slate-900 dark:bg-blue-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Filter & Print Layout Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs">
          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Business Firm
            </label>
            <select
              value={firmId}
              onChange={(e) => {
                setFirmId(e.target.value);
                setSellerAccountId('ALL');
              }}
              className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100"
            >
              <option value="ALL">All Firms</option>
              {firms.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Marketplace
            </label>
            <select
              value={marketplace}
              onChange={(e) => {
                setMarketplace(e.target.value as MarketplaceFilter);
                setSellerAccountId('ALL');
              }}
              className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100"
            >
              <option value="All">All Marketplaces</option>
              <option value="Amazon">Amazon</option>
              <option value="Flipkart">Flipkart</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Seller Account
            </label>
            <select
              value={sellerAccountId}
              onChange={(e) => setSellerAccountId(e.target.value)}
              className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100"
            >
              <option value="ALL">All Accounts</option>
              {availableAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.accountName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              From Date
            </label>
            <input
              type="date"
              disabled={allTime}
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100 disabled:opacity-50"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              To Date
            </label>
            <input
              type="date"
              disabled={allTime}
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100 disabled:opacity-50"
            />
          </div>

          <div className="flex items-end gap-2">
            <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 py-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={allTime}
                onChange={(e) => setAllTime(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              All Dates
            </label>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 pt-1 border-t border-slate-100 dark:border-slate-800 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-slate-500 dark:text-slate-400">Blank Writing Rows:</span>
            <select
              value={blankRows}
              onChange={(e) => setBlankRows(Number(e.target.value))}
              className="px-2.5 py-1 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-100"
            >
              {[0, 5, 8, 12, 18, 25].map((n) => (
                <option key={n} value={n}>
                  {n} blank rows
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-slate-500 dark:text-slate-400">A4 Orientation:</span>
            <div className="inline-flex rounded-md border border-slate-300 dark:border-slate-700 overflow-hidden">
              <button
                type="button"
                onClick={() => setOrientation('landscape')}
                className={`px-2.5 py-1 font-medium ${
                  orientation === 'landscape'
                    ? 'bg-slate-900 dark:bg-blue-600 text-white'
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                Landscape
              </button>
              <button
                type="button"
                onClick={() => setOrientation('portrait')}
                className={`px-2.5 py-1 font-medium ${
                  orientation === 'portrait'
                    ? 'bg-slate-900 dark:bg-blue-600 text-white'
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                Portrait
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Printable Register Sheet */}
      <div className="print-container bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm">
        {/* Formal A4 Header */}
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 mb-4 border-b-2 border-slate-900 dark:border-slate-600">
          <div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white uppercase tracking-wide">
              {settings.businessName || 'Seller Books'}
            </h3>
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200 mt-0.5">
              {currentTabMeta.title}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{scopeSummaryText}</p>
          </div>
          <div className="text-right text-xs text-slate-600 dark:text-slate-300 space-y-0.5 tabular-nums">
            <p>
              <span className="font-semibold">Period:</span> {periodText}
            </p>
            <p>
              <span className="font-semibold">Entries:</span> {tableSpec.rows.length} (+{blankRows}{' '}
              blank lines)
            </p>
            <p className="text-[11px] text-slate-400">Generated (IST): {getNowTimestampIST()}</p>
          </div>
        </div>

        {/* Register Table */}
        <div className="overflow-x-auto">
          <table className="print-table w-full border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100">
                <th className="border border-slate-300 dark:border-slate-700 px-2 py-2 text-center font-semibold w-8">
                  #
                </th>
                {tableSpec.columns.map((col) => (
                  <th
                    key={col}
                    className="border border-slate-300 dark:border-slate-700 px-2 py-2 text-left font-semibold whitespace-nowrap"
                  >
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {tableSpec.rows.map((row, rIdx) => (
                <tr
                  key={rIdx}
                  className="odd:bg-white even:bg-slate-50/50 dark:odd:bg-slate-900 dark:even:bg-slate-800/40"
                >
                  <td className="border border-slate-300 dark:border-slate-700 px-2 py-1.5 text-center text-slate-500 tabular-nums">
                    {rIdx + 1}
                  </td>
                  {row.map((cell, cIdx) => (
                    <td
                      key={cIdx}
                      className="border border-slate-300 dark:border-slate-700 px-2 py-1.5 text-slate-800 dark:text-slate-200 tabular-nums"
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}

              {/* Blank Handwriting Lines */}
              {Array.from({ length: blankRows }).map((_, idx) => (
                <tr key={`blank_${idx}`} className="h-7">
                  <td className="border border-slate-300 dark:border-slate-700 px-2 py-1 text-center text-slate-400 tabular-nums">
                    {tableSpec.rows.length + idx + 1}
                  </td>
                  {tableSpec.columns.map((_, cIdx) => (
                    <td
                      key={cIdx}
                      className="border border-slate-300 dark:border-slate-700 px-2 py-1"
                    >
                      &nbsp;
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-slate-100 dark:bg-slate-800 font-semibold text-slate-900 dark:text-white">
                <td className="border border-slate-400 dark:border-slate-600 px-2 py-2 text-center">
                  Σ
                </td>
                {tableSpec.totals.map((val, idx) => (
                  <td
                    key={idx}
                    className="border border-slate-400 dark:border-slate-600 px-2 py-2 tabular-nums whitespace-nowrap"
                  >
                    {val}
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Physical Register Verification / Signature Footer */}
        <div className="mt-8 pt-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-3 gap-6 text-xs text-slate-600 dark:text-slate-400">
          <div>
            <p className="font-medium">Prepared By</p>
            <div className="mt-6 border-b border-slate-400 w-40" />
          </div>
          <div>
            <p className="font-medium">Checked / Reconciled By</p>
            <div className="mt-6 border-b border-slate-400 w-40" />
          </div>
          <div>
            <p className="font-medium">Date & Stamp</p>
            <div className="mt-6 border-b border-slate-400 w-40" />
          </div>
        </div>
      </div>
    </div>
  );
}
