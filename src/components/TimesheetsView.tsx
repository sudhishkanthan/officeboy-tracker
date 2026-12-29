import React, { useState, useMemo } from 'react';
import {
  FileSpreadsheet,
  Download,
  Calendar,
  ChevronRight,
  ChevronLeft,
  Filter,
  User,
  Table as TableIcon,
  LayoutGrid,
  Edit2,
  X,
  CheckCircle2,
  AlertCircle,
  Award,
} from 'lucide-react';
import type {
  DatabaseState,
  Timesheet,
  Employee,
  AttendanceStatus,
  TimesheetCalculationStatus,
} from '../types';
import {
  formatDurationHMS,
  formatTimeShort,
  exportSafeCsv,
} from '../utils/formatters';

interface TimesheetsViewProps {
  db: DatabaseState;
  onCorrectTimesheet: (
    timesheetId: string,
    payload: {
      activeSeconds: number;
      idleSeconds: number;
      breakSeconds: number;
      attendanceStatus: AttendanceStatus;
      calculationStatus: TimesheetCalculationStatus;
      correctionReason: string;
    }
  ) => Promise<void>;
  onViewReportCard?: (employee: Employee) => void;
}

// Helpers for exact screenshot formatting
function formatDurationPill(seconds: number, fallback = '--'): string {
  if (!seconds || seconds <= 0) return fallback;
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0) return `${h}h`;
  if (m > 0) return `${m}m`;
  return `${seconds}s`;
}

function formatAmPm(isoString: string | null | undefined): string {
  if (!isoString) return '--';
  const d = new Date(isoString);
  if (isNaN(d.getTime())) return '--';
  let hours = d.getHours();
  const minutes = d.getMinutes();
  const ampm = hours >= 12 ? 'pm' : 'am';
  hours = hours % 12;
  hours = hours ? hours : 12;
  const minStr = minutes < 10 ? '0' + minutes : String(minutes);
  return `${hours}:${minStr}${ampm}`;
}

function formatMinutesToAmPm(totalMinutes: number): string {
  if (!totalMinutes || isNaN(totalMinutes) || totalMinutes <= 0) return '--';
  let hours = Math.floor(totalMinutes / 60);
  const minutes = Math.floor(totalMinutes % 60);
  const ampm = hours >= 12 ? 'pm' : 'am';
  hours = hours % 12;
  hours = hours ? hours : 12;
  const minStr = minutes < 10 ? '0' + minutes : String(minutes);
  return `${hours}:${minStr}${ampm}`;
}

function formatDateCardHeader(dateStr: string): string {
  const parts = dateStr.split('-');
  if (parts.length < 3) return dateStr;
  const y = Number(parts[0]);
  const m = Number(parts[1]) - 1;
  const d = Number(parts[2]);
  const dt = new Date(y, m, d);
  const dayName = dt.toLocaleDateString('en-US', { weekday: 'short' });
  const monthName = dt.toLocaleDateString('en-US', { month: 'short' });
  return `${dayName}, ${monthName} ${d}`;
}

