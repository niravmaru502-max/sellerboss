import type {
  AccountingAdjustment,
  BusinessScopeFilter,
  DailyRegisterRow,
  DashboardKPIs,
  ExpenseRecord,
  Firm,
  Marketplace,
  MonthlyReportRow,
  Order,
  Product,
  ProfitLossStatement,
  ReturnRecord,
  SellerAccount,
  SettlementRecord,
} from '../types/models';
import { getMonthLabel, round2 } from './formatters';

export const OPERATING_EXPENSE_CATEGORIES = new Set([
  'Packaging Material',
  'Salary',
  'Electricity',
  'Rent',
  'Internet',
  'Office Expenses',
]);

export function matchesScope(
  item: { firmId?: string; marketplace?: string; sellerAccountId?: string },
  scope: BusinessScopeFilter,
  sellerAccountMap: Map<string, SellerAccount>
): boolean {
  if (scope.firmId !== 'ALL' && item.firmId && item.firmId !== scope.firmId) {
    return false;
  }
  if (scope.sellerAccountId !== 'ALL') {
    if (!item.sellerAccountId || item.sellerAccountId !== scope.sellerAccountId) {
      return false;
    }
  }
  if (scope.marketplace !== 'All') {
    const resolvedMarketplace =
      item.marketplace ||
      (item.sellerAccountId ? sellerAccountMap.get(item.sellerAccountId)?.marketplace : undefined);
    if (resolvedMarketplace && resolvedMarketplace !== 'Both' && resolvedMarketplace !== scope.marketplace) {
      return false;
    }
    // For firm-level expenses without an account/marketplace, include only when marketplace === 'All'
    if (!resolvedMarketplace) {
      return false;
    }
  }
  return true;
}

export function computeNetSettlement(input: {
  grossOrderAmount: number;
  refunds: number;
  commission: number;
  shippingCharges: number;
  closingFees: number;
  otherMarketplaceCharges: number;
  adjustments: number;
  tdsTcs: number;
}): number {
  return round2(
    input.grossOrderAmount -
      input.refunds -
      input.commission -
      input.shippingCharges -
      input.closingFees -
      input.otherMarketplaceCharges +
      input.adjustments -
      input.tdsTcs
  );
}

export function computeSettlementDifference(actualBankCredit: number, netSettlement: number): number {
  return round2(actualBankCredit - netSettlement);
}

/**
 * Transparent Indian E-Commerce Accounting Engine:
 *
 * Net Sales = Gross Sales - Sales Refunds
 * Gross Profit = Net Sales - Net Cost of Goods Sold (COGS minus Restocked Inventory Recovery)
 * Operating Profit = Gross Profit - Marketplace Charges - Advertising - Operating Expenses
 * Final Profit = Operating Profit - Other Applicable Expenses - Damaged Product Loss + Net Accounting Adjustments
 *
 * Safeguards against double counting:
 * 1. Cancelled orders are excluded from Gross Sales and COGS.
 * 2. Expenses categorized as 'Product Purchase' are treated as inventory purchases (Balance Sheet),
 *    NOT double-counted in P&L alongside order COGS.
 * 3. Marketplace commission/shipping/other fees are drawn from order records (with return shipping
 *    from return records), never double-counted with settlement deductions.
 * 4. Restocked returned units recover their COGS; damaged returned units record Damaged Product Loss.
 */
