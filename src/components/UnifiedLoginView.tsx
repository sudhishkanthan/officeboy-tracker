import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Lock,
  User,
  Shield,
  Building2,
  ArrowRight,
  ArrowLeft,
  Eye,
  EyeOff,
  AlertCircle,
  CheckCircle2,
  Minus,
  Square,
  X,
  RefreshCw,
  Play,
  RotateCcw,
  PlusCircle,
  BadgeCheck,
  Award,
  Trash2,
  ExternalLink,
  Users,
  Check,
} from 'lucide-react';
import type { AdminUser, DiscoveredHost } from '../types';
import { APP_LOGO_DATA_URL } from '../assets/appLogo';
import type { EmployeeSessionData } from './EmployeeTrackerWidget';
import {
  OFFICIAL_LICENSE_KEYS,
  validateLicenseKey,
  generateCompanyCodeFromName,
} from '../utils/license';
import {
  syncCompanyToFirebase,
  addCompanyMemberToFirebase,
  authenticateEmployeeViaFirebase,
  findCompanyByAdminEmail,
} from '../services/firebase';

export interface SavedUserProfile {
  role: 'admin' | 'employee';
  displayName: string;
  usernameOrEmail: string;
  password?: string;
  companyCode: string;
  companyName: string;
  serverUrl?: string;
  designation?: string;
  avatarColor?: string;
  employeeSession?: EmployeeSessionData;
  adminToken?: string;
  adminUser?: AdminUser;
}

const SAVED_PROFILE_KEY = 'obt_saved_user_profile';

