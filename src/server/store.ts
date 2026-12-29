import { randomUUID } from 'node:crypto';
import { protectEmployees, type EmployeeCredential } from './employee-auth.ts';
import { archives, atomicWrite, checkpoint, digest, snapshots } from './durable-json.ts';
import fs from 'fs';
import path from 'path';
export { hashPassword, verifyPassword } from './password.ts';
import type {
  DatabaseState,
  Organization,
  ApplicationCategory,
} from '../types.ts';

const DATA_DIR = process.env.OBT_DATA_DIR
  ? path.resolve(process.env.OBT_DATA_DIR)
  : path.resolve(process.cwd(), 'data');
export const DB_PATH = path.join(DATA_DIR, 'office-boy-relational-db.json');

export interface StoredAdminCredential {
  adminId: string;
  passwordHash: string;
  passwordSalt: string;
}

export interface StoredDeviceCredential {
  deviceId: string;
  deviceCode: string;
  enrollmentTokenHash: string;
  enrollmentTokenSalt: string;
  deviceSecretHash: string;
  deviceSecretSalt: string;
}

export interface PersistentStorePayload {
  activation?: string;
  db: DatabaseState;
  credentials: StoredAdminCredential[];
  deviceCredentials: StoredDeviceCredential[];
  employeeCredentials?: EmployeeCredential[];
}

export function dashboardState(db: DatabaseState) {
  const {hostSecurityCode, licenseKey, ...organization} = db.organization;
  return {...db, organization, monitoringSessions:db.monitoringSessions.map(({lastFrameDataUrl,...s})=>s)};
}

export function createBaseOrganization(): Organization {
  const now = new Date().toISOString();
  return {
    id: `org_${randomUUID()}`,
    name: '',
    legalName: '',
    industry: 'Corporate Operations',
    timezone: 'Asia/Kolkata',
    workStartTime: '09:30',
    workEndTime: '18:30',
    gracePeriodMinutes: 15,
    halfDayThresholdHours: 4.0,
    idleThresholdSeconds: 300, // 5 minutes default
    weekendDays: ['Saturday', 'Sunday'],
    holidays: [],
    requireMonitoringConsent: true,
    monitoringNoticeText:
      'Authorized organizational telemetry and screen monitoring are active during working sessions in accordance with workplace IT governance policy.',
    dataRetentionDays: 90,
    csvDelimiter: ',',
    csvPreventFormulaInjection: true,
    sessionTimeoutMinutes: 480,
    companyCode: '',
    adminName: '',
    adminEmail: '',
    hostSecurityCode: '',
    isHostConfigured: false,
    licenseKey: 'NPS-OBT-8942-7741-9258-ENT',
    licenseTier: 'ENTERPRISE',
    createdAt: now,
    updatedAt: now,
  };
}

export function createDefaultAppCategories(orgId: string): ApplicationCategory[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'cat_tracker_system',
      organizationId: orgId,
      applicationName: 'Office Boy Tracker',
      executableName: 'office boy tracker.exe',
      categoryName: 'System & Tracker Utility (Neutral)',
      productivity: 'Neutral',
      createdAt: now,
    },
  ];
}

export function createInitialDatabaseState(): PersistentStorePayload {
  const org = createBaseOrganization();

  const db: DatabaseState = {
    organization: org,
    adminUsers: [],
    departments: [],
    teams: [],
    employees: [],
    devices: [],
    agentHeartbeats: [],
    workSessions: [],
    activityEvents: [],
    applicationCategories: createDefaultAppCategories(org.id),
    applicationUsages: [],
    attendanceRecords: [],
    timesheets: [],
    monitoringSessions: [],
    reportExports: [],
    auditLogs: [],
    demoDataLoaded: false,
  };

  return {
    db,
    credentials: [],
    deviceCredentials: [],
  };
}

export const LEGACY_BACKUP_PATH = path.join(DATA_DIR, 'legacy-employees-backup.json');