export function calculateProfitLoss(params: {
  orders: Order[];
  returns: ReturnRecord[];
  expenses: ExpenseRecord[];
  settlements: SettlementRecord[];
  adjustments: AccountingAdjustment[];
  products: Product[];
}): ProfitLossStatement {
  const { orders, returns, expenses, settlements, adjustments, products } = params;

  const productBySku = new Map<string, Product>();
  const productById = new Map<string, Product>();
  for (const p of products) {
    productBySku.set(p.sku.toUpperCase(), p);
    productById.set(p.id, p);
  }

  let grossSales = 0;
  let grossCogs = 0;
  let marketplaceCommission = 0;
  let shippingCharges = 0;
  let otherPlatformCharges = 0;

  // Deduplicate orders defensively by composite key (Marketplace + SellerAccount + OrderId)
  const seenOrderKeys = new Set<string>();
  const orderRefundFallbacks = new Map<string, number>();

  for (const o of orders) {
    const uniqueKey = `${o.marketplace}|${o.sellerAccountId}|${o.orderId.toUpperCase()}`;
    if (seenOrderKeys.has(uniqueKey)) continue;
    seenOrderKeys.add(uniqueKey);

    if (o.orderStatus === 'Cancelled') {
      continue;
    }

    const lineSales = round2(o.totalAmount || o.sellingPrice * o.quantity);
    grossSales += lineSales;

    const matchedProduct =
      (o.productId ? productById.get(o.productId) : undefined) ||
      productBySku.get(o.sku.toUpperCase());
    const lineCost =
      o.productPurchaseCost > 0
        ? o.productPurchaseCost
        : matchedProduct
          ? round2(matchedProduct.purchasePrice * o.quantity)
          : 0;
    grossCogs += lineCost;

    marketplaceCommission += o.marketplaceCommission || 0;
    shippingCharges += o.shippingCharge || 0;
    otherPlatformCharges += o.otherPlatformFees || 0;

    if (o.orderStatus === 'Customer Returned' || o.orderStatus === 'RTO') {
      orderRefundFallbacks.set(uniqueKey, lineSales);
    }
  }

  // Returns & RTO accounting: deduplicate per order + returnType
  let salesRefunds = 0;
  let restockedInventoryRecovery = 0;
  let damagedProductLoss = 0;
  let returnShippingCharges = 0;
  const coveredReturnOrderKeys = new Set<string>();

  for (const r of returns) {
    const orderKey = `${r.marketplace}|${r.sellerAccountId}|${r.orderId.toUpperCase()}`;
    coveredReturnOrderKeys.add(orderKey);

    salesRefunds += r.refundAmount || 0;
    returnShippingCharges += r.returnShippingCharges || 0;

    const matchedProduct =
      (r.productId ? productById.get(r.productId) : undefined) ||
      productBySku.get(r.sku.toUpperCase());
    const unitCost = matchedProduct ? matchedProduct.purchasePrice : 0;
    const recoveredQtyCost = round2(unitCost * (r.returnedQuantity || 0));

    if (r.inventoryDisposition === 'Restocked') {
      restockedInventoryRecovery += recoveredQtyCost;
    } else if (r.inventoryDisposition === 'Damaged') {
      damagedProductLoss += r.damagedLoss > 0 ? r.damagedLoss : recoveredQtyCost;
    } else if (r.damagedLoss > 0) {
      damagedProductLoss += r.damagedLoss;
    }
  }

  // If an order is marked Customer Returned/RTO without a return entry yet, reflect its refund conservatively
  for (const [orderKey, fallbackRefund] of orderRefundFallbacks.entries()) {
    if (!coveredReturnOrderKeys.has(orderKey)) {
      salesRefunds += fallbackRefund;
    }
  }

  let advertisingExpenses = 0;
  let operatingExpenses = 0;
  let otherExpenses = 0;
  let productPurchaseOutlayExcluded = 0;

  for (const e of expenses) {
    const amt = e.amount || 0;
    if (e.category === 'Product Purchase') {
      productPurchaseOutlayExcluded += amt;
    } else if (e.category === 'Advertising') {
      advertisingExpenses += amt;
    } else if (OPERATING_EXPENSE_CATEGORIES.has(e.category)) {
      operatingExpenses += amt;
    } else if (e.category === 'Shipping') {
      // Direct/offline shipping expenses recorded in expense ledger
      otherExpenses += amt;
    } else {
      otherExpenses += amt;
    }
  }

  let adjustmentAdditions = 0;
  let adjustmentDeductions = 0;
  for (const adj of adjustments) {
    if (adj.type === 'Addition') adjustmentAdditions += adj.amount || 0;
    else adjustmentDeductions += adj.amount || 0;
  }

  let expectedSettlement = 0;
  let totalSettlementReceived = 0;
  for (const s of settlements) {
    expectedSettlement += s.netSettlement || 0;
    totalSettlementReceived += s.actualBankCredit || 0;
  }

  const netSales = round2(grossSales - salesRefunds);
  const netCogs = round2(Math.max(0, grossCogs - restockedInventoryRecovery));
  const grossProfit = round2(netSales - netCogs);
  const totalMarketplaceCharges = round2(
    marketplaceCommission + shippingCharges + otherPlatformCharges + returnShippingCharges
  );
  const operatingProfit = round2(
    grossProfit - totalMarketplaceCharges - advertisingExpenses - operatingExpenses
  );
  const netAdjustments = round2(adjustmentAdditions - adjustmentDeductions);
  const finalNetProfit = round2(
    operatingProfit - otherExpenses - damagedProductLoss + netAdjustments
  );
  const profitMarginPct = netSales > 0 ? round2((finalNetProfit / netSales) * 100) : 0;

  // Pending settlement: expected receivables from net sales minus marketplace charges minus settlements received
  const estimatedReceivableFromOrders = round2(Math.max(0, netSales - totalMarketplaceCharges));
  const pendingSettlement = round2(Math.max(0, estimatedReceivableFromOrders - totalSettlementReceived));
  const settlementBankDifference = round2(totalSettlementReceived - expectedSettlement);

  return {
    grossSales: round2(grossSales),
    salesRefunds: round2(salesRefunds),
    netSales,
    grossCogs: round2(grossCogs),
    restockedInventoryRecovery: round2(restockedInventoryRecovery),
    netCogs,
    grossProfit,
    marketplaceCommission: round2(marketplaceCommission),
    shippingCharges: round2(shippingCharges),
    otherPlatformCharges: round2(otherPlatformCharges),
    returnShippingCharges: round2(returnShippingCharges),
    totalMarketplaceCharges,
    advertisingExpenses: round2(advertisingExpenses),
    operatingExpenses: round2(operatingExpenses),
    operatingProfit,
    otherExpenses: round2(otherExpenses),
    damagedProductLoss: round2(damagedProductLoss),
    adjustmentAdditions: round2(adjustmentAdditions),
    adjustmentDeductions: round2(adjustmentDeductions),
    netAdjustments,
    finalNetProfit,
    profitMarginPct,
    productPurchaseOutlayExcluded: round2(productPurchaseOutlayExcluded),
    totalSettlementReceived: round2(totalSettlementReceived),
    expectedSettlement: round2(expectedSettlement),
    pendingSettlement,
    settlementBankDifference,
  };
}

