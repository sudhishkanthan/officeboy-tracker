export type AdminRole = 'SUPER_ADMIN' | 'HR_MANAGER' | 'TEAM_LEAD' | 'AUDITOR';
export type EmploymentStatus = 'Active' | 'Inactive' | 'On Leave';
export type EmployeeActivityStatus = 'Active' | 'Idle' | 'On Break' | 'Offline';
export type DeviceEnrollmentStatus = 'Pending Approval' | 'Active' | 'Deactivated' | 'Revoked';
export type AttendanceStatus =
  | 'Present'
  | 'Absent'
  | 'Late Arrival'
  | 'Early Departure'
  | 'Half Day'
  | 'Leave'
  | 'Holiday'
  | 'Weekly Off';
export type ProductivityClassification = 'Productive' | 'Neutral' | 'Nonproductive';
export type TimesheetCalculationStatus = 'In Progress' | 'Finalized' | 'Corrected';
export type DateRangePreset = 'today' | 'yesterday' | 'week' | 'month' | 'custom';

export type TimelineEventType =
  | 'AGENT_STARTED'
  | 'SESSION_STARTED'
  | 'ACTIVE_STARTED'
  | 'IDLE_STARTED'
  | 'BREAK_STARTED'
  | 'BREAK_ENDED'
  | 'APP_SWITCHED'
  | 'APP_INTERVAL_ENDED'
  | 'KEYBOARD_MOUSE_ACTIVITY'
  | 'SCREEN_MONITOR_STARTED'
  | 'SCREEN_MONITOR_ENDED'
  | 'AGENT_DISCONNECTED'
  | 'AGENT_RECONNECTED'
  | 'SESSION_ENDED';

