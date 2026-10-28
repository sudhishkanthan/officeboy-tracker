import React, { useState } from 'react';
import {
  Building,
  Clock,
  Shield,
  FileSpreadsheet,
  Save,
  CheckCircle2,
  ScrollText,
  FileCode2,
  Lock,
  Database,
  Download,
  Upload,
  UserPlus,
  KeyRound,
  AlertCircle,
} from 'lucide-react';
import type { AdminRole, AdminUser, DatabaseState, Organization } from '../types';
import { formatDateTime } from '../utils/formatters';

interface SettingsViewProps {
  db: DatabaseState;
  currentAdmin: AdminUser | null;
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

export const SettingsView: React.FC<SettingsViewProps> = ({
  db,
  currentAdmin,
  onUpdateOrganization,
  onCreateAdminUser,
  onChangePassword,
  onDownloadBackup,
  onRestoreBackup,
}) => {
  const org = db.organization;
  const [activeTab, setActiveTab] = useState<
    'general' | 'monitoring' | 'admins_backup' | 'audit' | 'openapi'
  >('general');
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Organization & Schedule State
  const [name, setName] = useState(org.name);
  const [legalName, setLegalName] = useState(org.legalName);
  const [industry, setIndustry] = useState(org.industry);
  const [timezone, setTimezone] = useState(org.timezone);
  const [workStartTime, setWorkStartTime] = useState(org.workStartTime);
  const [workEndTime, setWorkEndTime] = useState(org.workEndTime);
  const [gracePeriodMinutes, setGracePeriodMinutes] = useState(org.gracePeriodMinutes);
  const [halfDayThresholdHours, setHalfDayThresholdHours] = useState(org.halfDayThresholdHours);
  const [idleThresholdMinutes, setIdleThresholdMinutes] = useState(
    Math.round((org.idleThresholdSeconds || 300) / 60)
  );

  // Governance, Retention & Export State
  const [requireMonitoringConsent, setRequireMonitoringConsent] = useState(
    org.requireMonitoringConsent
  );
  const [monitoringNoticeText, setMonitoringNoticeText] = useState(org.monitoringNoticeText);
  const [dataRetentionDays, setDataRetentionDays] = useState(org.dataRetentionDays);
  const [csvDelimiter, setCsvDelimiter] = useState(org.csvDelimiter || ',');
  const [csvPreventFormulaInjection, setCsvPreventFormulaInjection] = useState(
    org.csvPreventFormulaInjection
  );
  const [sessionTimeoutMinutes, setSessionTimeoutMinutes] = useState(
    org.sessionTimeoutMinutes || 480
  );

  // New Admin Form
  const [newAdminUsername, setNewAdminUsername] = useState('');
  const [newAdminName, setNewAdminName] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminPassword, setNewAdminPassword] = useState('');
  const [newAdminRole, setNewAdminRole] = useState<AdminRole>('HR_MANAGER');

