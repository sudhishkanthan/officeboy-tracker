import React, { useState, useMemo, useRef } from 'react';
import {
  Activity,
  Clock,
  Coffee,
  Keyboard,
  MousePointer,
  Shield,
  Sliders,
  Plus,
  Search,
  Filter,
  Check,
  Lock,
  AppWindow,
  Sparkles,
  AlertCircle,
  HelpCircle,
  Trash2,
  Layers,
  ArrowDown,
  ArrowUp,
  Users,
  FolderOpen,
  FileCode,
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
  onDeleteCategoryRule?: (categoryId: string) => Promise<void>;
}

export const ProductivityAnalysisView: React.FC<ProductivityAnalysisViewProps> = ({
  db,
  onUpdateIdleThreshold,
  onUpdateCategoryProductivity,
  onAddCategoryRule,
  onDeleteCategoryRule,
}) => {
  const [selectedEmpId, setSelectedEmpId] = useState<string>('ALL');
  const [idleMinutesInput, setIdleMinutesInput] = useState<number>(
    Math.round((db.organization.idleThresholdSeconds || 300) / 60)
  );

  // Application Productivity Setup State
  const [appSearch, setAppSearch] = useState('');
  const [otherSearch, setOtherSearch] = useState('');
  const [appProductivityFilter, setAppProductivityFilter] = useState<'ALL' | ProductivityClassification>('ALL');
  const [showAddModal, setShowAddModal] = useState(false);
  const [newAppName, setNewAppName] = useState('');
  const [newAppExe, setNewAppExe] = useState('');
  const [newAppPath, setNewAppPath] = useState('');
  const [newAppCategory, setNewAppCategory] = useState('Analytics & Development');
  const [newAppProductivity, setNewAppProductivity] = useState<ProductivityClassification>('Productive');
  const [savingRule, setSavingRule] = useState(false);
  const [updatingExe, setUpdatingExe] = useState<string | null>(null);
  const [ruleMessage, setRuleMessage] = useState<{ text: string; isError?: boolean } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleBrowseExe = async () => {
    if (window.electronAPI?.selectExecutable) {
      try {
        const res = await window.electronAPI.selectExecutable();
        if (res) {
          setNewAppPath(res.filePath);
          setNewAppExe(res.fileName);
          if (!newAppName.trim()) {
            setNewAppName(res.suggestedName);
          }
        }
      } catch (err) {
        console.error('File dialog error:', err);
      }
    } else if (fileInputRef.current) {
      fileInputRef.current.click();
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fileName = file.name;
    const suggestedName = fileName.replace(/\.[^/.]+$/, '');
    setNewAppExe(fileName);
    setNewAppPath(fileName);
    if (!newAppName.trim()) {
      setNewAppName(suggestedName);
    }
  };

  const handlePathOrExeChange = (value: string) => {
    setNewAppPath(value);
    const normalized = value.replace(/\\/g, '/');
    const segments = normalized.split('/');
    const lastSegment = segments[segments.length - 1];
    if (lastSegment && lastSegment.toLowerCase().endsWith('.exe')) {
      setNewAppExe(lastSegment);
      if (!newAppName.trim()) {
        setNewAppName(lastSegment.replace(/\.exe$/i, ''));
      }
    } else if (!value.includes('/') && !value.includes('\\')) {
      setNewAppExe(value);
    }
  };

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

  // Ensure tracker application is never calculated in productiveAppSec
  const isTrackerApp = (exe = '', name = '') => {
    const lExe = exe.toLowerCase();
    const lName = name.toLowerCase();
    return (
      lExe.includes('office boy') ||
      lExe.includes('officeboy') ||
      lExe.includes('telemetry-collector') ||
      lExe === 'electron.exe' ||
      lExe === 'electron' ||
      lName.includes('office boy tracker')
    );
  };

  const productiveAppSec = filteredAppUsages
    .filter((u) => !isTrackerApp(u.executableName, u.applicationName))
    .filter((u) => {
      const rule = db.applicationCategories.find(
        (c) =>
          c.executableName.toLowerCase() === (u.executableName || '').toLowerCase().trim() ||
          (u.applicationName && c.applicationName.toLowerCase() === u.applicationName.toLowerCase().trim())
      );
      return (rule ? rule.productivity : 'Neutral') === 'Productive';
    })
    .reduce((s, u) => s + u.durationSeconds, 0);

  const nonproductiveAppSec = filteredAppUsages
    .filter((u) => {
      const rule = db.applicationCategories.find(
        (c) =>
          c.executableName.toLowerCase() === (u.executableName || '').toLowerCase().trim() ||
          (u.applicationName && c.applicationName.toLowerCase() === u.applicationName.toLowerCase().trim())
      );
      return (rule ? rule.productivity : 'Neutral') === 'Nonproductive';
    })
    .reduce((s, u) => s + u.durationSeconds, 0);

  const neutralAppSec = filteredAppUsages
    .filter((u) => {
      if (isTrackerApp(u.executableName, u.applicationName)) return true;
      const rule = db.applicationCategories.find(
        (c) =>
          c.executableName.toLowerCase() === (u.executableName || '').toLowerCase().trim() ||
          (u.applicationName && c.applicationName.toLowerCase() === u.applicationName.toLowerCase().trim())
      );
      return (rule ? rule.productivity : 'Neutral') === 'Neutral';
    })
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

  // Requirement 2: Application Productivity Setup - ONLY Custom Application Rules
  // (Excluding the protected tracker system and excluding unconfigured background apps)
  const customApplications = useMemo(() => {
    return db.applicationCategories
      .filter((cat) => !isTrackerApp(cat.executableName, cat.applicationName))
      .map((cat) => {
        const lower = cat.executableName.toLowerCase().trim();
        const usages = filteredAppUsages.filter(
          (u) =>
            (u.executableName || '').toLowerCase().trim() === lower ||
            (u.applicationName && cat.applicationName && u.applicationName.toLowerCase().trim() === cat.applicationName.toLowerCase().trim())
        );
        const totalSeconds = usages.reduce((acc, u) => acc + (u.durationSeconds || 0), 0);
        return {
          id: cat.id,
          applicationName: cat.applicationName,
          executableName: cat.executableName,
          categoryName: cat.categoryName,
          productivity: cat.productivity,
          totalSeconds,
          isTracker: false,
        };
      })
      .sort((a, b) => b.totalSeconds - a.totalSeconds);
  }, [db.applicationCategories, filteredAppUsages]);

  // Requirement 2: Other applications listed in last as other applications
  const otherApplications = useMemo(() => {
    const customExes = new Set(
      db.applicationCategories.map((c) => (c.executableName || '').toLowerCase().trim())
    );
    const otherMap = new Map<
      string,
      {
        applicationName: string;
        executableName: string;
        totalSeconds: number;
      }
    >();

    filteredAppUsages.forEach((u) => {
      const lower = (u.executableName || '').toLowerCase().trim();
      if (!lower || customExes.has(lower) || isTrackerApp(lower, u.applicationName)) return;

      const existing = otherMap.get(lower);
      if (existing) {
        existing.totalSeconds += u.durationSeconds;
        if (!existing.applicationName || existing.applicationName === existing.executableName) {
          existing.applicationName = u.applicationName;
        }
      } else {
        otherMap.set(lower, {
          applicationName: u.applicationName || u.executableName,
          executableName: u.executableName,
          totalSeconds: u.durationSeconds,
        });
      }
    });

    return Array.from(otherMap.values()).sort((a, b) => b.totalSeconds - a.totalSeconds);
  }, [db.applicationCategories, filteredAppUsages]);

  const filteredCustomApps = useMemo(() => {
    return customApplications.filter((app) => {
      const matchesSearch =
        !appSearch.trim() ||
        app.applicationName.toLowerCase().includes(appSearch.toLowerCase()) ||
        app.executableName.toLowerCase().includes(appSearch.toLowerCase()) ||
        app.categoryName.toLowerCase().includes(appSearch.toLowerCase());

      const matchesFilter =
        appProductivityFilter === 'ALL' || app.productivity === appProductivityFilter;

      return matchesSearch && matchesFilter;
    });
  }, [customApplications, appSearch, appProductivityFilter]);

  const filteredOtherApps = useMemo(() => {
    return otherApplications.filter((app) => {
      return (
        !otherSearch.trim() ||
        app.applicationName.toLowerCase().includes(otherSearch.toLowerCase()) ||
        app.executableName.toLowerCase().includes(otherSearch.toLowerCase())
      );
    });
  }, [otherApplications, otherSearch]);

  const handleToggleProductivity = async (
    app: {
      id: string | null;
      applicationName: string;
      executableName: string;
      categoryName: string;
      productivity: ProductivityClassification;
      isTracker: boolean;
    },
    targetProd: ProductivityClassification
  ) => {
    if (app.isTracker) {
      setRuleMessage({
        text: 'Office Boy Tracker is permanently protected as Neutral and excluded from productive calculation.',
        isError: true,
      });
      setTimeout(() => setRuleMessage(null), 4000);
      return;
    }

    try {
      setUpdatingExe(app.executableName);
      setRuleMessage(null);
      if (app.id) {
        await onUpdateCategoryProductivity(app.id, targetProd);
      } else {
        await onAddCategoryRule({
          applicationName: app.applicationName,
          executableName: app.executableName,
          categoryName: app.categoryName,
          productivity: targetProd,
        });
      }
      setRuleMessage({
        text: `Updated "${app.applicationName}" (${app.executableName}) to ${targetProd}. Timesheets and timelines recomputed.`,
        isError: false,
      });
      setTimeout(() => setRuleMessage(null), 4000);
    } catch (err: unknown) {
      setRuleMessage({
        text: err instanceof Error ? err.message : 'Failed to update productivity classification',
        isError: true,
      });
    } finally {
      setUpdatingExe(null);
    }
  };

  const handleQuickClassifyOtherApp = async (
    app: { applicationName: string; executableName: string },
    targetProd: ProductivityClassification
  ) => {
    try {
      setUpdatingExe(app.executableName);
      setRuleMessage(null);
      await onAddCategoryRule({
        applicationName: app.applicationName || app.executableName,
        executableName: app.executableName.toLowerCase().trim(),
        categoryName: 'General Operations',
        productivity: targetProd,
      });
      setRuleMessage({
        text: `Added "${app.applicationName}" as a Custom ${targetProd} Rule in Application Productivity Setup!`,
        isError: false,
      });
      setTimeout(() => setRuleMessage(null), 4000);
    } catch (err: unknown) {
      setRuleMessage({
        text: err instanceof Error ? err.message : 'Failed to classify application',
        isError: true,
      });
    } finally {
      setUpdatingExe(null);
    }
  };

  const handleDeleteRule = async (categoryId: string, appName: string) => {
    if (!onDeleteCategoryRule) return;
    try {
      await onDeleteCategoryRule(categoryId);
      setRuleMessage({
        text: `Removed custom rule for "${appName}". Application moved to Other Applications.`,
        isError: false,
      });
      setTimeout(() => setRuleMessage(null), 4000);
    } catch (err: unknown) {
      setRuleMessage({
        text: err instanceof Error ? err.message : 'Failed to delete application rule',
        isError: true,
      });
    }
  };

  const handleCreateCustomRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAppName.trim() || !newAppExe.trim()) return;

    const cleanExe = newAppExe.trim().toLowerCase();
    const isTracker = isTrackerApp(cleanExe, newAppName);

    if (isTracker && newAppProductivity === 'Productive') {
      setRuleMessage({
        text: 'Cannot mark Office Boy Tracker as Productive. Tracker is protected as Neutral.',
        isError: true,
      });
      return;
    }

    try {
      setSavingRule(true);
      await onAddCategoryRule({
        applicationName: newAppName.trim(),
        executableName: cleanExe,
        categoryName: newAppCategory.trim() || 'Analytics & Development',
        productivity: isTracker ? 'Neutral' : newAppProductivity,
      });
      setNewAppName('');
      setNewAppExe('');
      setShowAddModal(false);
      setRuleMessage({
        text: `Custom productivity rule saved for "${newAppName.trim()}"!`,
        isError: false,
      });
      setTimeout(() => setRuleMessage(null), 4000);
    } catch (err: unknown) {
      setRuleMessage({
        text: err instanceof Error ? err.message : 'Failed to save application rule',
        isError: true,
      });
    } finally {
      setSavingRule(false);
    }
  };

  const handleSaveIdleThreshold = async (e: React.FormEvent) => {
    e.preventDefault();
    const secs = Math.max(60, Math.round(Number(idleMinutesInput) || 5) * 60);
    await onUpdateIdleThreshold(secs);
  };

  return (
    <div className="space-y-6">
      {/* ========================================================================= */}
      {/* REQUIREMENT: FOCUS AND APP RULES HEADER WITH EMPLOYEE FILTER             */}
      {/* ========================================================================= */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center font-bold">
            <Sliders className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <span>Focus & Application Rules</span>
              {selectedEmpId !== 'ALL' && (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 font-extrabold uppercase">
                  Filtered Employee
                </span>
              )}
            </h2>
            <p className="text-xs text-slate-500">
              Configure application classifications, manage custom rules, and inspect productivity telemetry per employee.
            </p>
          </div>
        </div>

        {/* Employee Filter */}
        <div className="flex items-center gap-2.5 bg-slate-50 dark:bg-slate-800/80 p-2 rounded-xl border border-slate-200 dark:border-slate-700 shadow-2xs">
          <Users className="w-4 h-4 text-purple-600 dark:text-purple-400 shrink-0" />
          <label htmlFor="focus-emp-filter-select" className="text-xs font-bold text-slate-700 dark:text-slate-300 shrink-0">
            Employee Filter:
          </label>
          <select
            id="focus-emp-filter-select"
            value={selectedEmpId}
            onChange={(e) => setSelectedEmpId(e.target.value)}
            className="text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-slate-800 dark:text-slate-200 focus:outline-none focus:border-purple-500 cursor-pointer min-w-[210px]"
          >
            <option value="ALL">All Employees (Company-Wide)</option>
            {db.employees.map((emp) => {
              const dept = db.departments.find((d) => d.id === emp.departmentId);
              return (
                <option key={emp.id} value={emp.id}>
                  [{emp.employeeCode}] {emp.name} {dept ? `— ${dept.name}` : emp.designation ? `— ${emp.designation}` : ''}
                </option>
              );
            })}
          </select>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* REQUIREMENT 2: APPLICATION PRODUCTIVITY SETUP SHOWN FIRST                 */}
      {/* (Only Custom Applications shown here. Admin selects which is which.)      */}
      {/* ========================================================================= */}
      <div id="section-app-setup" className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200/80 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold">
              <AppWindow className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <span>Application Productivity Setup</span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-extrabold uppercase">
                  Custom Setup ({customApplications.length})
                </span>
              </h3>
              <p className="text-xs text-slate-500">
                Setup which custom applications count as Productive, Neutral, or Nonproductive. 
                <span className="font-semibold text-slate-700 dark:text-slate-300 ml-1">
                  Only custom applications are shown here. Unclassified software is listed at the bottom as Other Applications.
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              className="px-3.5 py-2 rounded-xl bg-[#15437E] hover:bg-[#0F3466] text-white text-xs font-bold transition-all cursor-pointer shadow-xs flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>Add Custom Application Rule</span>
            </button>
          </div>
        </div>

        {ruleMessage && (
          <div
            className={`p-3 rounded-xl text-xs flex items-center gap-2 ${
              ruleMessage.isError
                ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
            }`}
          >
            {ruleMessage.isError ? (
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
            ) : (
              <Check className="w-4 h-4 shrink-0 text-emerald-500" />
            )}
            <span>{ruleMessage.text}</span>
          </div>
        )}

        {/* Filter and Search Bar for Custom Applications */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-3.5 h-3.5 absolute left-3 top-3 text-slate-400" />
            <input
              type="text"
              value={appSearch}
              onChange={(e) => setAppSearch(e.target.value)}
              placeholder="Search custom applications (e.g. excel, vscode, tally)..."
              className="w-full pl-9 pr-3.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:border-[#15437E]"
            />
          </div>

          <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl text-xs">
            {(['ALL', 'Productive', 'Neutral', 'Nonproductive'] as const).map((filterOpt) => (
              <button
                key={filterOpt}
                type="button"
                onClick={() => setAppProductivityFilter(filterOpt)}
                className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
                  appProductivityFilter === filterOpt
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {filterOpt === 'ALL' ? 'All Custom Rules' : filterOpt}
              </button>
            ))}
          </div>
        </div>

        {/* Custom Applications Setup Table */}
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-400 font-bold border-b border-slate-200 dark:border-slate-800">
                <th className="py-3 px-4">Custom Application & Executable</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Usage Recorded</th>
                <th className="py-3 px-4">Current Classification</th>
                <th className="py-3 px-4 text-right">Select Which is Which</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
              {filteredCustomApps.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center">
                    <div className="max-w-md mx-auto space-y-2 text-slate-500 dark:text-slate-400">
                      <div className="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto">
                        <AppWindow className="w-5 h-5" />
                      </div>
                      <div className="font-extrabold text-slate-700 dark:text-slate-300 text-sm">
                        No Custom Applications Configured Yet
                      </div>
                      <p className="text-xs">
                        Only custom applications explicitly added by administrators appear in this setup table.
                      </p>
                      <div className="pt-2 flex items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => setShowAddModal(true)}
                          className="px-3 py-1.5 rounded-lg bg-[#15437E] text-white text-xs font-bold hover:bg-[#0F3466] cursor-pointer"
                        >
                          + Add Custom Application
                        </button>
                        <a
                          href="#section-other-apps"
                          className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold hover:bg-slate-200 dark:hover:bg-slate-700"
                        >
                          Pick from Other Applications ↓
                        </a>
                      </div>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredCustomApps.map((app) => (
                  <tr
                    key={app.executableName}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5">
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center font-mono font-bold text-xs shrink-0 ${
                            app.productivity === 'Productive'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                              : app.productivity === 'Nonproductive'
                              ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                              : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {app.applicationName.slice(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <div className="font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                            <span>{app.applicationName}</span>
                            <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300 font-bold uppercase">
                              Custom Rule
                            </span>
                          </div>
                          <div className="text-[11px] font-mono text-slate-400">
                            {app.executableName}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="py-3 px-4 text-slate-600 dark:text-slate-300 font-medium">
                      {app.categoryName}
                    </td>

                    <td className="py-3 px-4 font-mono font-bold text-slate-700 dark:text-slate-200">
                      {formatDuration(app.totalSeconds)}
                    </td>

                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-extrabold border ${
                          app.productivity === 'Productive'
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                            : app.productivity === 'Nonproductive'
                            ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {app.productivity === 'Productive'
                          ? '🟢 Productive Work'
                          : app.productivity === 'Nonproductive'
                          ? '🔴 Nonproductive'
                          : '⚪ Neutral'}
                      </span>
                    </td>

                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        {/* Select which is which: Productive, Neutral, Nonproductive */}
                        <div className="inline-flex items-center gap-1 bg-slate-100 dark:bg-slate-800/80 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700">
                          <button
                            type="button"
                            disabled={updatingExe === app.executableName}
                            onClick={() => handleToggleProductivity(app, 'Productive')}
                            title="Classify as Productive work time"
                            className={`px-2.5 py-1 rounded-md text-[11px] font-extrabold transition-all cursor-pointer ${
                              app.productivity === 'Productive'
                                ? 'bg-emerald-600 text-white shadow-xs'
                                : 'text-slate-600 dark:text-slate-400 hover:text-emerald-600'
                            }`}
                          >
                            Productive
                          </button>
                          <button
                            type="button"
                            disabled={updatingExe === app.executableName}
                            onClick={() => handleToggleProductivity(app, 'Neutral')}
                            title="Classify as Neutral"
                            className={`px-2.5 py-1 rounded-md text-[11px] font-extrabold transition-all cursor-pointer ${
                              app.productivity === 'Neutral'
                                ? 'bg-slate-700 text-white dark:bg-slate-600 shadow-xs'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                            }`}
                          >
                            Neutral
                          </button>
                          <button
                            type="button"
                            disabled={updatingExe === app.executableName}
                            onClick={() => handleToggleProductivity(app, 'Nonproductive')}
                            title="Classify as Nonproductive"
                            className={`px-2.5 py-1 rounded-md text-[11px] font-extrabold transition-all cursor-pointer ${
                              app.productivity === 'Nonproductive'
                                ? 'bg-rose-600 text-white shadow-xs'
                                : 'text-slate-600 dark:text-slate-400 hover:text-rose-600'
                            }`}
                          >
                            Nonproductive
                          </button>
                        </div>

                        {app.id && onDeleteCategoryRule && (
                          <button
                            type="button"
                            onClick={() => handleDeleteRule(app.id!, app.applicationName)}
                            title="Delete custom rule (moves to Other Applications)"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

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

      {/* ========================================================================= */}
      {/* REQUIREMENT 2: OTHER APPLICATIONS LISTED IN LAST AS OTHER APPLICATIONS     */}
      {/* ========================================================================= */}
      <div id="section-other-apps" className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200/80 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center font-bold">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <span>Other Applications</span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-extrabold uppercase">
                  Unclassified Software ({otherApplications.length})
                </span>
              </h3>
              <p className="text-xs text-slate-500">
                Discovered running processes and applications on employee computers that are not yet part of your custom setup. Click a button to classify and move to Custom Setup.
              </p>
            </div>
          </div>

          <div className="relative min-w-[220px]">
            <Search className="w-3.5 h-3.5 absolute left-3 top-3 text-slate-400" />
            <input
              type="text"
              value={otherSearch}
              onChange={(e) => setOtherSearch(e.target.value)}
              placeholder="Search other applications..."
              className="w-full pl-9 pr-3.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:border-[#15437E]"
            />
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-400 font-bold border-b border-slate-200 dark:border-slate-800">
                <th className="py-3 px-4">Discovered Application</th>
                <th className="py-3 px-4">Executable Name</th>
                <th className="py-3 px-4">Tracked Time</th>
                <th className="py-3 px-4 text-right">Classify & Add to Setup</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
              {filteredOtherApps.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-slate-400">
                    No other unclassified software discovered.
                  </td>
                </tr>
              ) : (
                filteredOtherApps.map((app) => (
                  <tr
                    key={app.executableName}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3 px-4 font-bold text-slate-800 dark:text-slate-200">
                      {app.applicationName}
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-500">
                      {app.executableName}
                    </td>
                    <td className="py-3 px-4 font-mono font-semibold text-slate-600 dark:text-slate-300">
                      {formatDuration(app.totalSeconds)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={updatingExe === app.executableName}
                          onClick={() => handleQuickClassifyOtherApp(app, 'Productive')}
                          className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 font-bold border border-emerald-200 dark:border-emerald-800 transition-colors cursor-pointer text-[11px]"
                        >
                          + Set Productive
                        </button>
                        <button
                          type="button"
                          disabled={updatingExe === app.executableName}
                          onClick={() => handleQuickClassifyOtherApp(app, 'Neutral')}
                          className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer text-[11px]"
                        >
                          + Set Neutral
                        </button>
                        <button
                          type="button"
                          disabled={updatingExe === app.executableName}
                          onClick={() => handleQuickClassifyOtherApp(app, 'Nonproductive')}
                          className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-900/60 text-rose-700 dark:text-rose-300 font-bold border border-rose-200 dark:border-rose-800 transition-colors cursor-pointer text-[11px]"
                        >
                          + Set Nonproductive
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Custom Application Rule Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200/80 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <AppWindow className="w-5 h-5 text-emerald-600" />
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Add Application Productivity Rule
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-sm font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateCustomRule} className="space-y-3.5 text-xs">
              {/* Elect EXE from Folder Path Section */}
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    <FolderOpen className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span>Elect .EXE from Folder / Disk</span>
                  </label>
                  <button
                    type="button"
                    onClick={handleBrowseExe}
                    className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] flex items-center gap-1 shadow-2xs transition-colors cursor-pointer"
                  >
                    <FolderOpen className="w-3 h-3" />
                    <span>Browse .exe...</span>
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".exe"
                    onChange={handleFileInputChange}
                    className="hidden"
                  />
                </div>
                <div className="space-y-1">
                  <input
                    type="text"
                    value={newAppPath}
                    onChange={(e) => handlePathOrExeChange(e.target.value)}
                    placeholder="Browse or paste path (e.g. C:\Program Files\App\app.exe)"
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono text-[11px] focus:outline-none focus:border-emerald-600"
                  />
                  {newAppPath && (
                    <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-mono truncate flex items-center gap-1">
                      <FileCode className="w-3 h-3 shrink-0" />
                      <span className="truncate">Selected: {newAppPath}</span>
                    </div>
                  )}
                  <p className="text-[10px] text-slate-400">
                    Select an executable file or paste a folder path. Executable and app name will be automatically extracted.
                  </p>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Application Name
                </label>
                <input
                  type="text"
                  required
                  value={newAppName}
                  onChange={(e) => setNewAppName(e.target.value)}
                  placeholder="e.g. PowerBI Desktop, FinGlow Analyst Portal"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white font-medium focus:outline-none focus:border-[#15437E]"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Executable File Name (.exe)
                </label>
                <input
                  type="text"
                  required
                  value={newAppExe}
                  onChange={(e) => setNewAppExe(e.target.value)}
                  placeholder="e.g. PBIDesktop.exe, analyst.exe"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white font-mono focus:outline-none focus:border-[#15437E]"
                />
                <p className="text-[10px] text-slate-400 mt-1">
                  Matches running process names captured by telemetry.
                </p>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Category Description
                </label>
                <input
                  type="text"
                  value={newAppCategory}
                  onChange={(e) => setNewAppCategory(e.target.value)}
                  placeholder="e.g. Financial Analytics, Database, Documentation"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white font-medium focus:outline-none focus:border-[#15437E]"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Productivity Classification
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['Productive', 'Neutral', 'Nonproductive'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setNewAppProductivity(opt)}
                      className={`py-2 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer border ${
                        newAppProductivity === opt
                          ? opt === 'Productive'
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : opt === 'Nonproductive'
                            ? 'bg-rose-600 text-white border-rose-600'
                            : 'bg-slate-800 text-white border-slate-800'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-3.5 py-2 rounded-xl text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingRule || !newAppName.trim() || !newAppExe.trim()}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer shadow-xs transition-colors"
                >
                  {savingRule ? 'Saving Rule...' : 'Save & Apply Rule'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
