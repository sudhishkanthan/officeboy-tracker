import type { DatabaseState, Employee } from '../types';
import { businessDate } from './business-time.ts';
import type { CloudSessionPayload } from '../services/firebase';

const stamp = (s?: string | null) => Date.parse(s || '');
const duration = (n = 0) => Number.isFinite(n) && n >= 0 && n <= 86400 ? Math.floor(n) : 0;

// Firestore may rerun a transaction after a competing heartbeat or clock-out.
// Make this decision against BOTH snapshots on every attempt.
export function reconcileCloudSession(next: CloudSessionPayload, live?: CloudSessionPayload, daily?: CloudSessionPayload) {
  const start = stamp(next.sessionStartedAt);
  const ping = stamp(next.lastPingAt);
  const closing = next.status === 'Offline' && !!next.endedAt;
  if (!next.companyCode || !next.employeeId || !next.date || !Number.isFinite(start) || !Number.isFinite(ping)
    || (closing && !(stamp(next.endedAt) >= start))) return null;

  let activeSeconds = duration(next.activeSeconds);
  let idleSeconds = duration(next.idleSeconds);
  let breakSeconds = duration(next.breakSeconds);
  for (const prior of [live, daily]) {
    if (!prior) continue;
    if (prior.employeeCode && next.employeeCode && prior.employeeCode !== next.employeeCode) return null;
    if (prior.companyCode !== next.companyCode || (prior.date && prior.date > next.date)) return null;
    const previousStart = stamp(prior.sessionStartedAt);
    const sameSession = previousStart === start;
    if (previousStart > start || (sameSession && prior.date && prior.date !== next.date)) return null;
    if (prior.date !== next.date) continue;
    const replay = sameSession && closing && prior.endedAt === next.endedAt;
    if (prior.endedAt && !replay && (sameSession || !next.lanSignIn || start <= stamp(prior.endedAt))) {
      return null;
    }
    if (sameSession && !closing && stamp(prior.lastPingAt) >= ping) return null;
    activeSeconds = Math.max(activeSeconds, duration(prior.activeSeconds));
    idleSeconds = Math.max(idleSeconds, duration(prior.idleSeconds));
    breakSeconds = Math.max(breakSeconds, duration(prior.breakSeconds));
  }
  return { ...next, activeSeconds, idleSeconds, breakSeconds,
    totalElapsedSeconds: activeSeconds + idleSeconds + breakSeconds,
    totalTrackedSeconds: activeSeconds + idleSeconds };
}

export function cloudEventKey(event: CloudSessionPayload) {
  return JSON.stringify([event.sessionStartedAt, event.lastPingAt, event.status, event.endedAt]);
}

// Cloud login IDs can differ from LAN IDs. Never guess between conflicting matches.
export function cloudEmployee(employees: Employee[], cs: CloudSessionPayload) {
  const matches = employees.filter(e => e.id === cs.employeeId ||
    (cs.employeeCode && e.employeeCode === cs.employeeCode) ||
    (cs.email && e.email?.toLowerCase() === cs.email.toLowerCase()));
  return matches.length === 1 ? matches[0] : undefined;
}

export function withCloudHistory(prev: DatabaseState, historicalRecords: CloudSessionPayload[], now = Date.now()): DatabaseState {
  const compCode = prev.organization.companyCode?.trim().toUpperCase();
  if (!compCode || !historicalRecords.length) return prev;
  const todayIso = businessDate(now, prev.organization);
  const updatedTimesheets = [...prev.timesheets];
  const dayKey = (row: { employeeId: string; date: string }) => JSON.stringify([row.employeeId, row.date]);
  const known = new Set([...prev.attendanceRecords, ...prev.workSessions, ...prev.timesheets].map(dayKey));
  for (const cs of [...historicalRecords].sort((a,b) => (b.lastPingAt || '').localeCompare(a.lastPingAt || ''))) {
    if (cs.companyCode !== compCode) continue;
    const targetDate = cs.date || (cs.sessionStartedAt && businessDate(cs.sessionStartedAt, prev.organization));
    if (!targetDate || !/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) continue;

    const localEmp = cloudEmployee(prev.employees, cs);
    if (!localEmp || targetDate >= todayIso) continue;
    const key = dayKey({ employeeId: localEmp.id, date: targetDate });
    if (known.has(key)) continue;
    known.add(key);

    const breakSec = duration(cs.breakSeconds);
    const idleSec = duration(cs.idleSeconds);
    const activeSec = typeof cs.activeSeconds === 'number'
      ? duration(cs.activeSeconds)
      : duration(cs.totalElapsedSeconds - idleSec - breakSec);
    const totalSec = activeSec + idleSec;

    const histLogout = cs.status === 'Offline' && cs.endedAt ? cs.endedAt : null;
    updatedTimesheets.push({
      id: `derived:cloud:${localEmp.id}_${targetDate}`,
      employeeId: localEmp.id,
      date: targetDate,
      systemLoginAt: cs.sessionStartedAt || targetDate,
      systemLogoutAt: histLogout,
      firstActivityAt: cs.sessionStartedAt || targetDate,
      lastActivityAt: cs.lastPingAt || targetDate,
      totalTrackedSeconds: totalSec,
      activeSeconds: activeSec,
      idleSeconds: idleSec,
      breakSeconds: breakSec,
      offlineSeconds: 0,
      sessionCount: 1,
      attendanceStatus: 'Present',
      calculationStatus: histLogout ? 'Finalized' : 'In Progress',
      correctedByAdminId: null,
      correctionReason: null,
      isDemoRecord: false,
      updatedAt: cs.lastPingAt || targetDate,
    });
  }

  return {
    ...prev,
    timesheets: updatedTimesheets,
  };
}
