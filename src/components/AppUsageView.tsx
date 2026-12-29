import { businessDate, shiftDate } from '../utils/business-time';
import React, { useState, useMemo } from 'react';
import {
  Download,
  Search,
  Filter,
  CheckCircle2,
  Clock,
  Laptop,
  Layers,
  Sparkles,
  MousePointerClick,
  Keyboard,
  TrendingUp,
  AlertCircle,
  HelpCircle,
  ChevronRight,
  AppWindow,
  Calendar,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Cell,
} from 'recharts';
import type { DatabaseState, ProductivityClassification } from '../types';
import {
  formatDurationHMS,
  formatDuration,
  formatTimeShort,
  getProductivityColor,
  exportSafeCsv,
} from '../utils/formatters';

interface AppUsageViewProps {
  db: DatabaseState;
}

export const AppUsageView: React.FC<AppUsageViewProps> = ({ db }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [empFilter, setEmpFilter] = useState<string>('ALL');
  const [teamFilter, setTeamFilter] = useState<string>('ALL');
  const [productivityTab, setProductivityTab] = useState<'ALL' | ProductivityClassification>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [viewMode, setViewMode] = useState<'categorized' | 'detailed'>('categorized');

  // Date Filtering State
  const todayStr = businessDate(Date.now(), db?.organization);
  const [dateFilterMode, setDateFilterMode] = useState<
    'ALL' | 'TODAY' | 'YESTERDAY' | 'LAST_7_DAYS' | 'THIS_MONTH' | 'CUSTOM'
  >('ALL');
  const [customStartDate, setCustomStartDate] = useState(todayStr);
  const [customEndDate, setCustomEndDate] = useState(todayStr);

  // Filter application usages based on employee, team, and date
  const filteredUsages = useMemo(() => {
    return db.applicationUsages.filter((u) => {
      if (empFilter !== 'ALL' && u.employeeId !== empFilter) return false;
      if (teamFilter !== 'ALL') {
        const emp = db.employees.find((e) => e.id === u.employeeId);
        if (!emp || emp.teamId !== teamFilter) return false;
      }
      if (dateFilterMode === 'TODAY' && u.date !== todayStr) return false;
      if (dateFilterMode === 'YESTERDAY') {
        const yest = shiftDate(todayStr,-1);
        if (u.date !== yest) return false;
      }
      if (dateFilterMode === 'LAST_7_DAYS') {
        const d7 = shiftDate(todayStr,-6);
        if (u.date < d7 || u.date > todayStr) return false;
      }
      if (dateFilterMode === 'THIS_MONTH') {
        const mStart = todayStr.slice(0, 7) + '-01';
        if (u.date < mStart || u.date > todayStr) return false;
      }
      if (dateFilterMode === 'CUSTOM') {
        if (customStartDate && u.date < customStartDate) return false;
        if (customEndDate && u.date > customEndDate) return false;
      }
      return true;
    });
  }, [
    db.applicationUsages,
    db.employees,
    empFilter,
    teamFilter,
    dateFilterMode,
    todayStr,
    customStartDate,
    customEndDate,
  ]);

  const totalUsageSeconds = useMemo(() => {
    return filteredUsages.reduce((s, u) => s + u.durationSeconds, 0);
  }, [filteredUsages]);

  // Aggregate application usage data per unique application
  const aggregatedApps = useMemo(() => {
    const map = new Map<
      string,
      {
        applicationName: string;
        executableName: string;
        categoryName: string;
        productivity: ProductivityClassification;
        durationSeconds: number;
        mouseEvents: number;
        keyboardEvents: number;
        employeeIds: Set<string>;
        firstUsedAt?: string;
        lastUsedAt?: string;
      }
    >();

    filteredUsages.forEach((u) => {
      const key = (u.applicationName || u.executableName).toLowerCase();
      const existing = map.get(key);
      if (existing) {
        existing.durationSeconds += u.durationSeconds;
        existing.mouseEvents += u.mouseEventsCount || 0;
        existing.keyboardEvents += u.keyboardEventsCount || 0;
        existing.employeeIds.add(u.employeeId);
        if (!existing.firstUsedAt || (u.firstUsedAt && u.firstUsedAt < existing.firstUsedAt)) {
          existing.firstUsedAt = u.firstUsedAt;
        }
        if (!existing.lastUsedAt || (u.lastUsedAt && u.lastUsedAt > existing.lastUsedAt)) {
          existing.lastUsedAt = u.lastUsedAt;
        }
      } else {
        map.set(key, {
          applicationName: u.applicationName || u.executableName,
          executableName: u.executableName,
          categoryName: u.categoryName || 'General',
          productivity: u.productivity,
          durationSeconds: u.durationSeconds,
          mouseEvents: u.mouseEventsCount || 0,
          keyboardEvents: u.keyboardEventsCount || 0,
          employeeIds: new Set([u.employeeId]),
          firstUsedAt: u.firstUsedAt,
          lastUsedAt: u.lastUsedAt,
        });
      }
    });

    return Array.from(map.values()).sort((a, b) => b.durationSeconds - a.durationSeconds);
  }, [filteredUsages]);

  // Unique categories for filter pills
  const availableCategories = useMemo(() => {
    const cats = new Set<string>();
    aggregatedApps.forEach((a) => {
      if (a.categoryName) cats.add(a.categoryName);
    });
    return Array.from(cats);
  }, [aggregatedApps]);

  // Filter aggregated applications based on user selection (tab, search, category)
  const displayedApps = useMemo(() => {
    return aggregatedApps.filter((app) => {
      if (productivityTab !== 'ALL' && app.productivity !== productivityTab) return false;
      if (categoryFilter !== 'ALL' && app.categoryName !== categoryFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchName = app.applicationName.toLowerCase().includes(q);
        const matchExe = app.executableName.toLowerCase().includes(q);
        const matchCat = app.categoryName.toLowerCase().includes(q);
        if (!matchName && !matchExe && !matchCat) return false;
      }
      return true;
    });
  }, [aggregatedApps, productivityTab, categoryFilter, searchQuery]);

  // Group displayed apps by Category
  const appsByCategory = useMemo(() => {
    const groups = new Map<string, typeof displayedApps>();
    displayedApps.forEach((app) => {
      const cat = app.categoryName || 'General';
      const list = groups.get(cat) || [];
      list.push(app);
      groups.set(cat, list);
    });
    return Array.from(groups.entries()).sort((a, b) => {
      const sumA = a[1].reduce((acc, x) => acc + x.durationSeconds, 0);
      const sumB = b[1].reduce((acc, x) => acc + x.durationSeconds, 0);
      return sumB - sumA;
    });
  }, [displayedApps]);

  // Productivity summary stats
  const stats = useMemo(() => {
    let productiveSec = 0;
    let neutralSec = 0;
    let nonproductiveSec = 0;

    filteredUsages.forEach((u) => {
      if (u.productivity === 'Productive') productiveSec += u.durationSeconds;
      else if (u.productivity === 'Neutral') neutralSec += u.durationSeconds;
      else if (u.productivity === 'Nonproductive') nonproductiveSec += u.durationSeconds;
    });

    const total = Math.max(1, totalUsageSeconds);
    return {
      totalHours: (totalUsageSeconds / 3600).toFixed(1),
      productiveHours: (productiveSec / 3600).toFixed(1),
      productivePct: Math.round((productiveSec / total) * 100),
      neutralHours: (neutralSec / 3600).toFixed(1),
      neutralPct: Math.round((neutralSec / total) * 100),
      nonproductiveHours: (nonproductiveSec / 3600).toFixed(1),
      nonproductivePct: Math.round((nonproductiveSec / total) * 100),
    };
  }, [filteredUsages, totalUsageSeconds]);

  // Top 6 apps for simplified chart
  const topChartData = useMemo(() => {
    return aggregatedApps.slice(0, 6).map((a) => ({
      name: a.applicationName.length > 15 ? a.applicationName.slice(0, 14) + '…' : a.applicationName,
      fullName: a.applicationName,
      hours: Number((a.durationSeconds / 3600).toFixed(2)),
      productivity: a.productivity,
    }));
  }, [aggregatedApps]);

  const handleExportCsv = () => {
    if (filteredUsages.length === 0) return;
    exportSafeCsv(
      `application-usage-categorized-${businessDate(Date.now(), db?.organization)}.csv`,
      displayedApps.map((a) => {
        const pct = totalUsageSeconds > 0 ? ((a.durationSeconds / totalUsageSeconds) * 100).toFixed(1) + '%' : '0%';
        return {
          ApplicationName: a.applicationName,
          ExecutableName: a.executableName,
          Category: a.categoryName,
          Classification: a.productivity,
          TotalDurationHMS: formatDurationHMS(a.durationSeconds),
          PercentageOfTrackedTime: pct,
          TotalMouseClicks: a.mouseEvents,
          TotalKeystrokes: a.keyboardEvents,
          ActiveEmployeesCount: a.employeeIds.size,
          FirstUsedAt: a.firstUsedAt ? formatTimeShort(a.firstUsedAt, db?.organization.timezone) : '—',
          LastUsedAt: a.lastUsedAt ? formatTimeShort(a.lastUsedAt, db?.organization.timezone) : '—',
        };
      }),
      db.organization.csvDelimiter,
      db.organization.csvPreventFormulaInjection
    );
  };

  return (
    <div className="space-y-6 select-none">
      {/* Top Header & Overview Banner */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-[#15437E]/10 text-[#15437E] dark:text-[#FACC15] flex items-center justify-center font-bold">
              <AppWindow className="w-4 h-4" />
            </div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Application Usage & Category Breakdown
            </h2>
          </div>
          <p className="text-xs text-slate-500">
            Categorized software applications tracked across workstations. Grouped by productivity and functional role.
          </p>
        </div>

        {/* Global Action & Filter Row */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Date Filter Preset */}
          <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 rounded-lg">
            <Calendar className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
            <select
              value={dateFilterMode}
              onChange={(e) => setDateFilterMode(e.target.value as any)}
              className="bg-transparent text-xs text-slate-900 dark:text-white font-medium focus:outline-none cursor-pointer"
            >
              <option value="ALL">All Recorded Dates</option>
              <option value="TODAY">Today ({todayStr})</option>
              <option value="YESTERDAY">Yesterday</option>
              <option value="LAST_7_DAYS">Last 7 Days</option>
              <option value="THIS_MONTH">This Month</option>
              <option value="CUSTOM">Custom Date Range...</option>
            </select>
          </div>

          {/* Custom Date Pickers */}
          {dateFilterMode === 'CUSTOM' && (
            <div className="flex items-center gap-1 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2 py-1 rounded-lg">
              <input
                type="date"
                value={customStartDate}
                onChange={(e) => setCustomStartDate(e.target.value)}
                className="bg-transparent text-slate-800 dark:text-slate-200 text-xs focus:outline-none"
              />
              <span className="text-slate-400 font-bold">to</span>
              <input
                type="date"
                value={customEndDate}
                onChange={(e) => setCustomEndDate(e.target.value)}
                className="bg-transparent text-slate-800 dark:text-slate-200 text-xs focus:outline-none"
              />
            </div>
          )}

          <select
            value={empFilter}
            onChange={(e) => setEmpFilter(e.target.value)}
            className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-medium"
          >
            <option value="ALL">All Employees</option>
            {db.employees.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name} ({e.employeeCode})
              </option>
            ))}
          </select>

          <select
            value={teamFilter}
            onChange={(e) => setTeamFilter(e.target.value)}
            className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white font-medium"
          >
            <option value="ALL">All Teams</option>
            {db.teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={displayedApps.length === 0}
            className="px-3.5 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold flex items-center gap-1.5 disabled:opacity-40 cursor-pointer shadow-xs"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* 3 Simplified KPI Scorecards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {/* Productive Card */}
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-900/40 shadow-xs relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              Productive Software
            </span>
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-black text-slate-900 dark:text-white font-mono">
              {stats.productiveHours}h
            </span>
            <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
              {stats.productivePct}% of time
            </span>
          </div>
          <div className="w-full bg-slate-100 dark:bg-slate-800 rounded-full h-1.5 mt-2 overflow-hidden">
            <div className="bg-emerald-500 h-1.5 rounded-full" style={{ width: `${stats.productivePct}%` }} />
          </div>
        </div>

        {/* Neutral Card */}
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-400">
              Neutral & System Tools
            </span>
            <span className="w-2 h-2 rounded-full bg-slate-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-black text-slate-900 dark:text-white font-mono">
              {stats.neutralHours}h
            </span>
            <span className="text-xs font-bold text-slate-500">
              {stats.neutralPct}% of time
            </span>
          </div>
          <div className="w-full bg-slate-100 dark:bg-slate-800 rounded-full h-1.5 mt-2 overflow-hidden">
            <div className="bg-slate-400 h-1.5 rounded-full" style={{ width: `${stats.neutralPct}%` }} />
          </div>
        </div>

        {/* Nonproductive Card */}
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900/40 shadow-xs relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-rose-700 dark:text-rose-400">
              Nonproductive / Other
            </span>
            <span className="w-2 h-2 rounded-full bg-rose-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-black text-slate-900 dark:text-white font-mono">
              {stats.nonproductiveHours}h
            </span>
            <span className="text-xs font-bold text-rose-600 dark:text-rose-400">
              {stats.nonproductivePct}% of time
            </span>
          </div>
          <div className="w-full bg-slate-100 dark:bg-slate-800 rounded-full h-1.5 mt-2 overflow-hidden">
            <div className="bg-rose-500 h-1.5 rounded-full" style={{ width: `${stats.nonproductivePct}%` }} />
          </div>
        </div>
      </div>

      {/* Simplified Category & Productivity Tabs */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Productivity Tabs */}
          <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
            {(['ALL', 'Productive', 'Neutral', 'Nonproductive'] as const).map((tab) => {
              const isActive = productivityTab === tab;
              const count =
                tab === 'ALL'
                  ? aggregatedApps.length
                  : aggregatedApps.filter((a) => a.productivity === tab).length;

              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setProductivityTab(tab)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    isActive
                      ? 'bg-white dark:bg-slate-900 text-[#15437E] dark:text-[#FACC15] shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span>{tab === 'ALL' ? 'All Applications' : tab}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
                      isActive
                        ? 'bg-[#15437E]/10 dark:bg-yellow-400/20 text-[#15437E] dark:text-[#FACC15]'
                        : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Search Input */}
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter app or .exe name..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:border-[#15437E]"
            />
          </div>
        </div>

        {/* Secondary Category Filter Pills */}
        {availableCategories.length > 0 && (
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-[11px] font-bold text-slate-500 mr-1 flex items-center gap-1">
              <Layers className="w-3 h-3" /> Category:
            </span>
            <button
              type="button"
              onClick={() => setCategoryFilter('ALL')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                categoryFilter === 'ALL'
                  ? 'bg-[#15437E] text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200'
              }`}
            >
              All Categories
            </button>
            {availableCategories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                  categoryFilter === cat
                    ? 'bg-[#15437E] text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Categorized Applications Grid */}
      {appsByCategory.length === 0 ? (
        <div className="p-12 text-center bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 text-xs text-slate-500">
          No applications match the current filter and search query.
        </div>
      ) : (
        <div className="space-y-5">
          {appsByCategory.map(([categoryName, apps]) => {
            const categoryDuration = apps.reduce((acc, a) => acc + a.durationSeconds, 0);
            return (
              <div
                key={categoryName}
                className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4"
              >
                {/* Category Header */}
                <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#15437E] dark:bg-[#FACC15]" />
                    <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                      {categoryName}
                    </h3>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 font-mono text-slate-600 dark:text-slate-300 font-bold">
                      {apps.length} {apps.length === 1 ? 'application' : 'applications'}
                    </span>
                  </div>
                  <div className="text-xs font-mono font-extrabold text-[#15437E] dark:text-[#FACC15]">
                    {formatDurationHMS(categoryDuration)}
                  </div>
                </div>

                {/* Applications in this category */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {apps.map((app) => {
                    const pctOfCategory =
                      categoryDuration > 0
                        ? Math.round((app.durationSeconds / categoryDuration) * 100)
                        : 0;

                    return (
                      <div
                        key={app.executableName}
                        className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 hover:border-[#15437E]/40 hover:shadow-xs transition-all flex flex-col justify-between space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 dark:text-white truncate" title={app.applicationName}>
                              {app.applicationName}
                            </div>
                            <div className="text-[10px] font-mono text-slate-400 truncate">
                              {app.executableName}
                            </div>
                          </div>
                          <span
                            className={`text-[9px] px-2 py-0.5 rounded-full font-extrabold uppercase shrink-0 ${
                              app.productivity === 'Productive'
                                ? 'bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-300 border border-emerald-300/40'
                                : app.productivity === 'Neutral'
                                ? 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                                : 'bg-rose-100 dark:bg-rose-950/80 text-rose-800 dark:text-rose-300 border border-rose-300/40'
                            }`}
                          >
                            {app.productivity}
                          </span>
                        </div>

                        {/* Usage Progress Bar */}
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[10px]">
                            <span className="font-mono text-slate-500">Duration:</span>
                            <span className="font-mono font-extrabold text-slate-900 dark:text-white">
                              {formatDurationHMS(app.durationSeconds)}
                            </span>
                          </div>
                          <div className="w-full bg-slate-200/80 dark:bg-slate-800 rounded-full h-1.5 overflow-hidden">
                            <div
                              className={`h-1.5 rounded-full ${
                                app.productivity === 'Productive'
                                  ? 'bg-emerald-500'
                                  : app.productivity === 'Neutral'
                                  ? 'bg-slate-400'
                                  : 'bg-rose-500'
                              }`}
                              style={{ width: `${Math.max(5, pctOfCategory)}%` }}
                            />
                          </div>
                        </div>

                        {/* Footer Activity Metrics */}
                        <div className="pt-2 border-t border-slate-200/60 dark:border-slate-800 flex items-center justify-between text-[10px] text-slate-400">
                          <div className="flex items-center gap-2">
                            <span title="Mouse Clicks" className="flex items-center gap-0.5 font-mono">
                              <MousePointerClick className="w-3 h-3 text-sky-500" />
                              {app.mouseEvents.toLocaleString()}
                            </span>
                            <span title="Keystrokes" className="flex items-center gap-0.5 font-mono">
                              <Keyboard className="w-3 h-3 text-amber-500" />
                              {app.keyboardEvents.toLocaleString()}
                            </span>
                          </div>
                          <span className="font-semibold text-slate-500">
                            {app.employeeIds.size} {app.employeeIds.size === 1 ? 'user' : 'users'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Top 6 Applications Visual Comparison */}
      {topChartData.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
              Top Software Duration Leaderboard (Hours)
            </h3>
            <span className="text-[10px] text-slate-400">Top 6 Software Applications</span>
          </div>
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={topChartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} />
                <Tooltip
                  content={({ active, payload }) => {
                    if (active && payload && payload.length) {
                      const data = payload[0].payload;
                      return (
                        <div className="p-2.5 rounded-xl bg-slate-900 text-white text-xs shadow-lg space-y-1">
                          <div className="font-bold">{data.fullName}</div>
                          <div className="text-emerald-400 font-mono">{data.hours} hours tracked</div>
                          <div className="text-[10px] text-slate-400">Class: {data.productivity}</div>
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Bar dataKey="hours" radius={[6, 6, 0, 0]}>
                  {topChartData.map((entry, idx) => (
                    <Cell
                      key={`cell-${idx}`}
                      fill={
                        entry.productivity === 'Productive'
                          ? '#10B981'
                          : entry.productivity === 'Neutral'
                          ? '#64748B'
                          : '#EF4444'
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
};