export interface Organization {
  id: string;
  name: string;
  legalName: string;
  industry: string;
  timezone: string;
  workStartTime: string; // e.g., "09:30"
  workEndTime: string; // e.g., "18:30"
  gracePeriodMinutes: number; // e.g., 15
  halfDayThresholdHours: number; // e.g., 4.0
  idleThresholdSeconds: number; // default 300 (5 minutes)
  weekendDays: string[];
  holidays: string[];
  requireMonitoringConsent: boolean;
  monitoringNoticeText: string;
  dataRetentionDays: number;
  csvDelimiter: string;
  csvPreventFormulaInjection: boolean;
  sessionTimeoutMinutes: number;
  companyCode?: string; // e.g., "SWOR-6156"
  previousCompanyCodes?: string[]; // Previous or alias codes, e.g. ["FGLW-8942"]
  adminName?: string; // e.g., "Sudhish Kanthan"
  adminEmail?: string; // e.g., "sudhish@gmail.com"
  hostSecurityCode?: string; // Host administration security PIN
  isHostConfigured?: boolean;
  licenseKey?: string; // Product license key (e.g. NPS-OBT-8942-7741-9258-ENT)
  licenseTier?: string; // e.g., "ENTERPRISE", "CORPORATE", "PROFESSIONAL", "ULTIMATE"
  licensedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminUser {
  id: string;
  organizationId: string;
  username: string;
  email: string;
  name: string;
  role: AdminRole;
  isActive: boolean;
  lastLoginAt: string | null;
  pin?: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface Department {
  id: string;
  organizationId: string;
  name: string;
  code: string;
  managerName: string;
  description: string;
  createdAt: string;
}

export interface Team {
  id: string;
  organizationId: string;
  departmentId: string;
  name: string;
  leadName: string;
  description: string;
  createdAt: string;
}

export interface Employee {
  hasPassword?: boolean;
  hasPin?: boolean;
  id: string;
  organizationId: string;
  employeeCode: string;
  name: string;
  email: string;
  username?: string;
  password?: string;
  pin?: string | null;
  isArchived?: boolean;
  archivedAt?: string | null;
  departmentId: string;
  teamId: string | null;
  designation: string;
  employmentStatus: EmploymentStatus;
  currentStatus: EmployeeActivityStatus;
  assignedDeviceId: string | null;
  avatarColor: string;
  isDemoRecord: boolean;
  lanIp?: string | null;
  lanConnectedAt?: string | null;
  lastActiveExe?: string | null;
  lastActiveWindowTitle?: string | null;
  lastSyncAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DiscoveredHost {
  companyCode: string;
  previousCompanyCodes?: string[];
  companyName: string;
  adminName?: string;
  lanIp: string;
  port: number;
  lanUrl: string;
  hostIp?: string;
}

export interface LanConnectionInfo {
  lanIp: string;
  port: number;
  lanUrl: string;
  hostName: string;
  allInterfaces: { ip: string; iface: string }[];
  connectedLanEmployees: {
    employeeId: string;
    employeeName: string;
    employeeCode: string;
    departmentName: string;
    lanIp: string;
    connectedAt: string;
    currentStatus: EmployeeActivityStatus;
    lastPingAt: string;
  }[];
}

export interface Device {
  id: string;
  organizationId: string;
  employeeId: string | null;
  deviceCode: string;
  hostname: string;
  osVersion: string;
  agentVersion: string;
  enrollmentTokenPreview: string;
  enrollmentStatus: DeviceEnrollmentStatus;
  isAuthorized: boolean;
  isOnline: boolean;
  screenStreamAllowed: boolean;
  lastHeartbeatAt: string | null;
  enrolledAt: string | null;
  ipAddress: string;
  createdAt: string;
}

export interface AgentHeartbeat {
  id: string;
  deviceId: string;
  timestamp: string;
  cpuUsagePercent: number;
  memoryUsageMb: number;
  currentStatus: EmployeeActivityStatus;
  activeWindowTitle: string;
  activeExecutable: string;
  secondsSinceInput: number;
}

export interface WorkSession {
  // Derived for reporting only.
  productiveSeconds?: number;
  nonproductiveSeconds?: number;
  resumeApprovedBy?: string;
  resumeApprovedAt?: string;
  closeReason?: 'shutdown' | 'end-shift';
  connectionStartedAt?: string;
  lastClientPingAt?: string;
  lastLanReceivedAt?: string;
  lanInput?: { clicks: number; keys: number };
  id: string;
  employeeId: string;
  deviceId: string | null;
  date: string; // YYYY-MM-DD
  systemLoginAt: string;
  systemLogoutAt: string | null;
  firstActivityAt: string | null;
  lastActivityAt: string | null;
  activeSeconds: number;
  idleSeconds: number;
  breakSeconds: number;
  offlineSeconds: number;
  keyboardEventsCount: number;
  mouseEventsCount: number;
  status: 'Active' | 'Idle' | 'On Break' | 'Completed';
  isDemoRecord: boolean;
}

export interface ActivityEvent {
  id: string;
  employeeId: string;
  workSessionId: string | null;
  date: string; // YYYY-MM-DD
  timestamp: string;
  eventType: TimelineEventType;
  description: string;
  applicationName: string | null;
  executableName: string | null;
  durationSeconds: number;
  keyboardEventsCount: number;
  mouseEventsCount: number;
  isDemoRecord: boolean;
}

export interface ApplicationCategory {
  id: string;
  organizationId: string;
  applicationName: string;
  executableName: string;
  categoryName: string;
  productivity: ProductivityClassification;
  createdAt: string;
}

export interface ApplicationUsage {
  id: string;
  employeeId: string;
  date: string; // YYYY-MM-DD
  applicationName: string;
  executableName: string;
  categoryId: string | null;
  categoryName: string;
  productivity: ProductivityClassification;
  durationSeconds: number;
  firstUsedAt: string;
  lastUsedAt: string;
  keyboardEventsCount: number;
  mouseEventsCount: number;
  isDemoRecord: boolean;
}

export interface AttendanceRecord {
  id: string;
  employeeId: string;
  date: string; // YYYY-MM-DD
  status: AttendanceStatus;
  firstLoginAt: string | null;
  lastLogoutAt: string | null;
  totalTrackedSeconds: number;
  activeSeconds: number;
  idleSeconds: number;
  breakSeconds: number;
  lateMinutes: number;
  earlyLeaveMinutes: number;
  correctedByAdminId: string | null;
  correctionNote: string | null;
  isDemoRecord: boolean;
  updatedAt: string;
}

export interface Timesheet {
  id: string;
  employeeId: string;
  date: string; // YYYY-MM-DD
  systemLoginAt: string | null;
  systemLogoutAt: string | null;
  firstActivityAt: string | null;
  lastActivityAt: string | null;
  totalTrackedSeconds: number;
  activeSeconds: number;
  idleSeconds: number;
  breakSeconds: number;
  offlineSeconds: number;
  sessionCount: number;
  attendanceStatus: AttendanceStatus;
  calculationStatus: TimesheetCalculationStatus;
  correctedByAdminId: string | null;
  correctionReason: string | null;
  isDemoRecord: boolean;
  updatedAt: string;
}

export interface MonitoringSession {
  id: string;
  organizationId: string;
  employeeId: string;
  deviceId: string;
  adminUserId: string;
  adminName: string;
  status: 'Active' | 'Ended' | 'Offline';
  purposeReason: string;
  employeeNotified: boolean;
  startedAt: string;
  endedAt: string | null;
  lastFrameAt: string | null;
  lastFrameDataUrl?: string | null;
}

export interface ReportExport {
  id: string;
  organizationId: string;
  adminUserId: string;
  adminName: string;
  reportType: string;
  filterSummary: string;
  rowCount: number;
  exportedAt: string;
}

export interface AuditLog {
  id: string;
  organizationId: string;
  adminUserId: string | null;
  adminName: string;
  action: string;
  targetEntity: string;
  targetId: string | null;
  details: string;
  ipAddress: string;
  timestamp: string;
}

export interface DatabaseState {
  organization: Organization;
  adminUsers: AdminUser[];
  departments: Department[];
  teams: Team[];
  employees: Employee[];
  devices: Device[];
  agentHeartbeats: AgentHeartbeat[];
  workSessions: WorkSession[];
  activityEvents: ActivityEvent[];
  applicationCategories: ApplicationCategory[];
  applicationUsages: ApplicationUsage[];
  attendanceRecords: AttendanceRecord[];
  timesheets: Timesheet[];
  monitoringSessions: MonitoringSession[];
  reportExports: ReportExport[];
  auditLogs: AuditLog[];
  demoDataLoaded: boolean;
}
