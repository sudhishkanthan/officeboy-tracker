import type { DatabaseState, WorkSession, Timesheet, AttendanceRecord } from '../types';

type Counters = Pick<WorkSession, 'activeSeconds' | 'idleSeconds' | 'breakSeconds'>;
const seconds = (n: number) => Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;

export function timeTotals(row: Counters) {
  const activeSeconds = seconds(row.activeSeconds);
  const idleSeconds = seconds(row.idleSeconds);
  return { activeSeconds, idleSeconds, breakSeconds: seconds(row.breakSeconds),
    totalTrackedSeconds: activeSeconds + idleSeconds };
}

export function productivityPercent(productive: number, tracked: number) {
  return tracked > 0 ? Math.min(100, Math.round(100 * seconds(productive) / tracked)) : 0;
}

export function isTrackerApp(exe = '', name = '') {
  return /office ?boy|telemetry-collector/i.test(exe) || /^electron(\.exe)?$/i.test(exe.trim())
    || /office boy tracker/i.test(name);
}

type Day = { employeeId: string; date: string; ts?: Timesheet; att?: AttendanceRecord;
  sessions: Map<string, WorkSession>; productive: number; unproductive: number; observed: number };

// Read-only projection. Never persist synthetic session IDs or replace raw telemetry.
export function reportingData(db: DatabaseState) {
  const days = new Map<string, Day>();
  function day({ employeeId, date }: Pick<Day, 'employeeId' | 'date'>): Day {
    const key = JSON.stringify([employeeId, date]);
    if (!days.has(key)) days.set(key, { employeeId, date, sessions: new Map(), productive: 0, unproductive: 0, observed: 0 });
    return days.get(key)!;
  }
  for (const ws of db.workSessions) {
    const sessions = day(ws).sessions;
    const old = sessions.get(ws.id);
    if (!old || (ws.lastActivityAt || '') > (old.lastActivityAt || '')) sessions.set(ws.id, ws);
  }
  for (const ts of db.timesheets) {
    const d = day(ts);
    const old = d.ts;
    const corrected = ts.calculationStatus === 'Corrected';
    const samePriority = corrected === (old?.calculationStatus === 'Corrected');
    if (!old || (samePriority ? ts.updatedAt > old.updatedAt : corrected)) d.ts = ts;
  }
  for (const att of db.attendanceRecords) {
    const d = day(att);
    if (!d.att || att.updatedAt > d.att.updatedAt) d.att = att;
  }
  const clean = (s: string) => (s || '').trim().toLowerCase();
  // Preserve first-match priority across both fields, including duplicate rules.
  const byExe = new Map<string, number>();
  const byName = new Map<string, number>();
  db.applicationCategories.forEach((rule, index) => {
    const exe = clean(rule.executableName), name = clean(rule.applicationName);
    if (exe && !byExe.has(exe)) byExe.set(exe, index);
    if (name && !byName.has(name)) byName.set(name, index);
  });
  for (const app of db.applicationUsages) {
    const d = days.get(JSON.stringify([app.employeeId, app.date]));
    if (!d) continue;
    const duration = seconds(app.durationSeconds);
    d.observed += duration;
    const exe = clean(app.executableName), name = clean(app.applicationName);
    if (isTrackerApp(exe, name)) continue;
    const index = Math.min(byExe.get(exe) ?? Infinity, byName.get(name) ?? Infinity);
    if (index === Infinity) continue;
    const rule = db.applicationCategories[index];
    if (rule.productivity === 'Productive') d.productive += duration;
    if (rule.productivity === 'Nonproductive') d.unproductive += duration;
  }

  const workSessions: WorkSession[] = [];
  const attendanceRecords: AttendanceRecord[] = [];
  const timesheets: Timesheet[] = [];
  for (const { employeeId, date, ts, att, sessions, productive, unproductive, observed } of days.values()) {
    const rows = [...sessions.values()].sort((a,b) => (a.systemLoginAt || '').localeCompare(b.systemLoginAt || ''));
    if (!rows.length && !ts && !att) continue;
    const sum = (field: keyof Counters | 'offlineSeconds' | 'keyboardEventsCount' | 'mouseEventsCount') =>
      rows.reduce((s,w) => s + seconds(w[field]), 0);
    const totals = timeTotals(ts?.calculationStatus === 'Corrected' ? ts : rows.length ? {
      activeSeconds: sum('activeSeconds'), idleSeconds: sum('idleSeconds'), breakSeconds: sum('breakSeconds')
    } : (ts ?? att)!);
    const scale = observed ? Math.min(1, totals.activeSeconds / observed) : 0;
    const productiveSeconds = Math.round(productive * scale);
    const nonproductiveSeconds = Math.min(totals.activeSeconds - productiveSeconds, Math.round(unproductive * scale));
    const last = rows[rows.length - 1];
    const login = rows[0]?.systemLoginAt || ts?.systemLoginAt || att?.firstLoginAt || null;
    const logout = last ? last.systemLogoutAt : ts?.systemLogoutAt || att?.lastLogoutAt || null;
    const common = { employeeId, date, ...totals, isDemoRecord: !!(last?.isDemoRecord || ts?.isDemoRecord || att?.isDemoRecord) };
    const offlineSeconds = last ? sum('offlineSeconds') : seconds(ts?.offlineSeconds ?? 0);
    const firstActivityAt = rows[0]?.firstActivityAt || ts?.firstActivityAt || null;
    const lastActivityAt = last?.lastActivityAt || ts?.lastActivityAt || null;
    const id = 'derived:' + employeeId + ':' + date;
    const updatedAt = ts?.updatedAt || att?.updatedAt || lastActivityAt || '';
    if (att || login || totals.totalTrackedSeconds || totals.breakSeconds) {
      attendanceRecords.push(att ? { ...att, ...totals } : { ...common, id, updatedAt,
        firstLoginAt: login, lastLogoutAt: logout, status: ts?.attendanceStatus || 'Present',
        lateMinutes: 0, earlyLeaveMinutes: 0, correctedByAdminId: null, correctionNote: null });
    }
    if (!last && !ts && !login && !totals.totalTrackedSeconds && !totals.breakSeconds) continue;
    workSessions.push({ ...(last || { id, deviceId: null, status: logout ? 'Completed' as const : 'Active' as const }),
      ...common, systemLoginAt: login || '', systemLogoutAt: logout, firstActivityAt, lastActivityAt,
      offlineSeconds, keyboardEventsCount: sum('keyboardEventsCount'), mouseEventsCount: sum('mouseEventsCount'),
      productiveSeconds, nonproductiveSeconds });
    timesheets.push(ts ? { ...ts, ...totals } : { ...common, id, updatedAt, offlineSeconds,
      systemLoginAt: login, systemLogoutAt: logout, firstActivityAt, lastActivityAt,
      sessionCount: rows.length, attendanceStatus: att?.status || 'Present',
      calculationStatus: logout ? 'Finalized' : 'In Progress', correctedByAdminId: null, correctionReason: null });
  }
  return { ...db, workSessions, timesheets, attendanceRecords };
}

// Missing punches remain unmarked until attendance is recorded.
export function dailyPresence(db: DatabaseState, date: string) {
  const roster = new Set(db.employees.filter(e => e.employmentStatus === 'Active').map(e => e.id));
  const latest = new Map<string, AttendanceRecord>();
  for (const row of db.attendanceRecords) {
    if (row.date !== date || !roster.has(row.employeeId)) continue;
    const old = latest.get(row.employeeId);
    if (!old || row.updatedAt > old.updatedAt) latest.set(row.employeeId, row);
  }
  let present = 0, absent = 0;
  for (const row of latest.values()) {
    if (row.status === 'Absent') absent++;
    if (['Present', 'Late Arrival', 'Early Departure', 'Half Day'].includes(row.status)) present++;
  }
  return { present, absent, unmarked: roster.size - latest.size };
}
