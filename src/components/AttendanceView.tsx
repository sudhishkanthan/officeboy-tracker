import { businessDate, shiftDate } from '../utils/business-time';
import React, { useState, useMemo } from 'react';
import {
  Calendar,
  Edit2,
  Download,
  Clock,
  X,
  CheckCircle2,
  Layers,
  CalendarCheck,
  Award,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import type { DatabaseState, AttendanceRecord, AttendanceStatus, Employee } from '../types';
import {
  formatDurationHMS,
  formatHoursDecimal,
  formatTimeShort,
  getAttendanceStatusColor,
  exportSafeCsv,
} from '../utils/formatters';

interface AttendanceViewProps {
  onResumeShift?: (id: string) => Promise<void>;
  db: DatabaseState;
  onCorrectAttendance: (
    attendanceId: string,
    payload: {
      status: AttendanceStatus;
      lateMinutes: number;
      earlyLeaveMinutes: number;
      correctionNote: string;
    }
  ) => Promise<void>;
  onViewReportCard?: (employee: Employee) => void;
}

const ALL_STATUSES: AttendanceStatus[] = [
  'Present',
  'Absent',
  'Late Arrival',
  'Early Departure',
  'Half Day',
  'Leave',
  'Holiday',
  'Weekly Off',
];

function getWeekRangeLabel(dateStr: string): string {
  const d = new Date(dateStr + 'T12:00:00');
  if (isNaN(d.getTime())) return dateStr;
  const day = d.getDay();
  const diffToMonday = d.getDate() - day + (day === 0 ? -6 : 1);
  const monday = new Date(d);
  monday.setDate(diffToMonday);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);

  const startOfYear = new Date(monday.getFullYear(), 0, 1);
  const pastDaysOfYear = (monday.getTime() - startOfYear.getTime()) / 86400000;
  const weekNum = Math.ceil((pastDaysOfYear + startOfYear.getDay() + 1) / 7);

  const monStr = monday.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const sunStr = sunday.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  return `Week ${weekNum} (${monStr} – ${sunStr})`;
}

