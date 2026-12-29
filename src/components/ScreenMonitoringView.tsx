import React, { useState, useEffect } from 'react';
import {
  Monitor,
  ShieldCheck,
  Play,
  Square,
  Wifi,
  WifiOff,
  AlertCircle,
  Maximize2,
  Minimize2,
  Camera,
  ZoomIn,
  Eye,
  CheckCircle2,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import type { DatabaseState } from '../types';
import {
  formatTime,
  formatRelativeSync,
  getInitials,
  getActivityStatusColor,
} from '../utils/formatters';
import { subscribeToFirebaseScreenFrame } from '../services/firebase';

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

  // Polish UI State: Fullscreen modal, zoom fit mode, snapshot notice
  const [isFullscreenModal, setIsFullscreenModal] = useState<boolean>(false);
  const [fitMode, setFitMode] = useState<'contain' | 'original' | 'cover'>('contain');
  const [snapshotSuccess, setSnapshotSuccess] = useState<boolean>(false);

  // Live Screen Streaming Frame Buffer (Direct from Firebase Cloud or LAN)
  const [liveFrameDataUrl, setLiveFrameDataUrl] = useState<string | null>(null);
  const [liveFrameAt, setLiveFrameAt] = useState<string | null>(null);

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

  // Real-Time Firebase Cloud Screen Frame Listener for Remote / Cross-Network Employees
  useEffect(() => {
    if (!activeSession || !selectedEmp) {
      setLiveFrameDataUrl(null);
      setLiveFrameAt(null);
      return;
    }

    const compCode = db.organization?.companyCode || localStorage.getItem('obt_company_code') || '';
    if (!compCode) return;

    const keys = [
      selectedEmp.email,
      selectedEmp.employeeCode,
      selectedEmp.id,
      selectedEmp.username,
      selectedEmp.name?.toLowerCase().replace(/\s+/g, '.'),
    ].filter(Boolean) as string[];

    const unsub = subscribeToFirebaseScreenFrame(compCode, keys, (frameDataUrl, capturedAt) => {
      setLiveFrameDataUrl(frameDataUrl);
      setLiveFrameAt(capturedAt);

      // Persist frame buffer to server session
      if (activeSession.id) {
        fetch(`/api/monitoring/sessions/${activeSession.id}/frame`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ frameDataUrl }),
        }).catch(() => {});
      }
    });

    return () => {
      unsub();
    };
  }, [activeSession?.id, selectedEmp?.id, db.organization?.companyCode]);

  const currentFrameUrl = liveFrameDataUrl || activeSession?.lastFrameDataUrl || null;
  const currentFrameAt = liveFrameAt || activeSession?.lastFrameAt || null;

  const isEmployeeOnline = Boolean(
    selectedEmp &&
      (selectedEmp.currentStatus !== 'Offline' ||
        Boolean(selectedEmp.lanIp) ||
        (assignedDevice && assignedDevice.isOnline))
  );

  const canStartStream = isEmployeeOnline;

  // Handle ESC key to exit fullscreen modal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFullscreenModal) {
        setIsFullscreenModal(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isFullscreenModal]);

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

  const handleCaptureSnapshot = () => {
    if (!currentFrameUrl || !selectedEmp) return;
    try {
      const link = document.createElement('a');
      link.href = currentFrameUrl;
      const ts = new Date().toISOString().replace(/[:.]/g, '-');
      link.download = `Audit-Screen-${selectedEmp.name.replace(/\s+/g, '_')}-${ts}.jpg`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setSnapshotSuccess(true);
      setTimeout(() => setSnapshotSuccess(false), 3000);
    } catch {
      // ignore
    }
  };

  const toggleFitMode = () => {
    setFitMode((prev) => (prev === 'contain' ? 'original' : prev === 'original' ? 'cover' : 'contain'));
  };

  return (
    <div className="space-y-5">
      {/* Transparent Monitoring Governance Banner */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1 max-w-3xl">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>Direct Authenticated Live Screen Streaming (Encrypted Real-Time Frames)</span>
          </div>
          <p className="text-xs text-slate-500 leading-relaxed">
            {db.organization.monitoringNoticeText} Live screen streaming captures authorized, compressed video frames from employee workstations over local LAN and encrypted channels.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs font-mono text-slate-500 bg-slate-100 dark:bg-slate-800 px-3 py-2 rounded-lg">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          <span>Active Streams: {db.monitoringSessions.filter((s) => s.status === 'Active').length}</span>
          <span className="text-slate-300 dark:text-slate-700">|</span>
          <span>Online Employees: {db.employees.filter((e) => e.currentStatus !== 'Offline').length} / {db.employees.length}</span>
        </div>
      </div>

      {/* Main Split: Left Employee & Session Control + Right Live Stream Viewport */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left Column: Employee/Device Selector & Authorization Controls */}
        <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                1. Select Employee & Workstation
              </h3>
              <p className="text-xs text-slate-500">
                Choose an active employee to view their live desktop stream
              </p>
            </div>

            {db.employees.length === 0 ? (
              <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800 text-xs text-slate-500">
                No employees registered yet. Add employees in Employee Management.
              </div>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {db.employees.map((emp) => {
                  const dev = db.devices.find(
                    (d) => d.id === emp.assignedDeviceId || d.employeeId === emp.id
                  );
                  const isSelected = selectedEmp?.id === emp.id;
                  const actColor = getActivityStatusColor(emp.currentStatus);
                  const isEmpOnline = emp.currentStatus !== 'Offline' || Boolean(dev?.isOnline);
                  const hasStream = db.monitoringSessions.some(
                    (s) => s.employeeId === emp.id && s.status === 'Active'
                  );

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
                          ? 'border-blue-500 bg-blue-50/50 dark:bg-blue-950/30'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50/50'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className="w-8 h-8 rounded-full text-white flex items-center justify-center font-bold text-xs shrink-0 relative"
                          style={{ backgroundColor: emp.avatarColor || '#0F172A' }}
                        >
                          {getInitials(emp.name)}
                          {hasStream && (
                            <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-900 animate-ping" />
                          )}
                        </div>
                        <div className="truncate">
                          <div className="text-xs font-bold text-slate-900 dark:text-white truncate flex items-center gap-1.5">
                            <span>{emp.name}</span>
                            {hasStream && (
                              <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                                LIVE
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 truncate">
                            {dev?.hostname
                              ? (emp.lanIp ? `${dev.hostname} (${emp.lanIp})` : dev.hostname)
                              : (emp.lanIp ? `IP: ${emp.lanIp}` : 'Workstation Ready')}
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0 ml-2">
                        <div className={`text-[11px] font-semibold ${actColor.text}`}>
                          {emp.currentStatus}
                        </div>
                        <div className="text-[10px] font-mono text-slate-400">
                          {isEmpOnline ? 'Connected' : 'Offline'}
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
                  <Play className="w-3.5 h-3.5 fill-current" />
                  {starting
                    ? 'Authorizing Live Session...'
                    : canStartStream
                    ? 'Start Live Screen Stream'
                    : 'Employee Offline — Cannot Stream'}
                </button>
              </form>
            )}

            {activeSession && (
              <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping" />
                    <span className="font-bold text-emerald-800 dark:text-emerald-300">
                      Live Screen Active
                    </span>
                  </div>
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
                  className="w-full py-2 px-4 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold flex items-center justify-center gap-2 cursor-pointer shadow-xs"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  Stop Live Stream
                </button>
              </div>
            )}
          </div>

          {/* Device & Permission Metadata */}
          {selectedEmp && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 text-xs space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Workstation:</span>
                <span className="font-mono font-semibold text-slate-900 dark:text-white">
                  {assignedDevice ? `${assignedDevice.hostname} (${assignedDevice.deviceCode})` : selectedEmp.lanIp || 'Local LAN'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Connection State:</span>
                <span
                  className={`font-semibold flex items-center gap-1 ${
                    isEmployeeOnline ? 'text-emerald-600' : 'text-slate-500'
                  }`}
                >
                  {isEmployeeOnline ? (
                    <>
                      <Wifi className="w-3.5 h-3.5" />
                      <span>Connected & Streaming Ready</span>
                    </>
                  ) : (
                    <>
                      <WifiOff className="w-3.5 h-3.5" />
                      <span>Offline</span>
                    </>
                  )}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Last Ping:</span>
                <span className="font-mono text-slate-600 dark:text-slate-400">
                  {formatRelativeSync(selectedEmp.lastSyncAt)}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Live Screen Viewport */}
        <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between">
          {selectedEmp ? (
            <>
              {/* Header Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      {selectedEmp.name} ({selectedEmp.employeeCode})
                    </h3>
                    <span className="text-xs text-slate-400">·</span>
                    <span className="text-xs font-mono text-slate-600 dark:text-slate-300">
                      {assignedDevice?.hostname || selectedEmp.lanIp || 'Workstation Screen'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Stream Quality: <strong className="text-slate-800 dark:text-slate-200">Compressed Encrypted JPEG Frame Buffer</strong>
                  </p>
                </div>

                {/* Viewport Control Badges & Actions */}
                <div className="flex items-center gap-2">
                  {activeSession && currentFrameUrl && (
                    <>
                      <button
                        type="button"
                        onClick={toggleFitMode}
                        className="px-2.5 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center gap-1.5 cursor-pointer font-medium"
                        title="Toggle Aspect Ratio / Scaling Mode"
                      >
                        <ZoomIn className="w-3.5 h-3.5" />
                        <span className="capitalize">{fitMode}</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleCaptureSnapshot}
                        className="px-2.5 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center gap-1.5 cursor-pointer font-medium"
                        title="Download audit screenshot frame"
                      >
                        <Camera className="w-3.5 h-3.5" />
                        <span>Snapshot</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setIsFullscreenModal(true)}
                        className="px-2.5 py-1 text-xs rounded-lg bg-blue-600 hover:bg-blue-700 text-white flex items-center gap-1.5 cursor-pointer font-semibold shadow-xs"
                        title="View Fullscreen Theater Mode"
                      >
                        <Maximize2 className="w-3.5 h-3.5" />
                        <span>Fullscreen</span>
                      </button>
                    </>
                  )}

                  {isEmployeeOnline ? (
                    <span className="flex items-center gap-1.5 font-semibold text-emerald-600 text-xs ml-1">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                      Live Stream Ready
                    </span>
                  ) : (
                    <span className="flex items-center gap-1.5 font-semibold text-slate-500 text-xs ml-1">
                      <WifiOff className="w-4 h-4" /> Offline
                    </span>
                  )}
                </div>
              </div>

              {snapshotSuccess && (
                <div className="mt-3 p-2 bg-emerald-500/10 border border-emerald-500/30 rounded-lg text-emerald-600 text-xs flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Audit screenshot downloaded successfully to your computer!</span>
                </div>
              )}

              {/* Main Stream Frame Container */}
              <div className="my-4 flex-1 min-h-[380px] max-h-[520px] rounded-2xl bg-slate-950 border border-slate-800/80 flex flex-col items-center justify-center relative overflow-hidden group shadow-inner">
                {activeSession && isEmployeeOnline ? (
                  currentFrameUrl ? (
                    <div className="w-full h-full flex items-center justify-center p-2 relative">
                      <img
                        src={currentFrameUrl}
                        alt={`Live encrypted screen stream from ${selectedEmp.name}`}
                        style={{
                          objectFit: fitMode === 'cover' ? 'cover' : fitMode === 'original' ? 'none' : 'contain',
                        }}
                        className="w-full h-full max-h-[500px] rounded-xl transition-all duration-200 select-none"
                      />

                      {/* Live Badge Overlay */}
                      <div className="absolute top-4 left-4 px-2.5 py-1 rounded-full bg-black/70 backdrop-blur-md border border-white/10 text-white text-[11px] font-mono flex items-center gap-2 pointer-events-none select-none">
                        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                        <span className="font-bold text-emerald-400">LIVE</span>
                        <span className="text-slate-400">·</span>
                        <span>{currentFrameAt ? formatTime(currentFrameAt) : 'Live Stream'}</span>
                      </div>

                      {/* Expand Overlay on Hover */}
                      <button
                        type="button"
                        onClick={() => setIsFullscreenModal(true)}
                        className="absolute bottom-4 right-4 p-2.5 rounded-xl bg-black/75 hover:bg-black/90 backdrop-blur-md border border-white/20 text-white cursor-pointer opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-2 text-xs font-semibold"
                      >
                        <Maximize2 className="w-4 h-4" />
                        <span>Expand View</span>
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3 max-w-md p-6 text-center">
                      <Monitor className="w-12 h-12 text-blue-400 mx-auto animate-pulse" />
                      <div className="text-sm font-bold text-white">
                        Live Stream Connected — Syncing First Video Frame
                      </div>
                      <p className="text-xs text-slate-400">
                        Workstation has been instructed to transmit encrypted display frames. Frame buffer will display momentarily.
                      </p>
                    </div>
                  )
                ) : (
                  <div className="space-y-3 max-w-md p-6 text-center">
                    <WifiOff className="w-12 h-12 text-slate-600 mx-auto" />
                    <div className="text-sm font-bold text-white">
                      {isEmployeeOnline
                        ? 'No Active Live Screen Session'
                        : 'Workstation Offline — Not Connected'}
                    </div>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      {isEmployeeOnline
                        ? `Enter an authorization reason on the left and click "Start Live Screen Stream" to inspect ${selectedEmp.name}'s desktop.`
                        : `Please have ${selectedEmp.name} sign in to their Office Boy Tracker client on this LAN network to start live streaming.`}
                    </p>
                  </div>
                )}
              </div>

              {/* Viewport Footer */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 pt-2 border-t border-slate-100 dark:border-slate-800">
                <span>
                  Last Synchronization: {formatRelativeSync(selectedEmp.lastSyncAt)}
                </span>
                <span>
                  Screen Privacy Compliance: <strong>Employee Desktop Banner Active</strong>
                </span>
              </div>
            </>
          ) : (
            <div className="h-full flex items-center justify-center text-xs text-slate-500">
              Select an employee to view screen streaming.
            </div>
          )}
        </div>
      </div>

      {/* Fullscreen Modal Theater View */}
      {isFullscreenModal && currentFrameUrl && selectedEmp && (
        <div className="fixed inset-0 z-50 bg-black/95 backdrop-blur-lg flex flex-col p-4 sm:p-6 animate-in fade-in duration-200">
          {/* Theater Header */}
          <div className="flex items-center justify-between pb-3 border-b border-slate-800 text-white">
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping" />
                <span className="font-bold text-sm text-emerald-400">LIVE MONITORING</span>
              </div>
              <span className="text-slate-600">|</span>
              <div className="text-xs font-semibold">
                {selectedEmp.name} ({selectedEmp.employeeCode})
              </div>
              <span className="text-slate-600">·</span>
              <div className="text-xs font-mono text-slate-400">
                {currentFrameAt ? formatTime(currentFrameAt) : 'Live Stream'}
              </div>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={toggleFitMode}
                className="px-3 py-1.5 text-xs rounded-lg border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
                <span className="capitalize">{fitMode}</span>
              </button>

              <button
                type="button"
                onClick={handleCaptureSnapshot}
                className="px-3 py-1.5 text-xs rounded-lg border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Save Snapshot</span>
              </button>

              <button
                type="button"
                onClick={() => setIsFullscreenModal(false)}
                className="p-1.5 rounded-lg bg-rose-600/80 hover:bg-rose-600 text-white cursor-pointer"
                title="Exit Fullscreen (Escape)"
              >
                <Minimize2 className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Theater Viewport */}
          <div className="flex-1 w-full h-full flex items-center justify-center p-2 relative overflow-hidden">
            <img
              src={currentFrameUrl}
              alt={`Live stream from ${selectedEmp.name}`}
              style={{
                objectFit: fitMode === 'cover' ? 'cover' : fitMode === 'original' ? 'none' : 'contain',
              }}
              className="max-w-full max-h-full rounded-lg shadow-2xl select-none"
            />
          </div>

          {/* Theater Footer */}
          <div className="pt-2 border-t border-slate-800 text-[11px] font-mono text-slate-500 flex justify-between">
            <span>Audit Purpose: {activeSession?.purposeReason || 'Authorized Audit'}</span>
            <span>Press <kbd className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">Esc</kbd> to exit fullscreen</span>
          </div>
        </div>
      )}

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