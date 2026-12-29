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
import { DashboardView } from './components/DashboardView';
import { MyTeamView } from './components/MyTeamView';
import { ScreenMonitoringView } from './components/ScreenMonitoringView';
import { ProductivityAnalysisView } from './components/ProductivityAnalysisView';
import { TimesheetsView } from './components/TimesheetsView';
import { TimelineView } from './components/TimelineView';
import { AppUsageView } from './components/AppUsageView';
import { AttendanceView } from './components/AttendanceView';
import { ReportsAnalyticsView } from './components/ReportsAnalyticsView';
import { EmployeeManagementView } from './components/EmployeeManagementView';
import { SettingsView } from './components/SettingsView';
import { EmployeeTrackerWidget, type EmployeeSessionData } from './components/EmployeeTrackerWidget';
import { UnifiedLoginView } from './components/UnifiedLoginView';
import { HeaderCalendarModal } from './components/HeaderCalendarModal';
import { HeaderNotificationsModal } from './components/HeaderNotificationsModal';
import { HeaderConnectionModal } from './components/HeaderConnectionModal';
import { EmployeeDayReportCard } from './components/EmployeeDayReportCard';
import { FirebaseConfigModal } from './components/FirebaseConfigModal';
import {
  isFirebaseConfigured,
  syncDatabaseToFirebase,
  subscribeToFirebaseEmployees,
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
  const [activeNav, setActiveNav] = useState<NavSectionId>('dashboard');
  const [sidebarExpanded, setSidebarExpanded] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');

  // Sticky Device Binding: Check if device has an active authenticated session
  const todayStr = new Date().toISOString().slice(0, 10);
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
    const saved = localStorage.getItem('obt_employee_session');
    if (saved) {
      try {
        let sess = JSON.parse(saved);
        if (sess && sess.sessionStartedAt && sess.sessionStartedAt.slice(0, 10) !== todayStr) {
          sess = { ...sess, sessionStartedAt: new Date().toISOString() };
          localStorage.setItem('obt_employee_session', JSON.stringify(sess));
        }
        return sess;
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
        const res = await fetchWithTimeout('/api/lan/info', {}, 1500);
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
    sessionStorage.removeItem('obt_session_authenticated_date');
    sessionStorage.removeItem('obt_session_active_confirmed');
    localStorage.setItem('obt_logged_out', 'true');
    localStorage.removeItem('obt_employee_session');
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
      if (data.db?.organization?.companyCode) {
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

    socket.on('employee:status_updated', ({ employeeId, status, lastPingAt, activeSeconds, idleSeconds, breakSeconds }: any) => {
      if (!employeeId) return;
      const todayIso = new Date().toISOString().slice(0, 10);
      setDb((prevDb) => {
        if (!prevDb) return prevDb;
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
        const total = safeA + safeI + safeB;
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
                  status: status === 'Offline' ? 'Completed' : status,
                }
              : w
          ),
          timesheets: prevDb.timesheets.map((t) =>
            t.employeeId === employeeId && t.date === todayIso
              ? {
                  ...t,
                  activeSeconds: Math.max(t.activeSeconds, safeA),
                  idleSeconds: Math.max(t.idleSeconds, safeI),
                  breakSeconds: Math.max(t.breakSeconds, safeB),
                  totalTrackedSeconds: Math.max(t.totalTrackedSeconds, total),
                  lastActivityAt: lastPingAt || t.lastActivityAt,
                  calculationStatus: status === 'Offline' ? 'Finalized' : 'In Progress',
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

  // Realtime Google Firebase 2-Way Cloud Sync (Background Sync Loop)
  useEffect(() => {
    if (!db || !authToken || !isFirebaseConfigured()) return;

    let isMounted = true;
    const syncToCloud = async () => {
      try {
        setCloudSyncStatus('syncing');
        await syncDatabaseToFirebase(db);
        if (isMounted) {
          setCloudSyncStatus('synced');
          setLastCloudSyncTime(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
        }
      } catch (err) {
        console.warn('[Firebase Cloud Sync] Background sync warning:', err);
        if (isMounted) setCloudSyncStatus('error');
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
  }, [db?.organization?.id, db?.employees?.length, db?.timesheets?.length, authToken]);

  // Keep live employees ref so Firebase snapshot listeners never drop newly loaded/added staff
  const employeesRef = useRef<Employee[]>([]);
  employeesRef.current = db?.employees || [];

  // Clock-skew-proof remote heartbeat tracker (measures age using Admin PC's own clock when lastPingAt CHANGES!)
  const cloudPingTrackerRef = useRef<Map<string, { lastPingAt: string; receivedAtMs: number; isInitial: boolean }>>(new Map());

  // Subscribe to real-time employee presence and live cloud sessions from Firebase
  useEffect(() => {
    if (!authToken || !isFirebaseConfigured()) return;

    const checkPingAlive = (key: string, dateStr: string | undefined, lastPingIso: string | undefined, status: string): { alive: boolean; adminClockPingIso: string } => {
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      if (!status || status === 'Offline') {
        cloudPingTrackerRef.current.delete(key);
        return { alive: false, adminClockPingIso: lastPingIso || nowIso };
      }
      const todayIso = nowIso.slice(0, 10);
      const effectiveDate = dateStr || lastPingIso?.slice(0, 10);
      if (effectiveDate && effectiveDate < todayIso) {
        cloudPingTrackerRef.current.delete(key);
        return { alive: false, adminClockPingIso: lastPingIso || nowIso };
      }
      if (!lastPingIso) {
        return { alive: false, adminClockPingIso: nowIso };
      }

      const prev = cloudPingTrackerRef.current.get(key);
      if (!prev) {
        // First snapshot seen after Admin opened: allow 5-min clock skew tolerance
        const lastMs = new Date(lastPingIso).getTime();
        const ageMs = isNaN(lastMs) ? Infinity : nowMs - lastMs;
        const initiallyRecent = ageMs >= -10 * 60_000 && ageMs <= 5 * 60_000;
        cloudPingTrackerRef.current.set(key, { lastPingAt: lastPingIso, receivedAtMs: nowMs, isInitial: true });
        return { alive: initiallyRecent, adminClockPingIso: initiallyRecent ? nowIso : lastPingIso };
      }

      if (prev.lastPingAt !== lastPingIso) {
        // Timestamp CHANGED -> remote PC genuinely sent a fresh heartbeat RIGHT NOW (immune to clock skew!)
        cloudPingTrackerRef.current.set(key, { lastPingAt: lastPingIso, receivedAtMs: nowMs, isInitial: false });
        return { alive: true, adminClockPingIso: nowIso };
      }

      // Same timestamp as previously seen: alive only if last change arrived within 90s
      const elapsedSinceSeen = nowMs - prev.receivedAtMs;
      if (prev.isInitial) {
        const lastMs = new Date(lastPingIso).getTime();
        const ageMs = isNaN(lastMs) ? Infinity : nowMs - lastMs;
        const stillRecent = ageMs >= -10 * 60_000 && ageMs <= 5 * 60_000 && elapsedSinceSeen <= 90_000;
        return { alive: stillRecent, adminClockPingIso: stillRecent ? new Date(prev.receivedAtMs).toISOString() : lastPingIso };
      }
      const alive = elapsedSinceSeen <= 90_000;
      return { alive, adminClockPingIso: alive ? new Date(prev.receivedAtMs).toISOString() : lastPingIso };
    };

    // 1. Live Employee Presence Sync
    const unsubPresence = subscribeToFirebaseEmployees((cloudEmployees) => {
      if (!cloudEmployees || cloudEmployees.length === 0) return;
      setDb((prev) => {
        if (!prev) return prev;
        const updatedEmployees = prev.employees.map((localEmp) => {
          const cloudMatch = cloudEmployees.find((c) => {
            if (c.id === localEmp.id) return true;
            if (c.employeeCode && localEmp.employeeCode && c.employeeCode === localEmp.employeeCode) return true;
            if (c.email && localEmp.email && c.email.toLowerCase() === localEmp.email.toLowerCase()) return true;
            if (c.username && localEmp.username && c.username.toLowerCase() === localEmp.username.toLowerCase()) return true;
            return false;
          });
          if (cloudMatch && cloudMatch.lastSyncAt) {
            const { alive, adminClockPingIso } = checkPingAlive(
              `emp_${localEmp.id}`,
              cloudMatch.lastSyncAt.slice(0, 10),
              cloudMatch.lastSyncAt,
              cloudMatch.currentStatus
            );
            return {
              ...localEmp,
              currentStatus: alive ? cloudMatch.currentStatus : 'Offline',
              lastSyncAt: alive ? adminClockPingIso : (localEmp.lastSyncAt || cloudMatch.lastSyncAt),
              lastActiveExe: alive ? (cloudMatch.lastActiveExe || localEmp.lastActiveExe) : localEmp.lastActiveExe,
            };
          }
          return localEmp;
        });
        return { ...prev, employees: updatedEmployees };
      });
    });

    // 2. Live Cloud Sessions Sync for Remote Staff (different LANs / other countries)
    let unsubSessions = () => { };
    const compCode = db?.organization?.companyCode?.trim().toUpperCase();
    if (compCode) {
      unsubSessions = subscribeToCompanySessions(compCode, async (cloudSessions) => {
        if (!cloudSessions || cloudSessions.length === 0) return;
        const today = new Date().toISOString().slice(0, 10);
        const now = new Date().toISOString();

        for (const cs of cloudSessions) {
          const targetDate = cs.date || cs.sessionStartedAt?.slice(0, 10) || today;
          const pingKey = `sess_${cs.employeeCode || cs.email || cs.employeeId}`;
          const { alive, adminClockPingIso } = checkPingAlive(pingKey, targetDate, cs.lastPingAt, cs.status);
          const isStalePreviousDay = targetDate < today;
          const effectiveStatus = alive ? cs.status : 'Offline';

          // Identify local employee using LIVE ref (never stale closure)
          const localEmp = employeesRef.current.find((e) => {
            if (e.id === cs.employeeId) return true;
            if (e.employeeCode && cs.employeeCode && e.employeeCode === cs.employeeCode) return true;
            if (e.email && cs.email && e.email.toLowerCase() === cs.email.toLowerCase()) return true;
            return false;
          });

          if (!localEmp) continue;

          // Only forward GENUINELY ALIVE remote heartbeats (with Admin-clock ping timestamp so clock skew NEVER kills live tracking!)
          if (alive) {
            try {
              await apiFetch('/api/employee/lan-status', {
                method: 'POST',
                body: JSON.stringify({
                  employeeId: localEmp.id,
                  status: effectiveStatus,
                  durationSeconds: 0,
                  sessionStartedAt: cs.sessionStartedAt,
                  activeSeconds: typeof cs.activeSeconds === 'number' ? cs.activeSeconds : undefined,
                  idleSeconds: cs.idleSeconds || 0,
                  lastPingAt: adminClockPingIso,
                  source: 'firebase',
                  activeApplication: cs.activeApplication,
                  executableName: cs.executableName,
                  windowTitle: cs.windowTitle,
                  hostname: cs.hostname,
                }),
              });
            } catch (err) {
              console.warn('[Remote Session Sync Notice]', err);
            }
          }

          // Directly update in-memory React state for instantaneous UI responsiveness
          setDb((prev) => {
            if (!prev) return prev;
            const realPingAt = alive ? adminClockPingIso : cs.lastPingAt;
            const updatedEmployees = prev.employees.map((e) =>
              e.id === localEmp.id
                ? {
                    ...e,
                    currentStatus: effectiveStatus,
                    lastSyncAt: realPingAt && realPingAt > (e.lastSyncAt || '') ? realPingAt : e.lastSyncAt,
                    lastActiveExe: alive ? (cs.activeApplication || e.lastActiveExe) : e.lastActiveExe,
                  }
                : e
            );

            // Use explicit activeSeconds from client (never inflate by double-counting idle!)
            const idleSec = Math.max(0, Math.round(cs.idleSeconds || 0));
            const activeSec = typeof cs.activeSeconds === 'number'
              ? Math.max(0, Math.round(cs.activeSeconds))
              : Math.max(0, Math.round((cs.totalElapsedSeconds || 0) - idleSec));
            const totalSec = activeSec + idleSec;

            // Ensure Attendance record is PRESENT
            let updatedAttendance = [...prev.attendanceRecords];
            const attIndex = updatedAttendance.findIndex((a) => a.employeeId === localEmp.id && a.date === targetDate);
            const resolvedLogoutAt = !alive ? (cs.lastPingAt || cs.sessionStartedAt || now) : null;
            if (attIndex >= 0) {
              const cur = updatedAttendance[attIndex];
              const nextActive = Math.max(cur.activeSeconds, activeSec);
              const nextIdle = Math.max(cur.idleSeconds, idleSec);
              updatedAttendance[attIndex] = {
                ...cur,
                status: 'Present',
                activeSeconds: nextActive,
                idleSeconds: nextIdle,
                totalTrackedSeconds: nextActive + nextIdle + (cur.breakSeconds || 0),
                lastLogoutAt: alive ? null : (cur.lastLogoutAt || resolvedLogoutAt),
                updatedAt: now,
              };
            } else {
              updatedAttendance.unshift({
                id: `att_cloud_${Date.now()}_${localEmp.id}`,
                employeeId: localEmp.id,
                date: targetDate,
                status: 'Present',
                firstLoginAt: cs.sessionStartedAt || cs.lastPingAt || now,
                lastLogoutAt: resolvedLogoutAt,
                totalTrackedSeconds: totalSec,
                activeSeconds: activeSec,
                idleSeconds: idleSec,
                breakSeconds: 0,
                lateMinutes: 0,
                earlyLeaveMinutes: 0,
                correctedByAdminId: null,
                correctionNote: null,
                isDemoRecord: false,
                updatedAt: now,
              });
            }

            // Ensure Work Session is ACTIVE (or Completed if Offline/stale/previous day)
            let updatedWorkSessions = [...prev.workSessions];
            const wsIndex = updatedWorkSessions.findIndex((w) => w.employeeId === localEmp.id && w.date === targetDate);
            const resolvedWsStatus: 'Active' | 'Idle' | 'On Break' | 'Completed' =
              !alive || effectiveStatus === 'Offline' ? 'Completed' : effectiveStatus;
            if (wsIndex >= 0) {
              const cur = updatedWorkSessions[wsIndex];
              updatedWorkSessions[wsIndex] = {
                ...cur,
                status: resolvedWsStatus,
                systemLogoutAt: alive ? null : (cur.systemLogoutAt || resolvedLogoutAt),
                activeSeconds: Math.max(cur.activeSeconds, activeSec),
                idleSeconds: Math.max(cur.idleSeconds, idleSec),
                lastActivityAt: cs.lastPingAt && cs.lastPingAt > (cur.lastActivityAt || '') ? cs.lastPingAt : cur.lastActivityAt,
              };
            } else {
              updatedWorkSessions.unshift({
                id: `ws_cloud_${Date.now()}_${localEmp.id}`,
                employeeId: localEmp.id,
                deviceId: localEmp.assignedDeviceId || null,
                date: targetDate,
                systemLoginAt: cs.sessionStartedAt || cs.lastPingAt || now,
                systemLogoutAt: resolvedLogoutAt,
                firstActivityAt: cs.sessionStartedAt || cs.lastPingAt || now,
                lastActivityAt: cs.lastPingAt || cs.sessionStartedAt || now,
                activeSeconds: activeSec,
                idleSeconds: idleSec,
                breakSeconds: 0,
                offlineSeconds: 0,
                keyboardEventsCount: 0,
                mouseEventsCount: 0,
                status: resolvedWsStatus,
                isDemoRecord: false,
              });
            }

            // Ensure Timesheet Record is present and active/finalized
            let updatedTimesheets = [...(prev.timesheets || [])];
            const tsIndex = updatedTimesheets.findIndex((t) => t.employeeId === localEmp.id && t.date === targetDate);
            const resolvedCalcStatus = !alive ? 'Finalized' : 'In Progress';
            if (tsIndex >= 0) {
              const cur = updatedTimesheets[tsIndex];
              const nextActive = Math.max(cur.activeSeconds, activeSec);
              const nextIdle = Math.max(cur.idleSeconds, idleSec);
              updatedTimesheets[tsIndex] = {
                ...cur,
                activeSeconds: nextActive,
                idleSeconds: nextIdle,
                totalTrackedSeconds: nextActive + nextIdle + (cur.breakSeconds || 0),
                systemLogoutAt: alive ? null : (cur.systemLogoutAt || resolvedLogoutAt),
                lastActivityAt: cs.lastPingAt && cs.lastPingAt > (cur.lastActivityAt || '') ? cs.lastPingAt : cur.lastActivityAt,
                attendanceStatus: 'Present',
                calculationStatus: resolvedCalcStatus,
                updatedAt: now,
              };
            } else {
              updatedTimesheets.unshift({
                id: `ts_cloud_${Date.now()}_${localEmp.id}`,
                employeeId: localEmp.id,
                date: targetDate,
                systemLoginAt: cs.sessionStartedAt || cs.lastPingAt || now,
                systemLogoutAt: resolvedLogoutAt,
                firstActivityAt: cs.sessionStartedAt || cs.lastPingAt || now,
                lastActivityAt: cs.lastPingAt || cs.sessionStartedAt || now,
                totalTrackedSeconds: totalSec,
                activeSeconds: activeSec,
                idleSeconds: idleSec,
                breakSeconds: 0,
                offlineSeconds: 0,
                sessionCount: 1,
                attendanceStatus: 'Present',
                calculationStatus: resolvedCalcStatus,
                correctedByAdminId: null,
                correctionReason: null,
                isDemoRecord: false,
                updatedAt: now,
              });
            }

            // Ensure Device record reflects the connecting workstation's actual computer name
            let updatedDevices = [...prev.devices];
            if (cs.hostname) {
              const remoteHost = cs.hostname.trim().toUpperCase();
              const devIndex = updatedDevices.findIndex(
                (d) => d.id === localEmp.assignedDeviceId || d.employeeId === localEmp.id
              );
              if (devIndex >= 0) {
                updatedDevices[devIndex] = {
                  ...updatedDevices[devIndex],
                  hostname: remoteHost,
                  isOnline: alive,
                  lastHeartbeatAt: cs.lastPingAt || updatedDevices[devIndex].lastHeartbeatAt,
                };
              } else if (!isStalePreviousDay) {
                const newDev = {
                  id: `dev_cloud_${localEmp.id}`,
                  organizationId: prev.organization?.id || '',
                  employeeId: localEmp.id,
                  deviceCode: `WIN-WS-${101 + updatedDevices.length}`,
                  hostname: remoteHost,
                  osVersion: 'Windows 11 Enterprise x64',
                  agentVersion: 'v2.4.0',
                  enrollmentTokenPreview: 'obt_enroll_active',
                  enrollmentStatus: 'Active' as const,
                  isAuthorized: true,
                  isOnline: alive,
                  screenStreamAllowed: true,
                  lastHeartbeatAt: cs.lastPingAt || now,
                  enrolledAt: now,
                  ipAddress: 'Remote Client',
                  createdAt: now,
                };
                updatedDevices.push(newDev);
              }
            }

            return {
              ...prev,
              employees: updatedEmployees,
              devices: updatedDevices,
              attendanceRecords: updatedAttendance,
              workSessions: updatedWorkSessions,
              timesheets: updatedTimesheets,
            };
          });
        }
      });
    }

    return () => {
      unsubPresence();
      unsubSessions();
    };
  }, [authToken, db?.organization?.companyCode]);

  // Client-side 15s watchdog sweep: immediately flip any employee/session >90s without a heartbeat to Offline/Finalized
  useEffect(() => {
    if (!authToken) return;
    const sweep = () => {
      const nowMs = Date.now();
      const todayIso = new Date(nowMs).toISOString().slice(0, 10);
      setDb((prev) => {
        if (!prev) return prev;
        let changed = false;

        const nextEmployees = prev.employees.map((e) => {
          if (e.currentStatus !== 'Offline') {
            const lastMs = e.lastSyncAt ? new Date(e.lastSyncAt).getTime() : 0;
            if (!lastMs || nowMs - lastMs > 90_000 || e.lastSyncAt!.slice(0, 10) < todayIso) {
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

        const nextWorkSessions = prev.workSessions.map((ws) => {
          if (ws.status !== 'Completed') {
            const lastMs = ws.lastActivityAt ? new Date(ws.lastActivityAt).getTime() : 0;
            if (!lastMs || nowMs - lastMs > 90_000 || ws.date < todayIso) {
              changed = true;
              return {
                ...ws,
                status: 'Completed' as const,
                systemLogoutAt: ws.systemLogoutAt || ws.lastActivityAt || ws.firstActivityAt,
              };
            }
          }
          return ws;
        });

        const nextTimesheets = prev.timesheets.map((ts) => {
          if (ts.calculationStatus === 'In Progress') {
            const lastMs = ts.lastActivityAt ? new Date(ts.lastActivityAt).getTime() : 0;
            if (!lastMs || nowMs - lastMs > 90_000 || ts.date < todayIso) {
              changed = true;
              return {
                ...ts,
                calculationStatus: 'Finalized' as const,
                systemLogoutAt: ts.systemLogoutAt || ts.lastActivityAt || ts.firstActivityAt,
              };
            }
          }
          return ts;
        });

        if (!changed) return prev;
        return {
          ...prev,
          employees: nextEmployees,
          devices: nextDevices,
          workSessions: nextWorkSessions,
          timesheets: nextTimesheets,
        };
      });
    };

    const timer = setInterval(sweep, 15_000);
    return () => clearInterval(timer);
  }, [authToken]);

  // Load Historical Daily Records from Firebase Cloud (for previous days timesheets & attendance)
  useEffect(() => {
    const compCode = db?.organization?.companyCode?.trim().toUpperCase();
    if (!authToken || !compCode || !isFirebaseConfigured()) return;

    fetchCompanyDailyRecords(compCode).then((historicalRecords) => {
      if (!historicalRecords || historicalRecords.length === 0) return;

      setDb((prev) => {
        if (!prev) return prev;
        let updatedAttendance = [...prev.attendanceRecords];
        let updatedWorkSessions = [...prev.workSessions];
        let updatedTimesheets = [...(prev.timesheets || [])];

        for (const cs of historicalRecords) {
          const targetDate = cs.date || cs.sessionStartedAt?.slice(0, 10);
          if (!targetDate) continue;

          const localEmp = prev.employees.find((e) => {
            if (e.id === cs.employeeId) return true;
            if (e.employeeCode && cs.employeeCode && e.employeeCode === cs.employeeCode) return true;
            if (e.email && cs.email && e.email.toLowerCase() === cs.email.toLowerCase()) return true;
            return false;
          });
          if (!localEmp) continue;

          const idleSec = Math.max(0, Math.round(cs.idleSeconds || 0));
          const activeSec = typeof cs.activeSeconds === 'number'
            ? Math.max(0, Math.round(cs.activeSeconds))
            : Math.max(0, Math.round((cs.totalElapsedSeconds || 0) - idleSec));
          const totalSec = activeSec + idleSec;
          const todayIso = new Date().toISOString().slice(0, 10);
          const pingMs = cs.lastPingAt ? new Date(cs.lastPingAt).getTime() : 0;
          const isHistAlive =
            targetDate === todayIso &&
            cs.status !== 'Offline' &&
            pingMs > 0 &&
            Date.now() - pingMs <= 90_000;
          const histLogout = isHistAlive ? null : (cs.lastPingAt || cs.sessionStartedAt || targetDate);

          // Ingest into Attendance
          const attIndex = updatedAttendance.findIndex((a) => a.employeeId === localEmp.id && a.date === targetDate);
          if (attIndex >= 0) {
            const cur = updatedAttendance[attIndex];
            const nextActive = Math.max(cur.activeSeconds, activeSec);
            const nextIdle = Math.max(cur.idleSeconds, idleSec);
            updatedAttendance[attIndex] = {
              ...cur,
              activeSeconds: nextActive,
              idleSeconds: nextIdle,
              totalTrackedSeconds: nextActive + nextIdle + (cur.breakSeconds || 0),
              lastLogoutAt: isHistAlive ? null : (cur.lastLogoutAt || histLogout),
            };
          } else {
            updatedAttendance.push({
              id: `att_cloud_hist_${Date.now()}_${localEmp.id}_${targetDate}`,
              employeeId: localEmp.id,
              date: targetDate,
              status: 'Present',
              firstLoginAt: cs.sessionStartedAt || targetDate,
              lastLogoutAt: histLogout,
              totalTrackedSeconds: totalSec,
              activeSeconds: activeSec,
              idleSeconds: idleSec,
              breakSeconds: 0,
              lateMinutes: 0,
              earlyLeaveMinutes: 0,
              correctedByAdminId: null,
              correctionNote: null,
              isDemoRecord: false,
              updatedAt: new Date().toISOString(),
            });
          }

          // Ingest into WorkSessions
          const wsIndex = updatedWorkSessions.findIndex((w) => w.employeeId === localEmp.id && w.date === targetDate);
          const histWsStatus: 'Active' | 'Idle' | 'On Break' | 'Completed' =
            !isHistAlive || cs.status === 'Offline' ? 'Completed' : cs.status;
          if (wsIndex >= 0) {
            const cur = updatedWorkSessions[wsIndex];
            updatedWorkSessions[wsIndex] = {
              ...cur,
              activeSeconds: Math.max(cur.activeSeconds, activeSec),
              idleSeconds: Math.max(cur.idleSeconds, idleSec),
              status: histWsStatus,
              systemLogoutAt: isHistAlive ? null : (cur.systemLogoutAt || histLogout),
            };
          } else {
            updatedWorkSessions.push({
              id: `ws_cloud_hist_${Date.now()}_${localEmp.id}_${targetDate}`,
              employeeId: localEmp.id,
              deviceId: localEmp.assignedDeviceId || null,
              date: targetDate,
              systemLoginAt: cs.sessionStartedAt || targetDate,
              systemLogoutAt: histLogout,
              firstActivityAt: cs.sessionStartedAt || targetDate,
              lastActivityAt: cs.lastPingAt || targetDate,
              activeSeconds: activeSec,
              idleSeconds: idleSec,
              breakSeconds: 0,
              offlineSeconds: 0,
              keyboardEventsCount: 0,
              mouseEventsCount: 0,
              status: histWsStatus,
              isDemoRecord: false,
            });
          }

          // Ingest into Timesheets
          const tsIndex = updatedTimesheets.findIndex((t) => t.employeeId === localEmp.id && t.date === targetDate);
          if (tsIndex >= 0) {
            const cur = updatedTimesheets[tsIndex];
            const nextActive = Math.max(cur.activeSeconds, activeSec);
            const nextIdle = Math.max(cur.idleSeconds, idleSec);
            updatedTimesheets[tsIndex] = {
              ...cur,
              activeSeconds: nextActive,
              idleSeconds: nextIdle,
              totalTrackedSeconds: nextActive + nextIdle + (cur.breakSeconds || 0),
              systemLogoutAt: isHistAlive ? null : (cur.systemLogoutAt || histLogout),
              calculationStatus: isHistAlive ? 'In Progress' : 'Finalized',
            };
          } else {
            updatedTimesheets.push({
              id: `ts_cloud_hist_${Date.now()}_${localEmp.id}_${targetDate}`,
              employeeId: localEmp.id,
              date: targetDate,
              systemLoginAt: cs.sessionStartedAt || targetDate,
              systemLogoutAt: histLogout,
              firstActivityAt: cs.sessionStartedAt || targetDate,
              lastActivityAt: cs.lastPingAt || targetDate,
              totalTrackedSeconds: totalSec,
              activeSeconds: activeSec,
              idleSeconds: idleSec,
              breakSeconds: 0,
              offlineSeconds: 0,
              sessionCount: 1,
              attendanceStatus: 'Present',
              calculationStatus: isHistAlive ? 'In Progress' : 'Finalized',
              correctedByAdminId: null,
              correctionReason: null,
              isDemoRecord: false,
              updatedAt: new Date().toISOString(),
            });
          }
        }

        return {
          ...prev,
          attendanceRecords: updatedAttendance,
          workSessions: updatedWorkSessions,
          timesheets: updatedTimesheets,
        };
      });
    }).catch((err) => {
      console.warn('[Historical Cloud Ingest Error]', err);
    });
  }, [authToken, db?.organization?.companyCode]);

  const handleManualCloudSync = async () => {
    if (!db) return;
    setCloudSyncStatus('syncing');
    try {
      await syncDatabaseToFirebase(db);
      setCloudSyncStatus('synced');
      setLastCloudSyncTime(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    } catch (err) {
      setCloudSyncStatus('error');
      throw err;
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
    localStorage.removeItem('obt_employee_session');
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
    if (payload.email) {
      const compCode = data.db?.organization?.companyCode || db?.organization?.companyCode;
      const compName = data.db?.organization?.name || db?.organization?.name || 'Office Boy Workspace';
      if (compCode) {
        addCompanyMemberToFirebase({
          companyCode: compCode,
          companyName: compName,
          email: payload.email.trim().toLowerCase(),
          username: payload.username || payload.name?.toLowerCase().replace(/\s+/g, '.'),
          password: payload.password || '123456',
          name: payload.name || 'Team Member',
          employeeCode: payload.employeeCode || data.employee?.employeeCode,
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
      addCompanyMemberToFirebase({
        companyCode: db.organization.companyCode,
        companyName: db.organization.name,
        email: (updates.email || targetEmp?.email || '').trim().toLowerCase(),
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
    const dateStamp = new Date().toISOString().slice(0, 10);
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

  const handleRestoreBackup = async (snapshot: Partial<DatabaseState>) => {
    const updated = await apiFetch('/api/database/restore', {
      method: 'POST',
      body: JSON.stringify(snapshot),
    });
    setDb(updated);
  };

  // 1. Quick-Toggle Mode (Windows + @) or Unauthenticated: Render Unified Login Screen
  if (showQuickLogin || (!employeeSession && !authToken) || (!loading && !db && !employeeSession)) {
    return (
      <UnifiedLoginView
        onAdminLoginSuccess={async (token, adminUser) => {
          const today = new Date().toISOString().slice(0, 10);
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
          setEmployeeSession(null);
          setShowQuickLogin(false);
          const ok = await loadBootstrap(token);
          return ok;
        }}
        onEmployeeLoginSuccess={async (sessionData) => {
          const today = new Date().toISOString().slice(0, 10);
          sessionStorage.setItem('obt_session_authenticated_date', today);
          sessionStorage.setItem('obt_session_active_confirmed', 'true');
          localStorage.removeItem('obt_logged_out');
          setEmployeeSession(sessionData);
          localStorage.setItem('obt_employee_session', JSON.stringify(sessionData));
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
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeNav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveNav(item.id)}
                  title={item.fullLabel}
                  className={`w-full rounded-xl transition-colors cursor-pointer ${sidebarExpanded
                      ? 'flex items-center gap-3 px-3 py-2.5 text-left'
                      : 'flex flex-col items-center justify-center py-2.5 px-1 text-center gap-1'
                    } ${isActive
                      ? 'bg-white/10 text-white'
                      : 'text-[#93B4DC] hover:text-white hover:bg-white/5'
                    }`}
                >
                  <div
                    className={`p-1.5 rounded-lg ${isActive ? 'bg-[#FACC15] text-[#0F294A]' : 'text-[#93B4DC]'
                      }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <span
                    className={`${sidebarExpanded ? 'text-xs' : 'text-[10px]'
                      } font-bold tracking-tight leading-tight truncate max-w-full ${isActive ? 'text-white' : 'text-[#93B4DC]'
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
        <div className="py-3 px-2 border-t border-white/10 flex items-center justify-center gap-1.5 text-[10px] font-mono text-[#93B4DC]">
          <Cloud className="w-3.5 h-3.5" />
          <span>v1.0.1</span>
        </div>
      </aside>

      {/* Main Workspace Container */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        {/* Top Bar (Exact Match to Reference Header: Workspace Dropdown + LIVE Pill + Refresh | Centered Search Pill | Calendar + Bell + Admin Profile + Window Icons) */}
        <header className="h-16 bg-[#EEF2F7] dark:bg-slate-900 border-b border-slate-200/70 dark:border-slate-800 px-6 flex items-center justify-between gap-4 shrink-0 sticky top-0 z-30 app-region-drag select-none">
          {/* Left Group */}
          <div className="flex items-center gap-3 app-region-no-drag">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#DCFCE7] text-[#15803D] text-[10px] font-extrabold uppercase tracking-wider">
              <span
                className={`w-1.5 h-1.5 rounded-full ${socketConnected ? 'bg-[#16A34A]' : 'bg-amber-500'
                  }`}
              />
              LIVE
            </span>

            {/* Simplified LAN Connection, Company Code & Host IP Combined Icon */}
            <button
              type="button"
              onClick={() => setShowConnectionModal(true)}
              title="LAN Connection Hub: Company Code, Host IP & Connected Workstations"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700/60 text-[#15437E] dark:text-[#FACC15] text-xs font-bold hover:bg-amber-100 dark:hover:bg-amber-900/40 transition-colors cursor-pointer shadow-2xs group"
            >
              <Radio className="w-3.5 h-3.5 text-[#15437E] dark:text-[#FACC15] group-hover:scale-110 transition-transform" />
              <span className="hidden sm:inline text-[10px] uppercase tracking-wider font-extrabold text-slate-600 dark:text-slate-300">
                LAN
              </span>
              <span className="font-mono text-xs font-black tracking-tight text-[#0F294A] dark:text-amber-300">
                {connectedCompany?.companyCode || db?.organization?.companyCode || 'FGLW-8942'}
              </span>
            </button>

            {/* Google Firebase Live Cloud Sync Pill */}
            <button
              type="button"
              onClick={() => setShowFirebaseModal(true)}
              title={`Firebase Cloud Sync: ${cloudSyncStatus.toUpperCase()} (Click to open Cloud settings)`}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 text-xs font-semibold hover:bg-blue-100 dark:hover:bg-blue-900/50 transition cursor-pointer shadow-2xs"
            >
              <Cloud className={`w-3.5 h-3.5 ${cloudSyncStatus === 'syncing' ? 'animate-bounce text-blue-500' : cloudSyncStatus === 'synced' ? 'text-emerald-500' : 'text-blue-600'}`} />
              <span className="text-[10px] uppercase font-bold tracking-wider hidden sm:inline">
                {cloudSyncStatus === 'syncing' ? 'Syncing Cloud...' : cloudSyncStatus === 'synced' ? 'Cloud Synced' : 'Cloud Sync'}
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
          <div className="hidden md:flex items-center bg-white dark:bg-slate-800 rounded-full px-4 py-2 w-full max-w-md border border-slate-200/70 dark:border-slate-700 shadow-2xs app-region-no-drag">
            <Search className="w-3.5 h-3.5 text-slate-400 mr-2.5 shrink-0" />
            <input
              type="text"
              value={globalSearch}
              onChange={(e) => setGlobalSearch(e.target.value)}
              placeholder="Search employees, computers, applications..."
              className="w-full bg-transparent text-xs text-slate-800 dark:text-white placeholder:text-slate-400 focus:outline-none"
            />
          </div>

          {/* Right Group */}
          <div className="flex items-center gap-3 app-region-no-drag">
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
              <div className="text-right hidden sm:block">
                <div className="text-xs font-extrabold text-slate-900 dark:text-white leading-tight">
                  {currentAdmin?.name || 'System Administrator'}
                </div>
                <div className="text-[9px] font-extrabold uppercase tracking-wider text-[#16A34A] flex items-center justify-end gap-1">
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
          {db && activeNav === 'dashboard' && (
            <DashboardView
              db={db}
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

          {db && activeNav === 'screen_monitoring' && (
            <ScreenMonitoringView
              db={db}
              onStartMonitoringSession={handleStartMonitoringSession}
              onStopMonitoringSession={handleStopMonitoringSession}
            />
          )}

          {db && activeNav === 'productivity' && (
            <ProductivityAnalysisView
              db={db}
              onUpdateIdleThreshold={handleUpdateIdleThreshold}
              onUpdateCategoryProductivity={handleUpdateCategoryProductivity}
              onAddCategoryRule={handleAddCategoryRule}
            />
          )}

          {db && activeNav === 'timesheets' && (
            <TimesheetsView
              db={db}
              onCorrectTimesheet={handleCorrectTimesheet}
              onViewReportCard={(emp) => setDayReportEmployee(emp)}
            />
          )}

          {db && activeNav === 'timeline' && <TimelineView db={db} />}

          {db && activeNav === 'app_usage' && <AppUsageView db={db} />}

          {db && activeNav === 'attendance' && (
            <AttendanceView
              db={db}
              onCorrectAttendance={handleCorrectAttendance}
              onViewReportCard={(emp) => setDayReportEmployee(emp)}
            />
          )}

          {db && activeNav === 'reports' && (
            <ReportsAnalyticsView db={db} onLogReportExport={handleLogReportExport} />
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
              db={db}
              currentAdmin={currentAdmin}
              onUpdateOrganization={handleUpdateOrganization}
              onCreateAdminUser={handleCreateAdminUser}
              onDeleteAdminUser={handleDeleteAdminUser}
              onChangePassword={handleChangePassword}
              onDownloadBackup={handleDownloadBackup}
              onRestoreBackup={handleRestoreBackup}
            />
          )}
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
                a.date === new Date().toISOString().slice(0, 10)
            )}
            workSession={db.workSessions.find(
              (w) =>
                w.employeeId === dayReportEmployee.id &&
                w.date === new Date().toISOString().slice(0, 10)
            )}
            timesheet={db.timesheets.find(
              (t) =>
                t.employeeId === dayReportEmployee.id &&
                t.date === new Date().toISOString().slice(0, 10)
            )}
            appUsages={db.applicationUsages}
            db={db}
            organizationName={db.organization.name}
          />
        )}
      </div>
    </div>
  );
}
