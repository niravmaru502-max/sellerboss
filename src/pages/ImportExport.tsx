import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  FileUp,
  RotateCcw,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useBusinessData } from '../context/BusinessDataContext';
import {
  createExpenseRecord,
  createOrderDuplicateSafe,
  createProduct,
  createSettlementDuplicateSafe,
  restoreBackupSafely,
} from '../services/dataStore';
import {
  EXPENSE_CATEGORIES,
  ORDER_STATUSES,
  PAYMENT_STATUSES,
  type BusinessBackupPayload,
  type ExpenseCategory,
  type Marketplace,
  type OrderStatus,
  type PaymentStatus,
} from '../types/models';
import {
  exportMultiSheetExcel,
  exportToCSV,
  exportToExcel,
  exportToJSON,
  parseSpreadsheetFile,
} from '../utils/exportUtils';
import {
  getNowTimestampIST,
  getTodayIST,
  parseFlexibleDateToISO,
  parseNumericValue,
  round2,
} from '../utils/formatters';

type ImportKind = 'amazon_orders' | 'flipkart_orders' | 'expenses' | 'inventory' | 'settlements';

interface FieldSpec {
  key: string;
  label: string;
  required?: boolean;
  aliases: string[];
}

const IMPORT_SPECS: Record<
  ImportKind,
  { label: string; marketplace?: Marketplace; fields: FieldSpec[]; templateRow: Record<string, string | number> }
