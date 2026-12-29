import { randomBytes } from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { archive, archives, backupDir, digest, readSnapshot } from './durable-json.ts';
import { cleanPayloadForDisk, currentPrimary, DB_PATH, parseStore, type PersistentStorePayload } from './store.ts';
import { localParts, validSchedule } from '../utils/business-time.ts';
import type { DatabaseState } from '../types.ts';

const format = 'office-boy-workspace-v1';

export function manualBackup(store: PersistentStorePayload) {
  const {organization, ...db} = cleanPayloadForDisk(store).db;
  const {hostSecurityCode, licenseKey, ...settings} = organization;
  const payload = JSON.stringify({...db, organization:settings});
  return {format, checksum:digest(payload), payload};
}

export function listBackups(org: string) {
  const tag = '-' + digest(org).slice(0,16) + '-';
  return archives(DB_PATH).filter(name => name.includes(tag)).map(name => ({
    name, kind:name.split('-')[0], createdAt:new Date(Number(name.split('-')[1])).toISOString(),
  }));
}

function readLocal(name: string) {
  const file = path.join(backupDir(DB_PATH), name);
  if (!fs.lstatSync(file).isFile()) throw new Error('Invalid archive');
  return parseStore(readSnapshot(file), file);
}

export function saveArchive(kind: 'daily' | 'safety', now = Date.now()) {
  const state = parseStore(currentPrimary(), DB_PATH);
  const org = state.db.organization;
  const day = localParts(now, org).day;
  if (kind === 'daily') {
    if (!state.db.adminUsers.length) return;
    for (const item of listBackups(org.id)) {
      if (item.kind !== kind || !item.name.includes('-' + day + '-')) continue;
      try {
        if (readLocal(item.name).db.organization.id === org.id) return;
      } catch { /* Keep a damaged copy for inspection and write a replacement. */ }
    }
  }
  const {db, credentials, deviceCredentials = [], employeeCredentials} = state;
  const payload = JSON.stringify(cleanPayloadForDisk({db, credentials, deviceCredentials, employeeCredentials, activation:state.activation}));
  return archive(DB_PATH, payload, kind, day, now, org.id);
}

export function prepareRestore(current: PersistentStorePayload, input: unknown): PersistentStorePayload {
  const data = input as {name?: string; format?: string; checksum?: string; payload?: string};
  const org = current.db.organization;
  let db: DatabaseState;
  if (typeof data?.name === 'string' && listBackups(org.id).some(item => item.name === data.name)) {
    db = readLocal(data.name).db;
  } else {
    if (data?.format !== format || typeof data.payload !== 'string' || digest(data.payload) !== data.checksum)
      throw new Error('Missing or invalid checksum');
    db = parseStore(JSON.stringify({db:JSON.parse(data.payload), credentials:[]}), 'upload').db;
  }
  if (db.organization.id !== org.id || !validSchedule(db.organization)) throw new Error('Invalid workspace');
  // Older reset and auto-registration flows used a placeholder on these two collections.
  for (const row of [...db.employees, ...db.departments]) {
    if (row?.organizationId === 'org_main') row.organizationId = org.id;
  }
  for (const rows of Object.values(db)) {
    if (!Array.isArray(rows)) continue;
    const ids = new Set<string>();
    for (const row of rows) {
      if (!row || typeof row.id !== 'string' || !row.id.trim() || ids.has(row.id) ||
          (row.organizationId && row.organizationId !== org.id)) throw new Error('Invalid record');
      ids.add(row.id);
    }
  }
  for (const row of [...db.workSessions, ...db.attendanceRecords, ...db.timesheets]) {
    if (!row.employeeId || !/^\d{4}-\d{2}-\d{2}$/.test(row.date) ||
        [row.activeSeconds,row.idleSeconds,row.breakSeconds].some(n => !Number.isFinite(n) || n < 0))
      throw new Error('Invalid attendance data');
  }

  for (const e of db.employees) {
    if (typeof e.employeeCode !== 'string' || !e.employeeCode.trim() || typeof e.name !== 'string') throw new Error('Invalid employee');
    delete e.password;
    delete e.pin;
    e.currentStatus = 'Offline';
    e.lastSyncAt = null;
  }
  const devices = new Map(current.db.devices.map(d => [d.id,d]));
  for (const d of db.devices) {
    if (typeof d.deviceCode !== 'string' || !d.deviceCode.trim()) throw new Error('Invalid device');
    const existing = devices.get(d.id);
    d.isOnline = false;
    d.lastHeartbeatAt = null;
    d.isAuthorized = existing?.isAuthorized ?? false;
    d.enrollmentStatus = existing?.enrollmentStatus ?? 'Revoked';
  }
  for (const s of db.monitoringSessions) {
    delete s.lastFrameDataUrl;
    if (s.status === 'Active') {
      s.status = 'Ended';
      s.endedAt = new Date().toISOString();
    }
  }
  for (const w of db.workSessions) {
    delete w.resumeApprovedAt;
    delete w.resumeApprovedBy;
  }
  // Never import administrator access, host identity, or roll back the audit trail.
  db.organization = current.db.organization;
  db.adminUsers = current.db.adminUsers;
  db.auditLogs = [...current.db.auditLogs];
  const restored = new Set(db.devices.map(d => d.id));
  const roster = new Set(db.employees.map(e => e.id));
  return {
    db,
    activation: current.activation,
    employeeCredentials: current.employeeCredentials?.filter(c => roster.has(c.employeeId))
      .map(c => ({...c, sessionKey:randomBytes(32).toString('hex')})),
    credentials: current.credentials,
    deviceCredentials: current.deviceCredentials.filter(c => restored.has(c.deviceId)),
  };
}