export function getLegacyBackupData(): { companyName?: string; employees: any[]; departments: any[] } | null {
  const candidatePaths = [
    LEGACY_BACKUP_PATH,
    path.resolve(process.cwd(), 'data', 'legacy-employees-backup.json'),
    process.env.APPDATA ? path.join(process.env.APPDATA, 'Office Boy Tracker', 'data', 'legacy-employees-backup.json') : null,
    process.env.APPDATA ? path.join(process.env.APPDATA, 'officeboy-tracker', 'data', 'legacy-employees-backup.json') : null,
  ].filter(Boolean) as string[];

  for (const cPath of candidatePaths) {
    try {
      if (fs.existsSync(cPath)) {
        const raw = fs.readFileSync(cPath, 'utf-8');
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.employees) && parsed.employees.length > 0) {
          return parsed;
        }
      }
    } catch {}
  }
  return null;
}

let expected: string | undefined;
let lastCheckpoint = 0;

export function parseStore(raw: string, file: string): PersistentStorePayload {
  return validateStore(JSON.parse(raw), file);
}

function validateStore(item: PersistentStorePayload, file: string): PersistentStorePayload {
  if (!item?.db?.organization || typeof item.db.organization !== 'object' ||
      Array.isArray(item.db.organization) || !item.db.organization.id ||
      !Array.isArray(item.credentials) || !Array.isArray(item.db.employees) ||
      !Array.isArray(item.db.adminUsers) || !Array.isArray(item.db.devices) ||
      !Array.isArray(item.db.workSessions) || !Array.isArray(item.db.attendanceRecords) ||
      !Array.isArray(item.db.timesheets)) {
    throw new Error('Incomplete store at ' + file);
  }
  for (const rows of [item.db.departments, item.db.teams, item.db.agentHeartbeats,
    item.db.activityEvents, item.db.applicationCategories, item.db.applicationUsages,
    item.db.monitoringSessions, item.db.reportExports, item.db.auditLogs]) {
    if (!Array.isArray(rows)) throw new Error('Incomplete database collections at ' + file);
  }
  if (item.employeeCredentials !== undefined && (!Array.isArray(item.employeeCredentials) ||
      item.employeeCredentials.some(c => !c?.employeeId || typeof c.sessionKey !== 'string' ||
        [c.password,c.pin].some(v => v && (!v.salt || !v.hash))))) {
    throw new Error('Invalid employee credential records');
  }
  if (item.deviceCredentials !== undefined && !Array.isArray(item.deviceCredentials)) {
    throw new Error('Invalid device credentials collection');
  }
  return item;
}

function readExistingStore(): PersistentStorePayload | undefined {
  expected = undefined;
  lastCheckpoint = 0;
  // After adoption, legacy mirrors must never resurrect an old or reset workspace.
  if (snapshots(DB_PATH).length || archives(DB_PATH).length) {
    const raw = fs.readFileSync(DB_PATH, 'utf8');
    const item = parseStore(raw, DB_PATH);
    expected = digest(raw);
    return item;
  }
  const candidates = new Set([
    DB_PATH,
    path.resolve(process.cwd(), 'data', 'office-boy-relational-db.json'),
    ...(process.env.APPDATA ? ['officeboy-tracker', 'Office Boy Tracker'].map(
      folder => path.join(process.env.APPDATA!, folder, 'data', 'office-boy-relational-db.json')
    ) : []),
  ]);
  let selected: PersistentStorePayload | undefined;
  for (const file of candidates) {
    let raw: string;
    try {
      raw = fs.readFileSync(file, 'utf8');
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') continue;
      throw err;
    }
    const item = parseStore(raw, file);
    if (file === DB_PATH) expected = digest(raw);
    if (selected && selected.db.organization.id !== item.db.organization.id) {
      throw new Error('Conflicting organization IDs. Review database copies before startup.');
    }
    // Prefer the configured path. Do not select a mirror just because it is newer.
    selected ??= item;
  }
  return selected;
}

