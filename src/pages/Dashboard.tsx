import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, Plus, Upload } from 'lucide-react';
import { useBusinessData } from '../context/BusinessDataContext';
import {
  buildMonthlyReports,
  calculateDashboardKPIs,
  calculateProfitLoss,
} from '../utils/accountingEngine';
import {
  formatCompactINR,
  formatDisplayDate,
  formatIndianNumber,
  formatINR,
  formatPercent,
} from '../utils/formatters';

export function Dashboard() {
  const {
    firms,
    sellerAccounts,
    products,
    filteredOrders,
    filteredReturns,
    filteredExpenses,
    filteredSettlements,
    filteredAdjustments,
    scopedOrders,
    scopedReturns,
    scopedExpenses,
    scopedSettlements,
    scopedAdjustments,
    orders,
    returns,
    expenses,
    settlements,
    adjustments,
    dateRange,
    loadingData,
  } = useBusinessData();

  const kpis = useMemo(
    () =>
      calculateDashboardKPIs({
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

  // Monthly series for Sales, Orders, Returns vs RTO, Profit & Loss (last 12 active months)
  const monthlySeries = useMemo(() => {
    const rows = buildMonthlyReports({
      orders: scopedOrders,
      returns: scopedReturns,
      expenses: scopedExpenses,
      settlements: scopedSettlements,
      adjustments: scopedAdjustments,
      products,
    });
    return [...rows].reverse().slice(-12);
  }, [
    scopedOrders,
    scopedReturns,
    scopedExpenses,
    scopedSettlements,
    scopedAdjustments,
    products,
  ]);

  // Marketplace Comparison (Amazon vs Flipkart in active date range)
  const marketplaceComparison = useMemo(() => {
    return (['Amazon', 'Flipkart'] as const).map((mp) => {
      const mpOrders = filteredOrders.filter((o) => o.marketplace === mp);
      const mpReturns = filteredReturns.filter((r) => r.marketplace === mp);
      const mpSettlements = filteredSettlements.filter((s) => s.marketplace === mp);
      const mpAccIds = new Set(
        sellerAccounts.filter((a) => a.marketplace === mp).map((a) => a.id)
      );
      const mpExpenses = filteredExpenses.filter(
        (e) => e.sellerAccountId && mpAccIds.has(e.sellerAccountId)
      );
      const mpAdj = filteredAdjustments.filter(
        (a) => a.sellerAccountId && mpAccIds.has(a.sellerAccountId)
      );
      const pnl = calculateProfitLoss({
        orders: mpOrders,
        returns: mpReturns,
        expenses: mpExpenses,
        settlements: mpSettlements,
        adjustments: mpAdj,
        products,
      });
      return {
        name: mp,
        grossSales: pnl.grossSales,
        netSales: pnl.netSales,
        settlements: pnl.totalSettlementReceived,
        netProfit: pnl.finalNetProfit,
        orders: mpOrders.length,
      };
    });
  }, [
    filteredOrders,
    filteredReturns,
    filteredExpenses,
    filteredSettlements,
    filteredAdjustments,
    sellerAccounts,
    products,
  ]);

  // Firm Comparison (Firm 1 vs Firm 2 in active date range)
  const firmComparison = useMemo(() => {
    return firms.map((firm) => {
      const fOrders = filteredOrders.filter((o) => o.firmId === firm.id);
      const fReturns = filteredReturns.filter((r) => r.firmId === firm.id);
      const fExpenses = filteredExpenses.filter((e) => e.firmId === firm.id);
      const fSettlements = filteredSettlements.filter((s) => s.firmId === firm.id);
      const fAdj = filteredAdjustments.filter((a) => a.firmId === firm.id);
      const pnl = calculateProfitLoss({
        orders: fOrders,
        returns: fReturns,
        expenses: fExpenses,
        settlements: fSettlements,
        adjustments: fAdj,
        products,
      });
      return {
        name: firm.name,
        grossSales: pnl.grossSales,
        netSales: pnl.netSales,
        expenses: fExpenses
          .filter((e) => e.category !== 'Product Purchase')
          .reduce((sum, e) => sum + e.amount, 0),
        netProfit: pnl.finalNetProfit,
        orders: fOrders.length,
      };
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

  const lowStockProducts = useMemo(
    () => products.filter((p) => p.currentStock <= p.reorderLevel),
    [products]
  );

  const hasAnyBusinessData =
    orders.length > 0 || returns.length > 0 || expenses.length > 0 || settlements.length > 0;

  if (loadingData) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3">
          {Array.from({ length: 14 }).map((_, i) => (
            <div
              key={i}
              className="h-24 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse"
            />
          ))}
        </div>
      </div>
    );
  }

  const orderKpis = [
    { label: 'Total Orders', value: formatIndianNumber(kpis.totalOrders), tone: 'default' },
    { label: 'New Orders', value: formatIndianNumber(kpis.newOrders), tone: 'blue' },
    { label: 'Shipped Orders', value: formatIndianNumber(kpis.shippedOrders), tone: 'default' },
    { label: 'Delivered Orders', value: formatIndianNumber(kpis.deliveredOrders), tone: 'green' },
    { label: 'Cancelled Orders', value: formatIndianNumber(kpis.cancelledOrders), tone: 'muted' },
    { label: 'Customer Returns', value: formatIndianNumber(kpis.customerReturns), tone: 'orange' },
    { label: 'RTO Orders', value: formatIndianNumber(kpis.rtoOrders), tone: 'red' },
  ];

  const financialKpis = [
    { label: 'Gross Sales', value: formatINR(kpis.grossSales, false), tone: 'default' },
    { label: 'Net Sales', value: formatINR(kpis.netSales, false), tone: 'blue' },
    {
      label: 'Marketplace Charges',
      value: formatINR(kpis.totalMarketplaceCharges, false),
      tone: 'orange',
    },
    { label: 'Product Cost (COGS)', value: formatINR(kpis.totalProductCost, false), tone: 'default' },
    { label: 'Total Expenses', value: formatINR(kpis.totalExpenses, false), tone: 'red' },
    {
      label: 'Settlement Received',
      value: formatINR(kpis.totalSettlementReceived, false),
      tone: 'green',
    },
    {
      label: 'Actual Net Profit / Loss',
      value: formatINR(kpis.actualNetProfit, false),
      sub: `Margin ${formatPercent(kpis.profitMarginPct)}`,
      tone: kpis.actualNetProfit >= 0 ? 'green' : 'red',
    },
  ];

  const toneClass = (tone: string) => {
    switch (tone) {
      case 'green':
        return 'text-emerald-600 dark:text-emerald-400';
      case 'red':
        return 'text-red-600 dark:text-red-400';
      case 'orange':
        return 'text-amber-600 dark:text-amber-400';
      case 'blue':
        return 'text-blue-600 dark:text-blue-400';
      case 'muted':
        return 'text-slate-500 dark:text-slate-400';
      default:
        return 'text-slate-900 dark:text-slate-100';
    }
  };

  return (
    <div className="space-y-6">
      {/* Empty Start Guide */}
      {!hasAnyBusinessData && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Your {firms.length} Firms & {sellerAccounts.length} Seller Accounts are ready
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              No fake demo records are mixed into your books. Start by customizing firm/account
              names in Settings, adding products and orders, or importing Amazon/Flipkart CSV
              reports.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Link
              to="/settings"
              className="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
            >
              Configure Firms & Accounts
            </Link>
            <Link
              to="/orders"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Add First Order
            </Link>
            <Link
              to="/import-export"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              Import CSV / Excel
            </Link>
          </div>
        </div>
      )}

      {/* Active Period Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
        <div>
          Showing live accounting metrics for{' '}
          <span className="font-semibold text-slate-800 dark:text-slate-200">
            {dateRange.preset === 'all'
              ? 'All Time'
              : `${formatDisplayDate(dateRange.startDate)} to ${formatDisplayDate(dateRange.endDate)}`}
          </span>{' '}
          (IST)
        </div>
        {lowStockProducts.length > 0 && (
          <Link
            to="/products-inventory"
            className="text-amber-600 dark:text-amber-400 font-medium hover:underline"
          >
            {lowStockProducts.length} product{lowStockProducts.length > 1 ? 's' : ''} at or below
            low-stock threshold
          </Link>
        )}
      </div>

      {/* Row 1: Order Volume & Fulfillment KPIs (7) */}
      <section aria-label="Order metrics">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-3">
          {orderKpis.map((item) => (
            <div
              key={item.label}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4"
            >
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
                {item.label}
              </p>
              <p
                className={`mt-2 text-2xl font-bold font-mono tabular-nums ${toneClass(item.tone)}`}
              >
                {item.value}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Row 2: Financial & Accounting KPIs (7) */}
      <section aria-label="Financial metrics">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-3">
          {financialKpis.map((item) => (
            <div
              key={item.label}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4"
            >
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
                {item.label}
              </p>
              <p
                className={`mt-2 text-lg font-bold font-mono tabular-nums truncate ${toneClass(
                  item.tone
                )}`}
                title={item.value}
              >
                {item.value}
              </p>
              {item.sub && (
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {item.sub}
                </p>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Graphs Grid: All 6 Required Charts */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* 1. Monthly Sales */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Monthly Sales (Gross vs Net)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Revenue trend across active scope
              </p>
            </div>
            <Link
              to="/monthly-reports"
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
            >
              Monthly Report <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="h-64">
            {monthlySeries.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                Add orders to view Monthly Sales chart.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                  <XAxis dataKey="monthLabel" tick={{ fontSize: 11 }} />
                  <YAxis tickFormatter={(v) => formatCompactINR(Number(v))} tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(value) => formatINR(Number(value ?? 0))} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="grossSales" name="Gross Sales" fill="#2563eb" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="netSales" name="Net Sales" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* 2. Monthly Orders */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Monthly Orders (Total vs Delivered)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Deduplicated order count per month
            </p>
          </div>
          <div className="h-64">
            {monthlySeries.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                Add orders to view Monthly Orders chart.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={monthlySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                  <XAxis dataKey="monthLabel" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(value) => formatIndianNumber(Number(value ?? 0))} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line
                    type="monotone"
                    dataKey="totalOrders"
                    name="Total Orders"
                    stroke="#2563eb"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="deliveredOrders"
                    name="Delivered"
                    stroke="#16a34a"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="cancelledOrders"
                    name="Cancelled"
                    stroke="#94a3b8"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* 3. Returns vs RTO */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Returns vs RTO
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Separate monthly Customer Return and RTO counts
              </p>
            </div>
            <Link
              to="/returns"
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
            >
              Returns & RTO <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="h-64">
            {monthlySeries.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                Log returns or RTO shipments to see trend.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                  <XAxis dataKey="monthLabel" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(value) => formatIndianNumber(Number(value ?? 0))} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar
                    dataKey="customerReturns"
                    name="Customer Returns"
                    fill="#d97706"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar dataKey="rtoOrders" name="RTO Orders" fill="#dc2626" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* 4. Profit and Loss */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Monthly Profit & Loss
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Net profit vs expenses & marketplace fees
              </p>
            </div>
            <Link
              to="/profit-loss"
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
            >
              Full P&L <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="h-64">
            {monthlySeries.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                Add orders and expenses to see monthly P&L.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                  <XAxis dataKey="monthLabel" tick={{ fontSize: 11 }} />
                  <YAxis tickFormatter={(v) => formatCompactINR(Number(v))} tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(value) => formatINR(Number(value ?? 0))} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="netProfit" name="Net Profit" fill="#16a34a" radius={[4, 4, 0, 0]} />
                  <Bar
                    dataKey="marketplaceFees"
                    name="Marketplace Fees"
                    fill="#f59e0b"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="totalExpenses"
                    name="Operating Expenses"
                    fill="#ef4444"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* 5. Marketplace Comparison */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Marketplace Comparison (Amazon vs Flipkart)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Net sales, bank settlements, and net profit in selected period
            </p>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={marketplaceComparison}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis tickFormatter={(v) => formatCompactINR(Number(v))} tick={{ fontSize: 11 }} />
                <Tooltip formatter={(value) => formatINR(Number(value ?? 0))} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="netSales" name="Net Sales" fill="#2563eb" radius={[4, 4, 0, 0]} />
                <Bar
                  dataKey="settlements"
                  name="Settlement Received"
                  fill="#0ea5e9"
                  radius={[4, 4, 0, 0]}
                />
                <Bar dataKey="netProfit" name="Net Profit" fill="#16a34a" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 6. Firm Comparison */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Firm Comparison ({firms.map((f) => f.name).join(' vs ') || 'Firms'})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Side-by-side revenue, expenses, and net profit by legal firm
            </p>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={firmComparison}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis tickFormatter={(v) => formatCompactINR(Number(v))} tick={{ fontSize: 11 }} />
                <Tooltip formatter={(value) => formatINR(Number(value ?? 0))} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="netSales" name="Net Sales" fill="#2563eb" radius={[4, 4, 0, 0]} />
                <Bar dataKey="expenses" name="Expenses" fill="#dc2626" radius={[4, 4, 0, 0]} />
                <Bar dataKey="netProfit" name="Net Profit" fill="#16a34a" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Seller Account Summary Table (All 4 Accounts Side-by-Side) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Seller Account Breakdown
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Individual performance across your {sellerAccounts.length} seller accounts in active
              period
            </p>
          </div>
          <Link
            to="/settings"
            className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
          >
            Manage Accounts
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
              <tr>
                <th className="px-4 py-3 font-semibold">Seller Account</th>
                <th className="px-4 py-3 font-semibold">Firm</th>
                <th className="px-4 py-3 font-semibold">Marketplace</th>
                <th className="px-4 py-3 font-semibold text-right">Orders</th>
                <th className="px-4 py-3 font-semibold text-right">Delivered</th>
                <th className="px-4 py-3 font-semibold text-right">Returns + RTO</th>
                <th className="px-4 py-3 font-semibold text-right">Net Sales</th>
                <th className="px-4 py-3 font-semibold text-right">Settlement Recd.</th>
                <th className="px-4 py-3 font-semibold text-right">Net Profit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {sellerAccounts.map((acc) => {
                const firm = firms.find((f) => f.id === acc.firmId);
                const aOrders = filteredOrders.filter((o) => o.sellerAccountId === acc.id);
                const aReturns = filteredReturns.filter((r) => r.sellerAccountId === acc.id);
                const aExpenses = filteredExpenses.filter((e) => e.sellerAccountId === acc.id);
                const aSettlements = filteredSettlements.filter(
                  (s) => s.sellerAccountId === acc.id
                );
                const aAdj = filteredAdjustments.filter((a) => a.sellerAccountId === acc.id);
                const aPnl = calculateProfitLoss({
                  orders: aOrders,
                  returns: aReturns,
                  expenses: aExpenses,
                  settlements: aSettlements,
                  adjustments: aAdj,
                  products,
                });
                const delivered = aOrders.filter((o) => o.orderStatus === 'Delivered').length;
                return (
                  <tr
                    key={acc.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">
                      {acc.accountName}
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                      {firm?.name || '—'}
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                      {acc.marketplace}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">
                      {formatIndianNumber(aOrders.length)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                      {formatIndianNumber(delivered)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-amber-600 dark:text-amber-400">
                      {formatIndianNumber(aReturns.length)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">
                      {formatINR(aPnl.netSales, false)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">
                      {formatINR(aPnl.totalSettlementReceived, false)}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono font-semibold tabular-nums ${
                        aPnl.finalNetProfit >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {formatINR(aPnl.finalNetProfit, false)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