> = {
  amazon_orders: {
    label: 'Amazon Orders CSV / Excel',
    marketplace: 'Amazon',
    fields: [
      { key: 'orderId', label: 'Order ID', required: true, aliases: ['amazon-order-id', 'order id', 'order_id', 'orderid', 'order number'] },
      { key: 'orderDate', label: 'Order Date', required: true, aliases: ['purchase-date', 'order date', 'order_date', 'date'] },
      { key: 'productName', label: 'Product Name', required: true, aliases: ['product-name', 'product name', 'title', 'item name', 'item-name'] },
      { key: 'sku', label: 'SKU', required: true, aliases: ['sku', 'seller-sku', 'merchant-sku', 'asin'] },
      { key: 'quantity', label: 'Quantity', aliases: ['quantity', 'quantity-purchased', 'qty', 'units'] },
      { key: 'sellingPrice', label: 'Selling Price (Unit)', aliases: ['item-price', 'selling price', 'unit price', 'price', 'amount'] },
      { key: 'productPurchaseCost', label: 'Purchase Cost (Total)', aliases: ['purchase cost', 'cost', 'cogs', 'product cost'] },
      { key: 'shippingCharge', label: 'Shipping Charge', aliases: ['shipping-price', 'shipping', 'shipping charge', 'delivery fee'] },
      { key: 'marketplaceCommission', label: 'Commission', aliases: ['commission', 'referral fee', 'marketplace commission'] },
      { key: 'otherPlatformFees', label: 'Other Platform Fees', aliases: ['other fees', 'closing fee', 'platform fee', 'other charges'] },
      { key: 'orderStatus', label: 'Order Status', aliases: ['order-status', 'order status', 'status', 'item-status'] },
      { key: 'paymentStatus', label: 'Payment Status', aliases: ['payment status', 'payment-method', 'payment'] },
      { key: 'remarks', label: 'Remarks', aliases: ['remarks', 'notes', 'comment'] },
    ],
    templateRow: {
      'Order ID': '408-1234567-8901234',
      'Order Date': getTodayIST(),
      'Product Name': 'Stainless Steel Insulated Bottle 1L',
      SKU: 'BOTTLE-SS-1L',
      Quantity: 1,
      'Selling Price': 799,
      'Purchase Cost': 340,
      'Shipping Charge': 65,
      Commission: 119.85,
      'Other Fees': 20,
      'Order Status': 'Delivered',
      'Payment Status': 'Settled',
      Remarks: 'Sample Amazon row',
    },
  },
  flipkart_orders: {
    label: 'Flipkart Orders CSV / Excel',
    marketplace: 'Flipkart',
    fields: [
      { key: 'orderId', label: 'Order ID', required: true, aliases: ['order_id', 'order id', 'order item id', 'orderid'] },
      { key: 'orderDate', label: 'Order Date', required: true, aliases: ['order_date', 'order date', 'ordered on', 'date'] },
      { key: 'productName', label: 'Product Name', required: true, aliases: ['product', 'product title', 'product name', 'title'] },
      { key: 'sku', label: 'SKU / FSN', required: true, aliases: ['sku', 'seller sku', 'fsn'] },
      { key: 'quantity', label: 'Quantity', aliases: ['quantity', 'qty'] },
      { key: 'sellingPrice', label: 'Selling Price (Unit)', aliases: ['selling price', 'price', 'invoice amount', 'total'] },
      { key: 'productPurchaseCost', label: 'Purchase Cost (Total)', aliases: ['purchase cost', 'cost', 'cogs'] },
      { key: 'shippingCharge', label: 'Shipping Charge', aliases: ['shipping fee', 'shipping charge', 'shipping'] },
      { key: 'marketplaceCommission', label: 'Commission', aliases: ['commission', 'commission fee'] },
      { key: 'otherPlatformFees', label: 'Other Platform Fees', aliases: ['fixed fee', 'collection fee', 'other fees'] },
      { key: 'orderStatus', label: 'Order Status', aliases: ['order state', 'status', 'order status'] },
      { key: 'paymentStatus', label: 'Payment Status', aliases: ['payment type', 'payment status', 'payment'] },
      { key: 'remarks', label: 'Remarks', aliases: ['remarks', 'notes'] },
    ],
    templateRow: {
      'Order ID': 'OD33192837465001',
      'Order Date': getTodayIST(),
      'Product Title': 'Cotton Bedsheet Queen Size',
      SKU: 'BED-CTN-QN-01',
      Quantity: 1,
      'Selling Price': 899,
      'Purchase Cost': 410,
      'Shipping Fee': 60,
      'Commission Fee': 125.86,
      'Fixed Fee': 18,
      'Order State': 'Delivered',
      'Payment Status': 'Settled',
      Remarks: 'Sample Flipkart row',
    },
  },
  expenses: {
    label: 'Expenses CSV / Excel',
    fields: [
      { key: 'expenseDate', label: 'Expense Date', required: true, aliases: ['date', 'expense date', 'expense_date'] },
      { key: 'category', label: 'Category', required: true, aliases: ['category', 'expense category', 'type'] },
      { key: 'description', label: 'Description', required: true, aliases: ['description', 'particulars', 'details', 'item'] },
      { key: 'amount', label: 'Amount (₹)', required: true, aliases: ['amount', 'total', 'cost', 'inr'] },
      { key: 'paymentMethod', label: 'Payment Method', aliases: ['payment method', 'mode', 'payment mode', 'paid via'] },
      { key: 'invoiceNumber', label: 'Invoice Number', aliases: ['invoice', 'invoice number', 'bill no', 'ref'] },
      { key: 'notes', label: 'Notes', aliases: ['notes', 'remarks'] },
    ],
    templateRow: {
      'Expense Date': getTodayIST(),
      Category: 'Packaging Material',
      Description: 'Corrugated boxes 10x8x4 (200 pcs)',
      Amount: 2400,
      'Payment Method': 'UPI',
      'Invoice Number': 'INV-2026-041',
      Notes: 'Local vendor bill',
    },
  },
  inventory: {
    label: 'Products & Inventory CSV / Excel',
    fields: [
      { key: 'name', label: 'Product Name', required: true, aliases: ['product name', 'name', 'title'] },
      { key: 'sku', label: 'SKU', required: true, aliases: ['sku', 'seller sku', 'code'] },
      { key: 'category', label: 'Category', aliases: ['category', 'group'] },
      { key: 'purchasePrice', label: 'Purchase Price (₹)', aliases: ['purchase price', 'cost', 'buying price', 'cost price'] },
      { key: 'sellingPrice', label: 'Selling Price (₹)', aliases: ['selling price', 'price', 'mrp', 'sale price'] },
      { key: 'openingStock', label: 'Opening / Current Stock', aliases: ['opening stock', 'current stock', 'stock', 'qty', 'quantity'] },
      { key: 'reorderLevel', label: 'Reorder Alert Level', aliases: ['reorder level', 'low stock', 'min stock'] },
      { key: 'description', label: 'Description', aliases: ['description', 'notes'] },
    ],
    templateRow: {
      'Product Name': 'Stainless Steel Insulated Bottle 1L',
      SKU: 'BOTTLE-SS-1L',
      Category: 'Kitchen & Home',
      'Purchase Price': 340,
      'Selling Price': 799,
      'Opening Stock': 50,
      'Reorder Level': 10,
      Description: 'Double wall vacuum insulated',
    },
  },
  settlements: {
    label: 'Marketplace Settlements CSV / Excel',
    fields: [
      { key: 'settlementId', label: 'Settlement ID', required: true, aliases: ['settlement id', 'settlement-id', 'neft id', 'payout id'] },
      { key: 'settlementDate', label: 'Settlement Date', required: true, aliases: ['settlement date', 'date', 'deposit-date', 'payout date'] },
      { key: 'grossOrderAmount', label: 'Gross Order Amount', required: true, aliases: ['gross order amount', 'gross sales', 'order amount', 'sales'] },
      { key: 'refunds', label: 'Refunds', aliases: ['refunds', 'refund', 'returns'] },
      { key: 'commission', label: 'Commission', aliases: ['commission', 'referral fee'] },
      { key: 'shippingCharges', label: 'Shipping Charges', aliases: ['shipping', 'shipping charges', 'delivery fee'] },
      { key: 'closingFees', label: 'Closing / Fixed Fees', aliases: ['closing fee', 'closing fees', 'fixed fee'] },
      { key: 'otherMarketplaceCharges', label: 'Other Charges', aliases: ['other charges', 'other fees', 'platform fee'] },
      { key: 'adjustments', label: 'Adjustments (+/-)', aliases: ['adjustments', 'adjustment', 'reimbursement'] },
      { key: 'tdsTcs', label: 'TDS / TCS', aliases: ['tds', 'tcs', 'tds/tcs', 'tax withheld'] },
      { key: 'actualBankCredit', label: 'Actual Bank Credit', aliases: ['bank credit', 'actual bank credit', 'net payout', 'net settlement', 'payout'] },
      { key: 'paymentReference', label: 'Payment Reference / UTR', aliases: ['utr', 'reference', 'payment reference', 'bank ref'] },
      { key: 'remarks', label: 'Remarks', aliases: ['remarks', 'notes'] },
    ],
    templateRow: {
      'Settlement ID': 'STL-AMZ-2026-11A',
      'Settlement Date': getTodayIST(),
      'Gross Order Amount': 42500,
      Refunds: 1600,
      Commission: 6100,
      'Shipping Charges': 2450,
      'Closing Fees': 480,
      'Other Charges': 320,
      Adjustments: 0,
      'TDS/TCS': 410,
      'Actual Bank Credit': 31140,
      'Payment Reference': 'UTR98273645112',
      Remarks: 'Weekly payout',
    },
  },
};

