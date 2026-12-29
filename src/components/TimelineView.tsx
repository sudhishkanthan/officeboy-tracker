import { businessDate, localParts } from '../utils/business-time';
import React, { useState, useMemo } from 'react';
import {
  Calendar,
  Clock,
  ChevronDown,
  ChevronUp,
  Filter,
  Activity,
  Layers,
  ZoomIn,
  ZoomOut,
  AppWindow,
  Eye,
  CheckCircle2,
  Coffee,
  AlertCircle,
  HelpCircle,
  Briefcase,
  Laptop,
  Cpu,
  ListOrdered,
  Check,
  Sparkles,
} from 'lucide-react';
import type { DatabaseState, TimelineEventType, ProductivityClassification } from '../types';
import { formatTime, formatDurationHMS } from '../utils/formatters';

interface TimelineViewProps {
  db: DatabaseState;
}

interface TimelineSegment {
  id: string;
  startSec: number; // Seconds from midnight 0..86400
  durationSec: number;
  type: 'Productive' | 'Neutral' | 'Unproductive' | 'Idle' | 'Break';
  label: string;
  detail: string;
  timeRangeStr: string;
}

const HOURS_LIST = [
  '12am', '1am', '2am', '3am', '4am', '5am', '6am', '7am', '8am', '9am', '10am', '11am',
  '12pm', '1pm', '2pm', '3pm', '4pm', '5pm', '6pm', '7pm', '8pm', '9pm', '10pm', '11pm',
];

function formatTimePillDuration(seconds: number): string {
  if (!seconds || seconds <= 0) return '0m';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0) return `${h}h`;
  if (m > 0) return `${m}m`;
  return `${seconds}s`;
}

function formatHourAmPm(sec: number): string {
  let hours = Math.floor(sec / 3600) % 24;
  const minutes = Math.floor((sec % 3600) / 60);
  const ampm = hours >= 12 ? 'pm' : 'am';
  hours = hours % 12;
  hours = hours ? hours : 12;
  const minStr = minutes < 10 ? '0' + minutes : String(minutes);
  return `${hours}:${minStr}${ampm}`;
}

function parseHourStringToSeconds(hourStr: string): number {
  const match = hourStr.match(/^(\d+)(am|pm)$/i);
  if (!match) return -1;
  let h = parseInt(match[1], 10);
  const isPm = match[2].toLowerCase() === 'pm';
  if (h === 12) h = isPm ? 12 : 0;
  else if (isPm) h += 12;
  return h * 3600;
}

