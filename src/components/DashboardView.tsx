import { dailyPresence, productivityPercent } from '../utils/time-accounting';
import { businessDate, shiftDate, localParts } from '../utils/business-time';
import React, { useState, useMemo } from 'react';
import {
  Users,
  Activity,
  Monitor,
  UserPlus,
  Calendar,
  TrendingUp,
  Download,
  ArrowUpRight,
  Network,
  Clock,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  Award,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Cell,
} from 'recharts';
import type { DatabaseState, DateRangePreset, Employee } from '../types';
import {
  formatDuration,
  formatDurationHMS,
  formatTimeShort,
  formatRelativeSync,
  getInitials,
  getActivityStatusColor,
  exportSafeCsv,
} from '../utils/formatters';

interface DashboardViewProps {
  db: DatabaseState;
  adminName: string;
  searchQuery: string;
  onSelectEmployeeDetail: (employee: Employee) => void;
  onNavigateToEnrollment?: () => void;
  onNavigateToLan?: () => void;
  onNavigateToAttendance: () => void;
  onNavigateToTimesheets?: () => void;
  onNavigateToTeam: () => void;
  onViewReportCard?: (employee: Employee) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  db,
  adminName,
  searchQuery,
  onSelectEmployeeDetail,
  onNavigateToEnrollment,
  onNavigateToLan,
  onNavigateToAttendance,
  onNavigateToTimesheets,
  onNavigateToTeam,
  onViewReportCard,
}) => {
  const [datePreset, setDatePreset] = useState<DateRangePreset>('today');
  const [flowChartType, setFlowChartType] = useState<'BAR' | 'LINE' | 'AREA'>('BAR');
  const [hubTab, setHubTab] = useState<'TELEMETRY' | 'AUDIT'>('TELEMETRY');
  const [hubIndex, setHubIndex] = useState(0);

  const todayStr = businessDate(Date.now(), db?.organization);
  const yesterdayStr = shiftDate(todayStr, -1);

  const isDateInSelectedRange = (dateStr: string): boolean => {
    if (datePreset === 'today') return dateStr === todayStr;
    if (datePreset === 'yesterday') return dateStr === yesterdayStr;
    if (datePreset === 'week') {
      const diffDays =
        (new Date(todayStr).getTime() - new Date(dateStr).getTime()) / (1000 * 3600 * 24);
      return diffDays >= 0 && diffDays <= 7;
    }
    const diffDays =
      (new Date(todayStr).getTime() - new Date(dateStr).getTime()) / (1000 * 3600 * 24);
    return diffDays >= 0 && diffDays <= 30;
  };

  const activeEmployees = db.employees.filter((e) => e.employmentStatus === 'Active');
  const filteredSessions = db.workSessions.filter((w) => isDateInSelectedRange(w.date));
  const filteredAttendance = db.attendanceRecords.filter((a) => isDateInSelectedRange(a.date));

  // Core Employee Monitoring KPIs
  const totalEmployeesCount = activeEmployees.length;
  const { present: presentTodayCount, absent: absentTodayCount, unmarked } = dailyPresence(db, todayStr);

  const currentlyActiveCount = activeEmployees.filter((e) => e.currentStatus === 'Active').length;
  const currentlyIdleCount = activeEmployees.filter((e) => e.currentStatus === 'Idle').length;
  const onBreakCount = activeEmployees.filter((e) => e.currentStatus === 'On Break').length;

  const totalProductiveSeconds = filteredSessions.reduce((sum, s) => sum + (s.productiveSeconds ?? 0), 0);

  const totalActiveSeconds = filteredSessions.reduce((sum, s) => sum + s.activeSeconds, 0);
  const totalIdleSeconds = filteredSessions.reduce((sum, s) => sum + s.idleSeconds, 0);
  const totalTrackedSeconds = totalActiveSeconds + totalIdleSeconds;

  const averageProductivityPct = productivityPercent(totalProductiveSeconds, totalTrackedSeconds);

  const onlineDevicesCount = db.devices.filter((d) => d.isOnline && d.isAuthorized).length;

  // Dynamic Greeting based on time of day
  const greetingTime = useMemo(() => {
    const hr = Math.floor(localParts(Date.now(), db.organization).minutes / 60);
    if (hr < 12) return 'Good Morning';
    if (hr < 17) return 'Good Afternoon';
    return 'Good Evening';
  }, []);

  // Left Chart: Workforce Status Breakdown (Matches reference "PIPELINE STATUS BREAKDOWN" visual style)
  const statusBreakdownData = useMemo(() => {
    const offlineCount = Math.max(
      0,
      totalEmployeesCount - (currentlyActiveCount + currentlyIdleCount + onBreakCount)
    );
    return [
      { stage: 'Idle', count: currentlyIdleCount },
      { stage: 'Active', count: currentlyActiveCount },
      { stage: 'On Break', count: onBreakCount },
      { stage: 'Offline', count: offlineCount },
    ];
  }, [totalEmployeesCount, currentlyActiveCount, currentlyIdleCount, onBreakCount]);

  // Right Chart: Productivity & Active Hours Flow (Supports BAR | LINE | AREA switcher)
  const productivityFlowData = useMemo(() => {
    const byDate = new Map<string, { activeHrs: number; idleHrs: number }>();
    filteredSessions.forEach((s) => {
      const cur = byDate.get(s.date) || { activeHrs: 0, idleHrs: 0 };
      cur.activeHrs = Number((cur.activeHrs + s.activeSeconds / 3600).toFixed(2));
      cur.idleHrs = Number((cur.idleHrs + s.idleSeconds / 3600).toFixed(2));
      byDate.set(s.date, cur);
    });
    const dates = Array.from(byDate.keys()).sort();
    if (dates.length === 0) {
      return [
        { label: '09:30', ActiveHours: 0, IdleHours: 0 },
        { label: '12:00', ActiveHours: 0, IdleHours: 0 },
        { label: '15:00', ActiveHours: 0, IdleHours: 0 },
        { label: '18:30', ActiveHours: 0, IdleHours: 0 },
      ];
    }
    return dates.map((d) => ({
      label: d.slice(5),
      ActiveHours: byDate.get(d)!.activeHrs,
      IdleHours: byDate.get(d)!.idleHrs,
    }));
  }, [filteredSessions]);

  // Telemetry & Policy Hub slides (Matches reference right-middle card layout)
  const telemetrySlides = useMemo(
    () => [
      {
        tag: 'WORKFORCE PRODUCTIVITY',
        date: todayStr,
        title: `PRODUCTIVE TIME: ${formatDuration(totalProductiveSeconds).toUpperCase()} (${averageProductivityPct}% AVG SCORE)`,
        summary: `Active time: ${formatDuration(totalActiveSeconds)} · Idle time: ${formatDuration(
          totalIdleSeconds
        )} · Absent: ${absentTodayCount} · Unmarked: ${unmarked} · Idle threshold: ${Math.round(
          db.organization.idleThresholdSeconds / 60
        )} mins.`,
      },
      {
        tag: 'WINDOWS AGENT TELEMETRY',
        date: todayStr,
        title: `${onlineDevicesCount} OF ${db.devices.length} REGISTERED WINDOWS COMPUTERS ONLINE`,
        summary: `Direct self-hosted HTTPS/WSS connection active. Screen monitoring requires explicit administrator authorization and desktop notification.`,
      },
      {
        tag: 'ATTENDANCE & SHIFT COMPLIANCE',
        date: todayStr,
        title: `STANDARD SHIFT ${db.organization.workStartTime} TO ${db.organization.workEndTime} (${db.organization.gracePeriodMinutes}M GRACE)`,
        summary: `Present today: ${presentTodayCount}/${totalEmployeesCount} · On Break: ${onBreakCount} · Currently Idle: ${currentlyIdleCount}.`,
      },
    ],
    [
      todayStr,
      totalProductiveSeconds,
      averageProductivityPct,
      totalActiveSeconds,
      totalIdleSeconds,
      absentTodayCount,
      unmarked,
      db.organization,
      onlineDevicesCount,
      db.devices.length,
      presentTodayCount,
      totalEmployeesCount,
      onBreakCount,
      currentlyIdleCount,
    ]
  );

  const currentSlide = telemetrySlides[hubIndex % telemetrySlides.length];

  const todaySessions = useMemo(() => {
    const index = new Map<string, (typeof db.workSessions)[number]>();
    for (const row of db.workSessions) {
      if (row.date === todayStr && !index.has(row.employeeId)) index.set(row.employeeId, row);
    }
    return index;
  }, [db.workSessions, todayStr]);

  const latestApps = useMemo(() => {
    const index = new Map<string, (typeof db.applicationUsages)[number]>();
    for (const row of db.applicationUsages) {
      if (row.date !== todayStr) continue;
      const last = index.get(row.employeeId);
      if (!last || Date.parse(row.lastUsedAt) > Date.parse(last.lastUsedAt)) index.set(row.employeeId, row);
    }
    return index;
  }, [db.applicationUsages, todayStr]);

  // Live Employee Activity Table rows
  const liveTableRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return db.employees
      .filter((emp) =>
        q
          ? emp.name.toLowerCase().includes(q) ||
          emp.employeeCode.toLowerCase().includes(q) ||
          emp.designation.toLowerCase().includes(q)
          : true
      )
      .map((emp) => {
        const todaySession = todaySessions.get(emp.id);
        const latestApp = latestApps.get(emp.id);

        const activeSec = todaySession ? todaySession.activeSeconds : 0;
        const idleSec = todaySession ? todaySession.idleSeconds : 0;
        const totalSec = activeSec + idleSec;
        const dev = db.devices.find(
          (d) => d.id === emp.assignedDeviceId || d.employeeId === emp.id
        );

        return {
          emp,
          device: dev,
          firstLoginAt: todaySession ? todaySession.systemLoginAt : null,
          lastActivityAt: todaySession ? todaySession.lastActivityAt : null,
          currentApp:
            emp.currentStatus === 'Active' && latestApp
              ? `${latestApp.applicationName} (${latestApp.executableName})`
              : emp.currentStatus === 'On Break'
                ? 'Break Period'
                : emp.currentStatus === 'Idle'
                  ? 'Workstation Idle'
                  : '—',
          activeSec,
          idleSec,
          totalSec,
        };
      });
  }, [db.employees, db.devices, todaySessions, latestApps, searchQuery]);

  const handleExportDashboardCsv = () => {
    exportSafeCsv(
      `office-boy-live-activity-${todayStr}.csv`,
      liveTableRows.map((r) => ({
        'Employee Code': r.emp.employeeCode,
        'Employee Name': r.emp.name,
        Designation: r.emp.designation,
        'Current Status': r.emp.currentStatus,
        Workstation: r.device ? `${r.device.hostname} (${r.device.deviceCode})` : 'Unassigned',
        'First Login': formatTimeShort(r.firstLoginAt, db?.organization.timezone),
        'Last Activity': formatTimeShort(r.lastActivityAt, db?.organization.timezone),
        'Current Application': r.currentApp,
        'Active Duration': formatDurationHMS(r.activeSec),
        'Idle Duration': formatDurationHMS(r.idleSec),
        'Total Tracked': formatDurationHMS(r.totalSec),
      })),
      db.organization.csvDelimiter,
      db.organization.csvPreventFormulaInjection
    );
  };

  return (
    <div className="@container space-y-5 max-w-[1440px] mx-auto">
      {/* ROW 1: 8-Col Royal Navy Hero Banner + 4-Col Team Presence Tracker Card */}
      <div className="grid grid-cols-1 @min-[1100px]:grid-cols-12 gap-5 items-stretch">
        {/* Left 8-Col Royal Navy Hero Banner */}
        <div className="@min-[1100px]:col-span-8 rounded-2xl bg-gradient-to-r from-[#0F3466] via-[#15437E] to-[#1B4D8E] p-7 text-white shadow-sm relative overflow-hidden flex flex-col justify-between min-h-[215px]">
          {/* Subtle Modern Concentric Ambient Circles Decoration */}
          <div className="pointer-events-none select-none absolute -right-12 -bottom-16 w-80 h-80 rounded-full bg-[#2563EB]/20 blur-3xl" />
          <div className="pointer-events-none select-none absolute right-4 bottom-2 opacity-25">
            <svg width="220" height="180" viewBox="0 0 220 180" fill="none">
              <circle cx="160" cy="130" r="120" stroke="#38BDF8" strokeWidth="1.5" strokeDasharray="4 4" />
              <circle cx="160" cy="130" r="90" stroke="#FACC15" strokeWidth="1.5" />
              <circle cx="160" cy="130" r="60" stroke="#38BDF8" strokeWidth="2" />
              <circle cx="160" cy="130" r="30" stroke="#FACC15" strokeWidth="2.5" />
              <circle cx="160" cy="130" r="8" fill="#FFFFFF" />
            </svg>
          </div>

          <div className="relative z-10 space-y-2 max-w-xl">
            <div className="text-[11px] font-extrabold tracking-widest uppercase text-[#FACC15]">
              OFFICE BOY
            </div>
            <h2 className="text-2xl sm:text-[28px] font-extrabold tracking-tight text-white">
              {greetingTime}, {adminName}!
            </h2>
            <p className="text-xs sm:text-sm text-blue-100/95 leading-relaxed">
              Welcome back to your workspace. You have{' '}
              <span className="font-bold text-[#FACC15] underline decoration-[#FACC15]/70 underline-offset-2">
                {currentlyActiveCount} staff active on Local LAN
              </span>{' '}
              and{' '}
              <button
                type="button"
                onClick={() => {
                  if (onNavigateToTimesheets) onNavigateToTimesheets();
                  else onNavigateToAttendance();
                }}
                className="font-bold text-[#FACC15] underline decoration-[#FACC15]/70 underline-offset-2 hover:opacity-85 cursor-pointer"
                title="Click to view daily Staff Timesheets"
              >
                {presentTodayCount} staff present
              </button>{' '}
              across your monitored roster today.
            </p>
          </div>

          <div className="relative z-10 flex flex-wrap items-center gap-3 pt-5">
            <button
              type="button"
              onClick={onNavigateToTeam}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#FACC15] hover:bg-[#EAB308] text-[#0F294A] font-extrabold text-xs tracking-wide uppercase shadow-xs transition-colors cursor-pointer"
            >
              <Users className="w-3.5 h-3.5" />
              <span>MANAGE STAFF</span>
            </button>

            <button
              type="button"
              onClick={onNavigateToAttendance}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-[#FACC15]/50 text-[#FACC15] font-bold text-xs tracking-wide uppercase transition-colors cursor-pointer"
            >
              <Clock className="w-3.5 h-3.5" />
              <span>ATTENDANCE &amp; SHIFTS</span>
            </button>
          </div>
        </div>

        {/* Right 4-Col Team Presence Tracker Card */}
        <div className="@min-[1100px]:col-span-4 bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col justify-between min-h-[215px]">
          <div className="space-y-1">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#15437E] dark:text-blue-400">
              TEAM PRESENCE TRACKER
            </div>
            <div className="text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              {currentlyActiveCount} Active Staff
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Today: {presentTodayCount} present of {totalEmployeesCount} total roster
            </p>
          </div>

          <div className="py-3">
            {currentlyActiveCount === 0 && currentlyIdleCount === 0 && onBreakCount === 0 ? (
              <p className="text-xs italic text-slate-500 dark:text-slate-400">
                No staff members currently punched in.
              </p>
            ) : (
              <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
                <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                  {currentlyActiveCount} Active
                </span>
                <span>·</span>
                <span className="font-semibold text-amber-700 dark:text-amber-400">
                  {currentlyIdleCount} Idle
                </span>
                <span>·</span>
                <span className="font-semibold text-sky-700 dark:text-sky-400">
                  {onBreakCount} On Break
                </span>
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <span className="text-[11px] font-bold tracking-wider uppercase text-slate-400">
              LIVE UPDATES ACTIVE
            </span>
            <span className="w-2.5 h-2.5 rounded-full bg-[#FACC15] shadow-xs" />
          </div>
        </div>
      </div>

      {/* ROW 2: Two Top-Accent Metric Cards (3 Cols Each) + Right Telemetry & Audit Hub (6 Cols) */}
      <div className="grid grid-cols-1 @min-[720px]:grid-cols-2 @min-[1100px]:grid-cols-12 gap-5 items-stretch">
        {/* Card 1: Enrolled Windows Endpoints / Active Sessions (Navy Top Accent) */}
        <div className="@min-[1100px]:col-span-3 bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200/80 dark:border-slate-800 border-t-[5px] border-t-[#15437E] shadow-xs flex flex-col justify-between min-h-[190px]">
          <div className="flex items-center justify-end">
            <Network className="w-5 h-5 text-[#15437E] dark:text-blue-400" />
          </div>

          <div className="my-2">
            <div className="text-[11px] font-bold uppercase tracking-wide text-slate-600 dark:text-slate-400">
              ENROLLED COMPUTERS
            </div>
            <div className="text-4xl font-extrabold text-slate-900 dark:text-white font-mono tabular-nums mt-1">
              {db.devices.length}
            </div>
          </div>

          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-600 dark:text-slate-400">
            <TrendingUp className="w-3.5 h-3.5 text-emerald-500" />
            <span>{onlineDevicesCount} CONNECTED &amp; SYNCING</span>
          </div>
        </div>

        {/* Card 2: Staff Present Fraction (Bright Blue Top Accent) - Clickable to Timesheets */}
        <button type="button"
          onClick={() => {
            if (onNavigateToTimesheets) onNavigateToTimesheets();
            else onNavigateToAttendance();
          }}
          className="@min-[1100px]:col-span-3 bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200/80 dark:border-slate-800 border-t-[5px] border-t-[#2563EB] shadow-xs flex flex-col justify-between min-h-[190px] cursor-pointer hover:shadow-md hover:border-blue-400 dark:hover:border-blue-600 transition-colors group text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          title="Click to view daily Staff Timesheets & Presence"
        >
          <span className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/60 text-[#2563EB] dark:text-blue-400 group-hover:bg-[#2563EB] group-hover:text-white transition-colors">
              View Timesheets →
            </span>
            <Users className="w-5 h-5 text-[#2563EB] dark:text-blue-400 group-hover:scale-110 transition-transform" />
          </span>

          <span className="my-2">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-600 dark:text-slate-400 group-hover:text-[#2563EB] transition-colors">
              STAFF PRESENT
            </span>
            <span className="block text-4xl font-extrabold text-slate-900 dark:text-white font-mono tabular-nums mt-1">
              {presentTodayCount}/{totalEmployeesCount}
            </span>
          </span>

          <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-600 dark:text-slate-400">
            <TrendingUp className="w-3.5 h-3.5 text-emerald-500" />
            <span>Today&apos;s attendance</span>
          </span>
        </button>

        {/* Telemetry and audit history */}

        <div className="@min-[720px]:col-span-2 @min-[1100px]:col-span-6 bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col justify-between min-h-[190px]">
          {/* Top Tabs + Date Range Selector Pill */}
          <div className="flex flex-wrap gap-x-2 gap-y-4 items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <div className="flex items-center gap-5">
              <button
                type="button"
                onClick={() => setHubTab('TELEMETRY')}
                className={`text-xs font-extrabold uppercase tracking-wider pb-2 -mb-3.5 border-b-2 transition-colors cursor-pointer ${hubTab === 'TELEMETRY'
                  ? 'border-[#15437E] text-[#15437E] dark:border-blue-400 dark:text-white'
                  : 'border-transparent text-slate-400 hover:text-slate-600'
                  }`}
              >
                TELEMETRY SUMMARY
              </button>
              <button
                type="button"
                onClick={() => setHubTab('AUDIT')}
                className={`text-xs font-extrabold uppercase tracking-wider pb-2 -mb-3.5 border-b-2 transition-colors cursor-pointer ${hubTab === 'AUDIT'
                  ? 'border-[#15437E] text-[#15437E] dark:border-blue-400 dark:text-white'
                  : 'border-transparent text-slate-400 hover:text-slate-600'
                  }`}
              >
                AUDIT TRAIL ({db.auditLogs.length})
              </button>
            </div>

            <select
              value={datePreset}
              onChange={(e) => setDatePreset(e.target.value as DateRangePreset)}
              className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-extrabold text-[#15437E] dark:text-blue-300 uppercase cursor-pointer"
            >
              <option value="today">DAILY HUB · TODAY</option>
              <option value="yesterday">YESTERDAY</option>
              <option value="week">THIS WEEK</option>
              <option value="month">THIS MONTH</option>
            </select>
          </div>

          {hubTab === 'TELEMETRY' ? (
            <div className="flex items-center gap-4 my-3">
              {/* Thumbnail Badge matching the reference layout */}
              <div className="w-20 h-20 rounded-xl bg-gradient-to-br from-[#0F3466] to-[#1E5297] text-white flex flex-col items-center justify-center p-2 shrink-0 relative overflow-hidden">
                <Clock className="w-6 h-6 text-[#FACC15] mb-1" />
                <span className="text-[10px] font-extrabold uppercase tracking-wider bg-[#15437E] px-1.5 py-0.5 rounded text-blue-100">
                  LIVE KPI
                </span>
              </div>

              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-[#15437E] dark:text-blue-300 text-[11px] font-extrabold uppercase tracking-wider">
                    {currentSlide.tag}
                  </span>
                  <span className="text-[11px] font-mono text-slate-600 dark:text-slate-400">{currentSlide.date}</span>
                </div>
                <div className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white leading-snug break-words">
                  {currentSlide.title}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {currentSlide.summary}
                </p>
              </div>
            </div>
          ) : (
            <div className="my-3 space-y-1.5 max-h-24 overflow-y-auto pr-1">
              {db.auditLogs.slice(0, 3).map((log) => (
                <div
                  key={log.id}
                  className="flex items-center justify-between text-xs py-1 border-b border-slate-100 dark:border-slate-800/60 last:border-none"
                >
                  <div className="truncate pr-2">
                    <span className="font-mono font-bold text-[#15437E] dark:text-blue-400 mr-2">
                      [{log.action}]
                    </span>
                    <span className="text-slate-600 dark:text-slate-300">{log.details}</span>
                  </div>
                  <span className="text-[11px] font-mono text-slate-400 shrink-0">
                    {formatTimeShort(log.timestamp, db?.organization.timezone)}
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 text-[11px] font-mono text-slate-600 dark:text-slate-400">
            <button
              type="button"
              onClick={() =>
                setHubIndex((prev) => (prev - 1 + telemetrySlides.length) % telemetrySlides.length)
              }
              aria-label="Previous dashboard summary"
              className="p-1 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span>
              {(hubIndex % telemetrySlides.length) + 1} / {telemetrySlides.length}
            </span>
            <button
              type="button"
              onClick={() => setHubIndex((prev) => (prev + 1) % telemetrySlides.length)}
              aria-label="Next dashboard summary"
              className="p-1 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* ROW 3: Two Side-by-Side Analytics Chart Cards (Exact Match to Reference Row 3) */}
      <div className="grid grid-cols-1 @min-[1100px]:grid-cols-12 gap-5">
        {/* Left 6-Col Chart Card: Workforce Activity Status Breakdown */}
        <div className="@min-[1100px]:col-span-6 bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900 dark:text-white">
              WORKFORCE STATUS BREAKDOWN
            </h3>
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-600 dark:text-slate-400">
              MONITORED STAFF
            </span>
          </div>

          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={statusBreakdownData} barSize={38}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                <XAxis
                  dataKey="stage"
                  axisLine={{ stroke: '#94A3B8' }}
                  tickLine={false}
                  tick={{ fontSize: 11, fill: '#64748B' }}
                />
                <YAxis
                  allowDecimals={false}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 11, fill: '#94A3B8' }}
                />
                <Tooltip />
                <Bar dataKey="count" name="Employees" radius={[4, 4, 0, 0]}>
                  {statusBreakdownData.map((_entry, idx) => (
                    <Cell
                      key={idx}
                      fill={idx === 1 ? '#15437E' : idx === 0 ? '#F59E0B' : '#3B82F6'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Right 6-Col Chart Card: Productivity & Active Hours Flow with BAR | LINE | AREA Switcher */}
        <div className="@min-[1100px]:col-span-6 bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900 dark:text-white">
              ACTIVE VS. IDLE WORKFLOW HOURS
            </h3>

            <div className="inline-flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-lg border border-slate-200/70 dark:border-slate-700">
              {(['BAR', 'LINE', 'AREA'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setFlowChartType(mode)}
                  className={`px-2.5 py-1 rounded text-[11px] font-extrabold uppercase tracking-wider transition-colors cursor-pointer ${flowChartType === mode
                    ? 'bg-white dark:bg-slate-900 text-[#15437E] dark:text-white shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                    }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              {flowChartType === 'BAR' ? (
                <BarChart data={productivityFlowData} barSize={32}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                  <XAxis
                    dataKey="label"
                    axisLine={{ stroke: '#94A3B8' }}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                  />
                  <YAxis
                    axisLine={{ stroke: '#94A3B8' }}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: '#94A3B8' }}
                  />
                  <Tooltip />
                  <Bar dataKey="ActiveHours" name="Active (h)" fill="#15437E" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="IdleHours" name="Idle (h)" fill="#FACC15" radius={[4, 4, 0, 0]} />
                </BarChart>
              ) : flowChartType === 'LINE' ? (
                <LineChart data={productivityFlowData}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                  <XAxis
                    dataKey="label"
                    axisLine={{ stroke: '#94A3B8' }}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                  />
                  <YAxis
                    axisLine={{ stroke: '#94A3B8' }}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: '#94A3B8' }}
                  />
                  <Tooltip />
                  <Line
                    type="monotone"
                    dataKey="ActiveHours"
                    name="Active (h)"
                    stroke="#15437E"
                    strokeWidth={2.5}
                  />
                  <Line
                    type="monotone"
                    dataKey="IdleHours"
                    name="Idle (h)"
                    stroke="#EAB308"
                    strokeWidth={2}
                  />
                </LineChart>
              ) : (
                <AreaChart data={productivityFlowData}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                  <XAxis
                    dataKey="label"
                    axisLine={{ stroke: '#94A3B8' }}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                  />
                  <YAxis
                    axisLine={{ stroke: '#94A3B8' }}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: '#94A3B8' }}
                  />
                  <Tooltip />
                  <Area
                    type="monotone"
                    dataKey="ActiveHours"
                    name="Active (h)"
                    stroke="#15437E"
                    fill="#DBEAFE"
                    strokeWidth={2}
                  />
                </AreaChart>
              )}
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* ROW 4: Full-Width Bottom Activity Table Card (Matches Reference "ACTIVE TASK PIPELINES" Bar) */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200/80 dark:border-slate-800 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
          <div className="flex items-center gap-3">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900 dark:text-white">
              LIVE EMPLOYEE ACTIVITY &amp; AGENT TELEMETRY
            </h3>
            <span className="px-2.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              {liveTableRows.length} Monitored Staff
            </span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleExportDashboardCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              EXPORT CSV
            </button>

            <button
              type="button"
              onClick={onNavigateToTeam}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#15437E] dark:text-blue-400 hover:underline cursor-pointer"
            >
              <span>DETAILS VIEW</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {liveTableRows.length === 0 ? (
          <div className="text-center py-10 px-4 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl space-y-3">
            <ShieldCheck className="w-8 h-8 text-[#15437E] mx-auto opacity-80" />
            <div className="text-sm font-bold text-slate-800 dark:text-slate-200">
              No Employees Connected on Local LAN Yet
            </div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              This self-hosted console connects employees directly over your office network. Use the top bar Connection Hub or Manage Staff to enroll employees and track shifts.
            </p>
            <button
              type="button"
              onClick={onNavigateToLan || onNavigateToEnrollment}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-extrabold uppercase tracking-wider bg-[#15437E] hover:bg-[#0F3466] text-white shadow-xs transition-colors cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5 text-[#FACC15]" />
              Manage LAN Connections
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                  <th className="py-3 px-3">Employee</th>
                  <th className="py-3 px-3">Device / Hostname</th>
                  <th className="py-3 px-3">Current Status</th>
                  <th className="py-3 px-3">First Login</th>
                  <th className="py-3 px-3">Last Activity</th>
                  <th className="py-3 px-3">Current Application</th>
                  <th className="py-3 px-3 text-right">Active</th>
                  <th className="py-3 px-3 text-right">Idle</th>
                  <th className="py-3 px-3 text-right">Total Tracked</th>
                  <th className="py-3 px-3 text-right">Agent Sync</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {liveTableRows.map((row) => {
                  const statusColor = getActivityStatusColor(row.emp.currentStatus);
                  return (
                    <tr
                      key={row.emp.id}
                      onClick={() => onSelectEmployeeDetail(row.emp)}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer transition-colors"
                    >
                      <td className="py-3.5 px-3">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-lg bg-[#15437E] text-white flex items-center justify-center font-bold text-xs shrink-0">
                            {getInitials(row.emp.name)}
                          </div>
                          <div className="flex-1">
                            <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                              <span>{row.emp.name}</span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (onViewReportCard) onViewReportCard(row.emp);
                                }}
                                title="View Employee Daily Report Card"
                                className="p-0.5 rounded text-amber-500 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/50 cursor-pointer"
                              >
                                <Award className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            <div className="text-[11px] font-mono text-slate-600 dark:text-slate-400">
                              {row.emp.employeeCode} · {row.emp.designation}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-3 font-mono text-[11px]">
                        {row.emp.lanIp ? (
                          <span className="text-emerald-700 dark:text-emerald-400 font-bold flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            {row.device?.hostname ? `${row.device.hostname} (${row.emp.lanIp})` : row.emp.lanIp}
                          </span>
                        ) : row.emp.currentStatus !== 'Offline' ? (
                          <span className="text-blue-700 dark:text-blue-400 font-semibold flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                            {row.device?.hostname || 'LAN Active'}
                          </span>
                        ) : (
                          <span className="text-slate-400">{row.device?.hostname || 'Disconnected'}</span>
                        )}
                      </td>

                      <td className="py-3.5 px-3">
                        <span className={`font-bold ${statusColor.text}`}>
                          {row.emp.currentStatus}
                        </span>
                      </td>

                      <td className="py-3.5 px-3 font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                        {formatTimeShort(row.firstLoginAt, db?.organization.timezone)}
                      </td>

                      <td className="py-3.5 px-3 font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                        {formatTimeShort(row.lastActivityAt, db?.organization.timezone)}
                      </td>

                      <td className="py-3.5 px-3 text-slate-700 dark:text-slate-300 max-w-[200px] truncate">
                        {row.currentApp}
                      </td>

                      <td className="py-3.5 px-3 text-right font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {formatDurationHMS(row.activeSec)}
                      </td>

                      <td className="py-3.5 px-3 text-right font-mono text-amber-700 dark:text-amber-400 tabular-nums">
                        {formatDurationHMS(row.idleSec)}
                      </td>

                      <td className="py-3.5 px-3 text-right font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                        {formatDurationHMS(row.totalSec)}
                      </td>

                      <td className="py-3.5 px-3 text-right font-mono text-slate-500 tabular-nums">
                        {formatRelativeSync(row.emp.lastSyncAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
