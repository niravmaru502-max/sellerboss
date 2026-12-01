import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase/firebase';
import {
  DEFAULT_APP_SETTINGS,
  loadAllLocalCollections,
  type DataContextRef,
} from '../services/dataStore';
import { useAuth } from './AuthContext';
import type {
  AccountingAdjustment,
  AppSettings,
  BusinessScopeFilter,
  DateRangeFilter,
  DateRangePreset,
  ExpenseRecord,
  Firm,
  MarketplaceFilter,
  Order,
  Product,
  ReturnRecord,
  SellerAccount,
  SettlementRecord,
  StockMovement,
} from '../types/models';
import { getPresetDateRange, isDateInRange } from '../utils/formatters';
import { matchesScope } from '../utils/accountingEngine';

interface BusinessDataContextValue {
  dataCtx: DataContextRef;

  // Global business filters
  scope: BusinessScopeFilter;
  setFirmFilter: (firmId: string) => void;
  setMarketplaceFilter: (marketplace: MarketplaceFilter) => void;
  setSellerAccountFilter: (sellerAccountId: string) => void;
  resetScopeFilters: () => void;

  dateRange: DateRangeFilter;
  setDatePreset: (preset: DateRangePreset) => void;
  setCustomDateRange: (startDate: string, endDate: string) => void;

  // Master data
  firms: Firm[];
  sellerAccounts: SellerAccount[];
  products: Product[];
  stockMovements: StockMovement[];
  orders: Order[];
  returns: ReturnRecord[];
  expenses: ExpenseRecord[];
  settlements: SettlementRecord[];
  adjustments: AccountingAdjustment[];
  settings: AppSettings;

  // Lookup helpers
  firmMap: Map<string, Firm>;
  sellerAccountMap: Map<string, SellerAccount>;
  availableAccountsForScope: SellerAccount[];

  // Scope + Date filtered datasets
  filteredOrders: Order[];
  filteredReturns: ReturnRecord[];
  filteredExpenses: ExpenseRecord[];
  filteredSettlements: SettlementRecord[];
  filteredAdjustments: AccountingAdjustment[];
  filteredProducts: Product[];
  filteredStockMovements: StockMovement[];

  // Scope-only datasets (for monthly trend charts & monthly reports)
  scopedOrders: Order[];
  scopedReturns: ReturnRecord[];
  scopedExpenses: ExpenseRecord[];
  scopedSettlements: SettlementRecord[];
  scopedAdjustments: AccountingAdjustment[];

  loadingData: boolean;
  dataError: string | null;
  refreshData: () => Promise<void>;
}

const BusinessDataContext = createContext<BusinessDataContextValue | null>(null);

