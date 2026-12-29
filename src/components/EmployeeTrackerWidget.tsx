import { version as appVersion } from '../../package.json';
import { boundedSample, LanRetry } from '../utils/lan-recovery';
import { businessDate, type Schedule } from '../utils/business-time';
import React, { useState, useEffect, useRef } from 'react';
import {
  Play,
  Coffee,
  Power,
  Minus,
  Square,
  X,
  Radio,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Building2,
  Wifi,
  MousePointerClick,
  Keyboard,
  AppWindow,
  Activity,
  Bell,
  Minimize2,
  FileText,
  Users,
  Award,
} from 'lucide-react';
import type { Employee, EmployeeActivityStatus } from '../types';
import { getInitials } from '../utils/formatters';
import { EmployeeDayReportCard } from './EmployeeDayReportCard';
import {
  syncEmployeeSessionToFirebase,
  subscribeToFirebaseMonitoringRequest,
  uploadFirebaseScreenFrame,
} from '../services/firebase';

export interface EmployeeSessionData {
  id: string;
  name: string;
  employeeCode: string;
  departmentName: string;
  designation: string;
  serverUrl: string;
  shiftToken?: string;
  shutdownToken?: string;
  sessionStartedAt: string;
  schedule?: Schedule;
  businessDate?: string;
  counters?: { activeSeconds: number; idleSeconds: number; breakSeconds: number };
  avatarColor?: string;
  companyCode?: string;
  email?: string;
  hostname?: string;
}

interface EmployeeTrackerWidgetProps {
  session: EmployeeSessionData;
  onLogout: () => void;
  onSwitchUser?: () => void;
}

