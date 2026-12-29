import React, { useState } from 'react';
import {
  Network,
  Settings,
  Users,
  Building,
  Building2,
  Shield,
  Radio,
  HardDrive,
  Copy,
  Check,
  Server,
  Wifi,
  ExternalLink,
  Plus,
} from 'lucide-react';
import type {
  AdminRole,
  AdminUser,
  DatabaseState,
  EmploymentStatus,
  EmployeeActivityStatus,
  LanConnectionInfo,
  Organization,
} from '../types';
import { EmployeeManagementView } from './EmployeeManagementView';
import { SettingsView } from './SettingsView';

interface LanSettingsViewProps {
  db: DatabaseState;
  lanInfo?: LanConnectionInfo | null;
  currentAdmin: AdminUser | null;
  onCreateEmployee: (payload: {
    name: string;
    email: string;
    employeeCode?: string;
    departmentId?: string;
    teamId?: string;
    designation: string;
    employmentStatus: EmploymentStatus;
  }) => Promise<any>;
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
  onConnectEmployeeLan?: (employeeId: string) => Promise<void>;
  onDisconnectEmployeeLan?: (employeeId: string) => Promise<void>;
  onUpdateEmployeeLanStatus?: (employeeId: string, status: EmployeeActivityStatus) => Promise<void>;
  onUpdateOrganization: (updates: Partial<Organization>) => Promise<void>;
  onCreateAdminUser: (payload: {
    username: string;
    name: string;
    email: string;
    password: string;
    role: AdminRole;
  }) => Promise<void>;
  onChangePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  onDownloadBackup: (format: 'sql' | 'json') => Promise<void>;
  onRestoreBackup: (snapshot: Partial<DatabaseState>) => Promise<void>;
}

export const LanSettingsView: React.FC<LanSettingsViewProps> = ({
  db,
  lanInfo,
  currentAdmin,
  onCreateEmployee,
  onUpdateEmployee,
  onCreateDepartment,
  onCreateTeam,
  onConnectEmployeeLan,
  onDisconnectEmployeeLan,
  onUpdateEmployeeLanStatus,
  onUpdateOrganization,
  onCreateAdminUser,
  onChangePassword,
  onDownloadBackup,
  onRestoreBackup,
}) => {
  const [activeTab, setActiveTab] = useState<'lan' | 'settings'>('lan');
  const [copied, setCopied] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const handleCopyLan = (url: string) => {
    navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-6">
      {/* Top Combined LAN & Settings Header with Tab Switcher */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#15437E]/10 text-[#15437E] dark:text-blue-300 flex items-center justify-center font-bold">
            <Network className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <span>Local Network & System Settings</span>
              <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-950/60 text-[#15437E] dark:text-blue-300 font-extrabold">
                Local Host & LAN
              </span>
            </h1>
            <p className="text-xs text-slate-500">
              Manage local LAN discovery, employee access devices, and organizational security.
            </p>
          </div>
        </div>

        {/* View Mode Toggle: LAN vs Settings */}
        <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700 select-none">
          <button
            type="button"
            onClick={() => setActiveTab('lan')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'lan'
                ? 'bg-white dark:bg-slate-900 text-[#15437E] dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Network className="w-3.5 h-3.5 text-blue-500" />
            LAN & Employees
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'settings'
                ? 'bg-white dark:bg-slate-900 text-[#15437E] dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Settings className="w-3.5 h-3.5 text-slate-500" />
            System Settings
          </button>
        </div>
      </div>

      {/* Company Code & Host Network Card */}
      <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-50 to-orange-50 dark:from-slate-900 dark:to-slate-800/90 border border-amber-300/80 dark:border-amber-800/60 flex flex-wrap items-center justify-between gap-4 text-xs shadow-xs">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0 font-bold">
            <Building2 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <span>{db.organization.name}</span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300 font-extrabold uppercase">
                Host Server
              </span>
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-2 mt-0.5">
              <span>Company Connection Code:</span>
              <span className="font-mono font-bold text-amber-800 dark:text-amber-300 text-xs tracking-wider">
                {db.organization.companyCode || 'NOT CONFIGURED'}
              </span>
              <span>· Host Security PIN:</span>
              <span className="font-mono font-bold text-slate-700 dark:text-slate-300">
                {db.organization.hostSecurityCode || '2566'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (db.organization.companyCode) {
                navigator.clipboard.writeText(db.organization.companyCode);
                setCopiedCode(true);
                setTimeout(() => setCopiedCode(false), 2000);
              }
            }}
            className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
          >
            {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedCode ? 'Copied Code!' : 'Copy Company Code'}</span>
          </button>
        </div>
      </div>

      {/* LAN Quick Status Bar */}
      <div className="p-4 rounded-2xl bg-linear-to-r from-blue-50 to-indigo-50 dark:from-slate-900 dark:to-slate-800/80 border border-blue-200/70 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#15437E] text-white flex items-center justify-center shrink-0">
            <Radio className="w-4 h-4 animate-pulse text-[#FACC15]" />
          </div>
          <div className="min-w-0">
            <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <span>Local Network Endpoint:</span>
              <span className="font-mono text-blue-700 dark:text-blue-300 truncate">
                {lanInfo?.lanUrl || 'http://127.0.0.1:3000'}
              </span>
            </div>
            <div className="text-[11px] text-slate-500 truncate">
              Active LAN Sessions: <span className="font-bold text-emerald-600">{lanInfo?.connectedLanEmployees?.length || 0}</span> · Total Registered Staff: <span className="font-bold">{db.employees.length}</span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => handleCopyLan(lanInfo?.lanUrl || 'http://127.0.0.1:3000')}
          className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-blue-200 dark:border-slate-600 font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1 hover:bg-blue-50 cursor-pointer shadow-xs shrink-0"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5 text-slate-500" />}
          <span>{copied ? 'Copied URL' : 'Copy Endpoint URL'}</span>
        </button>
      </div>

      {/* Tab 1: LAN & Employee Management */}
      {activeTab === 'lan' && (
        <EmployeeManagementView
          db={db}
          lanInfo={lanInfo}
          onCreateEmployee={onCreateEmployee}
          onUpdateEmployee={onUpdateEmployee}
          onCreateDepartment={onCreateDepartment}
          onCreateTeam={onCreateTeam}
          onConnectEmployeeLan={onConnectEmployeeLan}
          onDisconnectEmployeeLan={onDisconnectEmployeeLan}
          onUpdateEmployeeLanStatus={onUpdateEmployeeLanStatus}
        />
      )}

      {/* Tab 2: System Settings, Organization & Security */}
      {activeTab === 'settings' && (
        <SettingsView
          db={db}
          currentAdmin={currentAdmin}
          onUpdateOrganization={onUpdateOrganization}
          onCreateAdminUser={onCreateAdminUser}
          onChangePassword={onChangePassword}
          onDownloadBackup={onDownloadBackup}
          onRestoreBackup={onRestoreBackup}
        />
      )}
    </div>
  );
};
