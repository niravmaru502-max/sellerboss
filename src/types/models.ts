import type { Timestamp } from 'firebase/firestore';

export type Marketplace = 'Amazon' | 'Flipkart';
export type MarketplaceFilter = 'All' | 'Amazon' | 'Flipkart';
export type RecordSource = 'manual' | 'imported';
export type StorageMode = 'firebase' | 'local';

export type DateRangePreset =
  | 'today'
  | 'yesterday'
  | 'thisWeek'
  | 'thisMonth'
  | 'previousMonth'
  | 'all'
  | 'custom';

export interface DateRangeFilter {
  preset: DateRangePreset;
  startDate: string; // YYYY-MM-DD (IST)
  endDate: string;   // YYYY-MM-DD (IST)
}

export interface BusinessScopeFilter {
  firmId: string;          // 'ALL' or specific firm id
  marketplace: MarketplaceFilter;
  sellerAccountId: string; // 'ALL' or specific seller account id
}

export type OrderStatus =
  | 'New'
  | 'Confirmed'
  | 'Packed'
  | 'Shipped'
  | 'Delivered'
  | 'Cancelled'
  | 'Customer Returned'
  | 'RTO';

export const ORDER_STATUSES: OrderStatus[] = [
  'New',
  'Confirmed',
  'Packed',
  'Shipped',
  'Delivered',
  'Cancelled',
  'Customer Returned',
  'RTO',
];

export type PaymentStatus = 'Pending' | 'Paid' | 'COD' | 'Settled' | 'Refunded';
export const PAYMENT_STATUSES: PaymentStatus[] = ['Pending', 'Paid', 'COD', 'Settled', 'Refunded'];

export type ReturnType = 'Customer Return' | 'RTO';
export type ProductCondition = 'Sellable' | 'Damaged' | 'Missing Parts' | 'Unopened' | 'Pending Inspection';
export type InventoryDisposition = 'Restocked' | 'Damaged' | 'Pending';

export type StockMovementType =
  | 'Stock In'
  | 'Stock Out'
  | 'Damaged'
  | 'Returned'
  | 'Order'
  | 'Adjustment';

export type ExpenseCategory =
  | 'Product Purchase'
  | 'Packaging Material'
  | 'Shipping'
  | 'Advertising'
  | 'Salary'
  | 'Electricity'
  | 'Rent'
  | 'Internet'
  | 'Office Expenses'
  | 'Other Expenses';

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Product Purchase',
  'Packaging Material',
  'Shipping',
  'Advertising',
  'Salary',
  'Electricity',
  'Rent',
  'Internet',
  'Office Expenses',
  'Other Expenses',
];

export const PAYMENT_METHODS = [
  'Bank Transfer',
  'UPI',
  'Cash',
  'Debit / Credit Card',
  'Marketplace Deduction',
  'Cheque',
] as const;

export interface Firm {
  id: string;
  ownerId: string;
  name: string;
  code: string;
  gstin?: string;
  pan?: string;
  state?: string;
  address?: string;
  contactEmail?: string;
  contactPhone?: string;
  notes?: string;
  isActive: boolean;
  createdAt?: Timestamp | string | null;
  updatedAt?: Timestamp | string | null;
}

export interface SellerAccount {
  id: string;
  ownerId: string;
  firmId: string;
  marketplace: Marketplace;
  accountName: string;
  sellerId?: string;
  bankAccountLabel?: string;
  defaultCommissionPct: number;
  defaultShippingCharge: number;
  isActive: boolean;
  notes?: string;
  createdAt?: Timestamp | string | null;
  updatedAt?: Timestamp | string | null;
}

export interface Product {
  id: string;
  ownerId: string;
  name: string;
  sku: string;
  category: string;
  purchasePrice: number;
  sellingPrice: number;
  openingStock: number;
  currentStock: number;
  damagedStock: number;
  returnedStock: number;
  reorderLevel: number;
  marketplace: Marketplace | 'Both';
  firmId: string;
  sellerAccountId: string;
  description?: string;
  source: RecordSource;
  createdAt?: Timestamp | string | null;
  updatedAt?: Timestamp | string | null;
}

export interface StockMovement {
  id: string;
  ownerId: string;
  date: string; // YYYY-MM-DD
  productId: string;
  productName: string;
  sku: string;
  firmId: string;
  sellerAccountId: string;
  movementType: StockMovementType;
  quantityDelta: number; // positive or negative
  previousStock: number;
  newStock: number;
  reason: string;
  referenceId?: string;
  createdAt?: Timestamp | string | null;
}

export interface OrderStatusHistoryEntry {
  status: OrderStatus;
  changedAt: string; // ISO IST timestamp
  note?: string;
}

export interface Order {
  id: string;
  ownerId: string;
  orderDate: string; // YYYY-MM-DD
  orderId: string;
  marketplace: Marketplace;
  firmId: string;
  firmName: string;
  sellerAccountId: string;
  sellerAccountName: string;
  productId?: string;
  productName: string;
  sku: string;
  quantity: number;
  sellingPrice: number;        // per-unit selling price
  totalAmount: number;         // quantity * sellingPrice
  productPurchaseCost: number; // total purchase cost for the order line (unitCost * quantity)
  shippingCharge: number;
  marketplaceCommission: number;
  otherPlatformFees: number;
  orderStatus: OrderStatus;
  paymentStatus: PaymentStatus;
  remarks?: string;
  source: RecordSource;
  statusHistory: OrderStatusHistoryEntry[];
  createdAt?: Timestamp | string | null;
  updatedAt?: Timestamp | string | null;
}