export const TimesheetsView: React.FC<TimesheetsViewProps> = ({
  db,
  onCorrectTimesheet,
  onViewReportCard,
}) => {
  const [selectedEmpId, setSelectedEmpId] = useState<string>('ALL');
  const [rangePreset, setRangePreset] = useState<string>('7');
  const [customDate, setCustomDate] = useState<string>('');
  const [hideEmptyDays, setHideEmptyDays] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [editingTs, setEditingTs] = useState<Timesheet | null>(null);

  // Correction modal state
  const [activeMins, setActiveMins] = useState<number>(0);
  const [idleMins, setIdleMins] = useState<number>(0);
  const [breakMins, setBreakMins] = useState<number>(0);
  const [attStatus, setAttStatus] = useState<AttendanceStatus>('Present');
  const [calcStatus, setCalcStatus] = useState<TimesheetCalculationStatus>('Corrected');
  const [reason, setReason] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const todayStr = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const yesterdayStr = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return d.toISOString().slice(0, 10);
  }, []);

  // Get active employees list
  const activeEmployees = useMemo(() => {
    return db.employees.filter((e) => e.employmentStatus === 'Active');
  }, [db.employees]);

  // All distinct recorded dates across timesheets, workSessions, and attendance
  const allRecordedDates = useMemo(() => {
    const dateSet = new Set<string>();
    db.timesheets.forEach((t) => t.date && dateSet.add(t.date));
    db.workSessions.forEach((w) => w.date && dateSet.add(w.date));
    db.attendanceRecords.forEach((a) => a.date && dateSet.add(a.date));
    dateSet.add(todayStr);
    return Array.from(dateSet).sort((a, b) => b.localeCompare(a));
  }, [db.timesheets, db.workSessions, db.attendanceRecords, todayStr]);

  // Determine date list for the cards (recent dates in reverse chronological order)
  const recentDates = useMemo(() => {
    if (rangePreset === 'today') return [todayStr];
    if (rangePreset === 'yesterday') return [yesterdayStr];
    if (rangePreset === 'custom' && customDate) return [customDate];
    if (rangePreset === 'all') return allRecordedDates.length > 0 ? allRecordedDates : [todayStr];

    const count = Number(rangePreset) || 7;
    const dates: string[] = [];
    const now = new Date();
    for (let i = 0; i < count; i++) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      dates.push(`${y}-${m}-${day}`);
    }
    return dates;
  }, [rangePreset, customDate, allRecordedDates, todayStr, yesterdayStr]);

  // Build employee timesheet statistics per date and total summary
  const employeeCardData = useMemo(() => {
    const empsToDisplay = selectedEmpId === 'ALL'
      ? activeEmployees
      : activeEmployees.filter((e) => e.id === selectedEmpId);

    return empsToDisplay.map((emp) => {
      let totalWorkedSum = 0;
      let activeSum = 0;
      let idleSum = 0;
      let breakSum = 0;
      let prodSum = 0;
      let neutralSum = 0;
      let unprodSum = 0;

      const inTimeMinutesList: number[] = [];
      const outTimeMinutesList: number[] = [];

      const dayCards = recentDates.map((dateStr) => {
        const ts = db.timesheets.find((t) => t.employeeId === emp.id && t.date === dateStr);
        const daySessions = db.workSessions.filter((w) => w.employeeId === emp.id && w.date === dateStr);
        const att = db.attendanceRecords.find((a) => a.employeeId === emp.id && a.date === dateStr);

        // 1. Gather all potential login/activity timestamps to find earliest In Time and latest Out Time
        const allInTimestamps: string[] = [];
        const allOutTimestamps: string[] = [];

        if (ts?.firstActivityAt) allInTimestamps.push(ts.firstActivityAt);
        if (ts?.systemLoginAt) allInTimestamps.push(ts.systemLoginAt);
        if (att?.firstLoginAt) allInTimestamps.push(att.firstLoginAt);
        daySessions.forEach((w) => {
          if (w.firstActivityAt) allInTimestamps.push(w.firstActivityAt);
          if (w.systemLoginAt) allInTimestamps.push(w.systemLoginAt);
        });

        // Out time is calculated when the system was logged off
        const logoffTimestamp =
          ts?.systemLogoutAt ||
          att?.lastLogoutAt ||
          daySessions.find((w) => w.systemLogoutAt)?.systemLogoutAt;

        if (logoffTimestamp) {
          allOutTimestamps.push(logoffTimestamp);
        } else {
          if (ts?.lastActivityAt) allOutTimestamps.push(ts.lastActivityAt);
          daySessions.forEach((w) => {
            if (w.lastActivityAt) allOutTimestamps.push(w.lastActivityAt);
          });
        }

        const validInDates = allInTimestamps
          .map((t) => new Date(t))
          .filter((d) => !isNaN(d.getTime()))
          .sort((a, b) => a.getTime() - b.getTime());

        const validOutDates = allOutTimestamps
          .map((t) => new Date(t))
          .filter((d) => !isNaN(d.getTime()))
          .sort((a, b) => b.getTime() - a.getTime());

        const inIso = validInDates.length > 0 ? validInDates[0].toISOString() : null;
        const outIso = validOutDates.length > 0 ? validOutDates[0].toISOString() : null;

        // Requirement 3: Out time to be calculated when system was logged off in timesheet
        const isCurrentDate = dateStr === new Date().toISOString().slice(0, 10);
        const lastSyncMs = emp.lastSyncAt ? new Date(emp.lastSyncAt).getTime() : 0;
        const isRecentlyAlive = lastSyncMs > 0 && Date.now() - lastSyncMs < 95_000;
        let outTimeDisplay = '--';
        if (logoffTimestamp) {
          outTimeDisplay = formatAmPm(logoffTimestamp);
        } else if (isCurrentDate && emp.currentStatus !== 'Offline' && isRecentlyAlive && (inIso || daySessions.length > 0)) {
          outTimeDisplay = 'In Progress';
        } else if (outIso) {
          outTimeDisplay = formatAmPm(outIso);
        }

        // 2. Compute Tracked Durations (Active, Idle, Break, Total) from actual recorded heartbeats
        const sumWsActive = daySessions.reduce((acc, w) => acc + (w.activeSeconds || 0), 0);
        const sumWsIdle = daySessions.reduce((acc, w) => acc + (w.idleSeconds || 0), 0);
        const sumWsBreak = daySessions.reduce((acc, w) => acc + (w.breakSeconds || 0), 0);

        const activeSec = Math.max(ts?.activeSeconds ?? 0, sumWsActive, att?.activeSeconds ?? 0);
        const idleSec = Math.max(ts?.idleSeconds ?? 0, sumWsIdle, att?.idleSeconds ?? 0);
        const breakSec = Math.max(ts?.breakSeconds ?? 0, sumWsBreak, att?.breakSeconds ?? 0);
        const totalSec = activeSec + idleSec + breakSec;

        // 3. Application Usages & Accurate Productivity Breakdown
        // Office Boy Tracker is strictly Neutral and excluded from productive calculation.
        // Applications only count as Productive if explicitly configured by the user in db.applicationCategories.
        const dayApps = db.applicationUsages.filter(
          (u) => u.employeeId === emp.id && u.date === dateStr
        );
        let rawProdSec = 0;
        let rawUnprodSec = 0;
        let rawNeutralSec = 0;

        dayApps.forEach((u) => {
          const lowerExe = (u.executableName || '').toLowerCase().trim();
          const lowerApp = (u.applicationName || '').toLowerCase().trim();

          // Intercept Office Boy Tracker
          const isTracker =
            lowerExe.includes('office boy') ||
            lowerExe.includes('officeboy') ||
            lowerExe.includes('telemetry-collector') ||
            lowerExe === 'electron.exe' ||
            lowerExe === 'electron' ||
            lowerApp.includes('office boy tracker');

          if (isTracker) {
            rawNeutralSec += u.durationSeconds;
            return;
          }

          // Match against user-configured rules only (no presets or assumptions)
          const rule = db.applicationCategories.find(
            (c) =>
              c.executableName.toLowerCase() === lowerExe ||
              (c.applicationName && c.applicationName.toLowerCase() === lowerApp)
          );

          const classification = rule ? rule.productivity : 'Neutral';

          if (classification === 'Productive') rawProdSec += u.durationSeconds;
          else if (classification === 'Nonproductive') rawUnprodSec += u.durationSeconds;
          else rawNeutralSec += u.durationSeconds;
        });

        // 4. Exact Mathematical Reconciliation:
        // Productive + Neutral + Unproductive ALWAYS equals Active!
        let prodSec = 0;
        let unprodSec = 0;
        let neutralSec = 0;

        if (activeSec > 0) {
          if (rawProdSec + rawUnprodSec > activeSec) {
            const factor = activeSec / (rawProdSec + rawUnprodSec);
            prodSec = Math.round(rawProdSec * factor);
            unprodSec = Math.round(rawUnprodSec * factor);
            neutralSec = Math.max(0, activeSec - prodSec - unprodSec);
          } else {
            prodSec = rawProdSec;
            unprodSec = rawUnprodSec;
            neutralSec = Math.max(0, activeSec - prodSec - unprodSec);
          }
        }

        if (totalSec > 0 || inIso) {
          totalWorkedSum += totalSec;
          activeSum += activeSec;
          idleSum += idleSec;
          breakSum += breakSec;
          prodSum += prodSec;
          neutralSum += neutralSec;
          unprodSum += unprodSec;

          if (inIso) {
            const dt = new Date(inIso);
            if (!isNaN(dt.getTime())) {
              inTimeMinutesList.push(dt.getHours() * 60 + dt.getMinutes());
            }
          }
          if (outIso) {
            const dt = new Date(outIso);
            if (!isNaN(dt.getTime())) {
              outTimeMinutesList.push(dt.getHours() * 60 + dt.getMinutes());
            }
          }
        }

        return {
          dateStr,
          headerTitle: formatDateCardHeader(dateStr),
          inTime: formatAmPm(inIso),
          total: formatDurationPill(totalSec),
          active: formatDurationPill(activeSec),
          idle: formatDurationPill(idleSec),
          breakTime: formatDurationPill(breakSec),
          productive: formatDurationPill(prodSec),
          neutral: formatDurationPill(neutralSec),
          unproductive: formatDurationPill(unprodSec),
          outTime: outTimeDisplay,
          hasActivity: totalSec > 0 || Boolean(inIso),
        };
      });

      const avgInMinutes = inTimeMinutesList.length > 0
        ? inTimeMinutesList.reduce((a, b) => a + b, 0) / inTimeMinutesList.length
        : 0;
      const avgOutMinutes = outTimeMinutesList.length > 0
        ? outTimeMinutesList.reduce((a, b) => a + b, 0) / outTimeMinutesList.length
        : 0;

      const summaryCard = {
        headerTitle: 'Total Summary',
        avgInTime: formatMinutesToAmPm(avgInMinutes),
        totalWorked: formatDurationPill(totalWorkedSum),
        active: formatDurationPill(activeSum),
        idle: formatDurationPill(idleSum),
        breakTime: formatDurationPill(breakSum),
        productive: formatDurationPill(prodSum),
        neutral: formatDurationPill(neutralSum),
        unproductive: formatDurationPill(unprodSum),
        avgOutTime: formatMinutesToAmPm(avgOutMinutes),
      };

      const filteredDayCards = hideEmptyDays
        ? dayCards.filter((c) => c.hasActivity)
        : dayCards;

      return {
        emp,
        dayCards: filteredDayCards,
        summaryCard,
      };
    });
  }, [activeEmployees, selectedEmpId, recentDates, hideEmptyDays, db.timesheets, db.workSessions, db.attendanceRecords, db.applicationUsages, db.applicationCategories]);

  // Unified Audit Table Timesheets (merged from timesheets, workSessions & attendance so no record is ever missing)
  const auditTableTimesheets = useMemo(() => {
    const tsMap = new Map<string, Timesheet>();

    // 1. Ingest existing timesheets
    db.timesheets.forEach((ts) => {
      tsMap.set(`${ts.employeeId}_${ts.date}`, { ...ts });
    });

    // 2. Synthesize from workSessions
    db.workSessions.forEach((ws) => {
      const key = `${ws.employeeId}_${ws.date}`;
      const existing = tsMap.get(key);
      const totalSec = (ws.activeSeconds || 0) + (ws.idleSeconds || 0) + (ws.breakSeconds || 0);
      if (!existing && (totalSec > 0 || ws.firstActivityAt || ws.systemLoginAt)) {
        tsMap.set(key, {
          id: `ts_ws_${ws.id}`,
          employeeId: ws.employeeId,
          date: ws.date,
          systemLoginAt: ws.systemLoginAt || ws.firstActivityAt,
          systemLogoutAt: ws.systemLogoutAt || ws.lastActivityAt,
          firstActivityAt: ws.firstActivityAt || ws.systemLoginAt,
          lastActivityAt: ws.lastActivityAt,
          totalTrackedSeconds: totalSec,
          activeSeconds: ws.activeSeconds || 0,
          idleSeconds: ws.idleSeconds || 0,
          breakSeconds: ws.breakSeconds || 0,
          offlineSeconds: 0,
          sessionCount: 1,
          attendanceStatus: 'Present',
          calculationStatus: ws.status === 'Completed' ? 'Finalized' : 'In Progress',
          correctedByAdminId: null,
          correctionReason: null,
          isDemoRecord: false,
          updatedAt: ws.lastActivityAt || new Date().toISOString(),
        });
      } else if (existing) {
        if (ws.activeSeconds > existing.activeSeconds) {
          existing.activeSeconds = ws.activeSeconds;
        }
        if (ws.idleSeconds > existing.idleSeconds) {
          existing.idleSeconds = ws.idleSeconds;
        }
        if (ws.breakSeconds > existing.breakSeconds) {
          existing.breakSeconds = ws.breakSeconds;
        }
        existing.totalTrackedSeconds = Math.max(existing.totalTrackedSeconds, totalSec);
      }
    });

    return Array.from(tsMap.values())
      .filter((ts) => {
        if (selectedEmpId !== 'ALL' && ts.employeeId !== selectedEmpId) return false;
        if (rangePreset === 'today' && ts.date !== todayStr) return false;
        if (rangePreset === 'yesterday' && ts.date !== yesterdayStr) return false;
        if (rangePreset === 'custom' && customDate && ts.date !== customDate) return false;
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [db.timesheets, db.workSessions, selectedEmpId, rangePreset, customDate, todayStr, yesterdayStr]);

  const openCorrectionModal = (ts: Timesheet) => {
    setEditingTs(ts);
    setActiveMins(Math.round(ts.activeSeconds / 60));
    setIdleMins(Math.round(ts.idleSeconds / 60));
    setBreakMins(Math.round(ts.breakSeconds / 60));
    setAttStatus(ts.attendanceStatus);
    setCalcStatus('Corrected');
    setReason(ts.correctionReason || '');
    setErrorMsg(null);
  };

  const handleSaveCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTs) return;
    if (!reason.trim()) {
      setErrorMsg('Please provide an administrative reason for the audit log.');
      return;
    }
    await onCorrectTimesheet(editingTs.id, {
      activeSeconds: Math.max(0, Number(activeMins) || 0) * 60,
      idleSeconds: Math.max(0, Number(idleMins) || 0) * 60,
      breakSeconds: Math.max(0, Number(breakMins) || 0) * 60,
      attendanceStatus: attStatus,
      calculationStatus: calcStatus,
      correctionReason: reason.trim(),
    });
    setEditingTs(null);
  };

  const handleExportCsv = () => {
    if (auditTableTimesheets.length === 0) return;
    exportSafeCsv(
      `timesheets-${rangePreset}-${new Date().toISOString().slice(0, 10)}.csv`,
      auditTableTimesheets.map((ts) => {
        const emp = db.employees.find((e) => e.id === ts.employeeId);
        return {
          Date: ts.date,
          EmployeeCode: emp ? emp.employeeCode : ts.employeeId,
          EmployeeName: emp ? emp.name : 'Unknown',
          FirstActivity: formatTimeShort(ts.firstActivityAt),
          LastActivity: formatTimeShort(ts.lastActivityAt),
          ActiveSeconds: ts.activeSeconds,
          IdleSeconds: ts.idleSeconds,
          BreakSeconds: ts.breakSeconds,
          TotalTrackedSeconds: ts.totalTrackedSeconds,
          AttendanceStatus: ts.attendanceStatus,
          CalculationStatus: ts.calculationStatus,
        };
      }),
      db.organization.csvDelimiter,
      db.organization.csvPreventFormulaInjection
    );
  };

  return (
    <div className="space-y-6">
      {/* Top Filter & View Mode Controls */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-purple-50 dark:bg-purple-950/60 text-[#7C3AED] dark:text-purple-300 flex items-center justify-center font-bold">
            <Calendar className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Daily Timesheets & Work Summaries
            </h2>
            <p className="text-xs text-slate-500">
              Card-based overview of in-time, active, idle, break, and productivity classifications
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Employee Selector */}
          <select
            value={selectedEmpId}
            onChange={(e) => setSelectedEmpId(e.target.value)}
            className="px-3 py-2 text-xs font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white outline-none"
          >
            <option value="ALL">All Active Employees ({activeEmployees.length})</option>
            {activeEmployees.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name} ({e.email})
              </option>
            ))}
          </select>

          {/* Day Range & Date Preset */}
          <select
            value={rangePreset}
            onChange={(e) => {
              setRangePreset(e.target.value);
              if (e.target.value !== 'custom') setCustomDate('');
            }}
            className="px-3 py-2 text-xs font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white outline-none cursor-pointer"
          >
            <option value="today">Today Only</option>
            <option value="yesterday">Yesterday</option>
            <option value="3">Past 3 Days</option>
            <option value="7">Past 7 Days</option>
            <option value="14">Past 14 Days</option>
            <option value="30">Past 30 Days</option>
            <option value="all">All Recorded Dates ({allRecordedDates.length})</option>
            <option value="custom">Specific Date...</option>
          </select>

          {/* Custom Date Picker (when 'custom' is picked) */}
          {rangePreset === 'custom' && (
            <input
              type="date"
              value={customDate || todayStr}
              onChange={(e) => setCustomDate(e.target.value)}
              className="px-2.5 py-1.5 text-xs font-mono font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white outline-none cursor-pointer"
            />
          )}

          {/* Toggle: Hide Empty Days so previous working days aren't hidden off-screen */}
          {viewMode === 'cards' && (
            <button
              type="button"
              onClick={() => setHideEmptyDays((prev) => !prev)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer border ${hideEmptyDays
                  ? 'bg-purple-100 dark:bg-purple-950/60 border-purple-300 dark:border-purple-800 text-[#7C3AED] dark:text-purple-300 shadow-xs'
                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
            >
              <Filter className="w-3.5 h-3.5" />
              <span>{hideEmptyDays ? 'Only Active Days' : 'All Days in Range'}</span>
            </button>
          )}

          {/* View Mode Toggle: Cards vs Table */}
          <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-0.5 rounded-xl border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${viewMode === 'cards'
                  ? 'bg-white dark:bg-slate-900 text-[#7C3AED] shadow-xs'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Cards
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${viewMode === 'table'
                  ? 'bg-white dark:bg-slate-900 text-[#7C3AED] shadow-xs'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                }`}
            >
              <TableIcon className="w-3.5 h-3.5" />
              Audit Table
            </button>
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold flex items-center gap-1.5 hover:opacity-90 cursor-pointer shadow-xs"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Mode 1: Exact Card Deck from Screenshot */}
      {viewMode === 'cards' && (
        <div className="space-y-6">
          {employeeCardData.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center text-xs text-slate-500">
              No active employee timesheets found.
            </div>
          ) : (
            employeeCardData.map(({ emp, dayCards, summaryCard }) => (
              <div
                key={emp.id}
                className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4"
              >
                {/* Employee Header (Avatar with initial, status dot, name, email + Day Report Card Action) */}
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="relative">
                      <div className="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center font-bold text-slate-800 dark:text-slate-200 text-sm border border-slate-200 dark:border-slate-700">
                        {emp.name.charAt(0).toUpperCase()}
                      </div>
                      <div
                        className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-white dark:border-slate-900 ${emp.currentStatus === 'Active'
                            ? 'bg-emerald-500'
                            : emp.currentStatus === 'Idle'
                              ? 'bg-amber-500'
                              : emp.currentStatus === 'On Break'
                                ? 'bg-sky-500'
                                : 'bg-emerald-500'
                          }`}
                      />
                    </div>
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white text-base">
                        {emp.name}
                      </div>
                      <div className="text-xs text-slate-400 dark:text-slate-500 font-sans">
                        {emp.email} • <span className="font-mono font-bold text-[#15437E] dark:text-[#FACC15]">{emp.employeeCode}</span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      if (onViewReportCard) onViewReportCard(emp);
                    }}
                    title="View & Print Employee Day Performance Report Card"
                    className="px-3.5 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/50 border border-amber-300 dark:border-amber-700/60 text-[#0F294A] dark:text-amber-300 text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer shadow-2xs group"
                  >
                    <Award className="w-4 h-4 text-amber-600 dark:text-amber-400 group-hover:scale-110 transition-transform" />
                    <span>Day Report Card</span>
                  </button>
                </div>

                {/* Horizontal Scroll Deck of Daily Cards + Total Summary */}
                <div className="overflow-x-auto pb-3 pt-1 flex items-stretch gap-4 scrollbar-thin">
                  {/* Daily Cards (Reverse Chronological: Latest Day First) */}
                  {dayCards.map((card) => (
                    <div
                      key={card.dateStr}
                      className="w-[220px] sm:w-[235px] flex-shrink-0 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl shadow-xs overflow-hidden flex flex-col justify-between"
                    >
                      {/* Purple Card Header */}
                      <div className="bg-[#F4EFFC] dark:bg-purple-950/40 text-[#7C3AED] dark:text-purple-300 font-bold text-sm px-4 py-2.5 rounded-t-2xl">
                        {card.headerTitle}
                      </div>

                      {/* Card Content Rows */}
                      <div className="p-3.5 space-y-2.5 flex-1 flex flex-col justify-between">
                        {/* In Time */}
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-600 dark:text-slate-400 font-medium">In Time</span>
                          <span className="bg-[#E8FAF0] dark:bg-emerald-950/60 text-[#10B981] dark:text-emerald-400 font-bold px-3 py-1 rounded-full text-xs min-w-[70px] text-center">
                            {card.inTime}
                          </span>
                        </div>

                        {/* Total */}
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-600 dark:text-slate-400 font-medium">Total</span>
                          <span className="bg-[#F1EDFD] dark:bg-indigo-950/60 text-[#6366F1] dark:text-indigo-400 font-bold px-3 py-1 rounded-full text-xs min-w-[70px] text-center">
                            {card.total}
                          </span>
                        </div>

                        {/* Active */}
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-600 dark:text-slate-400 font-medium">Active</span>
                          <span className="bg-[#EBF5FE] dark:bg-sky-950/60 text-[#0284C7] dark:text-sky-400 font-bold px-3 py-1 rounded-full text-xs min-w-[70px] text-center">
                            {card.active}
                          </span>
                        </div>

                        {/* Idle */}
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-600 dark:text-slate-400 font-medium">Idle</span>
                          <span className="bg-[#FEFCE8] dark:bg-amber-950/60 text-[#D97706] dark:text-amber-400 font-bold px-3 py-1 rounded-full text-xs min-w-[70px] text-center">
                            {card.idle}
                          </span>
                        </div>

                        {/* Break */}
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-600 dark:text-slate-400 font-medium">Break</span>
                          <span className="bg-[#FFF7ED] dark:bg-orange-950/60 text-[#F97316] dark:text-orange-400 font-bold px-3 py-1 rounded-full text-xs min-w-[70px] text-center">
                            {card.breakTime}
                          </span>
                        </div>

                        {/* Productive */}
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-600 dark:text-slate-400 font-medium">Productive</span>
                          <span className="bg-[#F0FDF4] dark:bg-green-950/60 text-[#16A34A] dark:text-green-400 font-bold px-3 py-1 rounded-full text-xs min-w-[70px] text-center">
                            {card.productive}
                          </span>
                        </div>

                        {/* Neutral */}
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-600 dark:text-slate-400 font-medium">Neutral</span>
                          <span className="bg-[#F1F5F9] dark:bg-slate-800 text-[#475569] dark:text-slate-300 font-bold px-3 py-1 rounded-full text-xs min-w-[70px] text-center">
                            {card.neutral}
                          </span>
                        </div>

                        {/* Unproductive */}
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-600 dark:text-slate-400 font-medium">Unproductive</span>
                          <span className="bg-[#FEF2F2] dark:bg-rose-950/60 text-[#EF4444] dark:text-rose-400 font-bold px-3 py-1 rounded-full text-xs min-w-[70px] text-center">
                            {card.unproductive}
                          </span>
                        </div>

                        {/* Out Time (Calculated when system was logged off) */}
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-600 dark:text-slate-400 font-medium">Out Time</span>
                          <span
                            className={`font-bold px-3 py-1 rounded-full text-xs min-w-[70px] text-center inline-flex items-center justify-center gap-1.5 ${card.outTime === 'In Progress'
                                ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-800'
                                : 'bg-[#FFF7ED] dark:bg-orange-950/60 text-[#EA580C] dark:text-orange-400'
                              }`}
                          >
                            {card.outTime === 'In Progress' && (
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                            )}
                            <span>{card.outTime}</span>
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}

                  {/* Total Summary Card at Right */}
                  <div className="w-[220px] sm:w-[235px] flex-shrink-0 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl shadow-xs overflow-hidden flex flex-col justify-between">
                    <div className="bg-[#F4EFFC] dark:bg-purple-950/40 text-[#7C3AED] dark:text-purple-300 font-bold text-sm px-4 py-2.5 rounded-t-2xl">
                      {summaryCard.headerTitle}
                    </div>

                    <div className="p-3.5 space-y-2.5 flex-1 flex flex-col justify-between">
                      {/* Avg In Time */}
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-600 dark:text-slate-400 font-medium">Avg In Time</span>
                        <span className="bg-[#E8FAF0] dark:bg-emerald-950/60 text-[#10B981] dark:text-emerald-400 font-bold px-3 py-1 rounded-full text-xs min-w-[70px] text-center">
                          {summaryCard.avgInTime}
                        </span>
                      </div>

                      {/* Total Worked */}
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-600 dark:text-slate-400 font-medium">Total Worked</span>
                        <span className="bg-[#F1EDFD] dark:bg-indigo-950/60 text-[#6366F1] dark:text-indigo-400 font-bold px-3 py-1 rounded-full text-xs min-w-[70px] text-center">
                          {summaryCard.totalWorked}
                        </span>
                      </div>

                      {/* Active */}
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-600 dark:text-slate-400 font-medium">Active</span>
                        <span className="bg-[#EBF5FE] dark:bg-sky-950/60 text-[#0284C7] dark:text-sky-400 font-bold px-3 py-1 rounded-full text-xs min-w-[70px] text-center">
                          {summaryCard.active}
                        </span>
                      </div>

                      {/* Idle */}
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-600 dark:text-slate-400 font-medium">Idle</span>
                        <span className="bg-[#FEFCE8] dark:bg-amber-950/60 text-[#D97706] dark:text-amber-400 font-bold px-3 py-1 rounded-full text-xs min-w-[70px] text-center">
                          {summaryCard.idle}
                        </span>
                      </div>

                      {/* Break */}
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-600 dark:text-slate-400 font-medium">Break</span>
                        <span className="bg-[#FFF7ED] dark:bg-orange-950/60 text-[#F97316] dark:text-orange-400 font-bold px-3 py-1 rounded-full text-xs min-w-[70px] text-center">
                          {summaryCard.breakTime}
                        </span>
                      </div>

                      {/* Productive */}
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-600 dark:text-slate-400 font-medium">Productive</span>
                        <span className="bg-[#F0FDF4] dark:bg-green-950/60 text-[#16A34A] dark:text-green-400 font-bold px-3 py-1 rounded-full text-xs min-w-[70px] text-center">
                          {summaryCard.productive}
                        </span>
                      </div>

                      {/* Neutral */}
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-600 dark:text-slate-400 font-medium">Neutral</span>
                        <span className="bg-[#F1F5F9] dark:bg-slate-800 text-[#475569] dark:text-slate-300 font-bold px-3 py-1 rounded-full text-xs min-w-[70px] text-center">
                          {summaryCard.neutral}
                        </span>
                      </div>

                      {/* Unproductive */}
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-600 dark:text-slate-400 font-medium">Unproductive</span>
                        <span className="bg-[#FEF2F2] dark:bg-rose-950/60 text-[#EF4444] dark:text-rose-400 font-bold px-3 py-1 rounded-full text-xs min-w-[70px] text-center">
                          {summaryCard.unproductive}
                        </span>
                      </div>

                      {/* Avg Out Time */}
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-600 dark:text-slate-400 font-medium">Avg Out Time</span>
                        <span className="bg-[#FFF7ED] dark:bg-orange-950/60 text-[#EA580C] dark:text-orange-400 font-bold px-3 py-1 rounded-full text-xs min-w-[70px] text-center">
                          {summaryCard.avgOutTime}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Mode 2: Detailed Audit Table for Administrative Adjustments */}
      {viewMode === 'table' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-3">Date</th>
                  <th className="py-3 px-3">Employee</th>
                  <th className="py-3 px-3">First / Last Activity</th>
                  <th className="py-3 px-3 text-right">Total Tracked</th>
                  <th className="py-3 px-3 text-right">Active</th>
                  <th className="py-3 px-3 text-right">Idle</th>
                  <th className="py-3 px-3 text-right">Break</th>
                  <th className="py-3 px-3">Attendance</th>
                  <th className="py-3 px-3">Calc. Status</th>
                  <th className="py-3 px-3 text-right">Review</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {auditTableTimesheets.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-10 text-center text-slate-500">
                      No timesheet records available for this filter.
                    </td>
                  </tr>
                ) : (
                  auditTableTimesheets.map((ts) => {
                    const emp = db.employees.find((e) => e.id === ts.employeeId);
                    return (
                      <tr
                        key={ts.id}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-3 px-3 font-mono font-semibold text-slate-900 dark:text-white">
                          {ts.date}
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {emp ? emp.name : ts.employeeId}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            {emp ? emp.employeeCode : ''}
                          </div>
                        </td>
                        <td className="py-3 px-3 font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                          {formatTimeShort(ts.firstActivityAt)} → {formatTimeShort(ts.lastActivityAt)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                          {formatDurationHMS(ts.totalTrackedSeconds)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">
                          {formatDurationHMS(ts.activeSeconds)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-amber-700 dark:text-amber-400 tabular-nums">
                          {formatDurationHMS(ts.idleSeconds)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-sky-700 dark:text-sky-400 tabular-nums">
                          {formatDurationHMS(ts.breakSeconds)}
                        </td>
                        <td className="py-3 px-3">
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                            {ts.attendanceStatus}
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          <span className="text-[11px] font-mono text-slate-500">
                            {ts.calculationStatus}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => openCorrectionModal(ts)}
                            className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                            title="Audit / Correct Record"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Audited Administrative Correction Modal */}
      {editingTs && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-slate-700 dark:text-slate-300" />
                Administrative Correction — {editingTs.date}
              </h3>
              <button
                type="button"
                onClick={() => setEditingTs(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <form onSubmit={handleSaveCorrection} className="space-y-4 text-xs">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Active Mins
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={activeMins}
                    onChange={(e) => setActiveMins(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Idle Mins
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={idleMins}
                    onChange={(e) => setIdleMins(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Break Mins
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={breakMins}
                    onChange={(e) => setBreakMins(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Reason for Correction (Audited)
                </label>
                <textarea
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. Employee attended verified client meeting or power outage occurred..."
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditingTs(null)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-slate-900 dark:bg-white text-white dark:text-slate-900 cursor-pointer"
                >
                  Save Audited Correction
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
