import React, { useState } from 'react';
import {
  TrendingUp,
  FileSpreadsheet,
  Clock,
  Layers,
} from 'lucide-react';
import type {
  DatabaseState,
  AttendanceStatus,
  TimesheetCalculationStatus,
  ProductivityClassification,
} from '../types';
import { ProductivityAnalysisView } from './ProductivityAnalysisView';
import { TimesheetsView } from './TimesheetsView';
import { TimelineView } from './TimelineView';

interface AnalysisMasterViewProps {
  db: DatabaseState;
  initialTab?: 'sheets' | 'focus' | 'timeline';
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
  onCorrectTimesheet: (
    timesheetId: string,
    payload: {
      activeSeconds: number;
      idleSeconds: number;
      breakSeconds: number;
      attendanceStatus: AttendanceStatus;
      calculationStatus: TimesheetCalculationStatus;
      correctionReason: string;
    }
  ) => Promise<void>;
}

export const AnalysisMasterView: React.FC<AnalysisMasterViewProps> = ({
  db,
  initialTab,
  onUpdateIdleThreshold,
  onUpdateCategoryProductivity,
  onAddCategoryRule,
  onDeleteCategoryRule,
  onCorrectTimesheet,
}) => {
  const [activeTab, setActiveTab] = useState<'sheets' | 'focus' | 'timeline'>(initialTab || 'sheets');

  React.useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  return (
    <div className="space-y-6">
      {/* Analysis Master Header with Separate Sub-View Buttons */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#7C3AED]/10 text-[#7C3AED] dark:text-purple-300 flex items-center justify-center font-bold">
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <span>Analysis & Intelligence</span>
            </h1>
            <p className="text-xs text-slate-500">
              Dedicated workplace insights: Timesheets, Focus analytics & App setup, and Timelines separated by tab.
            </p>
          </div>
        </div>

        {/* Separate Navigation Buttons in Analysis */}
        <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700 select-none gap-1">
          <button
            type="button"
            onClick={() => setActiveTab('sheets')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
              activeTab === 'sheets'
                ? 'bg-white dark:bg-slate-900 text-[#7C3AED] shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <FileSpreadsheet className="w-4 h-4 text-[#7C3AED]" />
            <span>Daily Timesheets</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('focus')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
              activeTab === 'focus'
                ? 'bg-white dark:bg-slate-900 text-[#10B981] shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <TrendingUp className="w-4 h-4 text-[#10B981]" />
            <span>Focus & App Rules</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('timeline')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
              activeTab === 'timeline'
                ? 'bg-white dark:bg-slate-900 text-[#0284C7] shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Clock className="w-4 h-4 text-[#0284C7]" />
            <span>Activity Timeline</span>
          </button>
        </div>
      </div>

      {/* Render ONLY the selected view separately */}
      {activeTab === 'sheets' && (
        <div>
          <TimesheetsView db={db} onCorrectTimesheet={onCorrectTimesheet} />
        </div>
      )}

      {activeTab === 'focus' && (
        <div>
          <ProductivityAnalysisView
            db={db}
            onUpdateIdleThreshold={onUpdateIdleThreshold}
            onUpdateCategoryProductivity={onUpdateCategoryProductivity}
            onAddCategoryRule={onAddCategoryRule}
            onDeleteCategoryRule={onDeleteCategoryRule}
          />
        </div>
      )}

      {activeTab === 'timeline' && (
        <div>
          <TimelineView db={db} />
        </div>
      )}
    </div>
  );
};
