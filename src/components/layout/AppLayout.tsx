import React, { useMemo, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  ArrowLeftRight,
  BarChart3,
  BookOpen,
  Calendar,
  Cloud,
  FileSpreadsheet,
  HardDrive,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Package,
  ReceiptIndianRupee,
  RotateCcw,
  Settings,
  ShoppingCart,
  Sun,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useBusinessData } from '../../context/BusinessDataContext';
import { useTheme } from '../../context/ThemeContext';
import type { DateRangePreset, MarketplaceFilter } from '../../types/models';
import { formatDisplayDate } from '../../utils/formatters';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/orders', label: 'Orders', icon: ShoppingCart },
  { to: '/returns', label: 'Returns & RTO', icon: RotateCcw },
  { to: '/products-inventory', label: 'Products & Inventory', icon: Package },
  { to: '/expenses', label: 'Expenses', icon: ReceiptIndianRupee },
  { to: '/settlements', label: 'Settlements', icon: Landmark },
  { to: '/profit-loss', label: 'Profit & Loss', icon: BarChart3 },
  { to: '/monthly-reports', label: 'Monthly Reports', icon: FileSpreadsheet },
  { to: '/notebook', label: 'Notebook / Print Register', icon: BookOpen },
  { to: '/import-export', label: 'Import / Export', icon: ArrowLeftRight },
  { to: '/settings', label: 'Settings', icon: Settings },
];

const MARKETPLACE_OPTIONS: MarketplaceFilter[] = ['All', 'Amazon', 'Flipkart'];

const DATE_PRESETS: Array<{ value: DateRangePreset; label: string }> = [
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: 'thisWeek', label: 'This Week' },
  { value: 'thisMonth', label: 'This Month' },
  { value: 'previousMonth', label: 'Previous Month' },
  { value: 'all', label: 'All Time' },
  { value: 'custom', label: 'Custom' },
];

