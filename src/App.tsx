import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { BusinessDataProvider } from './context/BusinessDataContext';
import { ThemeProvider } from './context/ThemeContext';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { AppLayout } from './components/layout/AppLayout';
import { Login } from './pages/Login';
import { Dashboard } from './pages/Dashboard';
import { Orders } from './pages/Orders';
import { Returns } from './pages/Returns';
import { ProductsInventory } from './pages/ProductsInventory';
import { Expenses } from './pages/Expenses';
import { Settlements } from './pages/Settlements';
import { ProfitLoss } from './pages/ProfitLoss';
import { MonthlyReports } from './pages/MonthlyReports';
import { NotebookRegister } from './pages/NotebookRegister';
import { ImportExport } from './pages/ImportExport';
import { Settings } from './pages/Settings';

function ProtectedShell() {
  const { user, isAdmin, storageMode, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 border-2 border-slate-300 dark:border-slate-700 border-t-blue-600 rounded-full animate-spin mx-auto" />
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Initializing accounting workspace...
          </p>
        </div>
      </div>
    );
  }

  if (!isAdmin || (storageMode === 'firebase' && !user)) {
    return <Login />;
  }

  return (
    <BusinessDataProvider>
      <Routes>
        <Route element={<AppLayout />}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/orders" element={<Orders />} />
          <Route path="/returns" element={<Returns />} />
          <Route path="/products-inventory" element={<ProductsInventory />} />
          <Route path="/products" element={<Navigate to="/products-inventory" replace />} />
          <Route path="/inventory" element={<Navigate to="/products-inventory" replace />} />
          <Route path="/expenses" element={<Expenses />} />
          <Route path="/settlements" element={<Settlements />} />
          <Route path="/profit-loss" element={<ProfitLoss />} />
          <Route path="/monthly-reports" element={<MonthlyReports />} />
          <Route path="/notebook" element={<NotebookRegister />} />
          <Route path="/import-export" element={<ImportExport />} />
          <Route path="/integrations" element={<Navigate to="/import-export" replace />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/login" element={<Navigate to="/" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BusinessDataProvider>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <BrowserRouter>
          <AuthProvider>
            <ProtectedShell />
          </AuthProvider>
        </BrowserRouter>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