function autoMapHeaders(headers: string[], fields: FieldSpec[]): Record<string, string> {
  const mapping: Record<string, string> = {};
  const normalized = headers.map((h) => ({ raw: h, norm: h.toLowerCase().trim() }));

  for (const field of fields) {
    const exact = normalized.find((h) => field.aliases.includes(h.norm));
    if (exact) {
      mapping[field.key] = exact.raw;
      continue;
    }
    const partial = normalized.find((h) =>
      field.aliases.some((alias) => h.norm.includes(alias) || alias.includes(h.norm))
    );
    if (partial) {
      mapping[field.key] = partial.raw;
    }
  }
  return mapping;
}

function normalizeOrderStatus(raw: string): OrderStatus {
  const s = raw.trim().toLowerCase();
  if (!s) return 'New';
  if (s.includes('rto') || s.includes('undelivered')) return 'RTO';
  if (s.includes('return') || s.includes('refund')) return 'Customer Returned';
  if (s.includes('cancel')) return 'Cancelled';
  if (s.includes('deliver')) return 'Delivered';
  if (s.includes('ship') || s.includes('dispatch') || s.includes('transit')) return 'Shipped';
  if (s.includes('pack') || s.includes('ready')) return 'Packed';
  if (s.includes('confirm')) return 'Confirmed';
  const exact = ORDER_STATUSES.find((st) => st.toLowerCase() === s);
  return exact || 'New';
}

function normalizePaymentStatus(raw: string): PaymentStatus {
  const s = raw.trim().toLowerCase();
  if (s.includes('settle')) return 'Settled';
  if (s.includes('refund')) return 'Refunded';
  if (s.includes('cod') || s.includes('cash')) return 'COD';
  if (s.includes('paid') || s.includes('prepaid')) return 'Paid';
  const exact = PAYMENT_STATUSES.find((st) => st.toLowerCase() === s);
  return exact || 'Pending';
}

function normalizeExpenseCategory(raw: string): ExpenseCategory {
  const s = raw.trim().toLowerCase();
  const exact = EXPENSE_CATEGORIES.find((c) => c.toLowerCase() === s);
  if (exact) return exact;
  if (s.includes('pack') || s.includes('box')) return 'Packaging Material';
  if (s.includes('ad') || s.includes('ppc') || s.includes('market')) return 'Advertising';
  if (s.includes('sal') || s.includes('staff') || s.includes('wage')) return 'Salary';
  if (s.includes('elect') || s.includes('power')) return 'Electricity';
  if (s.includes('rent')) return 'Rent';
  if (s.includes('net') || s.includes('wifi') || s.includes('broadband')) return 'Internet';
  if (s.includes('ship') || s.includes('courier')) return 'Shipping';
  if (s.includes('purch') || s.includes('stock') || s.includes('inventory')) return 'Product Purchase';
  if (s.includes('office')) return 'Office Expenses';
  return 'Other Expenses';
}

