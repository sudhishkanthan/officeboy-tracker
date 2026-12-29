import { businessDate } from '../utils/business-time';
import React, { useState } from 'react';
import {
  FileText,
  Printer,
  X,
  Clock,
  Briefcase,
  Hourglass,
  Calendar,
  Layers,
  Laptop,
  CheckCircle2,
  ChevronDown,
  Download,
} from 'lucide-react';
import type { Employee, AttendanceRecord, WorkSession, Timesheet, ApplicationUsage, DatabaseState } from '../types';
import { formatTimeShort, formatDuration } from '../utils/formatters';
import { REPORT_CARD_BG_DATA_URL } from '../assets/reportCardBackground';

interface EmployeeDayReportCardProps {
  isOpen: boolean;
  onClose: () => void;
  employee: Employee;
  allEmployees?: Employee[];
  onSelectEmployee?: (emp: Employee) => void;
  attendanceRecord?: AttendanceRecord | null;
  workSession?: WorkSession | null;
  timesheet?: Timesheet | null;
  appUsages?: ApplicationUsage[];
  db?: DatabaseState | null;
  organizationName?: string;
  initialDate?: string;
}

function formatUsDate(isoDateStr: string): string {
  try {
    if (!isoDateStr) return new Date().toLocaleDateString('en-US');
    const [y, m, d] = isoDateStr.split('-');
    if (y && m && d) {
      return `${parseInt(m, 10)}/${parseInt(d, 10)}/${y}`;
    }
  } catch { }
  return isoDateStr;
}

function formatHM(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) {
    return `${h}h ${m}m`;
  }
  if (m > 0) {
    return `${m}m ${sec > 0 ? `${sec}s` : ''}`.trim();
  }
  return `${sec}s`;
}