export function calculateDashboardKPIs(params: {
  orders: Order[];
  returns: ReturnRecord[];
  expenses: ExpenseRecord[];
  settlements: SettlementRecord[];
  adjustments: AccountingAdjustment[];
  products: Product[];
}): DashboardKPIs {
  const { orders, returns, expenses } = params;
  const pnl = calculateProfitLoss(params);

  let newOrders = 0;
  let shippedOrders = 0;
  let deliveredOrders = 0;
  let cancelledOrders = 0;
  let orderMarkedCustomerReturns = 0;
  let orderMarkedRto = 0;

  for (const o of orders) {
    if (o.orderStatus === 'New' || o.orderStatus === 'Confirmed' || o.orderStatus === 'Packed') {
      newOrders += 1;
    } else if (o.orderStatus === 'Shipped') {
      shippedOrders += 1;
    } else if (o.orderStatus === 'Delivered') {
      deliveredOrders += 1;
    } else if (o.orderStatus === 'Cancelled') {
      cancelledOrders += 1;
    } else if (o.orderStatus === 'Customer Returned') {
      orderMarkedCustomerReturns += 1;
    } else if (o.orderStatus === 'RTO') {
      orderMarkedRto += 1;
    }
  }

  // Count distinct return orders without double-counting status updates
  const customerReturnOrderIds = new Set<string>();
  const rtoOrderIds = new Set<string>();
  for (const r of returns) {
    const key = `${r.marketplace}|${r.sellerAccountId}|${r.orderId.toUpperCase()}`;
    if (r.returnType === 'Customer Return') customerReturnOrderIds.add(key);
    else rtoOrderIds.add(key);
  }

  const customerReturns = Math.max(customerReturnOrderIds.size, orderMarkedCustomerReturns);
  const rtoOrders = Math.max(rtoOrderIds.size, orderMarkedRto);

  // Total operating + ad + other expenses (excluding inventory capital purchases to stay consistent with P&L)
  const totalExpenses = round2(
    expenses
      .filter((e) => e.category !== 'Product Purchase')
      .reduce((acc, e) => acc + (e.amount || 0), 0)
  );

  return {
    totalOrders: orders.length,
    newOrders,
    shippedOrders,
    deliveredOrders,
    cancelledOrders,
    customerReturns,
    rtoOrders,
    grossSales: pnl.grossSales,
    netSales: pnl.netSales,
    totalMarketplaceCharges: pnl.totalMarketplaceCharges,
    totalProductCost: pnl.netCogs,
    totalExpenses,
    totalSettlementReceived: pnl.totalSettlementReceived,
    actualNetProfit: pnl.finalNetProfit,
    profitMarginPct: pnl.profitMarginPct,
  };
}

