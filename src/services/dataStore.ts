import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase/firebase';
import { idbDelete, idbGet, idbGetAll, idbPut, type LocalStoreName } from './localDb';
import type {
  AccountingAdjustment,
  AppSettings,
  BusinessBackupPayload,
  ExpenseCategory,
  ExpenseRecord,
  Firm,
  InventoryDisposition,
  Marketplace,
  Order,
  OrderStatus,
  OrderStatusHistoryEntry,
  PaymentStatus,
  Product,
  ProductCondition,
  RecordSource,
  ReturnRecord,
  ReturnType,
  SellerAccount,
  SettlementRecord,
  StockMovement,
  StockMovementType,
  StorageMode,
} from '../types/models';
import {
  computeNetSettlement,
  computeSettlementDifference,
} from '../utils/accountingEngine';
import {
  getNowTimestampIST,
  getTodayIST,
  round2,
  toSafeDocId,
} from '../utils/formatters';

export const LOCAL_OWNER_ID = 'local_business_admin';

export const DEFAULT_APP_SETTINGS: Omit<AppSettings, 'ownerId' | 'updatedAt'> = {
  businessName: 'Indian E-Commerce Business Suite',
  adminName: 'Business Owner',
  adminEmail: '',
  currency: 'INR',
  dateFormat: 'DD-MM-YYYY',
  timezone: 'Asia/Kolkata',
  defaultAmazonCommissionPct: 15,
  defaultFlipkartCommissionPct: 14,
  defaultShippingCharge: 65,
  defaultOtherPlatformFee: 15,
  lowStockDefaultThreshold: 10,
};

export interface DataContextRef {
  mode: StorageMode;
  ownerId: string;
}

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return toSafeDocId(`${prefix}_${Date.now()}_${rand}`);
}

export function buildOrderDocId(
  ownerId: string,
  marketplace: Marketplace,
  sellerAccountId: string,
  orderId: string
): string {
  return toSafeDocId(
    `ord_${ownerId.slice(0, 12)}_${marketplace}_${sellerAccountId}_${orderId.trim().toUpperCase()}`
  );
}

export function buildReturnDocId(
  ownerId: string,
  marketplace: Marketplace,
  sellerAccountId: string,
  orderId: string,
  returnType: ReturnType
): string {
  const typeTag = returnType === 'RTO' ? 'RTO' : 'RET';
  return toSafeDocId(
    `ret_${ownerId.slice(0, 12)}_${marketplace}_${sellerAccountId}_${typeTag}_${orderId
      .trim()
      .toUpperCase()}`
  );
}

export function buildSettlementDocId(
  ownerId: string,
  marketplace: Marketplace,
  sellerAccountId: string,
  settlementId: string
): string {
  return toSafeDocId(
    `stl_${ownerId.slice(0, 12)}_${marketplace}_${sellerAccountId}_${settlementId
      .trim()
      .toUpperCase()}`
  );
}