function getMonthLabel(dateStr: string): string {
  const d = new Date(dateStr + 'T12:00:00');
  if (isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

export const AttendanceView: React.FC<AttendanceViewProps> = ({
  db,
  onCorrectAttendance,
  onResumeShift,
  onViewReportCard,
}) => {
  const [resuming, setResuming] = useState('');
  const [notice, setNotice] = useState('');
  const [viewMode, setViewMode] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [empFilter, setEmpFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [editingAtt, setEditingAtt] = useState<AttendanceRecord | null>(null);

  // Correction modal state
  const [newStatus, setNewStatus] = useState<AttendanceStatus>('Present');
  const [lateMins, setLateMins] = useState<number>(0);
  const [earlyMins, setEarlyMins] = useState<number>(0);
  const [note, setNote] = useState<string>('');

  const todayStr = businessDate(Date.now(), db?.organization);
  const yesterdayStr = shiftDate(todayStr, -1);

  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const previousDay = React.useRef(todayStr);
  React.useEffect(() => {
    const last = previousDay.current;
    previousDay.current = todayStr;
    setSelectedDate(selected => selected === last ? todayStr : selected);
  }, [todayStr]);
  const [showAllDates, setShowAllDates] = useState<boolean>(false);

  // Synthesize unified attendance records so no historical day from workSessions/timesheets is ever lost
  const dailyFilteredRecords = useMemo(() => {
    const recordsMap = new Map<string, AttendanceRecord>();

    // 1. Ingest existing attendance records
    db.attendanceRecords.forEach((rec) => {
      recordsMap.set(`${rec.employeeId}_${rec.date}`, { ...rec });
    });

    // 2. Cross-reference workSessions to ensure previous days always show as present
    db.workSessions.forEach((ws) => {
      const key = `${ws.employeeId}_${ws.date}`;
      const existing = recordsMap.get(key);
      const totalSec = (ws.activeSeconds || 0) + (ws.idleSeconds || 0) + (ws.breakSeconds || 0);
      if (!existing && (totalSec > 0 || ws.firstActivityAt || ws.systemLoginAt)) {
        recordsMap.set(key, {
          id: `att_ws_${ws.id}`,
          employeeId: ws.employeeId,
          date: ws.date,
          status: 'Present',
          firstLoginAt: ws.systemLoginAt || ws.firstActivityAt,
          lastLogoutAt: ws.systemLogoutAt,
          totalTrackedSeconds: totalSec,
          activeSeconds: ws.activeSeconds || 0,
          idleSeconds: ws.idleSeconds || 0,
          breakSeconds: ws.breakSeconds || 0,
          lateMinutes: 0,
          earlyLeaveMinutes: 0,
          correctedByAdminId: null,
          correctionNote: null,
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

    // 3. Cross-reference timesheets
    db.timesheets.forEach((ts) => {
      const key = `${ts.employeeId}_${ts.date}`;
      const existing = recordsMap.get(key);
      if (!existing && (ts.totalTrackedSeconds > 0 || ts.firstActivityAt)) {
        recordsMap.set(key, {
          id: `att_ts_${ts.id}`,
          employeeId: ts.employeeId,
          date: ts.date,
          status: ts.attendanceStatus || 'Present',
          firstLoginAt: ts.systemLoginAt || ts.firstActivityAt,
          lastLogoutAt: ts.systemLogoutAt,
          totalTrackedSeconds: ts.totalTrackedSeconds || 0,
          activeSeconds: ts.activeSeconds || 0,
          idleSeconds: ts.idleSeconds || 0,
          breakSeconds: ts.breakSeconds || 0,
          lateMinutes: 0,
          earlyLeaveMinutes: 0,
          correctedByAdminId: ts.correctedByAdminId,
          correctionNote: ts.correctionReason,
          isDemoRecord: false,
          updatedAt: ts.updatedAt || new Date().toISOString(),
        });
      }
    });

    const allSynthesized = Array.from(recordsMap.values());

    return allSynthesized
      .filter((rec) => {
        if (empFilter !== 'ALL' && rec.employeeId !== empFilter) return false;
        if (statusFilter !== 'ALL' && rec.status !== statusFilter) return false;
        if (showAllDates) return true;
        return rec.date === selectedDate;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [db.attendanceRecords, db.workSessions, db.timesheets, empFilter, statusFilter, selectedDate, showAllDates]);

  // Requirement 4: Weekly Aspect Ledger (Aggregated by Week & Employee)
  const weeklyAspectRecords = useMemo(() => {
    const weekGroups = new Map<
      string,
      {
        key: string;
        empId: string;
        weekPeriod: string;
        records: AttendanceRecord[];
      }
    >();

    const matching = db.attendanceRecords.filter((r) => {
      if (empFilter !== 'ALL' && r.employeeId !== empFilter) return false;
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      return true;
    });

    matching.forEach((r) => {
      const week = getWeekRangeLabel(r.date);
      const key = `${r.employeeId}_${week}`;
      const existing = weekGroups.get(key);
      if (existing) {
        existing.records.push(r);
      } else {
        weekGroups.set(key, {
          key,
          empId: r.employeeId,
          weekPeriod: week,
          records: [r],
        });
      }
    });

    return Array.from(weekGroups.values()).map((grp) => {
      const emp = db.employees.find((e) => e.id === grp.empId);
      const presentDays = grp.records.filter(
        (r) => r.status === 'Present' || r.status === 'Late Arrival' || r.status === 'Early Departure'
      ).length;
      const absentDays = grp.records.filter((r) => r.status === 'Absent').length;
      const halfDays = grp.records.filter((r) => r.status === 'Half Day').length;
      const leaveDays = grp.records.filter((r) => r.status === 'Leave').length;
      const totalActive = grp.records.reduce((acc, r) => acc + (r.activeSeconds || 0), 0);
      const totalIdle = grp.records.reduce((acc, r) => acc + (r.idleSeconds || 0), 0);
      const totalTracked = grp.records.reduce((acc, r) => acc + (r.totalTrackedSeconds || 0), 0);
      const lateCount = grp.records.filter((r) => r.lateMinutes > 0 || r.status === 'Late Arrival').length;
      const avgDailyActive = presentDays > 0 ? Math.round(totalActive / presentDays) : 0;

      return {
        key: grp.key,
        weekPeriod: grp.weekPeriod,
        employeeName: emp ? emp.name : grp.empId,
        employeeCode: emp ? emp.employeeCode : '',
        presentDays,
        absentDays,
        halfDays,
        leaveDays,
        totalActive,
        totalIdle,
        totalTracked,
        avgDailyActive,
        lateCount,
        attendanceRate: Math.round((presentDays / Math.max(1, presentDays + absentDays)) * 100),
      };
    });
  }, [db.attendanceRecords, db.employees, empFilter, statusFilter]);

  // Requirement 4: Monthly Aspect Ledger (Aggregated by Month & Employee)
  const monthlyAspectRecords = useMemo(() => {
    const monthGroups = new Map<
      string,
      {
        key: string;
        empId: string;
        monthPeriod: string;
        records: AttendanceRecord[];
      }
    >();

    const matching = db.attendanceRecords.filter((r) => {
      if (empFilter !== 'ALL' && r.employeeId !== empFilter) return false;
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      return true;
    });

    matching.forEach((r) => {
      const month = getMonthLabel(r.date);
      const key = `${r.employeeId}_${month}`;
      const existing = monthGroups.get(key);
      if (existing) {
        existing.records.push(r);
      } else {
        monthGroups.set(key, {
          key,
          empId: r.employeeId,
          monthPeriod: month,
          records: [r],
        });
      }
    });

    return Array.from(monthGroups.values()).map((grp) => {
      const emp = db.employees.find((e) => e.id === grp.empId);
      const presentDays = grp.records.filter(
        (r) => r.status === 'Present' || r.status === 'Late Arrival' || r.status === 'Early Departure'
      ).length;
      const absentDays = grp.records.filter((r) => r.status === 'Absent').length;
      const halfDays = grp.records.filter((r) => r.status === 'Half Day').length;
      const leaveDays = grp.records.filter((r) => r.status === 'Leave').length;
      const totalActive = grp.records.reduce((acc, r) => acc + (r.activeSeconds || 0), 0);
      const totalIdle = grp.records.reduce((acc, r) => acc + (r.idleSeconds || 0), 0);
      const totalTracked = grp.records.reduce((acc, r) => acc + (r.totalTrackedSeconds || 0), 0);
      const lateCount = grp.records.filter((r) => r.lateMinutes > 0 || r.status === 'Late Arrival').length;
      const earlyCount = grp.records.filter((r) => r.earlyLeaveMinutes > 0 || r.status === 'Early Departure').length;
      const avgDailyActive = presentDays > 0 ? Math.round(totalActive / presentDays) : 0;

      return {
        key: grp.key,
        monthPeriod: grp.monthPeriod,
        employeeName: emp ? emp.name : grp.empId,
        employeeCode: emp ? emp.employeeCode : '',
        presentDays,
        absentDays,
        halfDays,
        leaveDays,
        totalActive,
        totalIdle,
        totalTracked,
        avgDailyActive,
        lateCount,
        earlyCount,
        attendanceRate: Math.round((presentDays / Math.max(1, presentDays + absentDays)) * 100),
      };
    });
  }, [db.attendanceRecords, db.employees, empFilter, statusFilter]);

  // Status summary counts
  const statusCounts = useMemo(() => {
    const counts: Record<AttendanceStatus, number> = {
      Present: 0,
      Absent: 0,
      'Late Arrival': 0,
      'Early Departure': 0,
      'Half Day': 0,
      Leave: 0,
      Holiday: 0,
      'Weekly Off': 0,
    };
    dailyFilteredRecords.forEach((r) => {
      counts[r.status] = (counts[r.status] || 0) + 1;
    });
    return counts;
  }, [dailyFilteredRecords]);

  const openCorrection = (rec: AttendanceRecord) => {
    setEditingAtt(rec);
    setNewStatus(rec.status);
    setLateMins(rec.lateMinutes);
    setEarlyMins(rec.earlyLeaveMinutes);
    setNote(rec.correctionNote || '');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAtt || !note.trim()) return;
    await onCorrectAttendance(editingAtt.id, {
      status: newStatus,
      lateMinutes: Math.max(0, Number(lateMins) || 0),
      earlyLeaveMinutes: Math.max(0, Number(earlyMins) || 0),
      correctionNote: note.trim(),
    });
    setEditingAtt(null);
  };

  const handleExportCsv = () => {
    if (viewMode === 'weekly') {
      if (weeklyAspectRecords.length === 0) return;
      exportSafeCsv(
        `weekly-attendance-aspect-${todayStr}.csv`,
        weeklyAspectRecords.map((w) => ({
          WeekPeriod: w.weekPeriod,
          EmployeeCode: w.employeeCode,
          EmployeeName: w.employeeName,
          DaysPresent: w.presentDays,
          DaysAbsent: w.absentDays,
          HalfDays: w.halfDays,
          LeaveDays: w.leaveDays,
          WeeklyActiveDuration: formatDurationHMS(w.totalActive),
          WeeklyIdleDuration: formatDurationHMS(w.totalIdle),
          TotalTrackedHours: formatHoursDecimal(w.totalTracked),
          DailyAvgActiveHours: formatHoursDecimal(w.avgDailyActive),
          LateArrivals: w.lateCount,
          AttendanceRate: `${w.attendanceRate}%`,
        }))
      );
      return;
    }

    if (viewMode === 'monthly') {
      if (monthlyAspectRecords.length === 0) return;
      exportSafeCsv(
        `monthly-attendance-aspect-${todayStr}.csv`,
        monthlyAspectRecords.map((m) => ({
          MonthPeriod: m.monthPeriod,
          EmployeeCode: m.employeeCode,
          EmployeeName: m.employeeName,
          DaysPresent: m.presentDays,
          DaysAbsent: m.absentDays,
          HalfDays: m.halfDays,
          LeaveDays: m.leaveDays,
          MonthlyActiveDuration: formatDurationHMS(m.totalActive),
          MonthlyIdleDuration: formatDurationHMS(m.totalIdle),
          TotalTrackedHours: formatHoursDecimal(m.totalTracked),
          DailyAvgActiveHours: formatHoursDecimal(m.avgDailyActive),
          LateArrivals: m.lateCount,
          EarlyDepartures: m.earlyCount,
          AttendanceRate: `${m.attendanceRate}%`,
        }))
      );
      return;
    }

    if (dailyFilteredRecords.length === 0) return;
    exportSafeCsv(
      `daily-attendance-${todayStr}.csv`,
      dailyFilteredRecords.map((r) => {
        const emp = db.employees.find((e) => e.id === r.employeeId);
        return {
          Date: r.date,
          EmployeeCode: emp ? emp.employeeCode : r.employeeId,
          EmployeeName: emp ? emp.name : 'Unknown',
          Status: r.status,
          FirstLogin: formatTimeShort(r.firstLoginAt, db?.organization.timezone),
          LastLogout: formatTimeShort(r.lastLogoutAt, db?.organization.timezone),
          ActiveHMS: formatDurationHMS(r.activeSeconds),
          IdleHMS: formatDurationHMS(r.idleSeconds),
          TotalTrackedHMS: formatDurationHMS(r.totalTrackedSeconds),
          LateMinutes: r.lateMinutes,
          EarlyLeaveMinutes: r.earlyLeaveMinutes,
          CorrectionNote: r.correctionNote || '',
        };
      })
    );
  };

  return (
    <div className="space-y-6">
      {notice && <p role="status" className="p-3 rounded bg-blue-50 text-blue-900 text-sm">{notice}</p>}
      {/* Top Filter and View Mode Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        {/* View Mode Tabs: Daily vs Weekly Aspect vs Monthly Aspect */}
        <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700">
          <button
            type="button"
            onClick={() => setViewMode('daily')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              viewMode === 'daily'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Daily Roster
          </button>
          <button
            type="button"
            onClick={() => setViewMode('weekly')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              viewMode === 'weekly'
                ? 'bg-white dark:bg-slate-900 text-[#0284C7] shadow-xs'
                : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Weekly Aspect
          </button>
          <button
            type="button"
            onClick={() => setViewMode('monthly')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              viewMode === 'monthly'
                ? 'bg-white dark:bg-slate-900 text-[#7C3AED] shadow-xs'
                : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Monthly Aspect
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Daily Date Navigation: Today, Yesterday, Date Picker & All History */}
          {viewMode === 'daily' && (
            <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-900/60 p-1 rounded-xl border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => {
                  setSelectedDate(todayStr);
                  setShowAllDates(false);
                }}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-extrabold transition-all cursor-pointer ${
                  !showAllDates && selectedDate === todayStr
                    ? 'bg-[#15437E] text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedDate(yesterdayStr);
                  setShowAllDates(false);
                }}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-extrabold transition-all cursor-pointer ${
                  !showAllDates && selectedDate === yesterdayStr
                    ? 'bg-[#15437E] text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Yesterday
              </button>
              <div className="flex items-center gap-1 pl-1 border-l border-slate-200 dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => {
                    const d = new Date(selectedDate);
                    d.setUTCDate(d.getUTCDate() - 1);
                    setSelectedDate(d.toISOString().slice(0, 10));
                    setShowAllDates(false);
                  }}
                  title="Previous Day"
                  className="p-1 rounded text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => {
                    if (e.target.value) {
                      setSelectedDate(e.target.value);
                      setShowAllDates(false);
                    }
                  }}
                  className="px-2 py-1 text-xs font-mono font-bold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white outline-none cursor-pointer"
                />
                <button
                  type="button"
                  onClick={() => {
                    const d = new Date(selectedDate);
                    d.setUTCDate(d.getUTCDate() + 1);
                    setSelectedDate(d.toISOString().slice(0, 10));
                    setShowAllDates(false);
                  }}
                  title="Next Day"
                  className="p-1 rounded text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => setShowAllDates((prev) => !prev)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-extrabold transition-all cursor-pointer ${
                  showAllDates
                    ? 'bg-[#7C3AED] text-white shadow-xs'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                All History
              </button>
            </div>
          )}

          <select
            value={empFilter}
            onChange={(e) => setEmpFilter(e.target.value)}
            className="px-3 py-2 text-xs font-semibold bg-slate-100 dark:bg-slate-800 rounded-lg text-slate-900 dark:text-white"
          >
            <option value="ALL">All Employees</option>
            {db.employees.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name} ({e.employeeCode})
              </option>
            ))}
          </select>

          {viewMode === 'daily' && (
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 text-xs font-semibold bg-slate-100 dark:bg-slate-800 rounded-lg text-slate-900 dark:text-white"
            >
              <option value="ALL">All Statuses</option>
              {ALL_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>
              Export {viewMode === 'weekly' ? 'Weekly' : viewMode === 'monthly' ? 'Monthly' : 'Daily'} CSV
            </span>
          </button>
        </div>
      </div>

      {/* Daily Mode: Status Summary Strip */}
      {viewMode === 'daily' && (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
          {ALL_STATUSES.map((st) => (
            <div
              key={st}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5"
            >
              <div className="text-[11px] text-slate-500">{st}</div>
              <div className={`text-xl font-mono font-bold mt-1 ${getAttendanceStatusColor(st)}`}>
                {statusCounts[st]}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Main Table: Render Daily / Weekly Aspect / Monthly Aspect */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-xs">
        {/* 1. Daily Roster Table */}
        {viewMode === 'daily' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">First Login</th>
                  <th className="py-3 px-4">Last Logout</th>
                  <th className="py-3 px-4 text-right">Total Tracked</th>
                  <th className="py-3 px-4 text-right">Active</th>
                  <th className="py-3 px-4 text-right">Late / Early</th>
                  <th className="py-3 px-4">Audit Note</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {dailyFilteredRecords.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-10 text-center text-slate-500">
                      No attendance records found for today.
                    </td>
                  </tr>
                ) : (
                  dailyFilteredRecords.map((rec) => {
                    const emp = db.employees.find((e) => e.id === rec.employeeId);
                    const closed = db.workSessions.find(w => w.date === rec.date && w.employeeId === rec.employeeId && w.systemLogoutAt);
                    return (
                      <tr key={rec.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4 font-mono font-semibold text-slate-900 dark:text-white">
                          {rec.date}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {emp ? emp.name : rec.employeeId}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500">
                            {emp ? emp.employeeCode : ''}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <span className={getAttendanceStatusColor(rec.status)}>
                            {rec.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-400">
                          {formatTimeShort(rec.firstLoginAt, db?.organization.timezone)}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-400">
                          {formatTimeShort(rec.lastLogoutAt, db?.organization.timezone)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                          {formatDurationHMS(rec.totalTrackedSeconds)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">
                          {formatDurationHMS(rec.activeSeconds)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-slate-600">
                          {rec.lateMinutes > 0 && (
                            <span className="text-amber-600">+{rec.lateMinutes}m late </span>
                          )}
                          {rec.earlyLeaveMinutes > 0 && (
                            <span className="text-orange-600">-{rec.earlyLeaveMinutes}m early</span>
                          )}
                          {rec.lateMinutes === 0 && rec.earlyLeaveMinutes === 0 && 'On time'}
                        </td>
                        <td className="py-3 px-4 text-slate-500 max-w-[180px] truncate">
                          {rec.correctionNote || '—'}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {onResumeShift && closed && rec.lastLogoutAt && !rec.correctedByAdminId && rec.date === todayStr && (
                              <button type="button" disabled={!!resuming || !!closed.resumeApprovedAt}
                                title="Approve one return. Tracking restarts at the next employee sign-in."
                                className="px-2 py-1 rounded bg-emerald-700 text-white text-xs font-bold disabled:opacity-60"
                                onClick={async () => {
                                  setResuming(rec.id);
                                  try {
                                    await onResumeShift(rec.id);
                                    setNotice((emp?.name || rec.employeeId) + ' can now sign in. Time resumes at sign-in.');
                                  } catch (err) {
                                    setNotice(err instanceof Error ? err.message : 'Could not resume shift.');
                                  } finally { setResuming(''); }
                                }}>
                                {closed.resumeApprovedAt ? 'Awaiting sign-in' : resuming === rec.id ? 'Approving…' : 'Resume Shift'}
                              </button>
                            )}
                            {onViewReportCard && emp && (
                              <button
                                type="button"
                                onClick={() => onViewReportCard(emp)}
                                title="View Day Report Card"
                                className="px-2 py-1 rounded bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/60 text-amber-900 dark:text-amber-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer hover:bg-amber-100 dark:hover:bg-amber-900/50 shadow-2xs"
                              >
                                <Award className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                                <span>Report Card</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openCorrection(rec)}
                              className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Edit2 className="w-3 h-3" /> Correct
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* 2. Requirement 4: Weekly Aspect Ledger Table */}
        {viewMode === 'weekly' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-sky-50/50 dark:bg-sky-950/20 text-[11px] font-bold text-sky-800 dark:text-sky-300">
                  <th className="py-3 px-4">Week Period</th>
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4 text-center">Days Present</th>
                  <th className="py-3 px-4 text-center">Absent / Leaves</th>
                  <th className="py-3 px-4 text-right">Weekly Active</th>
                  <th className="py-3 px-4 text-right">Weekly Idle</th>
                  <th className="py-3 px-4 text-right">Total Tracked (h)</th>
                  <th className="py-3 px-4 text-center">Late Arrivals</th>
                  <th className="py-3 px-4 text-right">Weekly Compliance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {weeklyAspectRecords.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-10 text-center text-slate-500">
                      No weekly attendance records found for this filter.
                    </td>
                  </tr>
                ) : (
                  weeklyAspectRecords.map((w) => (
                    <tr key={w.key} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-mono font-bold text-sky-800 dark:text-sky-300">
                        {w.weekPeriod}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {w.employeeName}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {w.employeeCode}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-center font-bold text-emerald-600">
                        {w.presentDays} days
                      </td>
                      <td className="py-3 px-4 text-center text-slate-500">
                        {w.absentDays} abs / {w.leaveDays} lve
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {formatDurationHMS(w.totalActive)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-amber-600 dark:text-amber-400 tabular-nums">
                        {formatDurationHMS(w.totalIdle)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                        {formatHoursDecimal(w.totalTracked)}h
                      </td>
                      <td className="py-3 px-4 text-center font-mono">
                        {w.lateCount > 0 ? (
                          <span className="text-rose-600 font-bold">+{w.lateCount}</span>
                        ) : (
                          <span className="text-emerald-600 font-bold">0</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                          {w.attendanceRate}%
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* 3. Requirement 4: Monthly Aspect Ledger Table */}
        {viewMode === 'monthly' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-purple-50/50 dark:bg-purple-950/20 text-[11px] font-bold text-purple-800 dark:text-purple-300">
                  <th className="py-3 px-4">Month Period</th>
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4 text-center">Days Present</th>
                  <th className="py-3 px-4 text-center">Absent / Half Days</th>
                  <th className="py-3 px-4 text-right">Monthly Active</th>
                  <th className="py-3 px-4 text-right">Monthly Idle</th>
                  <th className="py-3 px-4 text-right">Total Tracked (h)</th>
                  <th className="py-3 px-4 text-center">Late / Early</th>
                  <th className="py-3 px-4 text-right">Monthly Compliance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {monthlyAspectRecords.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-10 text-center text-slate-500">
                      No monthly attendance records found for this filter.
                    </td>
                  </tr>
                ) : (
                  monthlyAspectRecords.map((m) => (
                    <tr key={m.key} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-mono font-bold text-purple-800 dark:text-purple-300">
                        {m.monthPeriod}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {m.employeeName}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {m.employeeCode}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-center font-bold text-emerald-600">
                        {m.presentDays} days
                      </td>
                      <td className="py-3 px-4 text-center text-slate-500">
                        {m.absentDays} abs / {m.halfDays} half
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {formatDurationHMS(m.totalActive)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-amber-600 dark:text-amber-400 tabular-nums">
                        {formatDurationHMS(m.totalIdle)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                        {formatHoursDecimal(m.totalTracked)}h
                      </td>
                      <td className="py-3 px-4 text-center font-mono">
                        <span className="text-slate-600">
                          {m.lateCount} late / {m.earlyCount} early
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
                          {m.attendanceRate}%
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Correction Modal (Daily records) */}
      {editingAtt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Correct Attendance Record
              </h3>
              <button
                type="button"
                onClick={() => setEditingAtt(null)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-sm font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Status
                </label>
                <select
                  value={newStatus}
                  onChange={(e) => setNewStatus(e.target.value as AttendanceStatus)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                >
                  {ALL_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Late Minutes
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={lateMins}
                    onChange={(e) => setLateMins(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Early Leave Minutes
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={earlyMins}
                    onChange={(e) => setEarlyMins(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Correction Audit Note
                </label>
                <textarea
                  required
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Reason for attendance status adjustment..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingAtt(null)}
                  className="px-3.5 py-2 rounded-xl text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!note.trim()}
                  className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-bold cursor-pointer disabled:opacity-40"
                >
                  Save Correction
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