export function buildMonthlyReports(params: {
  orders: Order[];
  returns: ReturnRecord[];
  expenses: ExpenseRecord[];
  settlements: SettlementRecord[];
  adjustments: AccountingAdjustment[];
  products: Product[];
}): MonthlyReportRow[] {
  const { orders, returns, expenses, settlements, adjustments, products } = params;

  const monthSet = new Set<string>();
  orders.forEach((o) => o.orderDate && monthSet.add(o.orderDate.slice(0, 7)));
  returns.forEach((r) => r.returnDate && monthSet.add(r.returnDate.slice(0, 7)));
  expenses.forEach((e) => e.expenseDate && monthSet.add(e.expenseDate.slice(0, 7)));
  settlements.forEach((s) => s.settlementDate && monthSet.add(s.settlementDate.slice(0, 7)));
  adjustments.forEach((a) => a.date && monthSet.add(a.date.slice(0, 7)));

  const months = Array.from(monthSet).sort((a, b) => b.localeCompare(a));

  return months.map((ym) => {
    const mOrders = orders.filter((o) => o.orderDate.startsWith(ym));
    const mReturns = returns.filter((r) => r.returnDate.startsWith(ym));
    const mExpenses = expenses.filter((e) => e.expenseDate.startsWith(ym));
    const mSettlements = settlements.filter((s) => s.settlementDate.startsWith(ym));
    const mAdjustments = adjustments.filter((a) => a.date.startsWith(ym));

    const pnl = calculateProfitLoss({
      orders: mOrders,
      returns: mReturns,
      expenses: mExpenses,
      settlements: mSettlements,
      adjustments: mAdjustments,
      products,
    });

    const deliveredOrders = mOrders.filter((o) => o.orderStatus === 'Delivered').length;
    const cancelledOrders = mOrders.filter((o) => o.orderStatus === 'Cancelled').length;
    const customerReturns = Math.max(
      mReturns.filter((r) => r.returnType === 'Customer Return').length,
      mOrders.filter((o) => o.orderStatus === 'Customer Returned').length
    );
    const rtoOrders = Math.max(
      mReturns.filter((r) => r.returnType === 'RTO').length,
      mOrders.filter((o) => o.orderStatus === 'RTO').length
    );
    const totalUnitsSold = mOrders
      .filter((o) => o.orderStatus !== 'Cancelled')
      .reduce((acc, o) => acc + (o.quantity || 0), 0);

    const totalExpenses = round2(
      mExpenses
        .filter((e) => e.category !== 'Product Purchase')
        .reduce((acc, e) => acc + (e.amount || 0), 0)
    );

    return {
      yearMonth: ym,
      monthLabel: getMonthLabel(ym),
      totalOrders: mOrders.length,
      deliveredOrders,
      cancelledOrders,
      customerReturns,
      rtoOrders,
      totalUnitsSold,
      grossSales: pnl.grossSales,
      refunds: pnl.salesRefunds,
      netSales: pnl.netSales,
      marketplaceFees: pnl.totalMarketplaceCharges,
      productCost: pnl.netCogs,
      totalExpenses,
      settlementReceived: pnl.totalSettlementReceived,
      pendingSettlement: pnl.pendingSettlement,
      netProfit: pnl.finalNetProfit,
      netProfitMargin: pnl.profitMarginPct,
    };
  });
}

