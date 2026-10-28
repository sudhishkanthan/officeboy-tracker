import React, { useState, useEffect, useCallback } from 'react';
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
} from 'lucide-react';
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
  { id: 'attendance', shortLabel: 'Roster', fullLabel: 'Attendance', icon: CalendarCheck },
  { id: 'reports', shortLabel: 'Reports', fullLabel: 'Reports & Analytics', icon: BarChart3 },
  { id: 'employee_management', shortLabel: 'Admin', fullLabel: 'Employee Management', icon: UserCog },
  { id: 'settings', shortLabel: 'Settings', fullLabel: 'Settings', icon: Settings },
];

export default function App() {
  const [activeNav, setActiveNav] = useState<NavSectionId>('dashboard');
  const [sidebarExpanded, setSidebarExpanded] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');

  // Self-Hosted Admin Authentication & Database State
  const [authToken, setAuthToken] = useState<string>(() => {
    const saved = localStorage.getItem('obt_selfhosted_token');
    if (saved) return saved;
    if (localStorage.getItem('obt_logged_out') === 'true') return '';
    return 'obt_session_default_admin';
  });
  const [currentAdmin, setCurrentAdmin] = useState<AdminUser | null>(null);
  const [db, setDb] = useState<DatabaseState | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [socketConnected, setSocketConnected] = useState(false);

  // Dedicated Username + Password Login State (No Google / No Firebase)
  const [loginUsername, setLoginUsername] = useState('admin');
  const [loginPassword, setLoginPassword] = useState('Admin@123');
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
    async (url: string, options: RequestInit = {}) => {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(options.headers as Record<string, string>),
      };
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
      }
      const res = await fetch(url, { ...options, headers });
      if (res.status === 401) {
        localStorage.removeItem('obt_selfhosted_token');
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

  const loadBootstrap = useCallback(async () => {
    if (!authToken) {
      setLoading(false);
      return;
    }
    try {
      setErrorMsg(null);
      const data = await apiFetch('/api/bootstrap');
      setCurrentAdmin(data.currentAdmin);
      setDb(data.db);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load workspace state.');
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
      auth: { clientType: 'admin' },
    });

    socket.on('connect', () => {
      setSocketConnected(true);
    });

    socket.on('disconnect', () => {
      setSocketConnected(false);
    });

    socket.on('state:refreshed', (updatedDb: DatabaseState) => {
      setDb(updatedDb);
    });

    socket.on('employee:status_updated', () => {
      loadBootstrap();
    });

    socket.on('agent:connection_changed', () => {
      loadBootstrap();
    });

    socket.on('session:updated', () => {
      loadBootstrap();
    });

    socket.on('activity:event_created', () => {
      loadBootstrap();
    });

    socket.on('app_usage:updated', () => {
      loadBootstrap();
    });

    socket.on('monitoring:session_updated', () => {
      loadBootstrap();
    });

    return () => {
      socket.disconnect();
    };
  }, [authToken, loadBootstrap]);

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
      localStorage.setItem('obt_selfhosted_token', data.token);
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
    localStorage.setItem('obt_logged_out', 'true');
    localStorage.removeItem('obt_selfhosted_token');
    setAuthToken('');
    setCurrentAdmin(null);
    setDb(null);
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
  };

  const handleStartMonitoringSession = async (employeeId: string, purposeReason: string) => {
    const data = await apiFetch('/api/monitoring/sessions', {
      method: 'POST',
      body: JSON.stringify({ employeeId, purposeReason }),
    });
    setDb(data.db);
  };

  const handleStopMonitoringSession = async (sessionId: string) => {
    const updated = await apiFetch(`/api/monitoring/sessions/${sessionId}/stop`, {
      method: 'POST',
    });
    setDb(updated);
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

  // Dedicated Self-Hosted Administrator Login Screen (Styled with Royal Navy #15437E + Golden Yellow #FACC15)
  if (!authToken || (!loading && !db)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#EEF2F7] dark:bg-slate-950 p-4">
        <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xl overflow-hidden">
          <div className="bg-gradient-to-r from-[#0F3466] via-[#15437E] to-[#1E5297] p-6 text-white border-b-[3px] border-[#FACC15]">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full border-[3px] border-[#FACC15] bg-[#0F3466] flex items-center justify-center shrink-0">
                <div className="w-3.5 h-3.5 rounded-full bg-white" />
              </div>
              <div>
                <div className="text-[10px] font-extrabold uppercase tracking-widest text-[#FACC15]">
                  OFFICE BOY TRACKER
                </div>
                <h1 className="text-lg font-extrabold text-white tracking-tight">
                  Self-Hosted Admin Sign In
                </h1>
              </div>
            </div>
            <p className="text-xs text-blue-100/90 mt-2">
              Direct Admin-to-Computer Connection · No Google or Firebase
            </p>
          </div>

          <form onSubmit={handleLoginSubmit} className="p-6 space-y-4">
            {loginError && (
              <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
                <span>{loginError}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Administrator Username
              </label>
              <input
                type="text"
                required
                autoComplete="username"
                value={loginUsername}
                onChange={(e) => setLoginUsername(e.target.value)}
                placeholder="admin"
                className="w-full px-3.5 py-2.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:border-[#15437E]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Password
              </label>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:border-[#15437E]"
              />
            </div>

            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-400 space-y-1">
              <div className="font-bold text-[#15437E] dark:text-blue-400 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-[#EAB308]" />
                Local Administrator Credentials (scrypt Hashed)
              </div>
              <div className="font-mono">Username: admin · Password: Admin@123</div>
            </div>

            <button
              type="submit"
              disabled={loggingIn}
              className="w-full py-2.5 px-4 rounded-lg text-xs font-extrabold uppercase tracking-wider bg-[#FACC15] hover:bg-[#EAB308] text-[#0F294A] shadow-xs transition-colors cursor-pointer"
            >
              {loggingIn ? 'Authenticating...' : 'Sign In to Workspace'}
            </button>
          </form>
        </div>
      </div>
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
    <div className="min-h-screen flex bg-[#EEF2F7] dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Left Royal Navy Sidebar with Golden Yellow Right Border (Exact Match to Reference UI) */}
      <aside
        className={`${
          sidebarExpanded ? 'w-56' : 'w-[86px]'
        } shrink-0 bg-[#15437E] text-white flex flex-col justify-between border-r-[3px] border-[#FACC15] transition-all duration-200 select-none z-20`}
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
              <div className="w-10 h-10 rounded-full border-[3.5px] border-[#FACC15] bg-[#0F3466] flex items-center justify-center shadow-sm group-hover:scale-105 transition-transform">
                <div className="w-3.5 h-3.5 rounded-full bg-white" />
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
                  className={`w-full rounded-xl transition-colors cursor-pointer ${
                    sidebarExpanded
                      ? 'flex items-center gap-3 px-3 py-2.5 text-left'
                      : 'flex flex-col items-center justify-center py-2.5 px-1 text-center gap-1'
                  } ${
                    isActive
                      ? 'bg-white/10 text-white'
                      : 'text-[#93B4DC] hover:text-white hover:bg-white/5'
                  }`}
                >
                  <div
                    className={`p-1.5 rounded-lg ${
                      isActive ? 'bg-[#FACC15] text-[#0F294A]' : 'text-[#93B4DC]'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <span
                    className={`${
                      sidebarExpanded ? 'text-xs' : 'text-[10px]'
                    } font-bold tracking-tight leading-tight truncate max-w-full ${
                      isActive ? 'text-white' : 'text-[#93B4DC]'
                    }`}
                  >
                    {sidebarExpanded ? item.fullLabel : item.shortLabel}
                  </span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Version Footer (Matches Reference `☁ v1.0.9`) */}
        <div className="py-3 px-2 border-t border-white/10 flex items-center justify-center gap-1.5 text-[10px] font-mono text-[#93B4DC]">
          <Cloud className="w-3.5 h-3.5" />
          <span>v1.0.9</span>
        </div>
      </aside>

      {/* Main Workspace Container */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar (Exact Match to Reference Header: Workspace Dropdown + LIVE Pill + Refresh | Centered Search Pill | Calendar + Bell + Admin Profile + Window Icons) */}
        <header className="h-16 bg-[#EEF2F7] dark:bg-slate-900 border-b border-slate-200/70 dark:border-slate-800 px-6 flex items-center justify-between gap-4 shrink-0">
          {/* Left Group */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setActiveNav('settings')}
              className="inline-flex items-center gap-1 text-sm font-extrabold text-[#15437E] dark:text-white cursor-pointer"
            >
              <span>m</span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
            </button>

            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#DCFCE7] text-[#15803D] text-[10px] font-extrabold uppercase tracking-wider">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  socketConnected ? 'bg-[#16A34A]' : 'bg-amber-500'
                }`}
              />
              LIVE
            </span>

            <button
              type="button"
              onClick={loadBootstrap}
              title="Refresh Telemetry"
              className="p-1.5 rounded-full text-slate-500 hover:text-[#15437E] hover:bg-white/60 transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Center Search Bar */}
          <div className="hidden md:flex items-center bg-white dark:bg-slate-800 rounded-full px-4 py-2 w-full max-w-md border border-slate-200/70 dark:border-slate-700 shadow-2xs">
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
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setActiveNav('attendance')}
              title="Attendance & Shift Calendar"
              className="p-1.5 text-slate-500 hover:text-[#15437E] transition-colors cursor-pointer"
            >
              <Calendar className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setActiveNav('settings')}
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

            {/* Subtle Desktop Window Controls matching screenshot top-right */}
            <div className="hidden xl:flex items-center gap-2.5 pl-2 text-slate-400">
              <Minus className="w-3.5 h-3.5" />
              <Square className="w-3 h-3" />
              <X className="w-3.5 h-3.5" />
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
              onClick={loadBootstrap}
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
              onNavigateToTeam={() => setActiveNav('my_team')}
            />
          )}

          {db && activeNav === 'my_team' && (
            <MyTeamView
              db={db}
              onCreateEmployee={async (payload) => {
                await handleCreateEmployee(payload);
              }}
              onUpdateEmployee={handleUpdateEmployee}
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
            <TimesheetsView db={db} onCorrectTimesheet={handleCorrectTimesheet} />
          )}

          {db && activeNav === 'timeline' && <TimelineView db={db} />}

          {db && activeNav === 'app_usage' && <AppUsageView db={db} />}

          {db && activeNav === 'attendance' && (
            <AttendanceView db={db} onCorrectAttendance={handleCorrectAttendance} />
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
              onChangePassword={handleChangePassword}
              onDownloadBackup={handleDownloadBackup}
              onRestoreBackup={handleRestoreBackup}
            />
          )}
        </main>
      </div>
    </div>
  );
}
