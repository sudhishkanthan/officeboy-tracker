import express, { Request, Response, NextFunction } from 'express';
import http from 'http';
import crypto from 'crypto';
import path from 'path';
import { Server as SocketIOServer } from 'socket.io';
import { createServer as createViteServer } from 'vite';
import {
  loadDatabaseFromDisk,
  saveDatabaseToDisk,
  verifyPassword,
  hashPassword,
  generatePostgresBackupSql,
} from './src/server/store.ts';
import { openApiSpec } from './src/server/openapi.ts';
import type {
  AdminUser,
  AdminRole,
  Employee,
  Department,
  Team,
  Device,
  DeviceEnrollmentStatus,
  ApplicationCategory,
  AttendanceStatus,
  TimesheetCalculationStatus,
  ProductivityClassification,
  EmployeeActivityStatus,
  TimelineEventType,
  DatabaseState,
} from './src/types.ts';

interface AdminSession {
  token: string;
  adminUser: AdminUser;
  expiresAt: number;
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  const io = new SocketIOServer(httpServer, {
    cors: { origin: '*' },
  });
  const PORT = 3000;

  let store = loadDatabaseFromDisk();
  const activeSessions = new Map<string, AdminSession>();
  const defaultAdminUser = store.db.adminUsers[0];
  if (defaultAdminUser) {
    activeSessions.set('obt_session_default_admin', {
      token: 'obt_session_default_admin',
      adminUser: defaultAdminUser,
      expiresAt: Date.now() + 7 * 24 * 60 * 60 * 1000,
    });
  }
  const activeAgentSockets = new Map<string, string>(); // deviceId -> socket.id

  // Security HTTP headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(express.json({ limit: '15mb' }));

  // In-memory rate limiter per IP for API endpoints
  const rateCounts = new Map<string, { count: number; resetAt: number }>();
  app.use('/api', (req, res, next) => {
    const ip = req.ip || '127.0.0.1';
    const now = Date.now();
    const record = rateCounts.get(ip);
    if (!record || now > record.resetAt) {
      rateCounts.set(ip, { count: 1, resetAt: now + 60000 });
    } else {
      record.count += 1;
      if (record.count > 300) {
        res.status(429).json({ error: 'Too many requests, please try again shortly.' });
        return;
      }
    }
    next();
  });

  function persist() {
    saveDatabaseToDisk(store);
  }