export function buildDailyRegisterRows(params: {
  orders: Order[];
  returns: ReturnRecord[];
  expenses: ExpenseRecord[];
  settlements: SettlementRecord[];
  firms: Firm[];
  sellerAccounts: SellerAccount[];
}): DailyRegisterRow[] {
  const { orders, returns, expenses, settlements, firms, sellerAccounts } = params;
  const firmMap = new Map(firms.map((f) => [f.id, f.name]));
  const accMap = new Map(sellerAccounts.map((a) => [a.id, a]));

  const rowMap = new Map<string, DailyRegisterRow>();

  const ensureRow = (
    date: string,
    firmId: string,
    firmName: string,
    marketplace: Marketplace,
    sellerAccountId: string,
    sellerAccountName: string
  ): DailyRegisterRow => {
    const key = `${date}|${sellerAccountId}`;
    let existing = rowMap.get(key);
    if (!existing) {
      const acc = accMap.get(sellerAccountId);
      existing = {
        date,
        firmId: firmId || acc?.firmId || '',
        firmName: firmName || firmMap.get(firmId) || 'Business',
        marketplace: marketplace || acc?.marketplace || 'Amazon',
        sellerAccountId,
        sellerAccountName: sellerAccountName || acc?.accountName || 'General',
        newOrders: 0,
        shipped: 0,
        delivered: 0,
        cancelled: 0,
        customerReturns: 0,
        rto: 0,
        salesAmount: 0,
        expenses: 0,
        settlementReceived: 0,
        remarks: '',
      };
      rowMap.set(key, existing);
    }
    return existing;
  };

  for (const o of orders) {
    const row = ensureRow(
      o.orderDate,
      o.firmId,
      o.firmName,
      o.marketplace,
      o.sellerAccountId,
      o.sellerAccountName
    );
    if (o.orderStatus === 'New' || o.orderStatus === 'Confirmed' || o.orderStatus === 'Packed') {
      row.newOrders += 1;
    } else if (o.orderStatus === 'Shipped') {
      row.shipped += 1;
    } else if (o.orderStatus === 'Delivered') {
      row.delivered += 1;
    } else if (o.orderStatus === 'Cancelled') {
      row.cancelled += 1;
    }
    if (o.orderStatus !== 'Cancelled') {
      row.salesAmount = round2(row.salesAmount + (o.totalAmount || 0));
    }
  }

  for (const r of returns) {
    const row = ensureRow(
      r.returnDate,
      r.firmId,
      r.firmName,
      r.marketplace,
      r.sellerAccountId,
      r.sellerAccountName
    );
    if (r.returnType === 'Customer Return') row.customerReturns += 1;
    else row.rto += 1;
  }

  for (const e of expenses) {
    const acc = e.sellerAccountId ? accMap.get(e.sellerAccountId) : undefined;
    const row = ensureRow(
      e.expenseDate,
      e.firmId,
      e.firmName,
      acc?.marketplace || 'Amazon',
      e.sellerAccountId || `${e.firmId}_general`,
      e.sellerAccountName || `${firmMap.get(e.firmId) || e.firmName} (Firm-level)`
    );
    row.expenses = round2(row.expenses + (e.amount || 0));
  }

  for (const s of settlements) {
    const row = ensureRow(
      s.settlementDate,
      s.firmId,
      s.firmName,
      s.marketplace,
      s.sellerAccountId,
      s.sellerAccountName
    );
    row.settlementReceived = round2(row.settlementReceived + (s.actualBankCredit || 0));
  }

  return Array.from(rowMap.values()).sort((a, b) =>
    b.date.localeCompare(a.date) || a.sellerAccountName.localeCompare(b.sellerAccountName)
  );
}

export interface ProductPerformanceRow {
  productId: string;
  sku: string;
  productName: string;
  category: string;
  unitsSold: number;
  grossSales: number;
  returnCount: number;
  rtoCount: number;
  refunds: number;
  productCost: number;
  marketplaceCharges: number;
  estimatedProfit: number;
  currentStock: number;
}

export function buildProductPerformance(params: {
  products: Product[];
  orders: Order[];
  returns: ReturnRecord[];
}): ProductPerformanceRow[] {
  const { products, orders, returns } = params;
  const map = new Map<string, ProductPerformanceRow>();

  for (const p of products) {
    map.set(p.sku.toUpperCase(), {
      productId: p.id,
      sku: p.sku,
      productName: p.name,
      category: p.category || 'General',
      unitsSold: 0,
      grossSales: 0,
      returnCount: 0,
      rtoCount: 0,
      refunds: 0,
      productCost: 0,
      marketplaceCharges: 0,
      estimatedProfit: 0,
      currentStock: p.currentStock,
    });
  }

  for (const o of orders) {
    if (o.orderStatus === 'Cancelled') continue;
    const key = o.sku.toUpperCase();
    let row = map.get(key);
    if (!row) {
      row = {
        productId: o.productId || key,
        sku: o.sku,
        productName: o.productName,
        category: 'Uncatalogued',
        unitsSold: 0,
        grossSales: 0,
        returnCount: 0,
        rtoCount: 0,
        refunds: 0,
        productCost: 0,
        marketplaceCharges: 0,
        estimatedProfit: 0,
        currentStock: 0,
      };
      map.set(key, row);
    }
    row.unitsSold += o.quantity;
    row.grossSales = round2(row.grossSales + o.totalAmount);
    row.productCost = round2(row.productCost + o.productPurchaseCost);
    row.marketplaceCharges = round2(
      row.marketplaceCharges +
        (o.marketplaceCommission || 0) +
        (o.shippingCharge || 0) +
        (o.otherPlatformFees || 0)
    );
  }

  for (const r of returns) {
    const key = r.sku.toUpperCase();
    const row = map.get(key);
    if (!row) continue;
    if (r.returnType === 'Customer Return') row.returnCount += r.returnedQuantity;
    else row.rtoCount += r.returnedQuantity;
    row.refunds = round2(row.refunds + (r.refundAmount || 0));
    row.marketplaceCharges = round2(row.marketplaceCharges + (r.returnShippingCharges || 0));
  }

  for (const row of map.values()) {
    row.estimatedProfit = round2(
      row.grossSales - row.refunds - row.productCost - row.marketplaceCharges
    );
  }

  return Array.from(map.values()).sort((a, b) => b.grossSales - a.grossSales);
}