export const EmployeeTrackerWidget: React.FC<EmployeeTrackerWidgetProps> = ({
  session,
  onLogout,
  onSwitchUser,
}) => {
  const [machineHostname, setMachineHostname] = useState<string>(session.hostname || '');
  const [status, setStatus] = useState<EmployeeActivityStatus>('Active');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [serverOnline, setServerOnline] = useState(false);
  const [lastSyncTime, setLastSyncTime] = useState<string>('Just now');
  const [endingShift, setEndingShift] = useState(false);
  const [isScreenMonitored, setIsScreenMonitored] = useState(false);
  const [showReportCard, setShowReportCard] = useState(false);

  // Auto-detect actual machine computer hostname from OS
  useEffect(() => {
    if (window.electronAPI?.getHostname) {
      window.electronAPI.getHostname().then((h) => {
        if (h) setMachineHostname(h.trim().toUpperCase());
      }).catch(() => { });
    }
  }, []);

  // Live Calculated Telemetry State
  const [sessionClicks, setSessionClicks] = useState(0);
  const [sessionKeys, setSessionKeys] = useState(0);
  const [activeAppName, setActiveAppName] = useState('Desktop Workplace');
  const [activeExeName, setActiveExeName] = useState('explorer.exe');
  const [activeWinTitle, setActiveWinTitle] = useState('');
  const [idleSeconds, setIdleSeconds] = useState(0);

  // Production Tracking State
  const [isProductionActive, setIsProductionActive] = useState(false);
  const [productiveApps, setProductiveApps] = useState<Array<{ executableName: string; applicationName: string }>>([]);
  const productiveAppsRef = useRef<Array<{ executableName: string; applicationName: string }>>([]);
  productiveAppsRef.current = productiveApps;
  const productionStartedRef = useRef(false);
  const initialNotifSentRef = useRef(false);

  // High-reliability telemetry & screen monitoring references
  const isScreenMonitoredRef = useRef(false);
  const lanInput = useRef({ clicks: 0, keys: 0 });
  const retry = useRef(new LanRetry());
  const lastHeartbeatTimeRef = useRef<number>(Date.now());

  const statusRef = useRef<EmployeeActivityStatus>('Active');
  statusRef.current = status;
  const activeSecondsRef = useRef<number>(0);
  const idleSecondsRef = useRef<number>(0);
  const breakSecondsRef = useRef<number>(0);
  const handleToggleBreakRef = useRef<() => Promise<void>>(async () => {});
  const handleEndShiftRef = useRef<() => Promise<void>>(async () => {});
  const activeServerUrlRef = useRef<string>(session.serverUrl);
  activeServerUrlRef.current = session.serverUrl;

  // Fallback / in-window user input listeners
  const localClicksRef = React.useRef(0);
  const localKeysRef = React.useRef(0);
  const lastFirebaseSyncRef = useRef(0);
  const lastReportedStatusRef = useRef<string>('Active');

  const employeeKeys = React.useMemo(() => {
    return [
      session.email,
      session.employeeCode,
      session.id,
      session.name?.toLowerCase().replace(/\s+/g, '.'),
    ].filter(Boolean) as string[];
  }, [session.email, session.employeeCode, session.id, session.name]);

  // Cross-Network Cloud Live Screen Monitoring Request Listener
  useEffect(() => {
    const compCode = session.companyCode || localStorage.getItem('obt_company_code') || '';
    if (!compCode || employeeKeys.length === 0) return;

    const unsub = subscribeToFirebaseMonitoringRequest(compCode, employeeKeys, (active) => {
      isScreenMonitoredRef.current = active;
      setIsScreenMonitored(active);
    });

    return () => {
      unsub();
    };
  }, [session.companyCode, employeeKeys]);

  // High-Frequency Live Screen Streaming Loop (Transmits compressed JPEG frame every 2.5s when monitored)
  useEffect(() => {
    if (!isScreenMonitored) return;

    let isStreaming = true;
    const captureAndUpload = async () => {
      if (!isStreaming || !isScreenMonitoredRef.current) return;
      if (window.electronAPI?.captureScreenFrame) {
        try {
          const frame = await window.electronAPI.captureScreenFrame();
          if (frame && isStreaming) {
            const compCode = session.companyCode || localStorage.getItem('obt_company_code') || '';
            if (compCode) {
              await uploadFirebaseScreenFrame(compCode, employeeKeys, frame);
            }
          }
        } catch (err) {
          console.warn('[Screen Stream Frame Capture Error]', err);
        }
      }
    };

    // Capture first frame immediately
    captureAndUpload();
    // Subsequent frame captures every 2.5 seconds
    const streamInterval = setInterval(captureAndUpload, 2500);

    return () => {
      isStreaming = false;
      clearInterval(streamInterval);
    };
  }, [isScreenMonitored, session.companyCode, employeeKeys]);

  useEffect(() => {
    const handleClick = () => {
      localClicksRef.current += 1;
      setSessionClicks((prev) => prev + 1);
    };
    const handleKeyDown = () => {
      localKeysRef.current += 1;
      setSessionKeys((prev) => prev + 1);
    };

    window.addEventListener('click', handleClick, true);
    window.addEventListener('keydown', handleKeyDown, true);

    return () => {
      window.removeEventListener('click', handleClick, true);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, []);

  // Enter small floating widget mode for employee shift timer
  useEffect(() => {
    if (window.electronAPI?.setWidgetMode) {
      window.electronAPI.setWidgetMode(true);
    }
    return () => {
      if (window.electronAPI?.setWidgetMode) {
        window.electronAPI.setWidgetMode(false);
      }
    };
  }, []);

  // Fetch productive applications from server to detect when productive apps start
  useEffect(() => {
    const fetchProductiveApps = async () => {
      try {
        const targetUrl = (session.serverUrl || '').replace(/\/+$/, '');
        if (!targetUrl || targetUrl.toLowerCase().includes('firebase')) return;
        const res = await fetch(`${targetUrl}/api/application-categories`);
        if (res.ok) {
          const list = await res.json();
          if (Array.isArray(list)) {
            const prod = list
              .filter((c: any) => c.productivity === 'Productive')
              .map((c: any) => ({
                executableName: (c.executableName || '').toLowerCase().trim(),
                applicationName: (c.applicationName || '').toLowerCase().trim(),
              }));
            setProductiveApps(prod);
          }
        }
      } catch { }
    };
    fetchProductiveApps();
    const interval = setInterval(fetchProductiveApps, 20000);
    return () => clearInterval(interval);
  }, [session.serverUrl]);

  // Initial login notification & System Tray action listener
  useEffect(() => {
    if (!initialNotifSentRef.current) {
      initialNotifSentRef.current = true;
      window.electronAPI?.showNotification({
        title: 'Office Boy Tracker',
        body: `Logged in as ${session.name} (${session.employeeCode}). Telemetry running in background and System Tray.`,
      });
      window.electronAPI?.updateTrayStatus({
        employeeId: session.id,
        shiftToken: session.shiftToken, shutdownToken: session.shutdownToken,
        sessionStartedAt: session.sessionStartedAt,
        employeeName: session.name,
        employeeCode: session.employeeCode,
        serverUrl: session.serverUrl,
        status: 'Active',
        activeApp: 'Desktop Workplace',
        productionActive: false,
      });

    }

    if (window.electronAPI?.onTrayAction) {
      const cleanup = window.electronAPI.onTrayAction((action) => {
        if (action === 'toggle-break') {
          handleToggleBreakRef.current();
        } else if (action === 'end-shift') {
          handleEndShiftRef.current();
        }
      });
      return cleanup;
    }
  }, [session.name, session.employeeCode]);

  // Track live active/idle/break seconds without counting offline/sleep gaps, persisted per calendar day
  const endingRef = useRef(false);
  const [endFailed, setEndFailed] = useState(false);
  const day = session.businessDate || businessDate(session.sessionStartedAt, session.schedule);
  const dailyCounterKey = `obt_shift_${session.companyCode || ''}_${session.id}_${day}`;
  const elapsedSecondsRef = useRef(0);
  const lastTickMsRef = useRef<number>(Date.now());
  const lastPersistTickRef = useRef<number>(0);

  // Use the login business date even when a shift crosses local midnight.
  useEffect(() => {
    try {
      const todayKey = day;
      retry.current.reset();
      lanInput.current = { clicks: 0, keys: 0 };
      const raw = localStorage.getItem(dailyCounterKey);
      activeSecondsRef.current = session.counters?.activeSeconds || 0;
      idleSecondsRef.current = session.counters?.idleSeconds || 0;
      breakSecondsRef.current = session.counters?.breakSeconds || 0;
      elapsedSecondsRef.current = activeSecondsRef.current + idleSecondsRef.current + breakSecondsRef.current;
      setElapsedSeconds(elapsedSecondsRef.current);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.date === todayKey) {
          if (parsed.sessionStartedAt === session.sessionStartedAt && Number.isSafeInteger(parsed.lanInput?.clicks)
            && Number.isSafeInteger(parsed.lanInput?.keys)) lanInput.current = parsed.lanInput;
          activeSecondsRef.current = Math.max(activeSecondsRef.current, Number(parsed.activeSeconds) || 0);
          idleSecondsRef.current = Math.max(idleSecondsRef.current, Number(parsed.idleSeconds) || 0);
          breakSecondsRef.current = Math.max(breakSecondsRef.current, Number(parsed.breakSeconds) || 0);
          const total = activeSecondsRef.current + idleSecondsRef.current + breakSecondsRef.current;
          elapsedSecondsRef.current = total;
          setElapsedSeconds(total);
        }
      }
    } catch {}
  }, [session.id, session.sessionStartedAt, dailyCounterKey]);

  useEffect(() => {

    lastTickMsRef.current = Date.now();
    const updateElapsed = () => {
      const nowDate = new Date();
      const nowMs = nowDate.getTime();
      const currentDay = day;
      if (endingRef.current) return;
      // Cap single tick delta at 5s so PC sleep/hibernation never adds offline hours to shift time
      const deltaSec = Math.min(5, Math.max(0, Math.round((nowMs - lastTickMsRef.current) / 1000)));
      lastTickMsRef.current = nowMs;
      if (deltaSec > 0) {
        if (statusRef.current === 'On Break') {
          breakSecondsRef.current += deltaSec;
        } else if (statusRef.current === 'Idle') {
          idleSecondsRef.current += deltaSec;
        } else if (statusRef.current === 'Active') {
          activeSecondsRef.current += deltaSec;
        }
        const total = activeSecondsRef.current + idleSecondsRef.current + breakSecondsRef.current;
        elapsedSecondsRef.current = total;
        setElapsedSeconds(total);

        if (nowMs - lastPersistTickRef.current >= 5000) {
          lastPersistTickRef.current = nowMs;
          try {
            localStorage.setItem(
              dailyCounterKey,
              JSON.stringify({
                date: currentDay, sessionStartedAt: session.sessionStartedAt, lanInput: lanInput.current,
                activeSeconds: activeSecondsRef.current,
                idleSeconds: idleSecondsRef.current,
                breakSeconds: breakSecondsRef.current,
              })
            );
          } catch {}
        }
      }
    };
    const timer = setInterval(updateElapsed, 1000);
    return () => clearInterval(timer);
  }, [session.sessionStartedAt, dailyCounterKey]);


  // Real-time Background Telemetry Heartbeat (Runs every 4 seconds for lively tracking)
  useEffect(() => {
    let disposed = false;
    let busy = false;
    let request: AbortController | undefined;
    const sendHeartbeat = async () => {
      if (busy || disposed || endingRef.current) return;
      busy = true;
      const nowCheck = Date.now();
      try {
        const nowMs = Date.now();
        // Cap deltaSec at 60s so background CPU spikes never drop work time, while sleep/shutdown gaps never inflate
        const deltaSec = lastHeartbeatTimeRef.current > 0
          ? Math.max(1, Math.min(60, Math.round((nowMs - lastHeartbeatTimeRef.current) / 1000)))
          : 4;
        lastHeartbeatTimeRef.current = nowMs;
        const targetUrl = (session.serverUrl || '').replace(/\/+$/, '');
        const local = targetUrl && !targetUrl.toLowerCase().includes('firebase');
        const due = local && nowCheck >= retry.current.retryAt;

        // Screen frame: ONLY capture if administrative session is active (drops network payload from 2MB to 0KB)
        let frameDataUrl: string | null = null;
        if (isScreenMonitoredRef.current && window.electronAPI?.captureScreenFrame) {
          frameDataUrl = await boundedSample(window.electronAPI.captureScreenFrame());
        }

        if (disposed || endingRef.current) return;
        if (frameDataUrl) {
          const compCode = session.companyCode || localStorage.getItem('obt_company_code') || '';
          if (compCode) {
            uploadFirebaseScreenFrame(compCode, employeeKeys, frameDataUrl).catch(() => { });
          }
        }

        let sysTelem: {
          clicks: number;
          keys: number;
          totalClicks: number;
          totalKeys: number;
          activeApplication: string;
          executableName: string;
          windowTitle: string;
          idleSeconds: number;
          openApps?: Array<{ app: string; exe: string; title: string }>;
        } | null = null;

        if (window.electronAPI?.getSystemTelemetry) {
          sysTelem = await boundedSample(window.electronAPI.getSystemTelemetry());
        }

        if (disposed || endingRef.current) return;
        const status = statusRef.current;
        const deltaClicks = sysTelem?.clicks ?? localClicksRef.current;
        const deltaKeys = sysTelem?.keys ?? localKeysRef.current;
        lanInput.current.clicks += deltaClicks;
        lanInput.current.keys += deltaKeys;
        localClicksRef.current = 0;
        localKeysRef.current = 0;

        if (sysTelem) {
          if (typeof sysTelem.totalClicks === 'number') {
            setSessionClicks(sysTelem.totalClicks);
          }
          if (typeof sysTelem.totalKeys === 'number') {
            setSessionKeys(sysTelem.totalKeys);
          }
          if (sysTelem.activeApplication) setActiveAppName(sysTelem.activeApplication);
          if (sysTelem.executableName) setActiveExeName(sysTelem.executableName);
          if (sysTelem.windowTitle) setActiveWinTitle(sysTelem.windowTitle);
          if (typeof sysTelem.idleSeconds === 'number') setIdleSeconds(sysTelem.idleSeconds);
        }

        const currentActiveApp = sysTelem?.activeApplication || (status === 'Active' ? 'Office Boy Workplace Agent' : 'On Break');
        const currentExe = sysTelem?.executableName || 'Office Boy Tracker.exe';
        const currentWinTitle = sysTelem?.windowTitle || '';
        const currentIdleSec = sysTelem?.idleSeconds ?? 0;

        // Auto-status adjustment if user is away from keyboard / idle for > 5 mins
        let reportStatus = status;
        if (status === 'Active' && currentIdleSec >= 300) {
          reportStatus = 'Idle';
          setStatus('Idle');
        } else if (status === 'Idle' && currentIdleSec < 60) {
          reportStatus = 'Active';
          setStatus('Active');
        }

        // Check if currently focused application is Productive
        const isTrackerApp = (exe = '', name = '') => {
          const lExe = exe.toLowerCase();
          const lName = name.toLowerCase();
          return (
            lExe.includes('office boy') ||
            lExe.includes('officeboy') ||
            lExe.includes('telemetry-collector') ||
            lExe === 'electron.exe' ||
            lExe === 'electron' ||
            lName.includes('office boy tracker')
          );
        };

        const isCurrentProductive =
          reportStatus === 'Active' &&
          !isTrackerApp(currentExe, currentActiveApp) &&
          productiveAppsRef.current.some((p) => {
            const lExe = currentExe.toLowerCase().trim();
            const lApp = currentActiveApp.toLowerCase().trim();
            return p.executableName === lExe || (p.applicationName && lApp.includes(p.applicationName));
          });

        setIsProductionActive(isCurrentProductive);

        // Production starts when productive application starts!
        if (isCurrentProductive && !productionStartedRef.current) {
          productionStartedRef.current = true;
          window.electronAPI?.showNotification({
            title: 'Production Started',
            body: `Productive software "${currentActiveApp}" detected. Production tracking is active!`,
          });
        }

        // Live update System Tray tooltip and menu
        window.electronAPI?.updateTrayStatus({
          employeeId: session.id,
          employeeName: session.name,
          employeeCode: session.employeeCode,
          shiftToken: session.shiftToken, shutdownToken: session.shutdownToken,
          sessionStartedAt: session.sessionStartedAt,
          activeSeconds: activeSecondsRef.current, idleSeconds: idleSecondsRef.current, breakSeconds: breakSecondsRef.current,
          lanInput: lanInput.current,
          serverUrl: activeServerUrlRef.current || session.serverUrl,
          status: reportStatus,
          activeApp: currentActiveApp,
          productionActive: isCurrentProductive,
        });

        let localSynced = false;
        if (due) {
          const controller = new AbortController();
          request = controller;
          const fetchTimer = setTimeout(() => controller.abort(), 2500);
          try {
            const res = await fetch(`${targetUrl}/api/employee/lan-status`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              signal: controller.signal,
              body: JSON.stringify({
                employeeId: session.id,
                shiftToken: session.shiftToken,
                status: reportStatus,
                durationSeconds: deltaSec,
                lanInput: lanInput.current,
                lastPingAt: new Date(nowCheck).toISOString(),
                sessionStartedAt: session.sessionStartedAt,
                activeSeconds: activeSecondsRef.current,
                breakSeconds: breakSecondsRef.current,
                frameDataUrl,
                activeApplication: currentActiveApp,
                executableName: currentExe,
                windowTitle: currentWinTitle,
                mouseClicks: deltaClicks,
                keyboardEvents: deltaKeys,
                idleSeconds: idleSecondsRef.current,
                openApplications: sysTelem?.openApps || [],
                hostname: machineHostname,
                source: 'lan',
              }),
            });
            if (disposed || endingRef.current) return;
            if ([401,403,409].includes(res.status)) {
              endingRef.current = true;
              onLogout();
              return;
            }
            const data = await res.json();
            if (disposed || endingRef.current) return;
            if (!res.ok || !data.success || data.ignored || data.employeeId !== session.id) {
              throw new Error('Heartbeat not acknowledged');
            }
            localSynced = true;
            retry.current.reset();
            const monitored = Boolean(data.hasActiveMonitoringSession);
            isScreenMonitoredRef.current = monitored;
            setIsScreenMonitored(monitored);
          } catch {
            if (disposed || endingRef.current) return;
            retry.current.failed(nowCheck);
          } finally {
            clearTimeout(fetchTimer);
          }
        }

        // Live sync status, active window & tracked seconds to Google Firebase Firestore
        // Enables Administrators to monitor remote staff in another country / different LAN in REAL TIME!
        if (nowMs - lastFirebaseSyncRef.current > 10000 || lastReportedStatusRef.current !== reportStatus) {
          lastFirebaseSyncRef.current = nowMs;
          lastReportedStatusRef.current = reportStatus;

          const compCode = session.companyCode || localStorage.getItem('obt_company_code') || '';
          if (compCode && !endingRef.current) {
            syncEmployeeSessionToFirebase({ date: day, lanSignIn: !session.serverUrl.includes('firebase'),
              companyCode: compCode,
              employeeId: session.id,
              employeeCode: session.employeeCode,
              email: session.email,
              name: session.name,
              status: reportStatus,
              sessionStartedAt: session.sessionStartedAt,
              totalElapsedSeconds: elapsedSecondsRef.current,
              activeSeconds: activeSecondsRef.current,
              idleSeconds: idleSecondsRef.current,
              breakSeconds: breakSecondsRef.current,
              activeApplication: currentActiveApp,
              executableName: currentExe,
              windowTitle: currentWinTitle,
              productivityClassification: isCurrentProductive ? 'PRODUCTIVE' : 'NEUTRAL',
              hostname: machineHostname,
            }).then(accepted => {
              if (disposed || endingRef.current || local || lastFirebaseSyncRef.current !== nowMs) return;
              setServerOnline(accepted);
              if (accepted) setLastSyncTime(new Date().toLocaleTimeString());
            });

          }

        }

        if (!local) return;
        if (localSynced) {
          setServerOnline(true);
          const now = new Date();
          setLastSyncTime(now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
        } else {
          setServerOnline(false);
        }
      } catch {
        setServerOnline(false);
      } finally {
        busy = false;
      }
    };

    const reconnect = () => {
      retry.current.reset();
      void sendHeartbeat();
    };
    void sendHeartbeat();
    window.addEventListener('online', reconnect);
    const heartbeatTimer = setInterval(sendHeartbeat, 4000);
    return () => {
      disposed = true;
      request?.abort();
      window.removeEventListener('online', reconnect);
      clearInterval(heartbeatTimer);
    };
  }, [session.id, session.serverUrl, session.sessionStartedAt]);

  const handleToggleBreak = async () => {
    const nextStatus: EmployeeActivityStatus = statusRef.current === 'On Break' ? 'Active' : 'On Break';
    setStatus(nextStatus);
    statusRef.current = nextStatus;

    const compCode = session.companyCode || localStorage.getItem('obt_company_code') || '';
    if (compCode) {
      syncEmployeeSessionToFirebase({ date: day, lanSignIn: !session.serverUrl.includes('firebase'),
        companyCode: compCode,
        employeeId: session.id,
        employeeCode: session.employeeCode,
        email: session.email,
        name: session.name,
        status: nextStatus,
        sessionStartedAt: session.sessionStartedAt,
        totalElapsedSeconds: elapsedSecondsRef.current,
        activeSeconds: activeSecondsRef.current,
        idleSeconds: idleSecondsRef.current,
        breakSeconds: breakSecondsRef.current,
        activeApplication: nextStatus === 'On Break' ? 'On Break' : 'Desktop Workplace',
        hostname: machineHostname,
      }).catch(() => { });
    }

    try {
      const targetUrl = (activeServerUrlRef.current || session.serverUrl || '').replace(/\/+$/, '');
      if (targetUrl && !targetUrl.toLowerCase().includes('firebase')) {
        await fetch(`${targetUrl}/api/employee/lan-status`, {
          signal: AbortSignal.timeout(2500),
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            employeeId: session.id,
            shiftToken: session.shiftToken,
            status: nextStatus,
            lanInput: lanInput.current,
            durationSeconds: 0,
            lastPingAt: new Date().toISOString(),
            sessionStartedAt: session.sessionStartedAt,
            hostname: machineHostname,
          }),
        });
      }
    } catch {
      // Offline fallback
    }
  };
  handleToggleBreakRef.current = handleToggleBreak;

  const handleEndShift = async () => {
    if (endingRef.current) return;
    endingRef.current = true;
    setEndingShift(true);
    setEndFailed(false);
    const endedAt = new Date().toISOString();
    const finalCounters = { activeSeconds: activeSecondsRef.current, idleSeconds: idleSecondsRef.current, breakSeconds: breakSecondsRef.current };

    const compCode = session.companyCode || localStorage.getItem('obt_company_code') || '';
    const targetUrl = (activeServerUrlRef.current || session.serverUrl || '').replace(/\/+$/, '');
    const local = targetUrl && !targetUrl.toLowerCase().includes('firebase');
    const end = { employeeId: session.id, reason: 'end-shift', sessionStartedAt: session.sessionStartedAt, endedAt, ...finalCounters };
    const sendCloudEnd = () => syncEmployeeSessionToFirebase({ date: day, lanSignIn: !session.serverUrl.includes('firebase'),
      ...end, companyCode: compCode, employeeCode: session.employeeCode, email: session.email,
      name: session.name, status: 'Offline', totalElapsedSeconds: elapsedSecondsRef.current,
      activeApplication: 'Shift Ended', hostname: machineHostname,
    });
    try {
      if (local) {
        const response = await fetch(targetUrl + '/api/employee/lan-disconnect', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...end, shiftToken: session.shiftToken, lanInput: lanInput.current }), signal: AbortSignal.timeout(5000), keepalive: true,
        });
        if (!response.ok || !(await response.json()).confirmed) throw new Error('Shift end not acknowledged');
        if (compCode) void sendCloudEnd();
      } else if (!compCode || !await Promise.race([sendCloudEnd(), new Promise<boolean>(resolve => setTimeout(() => resolve(false), 8000))])) {
        throw new Error('Cloud shift end not acknowledged');
      }
    } catch {
      endingRef.current = false;
      lastTickMsRef.current = Date.now();
      setEndingShift(false);
      setEndFailed(true);
      return;
    }
    try {
      localStorage.setItem(dailyCounterKey, JSON.stringify({ date: day, ...finalCounters }));
      await window.electronAPI?.setWidgetMode?.(false);
    } finally {
      onLogout();
    }
  };
  handleEndShiftRef.current = handleEndShift;

  const formatHMS = (totalSec: number) => {
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  return (
    <div className="h-screen w-screen bg-[#0F294A] text-slate-100 flex flex-col justify-between font-sans select-none p-3 border-2 border-[#FACC15] rounded-xl shadow-2xl overflow-hidden box-border">
      {/* Draggable Minimal Top Bar */}
      <div className="flex items-center justify-between app-region-drag pb-0.5">
        <div className="flex items-center gap-1.5 app-region-no-drag">
          <div className="w-2.5 h-2.5 rounded-full bg-[#FACC15] shadow-xs" />
          <span className="text-[11px] font-black uppercase tracking-wider text-white">
            {session.name.split(' ')[0]}
          </span>
          <span className="text-[10px] text-blue-200/80 font-mono">
            ({session.employeeCode})
          </span>
        </div>

        <div className="flex items-center gap-1.5 app-region-no-drag" style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
          <span
            className={`w-2 h-2 rounded-full ${status === 'Active' ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
              }`}
            title={status === 'Active' ? 'Working' : 'On Break'}
          />
          {/* View Day Performance Report Card */}
          <button
            type="button"
            onClick={() => setShowReportCard(true)}
            title="View My Day Performance Report Card"
            style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
            className="p-1 rounded text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <Award className="w-3.5 h-3.5 text-[#FACC15]" />
          </button>
          {/* Quick Switch User (Windows + @) */}
          <button
            type="button"
            onClick={() => {
              if (window.electronAPI?.triggerQuickToggleLogin) {
                window.electronAPI.triggerQuickToggleLogin();
              } else if (onSwitchUser) {
                onSwitchUser();
              }
            }}
            title="Switch User / Quick Login (Windows + @)"
            style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
            className="p-1 rounded text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <Users className="w-3.5 h-3.5" />
          </button>
          <button type="button" disabled={endingShift} onClick={handleEndShift}
            className="app-region-no-drag text-xs text-white rounded px-2 py-1 bg-white/10">
            {endingShift ? 'Ending…' : endFailed ? 'Not synced · Retry' : 'End Shift'}
          </button>
          <button
            type="button"
            onClick={() => {
              if (window.electronAPI?.hideToTray) {
                window.electronAPI.hideToTray();
              } else {
                window.electronAPI?.minimize();
              }
            }}
            title="Minimize Tracker to System Tray"
            style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
            className="p-1 rounded text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Main Digital Shift Timer */}
      <div className="text-center py-0.5 app-region-drag">
        <div className="text-[28px] font-black font-mono tracking-tight text-white tabular-nums leading-none">
          {formatHMS(elapsedSeconds)}
        </div>
        <div className="text-[10px] font-bold text-blue-100/90 flex items-center justify-center gap-1 mt-1">
          <span className={`w-1.5 h-1.5 rounded-full ${status === 'Active' ? 'bg-emerald-400' : 'bg-amber-400'}`} />
          <span>{status === 'Active' ? 'Working Time' : 'Break Time'}</span>
          <span className="text-blue-200/50">•</span>
          <span className={`font-mono text-[9px] ${serverOnline ? 'text-emerald-300/90' : 'text-rose-300'}`}>
            v{appVersion} {serverOnline ? `(${lastSyncTime})` : '(Offline)'}
          </span>
        </div>
      </div>

      {/* ONLY Break Button */}
      <div className="app-region-no-drag pt-0.5">
        <button
          type="button"
          onClick={handleToggleBreak}
          className={`w-full py-2 px-3 rounded-lg font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-all cursor-pointer shadow-md ${status === 'On Break'
            ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
            : 'bg-[#FACC15] hover:bg-[#EAB308] text-[#0F294A]'
            }`}
        >
          {status === 'On Break' ? (
            <>
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Resume Work</span>
            </>
          ) : (
            <>
              <Coffee className="w-3.5 h-3.5" />
              <span>Take Break</span>
            </>
          )}
        </button>
      </div>

      {/* Daily Shift Performance Report Card Modal */}
      {showReportCard && (
        <EmployeeDayReportCard
          isOpen={showReportCard}
          onClose={() => setShowReportCard(false)}
          employee={{
            id: session.id,
            name: session.name,
            employeeCode: session.employeeCode,
            designation: session.designation,
            avatarColor: session.avatarColor,
            organizationId: 'org_main',
            assignedDeviceId: null,
            currentStatus: status,
            createdAt: session.sessionStartedAt,
            updatedAt: session.sessionStartedAt,
          } as any}
          workSession={{
            id: 'ws_cur',
            employeeId: session.id,
            date: day,
            systemLoginAt: session.sessionStartedAt,
            activeSeconds: status === 'Active' ? elapsedSeconds : 0,
            idleSeconds: idleSeconds,
            status: 'In Progress',
          } as any}
          organizationName="SRI RAJALAKSHMI ACCOUNTS"
        />
      )}
    </div>
  );
};
