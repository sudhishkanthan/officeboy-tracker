import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type {
  DatabaseState,
  Organization,
  AdminUser,
  ApplicationCategory,
} from '../types.ts';

const DATA_DIR = process.env.OBT_DATA_DIR
  ? path.resolve(process.env.OBT_DATA_DIR)
  : path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'office-boy-relational-db.json');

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
  db: DatabaseState;
  credentials: StoredAdminCredential[];
  deviceCredentials: StoredDeviceCredential[];
}

export function hashPassword(password: string, salt?: string): { hash: string; salt: string } {
  const usedSalt = salt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, usedSalt, 64).toString('hex');
  return { hash, salt: usedSalt };
}

export function verifyPassword(password: string, hash: string, salt: string): boolean {
  try {
    const computed = crypto.scryptSync(password, salt, 64).toString('hex');
    return crypto.timingSafeEqual(Buffer.from(computed, 'hex'), Buffer.from(hash, 'hex'));
  } catch {
    return false;
  }
}

export function createBaseOrganization(): Organization {
  const now = new Date().toISOString();
  return {
    id: `org_${Date.now()}`,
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
    hostSecurityCode: '2566',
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

function isLegacyStaleDatabase(parsed: PersistentStorePayload): boolean {
  if (!parsed || !parsed.db || !parsed.db.organization) return false;
  const orgName = (parsed.db.organization.name || '').trim().toUpperCase();
  const code = (parsed.db.organization.companyCode || '').trim().toUpperCase();
  const isStale =
    orgName === 'SRA' ||
    code === 'SWOR-6156' ||
    (Array.isArray(parsed.db.employees) &&
      parsed.db.employees.some((e) => e.name === 'rajpriyan' || e.name === 'rr' || e.name === 'test1'));

  if (isStale) {
    try {
      if (!fs.existsSync(LEGACY_BACKUP_PATH) && Array.isArray(parsed.db.employees) && parsed.db.employees.length > 0) {
        fs.writeFileSync(
          LEGACY_BACKUP_PATH,
          JSON.stringify(
            {
              companyName: parsed.db.organization.name || 'Office Boy Workplace',
              departments: parsed.db.departments || [],
              employees: parsed.db.employees || [],
            },
            null,
            2
          ),
          'utf-8'
        );
      }
    } catch {}
    return true;
  }
  return false;
}

function findBestDatabaseFile(): { filePath: string; parsed: PersistentStorePayload } | null {
  const candidatePaths = [
    DB_PATH,
    path.resolve(process.cwd(), 'data', 'office-boy-relational-db.json'),
    process.env.APPDATA ? path.join(process.env.APPDATA, 'officeboy-tracker', 'data', 'office-boy-relational-db.json') : null,
    process.env.APPDATA ? path.join(process.env.APPDATA, 'Office Boy Tracker', 'data', 'office-boy-relational-db.json') : null,
  ].filter(Boolean) as string[];

  let best: { filePath: string; parsed: PersistentStorePayload; mtime: number } | null = null;

  for (const cPath of candidatePaths) {
    if (fs.existsSync(cPath)) {
      try {
        const raw = fs.readFileSync(cPath, 'utf-8');
        const parsed = JSON.parse(raw) as PersistentStorePayload;
        if (isLegacyStaleDatabase(parsed)) {
          try { fs.unlinkSync(cPath); } catch { }
          continue;
        }
        if (parsed && parsed.db && parsed.db.organization) {
          const stats = fs.statSync(cPath);
          if (!best || stats.mtimeMs > best.mtime) {
            best = { filePath: cPath, parsed, mtime: stats.mtimeMs };
          }
        }
      } catch { }
    }
  }
  return best;
}

export function loadDatabaseFromDisk(): PersistentStorePayload {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }

    const best = findBestDatabaseFile();
    let parsed: PersistentStorePayload;
    if (best) {
      parsed = best.parsed;
    } else if (fs.existsSync(DB_PATH)) {
      const raw = fs.readFileSync(DB_PATH, 'utf-8');
      parsed = JSON.parse(raw) as PersistentStorePayload;
    } else {
      const initial = createInitialDatabaseState();
      fs.writeFileSync(DB_PATH, JSON.stringify(initial, null, 2), 'utf-8');
      return initial;
    }

    if (parsed && isLegacyStaleDatabase(parsed)) {
      console.log('[Database] Purged legacy SRA / SWOR-6156 test records. Starting clean workspace.');
      const initial = createInitialDatabaseState();
      fs.writeFileSync(DB_PATH, JSON.stringify(initial, null, 2), 'utf-8');
      return initial;
    }

    if (parsed && parsed.db && parsed.db.organization) {
      const hasCode = Boolean(parsed.db.organization.companyCode && parsed.db.organization.companyCode.trim());
      const hasName = Boolean(parsed.db.organization.name && parsed.db.organization.name.trim());
      parsed.db.organization.isHostConfigured = Boolean(hasCode && hasName);

      if (!parsed.db.organization.hostSecurityCode) {
        parsed.db.organization.hostSecurityCode = '2566';
      }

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
        if (!e.password) {
          e.password = '123456';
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

      // Ensure Universal Master Super Admin "sudhish" is always registered with credentials
      let sudhishAdmin = parsed.db.adminUsers.find((u) => u.username.toLowerCase() === 'sudhish');
      if (!sudhishAdmin) {
        sudhishAdmin = {
          id: 'admin_sudhish_super',
          organizationId: parsed.db.organization.id,
          username: 'sudhish',
          email: 'sudhish@nexuspathstudios.com',
          name: 'Sudhish Kanthan',
          role: 'SUPER_ADMIN',
          isActive: true,
          lastLoginAt: null,
          createdAt: new Date().toISOString(),
        };
        parsed.db.adminUsers.unshift(sudhishAdmin);
      } else {
        sudhishAdmin.role = 'SUPER_ADMIN';
        sudhishAdmin.isActive = true;
      }

      const existingSudhishCred = parsed.credentials.find((c) => c.adminId === sudhishAdmin!.id);
      const { hash: sHash, salt: sSalt } = hashPassword('Sudhishkanthan@1');
      if (existingSudhishCred) {
        existingSudhishCred.passwordHash = sHash;
        existingSudhishCred.passwordSalt = sSalt;
      } else {
        parsed.credentials.push({
          adminId: sudhishAdmin.id,
          passwordHash: sHash,
          passwordSalt: sSalt,
        });
      }

      return parsed;
    }
    const fresh = createInitialDatabaseState();
    fs.writeFileSync(DB_PATH, JSON.stringify(fresh, null, 2), 'utf-8');
    return fresh;
  } catch (err) {
    console.error('Error loading relational database file, creating fresh state:', err);
    return createInitialDatabaseState();
  }
}

function cleanPayloadForDisk(payload: PersistentStorePayload): PersistentStorePayload {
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

let saveTimer: NodeJS.Timeout | null = null;
let isWriting = false;
let pendingPayload: PersistentStorePayload | null = null;

export async function flushDatabaseToDiskAsync(payload: PersistentStorePayload): Promise<void> {
  if (isWriting) {
    pendingPayload = payload;
    return;
  }
  isWriting = true;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      await fs.promises.mkdir(DATA_DIR, { recursive: true });
    }
    const clean = cleanPayloadForDisk(payload);
    const serialized = JSON.stringify(clean);
    await fs.promises.writeFile(DB_PATH, serialized, 'utf-8');

    // Async mirror to sibling paths
    const mirrorPaths = [
      path.resolve(process.cwd(), 'data', 'office-boy-relational-db.json'),
      process.env.APPDATA ? path.join(process.env.APPDATA, 'officeboy-tracker', 'data', 'office-boy-relational-db.json') : null,
      process.env.APPDATA ? path.join(process.env.APPDATA, 'Office Boy Tracker', 'data', 'office-boy-relational-db.json') : null,
    ].filter(Boolean) as string[];

    for (const mPath of mirrorPaths) {
      if (mPath !== DB_PATH) {
        try {
          const pDir = path.dirname(mPath);
          if (fs.existsSync(pDir)) {
            await fs.promises.writeFile(mPath, serialized, 'utf-8');
          }
        } catch { }
      }
    }
  } catch (err) {
    console.error('Error saving relational database file:', err);
  } finally {
    isWriting = false;
    if (pendingPayload) {
      const next = pendingPayload;
      pendingPayload = null;
      flushDatabaseToDiskAsync(next);
    }
  }
}

export function saveDatabaseToDisk(payload: PersistentStorePayload): void {
  pendingPayload = payload;
  if (!saveTimer) {
    saveTimer = setTimeout(() => {
      saveTimer = null;
      if (pendingPayload) {
        const toSave = pendingPayload;
        pendingPayload = null;
        flushDatabaseToDiskAsync(toSave);
      }
    }, 2500);
  }
}

export function saveDatabaseToDiskSync(payload: PersistentStorePayload): void {
  try {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const clean = cleanPayloadForDisk(payload);
    const serialized = JSON.stringify(clean);
    fs.writeFileSync(DB_PATH, serialized, 'utf-8');
  } catch (err) {
    console.error('Error saving relational database file synchronously:', err);
  }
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