export function ImportExport() {
  const { storageMode } = useAuth();
  const {
    dataCtx,
    firms,
    sellerAccounts,
    products,
    stockMovements,
    orders,
    returns,
    expenses,
    settlements,
    adjustments,
    settings,
    firmMap,
    sellerAccountMap,
    refreshData,
  } = useBusinessData();

  // Import Wizard State
  const [importKind, setImportKind] = useState<ImportKind>('amazon_orders');
  const [selectedFirmId, setSelectedFirmId] = useState<string>('');
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [autoDeductStock, setAutoDeductStock] = useState<boolean>(false);
  const [settlementMarketplace, setSettlementMarketplace] = useState<Marketplace>('Amazon');

  const [fileName, setFileName] = useState<string>('');
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<Record<string, unknown>[]>([]);
  const [columnMap, setColumnMap] = useState<Record<string, string>>({});
  const [importing, setImporting] = useState<boolean>(false);
  const [importResult, setImportResult] = useState<{
    imported: number;
    duplicates: number;
    errors: string[];
  } | null>(null);

  // Backup / Restore State
  const [overwriteBackup, setOverwriteBackup] = useState<boolean>(false);
  const [restoring, setRestoring] = useState<boolean>(false);
  const [restoreResult, setRestoreResult] = useState<{
    restored: number;
    skipped: number;
    errors: string[];
  } | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  const spec = IMPORT_SPECS[importKind];

  const effectiveFirmId = selectedFirmId || firms[0]?.id || '';
  const targetMarketplace: Marketplace | undefined =
    importKind === 'settlements' ? settlementMarketplace : spec.marketplace;

  const matchingAccounts = useMemo(
    () =>
      sellerAccounts.filter((acc) => {
        if (effectiveFirmId && acc.firmId !== effectiveFirmId) return false;
        if (targetMarketplace && acc.marketplace !== targetMarketplace) return false;
        return true;
      }),
    [sellerAccounts, effectiveFirmId, targetMarketplace]
  );

  const effectiveAccountId =
    matchingAccounts.some((a) => a.id === selectedAccountId)
      ? selectedAccountId
      : matchingAccounts[0]?.id || '';

  const productBySku = useMemo(
    () => new Map(products.map((p) => [p.sku.toUpperCase(), p])),
    [products]
  );

  const existingOrderKeySet = useMemo(
    () =>
      new Set(
        orders.map((o) => `${o.marketplace}|${o.sellerAccountId}|${o.orderId.trim().toUpperCase()}`)
      ),
    [orders]
  );

  const existingSettlementKeySet = useMemo(
    () =>
      new Set(
        settlements.map(
          (s) => `${s.marketplace}|${s.sellerAccountId}|${s.settlementId.trim().toUpperCase()}`
        )
      ),
    [settlements]
  );

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFeedbackError(null);
    setImportResult(null);
    try {
      const parsed = await parseSpreadsheetFile(file);
      if (parsed.rows.length === 0) {
        setFeedbackError('The uploaded file contains no data rows.');
        return;
      }
      setFileName(file.name);
      setHeaders(parsed.headers);
      setRawRows(parsed.rows);
      setColumnMap(autoMapHeaders(parsed.headers, spec.fields));
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : 'Failed to parse spreadsheet file.');
    }
    e.target.value = '';
  };

  const handleKindChange = (kind: ImportKind) => {
    setImportKind(kind);
    setImportResult(null);
    setFeedbackError(null);
    if (headers.length > 0) {
      setColumnMap(autoMapHeaders(headers, IMPORT_SPECS[kind].fields));
    }
  };

  const previewSummary = useMemo(() => {
    if (!rawRows.length) return { valid: 0, duplicates: 0, missingRequired: 0 };
    const reqKeys = spec.fields.filter((f) => f.required).map((f) => f.key);
    let valid = 0;
    let duplicates = 0;
    let missingRequired = 0;

    for (const row of rawRows) {
      const hasMissing = reqKeys.some((k) => {
        const col = columnMap[k];
        return !col || String(row[col] ?? '').trim() === '';
      });
      if (hasMissing) {
        missingRequired += 1;
        continue;
      }
      if (importKind === 'amazon_orders' || importKind === 'flipkart_orders') {
        const oid = String(row[columnMap.orderId] ?? '').trim().toUpperCase();
        const key = `${spec.marketplace}|${effectiveAccountId}|${oid}`;
        if (existingOrderKeySet.has(key)) {
          duplicates += 1;
          continue;
        }
      } else if (importKind === 'settlements') {
        const sid = String(row[columnMap.settlementId] ?? '').trim().toUpperCase();
        const key = `${settlementMarketplace}|${effectiveAccountId}|${sid}`;
        if (existingSettlementKeySet.has(key)) {
          duplicates += 1;
          continue;
        }
      }
      valid += 1;
    }
    return { valid, duplicates, missingRequired };
  }, [
    rawRows,
    spec,
    columnMap,
    importKind,
    effectiveAccountId,
    existingOrderKeySet,
    existingSettlementKeySet,
    settlementMarketplace,
  ]);

  const handleRunImport = async () => {
    setFeedbackError(null);
    setImportResult(null);

    if (!rawRows.length) {
      setFeedbackError('Upload a CSV or Excel file first.');
      return;
    }

    const firm = firmMap.get(effectiveFirmId);
    const acc = sellerAccountMap.get(effectiveAccountId);

    if (!firm) {
      setFeedbackError('Please select a target Business Firm.');
      return;
    }
    if ((importKind === 'amazon_orders' || importKind === 'flipkart_orders' || importKind === 'settlements') && !acc) {
      setFeedbackError('Please select a matching Seller Account for this marketplace.');
      return;
    }

    const missingMappings = spec.fields.filter((f) => f.required && !columnMap[f.key]);
    if (missingMappings.length > 0) {
      setFeedbackError(
        `Please map required column(s): ${missingMappings.map((m) => m.label).join(', ')}`
      );
      return;
    }

    setImporting(true);
    let imported = 0;
    let duplicates = 0;
    const errors: string[] = [];

    try {
      for (let i = 0; i < rawRows.length; i++) {
        const row = rawRows[i];
        const rowNum = i + 2;
        const val = (key: string) => (columnMap[key] ? row[columnMap[key]] : undefined);

        try {
          if (importKind === 'amazon_orders' || importKind === 'flipkart_orders') {
            const orderId = String(val('orderId') ?? '').trim();
            const productName = String(val('productName') ?? '').trim();
            const sku = String(val('sku') ?? '').trim().toUpperCase();
            if (!orderId || !productName || !sku) {
              errors.push(`Row ${rowNum}: Missing Order ID, Product Name, or SKU.`);
              continue;
            }
            const qty = Math.max(1, Math.round(parseNumericValue(val('quantity')) || 1));
            const matchedProduct = productBySku.get(sku);
            const sellingPrice =
              parseNumericValue(val('sellingPrice')) || matchedProduct?.sellingPrice || 0;
            const purchaseCostRaw = parseNumericValue(val('productPurchaseCost'));
            const purchaseCost =
              purchaseCostRaw > 0
                ? purchaseCostRaw
                : matchedProduct
                  ? round2(matchedProduct.purchasePrice * qty)
                  : 0;
            const commissionRaw = parseNumericValue(val('marketplaceCommission'));
            const commission =
              commissionRaw > 0
                ? commissionRaw
                : acc
                  ? round2((sellingPrice * qty * acc.defaultCommissionPct) / 100)
                  : 0;
            const shippingRaw = parseNumericValue(val('shippingCharge'));
            const shipping = shippingRaw > 0 ? shippingRaw : acc?.defaultShippingCharge || 0;

            const res = await createOrderDuplicateSafe(
              dataCtx,
              {
                orderDate: parseFlexibleDateToISO(val('orderDate')),
                orderId,
                marketplace: spec.marketplace!,
                firmId: firm.id,
                firmName: firm.name,
                sellerAccountId: acc!.id,
                sellerAccountName: acc!.accountName,
                productId: matchedProduct?.id,
                productName,
                sku,
                quantity: qty,
                sellingPrice,
                productPurchaseCost: purchaseCost,
                shippingCharge: shipping,
                marketplaceCommission: commission,
                otherPlatformFees: parseNumericValue(val('otherPlatformFees')),
                orderStatus: normalizeOrderStatus(String(val('orderStatus') ?? '')),
                paymentStatus: normalizePaymentStatus(String(val('paymentStatus') ?? '')),
                remarks: String(val('remarks') ?? ''),
                source: 'imported',
              },
              matchedProduct,
              autoDeductStock
            );
            if (res.duplicate) duplicates += 1;
            else imported += 1;
          } else if (importKind === 'expenses') {
            const description = String(val('description') ?? '').trim();
            const amount = parseNumericValue(val('amount'));
            if (!description || amount <= 0) {
              errors.push(`Row ${rowNum}: Missing Description or valid positive Amount.`);
              continue;
            }
            await createExpenseRecord(dataCtx, {
              expenseDate: parseFlexibleDateToISO(val('expenseDate')),
              firmId: firm.id,
              firmName: firm.name,
              sellerAccountId: acc?.id || '',
              sellerAccountName: acc?.accountName || '',
              category: normalizeExpenseCategory(String(val('category') ?? '')),
              description,
              amount,
              paymentMethod: String(val('paymentMethod') ?? '').trim() || 'Bank Transfer',
              invoiceNumber: String(val('invoiceNumber') ?? '').trim(),
              notes: String(val('notes') ?? '').trim(),
              source: 'imported',
            });
            imported += 1;
          } else if (importKind === 'inventory') {
            const name = String(val('name') ?? '').trim();
            const sku = String(val('sku') ?? '').trim().toUpperCase();
            if (!name || !sku) {
              errors.push(`Row ${rowNum}: Missing Product Name or SKU.`);
              continue;
            }
            if (productBySku.has(sku)) {
              duplicates += 1;
              continue;
            }
            await createProduct(dataCtx, {
              name,
              sku,
              category: String(val('category') ?? '').trim() || 'General',
              purchasePrice: parseNumericValue(val('purchasePrice')),
              sellingPrice: parseNumericValue(val('sellingPrice')),
              openingStock: Math.max(0, Math.round(parseNumericValue(val('openingStock')))),
              reorderLevel:
                Math.max(0, Math.round(parseNumericValue(val('reorderLevel')))) ||
                settings.lowStockDefaultThreshold ||
                10,
              marketplace: acc ? acc.marketplace : 'Both',
              firmId: firm.id,
              sellerAccountId: acc?.id || sellerAccounts[0]?.id || '',
              description: String(val('description') ?? '').trim(),
              source: 'imported',
            });
            imported += 1;
          } else if (importKind === 'settlements') {
            const settlementId = String(val('settlementId') ?? '').trim();
            if (!settlementId) {
              errors.push(`Row ${rowNum}: Missing Settlement ID.`);
              continue;
            }
            const grossOrderAmount = parseNumericValue(val('grossOrderAmount'));
            const refunds = parseNumericValue(val('refunds'));
            const commission = parseNumericValue(val('commission'));
            const shippingCharges = parseNumericValue(val('shippingCharges'));
            const closingFees = parseNumericValue(val('closingFees'));
            const otherMarketplaceCharges = parseNumericValue(val('otherMarketplaceCharges'));
            const adjustmentsAmt = parseNumericValue(val('adjustments'));
            const tdsTcs = parseNumericValue(val('tdsTcs'));
            const actualBankCredit = parseNumericValue(val('actualBankCredit'));

            const res = await createSettlementDuplicateSafe(dataCtx, {
              settlementDate: parseFlexibleDateToISO(val('settlementDate')),
              marketplace: settlementMarketplace,
              firmId: firm.id,
              firmName: firm.name,
              sellerAccountId: acc!.id,
              sellerAccountName: acc!.accountName,
              settlementId,
              grossOrderAmount,
              refunds,
              commission,
              shippingCharges,
              closingFees,
              otherMarketplaceCharges,
              adjustments: adjustmentsAmt,
              tdsTcs,
              actualBankCredit,
              paymentReference: String(val('paymentReference') ?? '').trim(),
              remarks: String(val('remarks') ?? '').trim(),
              source: 'imported',
            });
            if (res.duplicate) duplicates += 1;
            else imported += 1;
          }
        } catch (rowErr) {
          errors.push(`Row ${rowNum}: ${rowErr instanceof Error ? rowErr.message : String(rowErr)}`);
        }
      }

      await refreshData();
      setImportResult({ imported, duplicates, errors });
    } finally {
      setImporting(false);
    }
  };

  const handleDownloadBackup = () => {
    const payload: BusinessBackupPayload = {
      version: '2.0',
      exportedAtIST: getNowTimestampIST(),
      storageMode,
      firms,
      sellerAccounts,
      products,
      stockMovements,
      orders,
      returns,
      expenses,
      settlements,
      accountingAdjustments: adjustments,
      settings,
    };
    exportToJSON(`seller_books_full_backup_${getTodayIST()}`, payload);
  };

  const handleRestoreBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFeedbackError(null);
    setRestoreResult(null);
    setRestoring(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as BusinessBackupPayload;
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.firms)) {
        throw new Error('Invalid backup JSON format. Expected a Seller Books backup file.');
      }
      const res = await restoreBackupSafely(dataCtx, parsed, overwriteBackup);
      await refreshData();
      setRestoreResult(res);
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : 'Failed to restore JSON backup.');
    } finally {
      setRestoring(false);
      e.target.value = '';
    }
  };

  const handleExportWorkbook = () => {
    exportMultiSheetExcel(`seller_books_complete_${getTodayIST()}`, [
      { name: 'Firms', rows: firms as unknown as Record<string, unknown>[] },
      { name: 'Seller Accounts', rows: sellerAccounts as unknown as Record<string, unknown>[] },
      { name: 'Orders', rows: orders as unknown as Record<string, unknown>[] },
      { name: 'Returns & RTO', rows: returns as unknown as Record<string, unknown>[] },
      { name: 'Products', rows: products as unknown as Record<string, unknown>[] },
      { name: 'Expenses', rows: expenses as unknown as Record<string, unknown>[] },
      { name: 'Settlements', rows: settlements as unknown as Record<string, unknown>[] },
      { name: 'Adjustments', rows: adjustments as unknown as Record<string, unknown>[] },
    ]);
  };

  return (
    <div className="space-y-6">
      {feedbackError && (
        <div className="p-3.5 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{feedbackError}</span>
        </div>
      )}

      {/* SECTION 1: CSV / EXCEL IMPORT WIZARD */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <FileUp className="w-5 h-5 text-blue-600" />
              CSV / Excel Import Wizard (Duplicate-Safe)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Import Amazon India, Flipkart India, Expense, Inventory, or Settlement sheets with
              automatic column mapping, preview, and duplicate protection.
            </p>
          </div>
          <button
            type="button"
            onClick={() => exportToCSV(`${importKind}_sample_template`, [spec.templateRow])}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 rounded-lg transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            Download Sample CSV Template
          </button>
        </div>

        {/* Step 1: Select Import Type + Scope */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              1. Import Type
            </label>
            <select
              value={importKind}
              onChange={(e) => handleKindChange(e.target.value as ImportKind)}
              className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
            >
              {(Object.keys(IMPORT_SPECS) as ImportKind[]).map((k) => (
                <option key={k} value={k}>
                  {IMPORT_SPECS[k].label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              2. Target Business Firm
            </label>
            <select
              value={effectiveFirmId}
              onChange={(e) => {
                setSelectedFirmId(e.target.value);
                setSelectedAccountId('');
              }}
              className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
            >
              {firms.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>

          {importKind === 'settlements' && (
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                Marketplace
              </label>
              <select
                value={settlementMarketplace}
                onChange={(e) => {
                  setSettlementMarketplace(e.target.value as Marketplace);
                  setSelectedAccountId('');
                }}
                className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              >
                <option value="Amazon">Amazon</option>
                <option value="Flipkart">Flipkart</option>
              </select>
            </div>
          )}

          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              3. Seller Account {importKind === 'expenses' || importKind === 'inventory' ? '(Optional)' : '(Required)'}
            </label>
            <select
              value={effectiveAccountId}
              onChange={(e) => setSelectedAccountId(e.target.value)}
              className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
            >
              {(importKind === 'expenses' || importKind === 'inventory') && (
                <option value="">Firm-Level / All Accounts</option>
              )}
              {matchingAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.accountName} ({acc.marketplace})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Upload Dropzone */}
        <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
              {fileName ? `Loaded: ${fileName} (${rawRows.length} rows)` : 'Upload .CSV, .XLSX, or .XLS file'}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Existing records are never overwritten. Duplicate Order IDs / Settlement IDs / SKUs are skipped automatically.
            </p>
          </div>
          <div className="flex items-center gap-3">
            {(importKind === 'amazon_orders' || importKind === 'flipkart_orders') && (
              <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoDeductStock}
                  onChange={(e) => setAutoDeductStock(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600"
                />
                Auto-deduct stock
              </label>
            )}
            <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer transition-colors">
              <Upload className="w-4 h-4" />
              Choose File
              <input
                type="file"
                accept=".csv,.xlsx,.xls"
                onChange={(e) => void handleFileChange(e)}
                className="hidden"
              />
            </label>
          </div>
        </div>

        {/* Step 2: Column Mapping + Preview */}
        {rawRows.length > 0 && (
          <div className="space-y-4 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Column Mapping & Validation Preview
              </h3>
              <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums">
                <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                  Ready to import: {previewSummary.valid}
                </span>
                <span className="text-amber-700 dark:text-amber-400 font-medium">
                  Duplicates skipped: {previewSummary.duplicates}
                </span>
                {previewSummary.missingRequired > 0 && (
                  <span className="text-red-600 dark:text-red-400 font-medium">
                    Missing required: {previewSummary.missingRequired}
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
              {spec.fields.map((field) => (
                <div key={field.key}>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    {field.label} {field.required && <span className="text-red-500">*</span>}
                  </label>
                  <select
                    value={columnMap[field.key] || ''}
                    onChange={(e) =>
                      setColumnMap((prev) => ({ ...prev, [field.key]: e.target.value }))
                    }
                    className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-100"
                  >
                    <option value="">— Ignore / Auto —</option>
                    {headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>

            {/* Preview first 6 rows */}
            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium">#</th>
                    {spec.fields.slice(0, 7).map((f) => (
                      <th key={f.key} className="px-3 py-2 text-left font-medium whitespace-nowrap">
                        {f.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {rawRows.slice(0, 6).map((row, idx) => (
                    <tr key={idx} className="text-slate-700 dark:text-slate-300">
                      <td className="px-3 py-1.5 text-slate-400 tabular-nums">{idx + 1}</td>
                      {spec.fields.slice(0, 7).map((f) => (
                        <td key={f.key} className="px-3 py-1.5 max-w-[180px] truncate tabular-nums">
                          {columnMap[f.key] ? String(row[columnMap[f.key]] ?? '—') : '—'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  setRawRows([]);
                  setHeaders([]);
                  setFileName('');
                  setImportResult(null);
                }}
                className="px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
              >
                Clear File
              </button>
              <button
                type="button"
                disabled={importing}
                onClick={() => void handleRunImport()}
                className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-lg transition-colors"
              >
                <ShieldCheck className="w-4 h-4" />
                {importing ? 'Importing safely...' : `Import ${previewSummary.valid} Valid Rows`}
              </button>
            </div>
          </div>
        )}

        {importResult && (
          <div className="p-4 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-200 space-y-2">
            <div className="flex items-center gap-2 font-semibold">
              <CheckCircle2 className="w-4 h-4" />
              Import Complete: {importResult.imported} imported, {importResult.duplicates} duplicates
              skipped, {importResult.errors.length} row errors.
            </div>
            {importResult.errors.length > 0 && (
              <ul className="list-disc pl-5 text-red-700 dark:text-red-300 space-y-0.5 max-h-32 overflow-y-auto">
                {importResult.errors.slice(0, 15).map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* SECTION 2: ONE-CLICK EXPORTS */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
              Export Business Data (Excel / CSV)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Download individual tables or a complete multi-sheet Excel workbook for your CA / accountant.
            </p>
          </div>
          <button
            type="button"
            onClick={handleExportWorkbook}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 rounded-lg transition-colors"
          >
            <Download className="w-4 h-4" />
            Export Complete Multi-Sheet Excel (.xlsx)
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
          {[
            { label: 'Orders', count: orders.length, rows: orders as unknown as Record<string, unknown>[] },
            { label: 'Returns & RTO', count: returns.length, rows: returns as unknown as Record<string, unknown>[] },
            { label: 'Products & Stock', count: products.length, rows: products as unknown as Record<string, unknown>[] },
            { label: 'Expenses', count: expenses.length, rows: expenses as unknown as Record<string, unknown>[] },
            { label: 'Settlements', count: settlements.length, rows: settlements as unknown as Record<string, unknown>[] },
          ].map((item) => (
            <div
              key={item.label}
              className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex flex-col justify-between gap-3"
            >
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">{item.label}</p>
                <p className="text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                  {item.count} records
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={item.count === 0}
                  onClick={() =>
                    exportToCSV(`${item.label.toLowerCase().replace(/\s+/g, '_')}_${getTodayIST()}`, item.rows)
                  }
                  className="flex-1 py-1.5 text-center font-medium bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 rounded-md"
                >
                  CSV
                </button>
                <button
                  type="button"
                  disabled={item.count === 0}
                  onClick={() =>
                    exportToExcel(
                      `${item.label.toLowerCase().replace(/\s+/g, '_')}_${getTodayIST()}`,
                      item.label,
                      item.rows
                    )
                  }
                  className="flex-1 py-1.5 text-center font-medium bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 rounded-md"
                >
                  Excel
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* SECTION 3: FULL JSON BACKUP & SAFE RESTORE */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Database className="w-5 h-5 text-indigo-600" />
              Full JSON Database Backup & Restore
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Archive your entire accounting database (all 2 firms, 4 seller accounts, orders, returns,
              inventory, expenses, settlements, adjustments) and restore safely at any time.
            </p>
          </div>
          <button
            type="button"
            onClick={handleDownloadBackup}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors"
          >
            <Download className="w-4 h-4" />
            Download Full JSON Backup
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 text-xs">
          <div className="space-y-1">
            <p className="font-medium text-slate-800 dark:text-slate-100">
              Restore from a previously downloaded Seller Books JSON backup
            </p>
            <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-400 cursor-pointer">
              <input
                type="checkbox"
                checked={overwriteBackup}
                onChange={(e) => setOverwriteBackup(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              Overwrite matching record IDs (leave unchecked for safe non-destructive merge)
            </label>
          </div>

          <label className="inline-flex items-center gap-2 px-4 py-2 font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer transition-colors">
            <RotateCcw className="w-4 h-4" />
            {restoring ? 'Restoring...' : 'Upload JSON Backup'}
            <input
              type="file"
              accept=".json,application/json"
              disabled={restoring}
              onChange={(e) => void handleRestoreBackup(e)}
              className="hidden"
            />
          </label>
        </div>

        {restoreResult && (
          <div className="p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-200">
            Restore complete: {restoreResult.restored} records restored, {restoreResult.skipped}{' '}
            existing records skipped, {restoreResult.errors.length} errors.
          </div>
        )}
      </div>
    </div>
  );
}
