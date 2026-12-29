import { businessDate } from '../utils/business-time.ts';
import type { DatabaseState, Employee } from '../types.ts';

export const timeoutMs = 90_000;

// Connectivity and attendance are independent. Never synthesize a clock-out.
export function disconnect(db: DatabaseState, employee: Employee) {
  let changed = employee.currentStatus !== 'Offline';
  employee.currentStatus = 'Offline';
  for (const device of db.devices) {
    if (device.isOnline && (device.id === employee.assignedDeviceId || device.employeeId === employee.id)) {
      device.isOnline = false;
      changed = true;
    }
  }
  return changed;
}

export function closedShift(db: DatabaseState, employeeId: string, date: string) {
  return db.workSessions.find(w => w.employeeId === employeeId && w.date === date && w.systemLogoutAt);
}

export function allowLogin(db: DatabaseState, employeeId: string, now: string) {
  const date = businessDate(now, db.organization);
  const closed = closedShift(db, employeeId, date);
  if (closed) return !!closed.resumeApprovedBy && !!closed.resumeApprovedAt;
  return !db.attendanceRecords.some(a => a.employeeId === employeeId && a.date === date && a.lastLogoutAt);
}

export function reopenDay(db: DatabaseState, employeeId: string, now: string) {
  const day = businessDate(now, db.organization);
  if (!allowLogin(db, employeeId, now)) throw new Error('Resume approval required');
  const ws = db.workSessions.find(w => w.employeeId === employeeId && w.date === day);
  const ts = db.timesheets.find(t => t.employeeId === employeeId && t.date === day);
  const att = db.attendanceRecords.find(a => a.employeeId === employeeId && a.date === day);
  const resumed = !!ws && !ws.systemLogoutAt;
  if (ts && ts.calculationStatus !== 'Corrected') {
    if (ts.systemLogoutAt) ts.sessionCount++;
    ts.systemLogoutAt = null;
    ts.calculationStatus = 'In Progress';
    ts.updatedAt = now;
  }
  if (ws) {
    delete ws.resumeApprovedAt;
    delete ws.resumeApprovedBy;
    delete ws.closeReason;
    ws.systemLogoutAt = null;
    ws.status = 'Active';
    ws.lastActivityAt = now;
    ws.connectionStartedAt = now;
    ws.lastClientPingAt = undefined;
    delete ws.lanInput;
  }
  if (att && !att.correctedByAdminId) {
    att.lastLogoutAt = null;
    att.updatedAt = now;
  }
  return resumed;
}

export function finishDay(db: DatabaseState, employee: Employee, now: string, started: string, date: string) {
  const ws = db.workSessions.find(w => w.employeeId === employee.id && w.date === date);
  const ts = db.timesheets.find(t => t.employeeId === employee.id && t.date === date);
  const att = db.attendanceRecords.find(a => a.employeeId === employee.id && a.date === date);
  if ((!ws && !att && !ts) || ws?.systemLogoutAt || ts?.systemLogoutAt || att?.lastLogoutAt) return false;
  if (ws?.connectionStartedAt && started !== ws.connectionStartedAt) return false;
  if (ws && now < ws.systemLoginAt) return false;
  if (ws) {
    ws.systemLogoutAt = now;
    ws.status = 'Completed';
  }
  if (att && !att.correctedByAdminId) {
    att.lastLogoutAt = now;
    att.updatedAt = now;
  }
  if (ts && ts.calculationStatus !== 'Corrected') {
    ts.systemLogoutAt = now;
    ts.calculationStatus = 'Finalized';
    ts.updatedAt = now;
  }
  if (!db.workSessions.some(w => w.employeeId === employee.id && w.date !== date && w.systemLoginAt > now)) {
    disconnect(db, employee);
    employee.lastSyncAt = now;
  }
  return true;
}
