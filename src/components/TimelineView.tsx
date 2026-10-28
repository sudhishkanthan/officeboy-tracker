import React, { useState, useMemo } from 'react';
import {
  Clock,
  Activity,
  Monitor,
  Coffee,
  Power,
  AppWindow,
  Shield,
  Filter,
} from 'lucide-react';
import type { DatabaseState, TimelineEventType } from '../types';
import { formatTime, formatDuration, getInitials } from '../utils/formatters';

interface TimelineViewProps {
  db: DatabaseState;
}

const EVENT_LABELS: Record<TimelineEventType, { label: string; color: string }> = {
  AGENT_STARTED: { label: 'Agent Started', color: 'text-slate-700 dark:text-slate-300' },
  SESSION_STARTED: { label: 'Work Session Started', color: 'text-emerald-700 dark:text-emerald-400' },
  ACTIVE_STARTED: { label: 'Active Period Started', color: 'text-emerald-700 dark:text-emerald-400' },
  IDLE_STARTED: { label: 'Idle Period Started', color: 'text-amber-700 dark:text-amber-400' },
  BREAK_STARTED: { label: 'Break Started', color: 'text-sky-700 dark:text-sky-400' },
  BREAK_ENDED: { label: 'Break Ended', color: 'text-emerald-700 dark:text-emerald-400' },
  APP_SWITCHED: { label: 'Application Switched', color: 'text-indigo-700 dark:text-indigo-400' },
  APP_INTERVAL_ENDED: { label: 'App Usage Interval Ended', color: 'text-slate-600 dark:text-slate-400' },
  SCREEN_MONITOR_STARTED: { label: 'Screen Monitoring Started', color: 'text-purple-700 dark:text-purple-400' },
  SCREEN_MONITOR_ENDED: { label: 'Screen Monitoring Ended', color: 'text-slate-600 dark:text-slate-400' },
  AGENT_DISCONNECTED: { label: 'Agent Disconnected', color: 'text-rose-700 dark:text-rose-400' },
  AGENT_RECONNECTED: { label: 'Agent Reconnected', color: 'text-emerald-700 dark:text-emerald-400' },
  SESSION_ENDED: { label: 'Work Session Ended', color: 'text-slate-700 dark:text-slate-300' },
};

export const TimelineView: React.FC<TimelineViewProps> = ({ db }) => {
  const [selectedEmpId, setSelectedEmpId] = useState<string>('ALL');
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [selectedEventType, setSelectedEventType] = useState<string>('ALL');
  const [selectedApp, setSelectedApp] = useState<string>('ALL');

  const distinctApps = useMemo(() => {
    const s = new Set<string>();
    db.activityEvents.forEach((ev) => {
      if (ev.applicationName) s.add(ev.applicationName);
    });
    return Array.from(s);
  }, [db.activityEvents]);

  const filteredEvents = useMemo(() => {
    return db.activityEvents.filter((ev) => {
      if (selectedEmpId !== 'ALL' && ev.employeeId !== selectedEmpId) return false;
      if (selectedDate && ev.date !== selectedDate) return false;
      if (selectedEventType !== 'ALL' && ev.eventType !== selectedEventType) return false;
      if (selectedApp !== 'ALL' && ev.applicationName !== selectedApp) return false;
      return true;
    });
  }, [db.activityEvents, selectedEmpId, selectedDate, selectedEventType, selectedApp]);

  return (
    <div className="space-y-5">
      {/* Header & Filter Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Chronological Employee Activity Timeline ({filteredEvents.length})
            </h2>
            <p className="text-xs text-slate-500">
              Audit-grade sequence of agent startups, session transitions, foreground application switches, and breaks (zero keystroke or content capture)
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
          <select
            value={selectedEmpId}
            onChange={(e) => setSelectedEmpId(e.target.value)}
            className="px-3 py-2 text-xs bg-slate-100 dark:bg-slate-800 rounded-lg text-slate-900 dark:text-white"
          >
            <option value="ALL">All Employees</option>
            {db.employees.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name} ({e.employeeCode})
              </option>
            ))}
          </select>

          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="px-3 py-2 text-xs font-mono bg-slate-100 dark:bg-slate-800 rounded-lg text-slate-900 dark:text-white"
          />

          <select
            value={selectedEventType}
            onChange={(e) => setSelectedEventType(e.target.value)}
            className="px-3 py-2 text-xs bg-slate-100 dark:bg-slate-800 rounded-lg text-slate-900 dark:text-white"
          >
            <option value="ALL">All Event Types</option>
            {Object.entries(EVENT_LABELS).map(([key, meta]) => (
              <option key={key} value={key}>
                {meta.label}
              </option>
            ))}
          </select>

          <select
            value={selectedApp}
            onChange={(e) => setSelectedApp(e.target.value)}
            className="px-3 py-2 text-xs bg-slate-100 dark:bg-slate-800 rounded-lg text-slate-900 dark:text-white"
          >
            <option value="ALL">All Applications</option>
            {distinctApps.map((app) => (
              <option key={app} value={app}>
                {app}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Chronological Timeline Stream */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        {filteredEvents.length === 0 ? (
          <div className="text-center py-12 text-xs text-slate-500">
            No timeline events match the selected filters.
          </div>
        ) : (
          <div className="relative pl-6 border-l border-slate-200 dark:border-slate-800 space-y-6">
            {filteredEvents.map((ev) => {
              const emp = db.employees.find((e) => e.id === ev.employeeId);
              const meta = EVENT_LABELS[ev.eventType] || {
                label: ev.eventType,
                color: 'text-slate-700',
              };
              return (
                <div key={ev.id} className="relative group">
                  <div className="absolute -left-[29px] top-1 w-2.5 h-2.5 rounded-full bg-slate-900 dark:bg-white ring-4 ring-white dark:ring-slate-900" />
                  <div className="flex flex-wrap items-start justify-between gap-2 bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 rounded-xl p-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-slate-900 dark:text-white">
                          {formatTime(ev.timestamp)}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className={`font-bold ${meta.color}`}>{meta.label}</span>
                        <span className="text-slate-400">·</span>
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          {emp ? `${emp.name} (${emp.employeeCode})` : ev.employeeId}
                        </span>
                        {ev.isDemoRecord && (
                          <span className="text-[10px] font-mono text-amber-600">[DEMO]</span>
                        )}
                      </div>

                      <p className="text-xs text-slate-700 dark:text-slate-300">
                        {ev.description}
                      </p>

                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 pt-1">
                        <span>Date: {ev.date}</span>
                        {ev.applicationName && (
                          <>
                            <span>·</span>
                            <span>
                              App: <strong>{ev.applicationName}</strong> ({ev.executableName})
                            </span>
                          </>
                        )}
                        {ev.durationSeconds > 0 && (
                          <>
                            <span>·</span>
                            <span className="font-mono">
                              Duration: <strong>{formatDuration(ev.durationSeconds)}</strong>
                            </span>
                          </>
                        )}
                        {(ev.keyboardEventsCount > 0 || ev.mouseEventsCount > 0) && (
                          <>
                            <span>·</span>
                            <span className="font-mono">
                              Input Events: {ev.keyboardEventsCount} key / {ev.mouseEventsCount} mouse
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
