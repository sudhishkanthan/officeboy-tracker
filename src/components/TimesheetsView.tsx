import React, { useState } from 'react';
import {
  FileSpreadsheet,
  Edit2,
  CheckCircle2,
  AlertCircle,
  Download,
  X,
} from 'lucide-react';
import type {
  DatabaseState,
  Timesheet,
  AttendanceStatus,
  TimesheetCalculationStatus,
} from '../types';
import {
  formatDurationHMS,
  formatTimeShort,
  getInitials,
  getAttendanceStatusColor,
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
}

export const TimesheetsView: React.FC<TimesheetsViewProps> = ({
  db,
  onCorrectTimesheet,
}) => {
  const [selectedEmpId, setSelectedEmpId] = useState<string>('ALL');
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [editingTs, setEditingTs] = useState<Timesheet | null>(null);

  // Correction modal state
  const [activeMins, setActiveMins] = useState<number>(0);
  const [idleMins, setIdleMins] = useState<number>(0);
  const [breakMins, setBreakMins] = useState<number>(0);
  const [attStatus, setAttStatus] = useState<AttendanceStatus>('Present');
  const [calcStatus, setCalcStatus] = useState<TimesheetCalculationStatus>('Corrected');
  const [reason, setReason] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const filteredTimesheets = db.timesheets.filter((t) => {
    if (selectedEmpId !== 'ALL' && t.employeeId !== selectedEmpId) return false;
    if (selectedDate && t.date !== selectedDate) return false;
    return true;
  });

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
    if (filteredTimesheets.length === 0) return;
    exportSafeCsv(
      `employee-timesheets-${new Date().toISOString().slice(0, 10)}.csv`,
      filteredTimesheets.map((ts) => {
        const emp = db.employees.find((e) => e.id === ts.employeeId);
        return {
          Date: ts.date,
          EmployeeCode: emp ? emp.employeeCode : ts.employeeId,
          EmployeeName: emp ? emp.name : 'Unknown',
          SystemLoginTime: formatTimeShort(ts.systemLoginAt),
          SystemLogoutTime: formatTimeShort(ts.systemLogoutAt),
          FirstVerifiedActivity: formatTimeShort(ts.firstActivityAt),
          LastVerifiedActivity: formatTimeShort(ts.lastActivityAt),
          SessionsCount: ts.sessionCount,
          TotalTrackedHMS: formatDurationHMS(ts.totalTrackedSeconds),
          ActiveDurationHMS: formatDurationHMS(ts.activeSeconds),
          IdleDurationHMS: formatDurationHMS(ts.idleSeconds),
          BreakDurationHMS: formatDurationHMS(ts.breakSeconds),
          OfflineDurationHMS: formatDurationHMS(ts.offlineSeconds),
          AttendanceStatus: ts.attendanceStatus,
          CalculationStatus: ts.calculationStatus,
          CorrectionAuditReason: ts.correctionReason || '',
        };
      }),
      db.organization.csvDelimiter,
      db.organization.csvPreventFormulaInjection
    );
  };

  return (
    <div className="space-y-5">
      {/* Header & Notice */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Employee Daily Timesheets & Session Verification
          </h2>
          <p className="text-xs text-slate-500">
            Clearly distinguishes computer power/agent startup times (<strong>System Login/Logout</strong>) from verified employee input times (<strong>First/Last Activity</strong>). Supports multi-session workdays and audited administrative corrections.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={selectedEmpId}
            onChange={(e) => setSelectedEmpId(e.target.value)}
            className="px-3 py-2 text-xs bg-slate-100 dark:bg-slate-800 rounded-lg text-slate-900 dark:text-white"
          >
            <option value="ALL">All Employees</option>
            {db.employees.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name} ({e.employeeCode})
              </option>
            ))}
          </select>

          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="px-3 py-1.5 text-xs font-mono bg-slate-100 dark:bg-slate-800 rounded-lg text-slate-900 dark:text-white"
          />

          {selectedDate && (
            <button
              type="button"
              onClick={() => setSelectedDate('')}
              className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              Clear Date
            </button>
          )}

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredTimesheets.length === 0}
            className="px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export Timesheets CSV
          </button>
        </div>
      </div>

      {/* Timesheets Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 text-[11px] font-semibold text-slate-500">
                <th className="py-3 px-3">Date</th>
                <th className="py-3 px-3">Employee</th>
                <th className="py-3 px-3" title="Windows PC / Agent Startup & Shutdown">
                  System Login / Logout
                </th>
                <th className="py-3 px-3" title="First & Last Verified Employee Input">
                  First / Last Activity
                </th>
                <th className="py-3 px-3 text-center">Sessions</th>
                <th className="py-3 px-3 text-right">Total Tracked</th>
                <th className="py-3 px-3 text-right">Active</th>
                <th className="py-3 px-3 text-right">Idle</th>
                <th className="py-3 px-3 text-right">Break</th>
                <th className="py-3 px-3 text-right">Offline</th>
                <th className="py-3 px-3">Attendance</th>
                <th className="py-3 px-3">Calc. Status</th>
                <th className="py-3 px-3 text-right">Review</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredTimesheets.length === 0 ? (
                <tr>
                  <td colSpan={13} className="py-10 text-center text-slate-500">
                    No timesheet records found for the selected filter.
                  </td>
                </tr>
              ) : (
                filteredTimesheets.map((ts) => {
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
                      <td className="py-3 px-3 font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                        {formatTimeShort(ts.systemLoginAt)} → {formatTimeShort(ts.systemLogoutAt)}
                      </td>
                      <td className="py-3 px-3 font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                        {formatTimeShort(ts.firstActivityAt)} → {formatTimeShort(ts.lastActivityAt)}
                      </td>
                      <td className="py-3 px-3 text-center font-mono">{ts.sessionCount}</td>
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
                      <td className="py-3 px-3 text-right font-mono text-slate-500 tabular-nums">
                        {formatDurationHMS(ts.offlineSeconds)}
                      </td>
                      <td className="py-3 px-3">
                        <span className={getAttendanceStatusColor(ts.attendanceStatus)}>
                          {ts.attendanceStatus}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-slate-700 dark:text-slate-300">
                          {ts.calculationStatus}
                        </div>
                        {ts.correctionReason && (
                          <div
                            className="text-[10px] text-amber-600 truncate max-w-[130px]"
                            title={ts.correctionReason}
                          >
                            Audit: {ts.correctionReason}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => openCorrectionModal(ts)}
                          className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold flex items-center gap-1 ml-auto cursor-pointer"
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

      {/* Timesheet Correction & Audit Trail Dialog */}
      {editingTs && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 max-w-md w-full overflow-hidden shadow-xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Review & Correct Timesheet ({editingTs.date})
              </h3>
              <button
                type="button"
                onClick={() => setEditingTs(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCorrection} className="p-5 space-y-4 text-xs">
              {errorMsg && (
                <div className="p-2.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200">
                  {errorMsg}
                </div>
              )}

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Active (Mins)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={activeMins}
                    onChange={(e) => setActiveMins(Number(e.target.value))}
                    className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Idle (Mins)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={idleMins}
                    onChange={(e) => setIdleMins(Number(e.target.value))}
                    className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Break (Mins)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={breakMins}
                    onChange={(e) => setBreakMins(Number(e.target.value))}
                    className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Attendance Status
                  </label>
                  <select
                    value={attStatus}
                    onChange={(e) => setAttStatus(e.target.value as AttendanceStatus)}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  >
                    <option value="Present">Present</option>
                    <option value="Late Arrival">Late Arrival</option>
                    <option value="Early Departure">Early Departure</option>
                    <option value="Half Day">Half Day</option>
                    <option value="Absent">Absent</option>
                    <option value="Leave">Leave</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Calculation Status
                  </label>
                  <select
                    value={calcStatus}
                    onChange={(e) =>
                      setCalcStatus(e.target.value as TimesheetCalculationStatus)
                    }
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  >
                    <option value="Corrected">Corrected</option>
                    <option value="Finalized">Finalized</option>
                    <option value="In Progress">In Progress</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Mandatory Audit Trail Reason *
                </label>
                <textarea
                  required
                  rows={2}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g., Approved client site visit from 14:00 to 16:00 verified by Audit Partner"
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditingTs(null)}
                  className="px-4 py-2 rounded-lg text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-semibold cursor-pointer"
                >
                  Apply & Log Audit Trail
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