export function AppLayout() {
  const { user, storageMode, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const {
    scope,
    setFirmFilter,
    setMarketplaceFilter,
    setSellerAccountFilter,
    dateRange,
    setDatePreset,
    setCustomDateRange,
    firms,
    availableAccountsForScope,
    settings,
    dataError,
  } = useBusinessData();

  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const currentPageTitle = useMemo(() => {
    const found = NAV_ITEMS.find((item) =>
      item.end ? location.pathname === '/' : location.pathname.startsWith(item.to)
    );
    return found?.label ?? 'Dashboard';
  }, [location.pathname]);

  const showGlobalFilterBar =
    location.pathname === '/' ||
    location.pathname === '/orders' ||
    location.pathname === '/returns' ||
    location.pathname === '/expenses' ||
    location.pathname === '/settlements' ||
    location.pathname === '/profit-loss';

  const SidebarContent = (
    <div className="flex flex-col h-full bg-[#0F172A] text-slate-200 border-r border-slate-800">
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-md bg-blue-600 text-white font-bold text-xs flex items-center justify-center shrink-0">
            SB
          </div>
          <span className="font-semibold text-sm text-white tracking-tight truncate">
            Seller Books
          </span>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 text-slate-400 hover:text-white rounded-md"
          aria-label="Close navigation menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Main navigation">
        {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={() => setMobileMenuOpen(false)}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/80'
              }`
            }
          >
            <Icon className="w-4 h-4 shrink-0" />
            <span className="truncate">{label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="p-4 border-t border-slate-800 shrink-0 space-y-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-white truncate">
            {settings.businessName || 'E-Commerce Business'}
          </p>
          <p className="text-[11px] text-slate-400 truncate mt-0.5 flex items-center gap-1.5">
            {storageMode === 'firebase' ? (
              <>
                <Cloud className="w-3 h-3 text-blue-400 shrink-0" />
                <span>{user?.email || 'Cloud Firestore'}</span>
              </>
            ) : (
              <>
                <HardDrive className="w-3 h-3 text-amber-400 shrink-0" />
                <span>Local IndexedDB Mode</span>
              </>
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void logout()}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
        >
          <LogOut className="w-3.5 h-3.5" />
          {storageMode === 'local' ? 'Switch Storage / Sign In' : 'Sign Out'}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Fixed Sidebar */}
      <aside className="no-print hidden lg:block w-64 shrink-0 fixed inset-y-0 left-0 z-30">
        {SidebarContent}
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="relative w-64 max-w-[84vw] h-full z-10">{SidebarContent}</div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="no-print sticky top-0 z-20 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
          <div className="h-14 lg:h-16 px-4 lg:px-6 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden p-2 -ml-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
                aria-label="Open navigation menu"
              >
                <Menu className="w-5 h-5" />
              </button>
              <h1 className="text-base lg:text-lg font-semibold text-slate-900 dark:text-slate-100 truncate">
                {currentPageTitle}
              </h1>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              {/* Quick Marketplace Switch */}
              <div
                className="hidden md:flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700"
                role="group"
                aria-label="Marketplace selector"
              >
                {MARKETPLACE_OPTIONS.map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setMarketplaceFilter(option)}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      scope.marketplace === option
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {option === 'All' ? 'All Marketplaces' : option}
                  </button>
                ))}
              </div>

              {/* Theme Toggle */}
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-600" />}
                <span className="hidden sm:inline">{theme === 'dark' ? 'Light' : 'Dark'}</span>
              </button>
            </div>
          </div>

          {/* Global Business Scope + Date Filter Bar */}
          {showGlobalFilterBar && (
            <div className="px-4 lg:px-6 py-2.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                {/* Firm + Marketplace (mobile) + Seller Account selectors */}
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={scope.firmId}
                    onChange={(e) => setFirmFilter(e.target.value)}
                    aria-label="Filter by Firm"
                    className="px-2.5 py-1.5 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                  >
                    <option value="ALL">All Firms ({firms.length})</option>
                    {firms.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>

                  <select
                    value={scope.marketplace}
                    onChange={(e) => setMarketplaceFilter(e.target.value as MarketplaceFilter)}
                    aria-label="Filter by Marketplace"
                    className="md:hidden px-2.5 py-1.5 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100"
                  >
                    <option value="All">All Marketplaces</option>
                    <option value="Amazon">Amazon</option>
                    <option value="Flipkart">Flipkart</option>
                  </select>

                  <select
                    value={scope.sellerAccountId}
                    onChange={(e) => setSellerAccountFilter(e.target.value)}
                    aria-label="Filter by Seller Account"
                    className="px-2.5 py-1.5 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                  >
                    <option value="ALL">
                      All Seller Accounts ({availableAccountsForScope.length})
                    </option>
                    {availableAccountsForScope.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.accountName}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Date Presets */}
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <Calendar className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                  <div className="flex flex-wrap items-center gap-1">
                    {DATE_PRESETS.map((p) => (
                      <button
                        key={p.value}
                        type="button"
                        onClick={() => setDatePreset(p.value)}
                        className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 ${
                          dateRange.preset === p.value
                            ? 'bg-slate-900 dark:bg-blue-600 text-white'
                            : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {dateRange.preset === 'custom' && (
                <div className="flex flex-wrap items-center gap-2 text-xs pt-0.5">
                  <span className="text-slate-500 dark:text-slate-400">Custom Range (IST):</span>
                  <input
                    type="date"
                    value={dateRange.startDate}
                    onChange={(e) => setCustomDateRange(e.target.value, dateRange.endDate)}
                    aria-label="Start date"
                    className="px-2.5 py-1 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-100"
                  />
                  <span className="text-slate-400">to</span>
                  <input
                    type="date"
                    value={dateRange.endDate}
                    onChange={(e) => setCustomDateRange(dateRange.startDate, e.target.value)}
                    aria-label="End date"
                    className="px-2.5 py-1 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-100"
                  />
                  <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                    ({formatDisplayDate(dateRange.startDate)} to {formatDisplayDate(dateRange.endDate)})
                  </span>
                </div>
              )}
            </div>
          )}

          {dataError && (
            <div className="px-4 lg:px-6 py-2 bg-red-50 dark:bg-red-950/60 border-t border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              Data Sync Notice: {dataError}
            </div>
          )}
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
