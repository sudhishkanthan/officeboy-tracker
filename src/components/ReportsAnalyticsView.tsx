import { productivityPercent } from '../utils/time-accounting';
import { businessDate, shiftDate } from '../utils/business-time';
import React, { useState, useMemo } from 'react';
import {
  FileText,
  Download,
  Filter,
  ShieldCheck,
  Table,
  CalendarCheck,
  BarChart3,
  FileSpreadsheet,
} from 'lucide-react';
import type { DatabaseState, AttendanceStatus } from '../types';
import {
  formatDurationHMS,
  formatHoursDecimal,
  formatTimeShort,
  exportSafeCsv,
} from '../utils/formatters';
import { exportMultiSheetExcel } from '../utils/excelExport';
import { AttendanceView } from './AttendanceView';

interface ReportsAnalyticsViewProps {
  db: DatabaseState;
  onLogReportExport: (reportType: string, filterSummary: string, rowCount: number) => Promise<void>;
  onCorrectAttendance?: (
    attendanceId: string,
    payload: {
      status: AttendanceStatus;
      lateMinutes: number;
      earlyLeaveMinutes: number;
      correctionNote: string;
    }
  ) => Promise<void>;
}

type ReportTypeKey =
  | 'daily_attendance'
  | 'weekly_attendance'
  | 'monthly_attendance'
  | 'employee_productivity'
  | 'active_vs_idle'
  | 'application_usage'
  | 'employee_timesheet'
  | 'team_productivity'
  | 'late_early'
  | 'custom_range';