export const EmployeeDayReportCard: React.FC<EmployeeDayReportCardProps> = ({
  isOpen,
  onClose,
  employee: initialEmployee,
  allEmployees = [],
  onSelectEmployee,
  attendanceRecord: initialAttendance,
  workSession: initialWorkSession,
  timesheet: initialTimesheet,
  appUsages = [],
  db,
  organizationName = 'SRI RAJALAKSHMI ACCOUNTS',
  initialDate,
}) => {
  const [selectedDate, setSelectedDate] = useState<string>(
    initialDate || businessDate(Date.now(), db?.organization)
  );
  const [currentEmpId, setCurrentEmpId] = useState<string>(initialEmployee?.id || '');
  const [cardMode, setCardMode] = useState<'poster' | 'details'>('poster');

  if (!isOpen) return null;

  // Derive current employee from state or props
  const employee = (allEmployees.length > 0
    ? allEmployees.find((e) => e.id === currentEmpId)
    : initialEmployee) || initialEmployee;

  if (!employee) return null;

  // Derive records for this employee on selected date from db if available
  const attendanceRecord = db
    ? db.attendanceRecords.find((a) => a.employeeId === employee.id && a.date === selectedDate)
    : initialAttendance;

  const workSession = db
    ? db.workSessions.find((w) => w.employeeId === employee.id && w.date === selectedDate)
    : initialWorkSession;

  const timesheet = db
    ? db.timesheets.find((t) => t.employeeId === employee.id && t.date === selectedDate)
    : initialTimesheet;

  const activeSec = workSession?.activeSeconds ?? attendanceRecord?.activeSeconds ?? timesheet?.activeSeconds ?? 0;
  const idleSec = workSession?.idleSeconds ?? attendanceRecord?.idleSeconds ?? timesheet?.idleSeconds ?? 0;
  const breakSec = attendanceRecord?.breakSeconds ?? timesheet?.breakSeconds ?? 0;
  const totalSec = attendanceRecord?.totalTrackedSeconds ?? timesheet?.totalTrackedSeconds ?? (activeSec + idleSec);

  // Calculate productive duration from appUsages
  const dayApps = (db?.applicationUsages || appUsages || []).filter(
    (u) => u.employeeId === employee.id && u.date === selectedDate
  );

  let calculatedProdSec = 0;
  dayApps.forEach((u) => {
    if (u.productivity === 'Productive') {
      calculatedProdSec += u.durationSeconds;
    }
  });

  // Production timing: use configured productive duration or fallback to active work time
  const prodSec = calculatedProdSec > 0 ? calculatedProdSec : activeSec;

  const productivityRate = totalSec > 0 ? Math.min(100, Math.round((prodSec / totalSec) * 100)) : 0;

  const punchIn = attendanceRecord?.firstLoginAt || workSession?.systemLoginAt || timesheet?.systemLoginAt;
  const punchOut = attendanceRecord?.lastLogoutAt || workSession?.systemLogoutAt || timesheet?.systemLogoutAt;

  const companyTitle = (
    organizationName ||
    db?.organization?.name ||
    'SRI RAJALAKSHMI ACCOUNTS'
  ).toUpperCase();

  const employeeTitle = (employee.name || 'SUDHISH M').toUpperCase();
  const [exportingPng, setExportingPng] = useState(false);

  const handlePrint = () => {
    window.print();
  };

  const handleExportPng = async () => {
    setExportingPng(true);
    try {
      const canvas = document.createElement('canvas');
      const width = 1200;
      const height = 1600;
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // 1. Draw Background Layer 0
      const bgImg = new Image();
      bgImg.crossOrigin = 'anonymous';
      await new Promise<void>((resolve) => {
        bgImg.onload = () => resolve();
        bgImg.onerror = () => resolve();
        bgImg.src = REPORT_CARD_BG_DATA_URL;
      });

      if (bgImg.width > 0) {
        ctx.drawImage(bgImg, 0, 0, width, height);
      } else {
        const grad = ctx.createLinearGradient(0, 0, width, height);
        grad.addColorStop(0, '#0284c7');
        grad.addColorStop(0.5, '#0369a1');
        grad.addColorStop(1, '#0c4a6e');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);
      }

      // Rounded rectangle drawer
      const drawRoundRect = (x: number, y: number, w: number, h: number, r: number, fillColor: string, strokeColor?: string) => {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + r);
        ctx.lineTo(x + w, y + h - r);
        ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        ctx.lineTo(x + r, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - r);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
        ctx.closePath();
        ctx.fillStyle = fillColor;
        ctx.fill();
        if (strokeColor) {
          ctx.strokeStyle = strokeColor;
          ctx.lineWidth = 2;
          ctx.stroke();
        }
        ctx.restore();
      };

      // Pill drawer
      const drawPill = (text: string, x: number, y: number, textColor: string, bgColor: string, strokeColor: string) => {
        ctx.save();
        ctx.font = 'bold 20px monospace';
        const metrics = ctx.measureText(text);
        const padX = 16;
        const pillW = metrics.width + padX * 2;
        const pillH = 32;
        drawRoundRect(x - pillW, y, pillW, pillH, 16, bgColor, strokeColor);
        ctx.fillStyle = textColor;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, x - pillW + padX, y + pillH / 2);
        ctx.restore();
      };

      // 2. Draw Header
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
      ctx.shadowBlur = 8;
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 48px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(companyTitle, 80, 110);

      ctx.fillStyle = '#CFFAFE';
      ctx.font = 'bold 22px monospace';
      ctx.letterSpacing = '2px';
      ctx.fillText('WORKFORCE DAILY PERFORMANCE SCORECARD', 80, 150);
      ctx.restore();

      // 3. Draw KPI Cards
      const cardX = 80;
      const cardW = width - 160; // 1040px wide
      const cardH = 170;

      // Card 1: Production Timing
      const c1Y = 240;
      drawRoundRect(cardX, c1Y, cardW, cardH, 24, 'rgba(255, 255, 255, 0.14)', 'rgba(255, 255, 255, 0.28)');
      ctx.save();
      ctx.fillStyle = '#A5F3FC';
      ctx.font = '900 24px sans-serif';
      ctx.fillText('PRODUCTION TIMING', cardX + 32, c1Y + 45);
      drawPill('PRODUCTIVE WORK', cardX + cardW - 32, c1Y + 24, '#FFFFFF', 'rgba(6, 182, 212, 0.35)', 'rgba(103, 232, 249, 0.5)');
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 64px monospace';
      ctx.fillText(formatHM(prodSec), cardX + 32, c1Y + 115);
      ctx.fillStyle = 'rgba(207, 250, 254, 0.85)';
      ctx.font = '500 20px sans-serif';
      ctx.fillText('Focused Software & Operational Time', cardX + 32, c1Y + 148);
      ctx.restore();

      // Card 2: Idle Time
      const c2Y = c1Y + cardH + 30; // 440
      drawRoundRect(cardX, c2Y, cardW, cardH, 24, 'rgba(255, 255, 255, 0.14)', 'rgba(255, 255, 255, 0.28)');
      ctx.save();
      ctx.fillStyle = '#FDE047';
      ctx.font = '900 24px sans-serif';
      ctx.fillText('IDLE TIME', cardX + 32, c2Y + 45);
      drawPill('STANDBY', cardX + cardW - 32, c2Y + 24, '#FFFFFF', 'rgba(234, 179, 8, 0.35)', 'rgba(253, 224, 71, 0.5)');
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 64px monospace';
      ctx.fillText(formatHM(idleSec), cardX + 32, c2Y + 115);
      ctx.fillStyle = 'rgba(254, 243, 199, 0.85)';
      ctx.font = '500 20px sans-serif';
      ctx.fillText('No Keyboard or Mouse Activity Recorded', cardX + 32, c2Y + 148);
      ctx.restore();

      // Card 3: Total Time
      const c3Y = c2Y + cardH + 30; // 640
      drawRoundRect(cardX, c3Y, cardW, cardH, 24, 'rgba(255, 255, 255, 0.14)', 'rgba(255, 255, 255, 0.28)');
      ctx.save();
      ctx.fillStyle = '#6EE7B7';
      ctx.font = '900 24px sans-serif';
      ctx.fillText('TOTAL TIME', cardX + 32, c3Y + 45);
      drawPill('SHIFT TOTAL', cardX + cardW - 32, c3Y + 24, '#FFFFFF', 'rgba(16, 185, 129, 0.35)', 'rgba(110, 231, 183, 0.5)');
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 64px monospace';
      ctx.fillText(formatHM(totalSec || (activeSec + idleSec)), cardX + 32, c3Y + 115);
      ctx.fillStyle = 'rgba(209, 250, 229, 0.85)';
      ctx.font = '500 20px sans-serif';
      ctx.fillText(`Total Tracked Workplace Duration (${productivityRate}% Productivity)`, cardX + 32, c3Y + 148);
      ctx.restore();

      // Shift Punch Times Quick Bar
      const qY = c3Y + cardH + 30; // 840
      const qW = (cardW - 24) / 2;
      const qH = 100;
      drawRoundRect(cardX, qY, qW, qH, 18, 'rgba(255, 255, 255, 0.12)', 'rgba(255, 255, 255, 0.22)');
      ctx.save();
      ctx.fillStyle = '#CFFAFE';
      ctx.font = 'bold 18px sans-serif';
      ctx.fillText('SHIFT IN', cardX + 24, qY + 36);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 32px monospace';
      ctx.fillText(punchIn ? formatTimeShort(punchIn, db?.organization.timezone) : '--:--', cardX + 24, qY + 76);
      ctx.restore();

      drawRoundRect(cardX + qW + 24, qY, qW, qH, 18, 'rgba(255, 255, 255, 0.12)', 'rgba(255, 255, 255, 0.22)');
      ctx.save();
      ctx.fillStyle = '#CFFAFE';
      ctx.font = 'bold 18px sans-serif';
      ctx.fillText('SHIFT OUT', cardX + qW + 48, qY + 36);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 32px monospace';
      ctx.fillText(punchOut ? formatTimeShort(punchOut, db?.organization.timezone) : (activeSec > 0 ? 'In Progress' : '--:--'), cardX + qW + 48, qY + 76);
      ctx.restore();

      // 4. Elevated Footer (leaves ~170px clear space at the bottom, matching original template)
      const footY = 1370;
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
      ctx.shadowBlur = 8;
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 38px monospace';
      ctx.textAlign = 'left';
      ctx.fillText(formatUsDate(selectedDate), 80, footY);

      ctx.font = '900 68px sans-serif';
      ctx.fillText(employeeTitle, 80, footY + 74);

      if (employee.employeeCode) {
        ctx.fillStyle = '#CFFAFE';
        ctx.font = 'bold 24px monospace';
        ctx.fillText(`EMP ID: ${employee.employeeCode}`, 80, footY + 116);
      }
      ctx.restore();

      // Download PNG trigger
      canvas.toBlob((blob) => {
        if (!blob) return;
        const fileName = `Report-Card-${employee.name.replace(/\s+/g, '_')}-${selectedDate}.png`;
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 2000);
      }, 'image/png');
    } catch (err) {
      console.error('PNG export error:', err);
    } finally {
      setExportingPng(false);
    }
  };

  const handleEmployeeChange = (empId: string) => {
    setCurrentEmpId(empId);
    if (onSelectEmployee && allEmployees) {
      const found = allEmployees.find((e) => e.id === empId);
      if (found) onSelectEmployee(found);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-150 select-none overflow-y-auto">
      <div className="flex flex-col items-center max-w-xl w-full my-auto">
        {/* Top Control Bar (Hidden in Print) */}
        <div className="w-full bg-slate-900/90 border border-slate-700/80 rounded-2xl p-3 mb-3 shadow-xl flex flex-wrap items-center justify-between gap-2.5 print:hidden text-xs">
          <div className="flex items-center gap-2 flex-wrap">
            {allEmployees.length > 1 && (
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-slate-400 text-[11px]">Staff:</span>
                <select
                  value={employee.id}
                  onChange={(e) => handleEmployeeChange(e.target.value)}
                  className="px-2.5 py-1 rounded-lg border border-slate-700 bg-slate-800 font-bold text-white text-xs cursor-pointer focus:outline-none focus:border-[#FACC15]"
                >
                  {allEmployees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name} ({emp.employeeCode})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex items-center gap-1.5">
              <span className="font-bold text-slate-400 text-[11px]">Date:</span>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="px-2 py-1 rounded-lg border border-slate-700 bg-slate-800 font-mono font-bold text-xs text-white cursor-pointer focus:outline-none focus:border-[#FACC15]"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center bg-slate-800 p-0.5 rounded-lg border border-slate-700">
              <button
                type="button"
                onClick={() => setCardMode('poster')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all cursor-pointer ${cardMode === 'poster'
                    ? 'bg-[#15437E] text-white shadow-xs'
                    : 'text-slate-400 hover:text-white'
                  }`}
              >
                Poster Card
              </button>
              <button
                type="button"
                onClick={() => setCardMode('details')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all cursor-pointer ${cardMode === 'details'
                    ? 'bg-[#15437E] text-white shadow-xs'
                    : 'text-slate-400 hover:text-white'
                  }`}
              >
                App Details
              </button>
            </div>

            <button
              type="button"
              onClick={handleExportPng}
              disabled={exportingPng}
              title="Download High-Resolution PNG Image"
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold flex items-center gap-1.5 text-xs transition-colors cursor-pointer shadow-sm disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{exportingPng ? 'Exporting...' : 'Download PNG'}</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              title="Print Report Card / Save as PDF"
              className="px-3 py-1.5 rounded-lg bg-[#FACC15] hover:bg-[#EAB308] text-[#0F294A] font-extrabold flex items-center gap-1.5 text-xs transition-colors cursor-pointer shadow-sm"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print / PDF</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-600/80 text-slate-400 hover:text-white transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* ========================================================================= */}
        {/* OFFICIAL DAY REPORT CARD (MATCHES USER REFERENCED IMAGE & LAYER 0.PNG)     */}
        {/* ========================================================================= */}
        <div
          id="printable-report-card"
          className="w-full max-w-[460px] aspect-[3/4] rounded-2xl shadow-2xl overflow-hidden border border-white/20 p-6 sm:p-8 pb-14 sm:pb-16 flex flex-col justify-between text-white relative select-none print:shadow-none print:m-0 print:w-full print:max-w-none print:aspect-auto print:border-none"
          style={{
            backgroundImage: `url(${REPORT_CARD_BG_DATA_URL})`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
            backgroundRepeat: 'no-repeat',
            backgroundColor: '#0284c7',
          }}
        >
          {/* TOP LEFT: COMPANY / WORKPLACE TITLE */}
          <div className="text-left z-10">
            <h1 className="text-lg sm:text-xl font-black uppercase tracking-wider text-white drop-shadow-md font-sans">
              {companyTitle}
            </h1>
            <div className="text-[10px] font-extrabold uppercase tracking-widest text-cyan-100/90 font-mono mt-0.5">
              Workforce Daily Performance Scorecard
            </div>
          </div>

          {/* CENTER: REPORT INFORMATION HERE */}
          <div className="my-auto py-2 space-y-2.5 z-10">
            {cardMode === 'poster' ? (
              <>
                {/* 1. Production Timing Card */}
                <div className="bg-white/12 backdrop-blur-md border border-white/25 rounded-2xl p-3 sm:p-3.5 shadow-xl text-white transition-all hover:bg-white/18">
                  <div className="flex items-center justify-between">
                    <div className="text-[10px] sm:text-[11px] font-black uppercase tracking-widest text-cyan-200 flex items-center gap-1.5">
                      <Briefcase className="w-3.5 h-3.5 text-cyan-300" />
                      <span>Production Timing</span>
                    </div>
                    <span className="text-[9px] font-mono px-2 py-0.5 rounded-full bg-cyan-400/25 text-white font-bold border border-cyan-300/40">
                      Productive Work
                    </span>
                  </div>
                  <div className="text-2xl sm:text-3xl font-black font-mono tracking-tight text-white mt-1 drop-shadow-sm">
                    {formatHM(prodSec)}
                  </div>
                  <div className="text-[10px] text-cyan-100/80 font-medium mt-0.5">
                    Focused Software &amp; Operational Time
                  </div>
                </div>

                {/* 2. Idle Time Card */}
                <div className="bg-white/12 backdrop-blur-md border border-white/25 rounded-2xl p-3 sm:p-3.5 shadow-xl text-white transition-all hover:bg-white/18">
                  <div className="flex items-center justify-between">
                    <div className="text-[10px] sm:text-[11px] font-black uppercase tracking-widest text-[#FDE047] flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-[#FACC15]" />
                      <span>Idle Time</span>
                    </div>
                    <span className="text-[9px] font-mono px-2 py-0.5 rounded-full bg-amber-400/25 text-white font-bold border border-amber-300/40">
                      Standby
                    </span>
                  </div>
                  <div className="text-2xl sm:text-3xl font-black font-mono tracking-tight text-white mt-1 drop-shadow-sm">
                    {formatHM(idleSec)}
                  </div>
                  <div className="text-[10px] text-amber-100/80 font-medium mt-0.5">
                    No Keyboard or Mouse Activity Recorded
                  </div>
                </div>

                {/* 3. Total Time Card */}
                <div className="bg-white/12 backdrop-blur-md border border-white/25 rounded-2xl p-3 sm:p-3.5 shadow-xl text-white transition-all hover:bg-white/18">
                  <div className="flex items-center justify-between">
                    <div className="text-[10px] sm:text-[11px] font-black uppercase tracking-widest text-emerald-200 flex items-center gap-1.5">
                      <Hourglass className="w-3.5 h-3.5 text-emerald-300" />
                      <span>Total Time</span>
                    </div>
                    <span className="text-[9px] font-mono px-2 py-0.5 rounded-full bg-emerald-400/25 text-white font-bold border border-emerald-300/40">
                      Shift Total
                    </span>
                  </div>
                  <div className="text-2xl sm:text-3xl font-black font-mono tracking-tight text-white mt-1 drop-shadow-sm">
                    {formatHM(totalSec || (activeSec + idleSec))}
                  </div>
                  <div className="text-[10px] text-emerald-100/80 font-medium mt-0.5">
                    Total Tracked Workplace Duration ({productivityRate}% Productivity)
                  </div>
                </div>

                {/* Shift Punch Times Quick Bar */}
                <div className="grid grid-cols-2 gap-2">
                  <div className="bg-white/10 backdrop-blur-xs border border-white/20 rounded-xl px-2.5 py-1.5 text-white">
                    <div className="text-[9px] uppercase tracking-wider text-cyan-100 font-bold">Shift In</div>
                    <div className="text-xs sm:text-sm font-extrabold font-mono text-white mt-0.5">
                      {punchIn ? formatTimeShort(punchIn, db?.organization.timezone) : '--:--'}
                    </div>
                  </div>
                  <div className="bg-white/10 backdrop-blur-xs border border-white/20 rounded-xl px-2.5 py-1.5 text-white">
                    <div className="text-[9px] uppercase tracking-wider text-cyan-100 font-bold">Shift Out</div>
                    <div className="text-xs sm:text-sm font-extrabold font-mono text-white mt-0.5">
                      {punchOut ? formatTimeShort(punchOut, db?.organization.timezone) : (activeSec > 0 ? 'In Progress' : '--:--')}
                    </div>
                  </div>
                </div>
              </>
            ) : (
              /* DETAILED APPLICATIONS USAGE VIEW */
              <div className="bg-white/15 backdrop-blur-md border border-white/25 rounded-2xl p-4 space-y-2.5 max-h-[300px] overflow-y-auto">
                <div className="text-xs font-black uppercase tracking-wider text-cyan-200 flex items-center gap-1.5 mb-2">
                  <Laptop className="w-3.5 h-3.5" />
                  <span>Applications Used on this Date</span>
                </div>
                {dayApps.length === 0 ? (
                  <div className="text-center py-6 text-white/70 text-xs">
                    No application telemetry recorded for {selectedDate}.
                  </div>
                ) : (
                  dayApps.slice(0, 6).map((app, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between text-xs bg-black/20 rounded-xl px-3 py-2 border border-white/10"
                    >
                      <div className="font-bold truncate max-w-[200px]">{app.applicationName}</div>
                      <div className="flex items-center gap-2">
                        <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${app.productivity === 'Productive'
                            ? 'bg-emerald-400/30 text-emerald-200'
                            : 'bg-white/20 text-white'
                          }`}>
                          {app.productivity}
                        </span>
                        <span className="font-mono font-bold">{formatDuration(app.durationSeconds)}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>

          {/* BOTTOM LEFT: DATE & EMPLOYEE NAME (ELEVATED TO MATCH TEMPLATE) */}
          <div className="text-left z-10 pt-2 mb-2 sm:mb-4">
            <div className="text-sm sm:text-base font-extrabold text-white/95 font-mono tracking-wider drop-shadow-sm">
              {formatUsDate(selectedDate)}
            </div>
            <div className="text-2xl sm:text-3xl font-black uppercase tracking-wide text-white drop-shadow-md font-sans leading-tight mt-0.5">
              {employeeTitle}
            </div>
            {employee.employeeCode && (
              <div className="text-[10px] font-bold text-cyan-100/80 font-mono mt-0.5">
                EMP ID: {employee.employeeCode}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