export const TimelineView: React.FC<TimelineViewProps> = ({ db }) => {
  const todayStr = businessDate(Date.now(), db?.organization);
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [selectedHour, setSelectedHour] = useState<string>('All');
  const [selectedEmpFilter, setSelectedEmpFilter] = useState<string>('ALL');
  const [zoomMode, setZoomMode] = useState<'workHours' | 'fullDay'>('workHours');
  const [expandedBreakdown, setExpandedBreakdown] = useState<Record<string, boolean>>({});
  const [storylineMode, setStorylineMode] = useState<Record<string, 'categorized' | 'consolidated' | 'raw'>>({});
  const [storylineFilter, setStorylineFilter] = useState<Record<string, 'ALL' | 'Productive' | 'Neutral' | 'Unproductive' | 'IdleBreak'>>({});
  const [hoveredSeg, setHoveredSeg] = useState<{ seg: TimelineSegment; x: number; y: number } | null>(null);
  const [showEventLog, setShowEventLog] = useState<boolean>(false);

  const seconds = (hm: string) => Number(hm.split(':')[0]) * 3600 + Number(hm.split(':')[1]) * 60;
  const start = seconds(db.organization.workStartTime || '09:30');
  const end = seconds(db.organization.workEndTime || '18:30');
  const overnight = start > end;
  const hourPosition = (label: string) => {
    const value = parseHourStringToSeconds(label);
    return overnight && value < start ? value + 86400 : value;
  };
  const parseSecondsFromMidnight = (iso: string) => {
    const local = localParts(iso,db.organization);
    return local.minutes * 60 + local.seconds + (local.day > selectedDate ? 86400 : 0);
  };

  // Active employees
  const employeesToRender = useMemo(() => {
    const list = db.employees.filter((e) => e.employmentStatus === 'Active');
    if (selectedEmpFilter === 'ALL') return list;
    return list.filter((e) => e.id === selectedEmpFilter);
  }, [db.employees, selectedEmpFilter]);

  // Compute timeline data for each employee on selectedDate
  const employeeTimelines = useMemo(() => {
    return employeesToRender.map((emp) => {
      // 1. Gather all activity events for this employee on selectedDate
      const events = db.activityEvents
        .filter((ev) => ev.employeeId === emp.id && ev.date === selectedDate)
        .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

      // 2. Gather work session & timesheet for summary metrics
      const ws = db.workSessions.find((w) => w.employeeId === emp.id && w.date === selectedDate);
      const ts = db.timesheets.find((t) => t.employeeId === emp.id && t.date === selectedDate);
      const att = db.attendanceRecords.find((a) => a.employeeId === emp.id && a.date === selectedDate);

      const activeSec = ts?.activeSeconds ?? ws?.activeSeconds ?? att?.activeSeconds ?? 0;
      const idleSec = ts?.idleSeconds ?? ws?.idleSeconds ?? att?.idleSeconds ?? 0;
      const breakSec = ts?.breakSeconds ?? ws?.breakSeconds ?? att?.breakSeconds ?? 0;

      // 3. Application usages to derive productive vs neutral vs unproductive
      const appUsages = db.applicationUsages.filter(
        (u) => u.employeeId === emp.id && u.date === selectedDate
      );
      let prodSec = 0;
      let neutralSec = 0;
      let unprodSec = 0;

      appUsages.forEach((u) => {
        const lowerExe = (u.executableName || '').toLowerCase().trim();
        const lowerApp = (u.applicationName || '').toLowerCase().trim();

        // Tracker application is strictly Neutral
        const isTracker =
          lowerExe.includes('office boy') ||
          lowerExe.includes('officeboy') ||
          lowerExe.includes('telemetry-collector') ||
          lowerExe === 'electron.exe' ||
          lowerExe === 'electron' ||
          lowerApp.includes('office boy tracker');

        if (isTracker) {
          neutralSec += u.durationSeconds;
          return;
        }

        const rule = db.applicationCategories.find(
          (c) =>
            c.executableName.toLowerCase() === lowerExe ||
            (c.applicationName && c.applicationName.toLowerCase() === lowerApp)
        );

        const classification = rule ? rule.productivity : 'Neutral';

        if (classification === 'Productive') prodSec += u.durationSeconds;
        else if (classification === 'Nonproductive') unprodSec += u.durationSeconds;
        else neutralSec += u.durationSeconds;
      });

      const categorized = prodSec + neutralSec + unprodSec;
      if (activeSec > categorized) {
        neutralSec += activeSec - categorized;
      }

      // 4. Build timeline segments along the track
      const segments: TimelineSegment[] = [];

      if (events.length > 0) {
        let currentBlock: {
          startSec: number;
          durationSec: number;
          type: 'Productive' | 'Neutral' | 'Unproductive' | 'Idle' | 'Break';
          label: string;
          detail: string;
        } | null = null;

        for (const ev of events) {
          const sec = parseSecondsFromMidnight(ev.timestamp);
          const dur = Math.max(10, ev.durationSeconds || 10);

          let segType: 'Productive' | 'Neutral' | 'Unproductive' | 'Idle' | 'Break' = 'Neutral';
          if (ev.eventType === 'BREAK_STARTED' || ev.eventType === 'BREAK_ENDED') {
            segType = 'Break';
          } else if (ev.eventType === 'IDLE_STARTED') {
            segType = 'Idle';
          } else if (ev.applicationName || ev.executableName) {
            const lowerApp = (ev.applicationName || '').toLowerCase();
            const lowerExe = (ev.executableName || '').toLowerCase();

            const isTracker =
              lowerExe.includes('office boy') ||
              lowerExe.includes('officeboy') ||
              lowerExe.includes('telemetry-collector') ||
              lowerExe === 'electron.exe' ||
              lowerExe === 'electron' ||
              lowerApp.includes('office boy tracker');

            if (isTracker) {
              segType = 'Neutral';
            } else {
              const cat = db.applicationCategories.find(
                (c) =>
                  (lowerApp && c.applicationName.toLowerCase() === lowerApp) ||
                  (lowerExe && c.executableName.toLowerCase() === lowerExe)
              );
              if (cat?.productivity === 'Productive') segType = 'Productive';
              else if (cat?.productivity === 'Nonproductive') segType = 'Unproductive';
              else segType = 'Neutral';
            }
          }

          if (
            currentBlock &&
            currentBlock.type === segType &&
            Math.abs(currentBlock.startSec + currentBlock.durationSec - sec) <= 60
          ) {
            currentBlock.durationSec += dur;
          } else {
            if (currentBlock) {
              const startStr = formatHourAmPm(currentBlock.startSec);
              const endStr = formatHourAmPm(currentBlock.startSec + currentBlock.durationSec);
              segments.push({
                id: `seg_${segments.length}`,
                startSec: currentBlock.startSec,
                durationSec: currentBlock.durationSec,
                type: currentBlock.type,
                label: currentBlock.label,
                detail: currentBlock.detail,
                timeRangeStr: `${startStr} - ${endStr}`,
              });
            }
            currentBlock = {
              startSec: sec,
              durationSec: dur,
              type: segType,
              label: ev.applicationName || ev.description,
              detail: ev.description,
            };
          }
        }

        if (currentBlock) {
          const startStr = formatHourAmPm(currentBlock.startSec);
          const endStr = formatHourAmPm(currentBlock.startSec + currentBlock.durationSec);
          segments.push({
            id: `seg_${segments.length}`,
            startSec: currentBlock.startSec,
            durationSec: currentBlock.durationSec,
            type: currentBlock.type,
            label: currentBlock.label,
            detail: currentBlock.detail,
            timeRangeStr: `${startStr} - ${endStr}`,
          });
        }
      } else if (ws || ts || att) {
        // Fallback: If aggregated session exists for the date, plot session blocks
        const inIso = ws?.firstActivityAt || ws?.systemLoginAt || ts?.firstActivityAt || ts?.systemLoginAt;
        const outIso = ws?.lastActivityAt || ws?.systemLogoutAt || ts?.lastActivityAt || ts?.systemLogoutAt;

        if (inIso) {
          const startSec = parseSecondsFromMidnight(inIso);
          const totalDur = activeSec + idleSec + breakSec || 60;

          const primaryType: 'Productive' | 'Neutral' | 'Unproductive' =
            prodSec > neutralSec && prodSec > unprodSec
              ? 'Productive'
              : unprodSec > prodSec && unprodSec > neutralSec
              ? 'Unproductive'
              : 'Neutral';

          const endSec = outIso ? parseSecondsFromMidnight(outIso) : startSec + totalDur;
          const startStr = formatHourAmPm(startSec);
          const endStr = formatHourAmPm(endSec);

          segments.push({
            id: `seg_session_${emp.id}`,
            startSec,
            durationSec: Math.max(totalDur, endSec - startSec),
            type: primaryType,
            label: 'Shift Session',
            detail: `${emp.name} recorded session`,
            timeRangeStr: `${startStr} - ${endStr}`,
          });
        }
      }

      return {
        emp,
        productiveTime: formatTimePillDuration(prodSec),
        neutralTime: formatTimePillDuration(neutralSec),
        unproductiveTime: formatTimePillDuration(unprodSec),
        idleTime: formatTimePillDuration(idleSec),
        breakTime: formatTimePillDuration(breakSec),
        segments,
      };
    });
  }, [
    employeesToRender,
    selectedDate,
    db.activityEvents,
    db.workSessions,
    db.timesheets,
    db.attendanceRecords,
    db.applicationUsages,
    db.applicationCategories,
  ]);

  // Color helper for segment types
  const getSegmentBg = (type: TimelineSegment['type']) => {
    switch (type) {
      case 'Productive':
        return 'bg-[#10B981]'; // Emerald Green
      case 'Neutral':
        return 'bg-[#94A3B8]'; // Slate Gray
      case 'Unproductive':
        return 'bg-[#EF4444]'; // Red
      case 'Idle':
        return 'bg-[#F59E0B]'; // Amber Yellow
      case 'Break':
        return 'bg-[#F97316]'; // Orange
      default:
        return 'bg-[#94A3B8]';
    }
  };

  const getSegmentText = (type: TimelineSegment['type']) => {
    switch (type) {
      case 'Productive':
        return 'text-[#10B981]';
      case 'Neutral':
        return 'text-[#64748B]';
      case 'Unproductive':
        return 'text-[#EF4444]';
      case 'Idle':
        return 'text-[#D97706]';
      case 'Break':
        return 'text-[#EA580C]';
      default:
        return 'text-[#64748B]';
    }
  };

  const rangeStartSec = zoomMode === 'workHours' ? start : overnight ? start : 0;
  const rangeEndSec = zoomMode === 'workHours' ? end + (end <= start ? 86400 : 0) : rangeStartSec + 86400;
  const totalRangeSec = rangeEndSec - rangeStartSec;

  // Selected hour filter in seconds
  const selectedHourSec = selectedHour === 'All' ? -1 : hourPosition(selectedHour);

  return (
    <div className="space-y-6">
      {/* 1. Header & Controls: Legend + Zoom Mode + Date + Employee Filter */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Clock className="w-5 h-5 text-[#0284C7]" />
              <span>Activity Timeline</span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300 font-bold uppercase">
                {zoomMode === 'workHours' ? 'Scheduled work hours' : 'Full 24h View'}
              </span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Visual continuous timeline of employee applications, idle intervals, breaks, and productive focus throughout the day.
            </p>
          </div>

          {/* Zoom & View Mode Switcher */}
          <div className="flex items-center gap-2">
            <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setZoomMode('workHours')}
                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                  zoomMode === 'workHours'
                    ? 'bg-white dark:bg-slate-900 text-[#0284C7] shadow-xs'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <ZoomIn className="w-3.5 h-3.5" />
                <span>Work Hours ({db.organization.workStartTime} – {db.organization.workEndTime})</span>
              </button>
              <button
                type="button"
                onClick={() => setZoomMode('fullDay')}
                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                  zoomMode === 'fullDay'
                    ? 'bg-white dark:bg-slate-900 text-[#0284C7] shadow-xs'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <ZoomOut className="w-3.5 h-3.5" />
                <span>Full Day (24h)</span>
              </button>
            </div>
          </div>
        </div>

        {/* Legend Row & Date/Emp Picker */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          {/* Legend Badges */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
            <div className="flex items-center gap-1.5 px-3 py-1 rounded-full border border-emerald-200/80 bg-[#EAFBF1] dark:bg-emerald-950/40 text-[#10B981] text-xs font-bold select-none">
              <span className="w-2 h-2 rounded-full bg-[#10B981]" />
              <span>Productive Work</span>
            </div>

            <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F3F4F6] dark:bg-slate-800 text-[#4B5563] dark:text-slate-300 text-xs font-bold select-none">
              <span className="w-2 h-2 rounded-full bg-[#6B7280]" />
              <span>Neutral Work</span>
            </div>

            <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FDF2F2] dark:bg-rose-950/40 text-[#EF4444] text-xs font-bold select-none">
              <span className="w-2 h-2 rounded-full bg-[#EF4444]" />
              <span>Unproductive Work</span>
            </div>

            <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FEFCE8] dark:bg-amber-950/40 text-[#D97706] text-xs font-bold select-none">
              <span className="w-2 h-2 rounded-full bg-[#F59E0B]" />
              <span>Idle Interval</span>
            </div>

            <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FFF7ED] dark:bg-orange-950/40 text-[#F97316] text-xs font-bold select-none">
              <span className="w-2 h-2 rounded-full bg-[#F97316]" />
              <span>Rest Break</span>
            </div>
          </div>

          {/* Date Picker & Employee Selector */}
          <div className="flex items-center gap-2.5">
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="px-3 py-1.5 text-xs font-mono font-bold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white outline-none"
            />
            <select
              value={selectedEmpFilter}
              onChange={(e) => setSelectedEmpFilter(e.target.value)}
              className="px-3 py-1.5 text-xs font-bold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white outline-none"
            >
              <option value="ALL">All Employees</option>
              {db.employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Hour Scale Navigation Row */}
        <div className="overflow-x-auto pb-1 pt-2 flex items-center gap-2 sm:gap-2.5 text-xs font-medium text-slate-500 scrollbar-thin select-none">
          <button
            type="button"
            onClick={() => setSelectedHour('All')}
            className={`px-3.5 py-1 rounded-full font-bold text-xs transition-all cursor-pointer ${
              selectedHour === 'All'
                ? 'bg-[#0284C7] text-white shadow-xs'
                : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            All Hours
          </button>
          {HOURS_LIST.map((hr) => {
            const hrSec = hourPosition(hr);
            const isOutOfZoom =
              zoomMode === 'workHours' && (hrSec < rangeStartSec || hrSec > rangeEndSec);

            return (
              <button
                key={hr}
                type="button"
                onClick={() => setSelectedHour(hr)}
                className={`px-2 py-0.5 rounded-md text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
                  selectedHour === hr
                    ? 'bg-sky-100 dark:bg-sky-950 text-[#0284C7] font-extrabold ring-1 ring-[#0284C7]'
                    : isOutOfZoom
                    ? 'text-slate-300 dark:text-slate-700 hover:text-slate-500'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {hr}
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Employee Timeline Cards with Expanded Breakdown for Total Understandability */}
      <div className="space-y-5">
        {employeeTimelines.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center text-xs text-slate-500">
            No active employee records found for the selected filter.
          </div>
        ) : (
          employeeTimelines.map(
            ({ emp, productiveTime, neutralTime, unproductiveTime, idleTime, breakTime, segments }) => {
              const isBreakdownOpen = expandedBreakdown[emp.id] ?? true;

              // Filter segments if a specific hour is selected
              const visibleSegments =
                selectedHourSec < 0
                  ? segments
                  : segments.filter((seg) => {
                      const segEnd = seg.startSec + seg.durationSec;
                      return seg.startSec < selectedHourSec + 3600 && segEnd > selectedHourSec;
                    });

              // Group segments by application & category for simplified, understandable layout
              const appGroups = new Map<
                string,
                {
                  label: string;
                  type: TimelineSegment['type'];
                  totalSec: number;
                  sessionCount: number;
                  firstSec: number;
                  lastSec: number;
                  timeRanges: string[];
                }
              >();

              for (const seg of visibleSegments) {
                const key = `${seg.type}___${seg.label}`;
                const existing = appGroups.get(key);
                if (existing) {
                  existing.totalSec += seg.durationSec;
                  // Only count as a new session if gap between activities is greater than 3 minutes
                  if (seg.startSec - existing.lastSec > 180) {
                    existing.sessionCount += 1;
                  }
                  existing.firstSec = Math.min(existing.firstSec, seg.startSec);
                  existing.lastSec = Math.max(existing.lastSec, seg.startSec + seg.durationSec);
                  if (!existing.timeRanges.includes(seg.timeRangeStr)) {
                    existing.timeRanges.push(seg.timeRangeStr);
                  }
                } else {
                  appGroups.set(key, {
                    label: seg.label,
                    type: seg.type,
                    totalSec: seg.durationSec,
                    sessionCount: 1,
                    firstSec: seg.startSec,
                    lastSec: seg.startSec + seg.durationSec,
                    timeRanges: [seg.timeRangeStr],
                  });
                }
              }

              // Reconcile totalSec with recorded applicationUsages from database
              for (const group of appGroups.values()) {
                const dbUsage = db.applicationUsages.find(
                  (u) =>
                    u.employeeId === emp.id &&
                    u.date === selectedDate &&
                    (u.applicationName.toLowerCase() === group.label.toLowerCase() ||
                      u.executableName.toLowerCase().includes(group.label.toLowerCase()))
                );
                if (dbUsage && dbUsage.durationSeconds > group.totalSec) {
                  group.totalSec = dbUsage.durationSeconds;
                }
              }

              const categorizedApps = Array.from(appGroups.values()).sort(
                (a, b) => b.totalSec - a.totalSec
              );
              const totalTrackedSecsInStoryline =
                categorizedApps.reduce((acc, a) => acc + a.totalSec, 0) || 1;

              // Consolidated chronological storyline (merges consecutive intervals of same app)
              const consolidatedStoryline: Array<{
                id: string;
                label: string;
                type: TimelineSegment['type'];
                startSec: number;
                endSec: number;
                durationSec: number;
                timeRangeStr: string;
                count: number;
              }> = [];

              for (const seg of visibleSegments) {
                const last = consolidatedStoryline[consolidatedStoryline.length - 1];
                if (
                  last &&
                  last.label === seg.label &&
                  last.type === seg.type &&
                  Math.abs(seg.startSec - last.endSec) <= 180
                ) {
                  last.endSec = seg.startSec + seg.durationSec;
                  last.durationSec = last.endSec - last.startSec;
                  last.timeRangeStr = `${formatHourAmPm(last.startSec)} - ${formatHourAmPm(last.endSec)}`;
                  last.count += 1;
                } else {
                  consolidatedStoryline.push({
                    id: seg.id,
                    label: seg.label,
                    type: seg.type,
                    startSec: seg.startSec,
                    endSec: seg.startSec + seg.durationSec,
                    durationSec: seg.durationSec,
                    timeRangeStr: seg.timeRangeStr,
                    count: 1,
                  });
                }
              }

              const productiveCount = visibleSegments.filter((s) => s.type === 'Productive').length;
              const neutralCount = visibleSegments.filter((s) => s.type === 'Neutral').length;
              const unproductiveCount = visibleSegments.filter((s) => s.type === 'Unproductive').length;
              const idleBreakCount = visibleSegments.filter(
                (s) => s.type === 'Break' || s.type === 'Idle'
              ).length;

              const productiveApps = categorizedApps.filter((a) => a.type === 'Productive');
              const neutralApps = categorizedApps.filter((a) => a.type === 'Neutral');
              const unproductiveApps = categorizedApps.filter((a) => a.type === 'Unproductive');
              const idleBreakApps = categorizedApps.filter(
                (a) => a.type === 'Break' || a.type === 'Idle'
              );

              return (
                <div
                  key={emp.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4"
                >
                  {/* Employee Header Row */}
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <div className="relative">
                        <div className="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center font-bold text-slate-800 dark:text-slate-200 text-sm border border-slate-200 dark:border-slate-700">
                          {emp.name.charAt(0).toUpperCase()}
                        </div>
                        <div
                          className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-white dark:border-slate-900 ${
                            emp.currentStatus === 'Active'
                              ? 'bg-emerald-500'
                              : emp.currentStatus === 'Idle'
                              ? 'bg-amber-500'
                              : emp.currentStatus === 'On Break'
                              ? 'bg-sky-500'
                              : 'bg-slate-400'
                          }`}
                        />
                      </div>
                      <div>
                        <div className="font-extrabold text-slate-900 dark:text-white text-base">
                          {emp.name}
                        </div>
                        <div className="text-xs text-slate-400 font-mono">
                          {emp.employeeCode} · {emp.email}
                        </div>
                      </div>
                    </div>

                    {/* Summary Pills */}
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex items-center gap-1 px-3 py-1 rounded-full bg-[#EAFBF1] dark:bg-emerald-950/40 text-[#10B981] text-xs font-semibold">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
                        Productive: <span className="font-bold">{productiveTime}</span>
                      </div>

                      <div className="flex items-center gap-1 px-3 py-1 rounded-full bg-[#F3F4F6] dark:bg-slate-800 text-[#4B5563] dark:text-slate-300 text-xs font-semibold">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#6B7280]" />
                        Neutral: <span className="font-bold">{neutralTime}</span>
                      </div>

                      <div className="flex items-center gap-1 px-3 py-1 rounded-full bg-[#FEFCE8] dark:bg-amber-950/40 text-[#D97706] text-xs font-semibold">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B]" />
                        Idle: <span className="font-bold">{idleTime}</span>
                      </div>

                      <div className="flex items-center gap-1 px-3 py-1 rounded-full bg-[#FFF7ED] dark:bg-orange-950/40 text-[#F97316] text-xs font-semibold">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#F97316]" />
                        Break: <span className="font-bold">{breakTime}</span>
                      </div>
                    </div>
                  </div>

                  {/* Visual Timeline Track */}
                  <div className="space-y-1.5 pt-1">
                    <div className="relative w-full h-8 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden flex items-center border border-slate-200/70 dark:border-slate-700/60 shadow-inner">
                      {/* Hour selection marker highlight */}
                      {selectedHourSec >= 0 && (
                        <div
                          className="absolute top-0 bottom-0 bg-sky-400/25 border-x-2 border-sky-500 z-10 pointer-events-none"
                          style={{
                            left: `${Math.max(
                              0,
                              Math.min(100, ((selectedHourSec - rangeStartSec) / totalRangeSec) * 100)
                            )}%`,
                            width: `${Math.max(1, (3600 / totalRangeSec) * 100)}%`,
                          }}
                        />
                      )}

                      {/* Segments Plotted Along Track */}
                      {segments.map((seg) => {
                        const segEnd = seg.startSec + seg.durationSec;
                        // Clip segment to visible zoom range
                        const visStart = Math.max(rangeStartSec, seg.startSec);
                        const visEnd = Math.min(rangeEndSec, segEnd);
                        if (visEnd <= visStart) return null;

                        const leftPercent = Math.max(
                          0,
                          Math.min(100, ((visStart - rangeStartSec) / totalRangeSec) * 100)
                        );
                        const widthPercent = Math.max(
                          0.8,
                          Math.min(100 - leftPercent, ((visEnd - visStart) / totalRangeSec) * 100)
                        );

                        return (
                          <div
                            key={seg.id}
                            onMouseEnter={(e) => {
                              const rect = e.currentTarget.getBoundingClientRect();
                              setHoveredSeg({
                                seg,
                                x: rect.left + rect.width / 2,
                                y: rect.top,
                              });
                            }}
                            onMouseLeave={() => setHoveredSeg(null)}
                            className={`absolute top-0 bottom-0 ${getSegmentBg(
                              seg.type
                            )} transition-all hover:brightness-110 cursor-pointer border-r border-black/10`}
                            style={{
                              left: `${leftPercent}%`,
                              width: `${widthPercent}%`,
                            }}
                          />
                        );
                      })}
                    </div>

                    {/* Scale Labels Under Track */}
                    <div className="flex justify-between px-3 text-[11px] text-slate-400 dark:text-slate-500 font-mono select-none">
                      {zoomMode === 'workHours' ? (
                        <>
                          <span>08:00 AM</span>
                          <span>10:00 AM</span>
                          <span>12:00 PM</span>
                          <span>02:00 PM</span>
                          <span>04:00 PM</span>
                          <span>06:00 PM</span>
                          <span>08:00 PM</span>
                        </>
                      ) : (
                        <>
                          <span>12am</span>
                          <span>3am</span>
                          <span>6am</span>
                          <span>9am</span>
                          <span>12pm</span>
                          <span>3pm</span>
                          <span>6pm</span>
                          <span>9pm</span>
                          <span>12am</span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Toggle Activity Narrative Breakdown */}
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedBreakdown((prev) => ({
                            ...prev,
                            [emp.id]: !isBreakdownOpen,
                          }))
                        }
                        className="text-xs font-extrabold text-slate-800 dark:text-slate-200 hover:text-[#0284C7] flex items-center gap-2 cursor-pointer py-1"
                      >
                        <span className="flex items-center gap-1.5">
                          <Layers className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                          <span>Interval Sequence & Activity Storyline</span>
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-extrabold">
                            {visibleSegments.length} intervals · {categorizedApps.length} categorized apps
                          </span>
                        </span>
                        {isBreakdownOpen ? (
                          <ChevronUp className="w-4 h-4 text-slate-400" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-slate-400" />
                        )}
                      </button>

                      {isBreakdownOpen && (
                        <div className="flex flex-wrap items-center gap-1 text-[11px]">
                          {/* Mode Switcher */}
                          <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 mr-2">
                            <button
                              type="button"
                              onClick={() =>
                                setStorylineMode((prev) => ({ ...prev, [emp.id]: 'categorized' }))
                              }
                              className={`px-2 py-1 rounded-md font-bold transition-all cursor-pointer flex items-center gap-1 ${
                                (storylineMode[emp.id] || 'categorized') === 'categorized'
                                  ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-2xs'
                                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                              }`}
                            >
                              <AppWindow className="w-3 h-3" />
                              <span>By Category ({categorizedApps.length})</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setStorylineMode((prev) => ({ ...prev, [emp.id]: 'consolidated' }))
                              }
                              className={`px-2 py-1 rounded-md font-bold transition-all cursor-pointer flex items-center gap-1 ${
                                storylineMode[emp.id] === 'consolidated'
                                  ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-2xs'
                                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                              }`}
                            >
                              <ListOrdered className="w-3 h-3" />
                              <span>Consolidated ({consolidatedStoryline.length})</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setStorylineMode((prev) => ({ ...prev, [emp.id]: 'raw' }))
                              }
                              className={`px-2 py-1 rounded-md font-bold transition-all cursor-pointer flex items-center gap-1 ${
                                storylineMode[emp.id] === 'raw'
                                  ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-2xs'
                                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                              }`}
                            >
                              <span>Raw ({visibleSegments.length})</span>
                            </button>
                          </div>

                          {/* Quick Category Filter Pills */}
                          {(
                            [
                              { key: 'ALL', label: `All (${visibleSegments.length})` },
                              { key: 'Productive', label: `🟢 Productive (${productiveCount})` },
                              { key: 'Neutral', label: `⚪ Neutral (${neutralCount})` },
                              { key: 'Unproductive', label: `🔴 Non-Prod (${unproductiveCount})` },
                              { key: 'IdleBreak', label: `☕ Break & Idle (${idleBreakCount})` },
                            ] as const
                          ).map((f) => (
                            <button
                              key={f.key}
                              type="button"
                              onClick={() =>
                                setStorylineFilter((prev) => ({ ...prev, [emp.id]: f.key }))
                              }
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border transition-all cursor-pointer ${
                                (storylineFilter[emp.id] || 'ALL') === f.key
                                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 border-transparent shadow-2xs'
                                  : 'bg-white dark:bg-slate-900 text-slate-500 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                              }`}
                            >
                              {f.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Chronological Activity Content */}
                    {isBreakdownOpen && (
                      <div className="mt-3.5 space-y-4">
                        {visibleSegments.length === 0 ? (
                          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 text-center text-xs text-slate-400">
                            No recorded intervals in the selected view/hour filter.
                          </div>
                        ) : (storylineMode[emp.id] || 'categorized') === 'categorized' ? (
                          /* Mode 1: Categorized Apps View */
                          <div className="space-y-3">
                            {/* Productive Section */}
                            {((storylineFilter[emp.id] || 'ALL') === 'ALL' ||
                              storylineFilter[emp.id] === 'Productive') &&
                              productiveApps.length > 0 && (
                                <div className="p-3.5 rounded-2xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/80 dark:border-emerald-800/60 space-y-2.5">
                                  <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-2">
                                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                                      <span className="text-xs font-extrabold text-emerald-900 dark:text-emerald-200 uppercase tracking-wider">
                                        Productive Software
                                      </span>
                                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300 font-bold">
                                        {productiveApps.length} {productiveApps.length === 1 ? 'App' : 'Apps'}
                                      </span>
                                    </div>
                                    <span className="text-xs font-mono font-bold text-emerald-700 dark:text-emerald-300">
                                      {productiveTime} Total
                                    </span>
                                  </div>

                                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                                    {productiveApps.map((app) => (
                                      <div
                                        key={app.label}
                                        className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200/70 dark:border-emerald-900/50 shadow-2xs space-y-2 text-xs"
                                      >
                                        <div className="flex items-start justify-between gap-2">
                                          <div className="font-extrabold text-slate-900 dark:text-white truncate">
                                            {app.label}
                                          </div>
                                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 shrink-0">
                                            Productive
                                          </span>
                                        </div>

                                        <div className="flex items-center justify-between text-[11px] font-mono text-slate-500">
                                          <span>{formatTimePillDuration(app.totalSec)}</span>
                                          <span>{app.sessionCount} {app.sessionCount === 1 ? 'session' : 'sessions'}</span>
                                        </div>

                                        <div className="space-y-1">
                                          <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                                            <div
                                              className="h-full bg-emerald-500 rounded-full"
                                              style={{
                                                width: `${Math.min(
                                                  100,
                                                  Math.round((app.totalSec / totalTrackedSecsInStoryline) * 100)
                                                )}%`,
                                              }}
                                            />
                                          </div>
                                          <div className="flex justify-between text-[10px] font-mono text-slate-400">
                                            <span>Active span:</span>
                                            <span>
                                              {formatHourAmPm(app.firstSec)} → {formatHourAmPm(app.lastSec)}
                                            </span>
                                          </div>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}

                            {/* Neutral Section */}
                            {((storylineFilter[emp.id] || 'ALL') === 'ALL' ||
                              storylineFilter[emp.id] === 'Neutral') &&
                              neutralApps.length > 0 && (
                                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700/80 space-y-2.5">
                                  <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-2">
                                      <span className="w-2.5 h-2.5 rounded-full bg-slate-400" />
                                      <span className="text-xs font-extrabold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                                        Neutral & Operational Tools
                                      </span>
                                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold">
                                        {neutralApps.length} {neutralApps.length === 1 ? 'App' : 'Apps'}
                                      </span>
                                    </div>
                                    <span className="text-xs font-mono font-bold text-slate-600 dark:text-slate-400">
                                      {neutralTime} Total
                                    </span>
                                  </div>

                                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                                    {neutralApps.map((app) => (
                                      <div
                                        key={app.label}
                                        className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xs space-y-2 text-xs"
                                      >
                                        <div className="flex items-start justify-between gap-2">
                                          <div className="font-extrabold text-slate-900 dark:text-white truncate">
                                            {app.label}
                                          </div>
                                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 shrink-0">
                                            Neutral
                                          </span>
                                        </div>

                                        <div className="flex items-center justify-between text-[11px] font-mono text-slate-500">
                                          <span>{formatTimePillDuration(app.totalSec)}</span>
                                          <span>{app.sessionCount} {app.sessionCount === 1 ? 'session' : 'sessions'}</span>
                                        </div>

                                        <div className="space-y-1">
                                          <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                                            <div
                                              className="h-full bg-slate-400 rounded-full"
                                              style={{
                                                width: `${Math.min(
                                                  100,
                                                  Math.round((app.totalSec / totalTrackedSecsInStoryline) * 100)
                                                )}%`,
                                              }}
                                            />
                                          </div>
                                          <div className="flex justify-between text-[10px] font-mono text-slate-400">
                                            <span>Active span:</span>
                                            <span>
                                              {formatHourAmPm(app.firstSec)} → {formatHourAmPm(app.lastSec)}
                                            </span>
                                          </div>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}

                            {/* Non-Productive Section */}
                            {((storylineFilter[emp.id] || 'ALL') === 'ALL' ||
                              storylineFilter[emp.id] === 'Unproductive') &&
                              unproductiveApps.length > 0 && (
                                <div className="p-3.5 rounded-2xl bg-rose-50/50 dark:bg-rose-950/20 border border-rose-200/80 dark:border-rose-800/60 space-y-2.5">
                                  <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-2">
                                      <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                                      <span className="text-xs font-extrabold text-rose-900 dark:text-rose-200 uppercase tracking-wider">
                                        Non-Productive Applications
                                      </span>
                                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-rose-100 dark:bg-rose-900/60 text-rose-800 dark:text-rose-300 font-bold">
                                        {unproductiveApps.length} {unproductiveApps.length === 1 ? 'App' : 'Apps'}
                                      </span>
                                    </div>
                                    <span className="text-xs font-mono font-bold text-rose-700 dark:text-rose-300">
                                      {unproductiveTime} Total
                                    </span>
                                  </div>

                                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                                    {unproductiveApps.map((app) => (
                                      <div
                                        key={app.label}
                                        className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-rose-200/70 dark:border-rose-900/50 shadow-2xs space-y-2 text-xs"
                                      >
                                        <div className="flex items-start justify-between gap-2">
                                          <div className="font-extrabold text-slate-900 dark:text-white truncate">
                                            {app.label}
                                          </div>
                                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 dark:bg-rose-950/80 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 shrink-0">
                                            Non-Productive
                                          </span>
                                        </div>

                                        <div className="flex items-center justify-between text-[11px] font-mono text-slate-500">
                                          <span>{formatTimePillDuration(app.totalSec)}</span>
                                          <span>{app.sessionCount} {app.sessionCount === 1 ? 'session' : 'sessions'}</span>
                                        </div>

                                        <div className="space-y-1">
                                          <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                                            <div
                                              className="h-full bg-rose-500 rounded-full"
                                              style={{
                                                width: `${Math.min(
                                                  100,
                                                  Math.round((app.totalSec / totalTrackedSecsInStoryline) * 100)
                                                )}%`,
                                              }}
                                            />
                                          </div>
                                          <div className="flex justify-between text-[10px] font-mono text-slate-400">
                                            <span>Active span:</span>
                                            <span>
                                              {formatHourAmPm(app.firstSec)} → {formatHourAmPm(app.lastSec)}
                                            </span>
                                          </div>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}

                            {/* Breaks & Inactivity Section */}
                            {((storylineFilter[emp.id] || 'ALL') === 'ALL' ||
                              storylineFilter[emp.id] === 'IdleBreak') &&
                              idleBreakApps.length > 0 && (
                                <div className="p-3.5 rounded-2xl bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-800/60 space-y-2.5">
                                  <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-2">
                                      <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                                      <span className="text-xs font-extrabold text-amber-900 dark:text-amber-200 uppercase tracking-wider">
                                        Breaks & Idle Time
                                      </span>
                                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-300 font-bold">
                                        {idleBreakApps.length} {idleBreakApps.length === 1 ? 'Item' : 'Items'}
                                      </span>
                                    </div>
                                    <span className="text-xs font-mono font-bold text-amber-700 dark:text-amber-300">
                                      Idle: {idleTime} · Break: {breakTime}
                                    </span>
                                  </div>

                                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                                    {idleBreakApps.map((app) => (
                                      <div
                                        key={app.label}
                                        className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-amber-200/70 dark:border-amber-900/50 shadow-2xs space-y-2 text-xs"
                                      >
                                        <div className="flex items-start justify-between gap-2">
                                          <div className="font-extrabold text-slate-900 dark:text-white truncate">
                                            {app.label}
                                          </div>
                                          <span
                                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${
                                              app.type === 'Break'
                                                ? 'bg-orange-100 dark:bg-orange-950/80 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-800'
                                                : 'bg-amber-100 dark:bg-amber-950/80 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                                            }`}
                                          >
                                            {app.type}
                                          </span>
                                        </div>

                                        <div className="flex items-center justify-between text-[11px] font-mono text-slate-500">
                                          <span>{formatTimePillDuration(app.totalSec)}</span>
                                          <span>{app.sessionCount} {app.sessionCount === 1 ? 'period' : 'periods'}</span>
                                        </div>

                                        <div className="space-y-1">
                                          <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                                            <div
                                              className="h-full bg-amber-500 rounded-full"
                                              style={{
                                                width: `${Math.min(
                                                  100,
                                                  Math.round((app.totalSec / totalTrackedSecsInStoryline) * 100)
                                                )}%`,
                                              }}
                                            />
                                          </div>
                                          <div className="flex justify-between text-[10px] font-mono text-slate-400">
                                            <span>Span:</span>
                                            <span>
                                              {formatHourAmPm(app.firstSec)} → {formatHourAmPm(app.lastSec)}
                                            </span>
                                          </div>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}
                          </div>
                        ) : (storylineMode[emp.id] || 'categorized') === 'consolidated' ? (
                          /* Mode 2: Consolidated Chronological Storyline */
                          <div className="space-y-2">
                            {consolidatedStoryline
                              .filter((seg) => {
                                const filter = storylineFilter[emp.id] || 'ALL';
                                if (filter === 'ALL') return true;
                                if (filter === 'IdleBreak') return seg.type === 'Break' || seg.type === 'Idle';
                                return seg.type === filter;
                              })
                              .map((seg, idx) => (
                                <div
                                  key={seg.id || idx}
                                  className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-2xs flex items-center justify-between gap-3 text-xs hover:border-blue-300 dark:hover:border-blue-700 transition-colors"
                                >
                                  <div className="flex items-center gap-3 min-w-0">
                                    <div className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 font-mono text-[11px] font-bold text-slate-700 dark:text-slate-300 shrink-0">
                                      {seg.timeRangeStr}
                                    </div>
                                    <div className="flex items-center gap-2 min-w-0">
                                      <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${getSegmentBg(seg.type)}`} />
                                      <span className="font-extrabold text-slate-900 dark:text-white truncate">
                                        {seg.label}
                                      </span>
                                      {seg.count > 1 && (
                                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 font-bold shrink-0">
                                          {seg.count} merged intervals
                                        </span>
                                      )}
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-2 shrink-0">
                                    <span className="font-mono font-bold text-slate-700 dark:text-slate-300">
                                      {formatTimePillDuration(seg.durationSec)}
                                    </span>
                                    <span
                                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                                        seg.type === 'Productive'
                                          ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                          : seg.type === 'Unproductive'
                                          ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                                          : seg.type === 'Break'
                                          ? 'bg-orange-50 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-800'
                                          : seg.type === 'Idle'
                                          ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                                      }`}
                                    >
                                      {seg.type}
                                    </span>
                                  </div>
                                </div>
                              ))}
                          </div>
                        ) : (
                          /* Mode 3: Raw Individual Intervals */
                          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                            {visibleSegments
                              .filter((seg) => {
                                const filter = storylineFilter[emp.id] || 'ALL';
                                if (filter === 'ALL') return true;
                                if (filter === 'IdleBreak') return seg.type === 'Break' || seg.type === 'Idle';
                                return seg.type === filter;
                              })
                              .map((seg) => (
                                <div
                                  key={seg.id}
                                  className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 flex items-start justify-between gap-2 text-xs"
                                >
                                  <div className="space-y-1 min-w-0">
                                    <div className="flex items-center gap-1.5">
                                      <span
                                        className={`w-2 h-2 rounded-full shrink-0 ${getSegmentBg(
                                          seg.type
                                        )}`}
                                      />
                                      <span className="font-extrabold text-slate-900 dark:text-white truncate">
                                        {seg.label}
                                      </span>
                                    </div>
                                    <div className="text-[11px] font-mono text-slate-500 flex items-center gap-1">
                                      <Clock className="w-3 h-3 text-slate-400" />
                                      <span>{seg.timeRangeStr}</span>
                                      <span>·</span>
                                      <span className="font-bold text-slate-700 dark:text-slate-300">
                                        {formatTimePillDuration(seg.durationSec)}
                                      </span>
                                    </div>
                                  </div>

                                  <span
                                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 border ${
                                      seg.type === 'Productive'
                                        ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                        : seg.type === 'Unproductive'
                                        ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                                        : seg.type === 'Break'
                                        ? 'bg-orange-50 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-800'
                                        : seg.type === 'Idle'
                                        ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                                    }`}
                                  >
                                    {seg.type}
                                  </span>
                                </div>
                              ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            }
          )
        )}
      </div>

      {/* Floating Hover Popover / Tooltip */}
      {hoveredSeg && (
        <div
          className="fixed z-50 pointer-events-none transform -translate-x-1/2 -translate-y-full mb-2 bg-slate-900 text-white rounded-xl shadow-2xl p-3 text-xs space-y-1 border border-white/20 min-w-[200px]"
          style={{
            left: `${hoveredSeg.x}px`,
            top: `${hoveredSeg.y - 8}px`,
          }}
        >
          <div className="flex items-center justify-between gap-2 pb-1 border-b border-white/10">
            <span className="font-extrabold text-sm">{hoveredSeg.seg.label}</span>
            <span
              className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded uppercase ${getSegmentBg(
                hoveredSeg.seg.type
              )} text-slate-900`}
            >
              {hoveredSeg.seg.type}
            </span>
          </div>
          <div className="font-mono text-[11px] text-[#FACC15] flex items-center gap-1.5 pt-0.5">
            <Clock className="w-3 h-3" />
            <span>{hoveredSeg.seg.timeRangeStr}</span>
            <span>({formatTimePillDuration(hoveredSeg.seg.durationSec)})</span>
          </div>
          {hoveredSeg.seg.detail && hoveredSeg.seg.detail !== hoveredSeg.seg.label && (
            <div className="text-[10px] text-slate-300 line-clamp-2">
              {hoveredSeg.seg.detail}
            </div>
          )}
        </div>
      )}

      {/* 3. Detailed Event Stream & Forensic Log */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs">
        <button
          type="button"
          onClick={() => setShowEventLog(!showEventLog)}
          className="w-full px-5 py-3.5 flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50/60 dark:hover:bg-slate-800/50 cursor-pointer transition-colors"
        >
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#0284C7]" />
            <span>Detailed Event Stream & Forensic Activity Log ({db.activityEvents.length})</span>
          </div>
          {showEventLog ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>

        {showEventLog && (
          <div className="p-5 border-t border-slate-100 dark:border-slate-800 space-y-3">
            {db.activityEvents.length === 0 ? (
              <div className="text-center py-6 text-xs text-slate-500">
                No activity events recorded yet.
              </div>
            ) : (
              <div className="space-y-2 max-h-96 overflow-y-auto pr-1 text-xs font-mono">
                {db.activityEvents.slice(0, 100).map((ev) => {
                  const emp = db.employees.find((e) => e.id === ev.employeeId);
                  return (
                    <div
                      key={ev.id}
                      className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-900 dark:text-white">
                          {formatTime(ev.timestamp, db?.organization.timezone)}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="text-[#0284C7] font-semibold">{ev.eventType}</span>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-700 dark:text-slate-300">
                          {emp ? emp.name : ev.employeeId}: {ev.description}
                        </span>
                      </div>
                      {ev.applicationName && (
                        <span className="px-2 py-0.5 rounded bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 text-[10px]">
                          {ev.applicationName}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
