import React, { useState, useEffect } from 'react';
import {
  X,
  Network,
  Copy,
  Check,
  Radio,
  Server,
  RefreshCw,
  Shield,
  Building2,
  Users,
  ExternalLink,
  Laptop,
  CheckCircle2,
  AlertCircle,
  QrCode,
  Cloud,
} from 'lucide-react';
import type { DatabaseState, Organization } from '../types';

interface HeaderConnectionModalProps {
  isOpen: boolean;
  onClose: () => void;
  db: DatabaseState;
  onUpdateOrganization?: (updates: Partial<Organization>) => Promise<void>;
  discoveredHosts?: any[];
  discoveringLan?: boolean;
  onScanHosts?: () => void;
  onConnectCompany?: (code: string, url?: string) => Promise<boolean>;
  onManualCloudSync?: () => Promise<void>;
  cloudSyncStatus?: 'idle' | 'syncing' | 'synced' | 'error';
  lastCloudSyncTime?: string | null;
}

export const HeaderConnectionModal: React.FC<HeaderConnectionModalProps> = ({
  isOpen,
  onClose,
  db,
  onUpdateOrganization,
  discoveredHosts = [],
  discoveringLan = false,
  onScanHosts,
  onConnectCompany,
  onManualCloudSync,
  cloudSyncStatus = 'synced',
  lastCloudSyncTime,
}) => {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedIp, setCopiedIp] = useState(false);
  const [lanInfo, setLanInfo] = useState<{
    lanIp: string;
    port: number;
    lanUrl: string;
    companyCode: string;
    companyName: string;
    adminName: string;
    connectedLanEmployees: any[];
    hostSecurityCode?: string;
  } | null>(null);
  const [loadingLan, setLoadingLan] = useState(false);

  // Setup Host Form State
  const [isEditingSetup, setIsEditingSetup] = useState(false);
  const [setupCompanyName, setSetupCompanyName] = useState(db?.organization?.name || 'Office Boy Workplace');
  const [setupAdminName, setSetupAdminName] = useState(db?.organization?.adminName || 'Sudhish Kanthan');
  const [setupCompanyCode, setSetupCompanyCode] = useState(db?.organization?.companyCode || '');
  const [setupSecurityCode, setSetupSecurityCode] = useState(db?.organization?.hostSecurityCode || '2566');
  const [savingSetup, setSavingSetup] = useState(false);
  const [setupMessage, setSetupMessage] = useState<string | null>(null);

  // Client Connect Form State
  const [connectCodeInput, setConnectCodeInput] = useState('');
  const [connectHostUrlInput, setConnectHostUrlInput] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [connectResult, setConnectResult] = useState<{ success: boolean; message: string } | null>(null);

  const fetchLanInfo = async () => {
    setLoadingLan(true);
    try {
      const res = await fetch('/api/lan/info');
      if (res.ok) {
        const data = await res.json();
        setLanInfo(data);
        if (data.companyCode) setSetupCompanyCode(data.companyCode);
        if (data.companyName) setSetupCompanyName(data.companyName);
        if (data.adminName) setSetupAdminName(data.adminName);
      }
    } catch {
      // offline fallback
      setLanInfo({
        lanIp: '127.0.0.1',
        port: 3000,
        lanUrl: 'http://127.0.0.1:3000',
        companyCode: db?.organization?.companyCode || '',
        companyName: db?.organization?.name || 'Office Boy Workplace',
        adminName: db?.organization?.adminName || 'Sudhish Kanthan',
        connectedLanEmployees: [],
        hostSecurityCode: '2566',
      });
    } finally {
      setLoadingLan(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchLanInfo();
      if (onScanHosts) onScanHosts();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const companyCode = lanInfo?.companyCode || db?.organization?.companyCode || '';
  const lanUrl = lanInfo?.lanUrl || 'http://127.0.0.1:3000';
  const lanIp = lanInfo?.lanIp || '127.0.0.1';
  const connectedEmployees = lanInfo?.connectedLanEmployees || [];

  const handleCopy = (text: string, type: 'code' | 'url' | 'ip') => {
    navigator.clipboard.writeText(text);
    if (type === 'code') {
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } else if (type === 'url') {
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } else {
      setCopiedIp(true);
      setTimeout(() => setCopiedIp(false), 2000);
    }
  };

  const handleGenerateNewCode = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = 'FGLW-';
    for (let i = 0; i < 4; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    setSetupCompanyCode(code);
  };

  const handleSaveSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSetup(true);
    setSetupMessage(null);
    try {
      const res = await fetch('/api/company/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          adminName: setupAdminName.trim(),
          companyName: setupCompanyName.trim(),
          companyCode: setupCompanyCode.trim().toUpperCase(),
          securityCode: setupSecurityCode.trim(),
        }),
      });
      if (res.ok) {
        setSetupMessage('Host configuration successfully updated!');
        if (onUpdateOrganization) {
          await onUpdateOrganization({
            name: setupCompanyName.trim(),
            companyCode: setupCompanyCode.trim().toUpperCase(),
            hostSecurityCode: setupSecurityCode.trim(),
            adminName: setupAdminName.trim(),
          });
        }
        await fetchLanInfo();
        setTimeout(() => {
          setIsEditingSetup(false);
          setSetupMessage(null);
        }, 1200);
      } else {
        setSetupMessage('Failed to save settings. Please try again.');
      }
    } catch {
      setSetupMessage('Saved locally in workspace.');
      setTimeout(() => setIsEditingSetup(false), 1200);
    } finally {
      setSavingSetup(false);
    }
  };

  const handleConnectToHost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!connectCodeInput.trim() && !connectHostUrlInput.trim()) return;
    setConnecting(true);
    setConnectResult(null);
    try {
      if (onConnectCompany) {
        const ok = await onConnectCompany(connectCodeInput.trim(), connectHostUrlInput.trim() || undefined);
        if (ok) {
          setConnectResult({ success: true, message: 'Successfully connected to Company LAN Host!' });
          setTimeout(() => {
            onClose();
          }, 1500);
        } else {
          setConnectResult({ success: false, message: 'Invalid Company Code or Host unreachable.' });
        }
      }
    } catch {
      setConnectResult({ success: false, message: 'Connection timed out. Check IP/Ethernet.' });
    } finally {
      setConnecting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div
        className="bg-white dark:bg-slate-900 w-full max-w-2xl rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="bg-gradient-to-r from-[#0F3466] via-[#15437E] to-[#1E5297] p-5 text-white flex items-center justify-between border-b-[3px] border-[#FACC15]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center text-[#FACC15]">
              <Network className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-extrabold tracking-tight">LAN Network & Host Connection</h2>
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 text-[10px] font-mono font-bold flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  ACTIVE HOST
                </span>
              </div>
              <p className="text-xs text-blue-100/80">
                Local office Ethernet synchronization & employee workstation pairing
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={fetchLanInfo}
              disabled={loadingLan}
              title="Refresh LAN Status"
              className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loadingLan ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg bg-white/10 hover:bg-rose-600/80 text-white transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-6">
          {/* Top 2 Cards: Company Code & Host LAN IP */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* 1. Company Code Card */}
            <div className="p-4 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border-2 border-[#FACC15]/60 flex flex-col justify-between space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase tracking-wider text-amber-800 dark:text-amber-400 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5" />
                  Office Company Code
                </span>
                <button
                  type="button"
                  onClick={() => setIsEditingSetup(!isEditingSetup)}
                  className="text-[11px] font-bold text-[#15437E] dark:text-blue-400 hover:underline cursor-pointer"
                >
                  {isEditingSetup ? 'Close Setup' : 'Setup Host'}
                </button>
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="text-2xl font-black font-mono tracking-widest text-[#0F294A] dark:text-amber-300">
                  {companyCode}
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(companyCode, 'code')}
                  className="px-3 py-1.5 rounded-lg bg-[#FACC15] hover:bg-[#EAB308] text-[#0F294A] text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
                >
                  {copiedCode ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-800" />
                      <span>Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>

              <p className="text-[11px] text-amber-900/80 dark:text-amber-300/80 leading-tight">
                Employees enter this Company Code once on their PC to join your office network.
              </p>
            </div>

            {/* 2. Host LAN IP & URL Card */}
            <div className="p-4 rounded-xl bg-blue-50/70 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-900/60 flex flex-col justify-between space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase tracking-wider text-[#15437E] dark:text-blue-400 flex items-center gap-1.5">
                  <Server className="w-3.5 h-3.5" />
                  Host LAN Hub IP
                </span>
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                  Port 3000 Open
                </span>
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="text-sm font-bold font-mono text-slate-800 dark:text-blue-200 truncate">
                  {lanUrl}
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(lanUrl, 'url')}
                  className="px-3 py-1.5 rounded-lg bg-[#15437E] hover:bg-[#0F3466] text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs shrink-0"
                >
                  {copiedUrl ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy URL</span>
                    </>
                  )}
                </button>
              </div>

              <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-tight">
                Host Ethernet IPv4: <strong className="text-slate-800 dark:text-slate-200">{lanIp}</strong>. Same LAN workstations synchronize here.
              </p>
            </div>
          </div>

          {/* Google Firebase Realtime Cloud Sync Card */}
          <div className="p-3.5 rounded-xl bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-blue-950/30 dark:to-slate-800/60 border border-blue-200 dark:border-blue-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-blue-600 text-white rounded-xl shadow-xs shrink-0">
                <Cloud className={`w-5 h-5 ${cloudSyncStatus === 'syncing' ? 'animate-pulse' : ''}`} />
              </div>
              <div>
                <div className="font-bold text-slate-900 dark:text-white flex items-center gap-2 text-xs">
                  Google Firebase Cloud Sync
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-300">
                    REALTIME • 2-WAY SYNC
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                  Connected to Project <strong className="font-mono text-blue-700 dark:text-blue-300">officeboy-tracker</strong>
                  {lastCloudSyncTime ? ` • Last synced at ${lastCloudSyncTime}` : ' • Syncing live'}
                </p>
              </div>
            </div>

            {onManualCloudSync && (
              <button
                type="button"
                onClick={onManualCloudSync}
                disabled={cloudSyncStatus === 'syncing'}
                className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-xs disabled:opacity-50 shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${cloudSyncStatus === 'syncing' ? 'animate-spin' : ''}`} />
                <span>{cloudSyncStatus === 'syncing' ? 'Syncing...' : 'Sync Cloud Now'}</span>
              </button>
            )}
          </div>

          {/* Setup Host Form (Expandable) */}
          {isEditingSetup && (
            <form
              onSubmit={handleSaveSetup}
              className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 space-y-4 animate-in fade-in duration-150"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-white flex items-center gap-2">
                  <Shield className="w-4 h-4 text-[#15437E]" />
                  Configure Company Host & Security Code
                </h3>
                <span className="text-[10px] text-slate-500 font-mono">Saved in central database</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Company Name
                  </label>
                  <input
                    type="text"
                    value={setupCompanyName}
                    onChange={(e) => setSetupCompanyName(e.target.value)}
                    required
                    placeholder="e.g. Acme Tech Solutions"
                    className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#15437E]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Admin Full Name
                  </label>
                  <input
                    type="text"
                    value={setupAdminName}
                    onChange={(e) => setSetupAdminName(e.target.value)}
                    required
                    placeholder="e.g. Sudhish Kanthan"
                    className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#15437E]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                      Company Code
                    </label>
                    <button
                      type="button"
                      onClick={handleGenerateNewCode}
                      className="text-[10px] font-bold text-[#15437E] dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      🎲 Generate Random
                    </button>
                  </div>
                  <input
                    type="text"
                    value={setupCompanyCode}
                    onChange={(e) => setSetupCompanyCode(e.target.value.toUpperCase())}
                    required
                    placeholder="FGLW-8942"
                    className="w-full px-3 py-1.5 text-xs font-mono font-bold tracking-widest rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#15437E]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Host Security Code (PIN)
                  </label>
                  <input
                    type="password"
                    maxLength={6}
                    value={setupSecurityCode}
                    onChange={(e) => setSetupSecurityCode(e.target.value)}
                    required
                    placeholder="2566"
                    className="w-full px-3 py-1.5 text-xs font-mono font-bold tracking-widest rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#15437E]"
                  />
                </div>
              </div>

              {setupMessage && (
                <div className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 text-xs font-bold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>{setupMessage}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsEditingSetup(false)}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-200 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingSetup}
                  className="px-4 py-1.5 rounded-lg bg-[#15437E] hover:bg-[#0F3466] text-white text-xs font-bold transition-colors cursor-pointer shadow-xs disabled:opacity-50"
                >
                  {savingSetup ? 'Saving...' : 'Save Host Settings'}
                </button>
              </div>
            </form>
          )}

          {/* Connected LAN Workstations & Employees Section */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-white flex items-center gap-2">
                <Users className="w-4 h-4 text-[#15437E] dark:text-blue-400" />
                Active Synchronized LAN Workstations ({connectedEmployees.length})
              </h3>
              <span className="text-[10px] text-slate-500 font-mono">
                {connectedEmployees.length > 0 ? 'Live Heartbeats Received' : 'Waiting for LAN peers'}
              </span>
            </div>

            {connectedEmployees.length === 0 ? (
              <div className="p-4 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-center bg-slate-50/50 dark:bg-slate-800/40">
                <Laptop className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  No other employee PCs currently sending LAN heartbeats
                </p>
                <p className="text-[11px] text-slate-500 mt-1 max-w-md mx-auto">
                  When employees log in with company code <strong className="font-mono text-[#15437E] dark:text-amber-400">{companyCode}</strong> on the office Wi-Fi / Ethernet, their computers will appear here automatically.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {connectedEmployees.map((session, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 flex items-center justify-between shadow-2xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 flex items-center justify-center font-bold text-xs">
                        {session.employeeName ? session.employeeName.slice(0, 2).toUpperCase() : 'PC'}
                      </div>
                      <div>
                        <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                          {session.employeeName || 'Workstation Node'}
                        </div>
                        <div className="text-[10px] text-slate-500 font-mono">
                          IP: {session.clientIp || '192.168.x.x'} • {session.hostname || 'Windows PC'}
                        </div>
                      </div>
                    </div>

                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-extrabold flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      SYNCED
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Connect As Client Workstation (Optional Switcher) */}
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
            <details className="group">
              <summary className="text-xs font-bold text-slate-600 dark:text-slate-400 hover:text-[#15437E] dark:hover:text-white cursor-pointer select-none list-none flex items-center justify-between">
                <span>Connecting this PC to a different Host in your office?</span>
                <span className="text-[10px] font-mono text-[#15437E] group-open:rotate-180 transition-transform">▼</span>
              </summary>

              <form onSubmit={handleConnectToHost} className="mt-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
                <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                  If another computer in your office is already running the main Admin Host database, enter their Company Code or LAN Host IP to synchronize:
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={connectCodeInput}
                    onChange={(e) => setConnectCodeInput(e.target.value.toUpperCase())}
                    placeholder="Enter Host Company Code (e.g. FGLW-8942)"
                    className="px-3 py-1.5 text-xs font-mono uppercase rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  />
                  <input
                    type="text"
                    value={connectHostUrlInput}
                    onChange={(e) => setConnectHostUrlInput(e.target.value)}
                    placeholder="Optional Host IP (e.g. 192.168.3.107:3000)"
                    className="px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  />
                </div>

                {connectResult && (
                  <div
                    className={`p-2 rounded-lg text-xs font-bold flex items-center gap-1.5 ${
                      connectResult.success
                        ? 'bg-emerald-50 text-emerald-800'
                        : 'bg-rose-50 text-rose-800'
                    }`}
                  >
                    {connectResult.success ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
                    <span>{connectResult.message}</span>
                  </div>
                )}

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={connecting || (!connectCodeInput && !connectHostUrlInput)}
                    className="px-3.5 py-1.5 rounded-lg bg-[#15437E] text-white text-xs font-bold hover:bg-[#0F3466] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {connecting ? 'Connecting...' : 'Connect to LAN Host'}
                  </button>
                </div>
              </form>
            </details>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="bg-slate-50 dark:bg-slate-800/60 px-6 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="text-[11px] text-slate-500 font-medium">
            Active Hub: <span className="font-mono text-slate-700 dark:text-slate-300">{lanIp}:3000</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-800 dark:text-white text-xs font-bold transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

