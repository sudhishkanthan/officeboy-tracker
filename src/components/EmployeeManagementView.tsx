import React, { useState } from 'react';
import {
  Users,
  Building2,
  Monitor,
  Plus,
  KeyRound,
  ShieldCheck,
  ShieldAlert,
  Copy,
  Check,
  Laptop,
  Network,
  UserCheck,
  UserX,
  Terminal,
  RefreshCw,
  Server,
  Lock,
} from 'lucide-react';
import type { DatabaseState, DeviceEnrollmentStatus, EmploymentStatus } from '../types';
import { formatDate, formatTime } from '../utils/formatters';

interface IssuedDeviceCredentials {
  deviceCode: string;
  hostname: string;
  enrollmentToken: string;
  deviceSecret: string;
}

interface EmployeeManagementViewProps {
  db: DatabaseState;
  onCreateEmployee: (payload: {
    name: string;
    email: string;
    employeeCode?: string;
    departmentId: string;
    teamId?: string;
    designation: string;
    employmentStatus: EmploymentStatus;
    createDeviceHostname?: string;
  }) => Promise<IssuedDeviceCredentials | null>;
  onUpdateEmployee: (
    id: string,
    updates: Partial<{
      employmentStatus: EmploymentStatus;
      departmentId: string;
      teamId: string | null;
      assignedDeviceId: string | null;
    }>
  ) => Promise<void>;
  onCreateDepartment: (payload: {
    name: string;
    code: string;
    managerName: string;
    description: string;
  }) => Promise<void>;
  onCreateTeam: (payload: {
    name: string;
    departmentId: string;
    leadName: string;
    description: string;
  }) => Promise<void>;
  onEnrollDevice: (payload: {
    hostname: string;
    employeeId?: string;
    osVersion: string;
    initialStatus?: DeviceEnrollmentStatus;
  }) => Promise<IssuedDeviceCredentials | null>;
  onDeviceLifecycleAction: (
    deviceId: string,
    action: 'APPROVE' | 'ACTIVATE' | 'DEACTIVATE' | 'REVOKE' | 'ROTATE_SECRET'
  ) => Promise<IssuedDeviceCredentials | null>;
}

