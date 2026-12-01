import React, { useEffect, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Cloud,
  Edit2,
  HardDrive,
  Plus,
  Save,
  Sliders,
  Store,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useBusinessData } from '../context/BusinessDataContext';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { Modal } from '../components/common/Modal';
import {
  createFirm,
  createSellerAccount,
  ensureBusinessStructureBootstrapped,
  saveAppSettings,
  updateFirm,
  updateSellerAccount,
} from '../services/dataStore';
import { idbClearAll } from '../services/localDb';
import type { AppSettings, Firm, Marketplace, SellerAccount } from '../types/models';

export function Settings() {
  const { user, storageMode, enterLocalMode, exitLocalMode } = useAuth();
  const { dataCtx, firms, sellerAccounts, firmMap, settings, refreshData } = useBusinessData();

  const [formSettings, setFormSettings] = useState<AppSettings>(settings);
  const [savingSettings, setSavingSettings] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Firm Modal State
  const [firmModalOpen, setFirmModalOpen] = useState(false);
  const [editingFirm, setEditingFirm] = useState<Firm | null>(null);
  const [firmForm, setFirmForm] = useState({
    name: '',
    code: '',
    gstin: '',
    pan: '',
    state: 'Gujarat',
    address: '',
    contactEmail: '',
    contactPhone: '',
    notes: '',
    isActive: true,
  });

  // Seller Account Modal State
  const [accModalOpen, setAccModalOpen] = useState(false);
  const [editingAcc, setEditingAcc] = useState<SellerAccount | null>(null);
  const [accForm, setAccForm] = useState({
    firmId: '',
    marketplace: 'Amazon' as Marketplace,
    accountName: '',
    sellerId: '',
    bankAccountLabel: '',
    defaultCommissionPct: 15,
    defaultShippingCharge: 65,
    notes: '',
    isActive: true,
  });

  const [confirmClearLocal, setConfirmClearLocal] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setFormSettings(settings);
  }, [settings]);

  const showToast = (msg: string) => {
    setErrorMessage(null);
    setStatusMessage(msg);
    setTimeout(() => setStatusMessage(null), 4000);
  };

  const openAddFirm = () => {
    setEditingFirm(null);
    setFirmForm({
      name: '',
      code: `F${firms.length + 1}`,
      gstin: '',
      pan: '',
      state: 'Gujarat',
      address: '',
      contactEmail: user?.email || '',
      contactPhone: '',
      notes: '',
      isActive: true,
    });
    setFirmModalOpen(true);
  };

  const openEditFirm = (firm: Firm) => {
    setEditingFirm(firm);
    setFirmForm({
      name: firm.name,
      code: firm.code,
      gstin: firm.gstin || '',
      pan: firm.pan || '',
      state: firm.state || '',
      address: firm.address || '',
      contactEmail: firm.contactEmail || '',
      contactPhone: firm.contactPhone || '',
      notes: firm.notes || '',
      isActive: firm.isActive,
    });
    setFirmModalOpen(true);
  };

  const handleSaveFirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firmForm.name.trim()) return;
    setSubmitting(true);
    setErrorMessage(null);
    try {
      if (editingFirm) {
        await updateFirm(dataCtx, editingFirm.id, firmForm);
        showToast(`Updated firm "${firmForm.name}".`);
      } else {
        await createFirm(dataCtx, firmForm);
        showToast(`Added business firm "${firmForm.name}".`);
      }
      await refreshData();
      setFirmModalOpen(false);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to save firm.');
    } finally {
      setSubmitting(false);
    }
  };

  const openAddAccount = () => {
    setEditingAcc(null);
    setAccForm({
      firmId: firms[0]?.id || '',
      marketplace: 'Amazon',
      accountName: '',
      sellerId: '',
      bankAccountLabel: '',
      defaultCommissionPct: 15,
      defaultShippingCharge: 65,
      notes: '',
      isActive: true,
    });
    setAccModalOpen(true);
  };

  const openEditAccount = (acc: SellerAccount) => {
    setEditingAcc(acc);
    setAccForm({
      firmId: acc.firmId,
      marketplace: acc.marketplace,
      accountName: acc.accountName,
      sellerId: acc.sellerId || '',
      bankAccountLabel: acc.bankAccountLabel || '',
      defaultCommissionPct: acc.defaultCommissionPct,
      defaultShippingCharge: acc.defaultShippingCharge,
      notes: acc.notes || '',
      isActive: acc.isActive,
    });
    setAccModalOpen(true);
  };

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accForm.accountName.trim() || !accForm.firmId) return;
    setSubmitting(true);
    setErrorMessage(null);
    try {
      if (editingAcc) {
        await updateSellerAccount(dataCtx, editingAcc.id, accForm);
        showToast(`Updated seller account "${accForm.accountName}".`);
      } else {
        await createSellerAccount(dataCtx, accForm);
        showToast(`Added seller account "${accForm.accountName}".`);
      }
      await refreshData();
      setAccModalOpen(false);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to save seller account.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setErrorMessage(null);
    try {
      await saveAppSettings(dataCtx, formSettings);
      await refreshData();
      showToast('Accounting defaults and business profile saved.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleResetLocalDb = async () => {
    setSubmitting(true);
    try {
      await idbClearAll();
      await ensureBusinessStructureBootstrapped(dataCtx, {
        displayName: 'Local Business Owner',
        email: 'local@device',
      });
      await refreshData();
      setConfirmClearLocal(false);
      showToast('Local IndexedDB cleared and reset with default 2 firms & 4 seller accounts.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to reset local database.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {statusMessage && (
        <div className="p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div className="p-3.5 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
          {errorMessage}
        </div>
      )}

      {/* SECTION 1: BUSINESS FIRMS */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Building2 className="w-5 h-5 text-blue-600" />
              Business Firms ({firms.length})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Customize your firm names, GSTIN, PAN, state, and billing details. All reports filter by these firms.
            </p>
          </div>
          <button
            type="button"
            onClick={openAddFirm}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
          >
            <Plus className="w-4 h-4" />
            Add Firm
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {firms.map((firm) => {
            const linkedCount = sellerAccounts.filter((a) => a.firmId === firm.id).length;
            return (
              <div
                key={firm.id}
                className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-white">
                        {firm.name}
                      </span>
                      <span className="px-2 py-0.5 text-[10px] font-mono font-semibold bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 rounded">
                        {firm.code}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      {linkedCount} linked seller account{linkedCount === 1 ? '' : 's'}
                      {firm.state ? ` • ${firm.state}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openEditFirm(firm)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                    Edit
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs text-slate-600 dark:text-slate-300 pt-2 border-t border-slate-200/70 dark:border-slate-700/70">
                  <div>
                    <span className="text-[11px] text-slate-400 block">GSTIN</span>
                    <span className="font-mono">{firm.gstin || 'Not set'}</span>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-400 block">PAN</span>
                    <span className="font-mono">{firm.pan || 'Not set'}</span>
                  </div>
                  {firm.address && (
                    <div className="col-span-2">
                      <span className="text-[11px] text-slate-400 block">Address</span>
                      <span>{firm.address}</span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* SECTION 2: SELLER ACCOUNTS */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Store className="w-5 h-5 text-emerald-600" />
              Marketplace Seller Accounts ({sellerAccounts.length})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Edit account display names, Seller IDs, linked bank labels, and default commission / shipping rates.
            </p>
          </div>
          <button
            type="button"
            onClick={openAddAccount}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
          >
            <Plus className="w-4 h-4" />
            Add Seller Account
          </button>
        </div>

        <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300">
              <tr>
                <th className="px-3.5 py-2.5 text-left font-semibold">Account Name</th>
                <th className="px-3.5 py-2.5 text-left font-semibold">Business Firm</th>
                <th className="px-3.5 py-2.5 text-left font-semibold">Marketplace</th>
                <th className="px-3.5 py-2.5 text-left font-semibold">Seller ID / Bank</th>
                <th className="px-3.5 py-2.5 text-right font-semibold">Default Comm.</th>
                <th className="px-3.5 py-2.5 text-right font-semibold">Default Ship</th>
                <th className="px-3.5 py-2.5 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {sellerAccounts.map((acc) => (
                <tr key={acc.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="px-3.5 py-2.5 font-medium text-slate-900 dark:text-white">
                    {acc.accountName}
                  </td>
                  <td className="px-3.5 py-2.5 text-slate-600 dark:text-slate-300">
                    {firmMap.get(acc.firmId)?.name || 'Unassigned'}
                  </td>
                  <td className="px-3.5 py-2.5">
                    <span
                      className={`inline-flex px-2 py-0.5 rounded text-[11px] font-semibold ${
                        acc.marketplace === 'Amazon'
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                          : 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                      }`}
                    >
                      {acc.marketplace}
                    </span>
                  </td>
                  <td className="px-3.5 py-2.5 text-slate-600 dark:text-slate-300">
                    <div className="font-mono text-[11px]">{acc.sellerId || '—'}</div>
                    <div className="text-[11px] text-slate-400">{acc.bankAccountLabel || '—'}</div>
                  </td>
                  <td className="px-3.5 py-2.5 text-right tabular-nums text-slate-700 dark:text-slate-200">
                    {acc.defaultCommissionPct}%
                  </td>
                  <td className="px-3.5 py-2.5 text-right tabular-nums text-slate-700 dark:text-slate-200">
                    ₹{acc.defaultShippingCharge}
                  </td>
                  <td className="px-3.5 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => openEditAccount(acc)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 rounded"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* SECTION 3: ACCOUNTING DEFAULTS & PROFILE */}
      <form
        onSubmit={handleSaveSettings}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm space-y-5"
      >
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Sliders className="w-5 h-5 text-indigo-600" />
              General Business Profile & Accounting Defaults
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Indian accounting defaults (INR ₹, DD-MM-YYYY, IST Asia/Kolkata) and fee fallbacks.
            </p>
          </div>
          <button
            type="submit"
            disabled={savingSettings}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors"
          >
            <Save className="w-4 h-4" />
            {savingSettings ? 'Saving...' : 'Save Settings'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Business Suite Name (shown on printed registers)
            </label>
            <input
              type="text"
              required
              value={formSettings.businessName}
              onChange={(e) => setFormSettings((s) => ({ ...s, businessName: e.target.value }))}
              className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Owner / Admin Name
            </label>
            <input
              type="text"
              value={formSettings.adminName || ''}
              onChange={(e) => setFormSettings((s) => ({ ...s, adminName: e.target.value }))}
              className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Admin Email
            </label>
            <input
              type="email"
              value={formSettings.adminEmail || ''}
              onChange={(e) => setFormSettings((s) => ({ ...s, adminEmail: e.target.value }))}
              className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Default Amazon Commission (%)
            </label>
            <input
              type="number"
              step="0.1"
              min="0"
              max="100"
              value={formSettings.defaultAmazonCommissionPct}
              onChange={(e) =>
                setFormSettings((s) => ({
                  ...s,
                  defaultAmazonCommissionPct: Number(e.target.value) || 0,
                }))
              }
              className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white tabular-nums"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Default Flipkart Commission (%)
            </label>
            <input
              type="number"
              step="0.1"
              min="0"
              max="100"
              value={formSettings.defaultFlipkartCommissionPct}
              onChange={(e) =>
                setFormSettings((s) => ({
                  ...s,
                  defaultFlipkartCommissionPct: Number(e.target.value) || 0,
                }))
              }
              className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white tabular-nums"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Default Low Stock Alert Threshold (Units)
            </label>
            <input
              type="number"
              min="0"
              value={formSettings.lowStockDefaultThreshold}
              onChange={(e) =>
                setFormSettings((s) => ({
                  ...s,
                  lowStockDefaultThreshold: Number(e.target.value) || 0,
                }))
              }
              className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white tabular-nums"
            />
          </div>
        </div>
      </form>

      {/* SECTION 4: STORAGE ENGINE */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            {storageMode === 'firebase' ? (
              <Cloud className="w-5 h-5 text-blue-600 mt-0.5 shrink-0" />
            ) : (
              <HardDrive className="w-5 h-5 text-amber-500 mt-0.5 shrink-0" />
            )}
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Storage Mode: {storageMode === 'firebase' ? 'Firebase Cloud Firestore' : 'Local IndexedDB'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {storageMode === 'firebase'
                  ? `Synced securely to Cloud Firestore under ${user?.email || 'your admin account'}.`
                  : 'All accounting data is stored persistently inside this browser’s IndexedDB. Export regular JSON backups from Import / Export.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {storageMode === 'firebase' ? (
              <button
                type="button"
                onClick={() => void enterLocalMode()}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg"
              >
                Switch to Local IndexedDB Mode
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={exitLocalMode}
                  className="px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
                >
                  Switch to Firebase Cloud Sign-In
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearLocal(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 hover:bg-red-100 rounded-lg"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Reset Local Data
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Edit / Add Firm Modal */}
      <Modal
        open={firmModalOpen}
        onClose={() => setFirmModalOpen(false)}
        title={editingFirm ? `Edit Firm: ${editingFirm.name}` : 'Add Business Firm'}
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSaveFirm} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                Firm Name *
              </label>
              <input
                type="text"
                required
                value={firmForm.name}
                onChange={(e) => setFirmForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="e.g. Shreeji Enterprises"
                className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                Short Code *
              </label>
              <input
                type="text"
                required
                value={firmForm.code}
                onChange={(e) => setFirmForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
                placeholder="F1"
                className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                GSTIN
              </label>
              <input
                type="text"
                value={firmForm.gstin}
                onChange={(e) => setFirmForm((f) => ({ ...f, gstin: e.target.value.toUpperCase() }))}
                placeholder="24ABCDE1234F1Z5"
                className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                PAN
              </label>
              <input
                type="text"
                value={firmForm.pan}
                onChange={(e) => setFirmForm((f) => ({ ...f, pan: e.target.value.toUpperCase() }))}
                placeholder="ABCDE1234F"
                className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                State
              </label>
              <input
                type="text"
                value={firmForm.state}
                onChange={(e) => setFirmForm((f) => ({ ...f, state: e.target.value }))}
                placeholder="Gujarat"
                className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                Contact Phone
              </label>
              <input
                type="text"
                value={firmForm.contactPhone}
                onChange={(e) => setFirmForm((f) => ({ ...f, contactPhone: e.target.value }))}
                placeholder="+91 98XXXXXXXX"
                className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                Registered Address
              </label>
              <input
                type="text"
                value={firmForm.address}
                onChange={(e) => setFirmForm((f) => ({ ...f, address: e.target.value }))}
                placeholder="Full business address"
                className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setFirmModalOpen(false)}
              className="px-4 py-2 font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg"
            >
              {submitting ? 'Saving...' : 'Save Firm'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit / Add Seller Account Modal */}
      <Modal
        open={accModalOpen}
        onClose={() => setAccModalOpen(false)}
        title={editingAcc ? `Edit Account: ${editingAcc.accountName}` : 'Add Seller Account'}
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSaveAccount} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                Business Firm *
              </label>
              <select
                required
                value={accForm.firmId}
                onChange={(e) => setAccForm((a) => ({ ...a, firmId: e.target.value }))}
                className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              >
                {firms.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                Marketplace *
              </label>
              <select
                required
                value={accForm.marketplace}
                onChange={(e) =>
                  setAccForm((a) => ({ ...a, marketplace: e.target.value as Marketplace }))
                }
                className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              >
                <option value="Amazon">Amazon</option>
                <option value="Flipkart">Flipkart</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                Seller Account Display Name *
              </label>
              <input
                type="text"
                required
                value={accForm.accountName}
                onChange={(e) => setAccForm((a) => ({ ...a, accountName: e.target.value }))}
                placeholder="e.g. Amazon India - Shreeji Store"
                className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                Marketplace Seller ID / Merchant Token
              </label>
              <input
                type="text"
                value={accForm.sellerId}
                onChange={(e) => setAccForm((a) => ({ ...a, sellerId: e.target.value }))}
                placeholder="A1B2C3D4E5"
                className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                Bank Account Label
              </label>
              <input
                type="text"
                value={accForm.bankAccountLabel}
                onChange={(e) => setAccForm((a) => ({ ...a, bankAccountLabel: e.target.value }))}
                placeholder="HDFC Current A/C - XX42"
                className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                Default Commission (%)
              </label>
              <input
                type="number"
                step="0.1"
                min="0"
                max="100"
                value={accForm.defaultCommissionPct}
                onChange={(e) =>
                  setAccForm((a) => ({ ...a, defaultCommissionPct: Number(e.target.value) || 0 }))
                }
                className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white tabular-nums"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                Default Shipping Charge (₹)
              </label>
              <input
                type="number"
                step="1"
                min="0"
                value={accForm.defaultShippingCharge}
                onChange={(e) =>
                  setAccForm((a) => ({ ...a, defaultShippingCharge: Number(e.target.value) || 0 }))
                }
                className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white tabular-nums"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setAccModalOpen(false)}
              className="px-4 py-2 font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg"
            >
              {submitting ? 'Saving...' : 'Save Account'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={confirmClearLocal}
        title="Reset Local IndexedDB Workspace?"
        message="This will permanently clear all local orders, returns, products, expenses, and settlements in this browser and re-initialize the default 2 business firms and 4 seller accounts. Download a JSON backup first if you need to keep your records."
        confirmLabel="Reset Local Database"
        danger
        loading={submitting}
        onCancel={() => setConfirmClearLocal(false)}
        onConfirm={() => void handleResetLocalDb()}
      />
    </div>
  );
}
