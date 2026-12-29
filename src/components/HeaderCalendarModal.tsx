import React, { useState, useMemo } from 'react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  Users,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  ExternalLink,
  X,
  Sparkles,
  Download,
  FileSpreadsheet,
} from 'lucide-react';
import type { DatabaseState } from '../types';
import { APP_LOGO_DATA_URL } from '../assets/appLogo';
import { exportMultiSheetExcel } from '../utils/excelExport';

interface HeaderCalendarModalProps {
  isOpen: boolean;
  onClose: () => void;
  db: DatabaseState;
  onNavigateToAttendance: () => void;
  onNavigateToTimesheets: () => void;
}

export const HeaderCalendarModal: React.FC<HeaderCalendarModalProps> = ({
  isOpen,
  onClose,
  db,
  onNavigateToAttendance,
  onNavigateToTimesheets,
}) => {
  const today = new Date();
  const [currentYear, setCurrentYear] = useState(today.getFullYear());
  const [currentMonth, setCurrentMonth] = useState(today.getMonth()); // 0-indexed
  const [selectedDateStr, setSelectedDateStr] = useState(today.toISOString().slice(0, 10));

  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];

  // Generate days in month (computed before early return to respect hook rules)
  const firstDayOfWeek = new Date(currentYear, currentMonth, 1).getDay();
  const startingDayOffset = (firstDayOfWeek + 6) % 7;
  const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();

  const daysArray = useMemo(() => {
    const list: (number | null)[] = [];
    for (let i = 0; i < startingDayOffset; i++) {
      list.push(null);
    }
    for (let d = 1; d <= daysInMonth; d++) {
      list.push(d);
    }
    return list;
  }, [startingDayOffset, daysInMonth]);

  // Selected date statistics
  const dayStats = useMemo(() => {
    const records = (db?.attendanceRecords || []).filter((r) => r.date === selectedDateStr);
    const present = records.filter(
      (r) => r.status === 'Present' || r.status === 'Late Arrival' || r.status === 'Half Day'
    ).length;
    const late = records.filter((r) => r.status === 'Late Arrival').length;
    const halfDay = records.filter((r) => r.status === 'Half Day').length;
    const leave = records.filter((r) => r.status === 'Leave').length;
    const totalStaff = (db?.employees || []).filter((e) => e.employmentStatus === 'Active').length;
    const absent = Math.max(0, totalStaff - present - leave);

    return {
      present,
      late,
      halfDay,
      leave,
      absent,
      totalStaff,
      records,
    };
  }, [db?.attendanceRecords, db?.employees, selectedDateStr]);

  const dateParts = (selectedDateStr || '').split('-').map(Number);
  const selectedDateObj = dateParts.length === 3 ? new Date(dateParts[0], dateParts[1] - 1, dateParts[2]) : new Date();
  const formattedSelectedDate = isNaN(selectedDateObj.getTime())
    ? selectedDateStr
    : selectedDateObj.toLocaleDateString('en-US', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      });

  const isTodaySelected = selectedDateStr === today.toISOString().slice(0, 10);
  const org = db?.organization || {
    name: 'Office Boy Workplace',
    workStartTime: '09:30',
    workEndTime: '18:30',
    gracePeriodMinutes: 15,
    halfDayThresholdHours: 4,
    holidays: [],
  };

  // All hooks above — safe to early return now
  if (!isOpen) return null;

  const handlePrevMonth = () => {
    if (currentMonth === 0) {
      setCurrentMonth(11);
      setCurrentYear((y) => y - 1);
    } else {
      setCurrentMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (currentMonth === 11) {
      setCurrentMonth(0);
      setCurrentYear((y) => y + 1);
    } else {
      setCurrentMonth((m) => m + 1);
    }
  };

  const handleGoToday = () => {
    const now = new Date();
    setCurrentYear(now.getFullYear());
    setCurrentMonth(now.getMonth());
    setSelectedDateStr(now.toISOString().slice(0, 10));
  };

  const handleQuickDownloadDayReport = () => {
    const activeEmployees = (db?.employees || []).filter((e) => e.employmentStatus === 'Active');
    const attendanceRecords = (db?.attendanceRecords || []).filter((r) => r.date === selectedDateStr);
    const workSessions = (db?.workSessions || []).filter((w) => w.date === selectedDateStr);
    const appUsages = (db?.applicationUsages || []).filter((u) => u.date === selectedDateStr);
    const departments = db?.departments || [];

    const summaryRows = activeEmployees.map((emp) => {
      const att = attendanceRecords.find((r) => r.employeeId === emp.id);
      const ws = workSessions.find((w) => w.employeeId === emp.id);
      const dept = departments.find((d) => d.id === emp.departmentId);

      const activeSec = (att?.activeSeconds ?? ws?.activeSeconds) ?? 0;
      const idleSec = (att?.idleSeconds ?? ws?.idleSeconds) ?? 0;
      const totalSec = activeSec + idleSec;

      let statusStr = att?.status;
      if (!statusStr) {
        statusStr = ws ? 'Present' : 'Absent';
      }

      return {
        Date: selectedDateStr,
        EmployeeCode: emp.employeeCode,
        EmployeeName: emp.name,
        Department: dept?.name || 'Operations',
        Designation: emp.designation,
        AttendanceStatus: statusStr,
        FirstLogin: att?.firstLoginAt
          ? new Date(att.firstLoginAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          : ws?.systemLoginAt
          ? new Date(ws.systemLoginAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          : '--',
        LastLogout: att?.lastLogoutAt
          ? new Date(att.lastLogoutAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          : ws?.systemLogoutAt
          ? new Date(ws.systemLogoutAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          : '--',
        ActiveHours: +(activeSec / 3600).toFixed(2),
        IdleHours: +(idleSec / 3600).toFixed(2),
        TotalTrackedHours: +(totalSec / 3600).toFixed(2),
        LateArrivalMinutes: att?.lateMinutes || 0,
        ProductivityRate: totalSec > 0 ? `${Math.round((activeSec / totalSec) * 100)}%` : '0%',
      };
    });

    const appRows = appUsages.map((usage) => {
      const emp = activeEmployees.find((e) => e.id === usage.employeeId);
      return {
        Date: selectedDateStr,
        Employee: emp ? `${emp.name} (${emp.employeeCode})` : usage.employeeId,
        Application: usage.applicationName,
        Executable: usage.executableName,
        Category: usage.categoryName || 'General',
        Productivity: usage.productivity,
        MinutesUsed: Math.round((usage.durationSeconds || 0) / 60),
        MouseClicks: usage.mouseEventsCount || 0,
        Keystrokes: usage.keyboardEventsCount || 0,
      };
    });

    exportMultiSheetExcel(`OfficeBoy_Attendance_Report_${selectedDateStr}`, [
      { name: `Attendance_${selectedDateStr.slice(5)}`, rows: summaryRows },
      {
        name: 'App_Productivity',
        rows: appRows.length > 0 ? appRows : [{ Notice: 'No application events recorded for this date' }],
      },
    ]);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in duration-150 select-none">
      <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-2xl w-full border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="bg-gradient-to-r from-[#0F3466] via-[#15437E] to-[#1E5297] p-5 text-white flex items-center justify-between border-b-[3px] border-[#FACC15]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 flex items-center justify-center shrink-0 overflow-hidden">
              <img src={APP_LOGO_DATA_URL} alt="Office Boy Tracker" className="w-full h-full object-contain" />
            </div>
            <div>
              <div className="text-[10px] font-extrabold uppercase tracking-widest text-[#FACC15]">
                WORKFORCE CALENDAR
              </div>
              <h2 className="text-base font-extrabold text-white">
                Company Shifts &amp; Attendance Schedule
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Layout */}
        <div className="grid grid-cols-1 md:grid-cols-12 divide-y md:divide-y-0 md:divide-x divide-slate-100 dark:divide-slate-800 text-xs">
          {/* Calendar Grid (7 Cols) */}
          <div className="md:col-span-7 p-5 space-y-4">
            {/* Month & Year Navigation */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <span className="font-extrabold text-sm text-slate-900 dark:text-white">
                  {monthNames[currentMonth]} {currentYear}
                </span>
                {isTodaySelected && (
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 font-bold">
                    Today
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleGoToday}
                  className="px-2 py-1 text-[11px] font-bold rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 cursor-pointer"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={handlePrevMonth}
                  className="p-1 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleNextMonth}
                  className="p-1 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Days of week header */}
            <div className="grid grid-cols-7 gap-1 text-center font-bold text-[10px] uppercase text-slate-400">
              <span>Mo</span>
              <span>Tu</span>
              <span>We</span>
              <span>Th</span>
              <span>Fr</span>
              <span className="text-amber-500">Sa</span>
              <span className="text-rose-500">Su</span>
            </div>

            {/* Calendar Days Matrix */}
            <div className="grid grid-cols-7 gap-1">
              {daysArray.map((dayNum, idx) => {
                if (dayNum === null) {
                  return <div key={`empty-${idx}`} className="h-9" />;
                }
                const dateStr = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
                const isSelected = dateStr === selectedDateStr;
                const isToday = dateStr === today.toISOString().slice(0, 10);
                const dayOfWeek = (idx % 7);
                const isWeekend = dayOfWeek === 5 || dayOfWeek === 6;
                const isHoliday = Boolean(org.holidays && org.holidays.includes(dateStr));

                return (
                  <button
                    key={dateStr}
                    type="button"
                    onClick={() => setSelectedDateStr(dateStr)}
                    className={`h-9 rounded-xl flex flex-col items-center justify-center font-mono text-xs transition-all cursor-pointer relative ${
                      isSelected
                        ? 'bg-[#15437E] text-white font-extrabold shadow-md'
                        : isToday
                        ? 'bg-amber-100 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200 font-bold border border-amber-300'
                        : isHoliday
                        ? 'bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 font-semibold'
                        : isWeekend
                        ? 'text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span>{dayNum}</span>
                    {isToday && !isSelected && (
                      <span className="w-1 h-1 rounded-full bg-amber-500 mt-0.5" />
                    )}
                    {isHoliday && !isSelected && (
                      <span className="w-1 h-1 rounded-full bg-purple-500 mt-0.5" />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Organization Shift Policy Summary */}
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500 font-mono">
              <span className="flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-blue-500" />
                <span>Shift: {org.workStartTime || '09:30'} – {org.workEndTime || '18:30'}</span>
              </span>
              <span>Grace: {org.gracePeriodMinutes || 15}m</span>
              <span>Half Day: {org.halfDayThresholdHours || 4}h</span>
            </div>
          </div>

          {/* Selected Date Summary & Attendance Stats (5 Cols) */}
          <div className="md:col-span-5 p-5 bg-slate-50/70 dark:bg-slate-800/30 flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div>
                <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  Selected Date
                </div>
                <div className="text-sm font-extrabold text-[#15437E] dark:text-[#FACC15] mt-0.5">
                  {formattedSelectedDate}
                </div>
              </div>

              {/* Day Attendance Pills */}
              <div className="grid grid-cols-2 gap-2">
                <div className="p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                  <div className="text-[10px] text-slate-500 font-bold uppercase">Present</div>
                  <div className="text-lg font-black text-emerald-600 dark:text-emerald-400 font-mono">
                    {dayStats.present}
                    <span className="text-[10px] text-slate-400 font-normal"> / {dayStats.totalStaff}</span>
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                  <div className="text-[10px] text-slate-500 font-bold uppercase">Absent</div>
                  <div className="text-lg font-black text-rose-600 dark:text-rose-400 font-mono">
                    {dayStats.absent}
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                  <div className="text-[10px] text-slate-500 font-bold uppercase">Late Arrival</div>
                  <div className="text-lg font-black text-amber-600 dark:text-amber-400 font-mono">
                    {dayStats.late}
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                  <div className="text-[10px] text-slate-500 font-bold uppercase">On Leave</div>
                  <div className="text-lg font-black text-blue-600 dark:text-blue-400 font-mono">
                    {dayStats.leave}
                  </div>
                </div>
              </div>

              <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                Clicking the buttons below will navigate directly to the detailed logs for this roster date.
              </div>
            </div>

            {/* Quick Navigation & Download Actions */}
            <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-700">
              {/* Quick Reports Download for Selected Date */}
              <button
                type="button"
                onClick={handleQuickDownloadDayReport}
                title={`Download complete Excel report for ${selectedDateStr}`}
                className="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white font-black flex items-center justify-center gap-2 cursor-pointer shadow-md transition-all group"
              >
                <Download className="w-4 h-4 group-hover:translate-y-0.5 transition-transform" />
                <span className="text-xs">Quick Download Day Report ({selectedDateStr})</span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={onNavigateToTimesheets}
                  className="py-2 px-2 rounded-xl bg-[#15437E] hover:bg-[#0F3466] text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer shadow-xs transition-colors text-center"
                >
                  <span className="truncate">Timesheets</span>
                  <ExternalLink className="w-3 h-3 shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={onNavigateToAttendance}
                  className="py-2 px-2 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors text-center"
                >
                  <span className="truncate">Roster</span>
                  <ExternalLink className="w-3 h-3 shrink-0" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