export const EmployeeManagementView: React.FC<EmployeeManagementViewProps> = ({
  db,
  onCreateEmployee,
  onUpdateEmployee,
  onCreateDepartment,
  onCreateTeam,
  onEnrollDevice,
  onDeviceLifecycleAction,
}) => {
  const [activeTab, setActiveTab] = useState<'devices' | 'org_units' | 'employees' | 'architecture'>('devices');

  // Device Registration Form
  const [hostname, setHostname] = useState('');
  const [deviceEmpId, setDeviceEmpId] = useState('');
  const [osVersion, setOsVersion] = useState('Windows 11 Pro 23H2');
  const [initialStatus, setInitialStatus] = useState<DeviceEnrollmentStatus>('Active');
  const [issuedCreds, setIssuedCreds] = useState<IssuedDeviceCredentials | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  // Department Form
  const [deptName, setDeptName] = useState('');
  const [deptCode, setDeptCode] = useState('');
  const [deptManager, setDeptManager] = useState('');
  const [deptDesc, setDeptDesc] = useState('');

  // Team Form
  const [teamName, setTeamName] = useState('');
  const [teamDeptId, setTeamDeptId] = useState(db.departments[0]?.id || '');
  const [teamLead, setTeamLead] = useState('');
  const [teamDesc, setTeamDesc] = useState('');

  // Employee Form
  const [empName, setEmpName] = useState('');
  const [empEmail, setEmpEmail] = useState('');
  const [empCode, setEmpCode] = useState('');
  const [empDeptId, setEmpDeptId] = useState(db.departments[0]?.id || '');
  const [empTeamId, setEmpTeamId] = useState('');
  const [empDesignation, setEmpDesignation] = useState('Senior Tax Associate');
  const [empDeviceHost, setEmpDeviceHost] = useState('');

  const handleEnrollDeviceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hostname.trim()) return;
    const creds = await onEnrollDevice({
      hostname: hostname.trim().toUpperCase(),
      employeeId: deviceEmpId || undefined,
      osVersion,
      initialStatus,
    });
    if (creds) {
      setIssuedCreds(creds);
    }
    setHostname('');
    setDeviceEmpId('');
  };

  const handleLifecycleClick = async (
    deviceId: string,
    action: 'APPROVE' | 'ACTIVATE' | 'DEACTIVATE' | 'REVOKE' | 'ROTATE_SECRET'
  ) => {
    const creds = await onDeviceLifecycleAction(deviceId, action);
    if (creds) {
      setIssuedCreds(creds);
    }
  };

  const handleCreateDeptSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deptName.trim() || !deptCode.trim()) return;
    await onCreateDepartment({
      name: deptName.trim(),
      code: deptCode.trim().toUpperCase(),
      managerName: deptManager.trim() || 'Unassigned',
      description: deptDesc.trim(),
    });
    setDeptName('');
    setDeptCode('');
    setDeptManager('');
    setDeptDesc('');
  };

  const handleCreateTeamSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teamName.trim() || !teamDeptId) return;
    await onCreateTeam({
      name: teamName.trim(),
      departmentId: teamDeptId,
      leadName: teamLead.trim() || 'Unassigned',
      description: teamDesc.trim(),
    });
    setTeamName('');
    setTeamLead('');
    setTeamDesc('');
  };

  const handleOnboardEmployeeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!empName.trim() || !empEmail.trim() || !empDeptId) return;
    const creds = await onCreateEmployee({
      name: empName.trim(),
      email: empEmail.trim(),
      employeeCode: empCode.trim() || undefined,
      departmentId: empDeptId,
      teamId: empTeamId || undefined,
      designation: empDesignation.trim(),
      employmentStatus: 'Active',
      createDeviceHostname: empDeviceHost.trim() || undefined,
    });
    if (creds) {
      setIssuedCreds(creds);
    }
    setEmpName('');
    setEmpEmail('');
    setEmpCode('');
    setEmpDeviceHost('');
  };

  const copyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(key);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const serverOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://tracker.yourfirm.local:3000';

  const generatedAppsettingsJson = issuedCreds
    ? JSON.stringify(
        {
          OfficeBoyAgent: {
            ServerBaseUrl: serverOrigin,
            WebSocketUrl: serverOrigin.replace(/^http/, 'ws'),
            DeviceId: issuedCreds.deviceCode,
            WorkstationHostname: issuedCreds.hostname,
            EnrollmentToken: issuedCreds.enrollmentToken,
            DeviceSecret: issuedCreds.deviceSecret,
            HeartbeatIntervalSeconds: 30,
            IdleThresholdSeconds: db.organization.idleThresholdSeconds,
          },
        },
        null,
        2
      )
    : '';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Windows Computer Enrollment, Organization Hierarchy & Direct Agent Setup
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Register Windows workstations with unique revocable credentials, approve/activate/deactivate/revoke devices, and configure departments and staff
          </p>
        </div>

        <div className="flex flex-wrap items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-lg border border-slate-200 dark:border-slate-700">
          <button
            onClick={() => setActiveTab('devices')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'devices'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Monitor className="w-3.5 h-3.5" />
            Windows Computers ({db.devices.length})
          </button>
          <button
            onClick={() => setActiveTab('org_units')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'org_units'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            Departments & Teams ({db.departments.length})
          </button>
          <button
            onClick={() => setActiveTab('employees')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'employees'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Employees ({db.employees.length})
          </button>
          <button
            onClick={() => setActiveTab('architecture')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'architecture'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Server className="w-3.5 h-3.5" />
            Direct Connection & Firewall Guide
          </button>
        </div>
      </div>

      {/* Issued One-Time Device Credential Banner */}
      {issuedCreds && (
        <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                Unique Windows Computer Credentials Issued — {issuedCreds.hostname} ({issuedCreds.deviceCode})
              </span>
              <p className="text-xs text-emerald-700 dark:text-emerald-400 mt-0.5">
                Copy these revocable credentials into the Windows C#/.NET agent&apos;s <code className="font-mono">appsettings.json</code> file. For security, the raw secret is hashed with <code className="font-mono">scrypt</code> on the server and shown only once.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIssuedCreds(null)}
              className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:underline"
            >
              Dismiss
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-2 text-xs">
              <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 flex items-center justify-between gap-2">
                <div className="truncate">
                  <span className="text-slate-400 block text-[10px]">Unique Device ID (X-Device-ID)</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white">{issuedCreds.deviceCode}</span>
                </div>
                <button
                  type="button"
                  onClick={() => copyText('id', issuedCreds.deviceCode)}
                  className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold inline-flex items-center gap-1"
                >
                  {copiedField === 'id' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  {copiedField === 'id' ? 'Copied' : 'Copy'}
                </button>
              </div>

              <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 flex items-center justify-between gap-2">
                <div className="truncate">
                  <span className="text-slate-400 block text-[10px]">Revocable Device Secret (X-Device-Secret)</span>
                  <span className="font-mono text-slate-900 dark:text-white">{issuedCreds.deviceSecret}</span>
                </div>
                <button
                  type="button"
                  onClick={() => copyText('sec', issuedCreds.deviceSecret)}
                  className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold inline-flex items-center gap-1"
                >
                  {copiedField === 'sec' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  {copiedField === 'sec' ? 'Copied' : 'Copy'}
                </button>
              </div>

              <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 flex items-center justify-between gap-2">
                <div className="truncate">
                  <span className="text-slate-400 block text-[10px]">One-Time Enrollment Token</span>
                  <span className="font-mono text-slate-900 dark:text-white">{issuedCreds.enrollmentToken}</span>
                </div>
                <button
                  type="button"
                  onClick={() => copyText('tok', issuedCreds.enrollmentToken)}
                  className="px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold inline-flex items-center gap-1"
                >
                  {copiedField === 'tok' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  {copiedField === 'tok' ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>

            <div className="p-3 rounded-lg bg-slate-900 text-slate-100 font-mono text-[11px] space-y-2">
              <div className="flex items-center justify-between text-slate-400">
                <span>Windows Agent appsettings.json (No Hardcoded Shared Secrets)</span>
                <button
                  type="button"
                  onClick={() => copyText('json', generatedAppsettingsJson)}
                  className="text-emerald-400 hover:underline inline-flex items-center gap-1"
                >
                  {copiedField === 'json' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  {copiedField === 'json' ? 'Copied JSON' : 'Copy JSON'}
                </button>
              </div>
              <pre className="overflow-x-auto text-[10px] leading-relaxed text-emerald-300">
                {generatedAppsettingsJson}
              </pre>
            </div>
          </div>
        </div>
      )}

      {/* TAB 1: WINDOWS COMPUTERS */}
      {activeTab === 'devices' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Register Windows Computer Form */}
          <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400">
                <KeyRound className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Register Windows Computer
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Generate unique Device ID & revocable credentials
                </p>
              </div>
            </div>

            <form onSubmit={handleEnrollDeviceSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Windows Computer Hostname *
                </label>
                <input
                  type="text"
                  required
                  value={hostname}
                  onChange={(e) => setHostname(e.target.value)}
                  placeholder="e.g., WIN-TAX-DESK01"
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white uppercase"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Assign to Employee
                </label>
                <select
                  value={deviceEmpId}
                  onChange={(e) => setDeviceEmpId(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  <option value="">Unassigned (Shared / Pool Workstation)</option>
                  {db.employees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name} ({e.employeeCode})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Windows OS Build
                </label>
                <select
                  value={osVersion}
                  onChange={(e) => setOsVersion(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  <option value="Windows 11 Pro 23H2">Windows 11 Pro 23H2</option>
                  <option value="Windows 11 Enterprise LTSC">Windows 11 Enterprise LTSC</option>
                  <option value="Windows 10 Pro 22H2">Windows 10 Pro 22H2</option>
                  <option value="Windows Server 2022 RDS">Windows Server 2022 RDS</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Initial Enrollment State
                </label>
                <select
                  value={initialStatus}
                  onChange={(e) => setInitialStatus(e.target.value as DeviceEnrollmentStatus)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  <option value="Active">Active (Pre-Approved by Admin)</option>
                  <option value="Pending Approval">Pending Approval (Require Manual Approval)</option>
                </select>
              </div>

              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white shadow-xs transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Register Computer & Issue Credentials
              </button>
            </form>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                <Terminal className="w-3.5 h-3.5 text-slate-500" />
                Direct Agent Authentication Headers
              </div>
              <div className="space-y-1 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                <div>X-Device-ID: WIN-WS-101</div>
                <div>X-Device-Secret: obt_sec_...</div>
                <div>POST /api/agent/enroll</div>
                <div>POST /api/agent/heartbeat</div>
                <div>POST /api/agent/screen-frame</div>
              </div>
            </div>
          </div>

          {/* Registered Computers Table */}
          <div className="lg:col-span-2 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Registered Windows Computers ({db.devices.length})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Approve, activate, deactivate, revoke, or rotate per-computer credentials. Connection status is strictly real-time.
                </p>
              </div>
            </div>

            {db.devices.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                No Windows computers registered yet. Use the form on the left to register your first employee workstation.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-slate-400 bg-slate-50/50 dark:bg-slate-800/40">
                      <th className="py-3 px-4">Computer & Device ID</th>
                      <th className="py-3 px-4">Employee</th>
                      <th className="py-3 px-4">Enrollment Status</th>
                      <th className="py-3 px-4">Live Agent Connection</th>
                      <th className="py-3 px-4 text-right">Admin Lifecycle Controls</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                    {db.devices.map((dev) => {
                      const emp = db.employees.find(
                        (e) => e.id === dev.employeeId || e.assignedDeviceId === dev.id
                      );
                      return (
                        <tr key={dev.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50">
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2">
                              <Laptop className="w-4 h-4 text-slate-400 shrink-0" />
                              <div>
                                <div className="font-mono font-semibold text-slate-900 dark:text-white">
                                  {dev.hostname}
                                </div>
                                <div className="text-[11px] text-slate-400 font-mono">
                                  ID: {dev.deviceCode} · Secret: {dev.enrollmentTokenPreview}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            {emp ? (
                              <div>
                                <div className="font-medium text-slate-800 dark:text-slate-200">
                                  {emp.name}
                                </div>
                                <div className="text-[11px] text-slate-400 font-mono">
                                  {emp.employeeCode}
                                </div>
                              </div>
                            ) : (
                              <span className="text-slate-400">Unassigned</span>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold ${
                                dev.enrollmentStatus === 'Active'
                                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                                  : dev.enrollmentStatus === 'Pending Approval'
                                  ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                                  : 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                              }`}
                            >
                              {dev.enrollmentStatus === 'Active' ? (
                                <ShieldCheck className="w-3 h-3" />
                              ) : (
                                <ShieldAlert className="w-3 h-3" />
                              )}
                              {dev.enrollmentStatus}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`w-2 h-2 rounded-full ${
                                  dev.isOnline && dev.isAuthorized ? 'bg-emerald-500' : 'bg-slate-400'
                                }`}
                              />
                              <span className="font-medium text-slate-700 dark:text-slate-300">
                                {dev.isOnline && dev.isAuthorized
                                  ? 'Connected'
                                  : 'Offline (No Agent Connected)'}
                              </span>
                            </div>
                            <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                              {dev.lastHeartbeatAt
                                ? `Last heartbeat ${formatTime(dev.lastHeartbeatAt)}`
                                : 'Awaiting first C# agent connection'}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              {dev.enrollmentStatus === 'Pending Approval' && (
                                <button
                                  type="button"
                                  onClick={() => handleLifecycleClick(dev.id, 'APPROVE')}
                                  className="px-2 py-1 rounded text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                                >
                                  Approve
                                </button>
                              )}
                              {dev.enrollmentStatus !== 'Active' &&
                                dev.enrollmentStatus !== 'Pending Approval' && (
                                  <button
                                    type="button"
                                    onClick={() => handleLifecycleClick(dev.id, 'ACTIVATE')}
                                    className="px-2 py-1 rounded text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 cursor-pointer"
                                  >
                                    Activate
                                  </button>
                                )}
                              {dev.enrollmentStatus === 'Active' && (
                                <button
                                  type="button"
                                  onClick={() => handleLifecycleClick(dev.id, 'DEACTIVATE')}
                                  className="px-2 py-1 rounded text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 cursor-pointer"
                                >
                                  Deactivate
                                </button>
                              )}
                              {dev.enrollmentStatus !== 'Revoked' && (
                                <button
                                  type="button"
                                  onClick={() => handleLifecycleClick(dev.id, 'REVOKE')}
                                  className="px-2 py-1 rounded text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 cursor-pointer"
                                >
                                  Revoke
                                </button>
                              )}
                              <button
                                type="button"
                                title="Rotate & Re-issue Device Secret"
                                onClick={() => handleLifecycleClick(dev.id, 'ROTATE_SECRET')}
                                className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                <RefreshCw className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: DEPARTMENTS & TEAMS */}
      {activeTab === 'org_units' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-5">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Departments</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Create accounting, tax, audit, or operational departments
              </p>
            </div>

            <form onSubmit={handleCreateDeptSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
              <input
                type="text"
                required
                value={deptName}
                onChange={(e) => setDeptName(e.target.value)}
                placeholder="Department Name (e.g., Statutory Audit)"
                className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
              <input
                type="text"
                required
                value={deptCode}
                onChange={(e) => setDeptCode(e.target.value)}
                placeholder="Code (e.g., AUD)"
                className="px-3 py-1.5 text-xs font-mono uppercase rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
              <input
                type="text"
                value={deptManager}
                onChange={(e) => setDeptManager(e.target.value)}
                placeholder="Department Head / Partner"
                className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Department
              </button>
            </form>

            {db.departments.length === 0 ? (
              <div className="text-xs text-slate-500 py-6 text-center">
                No departments created yet. Add a department above before creating teams or employees.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {db.departments.map((dept) => {
                  const count = db.employees.filter((e) => e.departmentId === dept.id).length;
                  return (
                    <div key={dept.id} className="py-3 flex items-center justify-between">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-slate-900 dark:text-white">{dept.name}</span>
                          <span className="px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                            {dept.code}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          Lead: {dept.managerName || 'Unassigned'}
                        </div>
                      </div>
                      <span className="text-xs font-mono font-semibold text-slate-600 dark:text-slate-300">
                        {count} staff
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-5">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Operational Teams</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Specialized pods within each department
              </p>
            </div>

            <form onSubmit={handleCreateTeamSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
              <input
                type="text"
                required
                value={teamName}
                onChange={(e) => setTeamName(e.target.value)}
                placeholder="Team Name (e.g., GST Compliance Pod)"
                className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
              <select
                value={teamDeptId}
                onChange={(e) => setTeamDeptId(e.target.value)}
                required
                className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              >
                <option value="">Select Department...</option>
                {db.departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={teamLead}
                onChange={(e) => setTeamLead(e.target.value)}
                placeholder="Team Lead Name"
                className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
              <button
                type="submit"
                disabled={db.departments.length === 0}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Create Team
              </button>
            </form>

            {db.teams.length === 0 ? (
              <div className="text-xs text-slate-500 py-6 text-center">
                No teams configured yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {db.teams.map((team) => {
                  const dept = db.departments.find((d) => d.id === team.departmentId);
                  const count = db.employees.filter((e) => e.teamId === team.id).length;
                  return (
                    <div key={team.id} className="py-3 flex items-center justify-between">
                      <div>
                        <div className="flex items-center gap-2">
                          <Network className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                          <span className="text-xs font-bold text-slate-900 dark:text-white">{team.name}</span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {dept?.name || 'General'} • Lead: {team.leadName || 'Unassigned'}
                        </div>
                      </div>
                      <span className="text-xs font-mono font-semibold text-slate-600 dark:text-slate-300">
                        {count} members
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: EMPLOYEES */}
      {activeTab === 'employees' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Provision Employee & Windows Computer
            </h3>
            {db.departments.length === 0 && (
              <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300">
                Create at least one Department in the &quot;Departments &amp; Teams&quot; tab before adding employees.
              </div>
            )}
            <form onSubmit={handleOnboardEmployeeSubmit} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={empName}
                  onChange={(e) => setEmpName(e.target.value)}
                  placeholder="Employee Name"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Work Email *
                </label>
                <input
                  type="email"
                  required
                  value={empEmail}
                  onChange={(e) => setEmpEmail(e.target.value)}
                  placeholder="employee@firm.local"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Employee Code
                  </label>
                  <input
                    type="text"
                    value={empCode}
                    onChange={(e) => setEmpCode(e.target.value)}
                    placeholder="EMP-1001"
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Designation
                  </label>
                  <input
                    type="text"
                    value={empDesignation}
                    onChange={(e) => setEmpDesignation(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Department *
                </label>
                <select
                  value={empDeptId}
                  required
                  onChange={(e) => setEmpDeptId(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  <option value="">Select Department...</option>
                  {db.departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Team Assignment
                </label>
                <select
                  value={empTeamId}
                  onChange={(e) => setEmpTeamId(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  <option value="">No specific team</option>
                  {db.teams
                    .filter((t) => !empDeptId || t.departmentId === empDeptId)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Register Windows PC Hostname (Optional)
                </label>
                <input
                  type="text"
                  value={empDeviceHost}
                  onChange={(e) => setEmpDeviceHost(e.target.value)}
                  placeholder="WIN-AUDIT-PC01"
                  className="w-full px-3 py-2 text-xs font-mono uppercase rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <button
                type="submit"
                disabled={db.departments.length === 0}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white shadow-xs cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Create Employee Account
              </button>
            </form>
          </div>

          <div className="lg:col-span-2 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Employee Roster & Registered Computer Bindings ({db.employees.length})
              </h3>
            </div>
            {db.employees.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                No employees added yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-slate-400 bg-slate-50/50 dark:bg-slate-800/40">
                      <th className="py-3 px-4">Employee</th>
                      <th className="py-3 px-4">Department</th>
                      <th className="py-3 px-4">Bound Windows Computer</th>
                      <th className="py-3 px-4">Created</th>
                      <th className="py-3 px-4 text-right">Account Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                    {db.employees.map((emp) => {
                      const dept = db.departments.find((d) => d.id === emp.departmentId);
                      const dev = db.devices.find(
                        (d) => d.id === emp.assignedDeviceId || d.employeeId === emp.id
                      );
                      return (
                        <tr key={emp.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50">
                          <td className="py-3 px-4">
                            <div className="font-semibold text-slate-900 dark:text-white">
                              {emp.name}
                            </div>
                            <div className="text-[11px] text-slate-400 font-mono">
                              {emp.employeeCode} • {emp.email}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="text-slate-800 dark:text-slate-200">{dept?.name || '—'}</div>
                            <div className="text-[11px] text-slate-400">{emp.designation}</div>
                          </td>
                          <td className="py-3 px-4 font-mono text-slate-700 dark:text-slate-300">
                            {dev ? `${dev.hostname} (${dev.deviceCode})` : 'Unassigned'}
                          </td>
                          <td className="py-3 px-4 font-mono text-slate-500">
                            {formatDate(emp.createdAt)}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              onClick={() =>
                                onUpdateEmployee(emp.id, {
                                  employmentStatus:
                                    emp.employmentStatus === 'Active' ? 'Inactive' : 'Active',
                                })
                              }
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold border transition-colors cursor-pointer ${
                                emp.employmentStatus === 'Active'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-rose-50 hover:text-rose-700 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                                  : 'bg-slate-100 text-slate-600 border-slate-300 hover:bg-emerald-50 hover:text-emerald-700 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700'
                              }`}
                            >
                              {emp.employmentStatus === 'Active' ? (
                                <>
                                  <UserCheck className="w-3.5 h-3.5" />
                                  Active
                                </>
                              ) : (
                                <>
                                  <UserX className="w-3.5 h-3.5" />
                                  Inactive
                                </>
                              )}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: DIRECT CONNECTION & FIREWALL GUIDE (SECTION 18) */}
      {activeTab === 'architecture' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
              <Server className="w-4 h-4 text-blue-600" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Direct Admin-to-Computer Communication (Zero Google / Firebase)
              </h3>
            </div>
            <div className="space-y-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              <p>
                <strong>Outbound-Initiated Agent Topology (NAT &amp; Firewall Safe):</strong> Employee computers behind home routers, carrier NAT, or corporate firewalls cannot be reached via inbound connections from the admin PC. Instead, every C#/.NET Windows Agent initiates an outbound <code className="font-mono">HTTPS</code> and <code className="font-mono">WSS</code> connection to the Office Boy Tracker server.
              </p>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  <strong>Local Office LAN Deployment:</strong> Host the Node.js/Express backend on the Admin Server or dedicated Windows/Linux host (e.g., <code className="font-mono">https://192.168.1.10:3000</code>). Allow inbound TCP port <code className="font-mono">3000</code> (or <code className="font-mono">443</code> via reverse proxy) on the Admin host firewall from the office subnet.
                </li>
                <li>
                  <strong>Remote / Hybrid Computers over the Internet:</strong> Expose only the HTTPS/WSS reverse proxy (Nginx / Caddy / Cloudflare Tunnel / WireGuard VPN) on TCP port <code className="font-mono">443</code> with TLS 1.3 certificates.
                </li>
                <li>
                  <strong>PostgreSQL Isolation:</strong> Never expose PostgreSQL port <code className="font-mono">5432</code> to the internet or LAN. Bind PostgreSQL strictly to <code className="font-mono">listen_addresses = &apos;127.0.0.1&apos;</code> in <code className="font-mono">postgresql.conf</code> so only the local Node.js backend can query it.
                </li>
              </ul>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
              <Lock className="w-4 h-4 text-emerald-600" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                C#/.NET Windows Service Heartbeat &amp; Enrollment Example
              </h3>
            </div>
            <pre className="p-3.5 rounded-lg bg-slate-950 text-emerald-300 font-mono text-[11px] overflow-x-auto leading-relaxed">
{`// C#/.NET 8 Windows Worker Service — Authenticated Heartbeat
using var client = new HttpClient { BaseAddress = new Uri(config["ServerBaseUrl"]!) };
client.DefaultRequestHeaders.Add("X-Device-ID", config["DeviceId"]);
client.DefaultRequestHeaders.Add("X-Device-Secret", config["DeviceSecret"]);

var payload = new {
    status = secondsSinceInput >= idleThreshold ? "Idle" : "Active",
    activeWindowTitle = foregroundTitle,
    activeExecutable = foregroundProcessName,
    cpuUsagePercent = cpuCounter.NextValue(),
    memoryUsageMb = workingSetMb,
    secondsSinceInput = secondsSinceInput,
    intervalDurationSeconds = 30,
    keyboardEvents = kbCountSinceLastPulse,
    mouseEvents = mouseCountSinceLastPulse
};
await client.PostAsJsonAsync("/api/agent/heartbeat", payload);`}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
};
