import React, { useState, useMemo } from 'react';
import {
  Activity,
  Clock,
  Coffee,
  Keyboard,
  MousePointer,
  Shield,
  Sliders,
  Plus,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from 'recharts';
import type { DatabaseState, ProductivityClassification } from '../types';
import {
  formatDuration,
  formatDurationHMS,
  getProductivityColor,
} from '../utils/formatters';

interface ProductivityAnalysisViewProps {
  db: DatabaseState;
  onUpdateIdleThreshold: (seconds: number) => Promise<void>;
  onUpdateCategoryProductivity: (
    categoryId: string,
    productivity: ProductivityClassification
  ) => Promise<void>;
  onAddCategoryRule: (payload: {
    applicationName: string;
    executableName: string;
    categoryName: string;
    productivity: ProductivityClassification;
  }) => Promise<void>;
}

export const ProductivityAnalysisView: React.FC<ProductivityAnalysisViewProps> = ({
  db,
  onUpdateIdleThreshold,
  onUpdateCategoryProductivity,
  onAddCategoryRule,
}) => {
  const [selectedEmpId, setSelectedEmpId] = useState<string>('ALL');
  const [idleMinutesInput, setIdleMinutesInput] = useState<number>(
    Math.round((db.organization.idleThresholdSeconds || 300) / 60)
  );
  const [newAppName, setNewAppName] = useState('');
  const [newExeName, setNewExeName] = useState('');
  const [newCatName, setNewCatName] = useState('Accounting & Audit');
  const [newProd, setNewProd] = useState<ProductivityClassification>('Productive');

  const filteredSessions = useMemo(() => {
    return selectedEmpId === 'ALL'
      ? db.workSessions
      : db.workSessions.filter((w) => w.employeeId === selectedEmpId);
  }, [db.workSessions, selectedEmpId]);

  const filteredAppUsages = useMemo(() => {
    return selectedEmpId === 'ALL'
      ? db.applicationUsages
      : db.applicationUsages.filter((u) => u.employeeId === selectedEmpId);
  }, [db.applicationUsages, selectedEmpId]);

  const totalActiveSec = filteredSessions.reduce((s, w) => s + w.activeSeconds, 0);
  const totalIdleSec = filteredSessions.reduce((s, w) => s + w.idleSeconds, 0);
  const totalBreakSec = filteredSessions.reduce((s, w) => s + w.breakSeconds, 0);
  const totalOfflineSec = filteredSessions.reduce((s, w) => s + w.offlineSeconds, 0);
  const totalTrackedSec = totalActiveSec + totalIdleSec;

  const totalKeyboardEvents = filteredSessions.reduce(
    (s, w) => s + w.keyboardEventsCount,
    0
  );
  const totalMouseEvents = filteredSessions.reduce((s, w) => s + w.mouseEventsCount, 0);

  const productiveAppSec = filteredAppUsages
    .filter((u) => u.productivity === 'Productive')
    .reduce((s, u) => s + u.durationSeconds, 0);
  const neutralAppSec = filteredAppUsages
    .filter((u) => u.productivity === 'Neutral')
    .reduce((s, u) => s + u.durationSeconds, 0);
  const nonproductiveAppSec = filteredAppUsages
    .filter((u) => u.productivity === 'Nonproductive')
    .reduce((s, u) => s + u.durationSeconds, 0);

  // Employee comparison chart data
  const employeeComparisonChart = useMemo(() => {
    return db.employees.map((emp) => {
      const sessions = db.workSessions.filter((w) => w.employeeId === emp.id);
      const actH = Number(
        (sessions.reduce((s, w) => s + w.activeSeconds, 0) / 3600).toFixed(2)
      );
      const idlH = Number(
        (sessions.reduce((s, w) => s + w.idleSeconds, 0) / 3600).toFixed(2)
      );
      const brkH = Number(
        (sessions.reduce((s, w) => s + w.breakSeconds, 0) / 3600).toFixed(2)
      );
      return {
        employee: emp.name.split(' ')[0],
        Active: actH,
        Idle: idlH,
        Break: brkH,
      };
    });
  }, [db.employees, db.workSessions]);

  const handleSaveIdleThreshold = async (e: React.FormEvent) => {
    e.preventDefault();
    const secs = Math.max(60, Math.round(Number(idleMinutesInput) || 5) * 60);
    await onUpdateIdleThreshold(secs);
  };

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAppName.trim() || !newExeName.trim()) return;
    await onAddCategoryRule({
      applicationName: newAppName.trim(),
      executableName: newExeName.trim(),
      categoryName: newCatName.trim(),
      productivity: newProd,
    });
    setNewAppName('');
    setNewExeName('');
  };

  return (
    <div className="space-y-6">
      {/* Top Privacy & Threshold Governance Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
            <Shield className="w-4 h-4 text-emerald-600" />
            <span>Metadata-Only Activity Analytics (Zero Keystroke or Clipboard Capture)</span>
          </div>
          <p className="text-xs text-slate-500">
            Calculates idle time strictly from the last input activity timestamp. Distinguishes Active, Idle, Break, and Offline durations without collecting typed passwords, private messages, or clipboard contents.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={selectedEmpId}
            onChange={(e) => setSelectedEmpId(e.target.value)}
            className="px-3 py-2 text-xs font-semibold bg-slate-100 dark:bg-slate-800 rounded-lg text-slate-900 dark:text-white"
          >
            <option value="ALL">All Employees (Organization Total)</option>
            {db.employees.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name} ({e.employeeCode})
              </option>
            ))}
          </select>

          <form onSubmit={handleSaveIdleThreshold} className="flex items-center gap-2 text-xs">
            <span className="text-slate-500 font-medium">Idle Threshold (mins):</span>
            <input
              type="number"
              min={1}
              max={60}
              value={idleMinutesInput}
              onChange={(e) => setIdleMinutesInput(Number(e.target.value))}
              className="w-16 px-2 py-1.5 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-semibold cursor-pointer"
            >
              Update
            </button>
          </form>
        </div>
      </div>

      {/* 6 Core Metric Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500">Active Time</div>
          <div className="text-lg font-bold font-mono text-emerald-600 mt-1 tabular-nums">
            {formatDurationHMS(totalActiveSec)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Verified input</div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500">Idle Time</div>
          <div className="text-lg font-bold font-mono text-amber-600 mt-1 tabular-nums">
            {formatDurationHMS(totalIdleSec)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            &gt;{Math.round(db.organization.idleThresholdSeconds / 60)}m no input
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500">Break Time</div>
          <div className="text-lg font-bold font-mono text-sky-600 mt-1 tabular-nums">
            {formatDurationHMS(totalBreakSec)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Excluded from tracked</div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500">Total Tracked Time</div>
          <div className="text-lg font-bold font-mono text-slate-900 dark:text-white mt-1 tabular-nums">
            {formatDurationHMS(totalTrackedSec)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Active + Idle</div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500">Keyboard Activity</div>
          <div className="text-lg font-bold font-mono text-slate-900 dark:text-white mt-1 tabular-nums">
            {totalKeyboardEvents.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Event count only</div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500">Mouse Activity</div>
          <div className="text-lg font-bold font-mono text-slate-900 dark:text-white mt-1 tabular-nums">
            {totalMouseEvents.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Motion/click count</div>
        </div>
      </div>

      {/* Charts Row: Active vs Idle vs Break Comparison + Application Category Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-1">
            Employee Active, Idle & Break Duration Comparison (Hours)
          </h3>
          <p className="text-xs text-slate-500 mb-4">
            Separates active input hours from idle intervals and employee rest breaks
          </p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={employeeComparisonChart}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="employee" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="Active" name="Active (h)" fill="#10B981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Idle" name="Idle (h)" fill="#F59E0B" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Break" name="Break (h)" fill="#38BDF8" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-1">
              Application Productivity Breakdown
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              Time spent in Productive, Neutral, and Nonproductive software categories
            </p>

            <div className="space-y-4 mt-6">
              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-semibold text-emerald-700">Productive Applications</span>
                  <span className="font-mono font-bold">{formatDuration(productiveAppSec)}</span>
                </div>
                <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-600 rounded-full"
                    style={{
                      width: `${
                        productiveAppSec + neutralAppSec + nonproductiveAppSec > 0
                          ? Math.round(
                              (productiveAppSec /
                                (productiveAppSec + neutralAppSec + nonproductiveAppSec)) *
                                100
                            )
                          : 0
                      }%`,
                    }}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-semibold text-slate-600">Neutral Applications</span>
                  <span className="font-mono font-bold">{formatDuration(neutralAppSec)}</span>
                </div>
                <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-slate-500 rounded-full"
                    style={{
                      width: `${
                        productiveAppSec + neutralAppSec + nonproductiveAppSec > 0
                          ? Math.round(
                              (neutralAppSec /
                                (productiveAppSec + neutralAppSec + nonproductiveAppSec)) *
                                100
                            )
                          : 0
                      }%`,
                    }}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-semibold text-rose-700">Nonproductive Applications</span>
                  <span className="font-mono font-bold">{formatDuration(nonproductiveAppSec)}</span>
                </div>
                <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-rose-600 rounded-full"
                    style={{
                      width: `${
                        productiveAppSec + neutralAppSec + nonproductiveAppSec > 0
                          ? Math.round(
                              (nonproductiveAppSec /
                                (productiveAppSec + neutralAppSec + nonproductiveAppSec)) *
                                100
                            )
                          : 0
                      }%`,
                    }}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500">
            Offline duration recorded in selected sessions:{' '}
            <strong className="font-mono">{formatDuration(totalOfflineSec)}</strong>
          </div>
        </div>
      </div>

      {/* Application Productivity Classification Rules Manager */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Configure Application Productivity Categories
          </h3>
          <p className="text-xs text-slate-500">
            Define how Windows executables (`tally.exe`, `excel.exe`, `chrome.exe`) are scored in productivity calculations
          </p>
        </div>

        <form
          onSubmit={handleCreateRule}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 bg-slate-50 dark:bg-slate-800/50 p-3.5 rounded-xl text-xs"
        >
          <input
            type="text"
            required
            value={newAppName}
            onChange={(e) => setNewAppName(e.target.value)}
            placeholder="Application Name (e.g., QuickBooks)"
            className="px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
          />
          <input
            type="text"
            required
            value={newExeName}
            onChange={(e) => setNewExeName(e.target.value)}
            placeholder="Executable (e.g., qbw32.exe)"
            className="px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
          />
          <input
            type="text"
            value={newCatName}
            onChange={(e) => setNewCatName(e.target.value)}
            placeholder="Category (e.g., Accounting)"
            className="px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
          />
          <select
            value={newProd}
            onChange={(e) => setNewProd(e.target.value as ProductivityClassification)}
            className="px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
          >
            <option value="Productive">Productive</option>
            <option value="Neutral">Neutral</option>
            <option value="Nonproductive">Nonproductive</option>
          </select>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add Classification Rule
          </button>
        </form>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500">
                <th className="py-2.5 px-3">Application Name</th>
                <th className="py-2.5 px-3">Windows Executable</th>
                <th className="py-2.5 px-3">Category</th>
                <th className="py-2.5 px-3">Classification</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {db.applicationCategories.map((cat) => (
                <tr key={cat.id}>
                  <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-white">
                    {cat.applicationName}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-slate-600 dark:text-slate-400">
                    {cat.executableName}
                  </td>
                  <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                    {cat.categoryName}
                  </td>
                  <td className="py-2.5 px-3">
                    <select
                      value={cat.productivity}
                      onChange={(e) =>
                        onUpdateCategoryProductivity(
                          cat.id,
                          e.target.value as ProductivityClassification
                        )
                      }
                      className={`bg-transparent focus:outline-none cursor-pointer ${getProductivityColor(
                        cat.productivity
                      )}`}
                    >
                      <option value="Productive">Productive</option>
                      <option value="Neutral">Neutral</option>
                      <option value="Nonproductive">Nonproductive</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
