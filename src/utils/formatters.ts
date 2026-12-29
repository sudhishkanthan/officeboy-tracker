import type { EmployeeActivityStatus, AttendanceStatus, ProductivityClassification } from '../types';

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds || 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}h ${String(mins).padStart(2, '0')}m`;
  }
  if (mins > 0) {
    return `${mins}m ${String(secs).padStart(2, '0')}s`;
  }
  return `${secs}s`;
}

export function formatDurationHMS(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds || 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatHoursDecimal(seconds: number): string {
  const safe = Math.max(0, Number(seconds) || 0);
  return (safe / 3600).toFixed(2);
}

export function formatTime(iso: string | null | undefined, timeZone?: string): string {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleTimeString([], { timeZone, hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch {
    return '—';
  }
}

export function formatTimeShort(iso: string | null | undefined, timeZone?: string): string {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleTimeString([], { timeZone, hour: '2-digit', minute: '2-digit' });
  } catch {
    return '—';
  }
}

export function formatDate(isoOrDate: string | null | undefined): string {
  if (!isoOrDate) return '—';
  try {
    const d = new Date(isoOrDate);
    if (isNaN(d.getTime())) return isoOrDate;
    return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: '2-digit' });
  } catch {
    return isoOrDate;
  }
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  return `${formatDate(iso)} ${formatTime(iso)}`;
}

export function formatRelativeSync(iso: string | null | undefined): string {
  if (!iso) return 'No agent sync';
  try {
    const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
    if (diffSec < 10) return 'Just now';
    if (diffSec < 60) return `${diffSec}s ago`;
    const mins = Math.floor(diffSec / 60);
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    return `${Math.floor(hrs / 24)}d ago`;
  } catch {
    return '—';
  }
}

export function getInitials(name: string): string {
  const parts = (name || 'OB').trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return (parts[0].slice(0, 2) || 'OB').toUpperCase();
}

export function getActivityStatusColor(status: EmployeeActivityStatus | 'Break'): {
  text: string;
  dot: string;
  bg: string;
  border: string;
  badge: string;
  label: string;
} {
  switch (status) {
    case 'Active':
      return {
        text: 'text-emerald-700 dark:text-emerald-300',
        dot: 'bg-emerald-500',
        bg: 'bg-emerald-50 dark:bg-emerald-950/50',
        border: 'border-emerald-200 dark:border-emerald-800/70',
        badge:
          'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-bold tracking-wide border bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70',
        label: 'Active',
      };
    case 'Idle':
      return {
        text: 'text-amber-700 dark:text-amber-300',
        dot: 'bg-amber-500',
        bg: 'bg-amber-50 dark:bg-amber-950/50',
        border: 'border-amber-200 dark:border-amber-800/70',
        badge:
          'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-bold tracking-wide border bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/70',
        label: 'Idle',
      };
    case 'On Break':
    case 'Break':
      return {
        text: 'text-sky-700 dark:text-sky-300',
        dot: 'bg-sky-500',
        bg: 'bg-sky-50 dark:bg-sky-950/50',
        border: 'border-sky-200 dark:border-sky-800/70',
        badge:
          'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-bold tracking-wide border bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800/70',
        label: 'Break',
      };
    case 'Offline':
    default:
      return {
        text: 'text-slate-600 dark:text-slate-400',
        dot: 'bg-slate-400',
        bg: 'bg-slate-100 dark:bg-slate-800/80',
        border: 'border-slate-200 dark:border-slate-700',
        badge:
          'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-bold tracking-wide border bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800/80 dark:text-slate-400 dark:border-slate-700',
        label: 'Offline',
      };
  }
}

export function getAttendanceStatusColor(status: AttendanceStatus): string {
  switch (status) {
    case 'Present':
      return 'text-emerald-700 dark:text-emerald-400 font-semibold';
    case 'Absent':
      return 'text-rose-700 dark:text-rose-400 font-semibold';
    case 'Late Arrival':
      return 'text-amber-700 dark:text-amber-400 font-semibold';
    case 'Early Departure':
      return 'text-orange-700 dark:text-orange-400 font-semibold';
    case 'Half Day':
      return 'text-indigo-700 dark:text-indigo-400 font-semibold';
    case 'Leave':
      return 'text-purple-700 dark:text-purple-400 font-semibold';
    case 'Holiday':
    case 'Weekly Off':
    default:
      return 'text-slate-500 dark:text-slate-400 font-medium';
  }
}

export function getProductivityColor(classification: ProductivityClassification): string {
  switch (classification) {
    case 'Productive':
      return 'text-emerald-700 dark:text-emerald-400 font-semibold';
    case 'Neutral':
      return 'text-slate-600 dark:text-slate-300 font-medium';
    case 'Nonproductive':
      return 'text-rose-700 dark:text-rose-400 font-semibold';
  }
}

/**
 * Sanitizes a cell value against Spreadsheet Formula Injection (CSV Injection)
 * per OWASP recommendations by prefixing leading '=', '+', '-', '@', '\t', '\r' with a single quote.
 */
export function sanitizeCsvCell(
  raw: string | number | boolean | null | undefined,
  preventFormulaInjection = true
): string {
  if (raw === null || raw === undefined) return '""';
  let str = String(raw);
  if (preventFormulaInjection && /^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

export function exportSafeCsv(
  filename: string,
  rows: Record<string, string | number | boolean | null | undefined>[],
  delimiter = ',',
  preventFormulaInjection = true
): void {
  if (!rows || rows.length === 0) return;
  const headers = Object.keys(rows[0]);
  const headerLine = headers.map((h) => sanitizeCsvCell(h, preventFormulaInjection)).join(delimiter);
  const dataLines = rows.map((row) =>
    headers.map((h) => sanitizeCsvCell(row[h], preventFormulaInjection)).join(delimiter)
  );
  const csvContent = '\uFEFF' + [headerLine, ...dataLines].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
