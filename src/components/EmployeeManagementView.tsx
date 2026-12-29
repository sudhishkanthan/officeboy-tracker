import React, { useState } from 'react';
import {
  Users,
  Building2,
  Network,
  Plus,
  Copy,
  Check,
  UserCheck,
  UserX,
  RefreshCw,
  Server,
  Wifi,
  Radio,
  ExternalLink,
  Laptop,
  CheckCircle2,
  Power,
  Coffee,
  Play,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
} from 'lucide-react';
import type { DatabaseState, EmploymentStatus, LanConnectionInfo, EmployeeActivityStatus, Employee } from '../types';
import { formatTime, formatRelativeSync, getInitials, getActivityStatusColor } from '../utils/formatters';

interface EmployeeManagementViewProps {
  db: DatabaseState;
  lanInfo?: LanConnectionInfo | null;
  onCreateEmployee: (payload: {
    name: string;
    email: string;
    username?: string;
    password?: string;
    employeeCode?: string;
    departmentId?: string;
    teamId?: string;
    designation: string;
    employmentStatus: EmploymentStatus;
  }) => Promise<any>;
  onUpdateEmployee: (
    id: string,
    updates: Partial<Employee>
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
  onConnectEmployeeLan?: (employeeId: string) => Promise<void>;
  onDisconnectEmployeeLan?: (employeeId: string) => Promise<void>;
  onUpdateEmployeeLanStatus?: (employeeId: string, status: EmployeeActivityStatus) => Promise<void>;
  // Deprecated device props preserved for compatibility
  onEnrollDevice?: any;
  onDeviceLifecycleAction?: any;
}

export const EmployeeManagementView: React.FC<EmployeeManagementViewProps> = ({
  db,
  lanInfo,
  onCreateEmployee,
  onUpdateEmployee,
  onCreateDepartment,
  onCreateTeam,
  onConnectEmployeeLan,
  onDisconnectEmployeeLan,
  onUpdateEmployeeLanStatus,
}) => {
  const [activeTab, setActiveTab] = useState<'lan_connections' | 'employees' | 'org_units' | 'lan_guide'>('lan_connections');

  // Quick LAN Connect state
  const [selectedConnectEmpId, setSelectedConnectEmpId] = useState<string>(db.employees[0]?.id || '');
  const [connectingLan, setConnectingLan] = useState(false);
  const [copiedLanUrl, setCopiedLanUrl] = useState(false);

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
  const [empUsername, setEmpUsername] = useState('');
  const [empPassword, setEmpPassword] = useState('123456');
  const [empCode, setEmpCode] = useState('');
  const [empDeptId, setEmpDeptId] = useState(db.departments[0]?.id || '');
  const [empTeamId, setEmpTeamId] = useState('');
  const [empDesignation, setEmpDesignation] = useState('Accountant & Financial Auditor');
  const [creatingEmp, setCreatingEmp] = useState(false);
  const [empSuccessMsg, setEmpSuccessMsg] = useState<string | null>(null);
  const [showPasswords, setShowPasswords] = useState<Record<string, boolean>>({});

  const lanUrl = lanInfo?.lanUrl || `http://127.0.0.1:3000`;
  const primaryIp = lanInfo?.lanIp || '127.0.0.1';

  const handleCopyLanUrl = () => {
    navigator.clipboard.writeText(lanUrl);
    setCopiedLanUrl(true);
    setTimeout(() => setCopiedLanUrl(false), 2500);
  };

  const handleQuickConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedConnectEmpId) return;
    setConnectingLan(true);
    try {
      if (onConnectEmployeeLan) {
        await onConnectEmployeeLan(selectedConnectEmpId);
      } else {
        await fetch('/api/employee/lan-connect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ employeeId: selectedConnectEmpId }),
        });
      }
    } finally {
      setConnectingLan(false);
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
    if (!empName.trim() || !empEmail.trim()) return;
    setCreatingEmp(true);
    setEmpSuccessMsg(null);
    try {
      await onCreateEmployee({
        name: empName.trim(),
        email: empEmail.trim(),
        username: empUsername.trim() || empName.trim().toLowerCase().replace(/\s+/g, '.'),
        password: empPassword.trim() || '123456',
        employeeCode: empCode.trim() || undefined,
        teamId: empTeamId || undefined,
        designation: empDesignation.trim() || 'Staff',
        employmentStatus: 'Active',
      });
      setEmpSuccessMsg(`Employee "${empName.trim()}" successfully added to roster!`);
      setEmpName('');
      setEmpEmail('');
      setEmpUsername('');
      setEmpPassword('123456');
      setEmpCode('');
      setEmpDesignation('');
      setEmpTeamId('');
    } finally {
      setCreatingEmp(false);
    }
  };

  const activeLanSessions = lanInfo?.connectedLanEmployees || [];
  const activeEmployees = db.employees.filter((e) => e.employmentStatus === 'Active');

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Local LAN Workforce Network & Employee Hub
            </h2>
            <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-extrabold uppercase tracking-wider flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Direct LAN
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Connect administrators and employees directly over your office Wi-Fi / Ethernet LAN. No computer hardware enrollment, tokens, or cloud dependencies.
          </p>
        </div>

        {/* Tab Navigation */}
        <div className="flex flex-wrap items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-lg border border-slate-200 dark:border-slate-700">
          <button
            type="button"
            onClick={() => setActiveTab('lan_connections')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${activeTab === 'lan_connections'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
              }`}
          >
            <Network className="w-3.5 h-3.5 text-[#15437E] dark:text-blue-400" />
            Local LAN Connections ({activeLanSessions.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('employees')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${activeTab === 'employees'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
              }`}
          >
            <Users className="w-3.5 h-3.5 text-slate-500" />
            Employees ({db.employees.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('org_units')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${activeTab === 'org_units'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
              }`}
          >
            <Building2 className="w-3.5 h-3.5 text-slate-500" />
            Departments & Teams ({db.departments.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('lan_guide')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${activeTab === 'lan_guide'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
              }`}
          >
            <Radio className="w-3.5 h-3.5 text-amber-500" />
            LAN Setup Guide
          </button>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* TAB 1: LOCAL LAN CONNECTIONS */}
      {/* ===================================================================== */}
      {activeTab === 'lan_connections' && (
        <div className="space-y-6">
          {/* LAN Connection Hub Hero Card */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Host LAN Card */}
            <div className="lg:col-span-8 bg-gradient-to-r from-[#0F3466] to-[#15437E] rounded-2xl p-6 text-white shadow-sm relative overflow-hidden flex flex-col justify-between">
              <div className="relative z-10 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-mono uppercase tracking-wider text-[#FACC15] font-extrabold flex items-center gap-1.5">
                    <Radio className="w-3.5 h-3.5 animate-pulse" />
                    Office LAN Server Broadcasting
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 text-[10px] font-mono font-bold">
                    PORT {lanInfo?.port || 3000} · 0.0.0.0
                  </span>
                </div>

                <div>
                  <h3 className="text-xl font-extrabold tracking-tight">
                    Direct Employee Connection URL
                  </h3>
                  <p className="text-xs text-blue-100/90 mt-1 max-w-xl">
                    Share this URL with employees on this office Wi-Fi or Ethernet network. They can open it in any browser or desktop agent to connect their shift immediately.
                  </p>
                </div>

                {/* Big URL Pill with Copy */}
                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 border border-white/20 backdrop-blur-xs font-mono text-sm font-bold text-white">
                    <Wifi className="w-4 h-4 text-[#FACC15]" />
                    <span>{lanUrl}</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyLanUrl}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#FACC15] hover:bg-[#EAB308] text-[#0F294A] font-extrabold text-xs tracking-wide uppercase transition-colors cursor-pointer shadow-xs"
                  >
                    {copiedLanUrl ? <Check className="w-3.5 h-3.5 text-emerald-900" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedLanUrl ? 'Copied LAN Link!' : 'Copy LAN URL'}</span>
                  </button>
                </div>
              </div>

              {/* Host Metadata */}
              <div className="relative z-10 pt-5 mt-4 border-t border-white/15 flex flex-wrap items-center gap-6 text-[11px] text-blue-100/80 font-mono">
                <div>
                  <span className="text-slate-300">Host IP:</span>{' '}
                  <strong className="text-white">{primaryIp}</strong>
                </div>
                <div>
                  <span className="text-slate-300">Host Name:</span>{' '}
                  <strong className="text-white">{lanInfo?.hostName || 'OFFICE-HOST'}</strong>
                </div>
                <div>
                  <span className="text-slate-300">Active LAN Staff:</span>{' '}
                  <strong className="text-[#FACC15] font-bold">{activeLanSessions.length} Online</strong>
                </div>
              </div>
            </div>

            {/* Quick Connect / Simulation Card */}
            <div className="lg:col-span-4 bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col justify-between">
              <div>
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#15437E] dark:text-blue-400 mb-1">
                  Instant Employee Check-In
                </div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-2">
                  Connect Employee on LAN
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 mb-4 leading-relaxed">
                  Start or simulate an active LAN session for any staff member directly from the admin console.
                </p>

                <form onSubmit={handleQuickConnect} className="space-y-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Select Staff Member
                    </label>
                    <select
                      value={selectedConnectEmpId}
                      onChange={(e) => setSelectedConnectEmpId(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                    >
                      {activeEmployees.map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.name} ({e.employeeCode}) · {e.currentStatus}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="submit"
                    disabled={connectingLan}
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#15437E] hover:bg-[#0F3466] text-white font-bold text-xs uppercase tracking-wider shadow-xs transition-colors cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 text-[#FACC15]" />
                    <span>{connectingLan ? 'Connecting...' : 'Connect to LAN Shift'}</span>
                  </button>
                </form>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                Shift attendance and active work time begin immediately upon connecting.
              </div>
            </div>
          </div>

          {/* Connected Employees Table */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
            <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Active LAN Connected Workstations &amp; Employees ({activeLanSessions.length})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Employees currently synchronized through local office LAN connections
                </p>
              </div>
            </div>

            {activeLanSessions.length === 0 ? (
              <div className="p-12 text-center text-slate-500 dark:text-slate-400">
                <Network className="w-10 h-10 mx-auto text-slate-400 dark:text-slate-600 mb-3 opacity-60" />
                <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-1">
                  No Employees Connected on LAN Right Now
                </h4>
                <p className="text-xs max-w-md mx-auto mb-4">
                  Employees can connect by navigating to <code className="font-mono text-[#15437E] dark:text-blue-400 font-bold">{lanUrl}</code> on their device, or you can use the instant connect panel above.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 font-bold border-b border-slate-200 dark:border-slate-800 uppercase tracking-wider text-[10px]">
                    <tr>
                      <th className="py-3 px-4">Employee</th>
                      <th className="py-3 px-4">Department</th>
                      <th className="py-3 px-4">Local IP Address</th>
                      <th className="py-3 px-4">Connected At</th>
                      <th className="py-3 px-4">Live Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {activeLanSessions.map((s) => {
                      const emp = db.employees.find((e) => e.id === s.employeeId);
                      const actColor = getActivityStatusColor(s.currentStatus);

                      return (
                        <tr key={s.employeeId} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/50">
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2.5">
                              <div
                                className="w-8 h-8 rounded-full text-white font-extrabold text-xs flex items-center justify-center shrink-0"
                                style={{ backgroundColor: emp?.avatarColor || '#15437E' }}
                              >
                                {getInitials(s.employeeName)}
                              </div>
                              <div>
                                <div className="font-bold text-slate-900 dark:text-white">
                                  {s.employeeName}
                                </div>
                                <div className="font-mono text-[11px] text-slate-500">
                                  {s.employeeCode}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                            {s.departmentName}
                          </td>
                          <td className="py-3 px-4 font-mono font-bold text-blue-600 dark:text-blue-400">
                            <span className="inline-flex items-center gap-1">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                              {s.lanIp}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-mono text-slate-500">
                            {formatTime(s.connectedAt)}
                          </td>
                          <td className="py-3 px-4">
                            <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${actColor.bg} ${actColor.text}`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${actColor.dot}`} />
                              {s.currentStatus}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right space-x-2">
                            {onUpdateEmployeeLanStatus && (
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateEmployeeLanStatus(
                                    s.employeeId,
                                    s.currentStatus === 'On Break' ? 'Active' : 'On Break'
                                  )
                                }
                                title="Toggle Break"
                                className="px-2 py-1 rounded bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 text-[11px] font-semibold hover:bg-amber-100 cursor-pointer"
                              >
                                <Coffee className="w-3 h-3 inline mr-1" />
                                {s.currentStatus === 'On Break' ? 'Resume' : 'Break'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={async () => {
                                if (onDisconnectEmployeeLan) {
                                  await onDisconnectEmployeeLan(s.employeeId);
                                } else {
                                  await fetch('/api/employee/lan-disconnect', {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({ employeeId: s.employeeId }),
                                  });
                                }
                              }}
                              className="px-2.5 py-1 rounded bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-[11px] font-semibold hover:bg-rose-100 cursor-pointer"
                            >
                              <Power className="w-3 h-3 inline mr-1" />
                              Disconnect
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

      {/* ===================================================================== */}
      {/* TAB 2: EMPLOYEES & STAFF */}
      {/* ===================================================================== */}
      {activeTab === 'employees' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Form: Add Employee (NO computer/hardware fields) */}
          <div className="lg:col-span-4 bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-xs h-fit space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Add New Staff Member
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Create an employee profile. They can connect directly over the office LAN without device enrollment.
              </p>
            </div>

            {empSuccessMsg && (
              <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{empSuccessMsg}</span>
              </div>
            )}

            <form onSubmit={handleOnboardEmployeeSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Sudhish Kanthan"
                  value={empName}
                  onChange={(e) => setEmpName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Work or Google Email *
                </label>
                <input
                  type="email"
                  required
                  placeholder="e.g. employee@gmail.com or name@company.com"
                  value={empEmail}
                  onChange={(e) => setEmpEmail(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                />
                <span className="text-[10px] text-slate-400 mt-0.5 block">
                  Any email ID. User can sign in immediately via Google.
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Username (Login ID) *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. john.doe"
                    value={empUsername}
                    onChange={(e) => setEmpUsername(e.target.value.toLowerCase())}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white font-mono text-xs"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Employee Password *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. 123456"
                    value={empPassword}
                    onChange={(e) => setEmpPassword(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white font-mono text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Employee Code
                  </label>
                  <input
                    type="text"
                    placeholder="Auto: EMP-..."
                    value={empCode}
                    onChange={(e) => setEmpCode(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white uppercase font-mono"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Job Designation
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Tax Associate"
                    value={empDesignation}
                    onChange={(e) => setEmpDesignation(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={creatingEmp}
                className="w-full py-2.5 px-4 rounded-lg bg-[#FACC15] hover:bg-[#EAB308] text-[#0F294A] font-extrabold text-xs uppercase tracking-wider shadow-xs transition-colors cursor-pointer"
              >
                {creatingEmp ? 'Adding Employee...' : '+ Add Staff Member'}
              </button>
            </form>
          </div>

          {/* Right List: Employees List */}
          <div className="lg:col-span-8 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
            <div className="p-5 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Workforce Roster ({db.employees.length})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Staff registered on the self-hosted database
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 font-bold border-b border-slate-200 dark:border-slate-800 uppercase tracking-wider text-[10px]">
                  <tr>
                    <th className="py-3 px-4">Staff Member</th>
                    <th className="py-3 px-4">Login Credentials</th>
                    <th className="py-3 px-4">Designation</th>
                    <th className="py-3 px-4">Department</th>
                    <th className="py-3 px-4">LAN Connection</th>
                    <th className="py-3 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {db.employees.map((emp) => {
                    const dept = db.departments.find((d) => d.id === emp.departmentId);
                    const actColor = getActivityStatusColor(emp.currentStatus);

                    return (
                      <tr key={emp.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/50">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5">
                            <div
                              className="w-8 h-8 rounded-full text-white font-extrabold text-xs flex items-center justify-center shrink-0"
                              style={{ backgroundColor: emp.avatarColor || '#15437E' }}
                            >
                              {getInitials(emp.name)}
                            </div>
                            <div>
                              <div className="font-bold text-slate-900 dark:text-white">
                                {emp.name}
                              </div>
                              <div className="font-mono text-[11px] text-slate-500">
                                {emp.employeeCode} · {emp.email}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono text-[11px]">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">
                              {emp.username || emp.employeeCode.toLowerCase()}
                            </span>
                            <span className="text-slate-400">/</span>
                            <span className="text-slate-600 dark:text-slate-300 font-bold">
                              {showPasswords[emp.id] ? (emp.password || '123456') : '••••••'}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setShowPasswords((prev) => ({ ...prev, [emp.id]: !prev[emp.id] }))
                              }
                              className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                              title={showPasswords[emp.id] ? 'Hide password' : 'Show password'}
                            >
                              {showPasswords[emp.id] ? (
                                <EyeOff className="w-3.5 h-3.5" />
                              ) : (
                                <Eye className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                          {emp.designation}
                        </td>
                        <td className="py-3 px-4 text-slate-600 dark:text-slate-400">
                          {dept?.name || 'General'}
                        </td>
                        <td className="py-3 px-4 font-mono text-[11px]">
                          {emp.lanIp ? (
                            <span className="text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                              {emp.lanIp}
                            </span>
                          ) : emp.currentStatus !== 'Offline' ? (
                            <span className="text-blue-600 dark:text-blue-400 font-bold">
                              LAN Connected
                            </span>
                          ) : (
                            <span className="text-slate-400">Disconnected</span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${actColor.bg} ${actColor.text}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${actColor.dot}`} />
                            {emp.currentStatus}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: DEPARTMENTS & TEAMS */}
      {/* ===================================================================== */}
      {activeTab === 'org_units' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Department Creation */}
          <div className="lg:col-span-6 bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Add New Department
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Organize staff into business units and divisions
              </p>
            </div>

            <form onSubmit={handleCreateDeptSubmit} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Department Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Audit & Assurance"
                    value={deptName}
                    onChange={(e) => setDeptName(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Code *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. AUDIT"
                    value={deptCode}
                    onChange={(e) => setDeptCode(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white font-mono uppercase"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Department Manager
                </label>
                <input
                  type="text"
                  placeholder="Manager Full Name"
                  value={deptManager}
                  onChange={(e) => setDeptManager(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <button
                type="submit"
                className="py-2.5 px-4 rounded-lg bg-[#15437E] hover:bg-[#0F3466] text-white font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer"
              >
                + Create Department
              </button>
            </form>

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
              <h4 className="text-xs font-bold text-slate-900 dark:text-white mb-2">
                Existing Departments ({db.departments.length})
              </h4>
              <div className="space-y-2">
                {db.departments.map((d) => (
                  <div
                    key={d.id}
                    className="p-3 rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 flex items-center justify-between text-xs"
                  >
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white">{d.name}</div>
                      <div className="text-slate-500 font-mono text-[11px]">
                        Code: {d.code} · Manager: {d.managerName}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Team Creation */}
          <div className="lg:col-span-6 bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Add Sub-Team
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Subdivide departments into specialized project groups
              </p>
            </div>

            <form onSubmit={handleCreateTeamSubmit} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Team Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Tax Filing Squad"
                    value={teamName}
                    onChange={(e) => setTeamName(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Department *
                  </label>
                  <select
                    value={teamDeptId}
                    onChange={(e) => setTeamDeptId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                  >
                    {db.departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Team Lead
                </label>
                <input
                  type="text"
                  placeholder="Team Lead Name"
                  value={teamLead}
                  onChange={(e) => setTeamLead(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <button
                type="submit"
                className="py-2.5 px-4 rounded-lg bg-[#15437E] hover:bg-[#0F3466] text-white font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer"
              >
                + Create Team
              </button>
            </form>

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
              <h4 className="text-xs font-bold text-slate-900 dark:text-white mb-2">
                Existing Teams ({db.teams.length})
              </h4>
              <div className="space-y-2">
                {db.teams.length === 0 ? (
                  <div className="text-xs text-slate-400">No teams created yet.</div>
                ) : (
                  db.teams.map((t) => (
                    <div
                      key={t.id}
                      className="p-3 rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 flex items-center justify-between text-xs"
                    >
                      <div>
                        <div className="font-bold text-slate-900 dark:text-white">{t.name}</div>
                        <div className="text-slate-500 text-[11px]">Lead: {t.leadName}</div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 4: LAN SETUP GUIDE */}
      {/* ===================================================================== */}
      {activeTab === 'lan_guide' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-xs space-y-6">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Local LAN Direct Connection Guide
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              How employees and administrators communicate in your local office network without cloud services or computer hardware registration.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 space-y-3">
              <div className="w-8 h-8 rounded-lg bg-[#15437E] text-[#FACC15] font-extrabold flex items-center justify-center text-sm">
                1
              </div>
              <h4 className="text-xs font-extrabold text-slate-900 dark:text-white uppercase tracking-wider">
                Connect to Office Wi-Fi / LAN
              </h4>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Ensure employee workstations (laptops, PCs, or tablets) are connected to the same office local network, subnet, or Wi-Fi router as this administrator computer.
              </p>
            </div>

            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 space-y-3">
              <div className="w-8 h-8 rounded-lg bg-[#15437E] text-[#FACC15] font-extrabold flex items-center justify-center text-sm">
                2
              </div>
              <h4 className="text-xs font-extrabold text-slate-900 dark:text-white uppercase tracking-wider">
                Open Admin LAN URL in Browser
              </h4>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Employees navigate to <span className="font-mono font-bold text-[#15437E] dark:text-blue-400">{lanUrl}</span> on their web browser. No software installation, drivers, or administrative rights required.
              </p>
            </div>

            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 space-y-3">
              <div className="w-8 h-8 rounded-lg bg-[#15437E] text-[#FACC15] font-extrabold flex items-center justify-center text-sm">
                3
              </div>
              <h4 className="text-xs font-extrabold text-slate-900 dark:text-white uppercase tracking-wider">
                Select Name &amp; Start Shift
              </h4>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                The employee selects their name or enters their employee code and clicks &quot;Connect to LAN Shift&quot;. Real-time shift time, breaks, and attendance are streamed live to the dashboard.
              </p>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 flex items-start gap-3">
            <Radio className="w-5 h-5 text-[#15437E] dark:text-blue-400 shrink-0 mt-0.5" />
            <div className="text-xs text-[#15437E] dark:text-blue-300 leading-relaxed">
              <strong>Firewall &amp; Port 3000 Tip:</strong> If employees cannot open <code className="font-bold">{lanUrl}</code>, ensure Windows Defender Firewall on this computer allows inbound TCP port <strong>{lanInfo?.port || 3000}</strong> on Private Networks.
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
