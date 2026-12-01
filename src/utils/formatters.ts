import type { DateRangeFilter, DateRangePreset } from '../types/models';

export const APP_TIMEZONE = 'Asia/Kolkata';

export function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatINR(value: number, showDecimals = true): string {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  }).format(safe);
}

export function formatIndianNumber(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: 2,
  }).format(safe);
}

export function formatCompactINR(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  const abs = Math.abs(safe);
  const sign = safe < 0 ? '-' : '';
  if (abs >= 10000000) return `${sign}₹${(abs / 10000000).toFixed(2)}Cr`;
  if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(2)}L`;
  if (abs >= 1000) return `${sign}₹${(abs / 1000).toFixed(1)}k`;
  return `${sign}₹${abs.toFixed(0)}`;
}

export function formatPercent(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `${safe.toFixed(1)}%`;
}

/**
 * Returns YYYY-MM-DD in Asia/Kolkata (IST).
 */
export function getTodayIST(): string {
  return toISODateIST(new Date());
}

export function toISODateIST(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: APP_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function getNowTimestampIST(): string {
  return new Date().toLocaleString('en-IN', {
    timeZone: APP_TIMEZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
}

export function toISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Formats ISO YYYY-MM-DD as DD-MM-YYYY by default (Indian accounting standard).
 */
export function formatDisplayDate(isoDate: string | undefined | null): string {
  if (!isoDate) return '—';
  const clean = isoDate.slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return isoDate;
  const [y, m, d] = parts;
  if (!y || !m || !d) return isoDate;
  return `${d.padStart(2, '0')}-${m.padStart(2, '0')}-${y}`;
}

/**
 * Parses common Indian / marketplace date formats into YYYY-MM-DD.
 * Supports YYYY-MM-DD, DD-MM-YYYY, DD/MM/YYYY, ISO strings, and Excel numeric serial dates.
 */
export function parseFlexibleDateToISO(raw: unknown): string {
  if (raw === null || raw === undefined || raw === '') return getTodayIST();

  // Excel numeric date serial (days since 1899-12-30)
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 25000 && raw < 90000) {
    const epoch = Date.UTC(1899, 11, 30);
    const dt = new Date(epoch + Math.round(raw) * 86400000);
    return toISODateIST(dt);
  }

  const str = String(raw).trim();
  if (!str) return getTodayIST();

  // Already YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  // DD-MM-YYYY or DD/MM/YYYY
  const dmyMatch = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (dmyMatch) {
    const [, d, m, y] = dmyMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  // Fallback JS Date parser (e.g. "25 Nov 2026" or ISO timestamp)
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    return toISODateIST(parsed);
  }

  return getTodayIST();
}

function addDaysToISO(iso: string, deltaDays: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate()
  ).padStart(2, '0')}`;
}

export function getPresetDateRange(preset: DateRangePreset): { startDate: string; endDate: string } {
  const todayISO = getTodayIST();
  const [y, m, d] = todayISO.split('-').map(Number);

  switch (preset) {
    case 'today':
      return { startDate: todayISO, endDate: todayISO };
    case 'yesterday': {
      const yest = addDaysToISO(todayISO, -1);
      return { startDate: yest, endDate: yest };
    }
    case 'thisWeek': {
      // Monday-start Indian business week in IST
      const utcDay = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=Sun..6=Sat
      const daysSinceMonday = utcDay === 0 ? 6 : utcDay - 1;
      return { startDate: addDaysToISO(todayISO, -daysSinceMonday), endDate: todayISO };
    }
    case 'thisMonth': {
      const start = `${y}-${String(m).padStart(2, '0')}-01`;
      return { startDate: start, endDate: todayISO };
    }
    case 'previousMonth': {
      const prevYear = m === 1 ? y - 1 : y;
      const prevMonth = m === 1 ? 12 : m - 1;
      const lastDay = new Date(Date.UTC(prevYear, prevMonth, 0)).getUTCDate();
      return {
        startDate: `${prevYear}-${String(prevMonth).padStart(2, '0')}-01`,
        endDate: `${prevYear}-${String(prevMonth).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`,
      };
    }
    case 'all':
      return { startDate: '2020-01-01', endDate: '2099-12-31' };
    case 'custom':
    default:
      return {
        startDate: `${y}-${String(m).padStart(2, '0')}-01`,
        endDate: todayISO,
      };
  }
}

export function isDateInRange(isoDate: string, filter: DateRangeFilter): boolean {
  if (!isoDate) return false;
  if (filter.preset === 'all') return true;
  const normalized = isoDate.slice(0, 10);
  if (filter.startDate && normalized < filter.startDate) return false;
  if (filter.endDate && normalized > filter.endDate) return false;
  return true;
}

export function toSafeDocId(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 120);
  return cleaned || `doc_${Date.now()}`;
}

export function getMonthLabel(yearMonth: string): string {
  const [y, m] = yearMonth.split('-').map(Number);
  if (!y || !m) return yearMonth;
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString('en-IN', {
    timeZone: APP_TIMEZONE,
    month: 'short',
    year: 'numeric',
  });
}

export function parseNumericValue(raw: unknown): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  if (raw === null || raw === undefined) return 0;
  const cleaned = String(raw).replace(/[₹,\s]/g, '').trim();
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : 0;
}
