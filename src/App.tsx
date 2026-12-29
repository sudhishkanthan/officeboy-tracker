import { version as appVersion } from '../package.json';
import type { CloudSessionPayload } from './services/firebase';
import { withCloudHistory, cloudEmployee, cloudEventKey } from './utils/cloud-session';
import { reportingData } from './utils/time-accounting';
import { businessDate } from './utils/business-time';
import './workspace-header.css';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { io } from 'socket.io-client';
import {
  Home,
  Users,
  Monitor,
  TrendingUp,
  FileSpreadsheet,
  Clock,
  AppWindow,
  CalendarCheck,
  BarChart3,
  UserCog,
  Settings,
  Sun,
  Moon,
  LogOut,
  RefreshCw,
  AlertCircle,
  Lock,
  Search,
  Calendar,
  Bell,
  ChevronDown,
  Cloud,
  Minus,
  Square,
  X,
  Radio,
  Network,
  Award,
} from 'lucide-react';
import { APP_LOGO_DATA_URL } from './assets/appLogo';
import type {
  AdminRole,
  AdminUser,
  DatabaseState,
  DeviceEnrollmentStatus,
  Employee,
  Organization,
  ProductivityClassification,
  AttendanceStatus,
  TimesheetCalculationStatus,
} from './types';
const DashboardView = React.lazy(() => import('./components/DashboardView').then(m => ({ default: m.DashboardView })));
const MyTeamView = React.lazy(() => import('./components/MyTeamView').then(m => ({ default: m.MyTeamView })));
const ScreenMonitoringView = React.lazy(() => import('./components/ScreenMonitoringView').then(m => ({ default: m.ScreenMonitoringView })));
const ProductivityAnalysisView = React.lazy(() => import('./components/ProductivityAnalysisView').then(m => ({ default: m.ProductivityAnalysisView })));
const TimesheetsView = React.lazy(() => import('./components/TimesheetsView').then(m => ({ default: m.TimesheetsView })));
const TimelineView = React.lazy(() => import('./components/TimelineView').then(m => ({ default: m.TimelineView })));
const AppUsageView = React.lazy(() => import('./components/AppUsageView').then(m => ({ default: m.AppUsageView })));
const AttendanceView = React.lazy(() => import('./components/AttendanceView').then(m => ({ default: m.AttendanceView })));
const ReportsAnalyticsView = React.lazy(() => import('./components/ReportsAnalyticsView').then(m => ({ default: m.ReportsAnalyticsView })));
const EmployeeManagementView = React.lazy(() => import('./components/EmployeeManagementView').then(m => ({ default: m.EmployeeManagementView })));
const SettingsView = React.lazy(() => import('./components/SettingsView').then(m => ({ default: m.SettingsView })));
import { EmployeeTrackerWidget, type EmployeeSessionData } from './components/EmployeeTrackerWidget';
import { UnifiedLoginView } from './components/UnifiedLoginView';
import { HeaderCalendarModal } from './components/HeaderCalendarModal';
import { HeaderNotificationsModal } from './components/HeaderNotificationsModal';
import { HeaderConnectionModal } from './components/HeaderConnectionModal';
import { EmployeeDayReportCard } from './components/EmployeeDayReportCard';
import { FirebaseConfigModal } from './components/FirebaseConfigModal';
import {
  isFirebaseConfigured,
  syncDatabaseToFirebase, signOutFirebase,
  syncCompanyToFirebase,
  addCompanyMemberToFirebase,
  removeCompanyMemberFromFirebase,
  subscribeToCompanySessions,
  setFirebaseMonitoringRequest,
  fetchCompanyDailyRecords,
} from './services/firebase';
import { getInitials } from './utils/formatters';

type NavSectionId =
  | 'dashboard'
  | 'my_team'
  | 'screen_monitoring'
  | 'productivity'
  | 'timesheets'
  | 'timeline'
  | 'app_usage'
  | 'attendance'
  | 'reports'
  | 'employee_management'
  | 'settings';

const NAV_ITEMS: {
  id: NavSectionId;
  shortLabel: string;
  fullLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
    { id: 'dashboard', shortLabel: 'Home', fullLabel: 'Dashboard', icon: Home },
    { id: 'my_team', shortLabel: 'Team', fullLabel: 'My Team', icon: Users },
    { id: 'screen_monitoring', shortLabel: 'Screens', fullLabel: 'Live Screen Monitoring', icon: Monitor },
    { id: 'productivity', shortLabel: 'Focus', fullLabel: 'Productivity Analysis', icon: TrendingUp },
    { id: 'timesheets', shortLabel: 'Sheets', fullLabel: 'Timesheets', icon: FileSpreadsheet },
    { id: 'timeline', shortLabel: 'Timeline', fullLabel: 'Timeline', icon: Clock },
    { id: 'app_usage', shortLabel: 'Apps', fullLabel: 'Application Usage', icon: AppWindow },
    { id: 'reports', shortLabel: 'Reports', fullLabel: 'Reports & Analytics', icon: BarChart3 },
    { id: 'settings', shortLabel: 'Settings', fullLabel: 'Settings', icon: Settings },
  ];

async function fetchWithTimeout(url: string, options: RequestInit = {}, timeoutMs = 2500): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    return res;
  } finally {
    clearTimeout(timer);
  }
}