export interface ReturnRecord {
  id: string;
  ownerId: string;
  orderId: string;
  returnDate: string; // YYYY-MM-DD
  productId?: string;
  productName: string;
  sku: string;
  marketplace: Marketplace;
  firmId: string;
  firmName: string;
  sellerAccountId: string;
  sellerAccountName: string;
  returnType: ReturnType;
  returnReason: string;
  productCondition: ProductCondition;
  refundAmount: number;
  returnedQuantity: number;
  inventoryDisposition: InventoryDisposition;
  returnShippingCharges: number;
  damagedLoss: number;
  remarks?: string;
  source: RecordSource;
  createdAt?: Timestamp | string | null;
  updatedAt?: Timestamp | string | null;
}

export interface ExpenseRecord {
  id: string;
  ownerId: string;
  expenseDate: string; // YYYY-MM-DD
  firmId: string;
  firmName: string;
  sellerAccountId?: string; // optional
  sellerAccountName?: string;
  category: ExpenseCategory;
  description: string;
  amount: number;
  paymentMethod: string;
  invoiceNumber?: string;
  notes?: string;
  source: RecordSource;
  createdAt?: Timestamp | string | null;
  updatedAt?: Timestamp | string | null;
}

export interface SettlementRecord {
  id: string;
  ownerId: string;
  settlementDate: string; // YYYY-MM-DD
  marketplace: Marketplace;
  firmId: string;
  firmName: string;
  sellerAccountId: string;
  sellerAccountName: string;
  settlementId: string;
  grossOrderAmount: number;
  refunds: number;
  commission: number;
  shippingCharges: number;
  closingFees: number;
  otherMarketplaceCharges: number;
  adjustments: number; // positive adds to settlement, negative deducts
  tdsTcs: number;
  netSettlement: number;
  actualBankCredit: number;
  difference: number; // actualBankCredit - netSettlement
  paymentReference?: string;
  remarks?: string;
  source: RecordSource;
  createdAt?: Timestamp | string | null;
  updatedAt?: Timestamp | string | null;
}

export interface AccountingAdjustment {
  id: string;
  ownerId: string;
  date: string; // YYYY-MM-DD
  firmId: string;
  sellerAccountId?: string;
  type: 'Addition' | 'Deduction';
  category: string;
  amount: number;
  reason: string;
  notes?: string;
  createdAt?: Timestamp | string | null;
  updatedAt?: Timestamp | string | null;
}

export interface AppSettings {
  id?: string;
  ownerId: string;
  businessName: string;
  adminName?: string;
  adminEmail?: string;
  currency: string;
  dateFormat: string;
  timezone: string;
  defaultAmazonCommissionPct: number;
  defaultFlipkartCommissionPct: number;
  defaultShippingCharge: number;
  defaultOtherPlatformFee: number;
  lowStockDefaultThreshold: number;
  updatedAt?: Timestamp | string | null;
}

export interface ProfitLossStatement {
  grossSales: number;
  salesRefunds: number;
  netSales: number;
  grossCogs: number;
  restockedInventoryRecovery: number;
  netCogs: number;
  grossProfit: number;
  marketplaceCommission: number;
  shippingCharges: number;
  otherPlatformCharges: number;
  returnShippingCharges: number;
  totalMarketplaceCharges: number;
  advertisingExpenses: number;
  operatingExpenses: number;
  operatingProfit: number;
  otherExpenses: number;
  damagedProductLoss: number;
  adjustmentAdditions: number;
  adjustmentDeductions: number;
  netAdjustments: number;
  finalNetProfit: number;
  profitMarginPct: number;
  productPurchaseOutlayExcluded: number;
  totalSettlementReceived: number;
  expectedSettlement: number;
  pendingSettlement: number;
  settlementBankDifference: number;
}

export interface DashboardKPIs {
  totalOrders: number;
  newOrders: number;
  shippedOrders: number;
  deliveredOrders: number;
  cancelledOrders: number;
  customerReturns: number;
  rtoOrders: number;
  grossSales: number;
  netSales: number;
  totalMarketplaceCharges: number;
  totalProductCost: number;
  totalExpenses: number;
  totalSettlementReceived: number;
  actualNetProfit: number;
  profitMarginPct: number;
}

export interface MonthlyReportRow {
  yearMonth: string; // YYYY-MM
  monthLabel: string;
  totalOrders: number;
  deliveredOrders: number;
  cancelledOrders: number;
  customerReturns: number;
  rtoOrders: number;
  totalUnitsSold: number;
  grossSales: number;
  refunds: number;
  netSales: number;
  marketplaceFees: number;
  productCost: number;
  totalExpenses: number;
  settlementReceived: number;
  pendingSettlement: number;
  netProfit: number;
  netProfitMargin: number;
}

export interface DailyRegisterRow {
  date: string;
  firmId: string;
  firmName: string;
  marketplace: Marketplace;
  sellerAccountId: string;
  sellerAccountName: string;
  newOrders: number;
  shipped: number;
  delivered: number;
  cancelled: number;
  customerReturns: number;
  rto: number;
  salesAmount: number;
  expenses: number;
  settlementReceived: number;
  remarks: string;
}

export interface BusinessBackupPayload {
  version: string;
  exportedAtIST: string;
  storageMode: StorageMode;
  firms: Firm[];
  sellerAccounts: SellerAccount[];
  products: Product[];
  stockMovements: StockMovement[];
  orders: Order[];
  returns: ReturnRecord[];
  expenses: ExpenseRecord[];
  settlements: SettlementRecord[];
  accountingAdjustments: AccountingAdjustment[];
  settings: AppSettings | null;
}