export function BusinessDataProvider({ children }: { children: React.ReactNode }) {
  const { isAdmin, storageMode, ownerId } = useAuth();

  const [scope, setScope] = useState<BusinessScopeFilter>({
    firmId: 'ALL',
    marketplace: 'All',
    sellerAccountId: 'ALL',
  });

  const [dateRange, setDateRange] = useState<DateRangeFilter>(() => {
    const bounds = getPresetDateRange('thisMonth');
    return { preset: 'thisMonth', ...bounds };
  });

  const [firms, setFirms] = useState<Firm[]>([]);
  const [sellerAccounts, setSellerAccounts] = useState<SellerAccount[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [returns, setReturns] = useState<ReturnRecord[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [settlements, setSettlements] = useState<SettlementRecord[]>([]);
  const [adjustments, setAdjustments] = useState<AccountingAdjustment[]>([]);
  const [settings, setSettings] = useState<AppSettings>({
    ownerId: '',
    ...DEFAULT_APP_SETTINGS,
  });

  const [loadingData, setLoadingData] = useState(true);
  const [dataError, setDataError] = useState<string | null>(null);

  const dataCtx = useMemo<DataContextRef>(
    () => ({ mode: storageMode, ownerId }),
    [storageMode, ownerId]
  );

  const loadLocalSnapshot = useCallback(async () => {
    setLoadingData(true);
    setDataError(null);
    try {
      const data = await loadAllLocalCollections();
      setFirms(data.firms.sort((a, b) => a.name.localeCompare(b.name)));
      setSellerAccounts(
        data.sellerAccounts.sort((a, b) => a.accountName.localeCompare(b.accountName))
      );
      setProducts(data.products.sort((a, b) => a.name.localeCompare(b.name)));
      setStockMovements(data.stockMovements.sort((a, b) => b.date.localeCompare(a.date)));
      setOrders(data.orders.sort((a, b) => b.orderDate.localeCompare(a.orderDate)));
      setReturns(data.returns.sort((a, b) => b.returnDate.localeCompare(a.returnDate)));
      setExpenses(data.expenses.sort((a, b) => b.expenseDate.localeCompare(a.expenseDate)));
      setSettlements(
        data.settlements.sort((a, b) => b.settlementDate.localeCompare(a.settlementDate))
      );
      setAdjustments(data.accountingAdjustments.sort((a, b) => b.date.localeCompare(a.date)));
      if (data.settings) {
        setSettings(data.settings);
      }
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Failed to load local IndexedDB data.');
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (!isAdmin || !ownerId) {
      setFirms([]);
      setSellerAccounts([]);
      setProducts([]);
      setStockMovements([]);
      setOrders([]);
      setReturns([]);
      setExpenses([]);
      setSettlements([]);
      setAdjustments([]);
      setLoadingData(false);
      return;
    }

    if (storageMode === 'local') {
      void loadLocalSnapshot();
      return;
    }

    setLoadingData(true);
    setDataError(null);

    let readyCount = 0;
    const markReady = () => {
      readyCount += 1;
      if (readyCount >= 4) {
        setLoadingData(false);
      }
    };

    const subCol = <T extends { id: string }>(
      colName: string,
      setter: React.Dispatch<React.SetStateAction<T[]>>,
      sorter?: (a: T, b: T) => number,
      onReady?: () => void
    ) => {
      const q = query(collection(db, colName), where('ownerId', '==', ownerId));
      return onSnapshot(
        q,
        (snap) => {
          const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as T);
          if (sorter) rows.sort(sorter);
          setter(rows);
          onReady?.();
        },
        (error) => {
          setDataError(error.message);
          try {
            handleFirestoreError(error, OperationType.LIST, colName);
          } catch {
            // logged cleanly
          }
        }
      );
    };

    const unsubs = [
      subCol<Firm>('firms', setFirms, (a, b) => a.name.localeCompare(b.name), markReady),
      subCol<SellerAccount>(
        'sellerAccounts',
        setSellerAccounts,
        (a, b) => a.accountName.localeCompare(b.accountName),
        markReady
      ),
      subCol<Product>('products', setProducts, (a, b) => a.name.localeCompare(b.name)),
      subCol<StockMovement>('stockMovements', setStockMovements, (a, b) =>
        b.date.localeCompare(a.date)
      ),
      subCol<Order>('orders', setOrders, (a, b) => b.orderDate.localeCompare(a.orderDate), markReady),
      subCol<ReturnRecord>('returns', setReturns, (a, b) => b.returnDate.localeCompare(a.returnDate)),
      subCol<ExpenseRecord>(
        'expenses',
        setExpenses,
        (a, b) => b.expenseDate.localeCompare(a.expenseDate),
        markReady
      ),
      subCol<SettlementRecord>('settlements', setSettlements, (a, b) =>
        b.settlementDate.localeCompare(a.settlementDate)
      ),
      subCol<AccountingAdjustment>('accountingAdjustments', setAdjustments, (a, b) =>
        b.date.localeCompare(a.date)
      ),
      onSnapshot(
        doc(db, 'appSettings', ownerId),
        (snap) => {
          if (snap.exists()) {
            setSettings({ id: snap.id, ...(snap.data() as AppSettings) });
          }
        },
        (error) => {
          try {
            handleFirestoreError(error, OperationType.GET, `appSettings/${ownerId}`);
          } catch {
            // logged cleanly
          }
        }
      ),
    ];

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [isAdmin, ownerId, storageMode, loadLocalSnapshot]);

  const refreshData = useCallback(async () => {
    if (storageMode === 'local') {
      await loadLocalSnapshot();
    }
    // In Firebase mode, onSnapshot updates automatically in real time.
  }, [storageMode, loadLocalSnapshot]);

  const firmMap = useMemo(() => new Map(firms.map((f) => [f.id, f])), [firms]);
  const sellerAccountMap = useMemo(
    () => new Map(sellerAccounts.map((a) => [a.id, a])),
    [sellerAccounts]
  );

  const availableAccountsForScope = useMemo(
    () =>
      sellerAccounts.filter((acc) => {
        if (scope.firmId !== 'ALL' && acc.firmId !== scope.firmId) return false;
        if (scope.marketplace !== 'All' && acc.marketplace !== scope.marketplace) return false;
        return true;
      }),
    [sellerAccounts, scope.firmId, scope.marketplace]
  );

  const setFirmFilter = (firmId: string) => {
    setScope((prev) => {
      let nextAcc = prev.sellerAccountId;
      if (firmId !== 'ALL' && nextAcc !== 'ALL') {
        const acc = sellerAccountMap.get(nextAcc);
        if (acc && acc.firmId !== firmId) nextAcc = 'ALL';
      }
      return { ...prev, firmId, sellerAccountId: nextAcc };
    });
  };

  const setMarketplaceFilter = (marketplace: MarketplaceFilter) => {
    setScope((prev) => {
      let nextAcc = prev.sellerAccountId;
      if (marketplace !== 'All' && nextAcc !== 'ALL') {
        const acc = sellerAccountMap.get(nextAcc);
        if (acc && acc.marketplace !== marketplace) nextAcc = 'ALL';
      }
      return { ...prev, marketplace, sellerAccountId: nextAcc };
    });
  };

  const setSellerAccountFilter = (sellerAccountId: string) => {
    setScope((prev) => {
      if (sellerAccountId === 'ALL') {
        return { ...prev, sellerAccountId: 'ALL' };
      }
      const acc = sellerAccountMap.get(sellerAccountId);
      if (acc) {
        return {
          firmId: acc.firmId,
          marketplace: acc.marketplace,
          sellerAccountId,
        };
      }
      return { ...prev, sellerAccountId };
    });
  };

  const resetScopeFilters = () => {
    setScope({ firmId: 'ALL', marketplace: 'All', sellerAccountId: 'ALL' });
  };

  const setDatePreset = (preset: DateRangePreset) => {
    const bounds = getPresetDateRange(preset);
    setDateRange({ preset, ...bounds });
  };

  const setCustomDateRange = (startDate: string, endDate: string) => {
    setDateRange({ preset: 'custom', startDate, endDate });
  };

  const scopedOrders = useMemo(
    () => orders.filter((o) => matchesScope(o, scope, sellerAccountMap)),
    [orders, scope, sellerAccountMap]
  );

  const scopedReturns = useMemo(
    () => returns.filter((r) => matchesScope(r, scope, sellerAccountMap)),
    [returns, scope, sellerAccountMap]
  );

  const scopedExpenses = useMemo(
    () => expenses.filter((e) => matchesScope(e, scope, sellerAccountMap)),
    [expenses, scope, sellerAccountMap]
  );

  const scopedSettlements = useMemo(
    () => settlements.filter((s) => matchesScope(s, scope, sellerAccountMap)),
    [settlements, scope, sellerAccountMap]
  );

  const scopedAdjustments = useMemo(
    () => adjustments.filter((a) => matchesScope(a, scope, sellerAccountMap)),
    [adjustments, scope, sellerAccountMap]
  );

  const filteredOrders = useMemo(
    () => scopedOrders.filter((o) => isDateInRange(o.orderDate, dateRange)),
    [scopedOrders, dateRange]
  );

  const filteredReturns = useMemo(
    () => scopedReturns.filter((r) => isDateInRange(r.returnDate, dateRange)),
    [scopedReturns, dateRange]
  );

  const filteredExpenses = useMemo(
    () => scopedExpenses.filter((e) => isDateInRange(e.expenseDate, dateRange)),
    [scopedExpenses, dateRange]
  );

  const filteredSettlements = useMemo(
    () => scopedSettlements.filter((s) => isDateInRange(s.settlementDate, dateRange)),
    [scopedSettlements, dateRange]
  );

  const filteredAdjustments = useMemo(
    () => scopedAdjustments.filter((a) => isDateInRange(a.date, dateRange)),
    [scopedAdjustments, dateRange]
  );

  const filteredProducts = useMemo(
    () => products.filter((p) => matchesScope(p, scope, sellerAccountMap)),
    [products, scope, sellerAccountMap]
  );

  const filteredStockMovements = useMemo(
    () =>
      stockMovements.filter(
        (m) => matchesScope(m, scope, sellerAccountMap) && isDateInRange(m.date, dateRange)
      ),
    [stockMovements, scope, sellerAccountMap, dateRange]
  );

  return (
    <BusinessDataContext.Provider
      value={{
        dataCtx,
        scope,
        setFirmFilter,
        setMarketplaceFilter,
        setSellerAccountFilter,
        resetScopeFilters,
        dateRange,
        setDatePreset,
        setCustomDateRange,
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
        availableAccountsForScope,
        filteredOrders,
        filteredReturns,
        filteredExpenses,
        filteredSettlements,
        filteredAdjustments,
        filteredProducts,
        filteredStockMovements,
        scopedOrders,
        scopedReturns,
        scopedExpenses,
        scopedSettlements,
        scopedAdjustments,
        loadingData,
        dataError,
        refreshData,
      }}
    >
      {children}
    </BusinessDataContext.Provider>
  );
}

export function useBusinessData(): BusinessDataContextValue {
  const ctx = useContext(BusinessDataContext);
  if (!ctx) throw new Error('useBusinessData must be used inside BusinessDataProvider');
  return ctx;
}