async function getDocUnified<T>(
  ctx: DataContextRef,
  col: LocalStoreName,
  id: string
): Promise<T | null> {
  if (ctx.mode === 'local') {
    return idbGet<T>(col, id);
  }
  const path = `${col}/${id}`;
  try {
    const snap = await getDoc(doc(db, col, id));
    if (!snap.exists()) return null;
    return { id: snap.id, ...snap.data() } as T;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

async function setDocCreateUnified(
  ctx: DataContextRef,
  col: LocalStoreName,
  id: string,
  payload: Record<string, unknown>
): Promise<void> {
  if (ctx.mode === 'local') {
    const now = getNowTimestampIST();
    await idbPut(col, { id, ...payload, createdAt: now, updatedAt: now });
    return;
  }
  const path = `${col}/${id}`;
  try {
    await setDoc(doc(db, col, id), {
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

async function setDocCreateNoUpdatedUnified(
  ctx: DataContextRef,
  col: LocalStoreName,
  id: string,
  payload: Record<string, unknown>
): Promise<void> {
  if (ctx.mode === 'local') {
    const now = getNowTimestampIST();
    await idbPut(col, { id, ...payload, createdAt: now });
    return;
  }
  const path = `${col}/${id}`;
  try {
    await setDoc(doc(db, col, id), {
      ...payload,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

async function updateDocUnified(
  ctx: DataContextRef,
  col: LocalStoreName,
  id: string,
  updates: Record<string, unknown>
): Promise<void> {
  if (ctx.mode === 'local') {
    const existing = await idbGet<Record<string, unknown>>(col, id);
    if (!existing) throw new Error(`Record ${id} not found in ${col}.`);
    await idbPut(col, {
      ...existing,
      ...updates,
      id,
      updatedAt: getNowTimestampIST(),
    });
    return;
  }
  const path = `${col}/${id}`;
  try {
    await updateDoc(doc(db, col, id), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

async function deleteDocUnified(
  ctx: DataContextRef,
  col: LocalStoreName,
  id: string
): Promise<void> {
  if (ctx.mode === 'local') {
    await idbDelete(col, id);
    return;
  }
  const path = `${col}/${id}`;
  try {
    await deleteDoc(doc(db, col, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------------- DEFAULT BUSINESS STRUCTURE BOOTSTRAP ----------------
// Initializes ONLY the 2 business firms, 4 seller accounts, and appSettings if missing.
// Never inserts fake orders, returns, expenses, or settlements.

export async function ensureBusinessStructureBootstrapped(
  ctx: DataContextRef,
  ownerMeta?: { email?: string; displayName?: string }
): Promise<void> {
  const existingFirms =
    ctx.mode === 'local'
      ? await idbGetAll<Firm>('firms')
      : (await getDocs(query(collection(db, 'firms'), where('ownerId', '==', ctx.ownerId)))).docs.map(
          (d) => ({ id: d.id, ...d.data() }) as Firm
        );

  const firm1Id = toSafeDocId(`${ctx.ownerId.slice(0, 12)}_firm_1`);
  const firm2Id = toSafeDocId(`${ctx.ownerId.slice(0, 12)}_firm_2`);

  if (existingFirms.length === 0) {
    const defaults: Array<{ id: string; data: Omit<Firm, 'id' | 'createdAt' | 'updatedAt'> }> = [
      {
        id: firm1Id,
        data: {
          ownerId: ctx.ownerId,
          name: 'Firm 1',
          code: 'F1',
          gstin: '',
          pan: '',
          state: 'Gujarat',
          address: '',
          contactEmail: ownerMeta?.email || '',
          contactPhone: '',
          notes: 'Primary business entity',
          isActive: true,
        },
      },
      {
        id: firm2Id,
        data: {
          ownerId: ctx.ownerId,
          name: 'Firm 2',
          code: 'F2',
          gstin: '',
          pan: '',
          state: 'Gujarat',
          address: '',
          contactEmail: ownerMeta?.email || '',
          contactPhone: '',
          notes: 'Secondary business entity',
          isActive: true,
        },
      },
    ];

    for (const item of defaults) {
      await setDocCreateUnified(ctx, 'firms', item.id, item.data as unknown as Record<string, unknown>);
    }
  }

  const existingAccounts =
    ctx.mode === 'local'
      ? await idbGetAll<SellerAccount>('sellerAccounts')
      : (
          await getDocs(
            query(collection(db, 'sellerAccounts'), where('ownerId', '==', ctx.ownerId))
          )
        ).docs.map((d) => ({ id: d.id, ...d.data() }) as SellerAccount);

  if (existingAccounts.length === 0) {
    const targetFirm1 = existingFirms[0]?.id || firm1Id;
    const targetFirm2 = existingFirms[1]?.id || firm2Id;

    const defaultAccounts: Array<{
      id: string;
      data: Omit<SellerAccount, 'id' | 'createdAt' | 'updatedAt'>;
    }> = [
      {
        id: toSafeDocId(`${ctx.ownerId.slice(0, 12)}_acc_f1_amazon`),
        data: {
          ownerId: ctx.ownerId,
          firmId: targetFirm1,
          marketplace: 'Amazon',
          accountName: 'Amazon Seller Account 1',
          sellerId: '',
          bankAccountLabel: 'Firm 1 Bank Account',
          defaultCommissionPct: 15,
          defaultShippingCharge: 65,
          isActive: true,
          notes: '',
        },
      },
      {
        id: toSafeDocId(`${ctx.ownerId.slice(0, 12)}_acc_f1_flipkart`),
        data: {
          ownerId: ctx.ownerId,
          firmId: targetFirm1,
          marketplace: 'Flipkart',
          accountName: 'Flipkart Seller Account 1',
          sellerId: '',
          bankAccountLabel: 'Firm 1 Bank Account',
          defaultCommissionPct: 14,
          defaultShippingCharge: 60,
          isActive: true,
          notes: '',
        },
      },
      {
        id: toSafeDocId(`${ctx.ownerId.slice(0, 12)}_acc_f2_amazon`),
        data: {
          ownerId: ctx.ownerId,
          firmId: targetFirm2,
          marketplace: 'Amazon',
          accountName: 'Amazon Seller Account 2',
          sellerId: '',
          bankAccountLabel: 'Firm 2 Bank Account',
          defaultCommissionPct: 15,
          defaultShippingCharge: 65,
          isActive: true,
          notes: '',
        },
      },
      {
        id: toSafeDocId(`${ctx.ownerId.slice(0, 12)}_acc_f2_flipkart`),
        data: {
          ownerId: ctx.ownerId,
          firmId: targetFirm2,
          marketplace: 'Flipkart',
          accountName: 'Flipkart Seller Account 2',
          sellerId: '',
          bankAccountLabel: 'Firm 2 Bank Account',
          defaultCommissionPct: 14,
          defaultShippingCharge: 60,
          isActive: true,
          notes: '',
        },
      },
    ];

    for (const acc of defaultAccounts) {
      await setDocCreateUnified(
        ctx,
        'sellerAccounts',
        acc.id,
        acc.data as unknown as Record<string, unknown>
      );
    }
  }

  const existingSettings = await getDocUnified<AppSettings>(ctx, 'appSettings', ctx.ownerId);
  if (!existingSettings) {
    const payload = {
      ownerId: ctx.ownerId,
      ...DEFAULT_APP_SETTINGS,
      adminName: ownerMeta?.displayName || DEFAULT_APP_SETTINGS.adminName,
      adminEmail: ownerMeta?.email || '',
    };
    if (ctx.mode === 'local') {
      await idbPut('appSettings', { id: ctx.ownerId, ...payload, updatedAt: getNowTimestampIST() });
    } else {
      try {
        await setDoc(doc(db, 'appSettings', ctx.ownerId), {
          ...payload,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `appSettings/${ctx.ownerId}`);
      }
    }
  }
}

// ---------------- FIRMS & SELLER ACCOUNTS ----------------

export async function createFirm(
  ctx: DataContextRef,
  input: Omit<Firm, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = makeId('firm');
  await setDocCreateUnified(ctx, 'firms', id, {
    ownerId: ctx.ownerId,
    name: input.name.trim().slice(0, 120),
    code: (input.code || 'FIRM').trim().toUpperCase().slice(0, 20),
    gstin: (input.gstin || '').trim().toUpperCase().slice(0, 20),
    pan: (input.pan || '').trim().toUpperCase().slice(0, 20),
    state: (input.state || '').trim().slice(0, 60),
    address: (input.address || '').trim().slice(0, 300),
    contactEmail: (input.contactEmail || '').trim().slice(0, 200),
    contactPhone: (input.contactPhone || '').trim().slice(0, 30),
    notes: (input.notes || '').trim().slice(0, 300),
    isActive: input.isActive ?? true,
  });
  return id;
}

export async function updateFirm(
  ctx: DataContextRef,
  firmId: string,
  updates: Partial<Omit<Firm, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>>
): Promise<void> {
  const payload: Record<string, unknown> = {};
  if (updates.name !== undefined) payload.name = updates.name.trim().slice(0, 120);
  if (updates.code !== undefined) payload.code = updates.code.trim().toUpperCase().slice(0, 20);
  if (updates.gstin !== undefined) payload.gstin = updates.gstin.trim().toUpperCase().slice(0, 20);
  if (updates.pan !== undefined) payload.pan = updates.pan.trim().toUpperCase().slice(0, 20);
  if (updates.state !== undefined) payload.state = updates.state.trim().slice(0, 60);
  if (updates.address !== undefined) payload.address = updates.address.trim().slice(0, 300);
  if (updates.contactEmail !== undefined)
    payload.contactEmail = updates.contactEmail.trim().slice(0, 200);
  if (updates.contactPhone !== undefined)
    payload.contactPhone = updates.contactPhone.trim().slice(0, 30);
  if (updates.notes !== undefined) payload.notes = updates.notes.trim().slice(0, 300);
  if (updates.isActive !== undefined) payload.isActive = Boolean(updates.isActive);
  await updateDocUnified(ctx, 'firms', firmId, payload);
}

export async function createSellerAccount(
  ctx: DataContextRef,
  input: Omit<SellerAccount, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = makeId('acc');
  await setDocCreateUnified(ctx, 'sellerAccounts', id, {
    ownerId: ctx.ownerId,
    firmId: input.firmId,
    marketplace: input.marketplace,
    accountName: input.accountName.trim().slice(0, 120),
    sellerId: (input.sellerId || '').trim().slice(0, 80),
    bankAccountLabel: (input.bankAccountLabel || '').trim().slice(0, 120),
    defaultCommissionPct: round2(Math.min(100, Math.max(0, Number(input.defaultCommissionPct) || 0))),
    defaultShippingCharge: round2(Math.max(0, Number(input.defaultShippingCharge) || 0)),
    isActive: input.isActive ?? true,
    notes: (input.notes || '').trim().slice(0, 300),
  });
  return id;
}

export async function updateSellerAccount(
  ctx: DataContextRef,
  accountId: string,
  updates: Partial<Omit<SellerAccount, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>>
): Promise<void> {
  const payload: Record<string, unknown> = {};
  if (updates.firmId !== undefined) payload.firmId = updates.firmId;
  if (updates.marketplace !== undefined) payload.marketplace = updates.marketplace;
  if (updates.accountName !== undefined) payload.accountName = updates.accountName.trim().slice(0, 120);
  if (updates.sellerId !== undefined) payload.sellerId = updates.sellerId.trim().slice(0, 80);
  if (updates.bankAccountLabel !== undefined)
    payload.bankAccountLabel = updates.bankAccountLabel.trim().slice(0, 120);
  if (updates.defaultCommissionPct !== undefined)
    payload.defaultCommissionPct = round2(
      Math.min(100, Math.max(0, Number(updates.defaultCommissionPct) || 0))
    );
  if (updates.defaultShippingCharge !== undefined)
    payload.defaultShippingCharge = round2(Math.max(0, Number(updates.defaultShippingCharge) || 0));
  if (updates.isActive !== undefined) payload.isActive = Boolean(updates.isActive);
  if (updates.notes !== undefined) payload.notes = updates.notes.trim().slice(0, 300);
  await updateDocUnified(ctx, 'sellerAccounts', accountId, payload);
}

// ---------------- PRODUCTS & INVENTORY ----------------

export interface ProductInput {
  name: string;
  sku: string;
  category: string;
  purchasePrice: number;
  sellingPrice: number;
  openingStock: number;
  currentStock?: number;
  damagedStock?: number;
  returnedStock?: number;
  reorderLevel: number;
  marketplace: Marketplace | 'Both';
  firmId: string;
  sellerAccountId: string;
  description?: string;
  source?: RecordSource;
}

export async function createProduct(ctx: DataContextRef, input: ProductInput): Promise<string> {
  const id = makeId('prod');
  const opening = Math.max(0, Math.round(Number(input.openingStock) || 0));
  const current =
    input.currentStock !== undefined ? Math.max(0, Math.round(Number(input.currentStock) || 0)) : opening;
  const damaged = Math.max(0, Math.round(Number(input.damagedStock) || 0));
  const returned = Math.max(0, Math.round(Number(input.returnedStock) || 0));

  await setDocCreateUnified(ctx, 'products', id, {
    ownerId: ctx.ownerId,
    name: input.name.trim().slice(0, 200),
    sku: input.sku.trim().toUpperCase().slice(0, 80),
    category: (input.category || 'General').trim().slice(0, 100),
    purchasePrice: round2(Math.max(0, Number(input.purchasePrice) || 0)),
    sellingPrice: round2(Math.max(0, Number(input.sellingPrice) || 0)),
    openingStock: opening,
    currentStock: current,
    damagedStock: damaged,
    returnedStock: returned,
    reorderLevel: Math.max(0, Math.round(Number(input.reorderLevel) || 5)),
    marketplace: input.marketplace,
    firmId: input.firmId,
    sellerAccountId: input.sellerAccountId,
    description: (input.description || '').trim().slice(0, 500),
    source: input.source || 'manual',
  });

  if (opening > 0) {
    await logStockMovement(ctx, {
      date: getTodayIST(),
      productId: id,
      productName: input.name.trim().slice(0, 200),
      sku: input.sku.trim().toUpperCase().slice(0, 80),
      firmId: input.firmId,
      sellerAccountId: input.sellerAccountId,
      movementType: 'Stock In',
      quantityDelta: opening,
      previousStock: 0,
      newStock: current,
      reason: 'Opening stock entry',
      referenceId: id,
    });
  }

  return id;
}

export async function updateProduct(
  ctx: DataContextRef,
  productId: string,
  updates: Partial<ProductInput>
): Promise<void> {
  const payload: Record<string, unknown> = {};
  if (updates.name !== undefined) payload.name = updates.name.trim().slice(0, 200);
  if (updates.sku !== undefined) payload.sku = updates.sku.trim().toUpperCase().slice(0, 80);
  if (updates.category !== undefined) payload.category = updates.category.trim().slice(0, 100);
  if (updates.purchasePrice !== undefined)
    payload.purchasePrice = round2(Math.max(0, Number(updates.purchasePrice) || 0));
  if (updates.sellingPrice !== undefined)
    payload.sellingPrice = round2(Math.max(0, Number(updates.sellingPrice) || 0));
  if (updates.openingStock !== undefined)
    payload.openingStock = Math.max(0, Math.round(Number(updates.openingStock) || 0));
  if (updates.currentStock !== undefined)
    payload.currentStock = Math.max(0, Math.round(Number(updates.currentStock) || 0));
  if (updates.damagedStock !== undefined)
    payload.damagedStock = Math.max(0, Math.round(Number(updates.damagedStock) || 0));
  if (updates.returnedStock !== undefined)
    payload.returnedStock = Math.max(0, Math.round(Number(updates.returnedStock) || 0));
  if (updates.reorderLevel !== undefined)
    payload.reorderLevel = Math.max(0, Math.round(Number(updates.reorderLevel) || 0));
  if (updates.marketplace !== undefined) payload.marketplace = updates.marketplace;
  if (updates.firmId !== undefined) payload.firmId = updates.firmId;
  if (updates.sellerAccountId !== undefined) payload.sellerAccountId = updates.sellerAccountId;
  if (updates.description !== undefined)
    payload.description = updates.description.trim().slice(0, 500);

  await updateDocUnified(ctx, 'products', productId, payload);
}

export async function deleteProduct(ctx: DataContextRef, productId: string): Promise<void> {
  await deleteDocUnified(ctx, 'products', productId);
}

export async function logStockMovement(
  ctx: DataContextRef,
  input: Omit<StockMovement, 'id' | 'ownerId' | 'createdAt'>
): Promise<string> {
  const id = makeId('mov');
  await setDocCreateNoUpdatedUnified(ctx, 'stockMovements', id, {
    ownerId: ctx.ownerId,
    date: input.date || getTodayIST(),
    productId: input.productId,
    productName: input.productName.slice(0, 200),
    sku: input.sku.slice(0, 80),
    firmId: input.firmId,
    sellerAccountId: input.sellerAccountId,
    movementType: input.movementType,
    quantityDelta: Math.round(Number(input.quantityDelta) || 0),
    previousStock: Math.max(0, Math.round(Number(input.previousStock) || 0)),
    newStock: Math.max(0, Math.round(Number(input.newStock) || 0)),
    reason: (input.reason || 'Stock update').trim().slice(0, 300),
    referenceId: (input.referenceId || '').slice(0, 120),
  });
  return id;
}

export async function adjustProductStock(
  ctx: DataContextRef,
  product: Product,
  params: {
    movementType: StockMovementType;
    quantity: number;
    date: string;
    reason: string;
    referenceId?: string;
  }
): Promise<void> {
  const qty = Math.max(1, Math.round(Number(params.quantity) || 0));
  const prevStock = product.currentStock;
  let newCurrent = product.currentStock;
  let newDamaged = product.damagedStock || 0;
  let newReturned = product.returnedStock || 0;
  let delta = qty;

  switch (params.movementType) {
    case 'Stock In':
      newCurrent = prevStock + qty;
      delta = qty;
      break;
    case 'Stock Out':
    case 'Order':
      newCurrent = Math.max(0, prevStock - qty);
      delta = -qty;
      break;
    case 'Damaged':
      newCurrent = Math.max(0, prevStock - qty);
      newDamaged = newDamaged + qty;
      delta = -qty;
      break;
    case 'Returned':
      newCurrent = prevStock + qty;
      newReturned = newReturned + qty;
      delta = qty;
      break;
    case 'Adjustment':
    default:
      newCurrent = Math.max(0, qty);
      delta = newCurrent - prevStock;
      break;
  }

  await updateProduct(ctx, product.id, {
    currentStock: newCurrent,
    damagedStock: newDamaged,
    returnedStock: newReturned,
  });

  await logStockMovement(ctx, {
    date: params.date || getTodayIST(),
    productId: product.id,
    productName: product.name,
    sku: product.sku,
    firmId: product.firmId,
    sellerAccountId: product.sellerAccountId,
    movementType: params.movementType,
    quantityDelta: delta,
    previousStock: prevStock,
    newStock: newCurrent,
    reason: params.reason.trim() || params.movementType,
    referenceId: params.referenceId,
  });
}

// ---------------- ORDERS (DUPLICATE-SAFE + STATUS HISTORY) ----------------

export interface OrderInput {
  orderDate: string;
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
  sellingPrice: number;
  productPurchaseCost: number;
  shippingCharge: number;
  marketplaceCommission: number;
  otherPlatformFees: number;
  orderStatus: OrderStatus;
  paymentStatus: PaymentStatus;
  remarks?: string;
  source?: RecordSource;
}

export async function createOrderDuplicateSafe(
  ctx: DataContextRef,
  input: OrderInput,
  matchedProduct?: Product | null,
  autoDeductStock = false
): Promise<{ created: boolean; duplicate: boolean; docId: string }> {
  const docId = buildOrderDocId(
    ctx.ownerId,
    input.marketplace,
    input.sellerAccountId,
    input.orderId
  );

  const existing = await getDocUnified<Order>(ctx, 'orders', docId);
  if (existing) {
    return { created: false, duplicate: true, docId };
  }

  const quantity = Math.max(1, Math.round(Number(input.quantity) || 1));
  const sellingPrice = round2(Math.max(0, Number(input.sellingPrice) || 0));
  const totalAmount = round2(sellingPrice * quantity);
  const history: OrderStatusHistoryEntry[] = [
    {
      status: input.orderStatus,
      changedAt: getNowTimestampIST(),
      note: input.source === 'imported' ? 'Imported from marketplace report' : 'Order created',
    },
  ];

  await setDocCreateUnified(ctx, 'orders', docId, {
    ownerId: ctx.ownerId,
    orderDate: input.orderDate || getTodayIST(),
    orderId: input.orderId.trim().slice(0, 80),
    marketplace: input.marketplace,
    firmId: input.firmId,
    firmName: input.firmName.slice(0, 120),
    sellerAccountId: input.sellerAccountId,
    sellerAccountName: input.sellerAccountName.slice(0, 120),
    productId: input.productId || matchedProduct?.id || '',
    productName: input.productName.trim().slice(0, 200),
    sku: input.sku.trim().toUpperCase().slice(0, 80),
    quantity,
    sellingPrice,
    totalAmount,
    productPurchaseCost: round2(Math.max(0, Number(input.productPurchaseCost) || 0)),
    shippingCharge: round2(Math.max(0, Number(input.shippingCharge) || 0)),
    marketplaceCommission: round2(Math.max(0, Number(input.marketplaceCommission) || 0)),
    otherPlatformFees: round2(Math.max(0, Number(input.otherPlatformFees) || 0)),
    orderStatus: input.orderStatus,
    paymentStatus: input.paymentStatus,
    remarks: (input.remarks || '').trim().slice(0, 400),
    source: input.source || 'manual',
    statusHistory: history,
  });

  if (autoDeductStock && matchedProduct && input.orderStatus !== 'Cancelled') {
    await adjustProductStock(ctx, matchedProduct, {
      movementType: 'Order',
      quantity,
      date: input.orderDate || getTodayIST(),
      reason: `Order ${input.orderId} (${input.marketplace})`,
      referenceId: input.orderId,
    });
  }

  return { created: true, duplicate: false, docId };
}

export async function updateOrderRecord(
  ctx: DataContextRef,
  existingOrder: Order,
  updates: Partial<OrderInput>,
  statusNote?: string
): Promise<void> {
  const quantity =
    updates.quantity !== undefined
      ? Math.max(1, Math.round(Number(updates.quantity) || 1))
      : existingOrder.quantity;
  const sellingPrice =
    updates.sellingPrice !== undefined
      ? round2(Math.max(0, Number(updates.sellingPrice) || 0))
      : existingOrder.sellingPrice;
  const totalAmount = round2(quantity * sellingPrice);

  const nextStatus = updates.orderStatus ?? existingOrder.orderStatus;
  let nextHistory = Array.isArray(existingOrder.statusHistory)
    ? [...existingOrder.statusHistory]
    : [];

  if (nextStatus !== existingOrder.orderStatus) {
    nextHistory.push({
      status: nextStatus,
      changedAt: getNowTimestampIST(),
      note: (statusNote || `Updated to ${nextStatus}`).slice(0, 160),
    });
    if (nextHistory.length > 30) {
      nextHistory = nextHistory.slice(nextHistory.length - 30);
    }
  }

  const payload: Record<string, unknown> = {
    orderDate: updates.orderDate ?? existingOrder.orderDate,
    firmId: updates.firmId ?? existingOrder.firmId,
    firmName: (updates.firmName ?? existingOrder.firmName).slice(0, 120),
    sellerAccountId: updates.sellerAccountId ?? existingOrder.sellerAccountId,
    sellerAccountName: (updates.sellerAccountName ?? existingOrder.sellerAccountName).slice(0, 120),
    productId: updates.productId ?? existingOrder.productId ?? '',
    productName: (updates.productName ?? existingOrder.productName).trim().slice(0, 200),
    sku: (updates.sku ?? existingOrder.sku).trim().toUpperCase().slice(0, 80),
    quantity,
    sellingPrice,
    totalAmount,
    productPurchaseCost: round2(
      Math.max(0, Number(updates.productPurchaseCost ?? existingOrder.productPurchaseCost) || 0)
    ),
    shippingCharge: round2(
      Math.max(0, Number(updates.shippingCharge ?? existingOrder.shippingCharge) || 0)
    ),
    marketplaceCommission: round2(
      Math.max(0, Number(updates.marketplaceCommission ?? existingOrder.marketplaceCommission) || 0)
    ),
    otherPlatformFees: round2(
      Math.max(0, Number(updates.otherPlatformFees ?? existingOrder.otherPlatformFees) || 0)
    ),
    orderStatus: nextStatus,
    paymentStatus: updates.paymentStatus ?? existingOrder.paymentStatus,
    remarks: (updates.remarks ?? existingOrder.remarks ?? '').trim().slice(0, 400),
    statusHistory: nextHistory,
  };

  await updateDocUnified(ctx, 'orders', existingOrder.id, payload);
}

export async function deleteOrderRecord(ctx: DataContextRef, orderDocId: string): Promise<void> {
  await deleteDocUnified(ctx, 'orders', orderDocId);
}

// ---------------- RETURNS & RTO ----------------

export interface ReturnInput {
  orderId: string;
  returnDate: string;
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
  source?: RecordSource;
}

export async function createReturnRecordDuplicateSafe(
  ctx: DataContextRef,
  input: ReturnInput,
  matchedProduct?: Product | null
): Promise<{ created: boolean; duplicate: boolean; docId: string }> {
  const docId = buildReturnDocId(
    ctx.ownerId,
    input.marketplace,
    input.sellerAccountId,
    input.orderId,
    input.returnType
  );
  const existing = await getDocUnified<ReturnRecord>(ctx, 'returns', docId);
  if (existing) {
    return { created: false, duplicate: true, docId };
  }

  const qty = Math.max(1, Math.round(Number(input.returnedQuantity) || 1));

  await setDocCreateUnified(ctx, 'returns', docId, {
    ownerId: ctx.ownerId,
    orderId: input.orderId.trim().slice(0, 80),
    returnDate: input.returnDate || getTodayIST(),
    productId: input.productId || matchedProduct?.id || '',
    productName: input.productName.trim().slice(0, 200),
    sku: input.sku.trim().toUpperCase().slice(0, 80),
    marketplace: input.marketplace,
    firmId: input.firmId,
    firmName: input.firmName.slice(0, 120),
    sellerAccountId: input.sellerAccountId,
    sellerAccountName: input.sellerAccountName.slice(0, 120),
    returnType: input.returnType,
    returnReason: (input.returnReason || 'Customer Return').trim().slice(0, 240),
    productCondition: input.productCondition,
    refundAmount: round2(Math.max(0, Number(input.refundAmount) || 0)),
    returnedQuantity: qty,
    inventoryDisposition: input.inventoryDisposition,
    returnShippingCharges: round2(Math.max(0, Number(input.returnShippingCharges) || 0)),
    damagedLoss: round2(Math.max(0, Number(input.damagedLoss) || 0)),
    remarks: (input.remarks || '').trim().slice(0, 400),
    source: input.source || 'manual',
  });

  // Update matching order status if it exists (append-only status history, no duplicate order)
  const orderDocId = buildOrderDocId(
    ctx.ownerId,
    input.marketplace,
    input.sellerAccountId,
    input.orderId
  );
  const linkedOrder = await getDocUnified<Order>(ctx, 'orders', orderDocId);
  if (linkedOrder) {
    const targetStatus: OrderStatus =
      input.returnType === 'RTO' ? 'RTO' : 'Customer Returned';
    if (linkedOrder.orderStatus !== targetStatus) {
      await updateOrderRecord(
        ctx,
        linkedOrder,
        {
          orderStatus: targetStatus,
          paymentStatus: input.refundAmount > 0 ? 'Refunded' : linkedOrder.paymentStatus,
        },
        `${input.returnType} recorded (${input.returnReason})`
      );
    }
  }

  // Adjust product inventory automatically if disposition is Restocked or Damaged
  if (matchedProduct && input.inventoryDisposition === 'Restocked') {
    await adjustProductStock(ctx, matchedProduct, {
      movementType: 'Returned',
      quantity: qty,
      date: input.returnDate || getTodayIST(),
      reason: `${input.returnType} restocked for Order ${input.orderId}`,
      referenceId: input.orderId,
    });
  } else if (matchedProduct && input.inventoryDisposition === 'Damaged') {
    await updateProduct(ctx, matchedProduct.id, {
      damagedStock: (matchedProduct.damagedStock || 0) + qty,
      returnedStock: (matchedProduct.returnedStock || 0) + qty,
    });
    await logStockMovement(ctx, {
      date: input.returnDate || getTodayIST(),
      productId: matchedProduct.id,
      productName: matchedProduct.name,
      sku: matchedProduct.sku,
      firmId: matchedProduct.firmId,
      sellerAccountId: matchedProduct.sellerAccountId,
      movementType: 'Damaged',
      quantityDelta: 0,
      previousStock: matchedProduct.currentStock,
      newStock: matchedProduct.currentStock,
      reason: `${input.returnType} received damaged for Order ${input.orderId}`,
      referenceId: input.orderId,
    });
  }

  return { created: true, duplicate: false, docId };
}

export async function updateReturnRecord(
  ctx: DataContextRef,
  returnDocId: string,
  updates: Partial<ReturnInput>
): Promise<void> {
  const payload: Record<string, unknown> = {};
  if (updates.returnDate !== undefined) payload.returnDate = updates.returnDate;
  if (updates.productName !== undefined) payload.productName = updates.productName.trim().slice(0, 200);
  if (updates.sku !== undefined) payload.sku = updates.sku.trim().toUpperCase().slice(0, 80);
  if (updates.returnType !== undefined) payload.returnType = updates.returnType;
  if (updates.returnReason !== undefined) payload.returnReason = updates.returnReason.trim().slice(0, 240);
  if (updates.productCondition !== undefined) payload.productCondition = updates.productCondition;
  if (updates.refundAmount !== undefined)
    payload.refundAmount = round2(Math.max(0, Number(updates.refundAmount) || 0));
  if (updates.returnedQuantity !== undefined)
    payload.returnedQuantity = Math.max(1, Math.round(Number(updates.returnedQuantity) || 1));
  if (updates.inventoryDisposition !== undefined)
    payload.inventoryDisposition = updates.inventoryDisposition;
  if (updates.returnShippingCharges !== undefined)
    payload.returnShippingCharges = round2(Math.max(0, Number(updates.returnShippingCharges) || 0));
  if (updates.damagedLoss !== undefined)
    payload.damagedLoss = round2(Math.max(0, Number(updates.damagedLoss) || 0));
  if (updates.remarks !== undefined) payload.remarks = updates.remarks.trim().slice(0, 400);

  await updateDocUnified(ctx, 'returns', returnDocId, payload);
}

export async function deleteReturnRecord(ctx: DataContextRef, returnDocId: string): Promise<void> {
  await deleteDocUnified(ctx, 'returns', returnDocId);
}

// ---------------- EXPENSES ----------------

export interface ExpenseInput {
  expenseDate: string;
  firmId: string;
  firmName: string;
  sellerAccountId?: string;
  sellerAccountName?: string;
  category: ExpenseCategory;
  description: string;
  amount: number;
  paymentMethod: string;
  invoiceNumber?: string;
  notes?: string;
  source?: RecordSource;
}

export async function createExpenseRecord(
  ctx: DataContextRef,
  input: ExpenseInput
): Promise<string> {
  const id = makeId('exp');
  await setDocCreateUnified(ctx, 'expenses', id, {
    ownerId: ctx.ownerId,
    expenseDate: input.expenseDate || getTodayIST(),
    firmId: input.firmId,
    firmName: input.firmName.slice(0, 120),
    sellerAccountId: input.sellerAccountId || '',
    sellerAccountName: (input.sellerAccountName || '').slice(0, 120),
    category: input.category,
    description: input.description.trim().slice(0, 240),
    amount: round2(Math.max(0, Number(input.amount) || 0)),
    paymentMethod: (input.paymentMethod || 'Bank Transfer').trim().slice(0, 60),
    invoiceNumber: (input.invoiceNumber || '').trim().slice(0, 80),
    notes: (input.notes || '').trim().slice(0, 400),
    source: input.source || 'manual',
  });
  return id;
}

export async function updateExpenseRecord(
  ctx: DataContextRef,
  expenseId: string,
  updates: Partial<ExpenseInput>
): Promise<void> {
  const payload: Record<string, unknown> = {};
  if (updates.expenseDate !== undefined) payload.expenseDate = updates.expenseDate;
  if (updates.firmId !== undefined) payload.firmId = updates.firmId;
  if (updates.firmName !== undefined) payload.firmName = updates.firmName.slice(0, 120);
  if (updates.sellerAccountId !== undefined) payload.sellerAccountId = updates.sellerAccountId || '';
  if (updates.sellerAccountName !== undefined)
    payload.sellerAccountName = (updates.sellerAccountName || '').slice(0, 120);
  if (updates.category !== undefined) payload.category = updates.category;
  if (updates.description !== undefined) payload.description = updates.description.trim().slice(0, 240);
  if (updates.amount !== undefined) payload.amount = round2(Math.max(0, Number(updates.amount) || 0));
  if (updates.paymentMethod !== undefined)
    payload.paymentMethod = updates.paymentMethod.trim().slice(0, 60);
  if (updates.invoiceNumber !== undefined)
    payload.invoiceNumber = updates.invoiceNumber.trim().slice(0, 80);
  if (updates.notes !== undefined) payload.notes = updates.notes.trim().slice(0, 400);

  await updateDocUnified(ctx, 'expenses', expenseId, payload);
}

export async function deleteExpenseRecord(ctx: DataContextRef, expenseId: string): Promise<void> {
  await deleteDocUnified(ctx, 'expenses', expenseId);
}

// ---------------- MARKETPLACE SETTLEMENTS ----------------

export interface SettlementInput {
  settlementDate: string;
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
  adjustments: number;
  tdsTcs: number;
  netSettlement?: number;
  actualBankCredit: number;
  paymentReference?: string;
  remarks?: string;
  source?: RecordSource;
}

export async function createSettlementDuplicateSafe(
  ctx: DataContextRef,
  input: SettlementInput
): Promise<{ created: boolean; duplicate: boolean; docId: string }> {
  const docId = buildSettlementDocId(
    ctx.ownerId,
    input.marketplace,
    input.sellerAccountId,
    input.settlementId
  );

  const existing = await getDocUnified<SettlementRecord>(ctx, 'settlements', docId);
  if (existing) {
    return { created: false, duplicate: true, docId };
  }

  const grossOrderAmount = round2(Number(input.grossOrderAmount) || 0);
  const refunds = round2(Math.max(0, Number(input.refunds) || 0));
  const commission = round2(Math.max(0, Number(input.commission) || 0));
  const shippingCharges = round2(Math.max(0, Number(input.shippingCharges) || 0));
  const closingFees = round2(Math.max(0, Number(input.closingFees) || 0));
  const otherMarketplaceCharges = round2(Math.max(0, Number(input.otherMarketplaceCharges) || 0));
  const adjustments = round2(Number(input.adjustments) || 0);
  const tdsTcs = round2(Math.max(0, Number(input.tdsTcs) || 0));

  const netSettlement =
    input.netSettlement !== undefined && Number.isFinite(input.netSettlement)
      ? round2(input.netSettlement)
      : computeNetSettlement({
          grossOrderAmount,
          refunds,
          commission,
          shippingCharges,
          closingFees,
          otherMarketplaceCharges,
          adjustments,
          tdsTcs,
        });
  const actualBankCredit = round2(Number(input.actualBankCredit) || 0);
  const difference = computeSettlementDifference(actualBankCredit, netSettlement);

  await setDocCreateUnified(ctx, 'settlements', docId, {
    ownerId: ctx.ownerId,
    settlementDate: input.settlementDate || getTodayIST(),
    marketplace: input.marketplace,
    firmId: input.firmId,
    firmName: input.firmName.slice(0, 120),
    sellerAccountId: input.sellerAccountId,
    sellerAccountName: input.sellerAccountName.slice(0, 120),
    settlementId: input.settlementId.trim().slice(0, 80),
    grossOrderAmount,
    refunds,
    commission,
    shippingCharges,
    closingFees,
    otherMarketplaceCharges,
    adjustments,
    tdsTcs,
    netSettlement,
    actualBankCredit,
    difference,
    paymentReference: (input.paymentReference || '').trim().slice(0, 100),
    remarks: (input.remarks || '').trim().slice(0, 400),
    source: input.source || 'manual',
  });

  return { created: true, duplicate: false, docId };
}

export async function updateSettlementRecord(
  ctx: DataContextRef,
  settlementDocId: string,
  input: SettlementInput
): Promise<void> {
  const grossOrderAmount = round2(Number(input.grossOrderAmount) || 0);
  const refunds = round2(Math.max(0, Number(input.refunds) || 0));
  const commission = round2(Math.max(0, Number(input.commission) || 0));
  const shippingCharges = round2(Math.max(0, Number(input.shippingCharges) || 0));
  const closingFees = round2(Math.max(0, Number(input.closingFees) || 0));
  const otherMarketplaceCharges = round2(Math.max(0, Number(input.otherMarketplaceCharges) || 0));
  const adjustments = round2(Number(input.adjustments) || 0);
  const tdsTcs = round2(Math.max(0, Number(input.tdsTcs) || 0));

  const netSettlement = computeNetSettlement({
    grossOrderAmount,
    refunds,
    commission,
    shippingCharges,
    closingFees,
    otherMarketplaceCharges,
    adjustments,
    tdsTcs,
  });
  const actualBankCredit = round2(Number(input.actualBankCredit) || 0);
  const difference = computeSettlementDifference(actualBankCredit, netSettlement);

  await updateDocUnified(ctx, 'settlements', settlementDocId, {
    settlementDate: input.settlementDate || getTodayIST(),
    firmId: input.firmId,
    firmName: input.firmName.slice(0, 120),
    sellerAccountId: input.sellerAccountId,
    sellerAccountName: input.sellerAccountName.slice(0, 120),
    grossOrderAmount,
    refunds,
    commission,
    shippingCharges,
    closingFees,
    otherMarketplaceCharges,
    adjustments,
    tdsTcs,
    netSettlement,
    actualBankCredit,
    difference,
    paymentReference: (input.paymentReference || '').trim().slice(0, 100),
    remarks: (input.remarks || '').trim().slice(0, 400),
  });
}

export async function deleteSettlementRecord(
  ctx: DataContextRef,
  settlementDocId: string
): Promise<void> {
  await deleteDocUnified(ctx, 'settlements', settlementDocId);
}

// ---------------- ACCOUNTING ADJUSTMENTS ----------------

export interface AdjustmentInput {
  date: string;
  firmId: string;
  sellerAccountId?: string;
  type: 'Addition' | 'Deduction';
  category: string;
  amount: number;
  reason: string;
  notes?: string;
}

export async function createAccountingAdjustment(
  ctx: DataContextRef,
  input: AdjustmentInput
): Promise<string> {
  const id = makeId('adj');
  await setDocCreateUnified(ctx, 'accountingAdjustments', id, {
    ownerId: ctx.ownerId,
    date: input.date || getTodayIST(),
    firmId: input.firmId,
    sellerAccountId: input.sellerAccountId || '',
    type: input.type,
    category: (input.category || 'Reconciliation').trim().slice(0, 80),
    amount: round2(Math.max(0, Number(input.amount) || 0)),
    reason: input.reason.trim().slice(0, 240),
    notes: (input.notes || '').trim().slice(0, 400),
  });
  return id;
}

export async function updateAccountingAdjustment(
  ctx: DataContextRef,
  adjustmentId: string,
  updates: Partial<AdjustmentInput>
): Promise<void> {
  const payload: Record<string, unknown> = {};
  if (updates.date !== undefined) payload.date = updates.date;
  if (updates.firmId !== undefined) payload.firmId = updates.firmId;
  if (updates.sellerAccountId !== undefined) payload.sellerAccountId = updates.sellerAccountId || '';
  if (updates.type !== undefined) payload.type = updates.type;
  if (updates.category !== undefined) payload.category = updates.category.trim().slice(0, 80);
  if (updates.amount !== undefined) payload.amount = round2(Math.max(0, Number(updates.amount) || 0));
  if (updates.reason !== undefined) payload.reason = updates.reason.trim().slice(0, 240);
  if (updates.notes !== undefined) payload.notes = updates.notes.trim().slice(0, 400);

  await updateDocUnified(ctx, 'accountingAdjustments', adjustmentId, payload);
}

export async function deleteAccountingAdjustment(
  ctx: DataContextRef,
  adjustmentId: string
): Promise<void> {
  await deleteDocUnified(ctx, 'accountingAdjustments', adjustmentId);
}

// ---------------- APP SETTINGS ----------------

export async function saveAppSettings(
  ctx: DataContextRef,
  settings: AppSettings
): Promise<void> {
  const payload = {
    ownerId: ctx.ownerId,
    businessName: settings.businessName.trim().slice(0, 160) || 'Seller Dashboard',
    adminName: (settings.adminName || '').trim().slice(0, 120),
    adminEmail: (settings.adminEmail || '').trim().slice(0, 254),
    currency: 'INR',
    dateFormat: 'DD-MM-YYYY',
    timezone: 'Asia/Kolkata',
    defaultAmazonCommissionPct: round2(
      Math.min(100, Math.max(0, Number(settings.defaultAmazonCommissionPct) || 0))
    ),
    defaultFlipkartCommissionPct: round2(
      Math.min(100, Math.max(0, Number(settings.defaultFlipkartCommissionPct) || 0))
    ),
    defaultShippingCharge: round2(Math.max(0, Number(settings.defaultShippingCharge) || 0)),
    defaultOtherPlatformFee: round2(Math.max(0, Number(settings.defaultOtherPlatformFee) || 0)),
    lowStockDefaultThreshold: Math.max(0, Math.round(Number(settings.lowStockDefaultThreshold) || 10)),
  };

  if (ctx.mode === 'local') {
    await idbPut('appSettings', { id: ctx.ownerId, ...payload, updatedAt: getNowTimestampIST() });
    return;
  }

  const path = `appSettings/${ctx.ownerId}`;
  try {
    await setDoc(doc(db, 'appSettings', ctx.ownerId), {
      ...payload,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ---------------- FULL DATABASE BACKUP & SAFE RESTORE ----------------

export async function restoreBackupSafely(
  ctx: DataContextRef,
  backup: BusinessBackupPayload,
  overwriteExisting = false
): Promise<{ restored: number; skipped: number; errors: string[] }> {
  let restored = 0;
  let skipped = 0;
  const errors: string[] = [];

  const restoreList = async <T extends { id: string }>(
    col: LocalStoreName,
    items: T[] | undefined,
    hasUpdatedAt = true
  ) => {
    if (!Array.isArray(items)) return;
    for (const raw of items) {
      if (!raw || !raw.id) continue;
      const safeId = toSafeDocId(raw.id);
      try {
        const existing = await getDocUnified(ctx, col, safeId);
        if (existing && !overwriteExisting) {
          skipped += 1;
          continue;
        }
        const cleaned: Record<string, unknown> = { ...raw, ownerId: ctx.ownerId };
        delete cleaned.id;
        delete cleaned.createdAt;
        delete cleaned.updatedAt;

        if (existing && overwriteExisting) {
          if (hasUpdatedAt) {
            await updateDocUnified(ctx, col, safeId, cleaned);
          } else {
            skipped += 1;
            continue;
          }
        } else if (hasUpdatedAt) {
          await setDocCreateUnified(ctx, col, safeId, cleaned);
        } else {
          await setDocCreateNoUpdatedUnified(ctx, col, safeId, cleaned);
        }
        restored += 1;
      } catch (err) {
        errors.push(`${col}/${safeId}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  };

  await restoreList('firms', backup.firms, true);
  await restoreList('sellerAccounts', backup.sellerAccounts, true);
  await restoreList('products', backup.products, true);
  await restoreList('stockMovements', backup.stockMovements, false);
  await restoreList('orders', backup.orders, true);
  await restoreList('returns', backup.returns, true);
  await restoreList('expenses', backup.expenses, true);
  await restoreList('settlements', backup.settlements, true);
  await restoreList('accountingAdjustments', backup.accountingAdjustments, true);

  if (backup.settings) {
    try {
      await saveAppSettings(ctx, { ...backup.settings, ownerId: ctx.ownerId });
      restored += 1;
    } catch (err) {
      errors.push(`appSettings: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return { restored, skipped, errors };
}

export async function loadAllLocalCollections(): Promise<{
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
}> {
  const [
    firms,
    sellerAccounts,
    products,
    stockMovements,
    orders,
    returns,
    expenses,
    settlements,
    accountingAdjustments,
    settingsList,
  ] = await Promise.all([
    idbGetAll<Firm>('firms'),
    idbGetAll<SellerAccount>('sellerAccounts'),
    idbGetAll<Product>('products'),
    idbGetAll<StockMovement>('stockMovements'),
    idbGetAll<Order>('orders'),
    idbGetAll<ReturnRecord>('returns'),
    idbGetAll<ExpenseRecord>('expenses'),
    idbGetAll<SettlementRecord>('settlements'),
    idbGetAll<AccountingAdjustment>('accountingAdjustments'),
    idbGetAll<AppSettings>('appSettings'),
  ]);

  return {
    firms,
    sellerAccounts,
    products,
    stockMovements,
    orders,
    returns,
    expenses,
    settlements,
    accountingAdjustments,
    settings: settingsList[0] ?? null,
  };
}