  // Password Change Form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const notifySuccess = (msg: string) => {
    setErrorBanner(null);
    setSavedBanner(msg);
    setTimeout(() => setSavedBanner(null), 3500);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await onUpdateOrganization({
        name: name.trim(),
        legalName: legalName.trim(),
        industry: industry.trim(),
        timezone,
        workStartTime,
        workEndTime,
        gracePeriodMinutes: Number(gracePeriodMinutes) || 15,
        halfDayThresholdHours: Number(halfDayThresholdHours) || 4,
        idleThresholdSeconds: Math.max(60, (Number(idleThresholdMinutes) || 5) * 60),
        requireMonitoringConsent,
        monitoringNoticeText: monitoringNoticeText.trim(),
        dataRetentionDays: Number(dataRetentionDays) || 365,
        csvDelimiter,
        csvPreventFormulaInjection,
        sessionTimeoutMinutes: Number(sessionTimeoutMinutes) || 480,
      });
      notifySuccess('Organization configuration saved and logged to the immutable audit trail.');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to save configuration.');
    }
  };

  const handleCreateAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await onCreateAdminUser({
        username: newAdminUsername.trim(),
        name: newAdminName.trim(),
        email: newAdminEmail.trim() || `${newAdminUsername.trim()}@localhost`,
        password: newAdminPassword,
        role: newAdminRole,
      });
      setNewAdminUsername('');
      setNewAdminName('');
      setNewAdminEmail('');
      setNewAdminPassword('');
      notifySuccess('New self-hosted administrator account created with scrypt password hash.');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to create administrator.');
    }
  };

  const handleChangePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await onChangePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      notifySuccess('Administrator password updated and hashed securely.');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to update password.');
    }
  };

  const handleRestoreFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<DatabaseState>;
      await onRestoreBackup(parsed);
      notifySuccess('Self-hosted database snapshot restored and verified.');
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Invalid JSON database backup file.'
      );
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Self-Hosted Configuration, Admin Accounts, PostgreSQL Backup &amp; Audit Logs
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            All employee telemetry, credentials, and backups remain 100% under organization control with zero Google or Firebase dependencies
          </p>
        </div>

        <div className="flex flex-wrap items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-lg border border-slate-200 dark:border-slate-700">
          <button
            onClick={() => setActiveTab('general')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'general'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Building className="w-3.5 h-3.5" />
            Schedules &amp; Rules
          </button>
          <button
            onClick={() => setActiveTab('monitoring')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'monitoring'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            Privacy &amp; CSV Security
          </button>
          <button
            onClick={() => setActiveTab('admins_backup')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'admins_backup'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Database className="w-3.5 h-3.5" />
            Admins &amp; DB Backup
          </button>
          <button
            onClick={() => setActiveTab('audit')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'audit'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <ScrollText className="w-3.5 h-3.5" />
            Audit Logs ({db.auditLogs.length})
          </button>
          <button
            onClick={() => setActiveTab('openapi')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'openapi'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <FileCode2 className="w-3.5 h-3.5" />
            OpenAPI 3.0 Spec
          </button>
        </div>
      </div>

      {savedBanner && (
        <div className="flex items-center gap-2 p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{savedBanner}</span>
        </div>
      )}

      {errorBanner && (
        <div className="flex items-center gap-2 p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-800 dark:text-rose-200">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{errorBanner}</span>
        </div>
      )}

      {(activeTab === 'general' || activeTab === 'monitoring') && (
        <form onSubmit={handleSave} className="space-y-6">
          {activeTab === 'general' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Organization Profile */}
              <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
                <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                  <Building className="w-4 h-4 text-blue-600" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Organization Profile
                  </h3>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Organization Display Name
                    </label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Registered Legal Entity Name
                    </label>
                    <input
                      type="text"
                      value={legalName}
                      onChange={(e) => setLegalName(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Industry Sector
                      </label>
                      <input
                        type="text"
                        value={industry}
                        onChange={(e) => setIndustry(e.target.value)}
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Default Timezone
                      </label>
                      <select
                        value={timezone}
                        onChange={(e) => setTimezone(e.target.value)}
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                      >
                        <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                        <option value="America/New_York">America/New_York (EST)</option>
                        <option value="Europe/London">Europe/London (GMT)</option>
                        <option value="Asia/Singapore">Asia/Singapore (SGT)</option>
                      </select>
                    </div>
                  </div>
                </div>
              </div>

              {/* Work Schedule, Attendance & Idle Rules */}
              <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
                <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                  <Clock className="w-4 h-4 text-blue-600" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Work Schedules, Attendance &amp; Idle Threshold
                  </h3>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Standard Shift Start
                    </label>
                    <input
                      type="time"
                      value={workStartTime}
                      onChange={(e) => setWorkStartTime(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Standard Shift End
                    </label>
                    <input
                      type="time"
                      value={workEndTime}
                      onChange={(e) => setWorkEndTime(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Late Arrival Grace Period (Minutes)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={120}
                      value={gracePeriodMinutes}
                      onChange={(e) => setGracePeriodMinutes(Number(e.target.value))}
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Half-Day Minimum Tracked Hours
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min={1}
                      max={8}
                      value={halfDayThresholdHours}
                      onChange={(e) => setHalfDayThresholdHours(Number(e.target.value))}
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div className="pt-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Desktop Agent Idle Detection Threshold (Minutes — Default: 5m)
                  </label>
                  <div className="flex items-center gap-3">
                    <input
                      type="number"
                      min={1}
                      max={60}
                      value={idleThresholdMinutes}
                      onChange={(e) => setIdleThresholdMinutes(Number(e.target.value))}
                      className="w-28 px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                    <span className="text-xs text-slate-500">
                      ({idleThresholdMinutes * 60} seconds without keyboard/mouse metadata events triggers Idle state)
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'monitoring' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Transparent Monitoring Governance */}
              <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
                <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                  <Shield className="w-4 h-4 text-blue-600" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Transparent Monitoring &amp; Privacy Policy
                  </h3>
                </div>

                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={requireMonitoringConsent}
                    onChange={(e) => setRequireMonitoringConsent(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">
                      Display Desktop Tray Banner During Live Screen Monitoring
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Office Boy Tracker strictly prohibits covert surveillance or keystroke content logging.
                    </div>
                  </div>
                </label>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Workstation Notification Banner Text
                  </label>
                  <textarea
                    rows={3}
                    value={monitoringNoticeText}
                    onChange={(e) => setMonitoringNoticeText(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Telemetry Retention Period (Days)
                    </label>
                    <input
                      type="number"
                      min={30}
                      max={1825}
                      value={dataRetentionDays}
                      onChange={(e) => setDataRetentionDays(Number(e.target.value))}
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Admin Session Timeout (Minutes)
                    </label>
                    <input
                      type="number"
                      min={15}
                      max={1440}
                      value={sessionTimeoutMinutes}
                      onChange={(e) => setSessionTimeoutMinutes(Number(e.target.value))}
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              </div>

              {/* CSV Export Security */}
              <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
                <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                  <FileSpreadsheet className="w-4 h-4 text-blue-600" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    CSV Export Preferences &amp; Formula Injection Protection
                  </h3>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Default CSV Field Delimiter
                  </label>
                  <select
                    value={csvDelimiter}
                    onChange={(e) => setCsvDelimiter(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    <option value=",">Comma (,) — Standard Excel / LibreOffice Calc</option>
                    <option value=";">Semicolon (;) — European Accounting Locale</option>
                  </select>
                </div>

                <label className="flex items-start gap-2.5 cursor-pointer p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                  <input
                    type="checkbox"
                    checked={csvPreventFormulaInjection}
                    onChange={(e) => setCsvPreventFormulaInjection(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">
                      Sanitize Leading Formula Characters (=, +, -, @, Tab, CR)
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Protects accounting managers from OWASP CSV Macro / Formula Injection when opening exported reports in Microsoft Excel.
                    </div>
                  </div>
                </label>
              </div>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white shadow-xs transition-colors cursor-pointer"
            >
              <Save className="w-4 h-4" />
              Save Configuration Changes
            </button>
          </div>
        </form>
      )}

      {/* TAB 3: SELF-HOSTED ADMIN ACCOUNTS & POSTGRESQL BACKUP / RESTORE */}
      {activeTab === 'admins_backup' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Self-Hosted PostgreSQL Backup & Restore */}
          <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-5">
            <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
              <Database className="w-4 h-4 text-blue-600" />
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Self-Hosted PostgreSQL Data Ownership, Backup &amp; Restore
                </h3>
                <p className="text-xs text-slate-500">
                  Export SQL dumps or restore full relational snapshots without third-party cloud lock-in
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => onDownloadBackup('sql')}
                className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-900 dark:text-white transition-colors cursor-pointer"
              >
                <Download className="w-4 h-4 text-blue-600" />
                Export PostgreSQL Dump (.sql)
              </button>

              <button
                type="button"
                onClick={() => onDownloadBackup('json')}
                className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-900 dark:text-white transition-colors cursor-pointer"
              >
                <Download className="w-4 h-4 text-emerald-600" />
                Export Relational Snapshot (.json)
              </button>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900 dark:text-white">
                  Restore Relational Database Snapshot (.json)
                </span>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  Select Backup File
                  <input
                    type="file"
                    accept=".json,application/json"
                    onChange={handleRestoreFileChange}
                    className="hidden"
                  />
                </label>
              </div>
              <p className="text-[11px] text-slate-500">
                CLI PostgreSQL Backup &amp; Restore commands for self-hosted production servers:
              </p>
              <pre className="p-2.5 rounded bg-slate-950 text-slate-200 font-mono text-[10px] overflow-x-auto">
{`# Backup local PostgreSQL database
pg_dump -h 127.0.0.1 -U postgres -d office_boy_tracker -F c -f obt_backup.dump

# Restore local PostgreSQL database
pg_restore -h 127.0.0.1 -U postgres -d office_boy_tracker --clean obt_backup.dump`}
              </pre>
            </div>
          </div>

          {/* Dedicated Administrator Username/Password Management */}
          <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-5">
            <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
              <KeyRound className="w-4 h-4 text-blue-600" />
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Self-Hosted Administrator Accounts (scrypt Hashed)
                </h3>
                <p className="text-xs text-slate-500">
                  Manage local username/password administrators — no Google or third-party login required
                </p>
              </div>
            </div>

            {/* Change Current Admin Password */}
            <form onSubmit={handleChangePasswordSubmit} className="space-y-2.5 p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
              <div className="text-xs font-bold text-slate-900 dark:text-white">
                Change Password for {currentAdmin?.username || 'admin'}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Current Password"
                  className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New Password (min 8 chars)"
                  className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold cursor-pointer"
              >
                Update Password Hash
              </button>
            </form>

            {/* Create Additional Administrator */}
            {currentAdmin?.role === 'SUPER_ADMIN' && (
              <form onSubmit={handleCreateAdminSubmit} className="space-y-2.5 p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
                <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <UserPlus className="w-3.5 h-3.5 text-blue-600" />
                  Create Additional Administrator Account
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    required
                    value={newAdminUsername}
                    onChange={(e) => setNewAdminUsername(e.target.value)}
                    placeholder="Username (e.g., audit_admin)"
                    className="px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                  <input
                    type="text"
                    required
                    value={newAdminName}
                    onChange={(e) => setNewAdminName(e.target.value)}
                    placeholder="Full Name"
                    className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newAdminPassword}
                    onChange={(e) => setNewAdminPassword(e.target.value)}
                    placeholder="Password (min 8 chars)"
                    className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                  <select
                    value={newAdminRole}
                    onChange={(e) => setNewAdminRole(e.target.value as AdminRole)}
                    className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    <option value="SUPER_ADMIN">SUPER_ADMIN</option>
                    <option value="HR_MANAGER">HR_MANAGER</option>
                    <option value="TEAM_LEAD">TEAM_LEAD</option>
                    <option value="AUDITOR">AUDITOR</option>
                  </select>
                </div>
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Create Administrator
                </button>
              </form>
            )}

            <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
              {db.adminUsers.map((u) => (
                <div key={u.id} className="py-2.5 flex items-center justify-between">
                  <div>
                    <span className="font-bold text-slate-900 dark:text-white">{u.name}</span>
                    <span className="ml-2 font-mono text-slate-500">@{u.username}</span>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[10px]">
                    {u.role}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: IMMUTABLE AUDIT LOGS */}
      {activeTab === 'audit' && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-blue-600" />
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Immutable Administrator &amp; Security Audit Trail
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Every login, timesheet correction, attendance override, device lifecycle action, and database backup is permanently logged
                </p>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-slate-400 bg-slate-50/50 dark:bg-slate-800/40">
                  <th className="py-3 px-4">Timestamp</th>
                  <th className="py-3 px-4">Actor</th>
                  <th className="py-3 px-4">Action</th>
                  <th className="py-3 px-4">Entity</th>
                  <th className="py-3 px-4">Audit Details</th>
                  <th className="py-3 px-4 text-right">IP Address</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                {db.auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50">
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                      {formatDateTime(log.timestamp)}
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white">
                      {log.adminName}
                    </td>
                    <td className="py-3 px-4">
                      <span className="px-2 py-0.5 text-[10px] font-mono font-semibold rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                        {log.action}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-500">
                      {log.targetEntity}
                    </td>
                    <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                      {log.details}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-[11px] text-slate-400">
                      {log.ipAddress}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: OPENAPI 3.0 SPECIFICATION */}
      {activeTab === 'openapi' && (
        <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                OpenAPI 3.0.3 Specification — Self-Hosted Admin &amp; Direct Windows C#/.NET Agent Contract
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Served live at <code className="font-mono text-blue-600 dark:text-blue-400">GET /api/docs/openapi.json</code>
              </p>
            </div>
            <a
              href="/api/docs/openapi.json"
              target="_blank"
              rel="noreferrer"
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200"
            >
              View Raw JSON
            </a>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
              <div className="font-bold text-slate-900 dark:text-white mb-2">
                Self-Hosted Admin REST Endpoints
              </div>
              <ul className="space-y-1.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                <li>POST /api/auth/login — Username &amp; password authentication</li>
                <li>POST /api/auth/change-password — Update scrypt password hash</li>
                <li>POST /api/admins — Create additional administrator account</li>
                <li>POST /api/devices — Register Windows computer &amp; issue secret</li>
                <li>POST /api/devices/:id/lifecycle — Approve / Activate / Deactivate / Revoke</li>
                <li>GET /api/database/backup — Export PostgreSQL .sql or .json backup</li>
                <li>POST /api/database/restore — Restore database snapshot</li>
              </ul>
            </div>
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
              <div className="font-bold text-slate-900 dark:text-white mb-2">
                Direct Windows C#/.NET Agent Protocol (HTTPS + WSS)
              </div>
              <ul className="space-y-1.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                <li>POST /api/agent/enroll — Enroll computer with one-time token</li>
                <li>POST /api/agent/heartbeat — Authenticated 30s status &amp; app pulse</li>
                <li>POST /api/agent/screen-frame — Encrypted frame during active session</li>
                <li>WSS Handshake — auth: &#123; clientType: &apos;windows_agent&apos;, deviceId, deviceSecret &#125;</li>
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
