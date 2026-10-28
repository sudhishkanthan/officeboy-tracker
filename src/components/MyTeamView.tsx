import React, { useState, useMemo } from 'react';
import {
  Search,
  UserPlus,
  Edit2,
  Power,
  Eye,
  ChevronLeft,
  ChevronRight,
  Monitor,
  ArrowUpDown,
  X,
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
}

export const MyTeamView: React.FC<MyTeamViewProps> = ({
  db,
  onCreateEmployee,
  onUpdateEmployee,
}) => {
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [teamFilter, setTeamFilter] = useState('ALL');
  const [empStatusFilter, setEmpStatusFilter] = useState('ALL');
  const [activityStatusFilter, setActivityStatusFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState<'employeeCode' | 'name' | 'lastSyncAt'>('employeeCode');
  const [sortAsc, setSortAsc] = useState(true);
  const [page, setPage] = useState(1);
  const pageSize = 8;

  // Modals
  const [selectedDetailEmp, setSelectedDetailEmp] = useState<Employee | null>(null);
  const [editingEmp, setEditingEmp] = useState<Employee | null>(null);
  const [isAddOpen, setIsAddOpen] = useState(false);

  // Add/Edit Form State
  const [formName, setFormName] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formCode, setFormCode] = useState('');
  const [formDesignation, setFormDesignation] = useState('Tax Associate');
  const [formDeptId, setFormDeptId] = useState(db.departments[0]?.id || '');
  const [formTeamId, setFormTeamId] = useState(db.teams[0]?.id || '');
  const [formDeviceHostname, setFormDeviceHostname] = useState('');
  const [formEmploymentStatus, setFormEmploymentStatus] = useState<EmploymentStatus>('Active');

  const todayStr = new Date().toISOString().slice(0, 10);

  const openAddModal = () => {
    setEditingEmp(null);
    setFormName('');
    setFormEmail('');
    setFormCode(`EMP-${1001 + db.employees.length}`);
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
    if (editingEmp) {
      await onUpdateEmployee(editingEmp.id, {
        name: formName.trim(),
        email: formEmail.trim(),
        designation: formDesignation.trim(),
        departmentId: formDeptId,
        teamId: formTeamId || null,
        employmentStatus: formEmploymentStatus,
      });
    } else {
      await onCreateEmployee({
        name: formName.trim(),
        email: formEmail.trim(),
        employeeCode: formCode.trim(),
        designation: formDesignation.trim(),
        departmentId: formDeptId,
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
      if (deptFilter !== 'ALL' && e.departmentId !== deptFilter) return false;
      if (teamFilter !== 'ALL' && e.teamId !== teamFilter) return false;
      if (empStatusFilter !== 'ALL' && e.employmentStatus !== empStatusFilter) return false;
      if (activityStatusFilter !== 'ALL' && e.currentStatus !== activityStatusFilter) return false;
      if (q) {
        return (
          e.name.toLowerCase().includes(q) ||
          e.email.toLowerCase().includes(q) ||
          e.employeeCode.toLowerCase().includes(q) ||
          e.designation.toLowerCase().includes(q)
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
              className={`${getActivityStatusColor('Active').badge} cursor-pointer transition-opacity ${
                activityStatusFilter !== 'ALL' && activityStatusFilter !== 'Active'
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
              className={`${getActivityStatusColor('Idle').badge} cursor-pointer transition-opacity ${
                activityStatusFilter !== 'ALL' && activityStatusFilter !== 'Idle'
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
              className={`${getActivityStatusColor('Break').badge} cursor-pointer transition-opacity ${
                activityStatusFilter !== 'ALL' && activityStatusFilter !== 'On Break'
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
              className={`${getActivityStatusColor('Offline').badge} cursor-pointer transition-opacity ${
                activityStatusFilter !== 'ALL' && activityStatusFilter !== 'Offline'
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
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="flex items-center bg-slate-50 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 rounded-lg px-3 py-2">
          <Search className="w-4 h-4 text-slate-400 mr-2 shrink-0" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search ID, name, email, role..."
            className="w-full bg-transparent text-xs focus:outline-none text-slate-900 dark:text-white"
          />
        </div>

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
                  <td colSpan={10} className="py-10 text-center text-slate-500">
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
                      <td className="py-3.5 px-4 font-mono text-slate-600 dark:text-slate-400">
                        {dev ? `${dev.hostname} (${dev.deviceCode})` : 'Unassigned'}
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold border ${
                            emp.employmentStatus === 'Active'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                              : emp.employmentStatus === 'Inactive'
                              ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800'
                              : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
                          }`}
                        >
                          {emp.employmentStatus}
                        </span>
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
                            className={`w-1.5 h-1.5 rounded-full ${actColor.dot} ${
                              emp.currentStatus === 'Active' ? 'animate-pulse' : ''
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
                            onClick={() =>
                              onUpdateEmployee(emp.id, {
                                employmentStatus:
                                  emp.employmentStatus === 'Active' ? 'Inactive' : 'Active',
                              })
                            }
                            className={`p-1.5 rounded-lg cursor-pointer ${
                              emp.employmentStatus === 'Active'
                                ? 'text-slate-500 hover:text-rose-600 hover:bg-rose-50'
                                : 'text-emerald-600 hover:bg-emerald-50'
                            }`}
                            title={
                              emp.employmentStatus === 'Active'
                                ? 'Deactivate Account'
                                : 'Reactivate Account'
                            }
                          >
                            <Power className="w-3.5 h-3.5" />
                          </button>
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
                    Work Email *
                  </label>
                  <input
                    type="email"
                    required
                    value={formEmail}
                    onChange={(e) => setFormEmail(e.target.value)}
                    placeholder="priya.menon@kenthca.com"
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Designation
                  </label>
                  <input
                    type="text"
                    value={formDesignation}
                    onChange={(e) => setFormDesignation(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Department
                  </label>
                  <select
                    value={formDeptId}
                    onChange={(e) => setFormDeptId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  >
                    {db.departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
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
              <button
                type="button"
                onClick={() => setSelectedDetailEmp(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs max-h-[75vh] overflow-y-auto">
              <div className="grid grid-cols-3 gap-4 bg-slate-50 dark:bg-slate-800/50 p-4 rounded-xl">
                <div>
                  <div className="text-slate-500 mb-1.5">Current Activity Status</div>
                  <span className={getActivityStatusColor(selectedDetailEmp.currentStatus).badge}>
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        getActivityStatusColor(selectedDetailEmp.currentStatus).dot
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
    </div>
  );
};