const REPORT_TYPES: { id: ReportTypeKey; title: string; description: string }[] = [
  {
    id: 'daily_attendance',
    title: '1. Daily Attendance Report',
    description: 'Single-day check-in/out status, punctuality, and active durations.',
  },
  {
    id: 'weekly_attendance',
    title: '2. Weekly Attendance Report',
    description: 'Weekly aspect ledger: Consolidated working days, total weekly active hours, and punctuality by week.',
  },
  {
    id: 'monthly_attendance',
    title: '3. Monthly Attendance Report',
    description: 'Monthly aspect ledger: Complete monthly working days, total monthly active hours, and payroll compliance.',
  },
  {
    id: 'employee_productivity',
    title: '4. Employee Productivity Report',
    description: 'Individual active ratio, keyboard/mouse activity counts, and productive app share.',
  },
  {
    id: 'active_vs_idle',
    title: '5. Active vs. Idle Time Report',
    description: 'Side-by-side comparison of verified active hours, idle intervals, and breaks.',
  },
  {
    id: 'application_usage',
    title: '6. Application Usage Report',
    description: 'Software executables, category classifications, and duration percentages.',
  },
  {
    id: 'employee_timesheet',
    title: '7. Employee Timesheet Report',
    description: 'System login/logout vs. verified first/last activity and finalized daily hours.',
  },
  {
    id: 'team_productivity',
    title: '8. Team Productivity Comparison',
    description: 'Aggregated active hours, idle hours, and time-weighted productivity by team.',
  },
  {
    id: 'late_early',
    title: '9. Late Arrival & Early Departure Report',
    description: 'Exception report highlighting late arrivals beyond grace period and early exits.',
  },
  {
    id: 'custom_range',
    title: '10. Custom Date-Range Consolidated Report',
    description: 'Full multi-metric audit export across user-specified start and end dates.',
  },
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

export const ReportsAnalyticsView: React.FC<ReportsAnalyticsViewProps> = ({
  db,
  onLogReportExport,
  onCorrectAttendance,
}) => {
  const [reportsTab, setReportsTab] = useState<'roster' | 'analytics'>('roster');
  const todayStr = businessDate(Date.now(), db?.organization);
  const monthAgoStr = shiftDate(todayStr, -30);

  const [selectedReport, setSelectedReport] = useState<ReportTypeKey>('daily_attendance');
  const [empFilter, setEmpFilter] = useState<string>('ALL');
  const [deptFilter, setDeptFilter] = useState<string>('ALL');
  const [teamFilter, setTeamFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [startDate, setStartDate] = useState<string>(monthAgoStr);
  const [endDate, setEndDate] = useState<string>(todayStr);

  // Filter employees matching Employee, Department, and Team filters
  const matchingEmployeeIds = useMemo(() => {
    const ids = new Set<string>();
    db.employees.forEach((e) => {
      if (empFilter !== 'ALL' && e.id !== empFilter) return;
      if (deptFilter !== 'ALL' && e.departmentId !== deptFilter) return;
      if (teamFilter !== 'ALL' && e.teamId !== teamFilter) return;
      ids.add(e.id);
    });
    return ids;
  }, [db.employees, empFilter, deptFilter, teamFilter]);

  // Dynamically build rows for the currently selected report type
  const reportRows = useMemo((): Record<string, string | number>[] => {
    const getEmpMeta = (empId: string) => {
      const emp = db.employees.find((e) => e.id === empId);
      const dept = emp ? db.departments.find((d) => d.id === emp.departmentId) : null;
      const team = emp ? db.teams.find((t) => t.id === emp.teamId) : null;
      return {
        code: emp ? emp.employeeCode : empId,
        name: emp ? emp.name : 'Unknown',
        dept: dept ? dept.name : 'Unassigned',
        team: team ? team.name : 'Unassigned',
      };
    };

    // Requirement 4: Weekly Attendance Report (Total aspect view of Week, not daily rows)
    if (selectedReport === 'weekly_attendance') {
      const weekGroups = new Map<
        string,
        {
          empId: string;
          weekPeriod: string;
          records: typeof db.attendanceRecords;
        }
      >();

      const filtered = db.attendanceRecords.filter((r) => {
        if (!matchingEmployeeIds.has(r.employeeId)) return false;
        if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
        const diff = (new Date(todayStr).getTime() - new Date(r.date).getTime()) / (1000 * 3600 * 24);
        return diff >= 0 && diff <= 35; // Last 5 weeks
      });

      filtered.forEach((r) => {
        const week = getWeekRangeLabel(r.date);
        const key = `${r.employeeId}_${week}`;
        const existing = weekGroups.get(key);
        if (existing) {
          existing.records.push(r);
        } else {
          weekGroups.set(key, {
            empId: r.employeeId,
            weekPeriod: week,
            records: [r],
          });
        }
      });

      return Array.from(weekGroups.values()).map((grp) => {
        const meta = getEmpMeta(grp.empId);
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
          WeekPeriod: grp.weekPeriod,
          EmployeeCode: meta.code,
          EmployeeName: meta.name,
          Department: meta.dept,
          Team: meta.team,
          DaysPresent: presentDays,
          DaysAbsent: absentDays,
          HalfDays: halfDays,
          LeaveDays: leaveDays,
          WeeklyActiveDuration: formatDurationHMS(totalActive),
          WeeklyIdleDuration: formatDurationHMS(totalIdle),
          TotalTrackedHours: formatHoursDecimal(totalTracked),
          DailyAvgActiveHours: formatHoursDecimal(avgDailyActive),
          LateArrivals: lateCount,
          WeeklyAttendanceRate: `${Math.round(
            (presentDays / Math.max(1, presentDays + absentDays)) * 100
          )}%`,
        };
      });
    }

    // Requirement 4: Monthly Attendance Report (Total aspect view of Month, not daily rows)
    if (selectedReport === 'monthly_attendance') {
      const monthGroups = new Map<
        string,
        {
          empId: string;
          monthPeriod: string;
          records: typeof db.attendanceRecords;
        }
      >();

      const filtered = db.attendanceRecords.filter((r) => {
        if (!matchingEmployeeIds.has(r.employeeId)) return false;
        if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
        const diff = (new Date(todayStr).getTime() - new Date(r.date).getTime()) / (1000 * 3600 * 24);
        return diff >= 0 && diff <= 90; // Last 3 months
      });

      filtered.forEach((r) => {
        const month = getMonthLabel(r.date);
        const key = `${r.employeeId}_${month}`;
        const existing = monthGroups.get(key);
        if (existing) {
          existing.records.push(r);
        } else {
          monthGroups.set(key, {
            empId: r.employeeId,
            monthPeriod: month,
            records: [r],
          });
        }
      });

      return Array.from(monthGroups.values()).map((grp) => {
        const meta = getEmpMeta(grp.empId);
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
          MonthPeriod: grp.monthPeriod,
          EmployeeCode: meta.code,
          EmployeeName: meta.name,
          Department: meta.dept,
          Team: meta.team,
          DaysPresent: presentDays,
          DaysAbsent: absentDays,
          HalfDays: halfDays,
          LeaveDays: leaveDays,
          MonthlyActiveDuration: formatDurationHMS(totalActive),
          MonthlyIdleDuration: formatDurationHMS(totalIdle),
          TotalTrackedHours: formatHoursDecimal(totalTracked),
          DailyAvgActiveHours: formatHoursDecimal(avgDailyActive),
          TotalLateArrivals: lateCount,
          TotalEarlyExits: earlyCount,
          MonthlyAttendanceRate: `${Math.round(
            (presentDays / Math.max(1, presentDays + absentDays)) * 100
          )}%`,
        };
      });
    }

    if (
      selectedReport === 'daily_attendance' ||
      selectedReport === 'custom_range'
    ) {
      return db.attendanceRecords
        .filter((r) => {
          if (!matchingEmployeeIds.has(r.employeeId)) return false;
          if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
          if (selectedReport === 'daily_attendance') return r.date === todayStr;
          return r.date >= startDate && r.date <= endDate;
        })
        .map((r) => {
          const meta = getEmpMeta(r.employeeId);
          return {
            Date: r.date,
            EmployeeCode: meta.code,
            EmployeeName: meta.name,
            Department: meta.dept,
            Team: meta.team,
            AttendanceStatus: r.status,
            FirstLogin: formatTimeShort(r.firstLoginAt, db?.organization.timezone),
            LastLogout: formatTimeShort(r.lastLogoutAt, db?.organization.timezone),
            ActiveDuration: formatDurationHMS(r.activeSeconds),
            IdleDuration: formatDurationHMS(r.idleSeconds),
            TotalTrackedHours: formatHoursDecimal(r.totalTrackedSeconds),
            LateMinutes: r.lateMinutes,
            DataProvenance: r.isDemoRecord ? 'DEMO' : 'ACTUAL',
          };
        });
    }

    if (selectedReport === 'employee_productivity' || selectedReport === 'active_vs_idle') {
      return db.workSessions
        .filter(
          (w) =>
            matchingEmployeeIds.has(w.employeeId) &&
            w.date >= startDate &&
            w.date <= endDate
        )
        .map((w) => {
          const meta = getEmpMeta(w.employeeId);
          const total = w.activeSeconds + w.idleSeconds;
          const pct = productivityPercent(w.productiveSeconds ?? 0, total);
          return {
            Date: w.date,
            EmployeeCode: meta.code,
            EmployeeName: meta.name,
            Department: meta.dept,
            ActiveHMS: formatDurationHMS(w.activeSeconds),
            IdleHMS: formatDurationHMS(w.idleSeconds),
            BreakHMS: formatDurationHMS(w.breakSeconds),
            TotalTrackedHMS: formatDurationHMS(total),
            ProductivityPercent: `${pct}%`,
            KeyboardEvents: w.keyboardEventsCount,
            MouseEvents: w.mouseEventsCount,
          };
        });
    }

    if (selectedReport === 'application_usage') {
      return db.applicationUsages
        .filter(
          (u) =>
            matchingEmployeeIds.has(u.employeeId) &&
            u.date >= startDate &&
            u.date <= endDate
        )
        .map((u) => {
          const meta = getEmpMeta(u.employeeId);
          return {
            Date: u.date,
            EmployeeCode: meta.code,
            EmployeeName: meta.name,
            Application: u.applicationName,
            Executable: u.executableName,
            Category: u.categoryName,
            Classification: u.productivity,
            DurationHMS: formatDurationHMS(u.durationSeconds),
            DurationHours: formatHoursDecimal(u.durationSeconds),
            FirstUsed: formatTimeShort(u.firstUsedAt, db?.organization.timezone),
            LastUsed: formatTimeShort(u.lastUsedAt, db?.organization.timezone),
          };
        });
    }

    if (selectedReport === 'employee_timesheet') {
      return db.timesheets
        .filter(
          (t) =>
            matchingEmployeeIds.has(t.employeeId) &&
            t.date >= startDate &&
            t.date <= endDate
        )
        .map((t) => {
          const meta = getEmpMeta(t.employeeId);
          return {
            Date: t.date,
            EmployeeCode: meta.code,
            EmployeeName: meta.name,
            SystemLogin: formatTimeShort(t.systemLoginAt, db?.organization.timezone),
            SystemLogout: formatTimeShort(t.systemLogoutAt, db?.organization.timezone),
            FirstActivity: formatTimeShort(t.firstActivityAt, db?.organization.timezone),
            LastActivity: formatTimeShort(t.lastActivityAt, db?.organization.timezone),
            Sessions: t.sessionCount,
            TotalTrackedHMS: formatDurationHMS(t.totalTrackedSeconds),
            ActiveHMS: formatDurationHMS(t.activeSeconds),
            IdleHMS: formatDurationHMS(t.idleSeconds),
            BreakHMS: formatDurationHMS(t.breakSeconds),
            Attendance: t.attendanceStatus,
            Status: t.calculationStatus,
          };
        });
    }

    if (selectedReport === 'team_productivity') {
      return db.teams.map((team) => {
        const teamEmpIds = new Set(
          db.employees.filter((e) => e.teamId === team.id).map((e) => e.id)
        );
        const sessions = db.workSessions.filter(
          (s) => teamEmpIds.has(s.employeeId) && s.date >= startDate && s.date <= endDate
        );
        const actSec = sessions.reduce((sum, s) => sum + s.activeSeconds, 0);
        const idlSec = sessions.reduce((sum, s) => sum + s.idleSeconds, 0);
        const brkSec = sessions.reduce((sum, s) => sum + s.breakSeconds, 0);
        const tot = actSec + idlSec;
        const productive = sessions.reduce((sum, s) => sum + (s.productiveSeconds ?? 0), 0);
        return {
          TeamName: team.name,
          TeamLead: team.leadName,
          MembersCount: teamEmpIds.size,
          ActiveHours: formatHoursDecimal(actSec),
          IdleHours: formatHoursDecimal(idlSec),
          BreakHours: formatHoursDecimal(brkSec),
          TeamProductivityPercent: productivityPercent(productive, tot) + '%',
        };
      });
    }

    if (selectedReport === 'late_early') {
      return db.attendanceRecords
        .filter(
          (r) =>
            matchingEmployeeIds.has(r.employeeId) &&
            r.date >= startDate &&
            r.date <= endDate &&
            (r.lateMinutes > 0 ||
              r.earlyLeaveMinutes > 0 ||
              r.status === 'Late Arrival' ||
              r.status === 'Early Departure')
        )
        .map((r) => {
          const meta = getEmpMeta(r.employeeId);
          return {
            Date: r.date,
            EmployeeCode: meta.code,
            EmployeeName: meta.name,
            Department: meta.dept,
            Status: r.status,
            FirstLogin: formatTimeShort(r.firstLoginAt, db?.organization.timezone),
            ConfiguredShiftStart: db.organization.workStartTime,
            LateArrivalMinutes: r.lateMinutes,
            EarlyDepartureMinutes: r.earlyLeaveMinutes,
            AuditNote: r.correctionNote || '',
          };
        });
    }

    return [];
  }, [
    selectedReport,
    db,
    matchingEmployeeIds,
    statusFilter,
    todayStr,
    startDate,
    endDate,
  ]);

  const currentReportMeta =
    REPORT_TYPES.find((r) => r.id === selectedReport) || REPORT_TYPES[0];

  const handleExport = async () => {
    if (reportRows.length === 0) return;
    if (selectedReport === 'weekly_attendance' || selectedReport === 'monthly_attendance') {
      // CSV format cannot have multiple sheets/tabs. Automatically route to multi-sheet Excel workbook
      // so each employee has their own dedicated sheet tab!
      await handleExportExcel();
      return;
    }
    exportSafeCsv(
      `obt-${selectedReport}-${todayStr}.csv`,
      reportRows,
      db.organization.csvDelimiter,
      db.organization.csvPreventFormulaInjection
    );
    await onLogReportExport(
      currentReportMeta.title,
      `Dept=${deptFilter}, Team=${teamFilter}, Emp=${empFilter}, Range=${startDate}..${endDate}`,
      reportRows.length
    );
  };

  const handleExportExcel = async () => {
    if (reportRows.length === 0) return;

    if (selectedReport === 'weekly_attendance' || selectedReport === 'monthly_attendance') {
      // 1. Sheet 1: All Employees Summary (consolidated weekly/monthly overview)
      const sheets = [
        {
          name: 'All Employees Summary',
          rows: reportRows,
        },
      ];

      // 2. Sheets 2..N: Dedicated sheet allocated for each particular employee
      const targetEmployees = db.employees.filter((emp) => matchingEmployeeIds.has(emp.id));

      targetEmployees.forEach((emp) => {
        const empRecords = db.attendanceRecords
          .filter((r) => r.employeeId === emp.id)
          .filter((r) => {
            if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
            const diff = (new Date(todayStr).getTime() - new Date(r.date).getTime()) / (1000 * 3600 * 24);
            return selectedReport === 'weekly_attendance' ? diff >= 0 && diff <= 35 : diff >= 0 && diff <= 90;
          })
          .sort((a, b) => a.date.localeCompare(b.date));

        if (empRecords.length > 0) {
          const detailRows = empRecords.map((r) => {
            const dateObj = new Date(r.date + 'T12:00:00');
            const dayName = isNaN(dateObj.getTime())
              ? '—'
              : dateObj.toLocaleDateString('en-US', { weekday: 'long' });
            const periodLabel =
              selectedReport === 'weekly_attendance'
                ? getWeekRangeLabel(r.date)
                : getMonthLabel(r.date);

            return {
              Date: r.date,
              Day: dayName,
              Period: periodLabel,
              EmployeeName: emp.name,
              EmployeeCode: emp.employeeCode,
              AttendanceStatus: String(r.status),
              ShiftPunchIn: r.firstLoginAt ? formatTimeShort(r.firstLoginAt, db?.organization.timezone) : '—',
              ShiftPunchOut: r.lastLogoutAt ? formatTimeShort(r.lastLogoutAt, db?.organization.timezone) : '—',
              ActiveDuration: formatDurationHMS(r.activeSeconds || 0),
              IdleDuration: formatDurationHMS(r.idleSeconds || 0),
              BreakDuration: formatDurationHMS(r.breakSeconds || 0),
              TotalTrackedHours: formatHoursDecimal(r.totalTrackedSeconds || 0),
              Punctuality: r.lateMinutes > 0 ? `Late Arrival (${r.lateMinutes}m)` : 'On Time',
              Compliance: r.firstLoginAt && r.lastLogoutAt ? 'Full Shift Logged' : 'Incomplete Shift',
            };
          });

          // Summary row for this particular employee
          const presentDays = empRecords.filter(
            (r) => r.status === 'Present' || r.status === 'Late Arrival' || r.status === 'Early Departure'
          ).length;
          const absentDays = empRecords.filter((r) => r.status === 'Absent').length;
          const halfDays = empRecords.filter((r) => r.status === 'Half Day').length;
          const leaveDays = empRecords.filter((r) => r.status === 'Leave').length;
          const totalActive = empRecords.reduce((acc, r) => acc + (r.activeSeconds || 0), 0);
          const totalIdle = empRecords.reduce((acc, r) => acc + (r.idleSeconds || 0), 0);
          const totalBreak = empRecords.reduce((acc, r) => acc + (r.breakSeconds || 0), 0);
          const totalTracked = empRecords.reduce((acc, r) => acc + (r.totalTrackedSeconds || 0), 0);
          const lateCount = empRecords.filter((r) => r.lateMinutes > 0 || r.status === 'Late Arrival').length;
          const avgDailyActive = presentDays > 0 ? Math.round(totalActive / presentDays) : 0;
          const attendanceRate = `${Math.round(
            (presentDays / Math.max(1, presentDays + absentDays)) * 100
          )}%`;

          detailRows.push({
            Date: 'TOTAL / SUMMARY',
            Day: '—',
            Period: selectedReport === 'weekly_attendance' ? 'Weekly Consolidated' : 'Monthly Consolidated',
            EmployeeName: emp.name,
            EmployeeCode: emp.employeeCode,
            AttendanceStatus: `${presentDays} Present, ${absentDays} Absent, ${halfDays} HalfDay, ${leaveDays} Leave`,
            ShiftPunchIn: '—',
            ShiftPunchOut: '—',
            ActiveDuration: formatDurationHMS(totalActive),
            IdleDuration: formatDurationHMS(totalIdle),
            BreakDuration: formatDurationHMS(totalBreak),
            TotalTrackedHours: formatHoursDecimal(totalTracked),
            Punctuality: `${lateCount} Late Arrivals (Avg Active: ${formatHoursDecimal(avgDailyActive)}h/day)`,
            Compliance: `Attendance Rate: ${attendanceRate}`,
          });

          sheets.push({
            name: `${emp.name} (${emp.employeeCode})`,
            rows: detailRows,
          });
        } else {
          // Employee with no records in period still gets their dedicated sheet
          sheets.push({
            name: `${emp.name} (${emp.employeeCode})`,
            rows: [
              {
                Date: '—',
                Day: '—',
                Period: selectedReport === 'weekly_attendance' ? 'Weekly Consolidated' : 'Monthly Consolidated',
                EmployeeName: emp.name,
                EmployeeCode: emp.employeeCode,
                AttendanceStatus: 'No Attendance Recorded',
                ShiftPunchIn: '—',
                ShiftPunchOut: '—',
                ActiveDuration: '00:00:00',
                IdleDuration: '00:00:00',
                BreakDuration: '00:00:00',
                TotalTrackedHours: '0.00',
                Punctuality: 'No Records',
                Compliance: 'No Records',
              },
            ],
          });
        }
      });

      exportMultiSheetExcel(`obt-${selectedReport}-${todayStr}.xlsx`, sheets);
    } else {
      exportMultiSheetExcel(`obt-${selectedReport}-${todayStr}.xlsx`, [
        {
          name: currentReportMeta.title.slice(0, 31),
          rows: reportRows,
        },
      ]);
    }

    await onLogReportExport(
      `${currentReportMeta.title} (Multi-Sheet Excel Workbook)`,
      `Dept=${deptFilter}, Team=${teamFilter}, Emp=${empFilter}, Range=${startDate}..${endDate}`,
      reportRows.length
    );
  };

  const columns = reportRows.length > 0 ? Object.keys(reportRows[0]) : [];

  return (
    <div className="space-y-6">
      {/* Top Sub-Navigation Tabs: Shift Roster & Attendance vs Analytical Reports */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#15437E]/10 text-[#15437E] dark:text-blue-300 flex items-center justify-center font-bold">
            <BarChart3 className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <span>Reports & Shift Roster Center</span>
            </h1>
            <p className="text-xs text-slate-500">
              Manage employee shift rosters & daily attendance, or generate comprehensive enterprise CSV audit exports.
            </p>
          </div>
        </div>

        {/* Sub-View Tabs */}
        <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700 select-none gap-1">
          <button
            type="button"
            onClick={() => setReportsTab('roster')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
              reportsTab === 'roster'
                ? 'bg-white dark:bg-slate-900 text-[#15437E] dark:text-blue-400 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <CalendarCheck className="w-4 h-4 text-[#15437E] dark:text-blue-400" />
            <span>Shift Roster & Attendance</span>
          </button>

          <button
            type="button"
            onClick={() => setReportsTab('analytics')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
              reportsTab === 'analytics'
                ? 'bg-white dark:bg-slate-900 text-[#15437E] dark:text-blue-400 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <FileText className="w-4 h-4 text-emerald-600" />
            <span>Analytical Reports & Exports</span>
          </button>
        </div>
      </div>

      {/* Sub-View 1: Shift Roster & Attendance View */}
      {reportsTab === 'roster' && (
        <AttendanceView
          db={db}
          onCorrectAttendance={onCorrectAttendance || (async () => {})}
        />
      )}

      {/* Sub-View 2: Analytical Reports Generator & CSV Exporter */}
      {reportsTab === 'analytics' && (
        <div className="space-y-5">
          {/* Report Type Selector Grid */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Enterprise Report Center & CSV Export Engine
            </h2>
            <p className="text-xs text-slate-500">
              Select a report template below, apply organization filters, and export formula-injection-protected CSV files
            </p>
          </div>
          <div className="flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400 font-semibold">
            <ShieldCheck className="w-4 h-4" />
            <span>CSV Formula Injection Protection Enabled</span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          {REPORT_TYPES.map((rep) => {
            const active = selectedReport === rep.id;
            return (
              <button
                key={rep.id}
                type="button"
                onClick={() => setSelectedReport(rep.id)}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                  active
                    ? 'border-slate-900 dark:border-white bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                }`}
              >
                <div className="text-xs font-bold leading-snug">{rep.title}</div>
                <p
                  className={`text-[11px] mt-1 line-clamp-2 ${
                    active ? 'text-slate-300 dark:text-slate-600' : 'text-slate-500'
                  }`}
                >
                  {rep.description}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Filters & Export Trigger */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="px-3 py-2 bg-slate-100 dark:bg-slate-800 rounded-lg text-slate-900 dark:text-white"
          >
            <option value="ALL">All Departments</option>
            {db.departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>

          <select
            value={teamFilter}
            onChange={(e) => setTeamFilter(e.target.value)}
            className="px-3 py-2 bg-slate-100 dark:bg-slate-800 rounded-lg text-slate-900 dark:text-white"
          >
            <option value="ALL">All Teams</option>
            {db.teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>

          <select
            value={empFilter}
            onChange={(e) => setEmpFilter(e.target.value)}
            className="px-3 py-2 bg-slate-100 dark:bg-slate-800 rounded-lg text-slate-900 dark:text-white"
          >
            <option value="ALL">All Employees</option>
            {db.employees.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 bg-slate-100 dark:bg-slate-800 rounded-lg text-slate-900 dark:text-white"
          >
            <option value="ALL">All Attendance Statuses</option>
            <option value="Present">Present</option>
            <option value="Late Arrival">Late Arrival</option>
            <option value="Absent">Absent</option>
            <option value="Leave">Leave</option>
          </select>

          <div className="flex items-center gap-1.5 font-mono">
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="px-2.5 py-1.5 bg-slate-100 dark:bg-slate-800 rounded-lg"
            />
            <span>to</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="px-2.5 py-1.5 bg-slate-100 dark:bg-slate-800 rounded-lg"
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={reportRows.length === 0}
            title="Export Multi-Sheet Excel Workbook with a dedicated sheet allocated per employee"
            className="px-4 py-2 rounded-lg bg-[#FACC15] hover:bg-[#EAB308] text-[#0F294A] text-xs font-black flex items-center gap-2 shadow-xs disabled:opacity-40 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 text-[#0F294A]" />
            <span>
              {selectedReport === 'weekly_attendance' || selectedReport === 'monthly_attendance'
                ? 'Export Employee-Wise Sheets (.xlsx)'
                : 'Export Multi-Sheet Excel (.xlsx)'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleExport}
            disabled={reportRows.length === 0}
            title={
              selectedReport === 'weekly_attendance' || selectedReport === 'monthly_attendance'
                ? 'Exports multi-sheet workbook with dedicated sheet per employee'
                : 'Export current preview table to CSV'
            }
            className="px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Live Preview Table of Filtered Report */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            {currentReportMeta.title} — Preview ({reportRows.length} records)
          </h3>
        </div>

        {reportRows.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500">
            No records match the current report criteria and filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 text-[11px] font-semibold text-slate-500">
                  {columns.map((col) => (
                    <th key={col} className="py-2.5 px-3 whitespace-nowrap">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {reportRows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    {columns.map((col) => (
                      <td
                        key={col}
                        className="py-2.5 px-3 font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap"
                      >
                        {String(row[col] ?? '')}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )}
</div>
  );
};
