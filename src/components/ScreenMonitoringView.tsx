import React, { useState } from 'react';
import {
  Monitor,
  ShieldCheck,
  Play,
  Square,
  Wifi,
  WifiOff,
  AlertCircle,
} from 'lucide-react';
import type { DatabaseState } from '../types';
import {
  formatTime,
  formatRelativeSync,
  getInitials,
  getActivityStatusColor,
} from '../utils/formatters';

interface ScreenMonitoringViewProps {
  db: DatabaseState;
  onStartMonitoringSession: (employeeId: string, purposeReason: string) => Promise<void>;
  onStopMonitoringSession: (sessionId: string) => Promise<void>;
}

export const ScreenMonitoringView: React.FC<ScreenMonitoringViewProps> = ({
  db,
  onStartMonitoringSession,
  onStopMonitoringSession,
}) => {
  const [selectedEmpId, setSelectedEmpId] = useState<string>(db.employees[0]?.id || '');
  const [purposeReason, setPurposeReason] = useState<string>(
    'Authorized Audit Quality & Workflow Verification'
  );
  const [acknowledgedPolicy, setAcknowledgedPolicy] = useState<boolean>(true);
  const [starting, setStarting] = useState<boolean>(false);
  const [sessionError, setSessionError] = useState<string | null>(null);

  const selectedEmp =
    db.employees.find((e) => e.id === selectedEmpId) || db.employees[0] || null;
  const assignedDevice = selectedEmp
    ? db.devices.find(
        (d) => d.id === selectedEmp.assignedDeviceId || d.employeeId === selectedEmp.id
      )
    : null;

  const activeSession = selectedEmp
    ? db.monitoringSessions.find(
        (s) => s.employeeId === selectedEmp.id && s.status === 'Active'
      )
    : null;

  const canStartStream = Boolean(
    selectedEmp &&
      assignedDevice &&
      assignedDevice.enrollmentStatus === 'Active' &&
      assignedDevice.isAuthorized &&
      assignedDevice.isOnline
  );

  const handleStart = async (e: React.FormEvent) => {
    e.preventDefault();
    setSessionError(null);
    if (!selectedEmp || !purposeReason.trim() || !acknowledgedPolicy) return;
    setStarting(true);
    try {
      await onStartMonitoringSession(selectedEmp.id, purposeReason.trim());
    } catch (err) {
      setSessionError(
        err instanceof Error ? err.message : 'Unable to start live screen monitoring session.'
      );
    } finally {
      setStarting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Transparent Monitoring Governance Banner */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1 max-w-3xl">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>Direct Authenticated Live Screen Streaming (No Simulated Connections)</span>
          </div>
          <p className="text-xs text-slate-500 leading-relaxed">
            {db.organization.monitoringNoticeText} Live screen streaming requires an enrolled, active Windows C#/.NET agent connected over HTTPS/WSS. The system never simulates a computer connection when the Windows agent is offline.
          </p>
        </div>

        <div className="text-xs font-mono text-slate-500 bg-slate-100 dark:bg-slate-800 px-3 py-2 rounded-lg">
          Connected Windows Agents: {db.devices.filter((d) => d.isOnline && d.isAuthorized).length} / {db.devices.length}
        </div>
      </div>

      {/* Main Split: Left Employee & Session Control + Right Live Stream Viewport */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left Column: Employee/Device Selector & Authorization Controls */}
        <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                1. Select Employee & Registered Windows Computer
              </h3>
              <p className="text-xs text-slate-500">
                Verify real-time Windows agent connectivity before initiating a session
              </p>
            </div>

            {db.employees.length === 0 ? (
              <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800 text-xs text-slate-500">
                No employees registered yet. Add employees and enroll their Windows computers in Employee Management.
              </div>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {db.employees.map((emp) => {
                  const dev = db.devices.find(
                    (d) => d.id === emp.assignedDeviceId || d.employeeId === emp.id
                  );
                  const isSelected = selectedEmp?.id === emp.id;
                  const actColor = getActivityStatusColor(emp.currentStatus);

                  return (
                    <button
                      key={emp.id}
                      type="button"
                      onClick={() => {
                        setSelectedEmpId(emp.id);
                        setSessionError(null);
                      }}
                      className={`w-full p-3 rounded-xl border text-left transition-colors flex items-center justify-between cursor-pointer ${
                        isSelected
                          ? 'border-slate-900 dark:border-white bg-slate-50 dark:bg-slate-800'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50/50'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className="w-8 h-8 rounded-full text-white flex items-center justify-center font-bold text-xs shrink-0"
                          style={{ backgroundColor: emp.avatarColor || '#0F172A' }}
                        >
                          {getInitials(emp.name)}
                        </div>
                        <div className="truncate">
                          <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {emp.name}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 truncate">
                            {dev ? `${dev.hostname} (${dev.deviceCode})` : 'No Windows computer enrolled'}
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0 ml-2">
                        <div className={`text-[11px] font-semibold ${actColor.text}`}>
                          {emp.currentStatus}
                        </div>
                        <div className="text-[10px] font-mono text-slate-400">
                          {dev?.isOnline && dev?.isAuthorized ? 'Agent Connected' : 'Agent Offline'}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {sessionError && (
              <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{sessionError}</span>
              </div>
            )}

            {/* Authorization Form */}
            {selectedEmp && !activeSession && (
              <form onSubmit={handleStart} className="space-y-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    2. Authorization Purpose / Audit Reason *
                  </label>
                  <input
                    type="text"
                    required
                    value={purposeReason}
                    onChange={(e) => setPurposeReason(e.target.value)}
                    placeholder="Enter administrative reason for session..."
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  />
                </div>

                <label className="flex items-start gap-2 text-slate-600 dark:text-slate-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={acknowledgedPolicy}
                    onChange={(e) => setAcknowledgedPolicy(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300"
                  />
                  <span>
                    I confirm this session complies with organization policy and that an active monitoring indicator will be displayed on the employee&apos;s Windows desktop.
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={starting || !acknowledgedPolicy || !purposeReason.trim() || !canStartStream}
                  className="w-full py-2.5 px-4 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-semibold flex items-center justify-center gap-2 hover:bg-slate-800 disabled:opacity-40 transition-colors cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  {starting
                    ? 'Authorizing Session...'
                    : canStartStream
                    ? 'Start Authorized Monitoring Session'
                    : 'Windows Agent Offline — Cannot Stream'}
                </button>
              </form>
            )}

            {activeSession && (
              <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-emerald-800 dark:text-emerald-300">
                    Monitoring Session Active
                  </span>
                  <span className="font-mono text-[11px] text-emerald-700">
                    Employee Notified
                  </span>
                </div>
                <p className="text-emerald-700 dark:text-emerald-300">
                  Reason: {activeSession.purposeReason}
                </p>
                <button
                  type="button"
                  onClick={() => onStopMonitoringSession(activeSession.id)}
                  className="w-full py-2 px-4 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5" />
                  Stop Monitoring Session
                </button>
              </div>
            )}
          </div>

          {/* Device & Permission Metadata */}
          {selectedEmp && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 text-xs space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Device Hostname:</span>
                <span className="font-mono font-semibold text-slate-900 dark:text-white">
                  {assignedDevice ? `${assignedDevice.hostname} (${assignedDevice.deviceCode})` : 'Unassigned'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Enrollment Status:</span>
                <span
                  className={`font-semibold ${
                    assignedDevice?.enrollmentStatus === 'Active'
                      ? 'text-emerald-600'
                      : 'text-amber-600'
                  }`}
                >
                  {assignedDevice ? assignedDevice.enrollmentStatus : 'Not Registered'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Last Agent Heartbeat:</span>
                <span className="font-mono text-slate-600 dark:text-slate-400">
                  {formatRelativeSync(assignedDevice?.lastHeartbeatAt || selectedEmp.lastSyncAt)}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Live Screen Viewport */}
        <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between">
          {selectedEmp ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      {selectedEmp.name} ({selectedEmp.employeeCode})
                    </h3>
                    <span className="text-xs text-slate-400">·</span>
                    <span className="text-xs font-mono text-slate-600 dark:text-slate-300">
                      {assignedDevice
                        ? `${assignedDevice.hostname} (${assignedDevice.osVersion})`
                        : 'No Windows Computer Assigned'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Device Credential State:{' '}
                    <strong className="text-slate-800 dark:text-slate-200">
                      {assignedDevice
                        ? `${assignedDevice.enrollmentStatus} (${assignedDevice.deviceCode})`
                        : 'Enroll computer in Employee Management'}
                    </strong>
                  </p>
                </div>

                <div className="flex items-center gap-3 text-xs">
                  {assignedDevice?.isOnline && assignedDevice?.isAuthorized ? (
                    <span className="flex items-center gap-1.5 font-semibold text-emerald-600">
                      <Wifi className="w-4 h-4" /> Windows Agent Connected
                    </span>
                  ) : (
                    <span className="flex items-center gap-1.5 font-semibold text-slate-500">
                      <WifiOff className="w-4 h-4" /> No Windows Agent Connected
                    </span>
                  )}
                </div>
              </div>

              {/* Screen Stream Frame */}
              <div className="my-4 flex-1 min-h-[340px] rounded-xl bg-slate-950 border border-slate-800 flex flex-col items-center justify-center p-6 text-center relative overflow-hidden">
                {activeSession && assignedDevice?.isOnline ? (
                  activeSession.lastFrameDataUrl ? (
                    <img
                      src={activeSession.lastFrameDataUrl}
                      alt={`Encrypted live screen stream from ${assignedDevice.hostname}`}
                      className="max-w-full max-h-[420px] rounded-lg border border-slate-800 object-contain"
                    />
                  ) : (
                    <div className="space-y-3 max-w-md">
                      <Monitor className="w-10 h-10 text-emerald-400 mx-auto" />
                      <div className="text-sm font-bold text-white">
                        Authorized Session Active — Waiting for Encrypted Frame Buffer
                      </div>
                      <p className="text-xs text-slate-400">
                        Connected Windows agent on <code className="font-mono text-slate-200">{assignedDevice.hostname}</code> has been notified to transmit frames to <code className="font-mono text-slate-200">POST /api/agent/screen-frame</code>.
                      </p>
                    </div>
                  )
                ) : (
                  <div className="space-y-3 max-w-md">
                    <WifiOff className="w-10 h-10 text-slate-500 mx-auto" />
                    <div className="text-sm font-bold text-white">
                      {assignedDevice?.isOnline
                        ? 'No Active Screen Monitoring Session'
                        : 'No Windows Agent Connected — Workstation Offline'}
                    </div>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      {assignedDevice?.isOnline
                        ? `Enter an administrative audit reason on the left to initiate an encrypted screen monitoring session for ${selectedEmp.name}.`
                        : `Office Boy Tracker does not simulate computer connections. Deploy and start the C#/.NET Windows Agent on ${
                            assignedDevice ? assignedDevice.hostname : "the employee's Windows PC"
                          } with its unique X-Device-ID and X-Device-Secret credentials to enable live streaming.`}
                    </p>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 pt-2 border-t border-slate-100 dark:border-slate-800">
                <span>
                  Last Synchronization: {formatRelativeSync(selectedEmp.lastSyncAt)}
                </span>
                <span>
                  Session Audit Logging: <strong>Enabled (Mandatory)</strong>
                </span>
              </div>
            </>
          ) : (
            <div className="h-full flex items-center justify-center text-xs text-slate-500">
              Register an employee and Windows computer to manage live screen monitoring.
            </div>
          )}
        </div>
      </div>

      {/* Monitoring Session Audit Log */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3">
          Authorized Screen Monitoring Session Log ({db.monitoringSessions.length})
        </h3>
        {db.monitoringSessions.length === 0 ? (
          <div className="text-xs text-slate-500 py-6 text-center">
            No screen monitoring sessions have been initiated yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-3">Session ID</th>
                  <th className="py-2.5 px-3">Employee</th>
                  <th className="py-2.5 px-3">Authorized By</th>
                  <th className="py-2.5 px-3">Purpose / Reason</th>
                  <th className="py-2.5 px-3">Employee Notified</th>
                  <th className="py-2.5 px-3">Started At</th>
                  <th className="py-2.5 px-3">Ended At</th>
                  <th className="py-2.5 px-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {db.monitoringSessions.map((s) => {
                  const emp = db.employees.find((e) => e.id === s.employeeId);
                  return (
                    <tr key={s.id}>
                      <td className="py-2.5 px-3 font-mono">{s.id}</td>
                      <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-white">
                        {emp ? emp.name : s.employeeId}
                      </td>
                      <td className="py-2.5 px-3">{s.adminName}</td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                        {s.purposeReason}
                      </td>
                      <td className="py-2.5 px-3 text-emerald-600 font-semibold">
                        {s.employeeNotified ? 'Yes (Desktop Banner)' : 'No'}
                      </td>
                      <td className="py-2.5 px-3 font-mono">{formatTime(s.startedAt)}</td>
                      <td className="py-2.5 px-3 font-mono">{formatTime(s.endedAt)}</td>
                      <td className="py-2.5 px-3 font-semibold">{s.status}</td>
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
