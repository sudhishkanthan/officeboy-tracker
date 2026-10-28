import React, { useState, useMemo } from 'react';
import {
  FileText,
  Download,
  Filter,
  ShieldCheck,
  Table,
} from 'lucide-react';
import type { DatabaseState } from '../types';
import {
  formatDurationHMS,
  formatHoursDecimal,
  formatTimeShort,
  exportSafeCsv,
} from '../utils/formatters';

interface ReportsAnalyticsViewProps {
  db: DatabaseState;
  onLogReportExport: (reportType: string, filterSummary: string, rowCount: number) => Promise<void>;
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
    description: '7-day rolling attendance compliance across departments and teams.',
  },
  {
    id: 'monthly_attendance',
    title: '3. Monthly Attendance Report',
    description: '30-day attendance ledger for payroll and statutory sign-off.',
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
    description: 'Aggregated active hours, idle hours, and average productivity by team.',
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

export const ReportsAnalyticsView: React.FC<ReportsAnalyticsViewProps> = ({
  db,
  onLogReportExport,
}) => {
  const todayStr = new Date().toISOString().slice(0, 10);
  const monthAgoStr = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().slice(0, 10);
  }, []);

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

    if (
      selectedReport === 'daily_attendance' ||
      selectedReport === 'weekly_attendance' ||
      selectedReport === 'monthly_attendance' ||
      selectedReport === 'custom_range'
    ) {
      return db.attendanceRecords
        .filter((r) => {
          if (!matchingEmployeeIds.has(r.employeeId)) return false;
          if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
          if (selectedReport === 'daily_attendance') return r.date === todayStr;
          if (selectedReport === 'weekly_attendance') {
            const diff =
              (new Date(todayStr).getTime() - new Date(r.date).getTime()) / (1000 * 3600 * 24);
            return diff >= 0 && diff <= 7;
          }
          if (selectedReport === 'monthly_attendance') {
            const diff =
              (new Date(todayStr).getTime() - new Date(r.date).getTime()) / (1000 * 3600 * 24);
            return diff >= 0 && diff <= 31;
          }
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
            FirstLogin: formatTimeShort(r.firstLoginAt),
            LastLogout: formatTimeShort(r.lastLogoutAt),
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
          const pct = total > 0 ? Math.round((w.activeSeconds / total) * 100) : 0;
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
            FirstUsed: formatTimeShort(u.firstUsedAt),
            LastUsed: formatTimeShort(u.lastUsedAt),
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
            SystemLogin: formatTimeShort(t.systemLoginAt),
            SystemLogout: formatTimeShort(t.systemLogoutAt),
            FirstActivity: formatTimeShort(t.firstActivityAt),
            LastActivity: formatTimeShort(t.lastActivityAt),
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
        return {
          TeamName: team.name,
          TeamLead: team.leadName,
          MembersCount: teamEmpIds.size,
          ActiveHours: formatHoursDecimal(actSec),
          IdleHours: formatHoursDecimal(idlSec),
          BreakHours: formatHoursDecimal(brkSec),
          TeamProductivityPercent: tot > 0 ? `${Math.round((actSec / tot) * 100)}%` : '0%',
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
            FirstLogin: formatTimeShort(r.firstLoginAt),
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

  const columns = reportRows.length > 0 ? Object.keys(reportRows[0]) : [];

  return (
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

        <button
          type="button"
          onClick={handleExport}
          disabled={reportRows.length === 0}
          className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold flex items-center gap-2 disabled:opacity-40 cursor-pointer"
        >
          <Download className="w-4 h-4" />
          Export {reportRows.length} Filtered Rows (CSV)
        </button>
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
  );
};