export default function App() {
  // Refresh date-sensitive views even when the LAN is quiet.
  const [, refreshCalendar] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => refreshCalendar(value => value + 1), 60000);
    return () => clearInterval(timer);
  }, []);
  const [activeNav, setActiveNav] = useState<NavSectionId>('dashboard');
  const [sidebarExpanded, setSidebarExpanded] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');

  // Sticky Device Binding: Check if device has an active authenticated session

  const isExplicitlyLoggedOut = localStorage.getItem('obt_logged_out') === 'true';
  // Require Welcome Screen with username and "Get Started" when the application opens
  const isSessionStartedInCurrentInstance = sessionStorage.getItem('obt_session_active_confirmed') === 'true';

  // Self-Hosted Admin Authentication & Database State
  const [authToken, setAuthToken] = useState<string>(() => {
    localStorage.removeItem('obt_selfhosted_token');
    localStorage.removeItem('obt_device_bound_admin');
    if (isExplicitlyLoggedOut || !isSessionStartedInCurrentInstance) return '';
    const saved = sessionStorage.getItem('obt_selfhosted_token');
    return saved || '';
  });
  const [currentAdmin, setCurrentAdmin] = useState<AdminUser | null>(() => {
    if (isExplicitlyLoggedOut || !isSessionStartedInCurrentInstance) return null;
    const raw = sessionStorage.getItem('obt_device_bound_admin');
    if (raw) {
      try { return JSON.parse(raw); } catch { return null; }
    }
    return null;
  });
  const [db, setDb] = useState<DatabaseState | null>(null);
  const [cloudHistory, setCloudHistory] = useState<CloudSessionPayload[]>([]);
  const reportDay = db && businessDate(Date.now(), db.organization);
  // Only retain derived tables. A new screen frame must still reach the live views.
  const reportTables = React.useMemo(() => {
    if (!db) return null;
    const { workSessions, timesheets, attendanceRecords } = reportingData(withCloudHistory(db, cloudHistory));
    return { workSessions, timesheets, attendanceRecords };
  }, [db?.organization, db?.employees, db?.workSessions, db?.timesheets, db?.attendanceRecords,
    db?.applicationUsages, db?.applicationCategories, cloudHistory, reportDay]);
  const reportDb = React.useMemo(() => db && { ...db, ...reportTables }, [db, reportTables]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [socketConnected, setSocketConnected] = useState(false);

  // Quick-Toggle Login Screen State (Windows + @)
  const [showQuickLogin, setShowQuickLogin] = useState(false);

  // Top Bar Modals State
  const [showCalendarModal, setShowCalendarModal] = useState(false);
  const [showNotificationsModal, setShowNotificationsModal] = useState(false);
  const [showConnectionModal, setShowConnectionModal] = useState(false);
  const [showFirebaseModal, setShowFirebaseModal] = useState(false);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<'idle' | 'syncing' | 'synced' | 'error'>('idle');
  const [lastCloudSyncTime, setLastCloudSyncTime] = useState<string | null>(null);
  const [dayReportEmployee, setDayReportEmployee] = useState<Employee | null>(null);

  // Active Employee Session (for Employee Mode - sticky device binding)
  const [employeeSession, setEmployeeSession] = useState<EmployeeSessionData | null>(() => {
    if (isExplicitlyLoggedOut || !isSessionStartedInCurrentInstance) return null;
    localStorage.removeItem('obt_employee_session');
    const saved = sessionStorage.getItem('obt_employee_session');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch {
        return null;
      }
    }
    return null;
  });

  const [companyCodeInput, setCompanyCodeInput] = useState<string>(() => {
    return localStorage.getItem('obt_company_code') || '';
  });
  const [connectedCompany, setConnectedCompany] = useState<{
    companyCode: string;
    previousCompanyCodes?: string[];
    companyName: string;
    adminName?: string;
    lanIp?: string;
    lanUrl?: string;
  } | null>(() => {
    try {
      const raw = localStorage.getItem('obt_connected_company');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (
          parsed.companyCode === 'SWOR-6156' ||
          (parsed.companyName && parsed.companyName.toUpperCase() === 'SRA')
        ) {
          localStorage.removeItem('obt_connected_company');
          localStorage.removeItem('obt_company_code');
          localStorage.removeItem('obt_company_name');
          return null;
        }
        return parsed;
      }
      const code = localStorage.getItem('obt_company_code');
      if (code === 'SWOR-6156') {
        localStorage.removeItem('obt_company_code');
        return null;
      }
      const url = localStorage.getItem('obt_dedicated_host_url') || localStorage.getItem('obt_last_server_url');
      if (code && url) {
        return {
          companyCode: code,
          companyName: localStorage.getItem('obt_company_name') || 'Office Boy Workplace',
          lanUrl: url,
          lanIp: url.replace(/^https?:\/\//, '').split(':')[0],
        };
      }
    } catch { }
    return null;
  });
  const [employeeServerUrl, setEmployeeServerUrl] = useState<string>(() => {
    return localStorage.getItem('obt_dedicated_host_url') || localStorage.getItem('obt_last_server_url') || 'http://127.0.0.1:3000';
  });
  const [discoveredHosts, setDiscoveredHosts] = useState<any[]>([]);
  const [discoveringLan, setDiscoveringLan] = useState(false);
  const isScanningHostsRef = useRef(false);

  // Auto-clean any legacy stale test records on startup
  useEffect(() => {
    try {
      const rawComp = localStorage.getItem('obt_connected_company');
      const rawProf = localStorage.getItem('obt_saved_pin_profiles');
      const code = localStorage.getItem('obt_company_code');
      if (
        (rawComp && (rawComp.includes('SWOR-6156') || rawComp.includes('SRA'))) ||
        (rawProf && (rawProf.includes('SWOR-6156') || rawProf.includes('rajpriyan') || rawProf.includes('SRA'))) ||
        code === 'SWOR-6156'
      ) {
        localStorage.removeItem('obt_connected_company');
        localStorage.removeItem('obt_company_code');
        localStorage.removeItem('obt_company_name');
        localStorage.removeItem('obt_saved_pin_profiles');
        localStorage.removeItem('obt_saved_pin_profile');
        localStorage.removeItem('obt_last_server_url');
        localStorage.removeItem('obt_dedicated_host_url');
        setConnectedCompany(null);
        setCompanyCodeInput('');
      }
    } catch { }
  }, []);

  const scanForCompanyHosts = useCallback(async () => {
    if (isScanningHostsRef.current) return;
    isScanningHostsRef.current = true;
    setDiscoveringLan(true);
    const discoveredList: any[] = [];
    const seenUrls = new Set<string>();

    const addHost = (h: any) => {
      const url = (h.lanUrl || (h.lanIp ? `http://${h.lanIp}:3000` : '')).trim().replace(/\/+$/, '');
      if (!url || seenUrls.has(url)) return;
      if (h.companyCode === 'SWOR-6156' || (h.companyName && h.companyName.toUpperCase() === 'SRA')) {
        return; // Ignore stale legacy records
      }
      seenUrls.add(url);
      discoveredList.push({
        ...h,
        lanUrl: url,
        previousCompanyCodes: h.previousCompanyCodes || [],
      });
    };

    try {
      // 1. UDP Broadcast Discovery
      if (window.electronAPI?.discoverCompanyHosts) {
        try {
          const electronDiscovered = await window.electronAPI.discoverCompanyHosts(2500);
          if (Array.isArray(electronDiscovered)) {
            electronDiscovered.forEach(addHost);
          }
        } catch { }
      }

      // 2. Direct Concurrent Probes to Local Server Candidate URLs
      const savedHostUrl = localStorage.getItem('obt_last_server_url');
      const candidateUrls = Array.from(new Set([
        savedHostUrl,
        employeeServerUrl,
        'http://127.0.0.1:3000',
      ])).filter(Boolean) as string[];

      // Try local subnet discovery if available
      if (window.electronAPI?.getLanIps) {
        try {
          const lanIps = await window.electronAPI.getLanIps();
          for (const item of lanIps) {
            const parts = item.ip.split('.');
            if (parts.length === 4) {
              const prefix = `${parts[0]}.${parts[1]}.${parts[2]}`;
              // Common host IPs on LAN
              ['1', '100', '101', '102', '105', '110', '150'].forEach((lastOctet) => {
                candidateUrls.push(`http://${prefix}.${lastOctet}:3000`);
              });
            }
          }
        } catch { }
      }

      await Promise.allSettled(
        Array.from(new Set(candidateUrls)).map(async (target) => {
          const cleanTarget = target.trim().replace(/\/+$/, '');
          if (seenUrls.has(cleanTarget)) return;
          try {
            const probeRes = await fetchWithTimeout(`${cleanTarget}/api/company/info`, {}, 2000);
            if (probeRes.ok) {
              const probeInfo = await probeRes.json();
              if (probeInfo && probeInfo.companyCode) {
                if (probeInfo.companyCode === 'SWOR-6156' || probeInfo.companyName === 'SRA') return;
                addHost({
                  companyCode: probeInfo.companyCode,
                  previousCompanyCodes: probeInfo.previousCompanyCodes || [],
                  companyName: probeInfo.companyName,
                  adminName: probeInfo.adminName,
                  lanUrl: cleanTarget,
                  lanIp: probeInfo.lanIp || cleanTarget.replace(/^https?:\/\//, '').split(':')[0],
                });
              }
            }
          } catch { }
        })
      );

      // 3. Fallback to /api/lan/info
      try {
        const res = await fetchWithTimeout('/api/lan/info', {headers:{Authorization:'Bearer ' + (sessionStorage.getItem('obt_selfhosted_token') || '')}}, 1500);
        if (res.ok) {
          const info = await res.json();
          if (info && info.companyCode && info.companyCode !== 'SWOR-6156' && info.companyName !== 'SRA') {
            addHost({
              companyCode: info.companyCode,
              previousCompanyCodes: info.previousCompanyCodes || [],
              companyName: info.companyName || 'Office Boy Workplace',
              lanUrl: info.lanUrl || 'http://127.0.0.1:3000',
              lanIp: info.lanIp || '127.0.0.1',
              adminName: info.adminName,
            });
          }
        }
      } catch { }

      if (discoveredList.length > 0) {
        setDiscoveredHosts(discoveredList);
        const savedServer = (localStorage.getItem('obt_dedicated_host_url') || localStorage.getItem('obt_last_server_url') || '').trim().replace(/\/+$/, '');
        const savedCode = (localStorage.getItem('obt_company_code') || '').trim().toUpperCase();

        // 1. First priority: exactly match the server URL that was previously connected!
        let targetHost = discoveredList.find((h) => h.lanUrl && h.lanUrl.trim().replace(/\/+$/, '') === savedServer);

        // 2. Second priority: match company code
        if (!targetHost && savedCode) {
          targetHost = discoveredList.find((h) => {
            const cCode = (h.companyCode || '').toUpperCase();
            const prevCodes = (h.previousCompanyCodes || []).map((c: string) => c.toUpperCase());
            return cCode === savedCode || prevCodes.includes(savedCode);
          });
        }

        // 3. Third priority: first remote host
        if (!targetHost) {
          targetHost = discoveredList.find((h) => h.lanIp !== '127.0.0.1') || discoveredList[0];
        }

        if (targetHost?.lanUrl && targetHost.companyCode !== 'SWOR-6156' && targetHost.companyName !== 'SRA') {
          setEmployeeServerUrl(targetHost.lanUrl);
          localStorage.setItem('obt_last_server_url', targetHost.lanUrl);
          localStorage.setItem('obt_dedicated_host_url', targetHost.lanUrl);
          const compData = {
            companyCode: targetHost.companyCode,
            previousCompanyCodes: targetHost.previousCompanyCodes || [],
            companyName: targetHost.companyName,
            adminName: targetHost.adminName,
            lanIp: targetHost.lanIp,
            lanUrl: targetHost.lanUrl,
          };
          setConnectedCompany(compData);
          localStorage.setItem('obt_connected_company', JSON.stringify(compData));
          localStorage.setItem('obt_company_code', targetHost.companyCode);
          setCompanyCodeInput(targetHost.companyCode);
        }
      }
    } catch {
      // offline
    } finally {
      setDiscoveringLan(false);
      isScanningHostsRef.current = false;
    }
  }, [employeeServerUrl]);

  useEffect(() => {
    scanForCompanyHosts();
    const interval = setInterval(() => {
      // Background auto-reconnect if company is not yet connected or server was unreachable on boot
      if (!connectedCompany) {
        scanForCompanyHosts();
      }
    }, 8000);
    return () => clearInterval(interval);
  }, [scanForCompanyHosts, connectedCompany]);

  const handleConnectCompany = useCallback(async (code: string, url?: string) => {
    const targetUrl = url ? url.trim().replace(/\/+$/, '') : employeeServerUrl.trim().replace(/\/+$/, '');
    const cleanCode = code ? code.trim().toUpperCase() : '';

    const candidateUrls = [targetUrl, ...discoveredHosts.map((h) => h.lanUrl)].filter(Boolean) as string[];
    for (const testUrl of Array.from(new Set(candidateUrls))) {
      try {
        const res = await fetchWithTimeout(`${testUrl}/api/company/info`, {}, 2500);
        if (res.ok) {
          const raw = await res.text();
          let info: any = null;
          try { info = JSON.parse(raw); } catch { }
          if (info && info.companyCode) {
            const currentCode = info.companyCode.trim().toUpperCase();
            const prevCodes = (info.previousCompanyCodes || ['FGLW-8942']).map((c: string) => c.trim().toUpperCase());
            if (cleanCode && currentCode && cleanCode !== currentCode && !prevCodes.includes(cleanCode)) {
              continue;
            }
            setConnectedCompany(info);
            setEmployeeServerUrl(testUrl);
            localStorage.setItem('obt_last_server_url', testUrl);
            localStorage.setItem('obt_dedicated_host_url', testUrl);
            localStorage.setItem('obt_connected_company', JSON.stringify(info));
            localStorage.setItem('obt_company_code', info.companyCode);
            setCompanyCodeInput(info.companyCode);
            return true;
          }
        }
      } catch {
        // try next
      }
    }

    setConnectedCompany({
      companyCode: code.toUpperCase(),
      companyName: db?.organization?.name || 'Office Boy Workplace',
      lanIp: '127.0.0.1',
    });
    localStorage.setItem('obt_company_code', code.toUpperCase());
    return true;
  }, [employeeServerUrl, discoveredHosts, db?.organization?.name]);

  const handleEmployeeLogout = useCallback(() => {
    void signOutFirebase().catch(() => {});
    sessionStorage.removeItem('obt_session_authenticated_date');
    sessionStorage.removeItem('obt_session_active_confirmed');
    localStorage.setItem('obt_logged_out', 'true');
    sessionStorage.removeItem('obt_employee_session');
    sessionStorage.removeItem('obt_device_bound_admin');
    setEmployeeSession(null);
    setShowQuickLogin(false);
    if (window.electronAPI?.setWidgetMode) {
      window.electronAPI.setWidgetMode(false);
    }
  }, []);

  const handleQuickToggleLogin = useCallback(async () => {
    if (window.electronAPI?.setWidgetMode) {
      await window.electronAPI.setWidgetMode(false);
    }
    setShowQuickLogin((prev) => !prev);
  }, []);

  const handleCancelQuickLogin = useCallback(async () => {
    setShowQuickLogin(false);
    if (employeeSession && window.electronAPI?.setWidgetMode) {
      await window.electronAPI.setWidgetMode(true);
    }
  }, [employeeSession]);

  // Global & In-App Keyboard shortcut for quick user switching (Windows + @)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Windows Key (Meta / Super) + '@' or Shift+2
      if (e.metaKey && (e.key === '@' || (e.shiftKey && e.code === 'Digit2') || e.code === 'Digit2')) {
        e.preventDefault();
        handleQuickToggleLogin();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    const unlisten = window.electronAPI?.onQuickToggleLogin?.(() => {
      handleQuickToggleLogin();
    });

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (unlisten) unlisten();
    };
  }, [handleQuickToggleLogin]);

  // Dedicated Username + Password Login State (No Google / No Firebase)
  const [loginUsername, setLoginUsername] = useState('admin');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [darkMode]);

  const apiFetch = useCallback(
    async (url: string, options: RequestInit = {}, overrideToken?: string) => {
      const tokenToUse = overrideToken || authToken;
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(options.headers as Record<string, string>),
      };
      if (tokenToUse) {
        headers.Authorization = `Bearer ${tokenToUse}`;
      }
      const res = await fetch(url, { ...options, headers });
      if (res.status === 401) {
        sessionStorage.removeItem('obt_selfhosted_token');
        setAuthToken('');
        setCurrentAdmin(null);
        setDb(null);
        throw new Error('Administrator authentication required.');
      }
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || `Request failed (${res.status})`);
      }
      return res.json();
    },
    [authToken]
  );

  const loadBootstrap = useCallback(async (overrideToken?: string): Promise<boolean> => {
    const tokenToUse = (typeof overrideToken === 'string' ? overrideToken : undefined) || authToken;
    if (!tokenToUse) {
      setLoading(false);
      return false;
    }
    setLoading(true);
    try {
      setErrorMsg(null);
      const data = await apiFetch('/api/bootstrap', {}, tokenToUse);
      setCurrentAdmin(data.currentAdmin);
      setDb(data.db);

      // Auto-sync company & admin to Firebase Cloud on bootstrap
      if (data.currentAdmin?.role === 'SUPER_ADMIN' && data.db?.organization?.companyCode) {
        syncCompanyToFirebase({
          companyCode: data.db.organization.companyCode,
          companyName: data.db.organization.name,
          adminEmail: data.currentAdmin?.email || 'admin@company.com',
          adminName: data.db.organization.adminName || data.currentAdmin?.name,
        }).catch(() => { });
      }
      return true;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load workspace state.');
      return false;
    } finally {
      setLoading(false);
    }
  }, [authToken, apiFetch]);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  // Real-time WSS / Socket.IO connection
  useEffect(() => {
    if (!authToken) return;

    const socket = io({
      transports: ['websocket', 'polling'],
      auth: { clientType: 'admin', token: authToken },
    });

    socket.on('connect', () => {
      setSocketConnected(true);
    });

    socket.on('disconnect', reason => {
      if (reason === 'io server disconnect' && sessionStorage.getItem('obt_selfhosted_token') === authToken) {
        sessionStorage.removeItem('obt_selfhosted_token');
        sessionStorage.removeItem('obt_device_bound_admin');
        setAuthToken('');
        setCurrentAdmin(null);
        setDb(null);
      }
      setSocketConnected(false);
    });

    socket.on('state:refreshed', (updatedDb: DatabaseState) => {
      setDb(updatedDb);
    });

    socket.on('monitoring:session_updated', (monSession: any) => {
      if (!monSession || !monSession.id) return;
      setDb((prevDb) => {
        if (!prevDb) return prevDb;
        const exists = prevDb.monitoringSessions.some((s) => s.id === monSession.id);
        const nextSessions = exists
          ? prevDb.monitoringSessions.map((s) => (s.id === monSession.id ? { ...s, ...monSession } : s))
          : [monSession, ...prevDb.monitoringSessions];
        return {
          ...prevDb,
          monitoringSessions: nextSessions,
        };
      });
    });

    socket.on('employee:status_updated', ({ employeeId, status, lastPingAt, activeSeconds, idleSeconds, breakSeconds, businessDate: eventDay }: any) => {
      if (!employeeId) return;
      setDb((prevDb) => {
        if (!prevDb) return prevDb;
        const todayIso = eventDay || businessDate(Date.now(), prevDb.organization);
        const hasNumbers = typeof activeSeconds === 'number' || typeof idleSeconds === 'number' || typeof breakSeconds === 'number';
        const nextEmployees = prevDb.employees.map((e) =>
          e.id === employeeId ? { ...e, currentStatus: status, lastSyncAt: lastPingAt || e.lastSyncAt } : e
        );
        if (!hasNumbers) {
          return { ...prevDb, employees: nextEmployees };
        }
        const safeA = Math.max(0, Number(activeSeconds) || 0);
        const safeI = Math.max(0, Number(idleSeconds) || 0);
        const safeB = Math.max(0, Number(breakSeconds) || 0);
        return {
          ...prevDb,
          employees: nextEmployees,
          workSessions: prevDb.workSessions.map((w) =>
            w.employeeId === employeeId && w.date === todayIso
              ? {
                  ...w,
                  activeSeconds: Math.max(w.activeSeconds, safeA),
                  idleSeconds: Math.max(w.idleSeconds, safeI),
                  breakSeconds: Math.max(w.breakSeconds, safeB),
                  lastActivityAt: lastPingAt || w.lastActivityAt,
                  status: status === 'Offline' ? w.status : status,
                }
              : w
          ),
          timesheets: prevDb.timesheets.map((t) =>
            t.employeeId === employeeId && t.date === todayIso && t.calculationStatus !== 'Corrected'
              ? {
                  ...t,
                  activeSeconds: Math.max(t.activeSeconds, safeA),
                  idleSeconds: Math.max(t.idleSeconds, safeI),
                  breakSeconds: Math.max(t.breakSeconds, safeB),
                  totalTrackedSeconds: Math.max(t.activeSeconds, safeA) + Math.max(t.idleSeconds, safeI),
                  lastActivityAt: lastPingAt || t.lastActivityAt,
                  calculationStatus: t.calculationStatus,
                }
              : t
          ),
        };
      });
    });

    socket.on('agent:connection_changed', () => {
      loadBootstrap();
    });

    return () => {
      socket.disconnect();
    };
  }, [authToken, loadBootstrap]);

  const latestDb = useRef(db);
  latestDb.current = db;
  const syncing = useRef(false);
  // Realtime Google Firebase 2-Way Cloud Sync (Background Sync Loop)
  useEffect(() => {
    if (!db || !authToken || currentAdmin?.role !== 'SUPER_ADMIN' || !isFirebaseConfigured()) return;

    let isMounted = true;
    const syncToCloud = async () => {
      const snapshot = latestDb.current;
      if (!snapshot || syncing.current || !isMounted) return;
      syncing.current = true;
      try {
        setCloudSyncStatus('syncing');
        await syncDatabaseToFirebase(snapshot);
        if (isMounted) {
          setCloudSyncStatus('synced');
          setLastCloudSyncTime(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
        }
      } catch (err) {
        console.warn('[Firebase Cloud Sync] Background sync warning:', err);
        if (isMounted) setCloudSyncStatus('error');
      } finally {
        syncing.current = false;
      }
    };

    // Debounced initial sync when db loads or state refreshes
    const debounceTimer = setTimeout(syncToCloud, 4000);
    // Periodic live sync every 60 seconds
    const intervalTimer = setInterval(syncToCloud, 60000);

    return () => {
      isMounted = false;
      clearTimeout(debounceTimer);
      clearInterval(intervalTimer);
    };
  }, [db?.organization?.id, db?.employees?.length, db?.timesheets?.length, authToken, currentAdmin?.role]);

  // Keep live employees ref so Firebase snapshot listeners never drop newly loaded/added staff
  const employeesRef = useRef<Employee[]>([]);
  employeesRef.current = db?.employees || [];

  // Attendance comes only from company-scoped sessions reconciled by the server.
  useEffect(() => {
    const compCode = db?.organization?.companyCode?.trim().toUpperCase();
    if (!authToken || !compCode || !isFirebaseConfigured()) return;
    let disposed = false;
    if (currentAdmin?.role !== 'SUPER_ADMIN' && currentAdmin?.role !== 'HR_MANAGER') return;
    const delivered = new Map<string, string>();
    const pending = new Set<string>();
    const unsubscribe = subscribeToCompanySessions(compCode, async cloudSessions => {
      for (const cs of cloudSessions) {
        if (disposed) return;
        if (cs.companyCode !== compCode) continue;
        const ended = cs.status === 'Offline' && cs.endedAt;
        const age = Date.now() - Date.parse(cs.lastPingAt || '');
        if (!ended && (cs.status === 'Offline' || !Number.isFinite(age) || age < -5000 || age > 90000)) continue;
        const localEmp = cloudEmployee(employeesRef.current, cs);
        if (!localEmp) continue;

        const key = cloudEventKey(cs);
        const token = JSON.stringify([localEmp.id, key]);
        if (delivered.get(localEmp.id) === key || pending.has(token)) continue;
        pending.add(token);
        try {
          const result = await apiFetch(ended ? '/api/employee/lan-disconnect' : '/api/employee/lan-status', {
            method: 'POST',
            body: JSON.stringify({
              employeeId: localEmp.id, status: cs.status, source: 'firebase',
              reason: ended ? 'end-shift' : undefined, endedAt: cs.endedAt,
              sessionStartedAt: cs.sessionStartedAt, lastPingAt: cs.lastPingAt,
              activeSeconds: cs.activeSeconds, idleSeconds: cs.idleSeconds, breakSeconds: cs.breakSeconds,
              durationSeconds: 0, hostname: cs.hostname, activeApplication: cs.activeApplication,
              executableName: cs.executableName, windowTitle: cs.windowTitle,
            }),
          });
          if (!ended || result.confirmed || result.superseded) delivered.set(localEmp.id, key);
        } catch (err) {
          console.warn('[Remote Session Sync Notice]', err);
        } finally {
          pending.delete(token);
        }
      }
    });
    return () => {
      disposed = true;
      unsubscribe();
    };
  }, [authToken, db?.organization?.companyCode, db?.employees.length, currentAdmin?.role]);

  // Client-side 15s watchdog sweep: show disconnected devices without changing attendance
  useEffect(() => {
    if (!authToken) return;
    const sweep = () => {
      const nowMs = Date.now();

      setDb((prev) => {
        if (!prev) return prev;
        let changed = false;

        const nextEmployees = prev.employees.map((e) => {
          if (e.currentStatus !== 'Offline') {
            const lastMs = e.lastSyncAt ? new Date(e.lastSyncAt).getTime() : 0;
            if (!lastMs || nowMs - lastMs > 90_000) {
              changed = true;
              return { ...e, currentStatus: 'Offline' as const };
            }
          }
          return e;
        });

        const nextDevices = prev.devices.map((d) => {
          if (d.isOnline) {
            const lastMs = d.lastHeartbeatAt ? new Date(d.lastHeartbeatAt).getTime() : 0;
            if (!lastMs || nowMs - lastMs > 90_000) {
              changed = true;
              return { ...d, isOnline: false };
            }
          }
          return d;
        });

        if (!changed) return prev;
        return {
          ...prev,
          employees: nextEmployees,
          devices: nextDevices,

        };
      });
    };

    const timer = setInterval(sweep, 15_000);
    return () => clearInterval(timer);
  }, [authToken]);

  // Imported history is a reporting fallback, never part of the server backup.
  useEffect(() => {
    const code = db?.organization?.companyCode?.trim().toUpperCase();
    setCloudHistory([]);
    if (!authToken || !code || !isFirebaseConfigured()) return;
    let disposed = false;
    fetchCompanyDailyRecords(code).then(records => {
      if (!disposed) setCloudHistory(records);
    });
    return () => { disposed = true; };
  }, [authToken, db?.organization?.companyCode]);

  const handleManualCloudSync = async () => {
    if (currentAdmin?.role !== 'SUPER_ADMIN') throw new Error('Super administrator required.');
    if (!db || syncing.current) return;
    syncing.current = true;
    setCloudSyncStatus('syncing');
    try {
      await syncDatabaseToFirebase(db);
      setCloudSyncStatus('synced');
      setLastCloudSyncTime(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    } catch (err) {
      setCloudSyncStatus('error');
      throw err;
    } finally {
      syncing.current = false;
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoggingIn(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: loginUsername.trim(), password: loginPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Invalid administrator username or password.');
      }
      localStorage.removeItem('obt_logged_out');
      sessionStorage.setItem('obt_selfhosted_token', data.token);
      setAuthToken(data.token);
      setCurrentAdmin(data.adminUser);
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore logout network error
    }
    sessionStorage.removeItem('obt_session_authenticated_date');
    sessionStorage.removeItem('obt_session_active_confirmed');
    localStorage.setItem('obt_logged_out', 'true');
    sessionStorage.removeItem('obt_selfhosted_token');
    sessionStorage.removeItem('obt_device_bound_admin');
    sessionStorage.removeItem('obt_employee_session');
    setAuthToken('');
    setCurrentAdmin(null);
    setEmployeeSession(null);
    setDb(null);
    setShowQuickLogin(false);
    if (window.electronAPI?.setWidgetMode) {
      window.electronAPI.setWidgetMode(false);
    }
  };

  // Action Handlers
  const handleCreateEmployee = async (
    payload: Partial<Employee> & { createDeviceHostname?: string }
  ) => {
    const data = await apiFetch('/api/employees', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setDb(data.db || data);

    // Immediately Sync Authorized Member to Firebase Cloud
    if (payload.email && !payload.isArchived && (!payload.employmentStatus || payload.employmentStatus === 'Active')) {
      const compCode = data.db?.organization?.companyCode || db?.organization?.companyCode;
      const compName = data.db?.organization?.name || db?.organization?.name || 'Office Boy Workspace';
      if (compCode) {
        addCompanyMemberToFirebase({
          companyCode: compCode,
          companyName: compName,
          email: payload.email.trim().toLowerCase(),
          username: payload.username || payload.name?.toLowerCase().replace(/\s+/g, '.'),

          name: payload.name || 'Team Member',
          employeeCode: data.db?.employees?.[0]?.employeeCode || payload.employeeCode,
          designation: payload.designation || 'Staff Member',
          departmentName: payload.departmentId || 'Operations',
          role: 'employee',
        }).catch((err) => console.warn('[Firebase Cloud] Member sync notice:', err));
      }
    }

    if (data.issuedCredentials) {
      return {
        deviceCode: data.issuedCredentials.deviceCode,
        hostname: (payload.createDeviceHostname || '').toUpperCase(),
        enrollmentToken: data.issuedCredentials.enrollmentToken,
        deviceSecret: data.issuedCredentials.deviceSecret,
      };
    }
    return null;
  };

  const handleUpdateEmployee = async (id: string, updates: Partial<Employee>) => {
    const updated = await apiFetch(`/api/employees/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
    setDb(updated);

    const targetEmp = (db?.employees || []).find((e) => e.id === id);
    if ((updates.email || targetEmp?.email) && db?.organization?.companyCode) {
      const employee = updated.employees.find((e: Employee) => e.id === id);
      const email = (updates.email || targetEmp?.email || '').trim().toLowerCase();
      if (targetEmp?.email && targetEmp.email.toLowerCase() !== email) {
        await removeCompanyMemberFromFirebase(db.organization.companyCode, targetEmp.email);
      }
      if (employee?.isArchived || employee?.employmentStatus !== 'Active') {
        await removeCompanyMemberFromFirebase(db.organization.companyCode, email);
        return;
      }
      addCompanyMemberToFirebase({
        companyCode: db.organization.companyCode,
        companyName: db.organization.name,
        email,
        name: updates.name || targetEmp?.name,
        employeeCode: updates.employeeCode || targetEmp?.employeeCode,
        designation: updates.designation || targetEmp?.designation,
        role: 'employee',
      }).catch((err) => console.warn('[Firebase Cloud] Update member notice:', err));
    }
  };

  const handleDeleteEmployee = async (id: string) => {
    const targetEmp = (db?.employees || []).find((e) => e.id === id);
    const updated = await apiFetch(`/api/employees/${id}`, {
      method: 'DELETE',
    });
    setDb(updated);

    if (targetEmp?.email && db?.organization?.companyCode) {
      removeCompanyMemberFromFirebase(db.organization.companyCode, targetEmp.email).catch(() => { });
    }
  };

  const handleStartMonitoringSession = async (employeeId: string, purposeReason: string) => {
    let data: any = null;
    try {
      data = await apiFetch('/api/monitoring/sessions', {
        method: 'POST',
        body: JSON.stringify({ employeeId, purposeReason }),
      });
      if (data?.db) setDb(data.db);
    } catch (err) {
      console.warn('[Monitoring Session API Notice]', err);
    }

    if (!data?.session) return;
    // Also dispatch Cloud Monitoring Request for remote/cross-network employees!
    const targetEmp = (db?.employees || []).find(
      (e) =>
        e.id === employeeId ||
        e.employeeCode === employeeId ||
        (e.email && e.email.toLowerCase() === employeeId.toLowerCase())
    );
    const compCode = db?.organization?.companyCode || connectedCompany?.companyCode || '';
    if (compCode && targetEmp) {
      const keys = [
        targetEmp.email,
        targetEmp.employeeCode,
        targetEmp.id,
        targetEmp.username,
        targetEmp.name?.toLowerCase().replace(/\s+/g, '.'),
      ].filter(Boolean) as string[];

      await setFirebaseMonitoringRequest(compCode, keys, true, purposeReason).catch(() => { });
    }
  };

  const handleStopMonitoringSession = async (sessionId: string) => {
    const session = (db?.monitoringSessions || []).find((s) => s.id === sessionId);
    const targetEmp = session
      ? (db?.employees || []).find(
        (e) =>
          e.id === session.employeeId ||
          e.employeeCode === session.employeeId ||
          (e.email && e.email.toLowerCase() === session.employeeId.toLowerCase())
      )
      : null;

    try {
      const updated = await apiFetch(`/api/monitoring/sessions/${sessionId}/stop`, {
        method: 'POST',
      });
      if (updated) setDb(updated);
    } catch (err) {
      console.warn('[Stop Monitoring Session API Notice]', err);
      return;
    }

    // Cancel Cloud Monitoring Request for remote/cross-network employees!
    const compCode = db?.organization?.companyCode || connectedCompany?.companyCode || '';
    if (compCode && targetEmp) {
      const keys = [
        targetEmp.email,
        targetEmp.employeeCode,
        targetEmp.id,
        targetEmp.username,
        targetEmp.name?.toLowerCase().replace(/\s+/g, '.'),
      ].filter(Boolean) as string[];

      await setFirebaseMonitoringRequest(compCode, keys, false).catch(() => { });
    }
  };

  const handleUpdateIdleThreshold = async (seconds: number) => {
    const updated = await apiFetch('/api/organization', {
      method: 'PUT',
      body: JSON.stringify({ idleThresholdSeconds: seconds }),
    });
    setDb(updated);
  };

  const handleUpdateCategoryProductivity = async (
    categoryId: string,
    productivity: ProductivityClassification
  ) => {
    const updated = await apiFetch(`/api/application-categories/${categoryId}`, {
      method: 'PATCH',
      body: JSON.stringify({ productivity }),
    });
    setDb(updated);
  };

  const handleAddCategoryRule = async (payload: {
    applicationName: string;
    executableName: string;
    categoryName: string;
    productivity: ProductivityClassification;
  }) => {
    const updated = await apiFetch('/api/application-categories', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setDb(updated);
  };

  const handleCorrectTimesheet = async (
    timesheetId: string,
    payload: {
      activeSeconds: number;
      idleSeconds: number;
      breakSeconds: number;
      attendanceStatus: AttendanceStatus;
      calculationStatus: TimesheetCalculationStatus;
      correctionReason: string;
    }
  ) => {
    const updated = await apiFetch(`/api/timesheets/${timesheetId}/correct`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setDb(updated);
  };

  const handleCorrectAttendance = async (
    attendanceId: string,
    payload: {
      status: AttendanceStatus;
      lateMinutes: number;
      earlyLeaveMinutes: number;
      correctionNote: string;
    }
  ) => {
    const updated = await apiFetch(`/api/attendance/${attendanceId}/correct`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setDb(updated);
  };

  const handleLogReportExport = async (
    reportType: string,
    filterSummary: string,
    rowCount: number
  ) => {
    const updated = await apiFetch('/api/reports/log-export', {
      method: 'POST',
      body: JSON.stringify({ reportType, filterSummary, rowCount }),
    });
    setDb(updated);
  };

  const handleCreateDepartment = async (payload: {
    name: string;
    code: string;
    managerName: string;
    description: string;
  }) => {
    const updated = await apiFetch('/api/departments', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setDb(updated);
  };

  const handleCreateTeam = async (payload: {
    name: string;
    departmentId: string;
    leadName: string;
    description: string;
  }) => {
    const updated = await apiFetch('/api/teams', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setDb(updated);
  };

  const handleEnrollDevice = async (payload: {
    hostname: string;
    employeeId?: string;
    osVersion: string;
    initialStatus?: DeviceEnrollmentStatus;
  }) => {
    const data = await apiFetch('/api/devices', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setDb(data.db);
    if (data.device && data.deviceSecret) {
      return {
        deviceCode: data.device.deviceCode,
        hostname: data.device.hostname,
        enrollmentToken: data.enrollmentToken,
        deviceSecret: data.deviceSecret,
      };
    }
    return null;
  };

  const handleDeviceLifecycleAction = async (
    deviceId: string,
    action: 'APPROVE' | 'ACTIVATE' | 'DEACTIVATE' | 'REVOKE' | 'ROTATE_SECRET'
  ) => {
    const data = await apiFetch(`/api/devices/${deviceId}/lifecycle`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    });
    setDb(data.db);
    if (action === 'ROTATE_SECRET' && data.rotatedSecret) {
      const dev = (data.db as DatabaseState).devices.find((d) => d.id === deviceId);
      return {
        deviceCode: dev ? dev.deviceCode : deviceId,
        hostname: dev ? dev.hostname : 'WINDOWS-PC',
        enrollmentToken: data.rotatedEnrollmentToken || '',
        deviceSecret: data.rotatedSecret,
      };
    }
    return null;
  };

  const handleUpdateOrganization = async (updates: Partial<Organization>) => {
    const updated = await apiFetch('/api/organization', {
      method: 'PUT',
      body: JSON.stringify(updates),
    });
    setDb(updated);

    // Sync Company Details & License to Firebase Cloud
    if (updated?.organization?.companyCode) {
      syncCompanyToFirebase({
        companyCode: updated.organization.companyCode,
        companyName: updated.organization.name,
        adminEmail: currentAdmin?.email || 'admin@company.com',
        adminName: updated.organization.adminName || currentAdmin?.name,
      }).catch((err) => console.warn('[Firebase Cloud] Org sync notice:', err));
    }
  };

  const handleCreateAdminUser = async (payload: {
    username: string;
    name: string;
    email: string;
    password: string;
    role: AdminRole;
  }) => {
    const updated = await apiFetch('/api/admins', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setDb(updated);

    // Synchronize newly invited administrator to Firebase Cloud company_members collection
    if (updated?.organization?.companyCode && payload.email) {
      addCompanyMemberToFirebase({
        companyCode: updated.organization.companyCode,
        companyName: updated.organization.name,
        email: payload.email,
        name: payload.name,
        designation: payload.role || 'Administrator',
        role: 'admin',
        invitedBy: currentAdmin?.email || 'Super Administrator',
      }).catch((err) => console.warn('[Firebase Cloud] Admin member sync notice:', err));
    }
  };

  const handleDeleteAdminUser = async (adminId: string) => {
    const targetAdmin = db?.adminUsers?.find((u) => u.id === adminId);
    const updated = await apiFetch(`/api/admins/${adminId}`, {
      method: 'DELETE',
    });
    setDb(updated);

    // Remove administrator access from Firebase Cloud
    if (updated?.organization?.companyCode && targetAdmin?.email) {
      removeCompanyMemberFromFirebase(updated.organization.companyCode, targetAdmin.email)
        .catch((err) => console.warn('[Firebase Cloud] Admin member removal notice:', err));
    }
  };

  const handleChangePassword = async (currentPassword: string, newPassword: string) => {
    await apiFetch('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
  };

  const handleDownloadBackup = async (format: 'sql' | 'json') => {
    const res = await fetch(`/api/database/backup?format=${format}`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (!res.ok) {
      throw new Error('Failed to generate database backup.');
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateStamp = businessDate(Date.now(), db?.organization);
    a.href = url;
    a.download =
      format === 'sql'
        ? `office-boy-tracker-postgresql-${dateStamp}.sql`
        : `office-boy-tracker-backup-${dateStamp}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    await loadBootstrap();
  };

  const listArchives = useCallback(() => apiFetch('/api/database/archives'), [apiFetch]);
  const handleRestoreBackup = async (snapshot: unknown) => {
    await apiFetch('/api/database/restore', {
      method: 'POST',
      body: JSON.stringify(snapshot),
    });
    sessionStorage.removeItem('obt_selfhosted_token');
    sessionStorage.removeItem('obt_device_bound_admin');
    setAuthToken('');
    setCurrentAdmin(null);
    setDb(null);
    window.alert('Restore complete. Sign in again with your current administrator account.');
  };

  // 1. Quick-Toggle Mode (Windows + @) or Unauthenticated: Render Unified Login Screen
  if (showQuickLogin || (!employeeSession && !authToken) || (!loading && !db && !employeeSession)) {
    return (
      <UnifiedLoginView
        onAdminLoginSuccess={async (token, adminUser) => {
          const today = businessDate(Date.now(), db?.organization);
          sessionStorage.setItem('obt_session_authenticated_date', today);
          sessionStorage.setItem('obt_session_active_confirmed', 'true');
          localStorage.removeItem('obt_logged_out');
          sessionStorage.setItem('obt_selfhosted_token', token);
          if (adminUser) {
            sessionStorage.setItem('obt_device_bound_admin', JSON.stringify(adminUser));
          }
          setLoading(true);
          setAuthToken(token);
          setCurrentAdmin(adminUser);
          sessionStorage.removeItem('obt_employee_session');
          setEmployeeSession(null);
          setShowQuickLogin(false);
          const ok = await loadBootstrap(token);
          return ok;
        }}
        onEmployeeLoginSuccess={async (sessionData) => {
          const today = businessDate(Date.now(), db?.organization);
          sessionStorage.setItem('obt_session_authenticated_date', today);
          sessionStorage.setItem('obt_session_active_confirmed', 'true');
          localStorage.removeItem('obt_logged_out');
          sessionStorage.removeItem('obt_selfhosted_token');
          sessionStorage.removeItem('obt_device_bound_admin');
          setAuthToken('');
          setCurrentAdmin(null);
          setDb(null);
          setEmployeeSession(sessionData);
          sessionStorage.setItem('obt_employee_session', JSON.stringify(sessionData));
          setShowQuickLogin(false);
          if (window.electronAPI?.setWidgetMode) {
            await window.electronAPI.setWidgetMode(true);
          }
        }}
        activeServerUrl={null}
        employeeServerUrl={employeeServerUrl}
        setEmployeeServerUrl={setEmployeeServerUrl}
        connectedCompany={connectedCompany}
        setConnectedCompany={setConnectedCompany}
        companyCodeInput={companyCodeInput}
        setCompanyCodeInput={setCompanyCodeInput}
        discoveredHosts={discoveredHosts}
        discoveringLan={discoveringLan}
        scanForCompanyHosts={scanForCompanyHosts}
        handleConnectCompany={handleConnectCompany}
        isQuickToggle={showQuickLogin && !!employeeSession}
        activeEmployeeName={employeeSession?.name}
        onCancelQuickToggle={employeeSession ? handleCancelQuickLogin : undefined}
      />
    );
  }

  // 2. Employee Session Active: Render minimal distraction-free background tracker widget ONLY
  if (employeeSession) {
    return (
      <EmployeeTrackerWidget
        session={employeeSession}
        onLogout={handleEmployeeLogout}
        onSwitchUser={handleQuickToggleLogin}
      />
    );
  }

  if (loading && !db) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#EEF2F7] dark:bg-slate-950 text-[#15437E] dark:text-slate-300">
        <div className="flex items-center gap-3 text-sm font-bold">
          <RefreshCw className="w-5 h-5 animate-spin text-[#15437E]" />
          Loading Office Boy Tracker Workspace...
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen overflow-hidden flex bg-[#EEF2F7] dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Left Royal Navy Sidebar with Golden Yellow Right Border (Exact Match to Reference UI) */}
      <aside
        className={`${sidebarExpanded ? 'w-56' : 'w-[86px]'
          } h-full shrink-0 bg-[#15437E] text-white flex flex-col justify-between border-r-[3px] border-[#FACC15] transition-all duration-200 select-none z-20`}
      >
        {/* Top Golden Yellow Ring Logo Button (Toggles Compact Rail / Expanded Labels) */}
        <div>
          <div className="h-18 flex items-center justify-center border-b border-white/10 px-2">
            <button
              type="button"
              onClick={() => setSidebarExpanded(!sidebarExpanded)}
              title="Toggle Navigation Rail Width"
              className="flex items-center gap-2.5 cursor-pointer group"
            >
              <div className="w-10 h-10 flex items-center justify-center group-hover:scale-105 transition-transform overflow-hidden">
                <img
                  src={APP_LOGO_DATA_URL}
                  alt="Office Boy Tracker"
                  className="w-full h-full object-contain"
                />
              </div>
              {sidebarExpanded && (
                <div className="text-left">
                  <div className="text-xs font-extrabold tracking-tight text-white">
                    OFFICE BOY
                  </div>
                  <div className="text-[9px] font-mono text-[#FACC15]">TRACKER</div>
                </div>
              )}
            </button>
          </div>

          {/* 11 Navigation Items (Icon-Above-Label in Compact Mode, Side-by-Side in Expanded Mode) */}
          <nav className="py-3 px-2 space-y-1 overflow-y-auto max-h-[calc(100vh-130px)]">
            {NAV_ITEMS.filter(item => item.id !== 'screen_monitoring' || currentAdmin?.role === 'SUPER_ADMIN').map((item) => {
              const Icon = item.icon;
              const isActive = activeNav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveNav(item.id)}
                  title={item.fullLabel} aria-current={isActive ? 'page' : undefined}
                  className={`w-full rounded-xl transition-colors cursor-pointer ${sidebarExpanded
                      ? 'flex items-center gap-3 px-3 py-2.5 text-left'
                      : 'flex flex-col items-center justify-center py-2 px-1 text-center gap-1'
                    } ${isActive
                      ? 'bg-white/10 text-white'
                      : 'text-[#BCD4F2] hover:text-white hover:bg-white/5'
                    }`}
                >
                  <div
                    className={`p-1.5 rounded-lg ${isActive ? 'bg-[#FACC15] text-[#0F294A]' : 'text-[#BCD4F2]'
                      }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <span
                    className={`${sidebarExpanded ? 'text-xs' : 'text-[11px]'
                      } font-bold tracking-tight leading-tight truncate max-w-full ${isActive ? 'text-white' : 'text-[#BCD4F2]'
                      }`}
                  >
                    {sidebarExpanded ? item.fullLabel : item.shortLabel}
                  </span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Version Footer */}
        <div className="py-3 px-1 border-t border-white/10 flex items-center justify-center gap-1.5 text-[10px] font-mono text-[#BCD4F2]">
          {sidebarExpanded && <Cloud className="w-3.5 h-3.5" />}
          <span className="whitespace-nowrap">v{appVersion}</span>
        </div>
      </aside>

      {/* Main Workspace Container */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        {/* Top Bar (Exact Match to Reference Header: Workspace Dropdown + LIVE Pill + Refresh | Centered Search Pill | Calendar + Bell + Admin Profile + Window Icons) */}
        <header className="workspace-header h-16 bg-[#EEF2F7] dark:bg-slate-900 border-b border-slate-200/70 dark:border-slate-800 shrink-0 sticky top-0 z-30 app-region-drag select-none">
          {/* Left Group */}
          <div className="header-tools app-region-no-drag">
            <span role="status" className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-extrabold tracking-wide ${socketConnected ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-900'}`}>
              <span className="w-1.5 h-1.5 rounded-full bg-current" />
              {socketConnected ? 'LIVE' : 'OFFLINE'}
            </span>

            {/* Simplified LAN Connection, Company Code & Host IP Combined Icon */}
            <button
              type="button"
              onClick={() => setShowConnectionModal(true)}
              title="LAN Connection Hub: Company Code, Host IP & Connected Workstations"
              className="inline-flex h-8 items-center gap-1.5 px-2.5 rounded-full bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700/60 text-[#15437E] dark:text-[#FACC15] text-xs font-bold hover:bg-amber-100 dark:hover:bg-amber-900/40 transition-colors cursor-pointer shadow-2xs group"
            >
              <Radio className="w-3.5 h-3.5 text-[#15437E] dark:text-[#FACC15] group-hover:scale-110 transition-transform" />
              <span className="header-lan-label text-[11px] uppercase tracking-wide font-extrabold text-slate-600 dark:text-slate-300">
                LAN
              </span>
              <span title={connectedCompany?.companyCode || db?.organization?.companyCode} className="header-code font-mono text-xs font-black tracking-tight text-[#0F294A] dark:text-amber-300">
                {connectedCompany?.companyCode || db?.organization?.companyCode || 'FGLW-8942'}
              </span>
            </button>

            {/* Google Firebase Live Cloud Sync Pill */}
            <button
              type="button"
              onClick={() => setShowFirebaseModal(true)}
              title={`Firebase Cloud Sync: ${cloudSyncStatus.toUpperCase()} (Click to open Cloud settings)`}
              className="inline-flex h-8 items-center gap-1.5 px-2.5 rounded-full bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 text-xs font-semibold hover:bg-blue-100 dark:hover:bg-blue-900/50 transition cursor-pointer shadow-2xs"
            >
              <Cloud className={`w-3.5 h-3.5 ${cloudSyncStatus === 'syncing' ? 'animate-bounce text-blue-500' : cloudSyncStatus === 'synced' ? 'text-emerald-500' : 'text-blue-600'}`} />
              <span className="header-cloud-label text-[11px] uppercase font-bold tracking-wide">
                {cloudSyncStatus === 'syncing' ? 'Syncing…' : cloudSyncStatus === 'synced' ? 'Cloud Synced' : 'Cloud Sync'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => loadBootstrap()}
              title="Refresh Telemetry"
              className="p-1.5 rounded-full text-slate-500 hover:text-[#15437E] hover:bg-white/60 transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Center Search Bar */}
          <div className="header-search flex items-center bg-white dark:bg-slate-800 rounded-full px-4 py-2 border border-slate-200/70 dark:border-slate-700 shadow-2xs app-region-no-drag">
            <Search className="w-3.5 h-3.5 text-slate-400 mr-2.5 shrink-0" />
            <input
              type="text"
              value={globalSearch}
              onChange={(e) => setGlobalSearch(e.target.value)}
              aria-label="Search employees, computers and applications"
              placeholder="Search employees, computers, apps…"
              className="w-full bg-transparent text-xs text-slate-800 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none"
            />
          </div>

          {/* Right Group */}
          <div className="header-tools app-region-no-drag">
            {/* Day Performance Report Card Trigger (Temporarily Blocked per User Request) */}
            {/* <button
              type="button"
              onClick={() => {
                const target = db?.employees?.find((e) => e.employmentStatus === 'Active') || db?.employees?.[0] || null;
                setDayReportEmployee(target);
              }}
              title="Employee Daily Performance Report Card"
              className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/60 text-amber-900 dark:text-amber-200 text-xs font-bold hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors cursor-pointer shadow-2xs"
            >
              <Award className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              <span className="hidden sm:inline text-[11px] font-black uppercase">Report Card</span>
            </button> */}

            <button
              type="button"
              onClick={() => setShowCalendarModal(true)}
              title="Workforce Shift & Attendance Calendar"
              className="p-1.5 text-slate-500 hover:text-[#15437E] transition-colors cursor-pointer"
            >
              <Calendar className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setShowNotificationsModal(true)}
              title="Audit Logs & System Alerts"
              className="relative p-1.5 text-slate-500 hover:text-[#15437E] transition-colors cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-rose-500 text-white text-[9px] font-bold flex items-center justify-center">
                {Math.min(9, db?.auditLogs.length || 1)}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setDarkMode(!darkMode)}
              title={darkMode ? 'Switch to Light Theme' : 'Switch to Dark Theme'}
              className="p-1.5 text-slate-500 hover:text-[#15437E] transition-colors cursor-pointer"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {/* Admin Profile Pill */}
            <div className="flex items-center gap-2.5 pl-2 border-l border-slate-200 dark:border-slate-800">
              <div className="header-profile-label text-right">
                <div title={currentAdmin?.name} className="header-name text-xs font-extrabold text-slate-900 dark:text-white leading-tight">
                  {currentAdmin?.name || 'System Administrator'}
                </div>
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-green-700 dark:text-green-400 flex items-center justify-end gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A]" />
                  ADMIN
                </div>
              </div>

              <div className="w-8 h-8 rounded-full bg-[#15437E] text-[#FACC15] border-2 border-white shadow-xs flex items-center justify-center text-xs font-extrabold">
                {currentAdmin ? getInitials(currentAdmin.name) : 'AD'}
              </div>

              <button
                type="button"
                onClick={handleLogout}
                title="Sign Out"
                className="p-1 text-slate-400 hover:text-rose-600 transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Desktop Frameless Window Controls (Minimize, Maximize, Close) */}
            <div className="flex items-center gap-1 pl-2 border-l border-slate-200 dark:border-slate-800 app-region-no-drag" style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
              <button
                type="button"
                onClick={() => window.electronAPI?.minimize()}
                title="Minimize Window"
                style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => window.electronAPI?.maximize()}
                title="Maximize / Restore Window"
                style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <Square className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => window.electronAPI?.close()}
                title="Close Application (Minimize to Tray)"
                style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
                className="p-1.5 rounded-lg text-slate-500 hover:text-white hover:bg-rose-600 transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </header>

        {/* Error Alert Banner */}
        {errorMsg && (
          <div className="mx-6 mt-4 p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 flex items-center justify-between text-xs text-rose-800 dark:text-rose-200">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{errorMsg}</span>
            </div>
            <button
              onClick={() => loadBootstrap()}
              className="px-2.5 py-1 rounded bg-rose-100 dark:bg-rose-900 font-semibold hover:bg-rose-200"
            >
              Retry
            </button>
          </div>
        )}

        {/* Active View Content */}
        <main className="flex-1 p-6 overflow-y-auto">
          <React.Suspense fallback={<div role="status" className="p-6 text-sm text-slate-500">Loading…</div>}>
          {db && activeNav === 'dashboard' && (
            <DashboardView
              db={reportDb!}
              adminName={currentAdmin?.name || 'System Administrator'}
              searchQuery={globalSearch}
              onSelectEmployeeDetail={() => setActiveNav('my_team')}
              onNavigateToEnrollment={() => setActiveNav('employee_management')}
              onNavigateToAttendance={() => setActiveNav('attendance')}
              onNavigateToTimesheets={() => setActiveNav('timesheets')}
              onNavigateToTeam={() => setActiveNav('my_team')}
              onViewReportCard={(emp) => setDayReportEmployee(emp)}
            />
          )}

          {db && activeNav === 'my_team' && (
            <MyTeamView
              db={db}
              onCreateEmployee={async (payload) => {
                await handleCreateEmployee(payload);
              }}
              onUpdateEmployee={handleUpdateEmployee}
              onDeleteEmployee={handleDeleteEmployee}
              onViewReportCard={(emp) => setDayReportEmployee(emp)}
            />
          )}

          {db && currentAdmin?.role === 'SUPER_ADMIN' && activeNav === 'screen_monitoring' && (
            <ScreenMonitoringView
              db={db}
              onStartMonitoringSession={handleStartMonitoringSession}
              onStopMonitoringSession={handleStopMonitoringSession}
            />
          )}

          {db && activeNav === 'productivity' && (
            <ProductivityAnalysisView
              db={reportDb!}
              onUpdateIdleThreshold={handleUpdateIdleThreshold}
              onUpdateCategoryProductivity={handleUpdateCategoryProductivity}
              onAddCategoryRule={handleAddCategoryRule}
            />
          )}

          {db && activeNav === 'timesheets' && (
            <TimesheetsView
              db={reportDb!}
              onCorrectTimesheet={handleCorrectTimesheet}
              onViewReportCard={(emp) => setDayReportEmployee(emp)}
            />
          )}

          {db && activeNav === 'timeline' && <TimelineView db={db} />}

          {db && activeNav === 'app_usage' && <AppUsageView db={db} />}

          {db && activeNav === 'attendance' && (
            <AttendanceView
              db={reportDb!}
              onResumeShift={currentAdmin?.role === 'SUPER_ADMIN' ? async id => {
                const updated = await apiFetch('/api/attendance/' + encodeURIComponent(id) + '/resume', {method:'POST'});
                setDb(updated);
              } : undefined}
              onCorrectAttendance={handleCorrectAttendance}
              onViewReportCard={(emp) => setDayReportEmployee(emp)}
            />
          )}

          {db && activeNav === 'reports' && (
            <ReportsAnalyticsView db={reportDb!} onLogReportExport={handleLogReportExport} />
          )}

          {db && activeNav === 'employee_management' && (
            <EmployeeManagementView
              db={db}
              onCreateEmployee={handleCreateEmployee}
              onUpdateEmployee={handleUpdateEmployee}
              onCreateDepartment={handleCreateDepartment}
              onCreateTeam={handleCreateTeam}
              onEnrollDevice={handleEnrollDevice}
              onDeviceLifecycleAction={handleDeviceLifecycleAction}
            />
          )}

          {db && activeNav === 'settings' && (
            <SettingsView
              licenseApi={apiFetch}
              db={db}
              currentAdmin={currentAdmin}
              onUpdateOrganization={handleUpdateOrganization}
              onCreateAdminUser={handleCreateAdminUser}
              onDeleteAdminUser={handleDeleteAdminUser}
              onChangePassword={handleChangePassword}
              onDownloadBackup={handleDownloadBackup}
              listArchives={listArchives}
              onRestoreBackup={handleRestoreBackup}
            />
          )}
          </React.Suspense>
        </main>

        {/* Top Header Interactive Connection Hub Modal (LAN Connect, Company Code & Host IP) */}
        {db && (
          <HeaderConnectionModal
            isOpen={showConnectionModal}
            onClose={() => setShowConnectionModal(false)}
            db={db}
            onUpdateOrganization={handleUpdateOrganization}
            discoveredHosts={discoveredHosts}
            discoveringLan={discoveringLan}
            onScanHosts={scanForCompanyHosts}
            onConnectCompany={handleConnectCompany}
            onManualCloudSync={handleManualCloudSync}
            cloudSyncStatus={cloudSyncStatus}
            lastCloudSyncTime={lastCloudSyncTime}
          />
        )}

        {/* Google Firebase Project Configuration & Diagnostics Modal */}
        <FirebaseConfigModal
          isOpen={showFirebaseModal}
          onClose={() => setShowFirebaseModal(false)}
        />

        {/* Top Header Interactive Calendar Modal */}
        {db && (
          <HeaderCalendarModal
            isOpen={showCalendarModal}
            onClose={() => setShowCalendarModal(false)}
            db={db}
            onNavigateToAttendance={() => {
              setShowCalendarModal(false);
              setActiveNav('attendance');
            }}
            onNavigateToTimesheets={() => {
              setShowCalendarModal(false);
              setActiveNav('timesheets');
            }}
          />
        )}

        {/* Top Header Interactive Notifications Feed Modal */}
        {db && (
          <HeaderNotificationsModal
            isOpen={showNotificationsModal}
            onClose={() => setShowNotificationsModal(false)}
            db={db}
            onNavigate={(section) => {
              setShowNotificationsModal(false);
              if (section === 'dashboard') setActiveNav('dashboard');
              else if (section === 'attendance') setActiveNav('attendance');
              else if (section === 'timesheets') setActiveNav('timesheets');
              else if (section === 'team') setActiveNav('my_team');
              else if (section === 'settings') setActiveNav('settings');
            }}
          />
        )}

        {/* Employee Day Performance Report Card Modal (Admin View) */}
        {dayReportEmployee && db && (
          <EmployeeDayReportCard
            isOpen={Boolean(dayReportEmployee)}
            onClose={() => setDayReportEmployee(null)}
            employee={dayReportEmployee}
            allEmployees={db.employees}
            onSelectEmployee={(emp) => setDayReportEmployee(emp)}
            attendanceRecord={db.attendanceRecords.find(
              (a) =>
                a.employeeId === dayReportEmployee.id &&
                a.date === businessDate(Date.now(), db?.organization)
            )}
            workSession={db.workSessions.find(
              (w) =>
                w.employeeId === dayReportEmployee.id &&
                w.date === businessDate(Date.now(), db?.organization)
            )}
            timesheet={db.timesheets.find(
              (t) =>
                t.employeeId === dayReportEmployee.id &&
                t.date === businessDate(Date.now(), db?.organization)
            )}
            appUsages={db.applicationUsages}
              db={reportDb!}
            organizationName={db.organization.name}
          />
        )}
      </div>
    </div>
  );
}
