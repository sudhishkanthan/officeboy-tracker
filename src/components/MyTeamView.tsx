import React, { useState, useMemo } from 'react';
import {
  Search,
  UserPlus,
  Edit2,
  Power,
  Eye,
  EyeOff,
  Key,
  Lock,
  ChevronLeft,
  ChevronRight,
  Monitor,
  ArrowUpDown,
  X,
  Award,
  Archive,
  ArchiveRestore,
  Trash2,
  KeyRound,
  AlertTriangle,
} from 'lucide-react';
import type { DatabaseState, Employee, EmploymentStatus } from '../types';
import {
  formatDuration,
  formatTimeShort,
  formatRelativeSync,
  getInitials,
  getActivityStatusColor,
  getAttendanceStatusColor,
} from '../utils/formatters';

interface MyTeamViewProps {
  db: DatabaseState;
  onCreateEmployee: (payload: Partial<Employee> & { createDeviceHostname?: string }) => Promise<void>;
  onUpdateEmployee: (id: string, updates: Partial<Employee>) => Promise<void>;
  onDeleteEmployee?: (id: string) => Promise<void>;
  onViewReportCard?: (employee: Employee) => void;
}

export const MyTeamView: React.FC<MyTeamViewProps> = ({
  db,
  onCreateEmployee,
  onUpdateEmployee,
  onDeleteEmployee,
  onViewReportCard,
}) => {
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [teamFilter, setTeamFilter] = useState('ALL');
  const [empStatusFilter, setEmpStatusFilter] = useState('ALL');
  const [activityStatusFilter, setActivityStatusFilter] = useState('ALL');
  const [archiveFilter, setArchiveFilter] = useState<'active' | 'archived' | 'all'>('active');
  const [sortBy, setSortBy] = useState<'employeeCode' | 'name' | 'lastSyncAt'>('employeeCode');
  const [sortAsc, setSortAsc] = useState(true);
  const [page, setPage] = useState(1);
  const pageSize = 8;

  // Modals
  const [selectedDetailEmp, setSelectedDetailEmp] = useState<Employee | null>(null);
  const [editingEmp, setEditingEmp] = useState<Employee | null>(null);
  const [isAddOpen, setIsAddOpen] = useState(false);

  // Quick Access PIN Management Modal
  const [pinModalEmp, setPinModalEmp] = useState<Employee | null>(null);
  const [newPinValue, setNewPinValue] = useState('');
  const [pinModalError, setPinModalError] = useState<string | null>(null);
  const [pinSaving, setPinSaving] = useState(false);
  const [revealedPins, setRevealedPins] = useState<Record<string, boolean>>({});

  // Delete Employee Confirmation Modal
  const [deleteConfirmEmp, setDeleteConfirmEmp] = useState<Employee | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Add/Edit Form State
  const [formName, setFormName] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formCode, setFormCode] = useState('');
  const [formUsername, setFormUsername] = useState('');
  const [formPassword, setFormPassword] = useState('123456');
  const [showFormPassword, setShowFormPassword] = useState(false);
  const [formPin, setFormPin] = useState('');
  const [formDesignation, setFormDesignation] = useState('Tax Associate');
  const [formDeptId, setFormDeptId] = useState(db.departments[0]?.id || '');
  const [formTeamId, setFormTeamId] = useState(db.teams[0]?.id || '');
  const [formDeviceHostname, setFormDeviceHostname] = useState('');
  const [formEmploymentStatus, setFormEmploymentStatus] = useState<EmploymentStatus>('Active');
  const [revealedPasswords, setRevealedPasswords] = useState<Record<string, boolean>>({});

  const togglePasswordVisibility = (id: string) => {
    setRevealedPasswords((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const togglePinVisibility = (id: string) => {
    setRevealedPins((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const todayStr = new Date().toISOString().slice(0, 10);

  const openAddModal = () => {
    setEditingEmp(null);
    const code = `EMP-${1001 + db.employees.length}`;
    setFormName('');
    setFormEmail('');
    setFormCode(code);
    setFormUsername(code.toLowerCase());
    setFormPassword('123456');
    setShowFormPassword(false);
    setFormPin('');
    setFormDesignation('Senior Associate');
    setFormDeptId(db.departments[0]?.id || '');
    setFormTeamId(db.teams[0]?.id || '');
    setFormDeviceHostname(`DESKTOP-WS${101 + db.devices.length}`);
    setFormEmploymentStatus('Active');
    setIsAddOpen(true);
  };

  const openEditModal = (emp: Employee) => {
    setEditingEmp(emp);
    setFormName(emp.name);
    setFormEmail(emp.email);
    setFormCode(emp.employeeCode);
    setFormUsername(emp.username || emp.employeeCode.toLowerCase());
    setFormPassword(emp.password || '123456');
    setShowFormPassword(false);
    setFormPin(emp.pin || '');
    setFormDesignation(emp.designation);
    setFormDeptId(emp.departmentId);
    setFormTeamId(emp.teamId || '');
    setFormEmploymentStatus(emp.employmentStatus);
    setFormDeviceHostname('');
    setIsAddOpen(true);
  };

  const handleSaveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim() || !formEmail.trim()) return;
    const trimmedUsername = formUsername.trim() || formCode.trim().toLowerCase();
    const trimmedPassword = formPassword.trim() || '123456';
    const trimmedPin = formPin.trim() || null;

    if (editingEmp) {
      await onUpdateEmployee(editingEmp.id, {
        name: formName.trim(),
        email: formEmail.trim(),
        username: trimmedUsername,
        password: trimmedPassword,
        pin: trimmedPin,
        designation: formDesignation.trim(),
        teamId: formTeamId || null,
        employmentStatus: formEmploymentStatus,
      });
    } else {
      await onCreateEmployee({
        name: formName.trim(),
        email: formEmail.trim(),
        employeeCode: formCode.trim(),
        username: trimmedUsername,
        password: trimmedPassword,
        pin: trimmedPin,
        designation: formDesignation.trim(),
        teamId: formTeamId || null,
        employmentStatus: formEmploymentStatus,
        createDeviceHostname: formDeviceHostname.trim(),
      });
    }
    setIsAddOpen(false);
  };

  const statusCounts = useMemo(() => {
    return {
      Active: db.employees.filter((e) => e.currentStatus === 'Active').length,
      Idle: db.employees.filter((e) => e.currentStatus === 'Idle').length,
      Break: db.employees.filter((e) => e.currentStatus === 'On Break').length,
      Offline: db.employees.filter((e) => e.currentStatus === 'Offline').length,
    };
  }, [db.employees]);

  const filteredEmployees = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = db.employees.filter((e) => {
      if (archiveFilter === 'active' && e.isArchived) return false;
      if (archiveFilter === 'archived' && !e.isArchived) return false;
      if (deptFilter !== 'ALL' && e.departmentId !== deptFilter) return false;
      if (teamFilter !== 'ALL' && e.teamId !== teamFilter) return false;
      if (empStatusFilter !== 'ALL' && e.employmentStatus !== empStatusFilter) return false;
      if (activityStatusFilter !== 'ALL' && e.currentStatus !== activityStatusFilter) return false;
      if (q) {
        return (
          e.name.toLowerCase().includes(q) ||
          e.email.toLowerCase().includes(q) ||
          e.employeeCode.toLowerCase().includes(q) ||
          e.designation.toLowerCase().includes(q) ||
          (e.pin && e.pin.includes(q))
        );
      }
      return true;
    });

    list.sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'name') cmp = a.name.localeCompare(b.name);
      else if (sortBy === 'employeeCode') cmp = a.employeeCode.localeCompare(b.employeeCode);
      else {
        const tA = a.lastSyncAt ? new Date(a.lastSyncAt).getTime() : 0;
        const tB = b.lastSyncAt ? new Date(b.lastSyncAt).getTime() : 0;
        cmp = tA - tB;
      }
      return sortAsc ? cmp : -cmp;
    });

    return list;
  }, [
    db.employees,
    search,
    deptFilter,
    teamFilter,
    empStatusFilter,
    activityStatusFilter,
    archiveFilter,
    sortBy,
    sortAsc,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredEmployees.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedEmployees = filteredEmployees.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize
  );

  const toggleSort = (col: 'employeeCode' | 'name' | 'lastSyncAt') => {
    if (sortBy === col) setSortAsc(!sortAsc);
    else {
      setSortBy(col);
      setSortAsc(true);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#15437E] dark:text-blue-400">
            WORKFORCE DIRECTORY &amp; TELEMETRY ROSTER
          </div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">
            Employee Directory &amp; Team Roster ({filteredEmployees.length})
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Manage employee accounts, department/team assignments, Windows workstation bindings, and real-time activity states
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Quick Status Legend Badges (Active, Idle, Break, Offline) */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setActivityStatusFilter(activityStatusFilter === 'Active' ? 'ALL' : 'Active');
                setPage(1);
              }}
              className={`${getActivityStatusColor('Active').badge} cursor-pointer transition-opacity ${activityStatusFilter !== 'ALL' && activityStatusFilter !== 'Active'
                ? 'opacity-50'
                : ''
                }`}
            >
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              <span>Active: {statusCounts.Active}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActivityStatusFilter(activityStatusFilter === 'Idle' ? 'ALL' : 'Idle');
                setPage(1);
              }}
              className={`${getActivityStatusColor('Idle').badge} cursor-pointer transition-opacity ${activityStatusFilter !== 'ALL' && activityStatusFilter !== 'Idle'
                ? 'opacity-50'
                : ''
                }`}
            >
              <span className="w-2 h-2 rounded-full bg-amber-500" />
              <span>Idle: {statusCounts.Idle}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActivityStatusFilter(activityStatusFilter === 'On Break' ? 'ALL' : 'On Break');
                setPage(1);
              }}
              className={`${getActivityStatusColor('Break').badge} cursor-pointer transition-opacity ${activityStatusFilter !== 'ALL' && activityStatusFilter !== 'On Break'
                ? 'opacity-50'
                : ''
                }`}
            >
              <span className="w-2 h-2 rounded-full bg-sky-500" />
              <span>Break: {statusCounts.Break}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActivityStatusFilter(activityStatusFilter === 'Offline' ? 'ALL' : 'Offline');
                setPage(1);
              }}
              className={`${getActivityStatusColor('Offline').badge} cursor-pointer transition-opacity ${activityStatusFilter !== 'ALL' && activityStatusFilter !== 'Offline'
                ? 'opacity-50'
                : ''
                }`}
            >
              <span className="w-2 h-2 rounded-full bg-slate-400" />
              <span>Offline: {statusCounts.Offline}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={openAddModal}
            className="px-4 py-2.5 rounded-lg bg-[#15437E] hover:bg-[#0F3466] text-white text-xs font-extrabold uppercase tracking-wider flex items-center gap-2 shadow-xs transition-colors cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5 text-[#FACC15]" />
            Add Employee
          </button>
        </div>
      </div>

      {/* Filters & Search Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="flex items-center bg-slate-50 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 rounded-lg px-3 py-2">
          <Search className="w-4 h-4 text-slate-400 mr-2 shrink-0" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search ID, name, PIN, role..."
            className="w-full bg-transparent text-xs focus:outline-none text-slate-900 dark:text-white"
          />
        </div>

        <select
          value={archiveFilter}
          onChange={(e) => {
            setArchiveFilter(e.target.value as 'active' | 'archived' | 'all');
            setPage(1);
          }}
          className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200 focus:outline-none font-semibold"
        >
          <option value="active">Active Staff (Non-Archived)</option>
          <option value="archived">Archived Staff Only</option>
          <option value="all">All Staff (Active &amp; Archived)</option>
        </select>

        <select
          value={deptFilter}
          onChange={(e) => {
            setDeptFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200 focus:outline-none"
        >
          <option value="ALL">All Departments</option>
          {db.departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name} ({d.code})
            </option>
          ))}
        </select>

        <select
          value={teamFilter}
          onChange={(e) => {
            setTeamFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200 focus:outline-none"
        >
          <option value="ALL">All Teams</option>
          {db.teams.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>

        <select
          value={activityStatusFilter}
          onChange={(e) => {
            setActivityStatusFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200 focus:outline-none"
        >
          <option value="ALL">All Activity States</option>
          <option value="Active">Active</option>
          <option value="Idle">Idle</option>
          <option value="On Break">Break</option>
          <option value="Offline">Offline</option>
        </select>

        <select
          value={empStatusFilter}
          onChange={(e) => {
            setEmpStatusFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200 focus:outline-none"
        >
          <option value="ALL">All Employment Statuses</option>
          <option value="Active">Active</option>
          <option value="Inactive">Inactive</option>
          <option value="On Leave">On Leave</option>
        </select>
      </div>

      {/* Directory Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                <th className="py-3.5 px-4">
                  <button
                    type="button"
                    onClick={() => toggleSort('employeeCode')}
                    className="flex items-center gap-1 cursor-pointer hover:text-[#15437E]"
                  >
                    ID <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3.5 px-4">
                  <button
                    type="button"
                    onClick={() => toggleSort('name')}
                    className="flex items-center gap-1 cursor-pointer hover:text-[#15437E]"
                  >
                    Employee Name &amp; Email <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3.5 px-4">Department &amp; Team</th>
                <th className="py-3.5 px-4">Designation</th>
                <th className="py-3.5 px-4">Login Credentials</th>
                <th className="py-3.5 px-4">Assigned Device</th>
                <th className="py-3.5 px-4">Employment</th>
                <th className="py-3.5 px-4">Today&apos;s Attendance</th>
                <th className="py-3.5 px-4">Activity Status</th>
                <th className="py-3.5 px-4">
                  <button
                    type="button"
                    onClick={() => toggleSort('lastSyncAt')}
                    className="flex items-center gap-1 cursor-pointer hover:text-[#15437E]"
                  >
                    Last Sync <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {paginatedEmployees.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-10 text-center text-slate-500">
                    No matching employee records found.
                  </td>
                </tr>
              ) : (
                paginatedEmployees.map((emp) => {
                  const dept = db.departments.find((d) => d.id === emp.departmentId);
                  const team = db.teams.find((t) => t.id === emp.teamId);
                  const dev = db.devices.find(
                    (d) => d.id === emp.assignedDeviceId || d.employeeId === emp.id
                  );
                  const todayAtt = db.attendanceRecords.find(
                    (a) => a.employeeId === emp.id && a.date === todayStr
                  );
                  const actColor = getActivityStatusColor(emp.currentStatus);

                  return (
                    <tr
                      key={emp.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3.5 px-4 font-mono font-bold text-[#15437E] dark:text-blue-400">
                        {emp.employeeCode}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2.5">
                          <div
                            className="w-8 h-8 rounded-lg text-white flex items-center justify-center font-bold text-xs shrink-0"
                            style={{ backgroundColor: emp.avatarColor || '#15437E' }}
                          >
                            {getInitials(emp.name)}
                          </div>
                          <div>
                            <div className="font-bold text-slate-900 dark:text-white">
                              {emp.name}
                            </div>
                            <div className="text-[11px] text-slate-500">{emp.email}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">
                          {dept ? dept.name : 'Unassigned'}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {team ? team.name : 'No team assigned'}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-slate-700 dark:text-slate-300 font-medium">
                        {emp.designation}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex flex-col gap-1">
                          <span className="font-mono text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                            {emp.username || emp.employeeCode.toLowerCase()}
                          </span>
                          <div className="flex items-center gap-1.5 text-[11px] font-mono text-slate-500">
                            <span>Pass: {revealedPasswords[emp.id] ? (emp.password || '123456') : '••••••'}</span>
                            <button
                              type="button"
                              onClick={() => togglePasswordVisibility(emp.id)}
                              className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                              title={revealedPasswords[emp.id] ? 'Hide Password' : 'Show Password'}
                            >
                              {revealedPasswords[emp.id] ? (
                                <EyeOff className="w-3 h-3" />
                              ) : (
                                <Eye className="w-3 h-3" />
                              )}
                            </button>
                          </div>
                          <div className="flex items-center gap-1 text-[11px]">
                            {emp.pin ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setPinModalEmp(emp);
                                  setNewPinValue(emp.pin || '');
                                  setPinModalError(null);
                                }}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-mono font-bold hover:bg-blue-100 dark:hover:bg-blue-900/60 cursor-pointer"
                                title="Click to manage PIN"
                              >
                                <Key className="w-2.5 h-2.5 text-[#15437E] dark:text-blue-400" />
                                <span>PIN: {revealedPins[emp.id] ? emp.pin : '••••'}</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setPinModalEmp(emp);
                                  setNewPinValue('');
                                  setPinModalError(null);
                                }}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 text-[10px] font-semibold hover:bg-amber-100 dark:hover:bg-amber-900/40 cursor-pointer"
                                title="Click to allocate a PIN"
                              >
                                <Key className="w-2.5 h-2.5" />
                                <span>+ Set PIN</span>
                              </button>
                            )}
                            {emp.pin && (
                              <button
                                type="button"
                                onClick={() => togglePinVisibility(emp.id)}
                                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer p-0.5"
                                title={revealedPins[emp.id] ? 'Hide PIN' : 'Reveal PIN'}
                              >
                                {revealedPins[emp.id] ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                              </button>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-slate-600 dark:text-slate-400">
                        {dev ? `${dev.hostname} (${dev.deviceCode})` : 'Unassigned'}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex flex-col gap-1 items-start">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold border ${emp.employmentStatus === 'Active'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                              : emp.employmentStatus === 'Inactive'
                                ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800'
                                : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
                              }`}
                          >
                            {emp.employmentStatus}
                          </span>
                          {emp.isArchived && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400 border border-slate-200 dark:border-slate-700">
                              <Archive className="w-2.5 h-2.5" />
                              Archived
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={getAttendanceStatusColor(
                            todayAtt ? todayAtt.status : 'Absent'
                          )}
                        >
                          {todayAtt ? todayAtt.status : 'Absent'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className={actColor.badge}>
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${actColor.dot} ${emp.currentStatus === 'Active' ? 'animate-pulse' : ''
                              }`}
                          />
                          <span>{actColor.label}</span>
                        </span>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-slate-500 tabular-nums">
                        {formatRelativeSync(emp.lastSyncAt)}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setSelectedDetailEmp(emp)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-[#15437E] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            title="View Employee Details"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(emp)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-[#15437E] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            title="Edit Employee"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPinModalEmp(emp);
                              setNewPinValue(emp.pin || '');
                              setPinModalError(null);
                            }}
                            className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/50 cursor-pointer"
                            title={emp.pin ? 'Update or Delete PIN' : 'Allocate PIN'}
                          >
                            <Key className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateEmployee(emp.id, {
                                isArchived: !emp.isArchived,
                                employmentStatus: emp.isArchived ? 'Active' : 'Inactive',
                              })
                            }
                            className={`p-1.5 rounded-lg cursor-pointer ${emp.isArchived
                              ? 'text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/50'
                              : 'text-slate-400 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/50'
                              }`}
                            title={emp.isArchived ? 'Restore / Unarchive Employee' : 'Archive Employee'}
                          >
                            {emp.isArchived ? (
                              <ArchiveRestore className="w-3.5 h-3.5" />
                            ) : (
                              <Archive className="w-3.5 h-3.5" />
                            )}
                          </button>
                          {onDeleteEmployee && (
                            <button
                              type="button"
                              onClick={() => setDeleteConfirmEmp(emp)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
                              title="Permanently Delete Employee"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
          <span>
            Showing {(safePage - 1) * pageSize + 1}–
            {Math.min(safePage * pageSize, filteredEmployees.length)} of {filteredEmployees.length}{' '}
            employees
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="p-1.5 rounded border border-slate-200 disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="font-mono">
              Page {safePage} of {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="p-1.5 rounded border border-slate-200 disabled:opacity-40 cursor-pointer"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Add / Edit Employee Modal */}
      {isAddOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 max-w-lg w-full overflow-hidden shadow-xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {editingEmp ? `Edit Employee — ${editingEmp.employeeCode}` : 'Enroll New Employee'}
              </h3>
              <button
                type="button"
                onClick={() => setIsAddOpen(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEmployee} className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="e.g., Priya Menon"
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Employee Code
                  </label>
                  <input
                    type="text"
                    value={formCode}
                    disabled={Boolean(editingEmp)}
                    onChange={(e) => setFormCode(e.target.value)}
                    className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Work or Google Email *
                  </label>
                  <input
                    type="email"
                    required
                    value={formEmail}
                    onChange={(e) => setFormEmail(e.target.value)}
                    placeholder="e.g. employee@gmail.com"
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                  <span className="text-[10px] text-slate-400 mt-0.5 block">
                    Any email ID. User can sign in immediately via Google.
                  </span>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Designation
                  </label>
                  <input
                    type="text"
                    value={formDesignation}
                    onChange={(e) => setFormDesignation(e.target.value)}
                    placeholder="e.g. Accountant, Staff"
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Assigned Team
                </label>
                <select
                  value={formTeamId}
                  onChange={(e) => setFormTeamId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                >
                  <option value="">No specific team</option>
                  {db.teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Employee Login Credentials */}
              <div className="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200/80 dark:border-slate-700/70 space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-200">
                  <Key className="w-3.5 h-3.5 text-[#15437E] dark:text-blue-400" />
                  <span>Employee Login Credentials (LAN / Client Shift Login)</span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Login Username *
                    </label>
                    <input
                      type="text"
                      required
                      value={formUsername}
                      onChange={(e) => setFormUsername(e.target.value)}
                      placeholder="e.g. priya.m or emp-1002"
                      className="w-full px-3 py-2 font-mono text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Login Password *
                    </label>
                    <div className="relative">
                      <input
                        type={showFormPassword ? 'text' : 'password'}
                        required
                        value={formPassword}
                        onChange={(e) => setFormPassword(e.target.value)}
                        placeholder="••••••"
                        className="w-full px-3 py-2 pr-9 font-mono text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                      />
                      <button
                        type="button"
                        onClick={() => setShowFormPassword((prev) => !prev)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                        title={showFormPassword ? 'Hide password' : 'Show password'}
                      >
                        {showFormPassword ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Quick Access PIN (4–6 digits, allocated by Admin)
                  </label>
                  <input
                    type="text"
                    maxLength={6}
                    value={formPin}
                    onChange={(e) => setFormPin(e.target.value.replace(/\D/g, ''))}
                    placeholder="e.g. 1234 (optional, for fast 1-click workspace unlock)"
                    className="w-full px-3 py-2 font-mono text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                  <p className="text-[10px] text-slate-400 mt-1">
                    Enables the staff member to unlock their desktop tracker instantly using this PIN instead of typing passwords.
                  </p>
                </div>
                <p className="text-[11px] text-slate-500">
                  Employees enter this username and password to log in and start tracker work sessions on their workstation.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Employment Status
                  </label>
                  <select
                    value={formEmploymentStatus}
                    onChange={(e) => setFormEmploymentStatus(e.target.value as EmploymentStatus)}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  >
                    <option value="Active">Active</option>
                    <option value="Inactive">Inactive</option>
                    <option value="On Leave">On Leave</option>
                  </select>
                </div>

                {!editingEmp && (
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Windows Workstation Hostname
                    </label>
                    <input
                      type="text"
                      value={formDeviceHostname}
                      onChange={(e) => setFormDeviceHostname(e.target.value)}
                      placeholder="DESKTOP-AUD106"
                      className="w-full px-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                    />
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsAddOpen(false)}
                  className="px-4 py-2 rounded-lg text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[#15437E] hover:bg-[#0F3466] text-white font-bold cursor-pointer"
                >
                  {editingEmp ? 'Save Changes' : 'Create Employee'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Employee Detail Drawer / Modal */}
      {selectedDetailEmp && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 max-w-2xl w-full overflow-hidden shadow-xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <div
                  className="w-10 h-10 rounded-lg text-white flex items-center justify-center font-bold text-sm"
                  style={{ backgroundColor: selectedDetailEmp.avatarColor || '#15437E' }}
                >
                  {getInitials(selectedDetailEmp.name)}
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {selectedDetailEmp.name} ({selectedDetailEmp.employeeCode})
                  </h3>
                  <p className="text-xs text-slate-500">
                    {selectedDetailEmp.designation} · {selectedDetailEmp.email}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const emp = selectedDetailEmp;
                    setSelectedDetailEmp(null);
                    if (onViewReportCard && emp) onViewReportCard(emp);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700/60 text-xs font-bold flex items-center gap-1.5 hover:bg-amber-100 dark:hover:bg-amber-900/50 cursor-pointer shadow-2xs"
                >
                  <Award className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  <span>Day Report Card</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedDetailEmp(null)}
                  className="text-slate-400 hover:text-slate-700 p-1"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-6 space-y-4 text-xs max-h-[75vh] overflow-y-auto">
              <div className="grid grid-cols-3 gap-4 bg-slate-50 dark:bg-slate-800/50 p-4 rounded-xl">
                <div>
                  <div className="text-slate-500 mb-1.5">Current Activity Status</div>
                  <span className={getActivityStatusColor(selectedDetailEmp.currentStatus).badge}>
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${getActivityStatusColor(selectedDetailEmp.currentStatus).dot
                        }`}
                    />
                    <span>{getActivityStatusColor(selectedDetailEmp.currentStatus).label}</span>
                  </span>
                </div>
                <div>
                  <div className="text-slate-500">Employment Status</div>
                  <div className="text-sm font-bold mt-1 text-slate-900 dark:text-white">
                    {selectedDetailEmp.employmentStatus}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Last Agent Sync</div>
                  <div className="text-sm font-mono font-bold mt-1 text-slate-900 dark:text-white">
                    {formatRelativeSync(selectedDetailEmp.lastSyncAt)}
                  </div>
                </div>
              </div>

              {/* Login Credentials Box */}
              <div className="p-3.5 bg-blue-50/60 dark:bg-blue-950/30 border border-blue-200/70 dark:border-blue-900/40 rounded-xl flex items-center justify-between">
                <div>
                  <div className="text-[10px] font-bold text-blue-700 dark:text-blue-300 uppercase tracking-wider flex items-center gap-1.5 mb-1">
                    <Key className="w-3 h-3" />
                    Employee Shift Login Credentials
                  </div>
                  <div className="flex items-center gap-5 font-mono text-xs">
                    <div>
                      <span className="text-slate-500">Username: </span>
                      <strong className="text-slate-900 dark:text-slate-100 font-bold">
                        {selectedDetailEmp.username || selectedDetailEmp.employeeCode.toLowerCase()}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500">Password: </span>
                      <strong className="text-slate-900 dark:text-slate-100 font-bold">
                        {revealedPasswords[selectedDetailEmp.id]
                          ? selectedDetailEmp.password || '123456'
                          : '••••••'}
                      </strong>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => togglePasswordVisibility(selectedDetailEmp.id)}
                  className="px-2.5 py-1.5 rounded-lg border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 hover:bg-blue-100/60 dark:hover:bg-blue-900/40 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  title={revealedPasswords[selectedDetailEmp.id] ? 'Hide password' : 'Show password'}
                >
                  {revealedPasswords[selectedDetailEmp.id] ? (
                    <>
                      <EyeOff className="w-3.5 h-3.5" />
                      <span>Hide</span>
                    </>
                  ) : (
                    <>
                      <Eye className="w-3.5 h-3.5" />
                      <span>Reveal</span>
                    </>
                  )}
                </button>
              </div>

              <div>
                <h4 className="font-bold text-slate-900 dark:text-white mb-2">
                  Recent Work Sessions
                </h4>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                  {db.workSessions
                    .filter((w) => w.employeeId === selectedDetailEmp.id)
                    .map((ws) => (
                      <div key={ws.id} className="p-3 flex items-center justify-between">
                        <div>
                          <span className="font-mono font-semibold">{ws.date}</span>
                          <span className="text-slate-500 ml-2">
                            Login {formatTimeShort(ws.systemLoginAt)} · First Input{' '}
                            {formatTimeShort(ws.firstActivityAt)}
                          </span>
                        </div>
                        <div className="font-mono">
                          Active: <strong>{formatDuration(ws.activeSeconds)}</strong> · Idle:{' '}
                          {formatDuration(ws.idleSeconds)}
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Quick Manage PIN Modal */}
      {pinModalEmp && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-sm w-full overflow-hidden shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-blue-100 dark:bg-blue-950 text-[#15437E] dark:text-blue-400 flex items-center justify-center font-bold">
                  <Key className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Quick Access PIN
                  </h3>
                  <p className="text-[11px] text-slate-500">{pinModalEmp.name} ({pinModalEmp.employeeCode})</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPinModalEmp(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <span className="text-[11px] text-slate-500 block mb-1">Current Status:</span>
                {pinModalEmp.pin ? (
                  <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-mono font-bold text-xs">
                    <span>Allocated PIN: {pinModalEmp.pin}</span>
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 text-xs">
                    <span>No PIN currently allocated</span>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {pinModalEmp.pin ? 'Change / Update PIN (4–6 digits)' : 'Allocate New PIN (4–6 digits)'}
                </label>
                <input
                  type="text"
                  maxLength={6}
                  value={newPinValue}
                  onChange={(e) => {
                    setNewPinValue(e.target.value.replace(/\D/g, ''));
                    setPinModalError(null);
                  }}
                  placeholder="Enter 4 to 6 digit PIN (e.g. 1234)"
                  className="w-full text-center font-mono tracking-widest text-base py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:border-[#15437E]"
                />
                {pinModalError && (
                  <p className="text-[11px] text-rose-500 mt-1">{pinModalError}</p>
                )}
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  disabled={pinSaving}
                  onClick={async () => {
                    const cleaned = newPinValue.trim();
                    if (cleaned.length < 4 || cleaned.length > 6) {
                      setPinModalError('PIN must be 4 to 6 digits.');
                      return;
                    }
                    setPinSaving(true);
                    try {
                      await onUpdateEmployee(pinModalEmp.id, { pin: cleaned });
                      setPinModalEmp(null);
                    } finally {
                      setPinSaving(false);
                    }
                  }}
                  className="flex-1 py-2 px-3 rounded-xl bg-[#15437E] hover:bg-[#0F3466] text-white font-bold text-xs uppercase tracking-wider cursor-pointer shadow-xs transition-colors flex items-center justify-center gap-1.5"
                >
                  <Key className="w-3.5 h-3.5 text-[#FACC15]" />
                  <span>{pinSaving ? 'Saving...' : pinModalEmp.pin ? 'Update PIN' : 'Save & Allocate'}</span>
                </button>

                {pinModalEmp.pin && (
                  <button
                    type="button"
                    disabled={pinSaving}
                    onClick={async () => {
                      if (!confirm(`Delete/remove PIN for ${pinModalEmp.name}? They will need to sign in with password.`)) return;
                      setPinSaving(true);
                      try {
                        await onUpdateEmployee(pinModalEmp.id, { pin: null });
                        setPinModalEmp(null);
                      } finally {
                        setPinSaving(false);
                      }
                    }}
                    className="py-2 px-3 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 font-bold text-xs cursor-pointer transition-colors flex items-center gap-1"
                    title="Delete / Remove this PIN"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete PIN</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Employee Confirmation Modal */}
      {deleteConfirmEmp && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-rose-200 dark:border-rose-900/60 max-w-md w-full overflow-hidden shadow-2xl p-5 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-950/60 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Permanently Delete Employee
                </h3>
                <p className="text-xs text-slate-500">
                  {deleteConfirmEmp.name} ({deleteConfirmEmp.employeeCode})
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400 bg-rose-50/50 dark:bg-rose-950/20 p-3 rounded-xl border border-rose-100 dark:border-rose-900/30">
              Are you sure you want to permanently delete this employee? This will unassign workstations and permanently remove their workforce profile. This action cannot be undone.
            </p>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeleteConfirmEmp(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={async () => {
                  if (!onDeleteEmployee) return;
                  setIsDeleting(true);
                  try {
                    await onDeleteEmployee(deleteConfirmEmp.id);
                    setDeleteConfirmEmp(null);
                  } finally {
                    setIsDeleting(false);
                  }
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold uppercase tracking-wider cursor-pointer shadow-xs transition-colors flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isDeleting ? 'Deleting...' : 'Yes, Delete Employee'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