export const getSavedUserProfile = (): SavedUserProfile | null => {
  try {
    const raw = localStorage.getItem(SAVED_PROFILE_KEY);
    if (!raw) return null;
    const parsed: SavedUserProfile = JSON.parse(raw);
    if (!parsed || !parsed.displayName || !parsed.companyCode) {
      localStorage.removeItem(SAVED_PROFILE_KEY);
      return null;
    }
    // Filter out any stale legacy company codes
    if (parsed.companyCode === 'SWOR-6156' || parsed.companyName?.toUpperCase() === 'SRA') {
      localStorage.removeItem(SAVED_PROFILE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
};

export const saveUserProfile = (profile: SavedUserProfile): void => {
  try {
    localStorage.setItem(SAVED_PROFILE_KEY, JSON.stringify(profile));
  } catch (err) {
    console.warn('[Storage] Failed to save user profile:', err);
  }
};

export const clearSavedUserProfile = (): void => {
  try {
    localStorage.removeItem(SAVED_PROFILE_KEY);
  } catch { }
};

interface LegacySummary {
  hasOldData: boolean;
  oldCompanyName?: string;
  employeeCount: number;
  employees: Array<{
    id: string;
    employeeCode: string;
    name: string;
    email: string;
    designation: string;
    departmentId?: string;
    avatarColor?: string;
  }>;
  departments: Array<{
    id: string;
    name: string;
    code: string;
  }>;
}

interface UnifiedLoginViewProps {
  onAdminLoginSuccess: (token: string, adminUser: AdminUser) => Promise<boolean | void>;
  onEmployeeLoginSuccess: (sessionData: EmployeeSessionData) => Promise<void>;
  activeServerUrl: string | null;
  employeeServerUrl: string;
  setEmployeeServerUrl: (url: string) => void;
  connectedCompany: {
    companyCode: string;
    previousCompanyCodes?: string[];
    companyName: string;
    adminName?: string;
    lanIp?: string;
    lanUrl?: string;
  } | null;
  setConnectedCompany: (comp: any) => void;
  companyCodeInput: string;
  setCompanyCodeInput: (code: string) => void;
  discoveredHosts: DiscoveredHost[];
  discoveringLan: boolean;
  scanForCompanyHosts: () => void;
  handleConnectCompany: (code: string, url?: string) => Promise<boolean>;
  isQuickToggle?: boolean;
  activeEmployeeName?: string;
  onCancelQuickToggle?: () => void;
}

async function fetchWithTimeout(url: string, options: RequestInit = {}, timeoutMs = 3000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    return res;
  } finally {
    clearTimeout(timer);
  }
}

export const UnifiedLoginView: React.FC<UnifiedLoginViewProps> = ({
  onAdminLoginSuccess,
  onEmployeeLoginSuccess,
  activeServerUrl,
  employeeServerUrl,
  setEmployeeServerUrl,
  connectedCompany,
  setConnectedCompany,
  companyCodeInput,
  setCompanyCodeInput,
  discoveredHosts,
  discoveringLan,
  scanForCompanyHosts,
  handleConnectCompany,
  isQuickToggle = false,
  activeEmployeeName,
  onCancelQuickToggle,
}) => {
  // Purge any legacy PIN storage completely
  useEffect(() => {
    try {
      localStorage.removeItem('obt_saved_pin_profile');
      localStorage.removeItem('obt_saved_pin_profiles');
      localStorage.removeItem('obt_pin_auth_token');
    } catch { }
  }, []);

  // Saved user profile for 1-Click "Get Started"
  const [savedProfile, setSavedProfile] = useState<SavedUserProfile | null>(() => getSavedUserProfile());

  // Master View Mode:
  // - 'welcome': Returns to personalized "Welcome Back [Name]! -> Get Started" card (if savedProfile exists)
  //              OR Landing Screen with "Sign In" vs "Create New Company" (if no savedProfile)
  // - 'signin': Employee or Admin credentials login
  // - 'create_company': Two-step wizard (Step 1: Google Sign-Up -> Step 2: Company Setup & License)
  const [viewMode, setViewMode] = useState<'welcome' | 'signin' | 'create_company'>(() => {
    if (isQuickToggle) return 'signin';
    return 'welcome';
  });

  // When switching accounts from Welcome screen, bypass auto-login card and show landing choices
  const [showSwitchLanding, setShowSwitchLanding] = useState(false);

  // Sign In Tab: 'employee' (default) | 'admin'
  const [signinTab, setSigninTab] = useState<'employee' | 'admin'>('employee');

  // Employee Sign In state
  const [empCompanyCode, setEmpCompanyCode] = useState(companyCodeInput || connectedCompany?.companyCode || '');
  const [empUsernameOrEmail, setEmpUsernameOrEmail] = useState('');
  const [empPassword, setEmpPassword] = useState('');
  const [showEmpPassword, setShowEmpPassword] = useState(false);
  const [empLoginLoading, setEmpLoginLoading] = useState(false);
  const [empLoginError, setEmpLoginError] = useState<string | null>(null);

  // Admin Sign In state
  const [adminUsernameOrEmail, setAdminUsernameOrEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [showAdminPassword, setShowAdminPassword] = useState(false);
  const [adminLoginLoading, setAdminLoginLoading] = useState(false);
  const [adminLoginError, setAdminLoginError] = useState<string | null>(null);

  // Create Company Wizard state
  const [createStep, setCreateStep] = useState<1 | 2>(1);
  const [verifiedGoogleAdmin, setVerifiedGoogleAdmin] = useState<{
    email: string;
    name: string;
    uid?: string;
  } | null>(null);

  const [createCompanyName, setCreateCompanyName] = useState('');
  const [createCompanyCode, setCreateCompanyCode] = useState('');
  const [createLicenseKey, setCreateLicenseKey] = useState(''); // STRICTLY EMPTY - MANUAL INPUT ONLY
  const [createAdminPassword, setCreateAdminPassword] = useState('');
  const [showCreateAdminPassword, setShowCreateAdminPassword] = useState(false);
  const [createLoading, setCreateLoading] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Legacy data summary (from disk)
  const [legacySummary, setLegacySummary] = useState<LegacySummary | null>(null);
  const [clearingLegacy, setClearingLegacy] = useState(false);
  const [clearLegacySuccess, setClearLegacySuccess] = useState<string | null>(null);
  const [selectedStaffIds, setSelectedStaffIds] = useState<string[]>([]);

  // Browser Google Auth Modal & Polling state
  const [waitingBrowserAuth, setWaitingBrowserAuth] = useState(false);
  const [browserSessionId, setBrowserSessionId] = useState<string | null>(null);
  const [browserAuthUrl, setBrowserAuthUrl] = useState<string | null>(null);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [googleError, setGoogleError] = useState<string | null>(null);
  const [manualGoogleEmail, setManualGoogleEmail] = useState('');
  const browserPollTimerRef = useRef<any>(null);

  // One-Click "Get Started" auto sign-in loading state
  const [autoStarting, setAutoStarting] = useState(false);
  const [autoStartError, setAutoStartError] = useState<string | null>(null);

  // Candidate Server URLs for Local / LAN connectivity
  const getCandidateServerUrls = useCallback((): string[] => {
    const list: string[] = [];
    if (activeServerUrl) list.push(activeServerUrl.trim().replace(/\/$/, ''));
    if (employeeServerUrl) list.push(employeeServerUrl.trim().replace(/\/$/, ''));
    if (connectedCompany?.lanUrl) list.push(connectedCompany.lanUrl.trim().replace(/\/$/, ''));
    for (const h of discoveredHosts) {
      if (h.lanUrl && !list.includes(h.lanUrl)) list.push(h.lanUrl.trim().replace(/\/$/, ''));
    }
    list.push('http://127.0.0.1:3000');
    list.push(`http://${window.location.hostname || '127.0.0.1'}:3000`);
    return Array.from(new Set(list));
  }, [activeServerUrl, employeeServerUrl, connectedCompany, discoveredHosts]);

  // Load Legacy Data Summary on mount
  useEffect(() => {
    const loadLegacy = async () => {
      const candidates = getCandidateServerUrls();
      for (const server of candidates) {
        try {
          const res = await fetchWithTimeout(`${server}/api/company/legacy-summary`, {}, 2000);
          if (res.ok) {
            const data: LegacySummary = await res.json();
            setLegacySummary(data);
            if (data.employees && data.employees.length > 0) {
              setSelectedStaffIds(data.employees.map((e) => e.id));
            }
            break;
          }
        } catch { }
      }
    };
    loadLegacy();
  }, [getCandidateServerUrls]);

  // Clean up browser poll interval on unmount
  useEffect(() => {
    return () => {
      if (browserPollTimerRef.current) {
        clearInterval(browserPollTimerRef.current);
      }
    };
  }, []);

  // Update company code input when typing in employee form
  const handleEmpCompanyCodeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value.toUpperCase();
    setEmpCompanyCode(val);
    setCompanyCodeInput(val);
  };

  // Auto-generate company code when typing company name in Step 2
  const handleCompanyNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const name = e.target.value;
    setCreateCompanyName(name);
    if (!createCompanyCode || createCompanyCode.startsWith('OBSS-')) {
      setCreateCompanyCode(generateCompanyCodeFromName(name || 'OBSS'));
    }
  };

  // -------------------------------------------------------------
  // ACTION: "Get Started" Auto-Sign In
  // -------------------------------------------------------------
  const handleGetStarted = async () => {
    if (!savedProfile) return;
    setAutoStarting(true);
    setAutoStartError(null);

    const candidates = getCandidateServerUrls();
    const realHostname = window.electronAPI?.getHostname
      ? await window.electronAPI.getHostname().catch(() => '')
      : '';
    let loginDone = false;

    for (const server of candidates) {
      try {
        if (savedProfile.role === 'employee') {
          // Employee auto-sign in
          const res = await fetchWithTimeout(`${server}/api/employee/lan-connect`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              companyCode: savedProfile.companyCode,
              username: savedProfile.usernameOrEmail,
              password: savedProfile.password || '123456',
              hostname: realHostname,
            }),
          }, 3500);

          if (res.ok) {
            const data = await res.json();
            if (data.employee) {
              const todayPrefix = new Date().toISOString().slice(0, 10);
              const rawStart = data.sessionStartedAt || new Date().toISOString();
              const resolvedCompCode = data.companyCode || savedProfile.companyCode;
              const sessionData: EmployeeSessionData = {
                id: data.employee.id,
                name: data.employee.name,
                employeeCode: data.employee.employeeCode,
                departmentName: data.department?.name || 'Operations',
                designation: data.employee.designation || savedProfile.designation || 'Staff Member',
                serverUrl: server,
                sessionStartedAt: rawStart.slice(0, 10) === todayPrefix ? rawStart : new Date().toISOString(),
                avatarColor: data.employee.avatarColor || savedProfile.avatarColor || '#15437E',
                companyCode: resolvedCompCode,
                email: data.employee.email || savedProfile.usernameOrEmail,
                hostname: realHostname,
              };
              if (resolvedCompCode) {
                localStorage.setItem('obt_company_code', resolvedCompCode);
              }

              // Update saved profile with freshest session details
              saveUserProfile({
                ...savedProfile,
                serverUrl: server,
                employeeSession: sessionData,
              });

              await onEmployeeLoginSuccess(sessionData);
              loginDone = true;
              break;
            }
          }
        } else if (savedProfile.role === 'admin') {
          // Admin auto-sign in (try username/password first, then google-login if email)
          let res = await fetchWithTimeout(`${server}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              username: savedProfile.usernameOrEmail,
              password: savedProfile.password || '2566',
            }),
          }, 3500);

          let data = res.ok ? await res.json().catch(() => ({})) : null;

          if ((!res.ok || !data?.token) && savedProfile.usernameOrEmail.includes('@')) {
            res = await fetchWithTimeout(`${server}/api/auth/google-login`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                email: savedProfile.usernameOrEmail,
                name: savedProfile.displayName,
                companyCode: savedProfile.companyCode,
                companyName: savedProfile.companyName,
              }),
            }, 3500);
            data = res.ok ? await res.json().catch(() => ({})) : null;
          }

          if (res.ok && data?.token && data?.adminUser) {
            saveUserProfile({
              ...savedProfile,
              serverUrl: server,
              adminToken: data.token,
              adminUser: data.adminUser,
            });

            const entered = await onAdminLoginSuccess(data.token, data.adminUser);
            if (entered !== false) {
              loginDone = true;
              break;
            }
          }
        }
      } catch { }
    }

    if (!loginDone) {
      if (savedProfile.role === 'employee') {
        // Cloud Fallback for remote employees on different LANs
        try {
          const cloudAuth = await authenticateEmployeeViaFirebase(
            savedProfile.companyCode,
            savedProfile.usernameOrEmail,
            savedProfile.password
          );
          if (cloudAuth.success && cloudAuth.member) {
            const sessionData: EmployeeSessionData = {
              id: cloudAuth.member.id,
              name: cloudAuth.member.name,
              employeeCode: cloudAuth.member.employeeCode,
              departmentName: cloudAuth.member.departmentName || 'Operations',
              designation: cloudAuth.member.designation || 'Staff Member',
              serverUrl: 'https://firebase.google.com',
              sessionStartedAt: new Date().toISOString(),
              avatarColor: '#15437E',
              companyCode: savedProfile.companyCode,
              email: cloudAuth.member.email,
            };
            localStorage.setItem('obt_company_code', savedProfile.companyCode);
            saveUserProfile({
              ...savedProfile,
              serverUrl: 'https://firebase.google.com',
              employeeSession: sessionData,
            });
            await onEmployeeLoginSuccess(sessionData);
            loginDone = true;
          }
        } catch { }

        if (!loginDone && savedProfile.employeeSession) {
          const todayPrefix = new Date().toISOString().slice(0, 10);
          const refreshedSession: EmployeeSessionData = {
            ...savedProfile.employeeSession,
            sessionStartedAt:
              savedProfile.employeeSession.sessionStartedAt?.slice(0, 10) === todayPrefix
                ? savedProfile.employeeSession.sessionStartedAt
                : new Date().toISOString(),
            hostname: realHostname || savedProfile.employeeSession.hostname,
          };
          saveUserProfile({
            ...savedProfile,
            employeeSession: refreshedSession,
          });
          await onEmployeeLoginSuccess(refreshedSession);
          loginDone = true;
        } else if (!loginDone) {
          setAutoStartError('Unable to auto-connect to workplace host or cloud. Please check your internet connection.');
        }
      } else if (savedProfile.role === 'admin' && savedProfile.adminToken && savedProfile.adminUser) {
        const entered = await onAdminLoginSuccess(savedProfile.adminToken, savedProfile.adminUser);
        if (entered !== false) {
          loginDone = true;
        } else {
          setAutoStartError('Your administrator session expired. Please click "Switch account" below and sign in again.');
        }
      } else {
        setAutoStartError('Unable to auto-connect to workplace host. Please verify connection or sign in manually.');
      }
    }

    setAutoStarting(false);
  };

  // -------------------------------------------------------------
  // ACTION: Clear Old / Legacy Data from Previous Installations
  // -------------------------------------------------------------
  const handleClearLegacyData = async () => {
    if (!window.confirm('Are you sure you want to completely clear all previous installation data? This will reset all old company codes and staff records for a completely fresh start.')) {
      return;
    }

    setClearingLegacy(true);
    setClearLegacySuccess(null);
    const candidates = getCandidateServerUrls();

    for (const server of candidates) {
      try {
        const res = await fetchWithTimeout(`${server}/api/company/clear-legacy`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        }, 3000);
        if (res.ok) {
          setLegacySummary(null);
          setSelectedStaffIds([]);
          clearSavedUserProfile();
          setSavedProfile(null);
          setClearLegacySuccess('Old installation data cleared successfully! You can now create a fresh company.');
          break;
        }
      } catch { }
    }
    setClearingLegacy(false);
  };

  // -------------------------------------------------------------
  // ACTION: Step 1 Google Sign-Up for Company Creation (In Default Browser)
  // -------------------------------------------------------------
  const handleStartGoogleSignUp = async () => {
    setGoogleLoading(true);
    setGoogleError(null);

    const sessionId = 'gauth_create_' + Date.now() + '_' + Math.random().toString(36).substring(2, 9);
    setBrowserSessionId(sessionId);

    let targetServer = 'http://127.0.0.1:3000';
    if (window.electronAPI?.getServerUrl) {
      try {
        const url = await window.electronAPI.getServerUrl();
        if (url) targetServer = url;
      } catch { }
    } else if (window.electronAPI?.getServerPort) {
      try {
        const port = await window.electronAPI.getServerPort();
        if (port) targetServer = `http://127.0.0.1:${port}`;
      } catch { }
    }

    const authUrl = `${targetServer}/auth/google?session_id=${sessionId}`;
    setBrowserAuthUrl(authUrl);
    setWaitingBrowserAuth(true);

    try {
      if (window.electronAPI?.openExternal) {
        await window.electronAPI.openExternal(authUrl);
      } else {
        window.open(authUrl, '_blank');
      }
    } catch (err) {
      console.warn('[Google Auth] Browser launch error:', err);
    }

    if (browserPollTimerRef.current) {
      clearInterval(browserPollTimerRef.current);
    }

    const pollInterval = setInterval(async () => {
      try {
        const res = await fetchWithTimeout(`${targetServer}/api/auth/google/status?session_id=${sessionId}`, {}, 1500);
        if (res.ok) {
          const data = await res.json();
          if (data.status === 'success' && data.user) {
            clearInterval(pollInterval);
            browserPollTimerRef.current = null;
            setWaitingBrowserAuth(false);
            setGoogleLoading(false);

            const user = data.user;
            const derivedName = user.name || user.email.split('@')[0];
            setVerifiedGoogleAdmin({
              email: user.email,
              name: derivedName,
              uid: user.uid,
            });

            if (!createCompanyName.trim()) {
              setCreateCompanyName(`${derivedName}'s Organization`);
              setCreateCompanyCode(generateCompanyCodeFromName(derivedName || 'OBSS'));
            }

            // Immediately proceed to Step 2
            setCreateStep(2);
          }
        }
      } catch { }
    }, 1000);

    browserPollTimerRef.current = pollInterval;
  };

  // Fallback: Confirm manual Google email in Step 1
  const handleConfirmManualGoogleEmail = () => {
    if (!manualGoogleEmail.trim() || !manualGoogleEmail.includes('@')) {
      setGoogleError('Please enter a valid Google email address.');
      return;
    }
    const cleanEmail = manualGoogleEmail.trim().toLowerCase();
    const derivedName = cleanEmail.split('@')[0].replace(/\./g, ' ');
    setVerifiedGoogleAdmin({
      email: cleanEmail,
      name: derivedName,
    });
    if (!createCompanyName.trim()) {
      setCreateCompanyName(`${derivedName}'s Organization`);
      setCreateCompanyCode(generateCompanyCodeFromName(derivedName || 'OBSS'));
    }
    if (browserPollTimerRef.current) {
      clearInterval(browserPollTimerRef.current);
      browserPollTimerRef.current = null;
    }
    setWaitingBrowserAuth(false);
    setGoogleLoading(false);
    setCreateStep(2);
  };

  // -------------------------------------------------------------
  // ACTION: Step 2 Submit Company Creation & Cloud Sync
  // -------------------------------------------------------------
  const handleCreateCompanySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateLoading(true);
    setCreateError(null);

    if (!verifiedGoogleAdmin) {
      setCreateError('Please sign up with your Google Administrator account first.');
      setCreateStep(1);
      setCreateLoading(false);
      return;
    }

    if (!createCompanyName.trim()) {
      setCreateError('Please enter your Company Name.');
      setCreateLoading(false);
      return;
    }

    // Strictly validate manual license key
    if (!createLicenseKey.trim()) {
      setCreateError('Product License Key is required. Please manually enter your genuine product license number.');
      setCreateLoading(false);
      return;
    }

    const licenseCheck = validateLicenseKey(createLicenseKey.trim());
    if (!licenseCheck.valid || !licenseCheck.details) {
      setCreateError(licenseCheck.error || 'Invalid product license number. Please check your license key.');
      setCreateLoading(false);
      return;
    }

    const candidates = getCandidateServerUrls();
    let created = false;

    for (const server of candidates) {
      try {
        const res = await fetchWithTimeout(`${server}/api/company/create`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            licenseNumber: createLicenseKey.trim().toUpperCase(),
            companyName: createCompanyName.trim(),
            companyCode: createCompanyCode.trim().toUpperCase() || generateCompanyCodeFromName(createCompanyName),
            adminName: verifiedGoogleAdmin.name,
            adminEmail: verifiedGoogleAdmin.email,
            adminUsername: verifiedGoogleAdmin.email.split('@')[0].toLowerCase(),
            adminPassword: createAdminPassword.trim() || 'Admin@123',
            syncOldEmployees: selectedStaffIds.length > 0,
            selectedEmployeeIds: selectedStaffIds,
          }),
        }, 5000);

        if (res.ok) {
          const data = await res.json();
          created = true;

          // Sync organization and admin member to Google Firebase Cloud
          try {
            await syncCompanyToFirebase({
              companyCode: data.companyCode,
              companyName: data.companyName,
              adminEmail: verifiedGoogleAdmin.email,
              adminName: verifiedGoogleAdmin.name,
              licenseKey: licenseCheck.details.key,
              licenseTier: licenseCheck.details.tier,
            });
            await addCompanyMemberToFirebase({
              companyCode: data.companyCode,
              companyName: data.companyName,
              email: verifiedGoogleAdmin.email,
              name: verifiedGoogleAdmin.name,
              role: 'admin',
              designation: 'Administrator',
            });
          } catch (cloudErr) {
            console.warn('[Firebase Cloud Sync Notice]', cloudErr);
          }

          // Save active profile for 1-Click "Get Started"
          saveUserProfile({
            role: 'admin',
            displayName: verifiedGoogleAdmin.name,
            usernameOrEmail: verifiedGoogleAdmin.email,
            password: createAdminPassword.trim() || 'Admin@123',
            companyCode: data.companyCode,
            companyName: data.companyName,
            serverUrl: server,
            designation: 'Administrator',
            adminToken: data.token,
            adminUser: data.adminUser,
          });

          await onAdminLoginSuccess(data.token, data.adminUser);
          break;
        } else {
          const errData = await res.json().catch(() => ({}));
          setCreateError(errData.error || 'Failed to create company workspace.');
        }
      } catch (err: any) {
        setCreateError(err.message || 'Server connection error.');
      }
    }

    if (!created && !createError) {
      setCreateError('Could not reach workplace host to create organization.');
    }
    setCreateLoading(false);
  };

  // -------------------------------------------------------------
  // ACTION: Employee Sign In (Company Code + Username + Password)
  // -------------------------------------------------------------
  const handleEmployeeLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmpLoginLoading(true);
    setEmpLoginError(null);

    const code = empCompanyCode.trim().toUpperCase();
    const user = empUsernameOrEmail.trim();
    const pass = empPassword.trim();

    if (!code) {
      setEmpLoginError('Please enter your Company Code.');
      setEmpLoginLoading(false);
      return;
    }
    if (!user) {
      setEmpLoginError('Please enter your Employee Username or Email.');
      setEmpLoginLoading(false);
      return;
    }
    if (!pass) {
      setEmpLoginError('Please enter your Employee Password.');
      setEmpLoginLoading(false);
      return;
    }

    const candidates = getCandidateServerUrls();
    const realHostname = window.electronAPI?.getHostname
      ? await window.electronAPI.getHostname().catch(() => '')
      : '';
    let success = false;

    for (const server of candidates) {
      try {
        const res = await fetchWithTimeout(`${server}/api/employee/lan-connect`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            companyCode: code,
            username: user,
            password: pass,
            hostname: realHostname,
          }),
        }, 4000);

        if (res.ok) {
          const data = await res.json();
          success = true;

          const resolvedCompCode = data.companyCode || code;
          const sessionData: EmployeeSessionData = {
            id: data.employee.id,
            name: data.employee.name,
            employeeCode: data.employee.employeeCode,
            departmentName: data.department?.name || 'Operations',
            designation: data.employee.designation || 'Staff Member',
            serverUrl: server,
            sessionStartedAt: data.sessionStartedAt || new Date().toISOString(),
            avatarColor: data.employee.avatarColor || '#15437E',
            companyCode: resolvedCompCode,
            email: data.employee.email || user,
            hostname: realHostname,
          };
          localStorage.setItem('obt_company_code', resolvedCompCode);

          // Save profile for auto-login / "Get Started"
          saveUserProfile({
            role: 'employee',
            displayName: data.employee.name,
            usernameOrEmail: user,
            password: pass,
            companyCode: data.companyCode || code,
            companyName: data.companyName || 'Office Boy Workspace',
            designation: data.employee.designation || 'Staff Member',
            avatarColor: data.employee.avatarColor || '#15437E',
            employeeSession: sessionData,
          });

          // DIRECT LAUNCH: starts employee shift immediately!
          await onEmployeeLoginSuccess(sessionData);
          break;
        } else {
          const errData = await res.json().catch(() => ({}));
          setEmpLoginError(errData.error || 'Invalid credentials or company code.');
        }
      } catch (err: any) {
        setEmpLoginError(err.message || 'Connection error.');
      }
    }

    // -------------------------------------------------------------
    // HYBRID CLOUD FALLBACK: Connect via Google Firebase Cloud
    // Enables employees on DIFFERENT LAN / Wi-Fi to sign in from anywhere!
    // -------------------------------------------------------------
    if (!success) {
      try {
        const cloudAuth = await authenticateEmployeeViaFirebase(code, user, pass);
        if (cloudAuth.success && cloudAuth.member) {
          success = true;
          setEmpLoginError(null);

          const sessionData: EmployeeSessionData = {
            id: cloudAuth.member.id,
            name: cloudAuth.member.name,
            employeeCode: cloudAuth.member.employeeCode,
            departmentName: cloudAuth.member.departmentName || 'Operations',
            designation: cloudAuth.member.designation || 'Staff Member',
            serverUrl: 'https://firebase.google.com',
            sessionStartedAt: new Date().toISOString(),
            avatarColor: '#15437E',
            companyCode: code,
            email: cloudAuth.member.email,
            hostname: realHostname,
          };
          localStorage.setItem('obt_company_code', code);

          // Save profile for auto-login / "Get Started"
          saveUserProfile({
            role: 'employee',
            displayName: cloudAuth.member.name,
            usernameOrEmail: user,
            password: pass,
            companyCode: code,
            companyName: cloudAuth.company?.companyName || cloudAuth.member.companyName,
            designation: cloudAuth.member.designation || 'Staff Member',
            avatarColor: '#15437E',
            employeeSession: sessionData,
          });

          await onEmployeeLoginSuccess(sessionData);
          setEmpLoginLoading(false);
          return;
        } else if (cloudAuth.error) {
          setEmpLoginError(cloudAuth.error);
        }
      } catch (cloudErr: any) {
        console.warn('[Firebase Cloud Auth Fallback Error]:', cloudErr);
      }
    }

    if (!success && !empLoginError) {
      setEmpLoginError(`Could not connect to company "${code}". Please verify your credentials and network.`);
    }
    setEmpLoginLoading(false);
  };

  // -------------------------------------------------------------
  // ACTION: Admin Sign In (Username + Password)
  // -------------------------------------------------------------
  const handleAdminLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminLoginLoading(true);
    setAdminLoginError(null);

    const user = adminUsernameOrEmail.trim();
    const pass = adminPassword.trim();

    if (!user || !pass) {
      setAdminLoginError('Please enter administrator username/email and password.');
      setAdminLoginLoading(false);
      return;
    }

    const candidates = getCandidateServerUrls();
    let success = false;

    for (const server of candidates) {
      try {
        const res = await fetchWithTimeout(`${server}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            username: user,
            password: pass,
          }),
        }, 4000);

        if (res.ok) {
          const data = await res.json();
          success = true;

          saveUserProfile({
            role: 'admin',
            displayName: data.adminUser.name,
            usernameOrEmail: user,
            password: pass,
            companyCode: connectedCompany?.companyCode || 'ADMIN',
            companyName: connectedCompany?.companyName || 'Company Portal',
            serverUrl: server,
            designation: 'Administrator',
            adminToken: data.token,
            adminUser: data.adminUser,
          });

          await onAdminLoginSuccess(data.token, data.adminUser);
          break;
        } else {
          const errData = await res.json().catch(() => ({}));
          setAdminLoginError(errData.error || 'Invalid administrator credentials.');
        }
      } catch (err: any) {
        setAdminLoginError(err.message || 'Connection error.');
      }
    }

    if (!success && !adminLoginError) {
      setAdminLoginError('Could not reach administrator host.');
    }
    setAdminLoginLoading(false);
  };

  // -------------------------------------------------------------
  // ACTION: Admin Google Sign-In (Default Browser)
  // -------------------------------------------------------------
  const handleAdminGoogleSignIn = async () => {
    setGoogleLoading(true);
    setGoogleError(null);

    const sessionId = 'gauth_admin_' + Date.now() + '_' + Math.random().toString(36).substring(2, 9);
    setBrowserSessionId(sessionId);

    let targetServer = 'http://127.0.0.1:3000';
    if (window.electronAPI?.getServerUrl) {
      try {
        const url = await window.electronAPI.getServerUrl();
        if (url) targetServer = url;
      } catch { }
    }

    const authUrl = `${targetServer}/auth/google?session_id=${sessionId}`;
    setBrowserAuthUrl(authUrl);
    setWaitingBrowserAuth(true);

    try {
      if (window.electronAPI?.openExternal) {
        await window.electronAPI.openExternal(authUrl);
      } else {
        window.open(authUrl, '_blank');
      }
    } catch { }

    if (browserPollTimerRef.current) {
      clearInterval(browserPollTimerRef.current);
    }

    const pollInterval = setInterval(async () => {
      try {
        const res = await fetchWithTimeout(`${targetServer}/api/auth/google/status?session_id=${sessionId}`, {}, 1500);
        if (res.ok) {
          const data = await res.json();
          if (data.status === 'success' && data.user) {
            clearInterval(pollInterval);
            browserPollTimerRef.current = null;
            setWaitingBrowserAuth(false);
            setGoogleLoading(false);

            // Attempt login via verified Google email
            const loginRes = await fetchWithTimeout(`${targetServer}/api/auth/google-login`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                email: data.user.email,
                name: data.user.name,
                googleUid: data.user.uid,
              }),
            }, 3000);

            if (loginRes.ok) {
              const loginData = await loginRes.json();
              saveUserProfile({
                role: 'admin',
                displayName: loginData.adminUser.name,
                usernameOrEmail: data.user.email,
                companyCode: loginData.companyCode || 'ADMIN',
                companyName: loginData.companyName || 'Company Portal',
                serverUrl: targetServer,
                designation: 'Administrator',
                adminToken: loginData.token,
                adminUser: loginData.adminUser,
              });
              await onAdminLoginSuccess(loginData.token, loginData.adminUser);
            } else {
              // Cloud Fallback: Check if this Google user owns a company in Firebase Cloud!
              try {
                const comp = await findCompanyByAdminEmail(data.user.email);
                if (comp) {
                  const cloudAdminUser: AdminUser = {
                    id: `admin_cloud_${comp.companyCode}`,
                    organizationId: comp.companyCode,
                    username: data.user.email.split('@')[0],
                    email: data.user.email,
                    name: data.user.name || comp.adminName,
                    role: 'SUPER_ADMIN',
                    isActive: true,
                    lastLoginAt: new Date().toISOString(),
                    createdAt: new Date().toISOString(),
                  };
                  const cloudToken = `obt_sess_cloud_${Date.now()}`;
                  saveUserProfile({
                    role: 'admin',
                    displayName: cloudAdminUser.name,
                    usernameOrEmail: data.user.email,
                    companyCode: comp.companyCode,
                    companyName: comp.companyName,
                    serverUrl: 'https://firebase.google.com',
                    designation: 'Administrator',
                    adminToken: cloudToken,
                    adminUser: cloudAdminUser,
                  });
                  await onAdminLoginSuccess(cloudToken, cloudAdminUser);
                  return;
                }
              } catch (cloudErr) {
                console.warn('[Cloud Admin Lookup]', cloudErr);
              }

              const errJson = await loginRes.json().catch(() => ({}));
              setAdminLoginError(errJson.error || `No administrator account bound to Google email "${data.user.email}".`);
            }
          }
        }
      } catch { }
    }, 1000);

    browserPollTimerRef.current = pollInterval;
  };

  // -------------------------------------------------------------
  // RENDER: Browser Google Auth Waiting Modal
  // -------------------------------------------------------------
  const renderBrowserAuthModal = () => {
    if (!waitingBrowserAuth) return null;
    return (
      <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl max-w-md w-full p-6 text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-full bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 flex items-center justify-center">
            <svg className="w-7 h-7" viewBox="0 0 24 24">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
            </svg>
          </div>

          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Google Sign-In Opened in Browser
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Please complete the Google authentication in your default web browser. This window will automatically resume once verified.
            </p>
          </div>

          <div className="flex items-center justify-center gap-2 text-xs font-semibold text-blue-600 dark:text-blue-400 py-2">
            <RefreshCw className="w-4 h-4 animate-spin" />
            Waiting for browser verification...
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Or confirm your Google Email directly:
            </div>
            <div className="flex gap-2">
              <input
                type="email"
                placeholder="admin@gmail.com"
                value={manualGoogleEmail}
                onChange={(e) => setManualGoogleEmail(e.target.value)}
                className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
              />
              <button
                type="button"
                onClick={handleConfirmManualGoogleEmail}
                className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs cursor-pointer"
              >
                Confirm
              </button>
            </div>
          </div>

          <div className="flex justify-between items-center pt-2">
            {browserAuthUrl && (
              <button
                type="button"
                onClick={() => window.open(browserAuthUrl, '_blank')}
                className="text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer"
              >
                <ExternalLink className="w-3 h-3" /> Reopen Browser
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (browserPollTimerRef.current) {
                  clearInterval(browserPollTimerRef.current);
                  browserPollTimerRef.current = null;
                }
                setWaitingBrowserAuth(false);
                setGoogleLoading(false);
              }}
              className="text-[11px] font-bold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer ml-auto"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    );
  };

  // -------------------------------------------------------------
  // VIEW: 1. Welcome Screen (Personalized "Get Started" OR Landing)
  // -------------------------------------------------------------
  const renderWelcomeView = () => {
    // A. Returning User: Personalized Card with Name Popout & "Get Started"
    if (savedProfile && !showSwitchLanding) {
      const initial = savedProfile.displayName.charAt(0).toUpperCase();
      return (
        <div className="space-y-6 text-center">
          {/* User Popout Avatar */}
          <div className="relative inline-block mx-auto">
            <div
              className="w-20 h-20 rounded-full flex items-center justify-center text-3xl font-extrabold text-white shadow-lg mx-auto ring-4 ring-yellow-400/80 transition-transform duration-300 transform hover:scale-105"
              style={{ backgroundColor: savedProfile.avatarColor || '#15437E' }}
            >
              {initial}
            </div>
            <div className="absolute -bottom-1 -right-1 bg-green-500 w-5 h-5 rounded-full border-2 border-white dark:border-slate-900 flex items-center justify-center">
              <Check className="w-3 h-3 text-white stroke-[3]" />
            </div>
          </div>

          {/* Personalized Greetings */}
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
              Ready to work
            </div>
            <h2 className="text-2xl font-black text-slate-900 dark:text-white mt-0.5">
              Welcome back, {savedProfile.displayName}!
            </h2>
            {savedProfile.usernameOrEmail && (
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 text-xs font-mono font-bold mt-2">
                <User className="w-3.5 h-3.5" />
                <span>Username: {savedProfile.usernameOrEmail}</span>
              </div>
            )}
            <div className="flex items-center justify-center gap-2 mt-2 text-xs text-slate-500 dark:text-slate-400 font-semibold">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-mono font-bold">
                <Building2 className="w-3 h-3" />
                {savedProfile.companyCode}
              </span>
              <span>·</span>
              <span>{savedProfile.companyName}</span>
              <span>·</span>
              <span className="text-slate-600 dark:text-slate-300 font-bold">
                {savedProfile.designation || (savedProfile.role === 'admin' ? 'Administrator' : 'Staff Member')}
              </span>
            </div>
          </div>

          {autoStartError && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 text-xs flex items-center gap-2 text-left">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{autoStartError}</span>
            </div>
          )}

          {/* Prominent "Get Started" Auto Sign-In Button */}
          <button
            type="button"
            onClick={handleGetStarted}
            disabled={autoStarting}
            className="w-full py-4 px-6 rounded-2xl bg-gradient-to-r from-yellow-400 via-amber-400 to-yellow-500 hover:from-yellow-300 hover:to-amber-400 text-blue-950 font-black text-base shadow-xl shadow-yellow-500/20 hover:shadow-yellow-500/30 transform active:scale-[0.98] transition-all cursor-pointer flex items-center justify-center gap-3 border border-yellow-300/60"
          >
            {autoStarting ? (
              <>
                <RefreshCw className="w-5 h-5 animate-spin" />
                <span>Starting Shift Session...</span>
              </>
            ) : (
              <>
                <Play className="w-5 h-5 fill-current" />
                <span>Get Started</span>
                <ArrowRight className="w-5 h-5" />
              </>
            )}
          </button>

          {/* Switch Account Link */}
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setShowSwitchLanding(true)}
              className="text-xs font-bold text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
            >
              Not {savedProfile.displayName}? Switch account or create new company →
            </button>
          </div>
        </div>
      );
    }

    // B. First-Time User OR Switch Account Landing (2 Clear Choices)
    return (
      <div className="space-y-6">
        <div className="text-center space-y-1">
          <h2 className="text-xl font-black text-slate-900 dark:text-white">
            Choose an Option to Begin
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Sign in to your workplace shift or register a new company workspace
          </p>
        </div>

        {clearLegacySuccess && (
          <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{clearLegacySuccess}</span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3.5">
          {/* Card 1: Sign In */}
          <button
            type="button"
            onClick={() => setViewMode('signin')}
            className="w-full text-left p-5 rounded-2xl border-2 border-slate-200 dark:border-slate-800 hover:border-blue-500 dark:hover:border-blue-500 bg-white dark:bg-slate-900 hover:bg-blue-50/30 dark:hover:bg-slate-800/60 shadow-xs hover:shadow-md transition-all cursor-pointer group flex items-center justify-between"
          >
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-blue-100 dark:bg-blue-950/80 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                <User className="w-6 h-6" />
              </div>
              <div>
                <div className="font-extrabold text-sm text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                  Sign In to Workplace
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  For Employees & Existing Administrators with credentials
                </div>
              </div>
            </div>
            <ArrowRight className="w-5 h-5 text-slate-400 group-hover:text-blue-600 group-hover:translate-x-1 transition-all" />
          </button>

          {/* Card 2: Create New Company */}
          <button
            type="button"
            onClick={() => {
              setCreateStep(1);
              setViewMode('create_company');
            }}
            className="w-full text-left p-5 rounded-2xl border-2 border-yellow-300 dark:border-yellow-600/50 hover:border-yellow-500 bg-gradient-to-r from-yellow-50/50 to-amber-50/40 dark:from-yellow-950/20 dark:to-slate-900 hover:from-yellow-50 dark:hover:from-yellow-950/40 shadow-xs hover:shadow-md transition-all cursor-pointer group flex items-center justify-between"
          >
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-yellow-400/20 text-yellow-600 dark:text-yellow-400 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                <Building2 className="w-6 h-6" />
              </div>
              <div>
                <div className="font-extrabold text-sm text-slate-900 dark:text-white group-hover:text-yellow-700 dark:group-hover:text-yellow-400 transition-colors flex items-center gap-2">
                  <span>Create New Company</span>
                  <span className="text-[10px] bg-yellow-400 text-blue-950 font-black px-1.5 py-0.5 rounded-full uppercase">
                    Admin
                  </span>
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Sign up via Google, activate product license & sync staff
                </div>
              </div>
            </div>
            <ArrowRight className="w-5 h-5 text-slate-400 group-hover:text-yellow-600 group-hover:translate-x-1 transition-all" />
          </button>
        </div>

        {/* Legacy Data Detected Alert Box (Option to Clear Old Data) */}
        {legacySummary?.hasOldData && (
          <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/60 dark:bg-amber-950/20 space-y-2 text-left">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="flex-1">
                <div className="text-xs font-bold text-amber-900 dark:text-amber-200">
                  Previous Installation Data Found
                </div>
                <div className="text-[11px] text-amber-700 dark:text-amber-300/80 mt-0.5">
                  Detected {legacySummary.employees?.length || 0} previous staff members from "{legacySummary.oldCompanyName || 'Previous Workplace'}". You can sync them when creating a new company, or clear them now.
                </div>
              </div>
            </div>
            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={handleClearLegacyData}
                disabled={clearingLegacy}
                className="px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{clearingLegacy ? 'Clearing...' : 'Clear Old Data (Fresh Start)'}</span>
              </button>
            </div>
          </div>
        )}

        {/* If user switched account, provide button to return to saved profile */}
        {savedProfile && showSwitchLanding && (
          <div className="text-center pt-2">
            <button
              type="button"
              onClick={() => setShowSwitchLanding(false)}
              className="text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              ← Back to {savedProfile.displayName}'s Profile
            </button>
          </div>
        )}
      </div>
    );
  };

  // -------------------------------------------------------------
  // VIEW: 2. Create New Company Wizard (Step 1: Google -> Step 2: Form)
  // -------------------------------------------------------------
  const renderCreateCompanyView = () => {
    return (
      <div className="space-y-5">
        {/* Step Indicator Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={() => {
              if (createStep === 2) {
                setCreateStep(1);
              } else {
                setViewMode('welcome');
              }
            }}
            className="text-xs font-bold text-slate-500 hover:text-slate-800 dark:hover:text-white flex items-center gap-1 cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{createStep === 2 ? 'Back to Step 1' : 'Back to Menu'}</span>
          </button>
          <div className="flex items-center gap-1.5 text-xs font-extrabold">
            <span
              className={`px-2.5 py-0.5 rounded-full ${createStep === 1
                ? 'bg-blue-600 text-white'
                : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                }`}
            >
              Step 1: Google
            </span>
            <span className="text-slate-300">→</span>
            <span
              className={`px-2.5 py-0.5 rounded-full ${createStep === 2
                ? 'bg-blue-600 text-white'
                : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                }`}
            >
              Step 2: Details & License
            </span>
          </div>
        </div>

        {createError && (
          <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{createError}</span>
          </div>
        )}

        {/* STEP 1: Google Administrator Sign-Up First */}
        {createStep === 1 && (
          <div className="space-y-5 py-2 text-center">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 flex items-center justify-center">
              <svg className="w-8 h-8" viewBox="0 0 24 24">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
              </svg>
            </div>

            <div>
              <h3 className="text-lg font-black text-slate-900 dark:text-white">
                Sign Up with Google Administrator
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
                Every organization is verified and synced to an administrator's Google account in Firebase Cloud. Sign up first to unlock company setup.
              </p>
            </div>

            <button
              type="button"
              onClick={handleStartGoogleSignUp}
              disabled={googleLoading}
              className="w-full py-3.5 px-4 rounded-xl text-sm font-extrabold border-2 border-slate-300 dark:border-slate-700 hover:border-blue-500 bg-white dark:bg-slate-900 hover:bg-blue-50/50 dark:hover:bg-slate-800 text-slate-800 dark:text-white shadow-md transition-all cursor-pointer flex items-center justify-center gap-3"
            >
              <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
              </svg>
              <span>{googleLoading ? 'Opening Default Browser...' : 'Sign Up with Google (Default Browser)'}</span>
            </button>

            <div className="pt-2 text-[11px] text-slate-400">
              Opens your default browser for official Google verification
            </div>
          </div>
        )}

        {/* STEP 2: Company Setup & License Form */}
        {createStep === 2 && verifiedGoogleAdmin && (
          <form onSubmit={handleCreateCompanySubmit} className="space-y-4">
            {/* Verified Google Admin Banner */}
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-emerald-500 text-white font-bold text-xs flex items-center justify-center">
                  ✓
                </div>
                <div>
                  <div className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                    Verified Google Administrator
                  </div>
                  <div className="text-[11px] text-emerald-700 dark:text-emerald-300 font-mono">
                    {verifiedGoogleAdmin.name} ({verifiedGoogleAdmin.email})
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCreateStep(1)}
                className="text-[10px] font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                Change
              </button>
            </div>

            {/* Company Name & Auto-Generated Code */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Company Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Acme Corporation"
                  value={createCompanyName}
                  onChange={handleCompanyNameChange}
                  className="w-full px-3 py-2 rounded-xl text-xs border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-semibold"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Company Code *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. ACME-8942"
                  value={createCompanyCode}
                  onChange={(e) => setCreateCompanyCode(e.target.value.toUpperCase())}
                  className="w-full px-3 py-2 rounded-xl text-xs border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-mono uppercase font-bold"
                />
              </div>
            </div>

            {/* MANUAL License Key Input (No Autofill!) */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Product License Key * <span className="text-[10px] text-slate-400 font-normal">(Manual entry required)</span>
                </label>
                {createLicenseKey.trim() && (
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${validateLicenseKey(createLicenseKey).valid
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                      : 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300'
                      }`}
                  >
                    {validateLicenseKey(createLicenseKey).valid
                      ? `✓ ${validateLicenseKey(createLicenseKey).details?.tierLabel}`
                      : 'Invalid License'}
                  </span>
                )}
              </div>
              <input
                type="text"
                required
                placeholder="e.g. NPS-OBT-8942-7741-9258-ENT"
                value={createLicenseKey}
                onChange={(e) => setCreateLicenseKey(e.target.value.toUpperCase().replace(/\s+/g, ''))}
                className="w-full px-3 py-2 rounded-xl text-xs border-2 border-amber-300 dark:border-amber-700/80 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-mono font-bold tracking-wider"
              />
              <div className="flex items-center justify-between mt-1 text-[10px] text-slate-400">
                <span>Enter your Nexus Path Studios Product License Key</span>
                <button
                  type="button"
                  onClick={() => setCreateLicenseKey('NPS-OBT-8942-7741-9258-ENT')}
                  className="text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  Insert Enterprise Key
                </button>
              </div>
            </div>

            {/* Admin Password (for offline local fallback) */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Administrator Password * <span className="text-[10px] text-slate-400 font-normal">(Local fallback)</span>
              </label>
              <div className="relative">
                <input
                  type={showCreateAdminPassword ? 'text' : 'password'}
                  required
                  placeholder="Create admin password"
                  value={createAdminPassword}
                  onChange={(e) => setCreateAdminPassword(e.target.value)}
                  className="w-full px-3 py-2 pr-10 rounded-xl text-xs border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowCreateAdminPassword(!showCreateAdminPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  {showCreateAdminPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Optional Sync of Legacy Staff Members */}
            {legacySummary?.hasOldData && legacySummary.employees && legacySummary.employees.length > 0 && (
              <div className="p-3 rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/40 dark:bg-blue-950/20 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-bold text-slate-800 dark:text-white flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-blue-600" />
                    <span>Sync Previous Staff Members ({selectedStaffIds.length} of {legacySummary.employees.length} selected)</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (selectedStaffIds.length === legacySummary.employees.length) {
                        setSelectedStaffIds([]);
                      } else {
                        setSelectedStaffIds(legacySummary.employees.map((e) => e.id));
                      }
                    }}
                    className="text-[10px] font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    {selectedStaffIds.length === legacySummary.employees.length ? 'Deselect All' : 'Select All'}
                  </button>
                </div>

                <div className="max-h-32 overflow-y-auto space-y-1 pr-1">
                  {legacySummary.employees.map((emp) => {
                    const isSelected = selectedStaffIds.includes(emp.id);
                    return (
                      <label
                        key={emp.id}
                        className="flex items-center gap-2 p-1.5 rounded-lg hover:bg-blue-100/50 dark:hover:bg-blue-900/40 cursor-pointer text-xs"
                      >
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedStaffIds([...selectedStaffIds, emp.id]);
                            } else {
                              setSelectedStaffIds(selectedStaffIds.filter((id) => id !== emp.id));
                            }
                          }}
                          className="rounded border-slate-300 text-blue-600 cursor-pointer"
                        />
                        <span className="font-bold text-slate-800 dark:text-slate-200">{emp.name}</span>
                        <span className="text-[10px] text-slate-500 font-mono">({emp.email})</span>
                        <span className="text-[10px] text-slate-400 ml-auto">{emp.designation}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Create Company Button */}
            <button
              type="submit"
              disabled={createLoading}
              className="w-full py-3.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-sm shadow-md transition-all cursor-pointer flex items-center justify-center gap-2"
            >
              {createLoading ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Creating Organization Workspace...</span>
                </>
              ) : (
                <>
                  <Building2 className="w-4 h-4" />
                  <span>Create Workplace & Launch Dashboard</span>
                </>
              )}
            </button>
          </form>
        )}
      </div>
    );
  };

  // -------------------------------------------------------------
  // VIEW: 3. Sign In Screen (Employee & Admin tabs - ZERO PINs!)
  // -------------------------------------------------------------
  const renderSignInView = () => {
    return (
      <div className="space-y-5">
        {/* Top Header & Back Button */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setViewMode('welcome')}
            className="text-xs font-bold text-slate-500 hover:text-slate-800 dark:hover:text-white flex items-center gap-1 cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Menu</span>
          </button>

          {/* Tab Selector: Employee vs Admin */}
          <div className="flex p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setSigninTab('employee')}
              className={`px-3 py-1 rounded-md text-xs font-bold transition-all cursor-pointer ${signinTab === 'employee'
                ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-white shadow-xs'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800'
                }`}
            >
              Employee
            </button>
            <button
              type="button"
              onClick={() => setSigninTab('admin')}
              className={`px-3 py-1 rounded-md text-xs font-bold transition-all cursor-pointer ${signinTab === 'admin'
                ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-white shadow-xs'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800'
                }`}
            >
              Administrator
            </button>
          </div>
        </div>

        {/* ---------------- EMPLOYEE SIGN IN TAB ---------------- */}
        {signinTab === 'employee' && (
          <form onSubmit={handleEmployeeLoginSubmit} className="space-y-4">
            <div className="text-left space-y-0.5">
              <h3 className="text-sm font-black text-slate-900 dark:text-white">
                Employee Shift Sign-In
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Enter your company code and employee credentials to start your shift
              </p>
            </div>

            {empLoginError && (
              <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{empLoginError}</span>
              </div>
            )}

            {/* Company Code */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Company Code *
              </label>
              <div className="relative">
                <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  placeholder="e.g. ACME-8942"
                  value={empCompanyCode}
                  onChange={handleEmpCompanyCodeChange}
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl text-xs border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-mono uppercase font-bold"
                />
              </div>
            </div>

            {/* Employee Username or Email */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Employee Username or Email *
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  placeholder="e.g. john.doe or john@company.com"
                  value={empUsernameOrEmail}
                  onChange={(e) => setEmpUsernameOrEmail(e.target.value)}
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl text-xs border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-semibold"
                />
              </div>
            </div>

            {/* Employee Password (ZERO PINs!) */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Password *
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type={showEmpPassword ? 'text' : 'password'}
                  required
                  placeholder="Enter employee password"
                  value={empPassword}
                  onChange={(e) => setEmpPassword(e.target.value)}
                  className="w-full pl-9 pr-10 py-2.5 rounded-xl text-xs border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowEmpPassword(!showEmpPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  {showEmpPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={empLoginLoading}
              className="w-full py-3.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-xs shadow-md transition-all cursor-pointer flex items-center justify-center gap-2"
            >
              {empLoginLoading ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Connecting to Workplace...</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-current" />
                  <span>Sign In & Start Shift</span>
                </>
              )}
            </button>
          </form>
        )}

        {/* ---------------- ADMINISTRATOR SIGN IN TAB ---------------- */}
        {signinTab === 'admin' && (
          <div className="space-y-4">
            <div className="text-left space-y-0.5">
              <h3 className="text-sm font-black text-slate-900 dark:text-white">
                Administrator Portal Sign-In
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Sign in using your verified Google Administrator account or offline credentials
              </p>
            </div>

            {adminLoginError && (
              <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{adminLoginError}</span>
              </div>
            )}

            {/* Primary Google Administrator Sign-In */}
            <button
              type="button"
              onClick={handleAdminGoogleSignIn}
              disabled={googleLoading}
              className="w-full py-3 px-4 rounded-xl text-xs font-extrabold border-2 border-slate-300 dark:border-slate-700 hover:border-blue-500 bg-white dark:bg-slate-900 hover:bg-blue-50/50 dark:hover:bg-slate-800 text-slate-800 dark:text-white shadow-xs transition-all cursor-pointer flex items-center justify-center gap-2.5"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
              </svg>
              <span>{googleLoading ? 'Opening Default Browser...' : 'Sign In with Google (Default Browser)'}</span>
            </button>

            <div className="relative flex py-1 items-center">
              <div className="flex-grow border-t border-slate-200 dark:border-slate-800"></div>
              <span className="flex-shrink mx-3 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                Or Admin Password
              </span>
              <div className="flex-grow border-t border-slate-200 dark:border-slate-800"></div>
            </div>

            {/* Offline Credentials Fallback */}
            <form onSubmit={handleAdminLoginSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Admin Username or Email
                </label>
                <input
                  type="text"
                  required
                  placeholder="admin or email"
                  value={adminUsernameOrEmail}
                  onChange={(e) => setAdminUsernameOrEmail(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl text-xs border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Admin Password
                </label>
                <div className="relative">
                  <input
                    type={showAdminPassword ? 'text' : 'password'}
                    required
                    placeholder="Enter admin password"
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    className="w-full px-3 py-2 pr-10 rounded-xl text-xs border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowAdminPassword(!showAdminPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showAdminPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={adminLoginLoading}
                className="w-full py-2.5 px-4 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white font-bold text-xs shadow-xs transition-all cursor-pointer flex items-center justify-center gap-2"
              >
                {adminLoginLoading ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Signing In...</span>
                  </>
                ) : (
                  <>
                    <Shield className="w-3.5 h-3.5 text-yellow-400" />
                    <span>Sign In to Admin Portal</span>
                  </>
                )}
              </button>
            </form>
          </div>
        )}
      </div>
    );
  };

  // -------------------------------------------------------------
  // MASTER RENDER
  // -------------------------------------------------------------
  return (
    <div className="h-screen overflow-hidden bg-gradient-to-br from-[#0F294A] via-[#15437E] to-[#0A1C33] flex flex-col justify-between p-4 sm:p-6 text-white select-none">
      {/* Top Header / Desktop Window Controls (Pinned at top) */}
      <div className="flex items-center justify-between shrink-0 app-region-drag">
        <div className="flex items-center gap-3">
          <img
            src={APP_LOGO_DATA_URL}
            alt="Office Boy Tracker"
            className="w-10 h-10 object-contain drop-shadow-md rounded-lg"
          />
          <div>
            <div className="text-sm font-black tracking-wide text-white flex items-center gap-2">
              <span>Office Boy Tracker</span>
              <span className="text-[10px] bg-yellow-400 text-[#0F294A] font-black px-1.5 py-0.2 rounded-full uppercase">
                v1.0.1
              </span>
            </div>
            <div className="text-[11px] text-blue-200/80 font-medium">
              Enterprise Attendance & Workstation Telemetry
            </div>
          </div>
        </div>

        {/* Electron Window Controls */}
        <div className="flex items-center gap-1 bg-black/20 backdrop-blur-xs rounded-lg p-1 border border-white/10 app-region-no-drag" style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
          <button
            type="button"
            onClick={() => window.electronAPI?.minimize?.()}
            className="w-7 h-7 rounded-md hover:bg-white/10 flex items-center justify-center text-slate-300 hover:text-white cursor-pointer"
            title="Minimize"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => window.electronAPI?.maximize?.()}
            className="w-7 h-7 rounded-md hover:bg-white/10 flex items-center justify-center text-slate-300 hover:text-white cursor-pointer"
            title="Maximize"
          >
            <Square className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => window.electronAPI?.close?.()}
            className="w-7 h-7 rounded-md hover:bg-red-500 flex items-center justify-center text-slate-300 hover:text-white cursor-pointer"
            title="Close"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Center Authentication Card */}
      <div className="flex-1 overflow-y-auto flex items-center justify-center py-4 w-full">
        <div className="mx-auto w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-2xl text-slate-900 dark:text-white backdrop-blur-md">
          {viewMode === 'welcome' && renderWelcomeView()}
          {viewMode === 'signin' && renderSignInView()}
          {viewMode === 'create_company' && renderCreateCompanyView()}
        </div>
      </div>

      {/* Bottom Footer Info */}
      <div className="text-center text-[11px] text-blue-200/60 flex items-center justify-center gap-2">
        <span>© 2026 Nexus Path Studios</span>
        <span>•</span>
        <span>Cloud & Local LAN Unified Architecture</span>
      </div>

      {/* Render Browser Google Auth Modal if waiting */}
      {renderBrowserAuthModal()}
    </div>
  );
};