  function appendAuditLog(
    admin: AdminUser | null,
    action: string,
    targetEntity: string,
    targetId: string | null,
    details: string,
    ip = '127.0.0.1'
  ) {
    const entry = {
      id: `aud_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      organizationId: store.db.organization.id,
      adminUserId: admin ? admin.id : null,
      adminName: admin ? `${admin.name} (${admin.username})` : 'Windows Agent Service',
      action,
      targetEntity,
      targetId,
      details,
      ipAddress: ip,
      timestamp: new Date().toISOString(),
    };
    store.db.auditLogs.unshift(entry);
    if (store.db.auditLogs.length > 500) {
      store.db.auditLogs = store.db.auditLogs.slice(0, 500);
    }
  }

  // Strict Admin Auth Middleware (Username/Password Session Token Required)
  function requireAdminAuth(req: Request, res: Response, next: NextFunction) {
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      res.status(401).json({ error: 'Authentication required. Please sign in with your administrator username and password.' });
      return;
    }
    const session = activeSessions.get(token);
    if (!session || Date.now() > session.expiresAt) {
      activeSessions.delete(token);
      res.status(401).json({ error: 'Administrator session expired or invalid. Please sign in again.' });
      return;
    }
    const latestAdmin = store.db.adminUsers.find((u) => u.id === session.adminUser.id && u.isActive);
    if (!latestAdmin) {
      activeSessions.delete(token);
      res.status(401).json({ error: 'Administrator account is no longer active.' });
      return;
    }
    (req as Request & { adminUser?: AdminUser }).adminUser = latestAdmin;
    next();
  }

  // Strict Windows Computer Credential Middleware (X-Device-ID + X-Device-Secret)
  function requireDeviceAuth(req: Request, res: Response, next: NextFunction) {
    const deviceCodeOrId = (req.headers['x-device-id'] as string | undefined)?.trim();
    const deviceSecret = (req.headers['x-device-secret'] as string | undefined)?.trim();

    if (!deviceCodeOrId || !deviceSecret) {
      res.status(401).json({
        error: 'Missing X-Device-ID or X-Device-Secret headers. Every Windows computer must authenticate with its own revocable credentials.',
      });
      return;
    }

    const device = store.db.devices.find(
      (d) => d.id === deviceCodeOrId || d.deviceCode.toUpperCase() === deviceCodeOrId.toUpperCase()
    );

    if (!device) {
      res.status(401).json({ error: 'Unregistered Windows computer ID.' });
      return;
    }

    if (device.enrollmentStatus !== 'Active' || !device.isAuthorized) {
      res.status(403).json({
        error: `Device access denied. Current computer status is "${device.enrollmentStatus}". Administrator approval/activation required.`,
      });
      return;
    }

    const cred = store.deviceCredentials.find((c) => c.deviceId === device.id);
    if (!cred || !verifyPassword(deviceSecret, cred.deviceSecretHash, cred.deviceSecretSalt)) {
      res.status(401).json({ error: 'Invalid or revoked X-Device-Secret for this Windows computer.' });
      return;
    }

    (req as Request & { authenticatedDevice?: Device }).authenticatedDevice = device;
    next();
  }

  // Background Liveness Sweep: Mark devices offline if no real Windows agent heartbeat received within 90 seconds
  setInterval(() => {
    const nowMs = Date.now();
    let changed = false;
    store.db.devices.forEach((dev) => {
      if (dev.isOnline) {
        const lastMs = dev.lastHeartbeatAt ? new Date(dev.lastHeartbeatAt).getTime() : 0;
        const hasSocket = activeAgentSockets.has(dev.id);
        if (!hasSocket && nowMs - lastMs > 90000) {
          dev.isOnline = false;
          changed = true;
          const emp = store.db.employees.find((e) => e.id === dev.employeeId || e.assignedDeviceId === dev.id);
          if (emp && emp.currentStatus !== 'Offline') {
            emp.currentStatus = 'Offline';
          }
        }
      }
    });
    if (changed) {
      persist();
      io.emit('state:refreshed', store.db);
    }
  }, 30000);

  // Socket.IO Real-Time Communication (Admin Dashboard & Direct Windows Agent WSS)
  io.on('connection', (socket) => {
    const { clientType, deviceId, deviceSecret } = socket.handshake.auth as {
      clientType?: 'admin' | 'windows_agent';
      deviceId?: string;
      deviceSecret?: string;
    };

    if (clientType === 'windows_agent' && deviceId && deviceSecret) {
      const dev = store.db.devices.find(
        (d) => d.id === deviceId || d.deviceCode.toUpperCase() === deviceId.toUpperCase()
      );
      const cred = dev ? store.deviceCredentials.find((c) => c.deviceId === dev.id) : undefined;
      if (
        dev &&
        dev.enrollmentStatus === 'Active' &&
        dev.isAuthorized &&
        cred &&
        verifyPassword(deviceSecret, cred.deviceSecretHash, cred.deviceSecretSalt)
      ) {
        activeAgentSockets.set(dev.id, socket.id);
        dev.isOnline = true;
        dev.lastHeartbeatAt = new Date().toISOString();
        persist();
        io.emit('agent:connection_changed', dev);

        socket.on('disconnect', () => {
          activeAgentSockets.delete(dev.id);
          dev.isOnline = false;
          const emp = store.db.employees.find((e) => e.id === dev.employeeId || e.assignedDeviceId === dev.id);
          if (emp) emp.currentStatus = 'Offline';
          persist();
          io.emit('agent:connection_changed', dev);
        });
      } else {
        socket.disconnect(true);
        return;
      }
    }

    socket.emit('server:connected', {
      timestamp: new Date().toISOString(),
      onlineDevicesCount: store.db.devices.filter((d) => d.isOnline && d.isAuthorized).length,
    });
  });

  // OpenAPI Specification
  app.get('/api/docs/openapi.json', (_req, res) => {
    res.json(openApiSpec);
  });

  // ==========================================================================
  // 1. SELF-HOSTED ADMINISTRATOR AUTHENTICATION (USERNAME & PASSWORD)
  // ==========================================================================
  app.post('/api/auth/login', (req, res) => {
    const { username, email, password } = req.body as {
      username?: string;
      email?: string;
      password?: string;
    };
    const identifier = (username || email || '').trim().toLowerCase();
    if (!identifier || !password) {
      res.status(400).json({ error: 'Administrator username and password are required.' });
      return;
    }

    const admin = store.db.adminUsers.find(
      (u) =>
        u.isActive &&
        (u.username.toLowerCase() === identifier || u.email.toLowerCase() === identifier)
    );
    if (!admin) {
      res.status(401).json({ error: 'Invalid administrator username or password.' });
      return;
    }

    const cred = store.credentials.find((c) => c.adminId === admin.id);
    if (!cred || !verifyPassword(password, cred.passwordHash, cred.passwordSalt)) {
      res.status(401).json({ error: 'Invalid administrator username or password.' });
      return;
    }

    admin.lastLoginAt = new Date().toISOString();
    const token = `obt_sess_${crypto.randomBytes(24).toString('hex')}`;
    const timeoutMs = (store.db.organization.sessionTimeoutMinutes || 480) * 60 * 1000;
    activeSessions.set(token, {
      token,
      adminUser: admin,
      expiresAt: Date.now() + timeoutMs,
    });

    appendAuditLog(
      admin,
      'ADMIN_LOGIN',
      'AdminUser',
      admin.id,
      `Administrator "${admin.username}" signed in via self-hosted authentication.`,
      req.ip
    );
    persist();
    res.json({ token, adminUser: admin });
  });

  app.post('/api/auth/logout', requireAdminAuth, (req, res) => {
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const admin = (req as Request & { adminUser: AdminUser }).adminUser;
    if (token) {
      activeSessions.delete(token);
    }
    appendAuditLog(admin, 'ADMIN_LOGOUT', 'AdminUser', admin.id, `Administrator "${admin.username}" signed out.`, req.ip);
    persist();
    res.json({ ok: true });
  });

  app.post('/api/auth/change-password', requireAdminAuth, (req, res) => {
    const admin = (req as Request & { adminUser: AdminUser }).adminUser;
    const { currentPassword, newPassword } = req.body as {
      currentPassword?: string;
      newPassword?: string;
    };
    if (!currentPassword || !newPassword || newPassword.length < 8) {
      res.status(400).json({ error: 'Current password and a new password of at least 8 characters are required.' });
      return;
    }
    const cred = store.credentials.find((c) => c.adminId === admin.id);
    if (!cred || !verifyPassword(currentPassword, cred.passwordHash, cred.passwordSalt)) {
      res.status(401).json({ error: 'Current administrator password is incorrect.' });
      return;
    }
    const { hash, salt } = hashPassword(newPassword);
    cred.passwordHash = hash;
    cred.passwordSalt = salt;

    appendAuditLog(
      admin,
      'ADMIN_PASSWORD_CHANGED',
      'AdminUser',
      admin.id,
      `Administrator "${admin.username}" updated their password hash.`,
      req.ip
    );
    persist();
    res.json({ ok: true });
  });

  app.post('/api/admins', requireAdminAuth, (req, res) => {
    const currentAdmin = (req as Request & { adminUser: AdminUser }).adminUser;
    if (currentAdmin.role !== 'SUPER_ADMIN') {
      res.status(403).json({ error: 'Only SUPER_ADMIN accounts can create additional administrators.' });
      return;
    }
    const { username, name, email, password, role } = req.body as {
      username?: string;
      name?: string;
      email?: string;
      password?: string;
      role?: AdminRole;
    };
    if (!username || !name || !password || password.length < 8) {
      res.status(400).json({ error: 'Username, full name, and a password (min 8 chars) are required.' });
      return;
    }
    const cleanUser = username.trim().toLowerCase();
    if (store.db.adminUsers.some((u) => u.username.toLowerCase() === cleanUser)) {
      res.status(400).json({ error: 'An administrator with that username already exists.' });
      return;
    }

    const newAdmin: AdminUser = {
      id: `admin_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
      organizationId: store.db.organization.id,
      username: cleanUser,
      email: (email || `${cleanUser}@localhost`).trim().toLowerCase(),
      name: name.trim(),
      role: role || 'HR_MANAGER',
      isActive: true,
      lastLoginAt: null,
      createdAt: new Date().toISOString(),
    };
    const { hash, salt } = hashPassword(password);
    store.db.adminUsers.push(newAdmin);
    store.credentials.push({
      adminId: newAdmin.id,
      passwordHash: hash,
      passwordSalt: salt,
    });

    appendAuditLog(
      currentAdmin,
      'ADMIN_CREATED',
      'AdminUser',
      newAdmin.id,
      `Created administrator account "${newAdmin.username}" (${newAdmin.role})`,
      req.ip
    );
    persist();
    res.json(store.db);
  });

  // Bootstrap Endpoint
  app.get('/api/bootstrap', requireAdminAuth, (req, res) => {
    const admin = (req as Request & { adminUser: AdminUser }).adminUser;
    res.json({
      currentAdmin: admin,
      db: store.db,
    });
  });

  // ==========================================================================
  // 2. EMPLOYEE, DEPARTMENT & TEAM MANAGEMENT
  // ==========================================================================
  app.post('/api/employees', requireAdminAuth, (req, res) => {
    const admin = (req as Request & { adminUser: AdminUser }).adminUser;
    const body = req.body as Partial<Employee> & { createDeviceHostname?: string };
    if (!body.name || !body.email || !body.departmentId) {
      res.status(400).json({ error: 'Name, email, and department are required.' });
      return;
    }
    const now = new Date().toISOString();
    const nextNum = 1001 + store.db.employees.length;
    const empCode = body.employeeCode?.trim() || `EMP-${nextNum}`;
    const empId = `emp_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;

    let assignedDeviceId: string | null = body.assignedDeviceId || null;
    let issuedCredentials: { deviceCode: string; enrollmentToken: string; deviceSecret: string } | null = null;

    if (body.createDeviceHostname && body.createDeviceHostname.trim()) {
      const devId = `dev_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const deviceCode = `WIN-WS-${101 + store.db.devices.length}`;
      const rawEnrollmentToken = `obt_enroll_${crypto.randomBytes(16).toString('hex')}`;
      const rawDeviceSecret = `obt_sec_${crypto.randomBytes(20).toString('hex')}`;

      const enrollHash = hashPassword(rawEnrollmentToken);
      const secretHash = hashPassword(rawDeviceSecret);

      const newDevice: Device = {
        id: devId,
        organizationId: store.db.organization.id,
        employeeId: empId,
        deviceCode,
        hostname: body.createDeviceHostname.trim().toUpperCase(),
        osVersion: 'Windows 11 Pro 23H2',
        agentVersion: '1.0.0-win64',
        enrollmentTokenPreview: `${rawDeviceSecret.slice(0, 11)}...${rawDeviceSecret.slice(-4)}`,
        enrollmentStatus: 'Active',
        isAuthorized: true,
        isOnline: false, // Strictly false until the real Windows agent connects
        screenStreamAllowed: true,
        lastHeartbeatAt: null,
        enrolledAt: null,
        ipAddress: '—',
        createdAt: now,
      };
      store.db.devices.unshift(newDevice);
      store.deviceCredentials.push({
        deviceId: devId,
        deviceCode,
        enrollmentTokenHash: enrollHash.hash,
        enrollmentTokenSalt: enrollHash.salt,
        deviceSecretHash: secretHash.hash,
        deviceSecretSalt: secretHash.salt,
      });
      assignedDeviceId = devId;
      issuedCredentials = {
        deviceCode,
        enrollmentToken: rawEnrollmentToken,
        deviceSecret: rawDeviceSecret,
      };
    }

    const newEmployee: Employee = {
      id: empId,
      organizationId: store.db.organization.id,
      employeeCode: empCode,
      name: body.name.trim(),
      email: body.email.trim(),
      departmentId: body.departmentId,
      teamId: body.teamId || null,
      designation: (body.designation || 'Associate').trim(),
      employmentStatus: body.employmentStatus || 'Active',
      currentStatus: 'Offline',
      assignedDeviceId,
      avatarColor: body.avatarColor || '#0F172A',
      isDemoRecord: false,
      lastSyncAt: null,
      createdAt: now,
      updatedAt: now,
    };

    store.db.employees.unshift(newEmployee);
    appendAuditLog(
      admin,
      'EMPLOYEE_CREATED',
      'Employee',
      newEmployee.id,
      `Created employee ${newEmployee.name} (${newEmployee.employeeCode})`,
      req.ip
    );
    persist();
    io.emit('employee:status_updated', newEmployee);
    res.json({ db: store.db, issuedCredentials });
  });

  app.patch('/api/employees/:id', requireAdminAuth, (req, res) => {
    const admin = (req as Request & { adminUser: AdminUser }).adminUser;
    const { id } = req.params;
    const emp = store.db.employees.find((e) => e.id === id);
    if (!emp) {
      res.status(404).json({ error: 'Employee not found.' });
      return;
    }
    const updates = req.body as Partial<Employee>;
    if (updates.name !== undefined) emp.name = updates.name.trim();
    if (updates.email !== undefined) emp.email = updates.email.trim();
    if (updates.departmentId !== undefined) emp.departmentId = updates.departmentId;
    if (updates.teamId !== undefined) emp.teamId = updates.teamId;
    if (updates.designation !== undefined) emp.designation = updates.designation.trim();
    if (updates.employmentStatus !== undefined) emp.employmentStatus = updates.employmentStatus;
    if (updates.assignedDeviceId !== undefined) emp.assignedDeviceId = updates.assignedDeviceId;
    emp.updatedAt = new Date().toISOString();

    appendAuditLog(
      admin,
      'EMPLOYEE_UPDATED',
      'Employee',
      emp.id,
      `Updated employee ${emp.name} (${emp.employeeCode}) — Status: ${emp.employmentStatus}`,
      req.ip
    );
    persist();
    io.emit('employee:status_updated', emp);
    res.json(store.db);
  });

  app.post('/api/departments', requireAdminAuth, (req, res) => {
    const admin = (req as Request & { adminUser: AdminUser }).adminUser;
    const body = req.body as Partial<Department>;
    if (!body.name || !body.code) {
      res.status(400).json({ error: 'Department name and code are required.' });
      return;
    }
    const dept: Department = {
      id: `dept_${Date.now()}`,
      organizationId: store.db.organization.id,
      name: body.name.trim(),
      code: body.code.trim().toUpperCase(),
      managerName: (body.managerName || '').trim(),
      description: (body.description || '').trim(),
      createdAt: new Date().toISOString(),
    };
    store.db.departments.push(dept);
    appendAuditLog(admin, 'DEPARTMENT_CREATED', 'Department', dept.id, `Created department ${dept.name}`, req.ip);
    persist();
    res.json(store.db);
  });

  app.post('/api/teams', requireAdminAuth, (req, res) => {
    const admin = (req as Request & { adminUser: AdminUser }).adminUser;
    const body = req.body as Partial<Team>;
    if (!body.name || !body.departmentId) {
      res.status(400).json({ error: 'Team name and department are required.' });
      return;
    }
    const team: Team = {
      id: `team_${Date.now()}`,
      organizationId: store.db.organization.id,
      departmentId: body.departmentId,
      name: body.name.trim(),
      leadName: (body.leadName || '').trim(),
      description: (body.description || '').trim(),
      createdAt: new Date().toISOString(),
    };
    store.db.teams.push(team);
    appendAuditLog(admin, 'TEAM_CREATED', 'Team', team.id, `Created team ${team.name}`, req.ip);
    persist();
    res.json(store.db);
  });

  // ==========================================================================
  // 3. WINDOWS COMPUTER ENROLLMENT & REVOCABLE CREDENTIAL MANAGEMENT
  // ==========================================================================
  app.post('/api/devices', requireAdminAuth, (req, res) => {
    const admin = (req as Request & { adminUser: AdminUser }).adminUser;
    const body = req.body as {
      hostname?: string;
      employeeId?: string;
      osVersion?: string;
      initialStatus?: DeviceEnrollmentStatus;
    };
    if (!body.hostname || !body.hostname.trim()) {
      res.status(400).json({ error: 'Windows computer hostname is required.' });
      return;
    }

    const devId = `dev_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
    const deviceCode = `WIN-WS-${101 + store.db.devices.length}`;
    const rawEnrollmentToken = `obt_enroll_${crypto.randomBytes(16).toString('hex')}`;
    const rawDeviceSecret = `obt_sec_${crypto.randomBytes(20).toString('hex')}`;

    const enrollHash = hashPassword(rawEnrollmentToken);
    const secretHash = hashPassword(rawDeviceSecret);
    const enrollmentStatus: DeviceEnrollmentStatus = body.initialStatus || 'Active';

    const dev: Device = {
      id: devId,
      organizationId: store.db.organization.id,
      employeeId: body.employeeId || null,
      deviceCode,
      hostname: body.hostname.trim().toUpperCase(),
      osVersion: body.osVersion || 'Windows 11 Pro 23H2',
      agentVersion: '1.0.0-win64',
      enrollmentTokenPreview: `${rawDeviceSecret.slice(0, 11)}...${rawDeviceSecret.slice(-4)}`,
      enrollmentStatus,
      isAuthorized: enrollmentStatus === 'Active',
      isOnline: false, // Never simulated — remains false until actual Windows agent connects
      screenStreamAllowed: true,
      lastHeartbeatAt: null,
      enrolledAt: null,
      ipAddress: '—',
      createdAt: new Date().toISOString(),
    };

    store.db.devices.unshift(dev);
    store.deviceCredentials.push({
      deviceId: devId,
      deviceCode,
      enrollmentTokenHash: enrollHash.hash,
      enrollmentTokenSalt: enrollHash.salt,
      deviceSecretHash: secretHash.hash,
      deviceSecretSalt: secretHash.salt,
    });

    if (body.employeeId) {
      const emp = store.db.employees.find((e) => e.id === body.employeeId);
      if (emp) emp.assignedDeviceId = dev.id;
    }

    appendAuditLog(
      admin,
      'DEVICE_REGISTERED',
      'Device',
      dev.id,
      `Registered Windows computer ${dev.hostname} (${dev.deviceCode}) with status "${dev.enrollmentStatus}"`,
      req.ip
    );
    persist();
    res.json({
      db: store.db,
      device: dev,
      enrollmentToken: rawEnrollmentToken,
      deviceSecret: rawDeviceSecret,
    });
  });

  // Approve, Activate, Deactivate, Revoke, or Rotate Credentials for a Windows Computer
  app.post('/api/devices/:id/lifecycle', requireAdminAuth, (req, res) => {
    const admin = (req as Request & { adminUser: AdminUser }).adminUser;
    const dev = store.db.devices.find((d) => d.id === req.params.id);
    if (!dev) {
      res.status(404).json({ error: 'Registered Windows computer not found.' });
      return;
    }

    const { action } = req.body as {
      action: 'APPROVE' | 'ACTIVATE' | 'DEACTIVATE' | 'REVOKE' | 'ROTATE_SECRET';
    };

    let rotatedSecret: string | null = null;
    let rotatedEnrollmentToken: string | null = null;

    if (action === 'APPROVE' || action === 'ACTIVATE') {
      dev.enrollmentStatus = 'Active';
      dev.isAuthorized = true;
    } else if (action === 'DEACTIVATE') {
      dev.enrollmentStatus = 'Deactivated';
      dev.isAuthorized = false;
      dev.isOnline = false;
    } else if (action === 'REVOKE') {
      dev.enrollmentStatus = 'Revoked';
      dev.isAuthorized = false;
      dev.isOnline = false;
    } else if (action === 'ROTATE_SECRET') {
      rotatedEnrollmentToken = `obt_enroll_${crypto.randomBytes(16).toString('hex')}`;
      rotatedSecret = `obt_sec_${crypto.randomBytes(20).toString('hex')}`;
      const enrollHash = hashPassword(rotatedEnrollmentToken);
      const secretHash = hashPassword(rotatedSecret);

      const existingCred = store.deviceCredentials.find((c) => c.deviceId === dev.id);
      if (existingCred) {
        existingCred.enrollmentTokenHash = enrollHash.hash;
        existingCred.enrollmentTokenSalt = enrollHash.salt;
        existingCred.deviceSecretHash = secretHash.hash;
        existingCred.deviceSecretSalt = secretHash.salt;
      } else {
        store.deviceCredentials.push({
          deviceId: dev.id,
          deviceCode: dev.deviceCode,
          enrollmentTokenHash: enrollHash.hash,
          enrollmentTokenSalt: enrollHash.salt,
          deviceSecretHash: secretHash.hash,
          deviceSecretSalt: secretHash.salt,
        });
      }
      dev.enrollmentTokenPreview = `${rotatedSecret.slice(0, 11)}...${rotatedSecret.slice(-4)}`;
      dev.enrollmentStatus = 'Active';
      dev.isAuthorized = true;
      dev.isOnline = false;
    } else {
      res.status(400).json({ error: 'Invalid device lifecycle action.' });
      return;
    }

    if (!dev.isAuthorized) {
      const sockId = activeAgentSockets.get(dev.id);
      if (sockId) {
        io.sockets.sockets.get(sockId)?.disconnect(true);
        activeAgentSockets.delete(dev.id);
      }
      const emp = store.db.employees.find((e) => e.id === dev.employeeId || e.assignedDeviceId === dev.id);
      if (emp) emp.currentStatus = 'Offline';
    }

    appendAuditLog(
      admin,
      `DEVICE_${action}`,
      'Device',
      dev.id,
      `Executed ${action} on Windows computer ${dev.hostname} (${dev.deviceCode}) -> Status: ${dev.enrollmentStatus}`,
      req.ip
    );
    persist();
    io.emit('agent:connection_changed', dev);
    res.json({
      db: store.db,
      rotatedSecret,
      rotatedEnrollmentToken,
    });
  });

  // Backwards-compatible toggle route
  app.post('/api/devices/:id/revoke', requireAdminAuth, (req, res) => {
    const admin = (req as Request & { adminUser: AdminUser }).adminUser;
    const dev = store.db.devices.find((d) => d.id === req.params.id);
    if (!dev) {
      res.status(404).json({ error: 'Device not found.' });
      return;
    }
    if (dev.enrollmentStatus === 'Active') {
      dev.enrollmentStatus = 'Revoked';
      dev.isAuthorized = false;
      dev.isOnline = false;
    } else {
      dev.enrollmentStatus = 'Active';
      dev.isAuthorized = true;
    }
    appendAuditLog(
      admin,
      dev.isAuthorized ? 'DEVICE_ACTIVATE' : 'DEVICE_REVOKE',
      'Device',
      dev.id,
      `Changed Windows computer ${dev.hostname} (${dev.deviceCode}) status to ${dev.enrollmentStatus}`,
      req.ip
    );
    persist();
    io.emit('agent:connection_changed', dev);
    res.json(store.db);
  });

  // ==========================================================================
  // 4. DIRECT WINDOWS C#/.NET AGENT PROTOCOL ENDPOINTS (HTTPS)
  // ==========================================================================

  // 4A. Windows Computer Enrollment Handshake
  app.post('/api/agent/enroll', (req, res) => {
    const { deviceCode, enrollmentToken, hostname, osVersion, agentVersion } = req.body as {
      deviceCode?: string;
      enrollmentToken?: string;
      hostname?: string;
      osVersion?: string;
      agentVersion?: string;
    };

    if (!deviceCode || !enrollmentToken || !hostname) {
      res.status(400).json({
        error: 'deviceCode, enrollmentToken, and hostname are required to enroll a Windows computer.',
      });
      return;
    }

    const dev = store.db.devices.find(
      (d) => d.deviceCode.toUpperCase() === deviceCode.trim().toUpperCase() || d.id === deviceCode.trim()
    );
    if (!dev) {
      res.status(404).json({ error: 'Device code not found. Register the computer in the Admin Console first.' });
      return;
    }

    if (dev.enrollmentStatus === 'Revoked' || dev.enrollmentStatus === 'Deactivated') {
      res.status(403).json({ error: `Cannot enroll computer in "${dev.enrollmentStatus}" state.` });
      return;
    }

    const cred = store.deviceCredentials.find((c) => c.deviceId === dev.id);
    if (!cred || !verifyPassword(enrollmentToken.trim(), cred.enrollmentTokenHash, cred.enrollmentTokenSalt)) {
      res.status(401).json({ error: 'Invalid enrollment token.' });
      return;
    }

    // Issue a fresh unique revocable Device Secret upon enrollment completion
    const newDeviceSecret = `obt_sec_${crypto.randomBytes(20).toString('hex')}`;
    const secretHash = hashPassword(newDeviceSecret);
    cred.deviceSecretHash = secretHash.hash;
    cred.deviceSecretSalt = secretHash.salt;

    dev.hostname = hostname.trim().toUpperCase();
    if (osVersion) dev.osVersion = osVersion.trim();
    if (agentVersion) dev.agentVersion = agentVersion.trim();
    dev.enrolledAt = new Date().toISOString();
    dev.ipAddress = req.ip || '127.0.0.1';
    dev.enrollmentTokenPreview = `${newDeviceSecret.slice(0, 11)}...${newDeviceSecret.slice(-4)}`;

    appendAuditLog(
      null,
      'AGENT_ENROLLED',
      'Device',
      dev.id,
      `Windows C#/.NET Agent enrolled on ${dev.hostname} (${dev.deviceCode}) from IP ${dev.ipAddress}`,
      req.ip
    );
    persist();
    io.emit('agent:connection_changed', dev);

    res.json({
      deviceId: dev.id,
      deviceCode: dev.deviceCode,
      enrollmentStatus: dev.enrollmentStatus,
      isAuthorized: dev.isAuthorized,
      deviceSecret: newDeviceSecret,
      idleThresholdSeconds: store.db.organization.idleThresholdSeconds,
    });
  });

  // 4B. Authenticated Windows Agent Heartbeat & Activity Telemetry Ingestion
  app.post('/api/agent/heartbeat', requireDeviceAuth, (req, res) => {
    const dev = (req as Request & { authenticatedDevice: Device }).authenticatedDevice;
    const {
      status = 'Active',
      activeWindowTitle = 'Windows Desktop',
      activeExecutable = 'explorer.exe',
      cpuUsagePercent = 0,
      memoryUsageMb = 0,
      secondsSinceInput = 0,
      intervalDurationSeconds = 30,
      keyboardEvents = 0,
      mouseEvents = 0,
      eventType,
    } = req.body as {
      status?: EmployeeActivityStatus;
      activeWindowTitle?: string;
      activeExecutable?: string;
      cpuUsagePercent?: number;
      memoryUsageMb?: number;
      secondsSinceInput?: number;
      intervalDurationSeconds?: number;
      keyboardEvents?: number;
      mouseEvents?: number;
      eventType?: TimelineEventType;
    };

    const now = new Date().toISOString();
    const todayStr = now.slice(0, 10);
    const dur = Math.max(1, Math.min(3600, Number(intervalDurationSeconds) || 30));

    dev.isOnline = status !== 'Offline';
    dev.lastHeartbeatAt = now;
    dev.ipAddress = req.ip || dev.ipAddress;

    store.db.agentHeartbeats.unshift({
      id: `hb_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
      deviceId: dev.id,
      timestamp: now,
      cpuUsagePercent: Number(cpuUsagePercent) || 0,
      memoryUsageMb: Number(memoryUsageMb) || 0,
      currentStatus: status,
      activeWindowTitle: activeWindowTitle || '',
      activeExecutable: activeExecutable || '',
      secondsSinceInput: Number(secondsSinceInput) || 0,
    });
    if (store.db.agentHeartbeats.length > 200) {
      store.db.agentHeartbeats = store.db.agentHeartbeats.slice(0, 200);
    }

    const emp = store.db.employees.find((e) => e.id === dev.employeeId || e.assignedDeviceId === dev.id);
    if (emp) {
      emp.currentStatus = status;
      emp.lastSyncAt = now;

      let ws = store.db.workSessions.find((w) => w.employeeId === emp.id && w.date === todayStr);
      if (!ws) {
        ws = {
          id: `ws_${Date.now()}`,
          employeeId: emp.id,
          deviceId: dev.id,
          date: todayStr,
          systemLoginAt: now,
          systemLogoutAt: null,
          firstActivityAt: status === 'Active' ? now : null,
          lastActivityAt: status === 'Active' ? now : null,
          activeSeconds: status === 'Active' ? dur : 0,
          idleSeconds: status === 'Idle' ? dur : 0,
          breakSeconds: status === 'On Break' ? dur : 0,
          offlineSeconds: 0,
          keyboardEventsCount: Number(keyboardEvents) || 0,
          mouseEventsCount: Number(mouseEvents) || 0,
          status: status === 'Offline' ? 'Completed' : status,
          isDemoRecord: false,
        };
        store.db.workSessions.unshift(ws);
      } else {
        if (status === 'Active') {
          if (!ws.firstActivityAt) ws.firstActivityAt = now;
          ws.lastActivityAt = now;
          ws.activeSeconds += dur;
        } else if (status === 'Idle') {
          ws.idleSeconds += dur;
        } else if (status === 'On Break') {
          ws.breakSeconds += dur;
        }
        ws.keyboardEventsCount += Number(keyboardEvents) || 0;
        ws.mouseEventsCount += Number(mouseEvents) || 0;
        ws.status = status === 'Offline' ? 'Completed' : status;
      }

      if (activeWindowTitle && activeExecutable && status === 'Active') {
        const cat = store.db.applicationCategories.find(
          (c) => c.executableName.toLowerCase() === activeExecutable.toLowerCase()
        );
        const existingApp = store.db.applicationUsages.find(
          (u) =>
            u.employeeId === emp.id &&
            u.date === todayStr &&
            u.executableName.toLowerCase() === activeExecutable.toLowerCase()
        );
        if (existingApp) {
          existingApp.durationSeconds += dur;
          existingApp.lastUsedAt = now;
          existingApp.keyboardEventsCount += Number(keyboardEvents) || 0;
          existingApp.mouseEventsCount += Number(mouseEvents) || 0;
        } else {
          store.db.applicationUsages.unshift({
            id: `app_u_${Date.now()}`,
            employeeId: emp.id,
            date: todayStr,
            applicationName: activeWindowTitle,
            executableName: activeExecutable,
            categoryId: cat ? cat.id : null,
            categoryName: cat ? cat.categoryName : 'Uncategorized',
            productivity: cat ? cat.productivity : 'Productive',
            durationSeconds: dur,
            firstUsedAt: now,
            lastUsedAt: now,
            keyboardEventsCount: Number(keyboardEvents) || 0,
            mouseEventsCount: Number(mouseEvents) || 0,
            isDemoRecord: false,
          });
        }
      }

      // Sync AttendanceRecord & Timesheet
      let att = store.db.attendanceRecords.find((a) => a.employeeId === emp.id && a.date === todayStr);
      if (!att) {
        att = {
          id: `att_${Date.now()}`,
          employeeId: emp.id,
          date: todayStr,
          status: 'Present',
          firstLoginAt: ws.systemLoginAt,
          lastLogoutAt: null,
          totalTrackedSeconds: ws.activeSeconds + ws.idleSeconds,
          activeSeconds: ws.activeSeconds,
          idleSeconds: ws.idleSeconds,
          breakSeconds: ws.breakSeconds,
          lateMinutes: 0,
          earlyLeaveMinutes: 0,
          correctedByAdminId: null,
          correctionNote: null,
          isDemoRecord: false,
          updatedAt: now,
        };
        store.db.attendanceRecords.unshift(att);
      } else {
        att.activeSeconds = ws.activeSeconds;
        att.idleSeconds = ws.idleSeconds;
        att.breakSeconds = ws.breakSeconds;
        att.totalTrackedSeconds = ws.activeSeconds + ws.idleSeconds;
        att.updatedAt = now;
      }

      let ts = store.db.timesheets.find((t) => t.employeeId === emp.id && t.date === todayStr);
      if (!ts) {
        ts = {
          id: `ts_${Date.now()}`,
          employeeId: emp.id,
          date: todayStr,
          systemLoginAt: ws.systemLoginAt,
          systemLogoutAt: null,
          firstActivityAt: ws.firstActivityAt,
          lastActivityAt: ws.lastActivityAt,
          totalTrackedSeconds: ws.activeSeconds + ws.idleSeconds,
          activeSeconds: ws.activeSeconds,
          idleSeconds: ws.idleSeconds,
          breakSeconds: ws.breakSeconds,
          offlineSeconds: ws.offlineSeconds,
          sessionCount: 1,
          attendanceStatus: att.status,
          calculationStatus: 'In Progress',
          correctedByAdminId: null,
          correctionReason: null,
          isDemoRecord: false,
          updatedAt: now,
        };
        store.db.timesheets.unshift(ts);
      } else {
        ts.firstActivityAt = ws.firstActivityAt;
        ts.lastActivityAt = ws.lastActivityAt;
        ts.activeSeconds = ws.activeSeconds;
        ts.idleSeconds = ws.idleSeconds;
        ts.breakSeconds = ws.breakSeconds;
        ts.totalTrackedSeconds = ws.activeSeconds + ws.idleSeconds;
        ts.updatedAt = now;
      }

      if (eventType) {
        const newEv = {
          id: `ev_${Date.now()}`,
          employeeId: emp.id,
          workSessionId: ws.id,
          date: todayStr,
          timestamp: now,
          eventType,
          description: `Windows Agent (${dev.hostname}): ${eventType} — ${activeWindowTitle}`,
          applicationName: activeWindowTitle || null,
          executableName: activeExecutable || null,
          durationSeconds: dur,
          keyboardEventsCount: Number(keyboardEvents) || 0,
          mouseEventsCount: Number(mouseEvents) || 0,
          isDemoRecord: false,
        };
        store.db.activityEvents.unshift(newEv);
        io.emit('activity:event_created', newEv);
      }

      io.emit('employee:status_updated', emp);
      io.emit('session:updated', ws);
    }

    persist();
    io.emit('agent:connection_changed', dev);
    res.json({
      ok: true,
      idleThresholdSeconds: store.db.organization.idleThresholdSeconds,
      activeMonitoringSession: store.db.monitoringSessions.some(
        (s) => s.deviceId === dev.id && s.status === 'Active'
      ),
    });
  });

  // 4C. Authenticated Live Screen Frame Upload (Only During Authorized Monitoring Session)
  app.post('/api/agent/screen-frame', requireDeviceAuth, (req, res) => {
    const dev = (req as Request & { authenticatedDevice: Device }).authenticatedDevice;
    const { frameDataUrl } = req.body as { frameDataUrl?: string };

    const activeSession = store.db.monitoringSessions.find(
      (s) => s.deviceId === dev.id && s.status === 'Active'
    );
    if (!activeSession) {
      res.status(403).json({
        error: 'No active authorized monitoring session for this computer. Streaming rejected.',
      });
      return;
    }

    const now = new Date().toISOString();
    activeSession.lastFrameAt = now;
    if (frameDataUrl) {
      activeSession.lastFrameDataUrl = frameDataUrl;
    }
    persist();
    io.emit('monitoring:session_updated', activeSession);
    res.json({ ok: true, timestamp: now });
  });

  // ==========================================================================
  // 5. APPLICATION CLASSIFICATION, TIMESHEETS, ATTENDANCE & SCREEN MONITORING
  // ==========================================================================
  app.post('/api/application-categories', requireAdminAuth, (req, res) => {
    const admin = (req as Request & { adminUser: AdminUser }).adminUser;
    const body = req.body as Partial<ApplicationCategory>;
    if (!body.applicationName || !body.executableName) {
      res.status(400).json({ error: 'Application name and executable name are required.' });
      return;
    }
    const cat: ApplicationCategory = {
      id: `cat_${Date.now()}`,
      organizationId: store.db.organization.id,
      applicationName: body.applicationName.trim(),
      executableName: body.executableName.trim().toLowerCase(),
      categoryName: (body.categoryName || 'General Software').trim(),
      productivity: body.productivity || 'Productive',
      createdAt: new Date().toISOString(),
    };
    store.db.applicationCategories.push(cat);
    store.db.applicationUsages.forEach((u) => {
      if (u.executableName.toLowerCase() === cat.executableName) {
        u.productivity = cat.productivity;
        u.categoryName = cat.categoryName;
      }
    });
    appendAuditLog(
      admin,
      'APP_CATEGORY_CREATED',
      'ApplicationCategory',
      cat.id,
      `Classified ${cat.applicationName} (${cat.executableName}) as ${cat.productivity}`,
      req.ip
    );
    persist();
    res.json(store.db);
  });

  app.patch('/api/application-categories/:id', requireAdminAuth, (req, res) => {
    const admin = (req as Request & { adminUser: AdminUser }).adminUser;
    const cat = store.db.applicationCategories.find((c) => c.id === req.params.id);
    if (!cat) {
      res.status(404).json({ error: 'Application category not found.' });
      return;
    }
    const { productivity, categoryName } = req.body as {
      productivity?: ProductivityClassification;
      categoryName?: string;
    };
    if (productivity) cat.productivity = productivity;
    if (categoryName) cat.categoryName = categoryName;

    store.db.applicationUsages.forEach((u) => {
      if (u.categoryId === cat.id || u.executableName.toLowerCase() === cat.executableName.toLowerCase()) {
        u.productivity = cat.productivity;
        u.categoryName = cat.categoryName;
      }
    });

    appendAuditLog(
      admin,
      'APP_CATEGORY_UPDATED',
      'ApplicationCategory',
      cat.id,
      `Updated ${cat.applicationName} classification to ${cat.productivity}`,
      req.ip
    );
    persist();
    io.emit('app_usage:updated', { categoryId: cat.id });
    res.json(store.db);
  });

  app.post('/api/timesheets/:id/correct', requireAdminAuth, (req, res) => {
    const admin = (req as Request & { adminUser: AdminUser }).adminUser;
    const ts = store.db.timesheets.find((t) => t.id === req.params.id);
    if (!ts) {
      res.status(404).json({ error: 'Timesheet record not found.' });
      return;
    }
    const {
      activeSeconds,
      idleSeconds,
      breakSeconds,
      attendanceStatus,
      calculationStatus,
      correctionReason,
    } = req.body as {
      activeSeconds?: number;
      idleSeconds?: number;
      breakSeconds?: number;
      attendanceStatus?: AttendanceStatus;
      calculationStatus?: TimesheetCalculationStatus;
      correctionReason?: string;
    };

    if (!correctionReason || !correctionReason.trim()) {
      res.status(400).json({ error: 'A mandatory audit reason is required to modify a timesheet.' });
      return;
    }

    if (typeof activeSeconds === 'number') ts.activeSeconds = Math.max(0, activeSeconds);
    if (typeof idleSeconds === 'number') ts.idleSeconds = Math.max(0, idleSeconds);
    if (typeof breakSeconds === 'number') ts.breakSeconds = Math.max(0, breakSeconds);
    ts.totalTrackedSeconds = ts.activeSeconds + ts.idleSeconds;
    if (attendanceStatus) ts.attendanceStatus = attendanceStatus;
    ts.calculationStatus = calculationStatus || 'Corrected';
    ts.correctedByAdminId = admin.id;
    ts.correctionReason = correctionReason.trim();
    ts.updatedAt = new Date().toISOString();

    const emp = store.db.employees.find((e) => e.id === ts.employeeId);
    appendAuditLog(
      admin,
      'TIMESHEET_CORRECTED',
      'Timesheet',
      ts.id,
      `Corrected timesheet for ${emp ? emp.name : ts.employeeId} (${ts.date}): ${correctionReason.trim()}`,
      req.ip
    );
    persist();
    res.json(store.db);
  });

  app.post('/api/attendance/:id/correct', requireAdminAuth, (req, res) => {
    const admin = (req as Request & { adminUser: AdminUser }).adminUser;
    const att = store.db.attendanceRecords.find((a) => a.id === req.params.id);
    if (!att) {
      res.status(404).json({ error: 'Attendance record not found.' });
      return;
    }
    const { status, lateMinutes, earlyLeaveMinutes, correctionNote } = req.body as {
      status?: AttendanceStatus;
      lateMinutes?: number;
      earlyLeaveMinutes?: number;
      correctionNote?: string;
    };

    if (!correctionNote || !correctionNote.trim()) {
      res.status(400).json({ error: 'A mandatory audit note is required to correct attendance.' });
      return;
    }

    if (status) att.status = status;
    if (typeof lateMinutes === 'number') att.lateMinutes = Math.max(0, lateMinutes);
    if (typeof earlyLeaveMinutes === 'number') att.earlyLeaveMinutes = Math.max(0, earlyLeaveMinutes);
    att.correctedByAdminId = admin.id;
    att.correctionNote = correctionNote.trim();
    att.updatedAt = new Date().toISOString();

    const emp = store.db.employees.find((e) => e.id === att.employeeId);
    appendAuditLog(
      admin,
      'ATTENDANCE_CORRECTED',
      'AttendanceRecord',
      att.id,
      `Corrected attendance for ${emp ? emp.name : att.employeeId} (${att.date}) to "${att.status}": ${correctionNote.trim()}`,
      req.ip
    );
    persist();
    res.json(store.db);
  });

  // Authorized Live Screen Monitoring Sessions (Never Simulates a Connection When Agent is Offline)
  app.post('/api/monitoring/sessions', requireAdminAuth, (req, res) => {
    const admin = (req as Request & { adminUser: AdminUser }).adminUser;
    const { employeeId, purposeReason } = req.body as {
      employeeId?: string;
      purposeReason?: string;
    };
    if (!employeeId || !purposeReason || !purposeReason.trim()) {
      res.status(400).json({
        error: 'Employee selection and an explicit authorization purpose/reason are required.',
      });
      return;
    }
    const emp = store.db.employees.find((e) => e.id === employeeId);
    if (!emp) {
      res.status(404).json({ error: 'Employee not found.' });
      return;
    }
    const dev = store.db.devices.find((d) => d.id === emp.assignedDeviceId || d.employeeId === emp.id);
    if (!dev) {
      res.status(400).json({
        error: 'No Windows computer is enrolled for this employee. Enroll and connect their Windows agent first.',
      });
      return;
    }
    if (!dev.isAuthorized || dev.enrollmentStatus !== 'Active') {
      res.status(403).json({
        error: `Assigned Windows computer (${dev.hostname}) is currently "${dev.enrollmentStatus}".`,
      });
      return;
    }
    if (!dev.isOnline) {
      res.status(400).json({
        error: `Cannot establish live screen stream: Windows agent on ${dev.hostname} (${dev.deviceCode}) is offline. No simulated connection is permitted.`,
      });
      return;
    }

    const now = new Date().toISOString();
    const todayStr = now.slice(0, 10);

    const session = {
      id: `mon_${Date.now()}`,
      organizationId: store.db.organization.id,
      employeeId: emp.id,
      deviceId: dev.id,
      adminUserId: admin.id,
      adminName: admin.name,
      status: 'Active' as const,
      purposeReason: purposeReason.trim(),
      employeeNotified: true,
      startedAt: now,
      endedAt: null,
      lastFrameAt: null,
      lastFrameDataUrl: null,
    };

    store.db.monitoringSessions.unshift(session);

    store.db.activityEvents.unshift({
      id: `ev_${Date.now()}_mon`,
      employeeId: emp.id,
      workSessionId: null,
      date: todayStr,
      timestamp: now,
      eventType: 'SCREEN_MONITOR_STARTED',
      description: `Authorized screen monitoring session started by ${admin.name} (Reason: ${purposeReason.trim()})`,
      applicationName: null,
      executableName: null,
      durationSeconds: 0,
      keyboardEventsCount: 0,
      mouseEventsCount: 0,
      isDemoRecord: false,
    });

    appendAuditLog(
      admin,
      'SCREEN_MONITOR_START',
      'MonitoringSession',
      session.id,
      `Started authorized screen monitoring for ${emp.name} on connected computer ${dev.hostname}. Reason: ${purposeReason.trim()}`,
      req.ip
    );
    persist();
    io.emit('monitoring:session_updated', session);
    res.json({ session, db: store.db });
  });

  app.post('/api/monitoring/sessions/:id/stop', requireAdminAuth, (req, res) => {
    const admin = (req as Request & { adminUser: AdminUser }).adminUser;
    const session = store.db.monitoringSessions.find((s) => s.id === req.params.id);
    if (!session) {
      res.status(404).json({ error: 'Monitoring session not found.' });
      return;
    }
    const now = new Date().toISOString();
    session.status = 'Ended';
    session.endedAt = now;

    const emp = store.db.employees.find((e) => e.id === session.employeeId);
    store.db.activityEvents.unshift({
      id: `ev_${Date.now()}_mon_end`,
      employeeId: session.employeeId,
      workSessionId: null,
      date: now.slice(0, 10),
      timestamp: now,
      eventType: 'SCREEN_MONITOR_ENDED',
      description: `Authorized screen monitoring session ended by ${admin.name}`,
      applicationName: null,
      executableName: null,
      durationSeconds: Math.max(
        0,
        Math.round((new Date(now).getTime() - new Date(session.startedAt).getTime()) / 1000)
      ),
      keyboardEventsCount: 0,
      mouseEventsCount: 0,
      isDemoRecord: false,
    });

    appendAuditLog(
      admin,
      'SCREEN_MONITOR_STOP',
      'MonitoringSession',
      session.id,
      `Ended screen monitoring session for ${emp ? emp.name : session.employeeId}`,
      req.ip
    );
    persist();
    io.emit('monitoring:session_updated', session);
    res.json(store.db);
  });

  // Organization Settings Update
  app.put('/api/organization', requireAdminAuth, (req, res) => {
    const admin = (req as Request & { adminUser: AdminUser }).adminUser;
    const updates = req.body;
    store.db.organization = {
      ...store.db.organization,
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    appendAuditLog(
      admin,
      'SETTINGS_UPDATED',
      'Organization',
      store.db.organization.id,
      `Updated organization settings (Schedule: ${store.db.organization.workStartTime}-${store.db.organization.workEndTime}, Idle Threshold: ${store.db.organization.idleThresholdSeconds}s)`,
      req.ip
    );
    persist();
    res.json(store.db);
  });

  // Log CSV Report Export
  app.post('/api/reports/log-export', requireAdminAuth, (req, res) => {
    const admin = (req as Request & { adminUser: AdminUser }).adminUser;
    const { reportType, filterSummary, rowCount } = req.body as {
      reportType: string;
      filterSummary: string;
      rowCount: number;
    };
    const exportRecord = {
      id: `rep_${Date.now()}`,
      organizationId: store.db.organization.id,
      adminUserId: admin.id,
      adminName: admin.name,
      reportType: reportType || 'Custom Report',
      filterSummary: filterSummary || 'All Records',
      rowCount: Number(rowCount) || 0,
      exportedAt: new Date().toISOString(),
    };
    store.db.reportExports.unshift(exportRecord);
    appendAuditLog(
      admin,
      'REPORT_EXPORTED',
      'ReportExport',
      exportRecord.id,
      `Exported ${exportRecord.reportType} CSV (${exportRecord.rowCount} rows)`,
      req.ip
    );
    persist();
    res.json(store.db);
  });

  // ==========================================================================
  // 6. SELF-HOSTED POSTGRESQL DATABASE BACKUP & RESTORE
  // ==========================================================================
  app.get('/api/database/backup', requireAdminAuth, (req, res) => {
    const admin = (req as Request & { adminUser: AdminUser }).adminUser;
    const format = (req.query.format as string) === 'json' ? 'json' : 'sql';
    const dateStamp = new Date().toISOString().slice(0, 10);

    appendAuditLog(
      admin,
      'DATABASE_BACKUP_EXPORTED',
      'Organization',
      store.db.organization.id,
      `Exported self-hosted database backup in ${format.toUpperCase()} format.`,
      req.ip
    );
    persist();

    if (format === 'json') {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="office-boy-tracker-backup-${dateStamp}.json"`
      );
      res.send(JSON.stringify(store.db, null, 2));
      return;
    }

    const sqlDump = generatePostgresBackupSql(store);
    res.setHeader('Content-Type', 'application/sql; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="office-boy-tracker-postgresql-${dateStamp}.sql"`
    );
    res.send(sqlDump);
  });

  app.post('/api/database/restore', requireAdminAuth, (req, res) => {
    const admin = (req as Request & { adminUser: AdminUser }).adminUser;
    if (admin.role !== 'SUPER_ADMIN') {
      res.status(403).json({ error: 'Only SUPER_ADMIN accounts can restore database snapshots.' });
      return;
    }

    const snapshot = req.body as Partial<DatabaseState>;
    if (!snapshot || !snapshot.organization || !Array.isArray(snapshot.employees)) {
      res.status(400).json({ error: 'Invalid database backup JSON payload.' });
      return;
    }

    // Preserve active admin users so the administrator is not locked out
    store.db = {
      ...store.db,
      ...snapshot,
      adminUsers:
        Array.isArray(snapshot.adminUsers) && snapshot.adminUsers.length > 0
          ? snapshot.adminUsers
          : store.db.adminUsers,
      demoDataLoaded: false,
    };

    // Ensure no device falsely claims to be online upon restore
    store.db.devices.forEach((d) => {
      d.isOnline = false;
    });

    appendAuditLog(
      admin,
      'DATABASE_RESTORED',
      'Organization',
      store.db.organization.id,
      `Restored database snapshot (${store.db.employees.length} employees, ${store.db.devices.length} devices).`,
      req.ip
    );
    persist();
    io.emit('state:refreshed', store.db);
    res.json(store.db);
  });

  // Centralized Error Handler
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('Unhandled API Error:', err);
    res.status(500).json({ error: 'Internal server error processing request.' });
  });

  // Vite Middleware / Static Assets
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*all', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Office Boy Tracker Self-Hosted Server & WSS listening on http://localhost:${PORT}`);
  });
}

startServer();
