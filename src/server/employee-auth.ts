import crypto from 'node:crypto';
import type { Employee } from '../types.ts';
import { hashPassword, verifyPassword } from './password.ts';
import type { PersistentStorePayload } from './store.ts';

type Secret = { hash: string; salt: string };
export type EmployeeCredential = { employeeId: string; password?: Secret; pin?: Secret; sessionKey: string };

const clean = (value: unknown) => typeof value === 'string' ? value.trim() : '';
export function validEmployeeChange(input: Partial<Employee>, create = false) {
  const password = clean(input.password);
  return ((!create && input.password === undefined) || (password.length >= 12 && password.length <= 256)) &&
    (input.pin == null || (typeof input.pin === 'string' && /^\d{4,6}$/.test(input.pin.trim()) && input.pin.trim() !== '123456'));
}

// Keep verifiers outside db, which is sent to dashboards and cloud sync.
export function protectEmployees(store: PersistentStorePayload) {
  const employees = new Map(store.db.employees.map(e => [e.id,e]));
  if (employees.size !== store.db.employees.length) throw new Error("Duplicate employee IDs. Review the workspace before migration.");
  const records = new Map((store.employeeCredentials || []).filter(c => employees.has(c.employeeId)).map(c => [c.employeeId,c]));
  let changed = false;
  for (const employee of employees.values()) {
    let record = records.get(employee.id);
    if (record && (employee.isArchived || employee.employmentStatus !== 'Active') && record.sessionKey) {
      record.sessionKey = '';
      changed = true;
    }
    if (record && !record.sessionKey && !employee.isArchived && employee.employmentStatus === 'Active') {
      record.sessionKey = crypto.randomBytes(32).toString('hex');
      changed = true;
    }
    for (const key of ['password','pin'] as const) {
      if (!Object.hasOwn(employee,key)) continue;
      const value = clean(employee[key]);
      if (!employee.id) throw new Error('Cannot migrate a credential without an employee ID');
      record ??= {employeeId:employee.id, sessionKey:''};
      record.sessionKey = crypto.randomBytes(32).toString('hex');
      if (value && value !== '123456') record[key] = hashPassword(value);
      else delete record[key];
      records.set(employee.id,record);
      delete employee[key];
      changed = true;
    }
    employee.hasPin = !!record?.pin;
    employee.hasPassword = !!record?.password;
  }
  if (store.employeeCredentials || records.size) store.employeeCredentials = [...records.values()];
  return changed;
}

export function employeeAllowed(store: PersistentStorePayload, employee: Employee) {
  if (employee.organizationId && employee.organizationId !== 'org_main' && employee.organizationId !== store.db.organization.id) return false;
  if (employee.isArchived || employee.employmentStatus !== 'Active') return false;
  const device = store.db.devices.find(d => d.id === employee.assignedDeviceId || d.employeeId === employee.id);
  return !device || (device.isAuthorized && device.enrollmentStatus === 'Active');
}

export function employeeLogin(store: PersistentStorePayload, body: Record<string,unknown>, pinOnly = false) {
  const org = store.db.organization;
  const company = clean(body.companyCode).toUpperCase();
  if (org.companyCode && (!company || ![org.companyCode,...(org.previousCompanyCodes || [])]
    .some(c => c.trim().toUpperCase() === company))) return;
  const name = clean(body.username || body.employeeCode).toLowerCase();
  const candidates = store.db.employees.filter(e =>
    (!body.employeeId || e.id === body.employeeId) &&
    (name ? [e.username,e.employeeCode,e.email].some(v => clean(v).toLowerCase() === name) : !!body.employeeId));
  const employee = candidates[0];
  if (candidates.length !== 1 || !employeeAllowed(store,employee)) return;
  const key = pinOnly || body.pin ? 'pin' : 'password';
  const value = clean(body[key]);
  const secret = store.employeeCredentials?.find(c => c.employeeId === employee.id)?.[key];
  if (value && value.length <= 256 && secret && verifyPassword(value, secret.hash, secret.salt)) return employee;
}

export function shiftToken(store: PersistentStorePayload, id: string, start: string, endOnly = false) {
  const record = store.employeeCredentials?.find(c => c.employeeId === id);
  if (!record?.sessionKey) throw new Error('Employee session key unavailable');
  return crypto.createHmac('sha256',record.sessionKey)
    .update(JSON.stringify([store.db.organization.id,id,start,endOnly])).digest('hex');
}

export function validShiftToken(store: PersistentStorePayload, employee: Employee, start: unknown, token: unknown, endOnly = false) {
  if (!employeeAllowed(store,employee) || typeof start !== 'string' || !Number.isFinite(Date.parse(start)) ||
    typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token) ||
    !store.employeeCredentials?.some(c=>c.employeeId === employee.id && c.sessionKey)) return false;
  return crypto.timingSafeEqual(Buffer.from(token), Buffer.from(shiftToken(store,employee.id,start,endOnly)));
}
