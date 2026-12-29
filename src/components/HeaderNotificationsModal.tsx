import React, { useState, useMemo } from 'react';
import {
  Bell,
  CheckCircle2,
  AlertTriangle,
  Info,
  Clock,
  Shield,
  Radio,
  UserCheck,
  Check,
  Trash2,
  X,
  ExternalLink,
} from 'lucide-react';
import type { DatabaseState } from '../types';
import { formatRelativeSync } from '../utils/formatters';
import { APP_LOGO_DATA_URL } from '../assets/appLogo';

interface HeaderNotificationsModalProps {
  isOpen: boolean;
  onClose: () => void;
  db: DatabaseState;
  onNavigate: (section: 'dashboard' | 'attendance' | 'timesheets' | 'team' | 'settings') => void;
}

export const HeaderNotificationsModal: React.FC<HeaderNotificationsModalProps> = ({
  isOpen,
  onClose,
  db,
  onNavigate,
}) => {
  const [filterTab, setFilterTab] = useState<'ALL' | 'ALERTS' | 'STAFF'>('ALL');
  const [clearedIds, setClearedIds] = useState<Set<string>>(new Set());

  // Build live notifications from auditLogs and staff events
  const allNotifications = useMemo(() => {
    const list: {
      id: string;
      title: string;
      description: string;
      timestamp: string;
      type: 'alert' | 'staff' | 'system';
      targetSection: 'dashboard' | 'attendance' | 'timesheets' | 'team' | 'settings';
    }[] = [];

    // 1. Audit Logs (System & Security Alerts)
    (db?.auditLogs || []).slice(0, 15).forEach((log) => {
      const isSecurityOrAlert =
        (log.action || '').includes('CORRECT') ||
        (log.action || '').includes('DEACTIVATE') ||
        (log.action || '').includes('SECURITY') ||
        (log.action || '').includes('DEVICE');

      list.push({
        id: log.id || Math.random().toString(),
        title: (log.action || 'System Event').replace(/_/g, ' '),
        description: log.details || '',
        timestamp: log.timestamp || new Date().toISOString(),
        type: isSecurityOrAlert ? 'alert' : 'system',
        targetSection: log.targetEntity === 'Timesheet' ? 'timesheets' : 'settings',
      });
    });

    // 2. Active Employee Shift Notices
    (db?.employees || []).forEach((emp) => {
      if (emp.currentStatus === 'Active' && emp.lanConnectedAt) {
        list.push({
          id: `shift_${emp.id}_${emp.lanConnectedAt}`,
          title: `${emp.name} Active on Shift`,
          description: `${emp.designation || 'Staff'} connected over LAN (${emp.lanIp || 'Workstation'})`,
          timestamp: emp.lanConnectedAt,
          type: 'staff',
          targetSection: 'team',
        });
      }
    });

    // Sort newest first
    return list
      .filter((n) => !clearedIds.has(n.id))
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }, [db?.auditLogs, db?.employees, clearedIds]);

  const filtered = useMemo(() => {
    if (filterTab === 'ALERTS') return allNotifications.filter((n) => n.type === 'alert');
    if (filterTab === 'STAFF') return allNotifications.filter((n) => n.type === 'staff');
    return allNotifications;
  }, [allNotifications, filterTab]);

  const handleClearAll = () => {
    const newCleared = new Set(clearedIds);
    allNotifications.forEach((n) => newCleared.add(n.id));
    setClearedIds(newCleared);
  };

  // All hooks above — safe to early return now
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in duration-150 select-none">
      <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="bg-gradient-to-r from-[#0F3466] via-[#15437E] to-[#1E5297] p-5 text-white flex items-center justify-between border-b-[3px] border-[#FACC15] shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 flex items-center justify-center shrink-0 overflow-hidden relative">
              <img src={APP_LOGO_DATA_URL} alt="Office Boy Tracker" className="w-full h-full object-contain" />
            </div>
            <div>
              <div className="text-[10px] font-extrabold uppercase tracking-widest text-[#FACC15]">
                NOTIFICATIONS &amp; ALERTS
              </div>
              <h2 className="text-base font-extrabold text-white flex items-center gap-2">
                <span>System Activity Feed</span>
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-white/15 text-white font-mono">
                  {filtered.length}
                </span>
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Filter Tabs & Clear Action */}
        <div className="p-3 bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setFilterTab('ALL')}
              className={`px-3 py-1 rounded-lg font-bold transition-colors cursor-pointer ${filterTab === 'ALL'
                  ? 'bg-[#15437E] text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
            >
              All ({allNotifications.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterTab('ALERTS')}
              className={`px-3 py-1 rounded-lg font-bold transition-colors cursor-pointer ${filterTab === 'ALERTS'
                  ? 'bg-rose-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
            >
              Alerts
            </button>
            <button
              type="button"
              onClick={() => setFilterTab('STAFF')}
              className={`px-3 py-1 rounded-lg font-bold transition-colors cursor-pointer ${filterTab === 'STAFF'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
            >
              Staff Activity
            </button>
          </div>

          {filtered.length > 0 && (
            <button
              type="button"
              onClick={handleClearAll}
              title="Clear all displayed notifications"
              className="text-[11px] text-slate-500 hover:text-rose-600 flex items-center gap-1 font-semibold cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          )}
        </div>

        {/* Notification Items List */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 p-2">
          {filtered.length === 0 ? (
            <div className="py-12 text-center text-slate-400 space-y-2">
              <CheckCircle2 className="w-8 h-8 mx-auto text-emerald-500/70" />
              <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
                All caught up! No active notifications.
              </p>
              <p className="text-[11px] text-slate-400">
                System and workforce audit events will show up here automatically.
              </p>
            </div>
          ) : (
            filtered.map((item) => (
              <div
                key={item.id}
                onClick={() => onNavigate(item.targetSection)}
                className="p-3.5 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer flex items-start justify-between gap-3 group"
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${item.type === 'alert'
                        ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                        : item.type === 'staff'
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : 'bg-blue-100 text-[#15437E] dark:bg-blue-950/60 dark:text-blue-300'
                      }`}
                  >
                    {item.type === 'alert' ? (
                      <AlertTriangle className="w-4 h-4" />
                    ) : item.type === 'staff' ? (
                      <UserCheck className="w-4 h-4" />
                    ) : (
                      <Info className="w-4 h-4" />
                    )}
                  </div>

                  <div className="space-y-0.5">
                    <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <span>{item.title}</span>
                      <span className="text-[10px] text-slate-400 font-mono font-normal">
                        {formatRelativeSync(item.timestamp)}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                      {item.description}
                    </p>
                  </div>
                </div>

                <ExternalLink className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#15437E] transition-colors shrink-0 mt-1" />
              </div>
            ))
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-3 bg-slate-50 dark:bg-slate-800/40 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
          <span>Click any notice to view details in relevant section</span>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1 bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-white rounded-lg font-bold hover:bg-slate-300 cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
