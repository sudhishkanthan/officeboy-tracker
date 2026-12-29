import { verifyPassword, type PersistentStorePayload } from './store.ts';

export function sessionDuration(minutes: number) {
  return (Number.isSafeInteger(minutes) && minutes > 0 ? minutes : 480) * 60_000;
}

export function canInitialize({ db, credentials, deviceCredentials }: PersistentStorePayload) {
  return !db.organization.isHostConfigured && !db.organization.companyCode && !db.organization.name &&
    !credentials.length && !deviceCredentials.length &&
    [db.adminUsers, db.employees, db.devices, db.workSessions, db.attendanceRecords,
      db.timesheets, db.applicationUsages, db.activityEvents].every(rows => rows.length === 0);
}

// Retired bootstrap passwords cannot authenticate even if an old hash survives.
function retired(value: string) {
  return ['admin@123', 'sudhishkanthan@1', '2566', 'admin', '123456'].includes(value.toLowerCase());
}

export function validNewPassword(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 12 && value.length <= 256 &&
    value.trim() === value && !retired(value);
}

export function adminForPassword(store: PersistentStorePayload, login: unknown, password: unknown) {
  if (typeof login !== 'string' || typeof password !== 'string' || !password || retired(password)) return;
  const id = login.trim().toLowerCase();
  if (!id) return;
  const matches = store.db.adminUsers.filter(u => u.isActive &&
    (u.username?.toLowerCase() === id || u.email?.toLowerCase() === id));
  if (matches.length !== 1) return;
  const admin = matches[0];
  const cred = store.credentials.find(c => c.adminId === admin.id);
  if (cred && verifyPassword(password, cred.passwordHash, cred.passwordSalt)) return admin;
}
