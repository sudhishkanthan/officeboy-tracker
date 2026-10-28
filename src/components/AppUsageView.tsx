import React, { useState, useMemo } from 'react';
import {
  Globe,
  Download,
  Info,
  Layers,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import type { DatabaseState } from '../types';
import {
  formatDurationHMS,
  formatTimeShort,
  getProductivityColor,
  exportSafeCsv,
} from '../utils/formatters';

interface AppUsageViewProps {
  db: DatabaseState;
}

export const AppUsageView: React.FC<AppUsageViewProps> = ({ db }) => {
  const [empFilter, setEmpFilter] = useState<string>('ALL');
  const [teamFilter, setTeamFilter] = useState<string>('ALL');
  const [groupBy, setGroupBy] = useState<'record' | 'application' | 'employee'>('record');

  const filteredUsages = useMemo(() => {
    return db.applicationUsages.filter((u) => {
      if (empFilter !== 'ALL' && u.employeeId !== empFilter) return false;
      if (teamFilter !== 'ALL') {
        const emp = db.employees.find((e) => e.id === u.employeeId);
        if (!emp || emp.teamId !== teamFilter) return false;
      }
      return true;
    });
  }, [db.applicationUsages, db.employees, empFilter, teamFilter]);

  const totalUsageSeconds = filteredUsages.reduce((s, u) => s + u.durationSeconds, 0);

  const chartByApp = useMemo(() => {
    const map = new Map<string, { name: string; hours: number; minutes: number }>();
    filteredUsages.forEach((u) => {
      const cur = map.get(u.applicationName) || {
        name: u.applicationName,
        hours: 0,
        minutes: 0,
      };
      cur.minutes += Math.round(u.durationSeconds / 60);
      cur.hours = Number((cur.minutes / 60).toFixed(2));
      map.set(u.applicationName, cur);
    });
    return Array.from(map.values()).sort((a, b) => b.minutes - a.minutes);
  }, [filteredUsages]);

  const chartByProductivity = useMemo(() => {
    const sums = { Productive: 0, Neutral: 0, Nonproductive: 0 };
    filteredUsages.forEach((u) => {
      sums[u.productivity] = (sums[u.productivity] || 0) + Math.round(u.durationSeconds / 60);
    });
    return [
      { name: 'Productive', minutes: sums.Productive, fill: '#10B981' },
      { name: 'Neutral', minutes: sums.Neutral, fill: '#64748B' },
      { name: 'Nonproductive', minutes: sums.Nonproductive, fill: '#EF4444' },
    ];
  }, [filteredUsages]);

  const handleExportCsv = () => {
    if (filteredUsages.length === 0) return;
    exportSafeCsv(
      `application-usage-${new Date().toISOString().slice(0, 10)}.csv`,
      filteredUsages.map((u) => {
        const emp = db.employees.find((e) => e.id === u.employeeId);
        const pct =
          totalUsageSeconds > 0
            ? ((u.durationSeconds / totalUsageSeconds) * 100).toFixed(1) + '%'
            : '0%';
        return {
          Date: u.date,
          Employee: emp ? emp.name : u.employeeId,
          ApplicationName: u.applicationName,
          ExecutableName: u.executableName,
          Category: u.categoryName,
          Classification: u.productivity,
          TotalDurationHMS: formatDurationHMS(u.durationSeconds),
          FirstUsedTime: formatTimeShort(u.firstUsedAt),
          LastUsedTime: formatTimeShort(u.lastUsedAt),
          PercentageOfTrackedTime: pct,
          DataProvenance: u.isDemoRecord ? 'DEMO' : 'AGENT_COLLECTED',
        };
      }),
      db.organization.csvDelimiter,
      db.organization.csvPreventFormulaInjection
    );
  };

  return (
    <div className="space-y-5">
      {/* Agent Integration Transparency Banner */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
            <Info className="w-4 h-4 text-sky-600" />
            <span>Application Usage Analytics & Windows Agent Ingestion Status</span>
          </div>
          <p className="text-xs text-slate-500">
            Live Windows foreground process (`Win32 GetForegroundWindow`) metadata will stream automatically once the authorized C#/.NET desktop agent is installed on workstation endpoints. Records marked <code>[DEMO]</code> represent sample evaluation data.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={empFilter}
            onChange={(e) => setEmpFilter(e.target.value)}
            className="px-3 py-2 text-xs bg-slate-100 dark:bg-slate-800 rounded-lg text-slate-900 dark:text-white"
          >
            <option value="ALL">All Employees</option>
            {db.employees.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>

          <select
            value={teamFilter}
            onChange={(e) => setTeamFilter(e.target.value)}
            className="px-3 py-2 text-xs bg-slate-100 dark:bg-slate-800 rounded-lg text-slate-900 dark:text-white"
          >
            <option value="ALL">All Teams</option>
            {db.teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>

          <select
            value={groupBy}
            onChange={(e) => setGroupBy(e.target.value as 'record' | 'application' | 'employee')}
            className="px-3 py-2 text-xs bg-slate-100 dark:bg-slate-800 rounded-lg text-slate-900 dark:text-white"
          >
            <option value="record">View: Detailed Records</option>
            <option value="application">Group by: Application</option>
            <option value="employee">Group by: Employee</option>
          </select>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredUsages.length === 0}
            className="px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-1">
            Application Usage Duration (Minutes)
          </h3>
          <p className="text-xs text-slate-500 mb-4">
            Tracked duration by Windows software application
          </p>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartByApp}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="minutes" name="Minutes" fill="#0F172A" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-1">
            Productivity Classification Share (Minutes)
          </h3>
          <p className="text-xs text-slate-500 mb-4">
            Productive vs. Neutral vs. Nonproductive software usage
          </p>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={chartByProductivity}
                  dataKey="minutes"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  outerRadius={76}
                  label={({ name, value }) => `${name}: ${value}m`}
                >
                  {chartByProductivity.map((entry, idx) => (
                    <Cell key={idx} fill={entry.fill} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Application Usage Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 text-[11px] font-semibold text-slate-500">
                <th className="py-3 px-4">Application Name</th>
                <th className="py-3 px-4">Executable Name</th>
                <th className="py-3 px-4">Employee</th>
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">First Used</th>
                <th className="py-3 px-4">Last Used</th>
                <th className="py-3 px-4 text-right">Total Duration</th>
                <th className="py-3 px-4 text-right">% of Tracked</th>
                <th className="py-3 px-4">Classification</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredUsages.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-500">
                    No application usage records match the current filter.
                  </td>
                </tr>
              ) : (
                filteredUsages.map((u) => {
                  const emp = db.employees.find((e) => e.id === u.employeeId);
                  const pct =
                    totalUsageSeconds > 0
                      ? ((u.durationSeconds / totalUsageSeconds) * 100).toFixed(1)
                      : '0.0';
                  return (
                    <tr key={u.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white">
                        {u.applicationName}{' '}
                        {u.isDemoRecord && (
                          <span className="text-[10px] font-mono text-amber-600 ml-1">[DEMO]</span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-400">
                        {u.executableName}
                      </td>
                      <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                        {emp ? emp.name : u.employeeId}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-500">{u.date}</td>
                      <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-400">
                        {formatTimeShort(u.firstUsedAt)}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-400">
                        {formatTimeShort(u.lastUsedAt)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                        {formatDurationHMS(u.durationSeconds)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                        {pct}%
                      </td>
                      <td className="py-3 px-4">
                        <span className={getProductivityColor(u.productivity)}>
                          {u.productivity}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