export function loadDatabaseFromDisk(): PersistentStorePayload {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const parsed = readExistingStore();
    if (!parsed) {
      const initial = createInitialDatabaseState();
      const raw = JSON.stringify(initial);
      atomicWrite(DB_PATH, raw, true);
      expected = digest(raw);
      return initial;
    }

    if (!expected) {
      const imported = JSON.stringify(parsed);
      atomicWrite(DB_PATH, imported, true);
      expected = digest(imported);
    }
    const hasCode = Boolean(parsed.db.organization.companyCode && parsed.db.organization.companyCode.trim());
    const hasName = Boolean(parsed.db.organization.name && parsed.db.organization.name.trim());
    parsed.db.organization.isHostConfigured = Boolean(hasCode && hasName);


    // Ensure all devices start offline on server boot until a real Windows agent connects
    parsed.db.devices.forEach((d) => {
      d.isOnline = false;
      if (!d.enrollmentStatus) {
        d.enrollmentStatus = d.isAuthorized ? 'Active' : 'Revoked';
      }
    });
    parsed.db.employees.forEach((e) => {
      if (!e.username) {
        e.username = e.name ? e.name.toLowerCase().replace(/\s+/g, '.') : e.employeeCode.toLowerCase();
      }

      if (e.currentStatus !== 'Offline') {
        e.currentStatus = 'Offline';
      }
    });
    parsed.db.adminUsers.forEach((u) => {
      if (!u.username) {
        u.username = u.email.split('@')[0] || 'admin';
      }
    });
    if (!parsed.deviceCredentials) {
      parsed.deviceCredentials = [];
    }

    delete (parsed as PersistentStorePayload & { sessions?: unknown }).sessions;
    if (protectEmployees(parsed)) saveDatabaseToDiskSync(parsed);
    return parsed;
  } catch (err) {
    console.error('Database startup stopped. Preserve all database files and review recovery copies.', err);
    throw err;
  }
}

export function cleanPayloadForDisk(payload: PersistentStorePayload): PersistentStorePayload {
  if (!payload || !payload.db) return payload;
  const sessions = payload.db.monitoringSessions;
  if (!Array.isArray(sessions) || sessions.length === 0) return payload;

  const hasFrames = sessions.some((s) => s && s.lastFrameDataUrl);
  if (!hasFrames) return payload;

  return {
    ...payload,
    db: {
      ...payload.db,
      monitoringSessions: sessions.map((s) => {
        if (!s.lastFrameDataUrl) return s;
        const { lastFrameDataUrl, ...rest } = s;
        return rest;
      }),
    },
  };
}

export function currentPrimary() {
  const raw = fs.readFileSync(DB_PATH, 'utf8');
  if (!expected || digest(raw) !== expected) {
    throw new Error('Database changed outside this process. Stop and inspect the primary before restarting.');
  }
  return raw;
}

export function checkpointDatabase() {
  const raw = currentPrimary();
  const valid = parseStore(raw, DB_PATH);
  delete (valid as PersistentStorePayload & { sessions?: unknown }).sessions;
  protectEmployees(valid);
  checkpoint(DB_PATH, JSON.stringify(cleanPayloadForDisk(valid)));
  lastCheckpoint = Date.now();
}

// One ordered writer. Do not acknowledge a pending timer as a successful save.
export function saveDatabaseToDiskSync(payload: PersistentStorePayload): void {
  protectEmployees(payload);
  const clean = validateStore(cleanPayloadForDisk(payload), DB_PATH);
  const raw = JSON.stringify(clean);
  const next = digest(raw);
  currentPrimary();
  if (expected === next) return;
  const due = !lastCheckpoint || Date.now() - lastCheckpoint >= 15 * 60_000;
  const firstSnapshot = due && !snapshots(DB_PATH).length;
  if (due) checkpointDatabase();
  atomicWrite(DB_PATH, raw);
  expected = next;
  if (firstSnapshot) checkpointDatabase();
}

export const saveDatabaseToDisk = saveDatabaseToDiskSync;

export async function flushDatabaseToDiskAsync(payload: PersistentStorePayload): Promise<void> {
  saveDatabaseToDiskSync(payload);
}

function sqlEsc(val: unknown): string {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'boolean') return val ? 'TRUE' : 'FALSE';
  if (typeof val === 'number') return Number.isFinite(val) ? String(val) : '0';
  if (Array.isArray(val)) {
    return `'${JSON.stringify(val).replace(/'/g, "''")}'`;
  }
  return `'${String(val).replace(/'/g, "''")}'`;
}

