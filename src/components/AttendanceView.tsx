import React, { useState, useMemo } from 'react';
import {
  Calendar,
  Edit2,
  Download,
  Clock,
  X,
} from 'lucide-react';
import type { DatabaseState, AttendanceRecord, AttendanceStatus } from '../types';
import {
  formatDurationHMS,
  formatTimeShort,
  getAttendanceStatusColor,
  exportSafeCsv,
} from '../utils/formatters';

interface AttendanceViewProps {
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

export const AttendanceView: React.FC<AttendanceViewProps> = ({
  db,
  onCorrectAttendance,
}) => {
  const [viewMode, setViewMode] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [empFilter, setEmpFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [editingAtt, setEditingAtt] = useState<AttendanceRecord | null>(null);

  // Correction modal state
  const [newStatus, setNewStatus] = useState<AttendanceStatus>('Present');
  const [lateMins, setLateMins] = useState<number>(0);
  const [earlyMins, setEarlyMins] = useState<number>(0);
  const [note, setNote] = useState<string>('');

  const todayStr = new Date().toISOString().slice(0, 10);

  const filteredRecords = useMemo(() => {
    return db.attendanceRecords.filter((rec) => {
      if (empFilter !== 'ALL' && rec.employeeId !== empFilter) return false;
      if (statusFilter !== 'ALL' && rec.status !== statusFilter) return false;
      if (viewMode === 'daily') {
        return rec.date === todayStr;
      }
      if (viewMode === 'weekly') {
        const diffDays =
          (new Date(todayStr).getTime() - new Date(rec.date).getTime()) / (1000 * 3600 * 24);
        return diffDays >= 0 && diffDays <= 7;
      }
      const diffDays =
        (new Date(todayStr).getTime() - new Date(rec.date).getTime()) / (1000 * 3600 * 24);
      return diffDays >= 0 && diffDays <= 31;
    });
  }, [db.attendanceRecords, empFilter, statusFilter, viewMode, todayStr]);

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
    filteredRecords.forEach((r) => {
      counts[r.status] = (counts[r.status] || 0) + 1;
    });
    return counts;
  }, [filteredRecords]);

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
    if (filteredRecords.length === 0) return;
    exportSafeCsv(
      `attendance-${viewMode}-${todayStr}.csv`,
      filteredRecords.map((r) => {
        const emp = db.employees.find((e) => e.id === r.employeeId);
        return {
          Date: r.date,
          EmployeeCode: emp ? emp.employeeCode : r.employeeId,
          EmployeeName: emp ? emp.name : 'Unknown',
          AttendanceStatus: r.status,
          FirstLogin: formatTimeShort(r.firstLoginAt),
          LastLogout: formatTimeShort(r.lastLogoutAt),
          TotalTrackedHMS: formatDurationHMS(r.totalTrackedSeconds),
          ActiveHMS: formatDurationHMS(r.activeSeconds),
          IdleHMS: formatDurationHMS(r.idleSeconds),
          BreakHMS: formatDurationHMS(r.breakSeconds),
          LateMinutes: r.lateMinutes,
          EarlyDepartureMinutes: r.earlyLeaveMinutes,
          AuditCorrectionNote: r.correctionNote || '',
        };
      }),
      db.organization.csvDelimiter,
      db.organization.csvPreventFormulaInjection
    );
  };

  return (
    <div className="space-y-5">
      {/* Top Rules & View Switcher Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Attendance Management & Work Schedule Compliance
          </h2>
          <p className="text-xs text-slate-500">
            Schedule: <strong>{db.organization.workStartTime}–{db.organization.workEndTime}</strong> · Timezone:{' '}
            <strong>{db.organization.timezone}</strong> · Grace Period:{' '}
            <strong>{db.organization.gracePeriodMinutes}m</strong> · Half-Day Threshold:{' '}
            <strong>{db.organization.halfDayThresholdHours}h</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-lg">
            {(['daily', 'weekly', 'monthly'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setViewMode(mode)}
                className={`px-3 py-1 rounded-md text-xs font-semibold capitalize transition-colors cursor-pointer ${
                  viewMode === mode
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {mode} View
              </button>
            ))}
          </div>

          <select
            value={empFilter}
            onChange={(e) => setEmpFilter(e.target.value)}
            className="px-3 py-2 text-xs bg-slate-100 dark:bg-slate-800 rounded-lg text-slate-900 dark:text-white"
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
            className="px-3 py-2 text-xs bg-slate-100 dark:bg-slate-800 rounded-lg text-slate-900 dark:text-white"
          >
            <option value="ALL">All Statuses</option>
            {ALL_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredRecords.length === 0}
            className="px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
        </div>
      </div>

      {/* 8 Status Summary Strip */}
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

      {/* Attendance Records Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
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
              {filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-10 text-center text-slate-500">
                    No attendance records found for this view and filter.
                  </td>
                </tr>
              ) : (
                filteredRecords.map((rec) => {
                  const emp = db.employees.find((e) => e.id === rec.employeeId);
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
                        {formatTimeShort(rec.firstLoginAt)}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-400">
                        {formatTimeShort(rec.lastLogoutAt)}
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
                        <button
                          type="button"
                          onClick={() => openCorrection(rec)}
                          className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Edit2 className="w-3 h-3" /> Correct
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

      {/* Attendance Correction Modal */}
      {editingAtt && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 max-w-md w-full overflow-hidden shadow-xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Correct Attendance Record ({editingAtt.date})
              </h3>
              <button
                type="button"
                onClick={() => setEditingAtt(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Attendance Status
                </label>
                <select
                  value={newStatus}
                  onChange={(e) => setNewStatus(e.target.value as AttendanceStatus)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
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
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Late Arrival (Mins)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={lateMins}
                    onChange={(e) => setLateMins(Number(e.target.value))}
                    className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Early Departure (Mins)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={earlyMins}
                    onChange={(e) => setEarlyMins(Number(e.target.value))}
                    className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Mandatory Audit Trail Note *
                </label>
                <textarea
                  required
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Enter reason for attendance adjustment..."
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditingAtt(null)}
                  className="px-4 py-2 rounded-lg text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-semibold cursor-pointer"
                >
                  Save & Log Audit Record
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
