import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type {
  DatabaseState,
  Organization,
  AdminUser,
  ApplicationCategory,
} from '../types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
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
    id: 'org_selfhosted_01',
    name: 'Office Boy Tracker Enterprise',
    legalName: '',
    industry: 'Accounting & Corporate Operations',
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
    createdAt: now,
    updatedAt: now,
  };
}

export function createDefaultAppCategories(orgId: string): ApplicationCategory[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'cat_tally',
      organizationId: orgId,
      applicationName: 'TallyPrime ERP',
      executableName: 'tally.exe',
      categoryName: 'Accounting & ERP',
      productivity: 'Productive',
      createdAt: now,
    },
    {
      id: 'cat_excel',
      organizationId: orgId,
      applicationName: 'Microsoft Excel',
      executableName: 'excel.exe',
      categoryName: 'Spreadsheets & Financial Modeling',
      productivity: 'Productive',
      createdAt: now,
    },
    {
      id: 'cat_word',
      organizationId: orgId,
      applicationName: 'Microsoft Word',
      executableName: 'winword.exe',
      categoryName: 'Documentation & Audit Reports',
      productivity: 'Productive',
      createdAt: now,
    },
    {
      id: 'cat_explorer',
      organizationId: orgId,
      applicationName: 'Windows File Explorer',
      executableName: 'explorer.exe',
      categoryName: 'OS Utility',
      productivity: 'Neutral',
      createdAt: now,
    },
  ];
}

export function createInitialDatabaseState(): PersistentStorePayload {
  const org = createBaseOrganization();
  const now = new Date().toISOString();

  const defaultAdmin: AdminUser = {
    id: 'admin_01',
    organizationId: org.id,
    username: 'admin',
    email: 'admin@localhost',
    name: 'Sudhish Kanthan',
    role: 'SUPER_ADMIN',
    isActive: true,
    lastLoginAt: null,
    createdAt: now,
  };

  const { hash, salt } = hashPassword('Admin@123');
  const credentials: StoredAdminCredential[] = [
    {
      adminId: defaultAdmin.id,
      passwordHash: hash,
      passwordSalt: salt,
    },
  ];

  const db: DatabaseState = {
    organization: org,
    adminUsers: [defaultAdmin],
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
    auditLogs: [
      {
        id: 'audit_init_1',
        organizationId: org.id,
        adminUserId: defaultAdmin.id,
        adminName: defaultAdmin.name,
        action: 'SYSTEM_INITIALIZED',
        targetEntity: 'Organization',
        targetId: org.id,
        details: 'Initialized clean self-hosted Office Boy Tracker relational store (zero dummy records).',
        ipAddress: '127.0.0.1',
        timestamp: now,
      },
    ],
    demoDataLoaded: false,
  };

  return {
    db,
    credentials,
    deviceCredentials: [],
  };
}

export function loadDatabaseFromDisk(): PersistentStorePayload {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(DB_PATH)) {
      const initial = createInitialDatabaseState();
      fs.writeFileSync(DB_PATH, JSON.stringify(initial, null, 2), 'utf-8');
      return initial;
    }
    const raw = fs.readFileSync(DB_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as PersistentStorePayload;
    if (parsed && parsed.db && parsed.db.organization) {
      // Ensure all devices start offline on server boot until a real Windows agent connects
      parsed.db.devices.forEach((d) => {
        d.isOnline = false;
        if (!d.enrollmentStatus) {
          d.enrollmentStatus = d.isAuthorized ? 'Active' : 'Revoked';
        }
      });
      parsed.db.employees.forEach((e) => {
        if (e.currentStatus !== 'Offline') {
          e.currentStatus = 'Offline';
        }
      });
      parsed.db.adminUsers.forEach((u) => {
        if (!u.username) {
          u.username = u.email.split('@')[0] || 'admin';
        }
        if (u.id === 'admin_01' && u.name === 'System Administrator') {
          u.name = 'Sudhish Kanthan';
        }
      });
      if (!parsed.deviceCredentials) {
        parsed.deviceCredentials = [];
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

export function saveDatabaseToDisk(payload: PersistentStorePayload): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(DB_PATH, JSON.stringify(payload, null, 2), 'utf-8');
  } catch (err) {
    console.error('Error saving relational database file:', err);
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