export function generatePostgresBackupSql(payload: PersistentStorePayload): string {
  const { db } = payload;
  const lines: string[] = [
    '-- ============================================================================',
    '-- OFFICE BOY TRACKER — SELF-HOSTED POSTGRESQL DATABASE BACKUP DUMP',
    `-- Generated At: ${new Date().toISOString()}`,
    `-- Organization: ${db.organization.name} (${db.organization.id})`,
    '-- ============================================================================',
    'BEGIN;',
    '',
    '-- 1. Organization',
    `INSERT INTO "Organization" ("id", "name", "legalName", "industry", "timezone", "workStartTime", "workEndTime", "gracePeriodMinutes", "halfDayThresholdHours", "idleThresholdSeconds", "requireMonitoringConsent", "monitoringNoticeText", "dataRetentionDays", "csvDelimiter", "csvPreventFormulaInjection", "sessionTimeoutMinutes", "createdAt", "updatedAt") VALUES (${sqlEsc(db.organization.id)}, ${sqlEsc(db.organization.name)}, ${sqlEsc(db.organization.legalName)}, ${sqlEsc(db.organization.industry)}, ${sqlEsc(db.organization.timezone)}, ${sqlEsc(db.organization.workStartTime)}, ${sqlEsc(db.organization.workEndTime)}, ${sqlEsc(db.organization.gracePeriodMinutes)}, ${sqlEsc(db.organization.halfDayThresholdHours)}, ${sqlEsc(db.organization.idleThresholdSeconds)}, ${sqlEsc(db.organization.requireMonitoringConsent)}, ${sqlEsc(db.organization.monitoringNoticeText)}, ${sqlEsc(db.organization.dataRetentionDays)}, ${sqlEsc(db.organization.csvDelimiter)}, ${sqlEsc(db.organization.csvPreventFormulaInjection)}, ${sqlEsc(db.organization.sessionTimeoutMinutes)}, ${sqlEsc(db.organization.createdAt)}, ${sqlEsc(db.organization.updatedAt)}) ON CONFLICT ("id") DO NOTHING;`,
    '',
  ];

  if (db.departments.length > 0) {
    lines.push('-- 2. Departments');
    for (const d of db.departments) {
      lines.push(
        `INSERT INTO "Department" ("id", "organizationId", "name", "code", "managerName", "description", "createdAt", "updatedAt") VALUES (${sqlEsc(d.id)}, ${sqlEsc(d.organizationId)}, ${sqlEsc(d.name)}, ${sqlEsc(d.code)}, ${sqlEsc(d.managerName)}, ${sqlEsc(d.description)}, ${sqlEsc(d.createdAt)}, ${sqlEsc(d.createdAt)}) ON CONFLICT ("id") DO NOTHING;`
      );
    }
    lines.push('');
  }

  if (db.teams.length > 0) {
    lines.push('-- 3. Teams');
    for (const t of db.teams) {
      lines.push(
        `INSERT INTO "Team" ("id", "organizationId", "departmentId", "name", "leadName", "description", "createdAt", "updatedAt") VALUES (${sqlEsc(t.id)}, ${sqlEsc(t.organizationId)}, ${sqlEsc(t.departmentId)}, ${sqlEsc(t.name)}, ${sqlEsc(t.leadName)}, ${sqlEsc(t.description)}, ${sqlEsc(t.createdAt)}, ${sqlEsc(t.createdAt)}) ON CONFLICT ("id") DO NOTHING;`
      );
    }
    lines.push('');
  }

  if (db.employees.length > 0) {
    lines.push('-- 4. Employees');
    for (const e of db.employees) {
      lines.push(
        `INSERT INTO "Employee" ("id", "organizationId", "employeeCode", "name", "email", "departmentId", "teamId", "designation", "employmentStatus", "currentStatus", "assignedDeviceId", "lastSyncAt", "createdAt", "updatedAt") VALUES (${sqlEsc(e.id)}, ${sqlEsc(e.organizationId)}, ${sqlEsc(e.employeeCode)}, ${sqlEsc(e.name)}, ${sqlEsc(e.email)}, ${sqlEsc(e.departmentId)}, ${sqlEsc(e.teamId)}, ${sqlEsc(e.designation)}, ${sqlEsc(e.employmentStatus)}, ${sqlEsc(e.currentStatus)}, ${sqlEsc(e.assignedDeviceId)}, ${sqlEsc(e.lastSyncAt)}, ${sqlEsc(e.createdAt)}, ${sqlEsc(e.updatedAt)}) ON CONFLICT ("id") DO NOTHING;`
      );
    }
    lines.push('');
  }

  if (db.devices.length > 0) {
    lines.push('-- 5. Enrolled Windows Devices');
    for (const dev of db.devices) {
      lines.push(
        `INSERT INTO "Device" ("id", "organizationId", "employeeId", "deviceCode", "hostname", "osVersion", "agentVersion", "enrollmentStatus", "isAuthorized", "isOnline", "screenStreamAllowed", "lastHeartbeatAt", "ipAddress", "createdAt", "updatedAt") VALUES (${sqlEsc(dev.id)}, ${sqlEsc(dev.organizationId)}, ${sqlEsc(dev.employeeId)}, ${sqlEsc(dev.deviceCode)}, ${sqlEsc(dev.hostname)}, ${sqlEsc(dev.osVersion)}, ${sqlEsc(dev.agentVersion)}, ${sqlEsc(dev.enrollmentStatus)}, ${sqlEsc(dev.isAuthorized)}, FALSE, ${sqlEsc(dev.screenStreamAllowed)}, ${sqlEsc(dev.lastHeartbeatAt)}, ${sqlEsc(dev.ipAddress)}, ${sqlEsc(dev.createdAt)}, ${sqlEsc(dev.createdAt)}) ON CONFLICT ("id") DO NOTHING;`
      );
    }
    lines.push('');
  }

  if (db.attendanceRecords.length > 0) {
    lines.push('-- 6. Attendance Records');
    for (const att of db.attendanceRecords) {
      lines.push(
        `INSERT INTO "AttendanceRecord" ("id", "employeeId", "date", "status", "firstLoginAt", "lastLogoutAt", "totalTrackedSeconds", "activeSeconds", "idleSeconds", "breakSeconds", "lateMinutes", "earlyLeaveMinutes", "correctedByAdminId", "correctionNote", "updatedAt") VALUES (${sqlEsc(att.id)}, ${sqlEsc(att.employeeId)}, ${sqlEsc(att.date)}, ${sqlEsc(att.status)}, ${sqlEsc(att.firstLoginAt)}, ${sqlEsc(att.lastLogoutAt)}, ${sqlEsc(att.totalTrackedSeconds)}, ${sqlEsc(att.activeSeconds)}, ${sqlEsc(att.idleSeconds)}, ${sqlEsc(att.breakSeconds)}, ${sqlEsc(att.lateMinutes)}, ${sqlEsc(att.earlyLeaveMinutes)}, ${sqlEsc(att.correctedByAdminId)}, ${sqlEsc(att.correctionNote)}, ${sqlEsc(att.updatedAt)}) ON CONFLICT ("id") DO NOTHING;`
      );
    }
    lines.push('');
  }

  if (db.timesheets.length > 0) {
    lines.push('-- 7. Timesheets');
    for (const ts of db.timesheets) {
      lines.push(
        `INSERT INTO "Timesheet" ("id", "employeeId", "date", "systemLoginAt", "systemLogoutAt", "firstActivityAt", "lastActivityAt", "totalTrackedSeconds", "activeSeconds", "idleSeconds", "breakSeconds", "offlineSeconds", "sessionCount", "attendanceStatus", "calculationStatus", "correctedByAdminId", "correctionReason", "updatedAt") VALUES (${sqlEsc(ts.id)}, ${sqlEsc(ts.employeeId)}, ${sqlEsc(ts.date)}, ${sqlEsc(ts.systemLoginAt)}, ${sqlEsc(ts.systemLogoutAt)}, ${sqlEsc(ts.firstActivityAt)}, ${sqlEsc(ts.lastActivityAt)}, ${sqlEsc(ts.totalTrackedSeconds)}, ${sqlEsc(ts.activeSeconds)}, ${sqlEsc(ts.idleSeconds)}, ${sqlEsc(ts.breakSeconds)}, ${sqlEsc(ts.offlineSeconds)}, ${sqlEsc(ts.sessionCount)}, ${sqlEsc(ts.attendanceStatus)}, ${sqlEsc(ts.calculationStatus)}, ${sqlEsc(ts.correctedByAdminId)}, ${sqlEsc(ts.correctionReason)}, ${sqlEsc(ts.updatedAt)}) ON CONFLICT ("id") DO NOTHING;`
      );
    }
    lines.push('');
  }

  lines.push('COMMIT;');
  return lines.join('\n');
}
