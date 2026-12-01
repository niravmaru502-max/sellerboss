import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { useBusinessData } from '../context/BusinessDataContext';
import type { BusinessScopeFilter } from '../types/models';
import { buildMonthlyReports, matchesScope } from '../utils/accountingEngine';
import {
  formatIndianNumber,
  formatINR,
  formatPercent,
  getTodayIST,
} from '../utils/formatters';
import { exportTableToPDF, exportToCSV, exportToExcel } from '../utils/exportUtils';

interface ReportPreset {
  id: string;
  label: string;
  scope: BusinessScopeFilter;
}

export function MonthlyReports() {
  const {
    firms,
    sellerAccounts,
    sellerAccountMap,
    products,
    orders,
    returns,
    expenses,
    settlements,
    adjustments,
  } = useBusinessData();

  const presets = useMemo<ReportPreset[]>(() => {
    const list: ReportPreset[] = [
      {
        id: 'ALL_COMBINED',
        label: 'All Accounts & Both Firms Combined',
        scope: { firmId: 'ALL', marketplace: 'All', sellerAccountId: 'ALL' },
      },
      {
        id: 'AMAZON_COMBINED',
        label: 'Amazon Combined (All Firms)',
        scope: { firmId: 'ALL', marketplace: 'Amazon', sellerAccountId: 'ALL' },
      },
      {
        id: 'FLIPKART_COMBINED',
        label: 'Flipkart Combined (All Firms)',
        scope: { firmId: 'ALL', marketplace: 'Flipkart', sellerAccountId: 'ALL' },
      },
    ];

    for (const f of firms) {
      list.push({
        id: `FIRM_${f.id}`,
        label: `Firm: ${f.name}`,
        scope: { firmId: f.id, marketplace: 'All', sellerAccountId: 'ALL' },
      });
    }

    for (const acc of sellerAccounts) {
      const f = firms.find((x) => x.id === acc.firmId);
      list.push({
        id: `ACC_${acc.id}`,
        label: `${acc.accountName} (${f?.name || 'Firm'})`,
        scope: { firmId: acc.firmId, marketplace: acc.marketplace, sellerAccountId: acc.id },
      });
    }

    return list;
  }, [firms, sellerAccounts]);

  const [selectedPresetId, setSelectedPresetId] = useState('ALL_COMBINED');
  const activePreset = presets.find((p) => p.id === selectedPresetId) || presets[0];

  const monthlyRows = useMemo(() => {
    const sc = activePreset.scope;
    return buildMonthlyReports({
      orders: orders.filter((o) => matchesScope(o, sc, sellerAccountMap)),
      returns: returns.filter((r) => matchesScope(r, sc, sellerAccountMap)),
      expenses: expenses.filter((e) => matchesScope(e, sc, sellerAccountMap)),
      settlements: settlements.filter((s) => matchesScope(s, sc, sellerAccountMap)),
      adjustments: adjustments.filter((a) => matchesScope(a, sc, sellerAccountMap)),
      products,
    });
  }, [
    activePreset,
    orders,
    returns,
    expenses,
    settlements,
    adjustments,
    products,
    sellerAccountMap,
  ]);

  const [compareMonthA, setCompareMonthA] = useState('');
  const [compareMonthB, setCompareMonthB] = useState('');

  const monthA = monthlyRows.find((m) => m.yearMonth === compareMonthA) || monthlyRows[0];
  const monthB = monthlyRows.find((m) => m.yearMonth === compareMonthB) || monthlyRows[1];

  const buildExportObjects = () =>
    monthlyRows.map((m) => ({
      Month: m.monthLabel,
      'Total Orders': m.totalOrders,
      Delivered: m.deliveredOrders,
      Cancelled: m.cancelledOrders,
      'Customer Returns': m.customerReturns,
      'RTO Orders': m.rtoOrders,
      'Units Sold': m.totalUnitsSold,
      'Gross Sales (INR)': m.grossSales,
      'Refunds (INR)': m.refunds,
      'Net Sales (INR)': m.netSales,
      'Marketplace Fees (INR)': m.marketplaceFees,
      'Product Cost (INR)': m.productCost,
      'Total Expenses (INR)': m.totalExpenses,
      'Settlement Received (INR)': m.settlementReceived,
      'Pending Settlement (INR)': m.pendingSettlement,
      'Net Profit (INR)': m.netProfit,
      'Profit Margin %': `${m.netProfitMargin.toFixed(1)}%`,
    }));

  const handleExportPDF = () => {
    exportTableToPDF({
      filename: `monthly_report_${getTodayIST()}.pdf`,
      title: `Monthly Business Report — ${activePreset.label}`,
      subtitle: `Generated on ${getTodayIST()} (IST)`,
      columns: [
        'Month',
        'Orders',
        'Deliv.',
        'Ret',
        'RTO',
        'Gross',
        'Refunds',
        'Net Sales',
        'Fees',
        'COGS',
        'Expenses',
        'Settled',
        'Net Profit',
        'Margin',
      ],
      rows: monthlyRows.map((m) => [
        m.monthLabel,
        m.totalOrders,
        m.deliveredOrders,
        m.customerReturns,
        m.rtoOrders,
        formatINR(m.grossSales, false),
        formatINR(m.refunds, false),
        formatINR(m.netSales, false),
        formatINR(m.marketplaceFees, false),
        formatINR(m.productCost, false),
        formatINR(m.totalExpenses, false),
        formatINR(m.settlementReceived, false),
        formatINR(m.netProfit, false),
        formatPercent(m.netProfitMargin),
      ]),
      orientation: 'landscape',
    });
  };

  return (
    <div className="space-y-6">
      {/* Scope Selector Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Report Scope Selector
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Switch instantly between Individual Firms, Individual Seller Accounts, Marketplace
              Combined, or All Business Combined
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => exportToCSV(`monthly_report_${getTodayIST()}.csv`, buildExportObjects())}
              disabled={monthlyRows.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" /> CSV
            </button>
            <button
              type="button"
              onClick={() =>
                exportToExcel(
                  `monthly_report_${getTodayIST()}.xlsx`,
                  'Monthly_Report',
                  buildExportObjects()
                )
              }
              disabled={monthlyRows.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" /> Excel
            </button>
            <button
              type="button"
              onClick={handleExportPDF}
              disabled={monthlyRows.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" /> PDF
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {presets.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setSelectedPresetId(p.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                selectedPresetId === p.id
                  ? 'bg-slate-900 dark:bg-blue-600 text-white border-slate-900 dark:border-blue-600'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* Automatic Monthly Business Report Table (All 16 Metrics) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Monthly Business Report — {activePreset.label}
          </h3>
          <span className="text-xs text-slate-500">{monthlyRows.length} active month(s)</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
              <tr>
                <th className="px-3 py-3 font-semibold whitespace-nowrap">Month</th>
                <th className="px-3 py-3 font-semibold text-right">Orders</th>
                <th className="px-3 py-3 font-semibold text-right">Deliv.</th>
                <th className="px-3 py-3 font-semibold text-right">Canc.</th>
                <th className="px-3 py-3 font-semibold text-right">Ret.</th>
                <th className="px-3 py-3 font-semibold text-right">RTO</th>
                <th className="px-3 py-3 font-semibold text-right">Units</th>
                <th className="px-3 py-3 font-semibold text-right whitespace-nowrap">Gross Sales</th>
                <th className="px-3 py-3 font-semibold text-right">Refunds</th>
                <th className="px-3 py-3 font-semibold text-right whitespace-nowrap">Net Sales</th>
                <th className="px-3 py-3 font-semibold text-right">Fees</th>
                <th className="px-3 py-3 font-semibold text-right">COGS</th>
                <th className="px-3 py-3 font-semibold text-right">Expenses</th>
                <th className="px-3 py-3 font-semibold text-right">Settled</th>
                <th className="px-3 py-3 font-semibold text-right">Pending</th>
                <th className="px-3 py-3 font-semibold text-right whitespace-nowrap">Net Profit</th>
                <th className="px-3 py-3 font-semibold text-right">Margin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {monthlyRows.length === 0 ? (
                <tr>
                  <td colSpan={17} className="px-6 py-12 text-center text-sm text-slate-500">
                    No monthly data available for {activePreset.label}. Enter orders, expenses, or
                    settlements to generate automatic monthly reports.
                  </td>
                </tr>
              ) : (
                monthlyRows.map((m) => (
                  <tr key={m.yearMonth} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-3 py-3 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                      {m.monthLabel}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">
                      {formatIndianNumber(m.totalOrders)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                      {formatIndianNumber(m.deliveredOrders)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-400">
                      {formatIndianNumber(m.cancelledOrders)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-amber-600 dark:text-amber-400">
                      {formatIndianNumber(m.customerReturns)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-red-600 dark:text-red-400">
                      {formatIndianNumber(m.rtoOrders)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">
                      {formatIndianNumber(m.totalUnitsSold)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">
                      {formatINR(m.grossSales, false)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-red-600 dark:text-red-400">
                      {formatINR(m.refunds, false)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono font-medium tabular-nums text-blue-600 dark:text-blue-400">
                      {formatINR(m.netSales, false)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">
                      {formatINR(m.marketplaceFees, false)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">
                      {formatINR(m.productCost, false)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">
                      {formatINR(m.totalExpenses, false)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                      {formatINR(m.settlementReceived, false)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-amber-600 dark:text-amber-400">
                      {formatINR(m.pendingSettlement, false)}
                    </td>
                    <td
                      className={`px-3 py-3 text-right font-mono font-bold tabular-nums ${
                        m.netProfit >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {formatINR(m.netProfit, false)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">
                      {formatPercent(m.netProfitMargin)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Month-to-Month Comparison */}
      {monthlyRows.length >= 2 && monthA && monthB && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Month-to-Month Comparison
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Compare two months side by side for {activePreset.label}
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <select
                value={monthA.yearMonth}
                onChange={(e) => setCompareMonthA(e.target.value)}
                className="px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                {monthlyRows.map((m) => (
                  <option key={m.yearMonth} value={m.yearMonth}>
                    {m.monthLabel}
                  </option>
                ))}
              </select>
              <span className="text-slate-400">vs</span>
              <select
                value={monthB.yearMonth}
                onChange={(e) => setCompareMonthB(e.target.value)}
                className="px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                {monthlyRows.map((m) => (
                  <option key={m.yearMonth} value={m.yearMonth}>
                    {m.monthLabel}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3 font-semibold">Metric</th>
                  <th className="px-4 py-3 font-semibold text-right">{monthA.monthLabel}</th>
                  <th className="px-4 py-3 font-semibold text-right">{monthB.monthLabel}</th>
                  <th className="px-4 py-3 font-semibold text-right">Change</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(
                  [
                    ['Total Orders', monthA.totalOrders, monthB.totalOrders, 'count'],
                    ['Delivered Orders', monthA.deliveredOrders, monthB.deliveredOrders, 'count'],
                    ['Gross Sales', monthA.grossSales, monthB.grossSales, 'inr'],
                    ['Net Sales', monthA.netSales, monthB.netSales, 'inr'],
                    ['Marketplace Fees', monthA.marketplaceFees, monthB.marketplaceFees, 'inr'],
                    ['Total Expenses', monthA.totalExpenses, monthB.totalExpenses, 'inr'],
                    ['Settlement Received', monthA.settlementReceived, monthB.settlementReceived, 'inr'],
                    ['Net Profit', monthA.netProfit, monthB.netProfit, 'inr'],
                  ] as const
                ).map(([label, valA, valB, kind]) => {
                  const diff = valA - valB;
                  const pct = valB !== 0 ? (diff / Math.abs(valB)) * 100 : 0;
                  const fmt = (n: number) =>
                    kind === 'inr' ? formatINR(n, false) : formatIndianNumber(n);
                  return (
                    <tr key={label}>
                      <td className="px-4 py-2.5 font-medium text-slate-800 dark:text-slate-200">
                        {label}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{fmt(valA)}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{fmt(valB)}</td>
                      <td
                        className={`px-4 py-2.5 text-right font-mono font-semibold tabular-nums ${
                          diff >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {diff >= 0 ? '+' : ''}
                        {fmt(diff)} ({pct >= 0 ? '+' : ''}
                        {pct.toFixed(1)}%)
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
