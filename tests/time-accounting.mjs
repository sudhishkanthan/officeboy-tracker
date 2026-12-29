import assert from 'node:assert/strict';
import { productivityPercent, reportingData, timeTotals } from '../src/utils/time-accounting.ts';

assert.equal(productivityPercent(150,700),21);
assert.equal(productivityPercent(15,0),0);
assert.equal(productivityPercent(900,300),100);
const day = {employeeId:'A', date:'2026-12-01'};
const ws = {...day,id:'ws',activeSeconds:600,idleSeconds:100,breakSeconds:100};
const old = {...ws,activeSeconds:500,idleSeconds:200,totalTrackedSeconds:800};
const db = {
  workSessions:[ws,{...ws}],
  timesheets:[old],
  attendanceRecords:[old],
  applicationCategories:['Productive','Nonproductive','Productive'].map((productivity,i) =>
    ({productivity,executableName:['editor','game','electron.exe'][i]})),
  applicationUsages:['Editor','game','electron.exe','unknown'].map(executableName =>
    ({...day,executableName,durationSeconds:300}))
};
const before = structuredClone(db);
const view = reportingData(db);
assert.deepEqual(db,before);
assert.equal(view.workSessions.length,1);
for (const row of [view.timesheets[0],view.attendanceRecords[0],view.workSessions[0]]) {
  assert.equal(row.totalTrackedSeconds,700);
  assert.equal(row.breakSeconds,100);
}
assert.equal(view.workSessions[0].productiveSeconds,150);
assert.equal(view.workSessions[0].nonproductiveSeconds,150);
db.workSessions.push({...ws,id:'another'});
assert.equal(reportingData(db).timesheets[0].totalTrackedSeconds,1400);
db.timesheets.push({...old,calculationStatus:'Corrected',activeSeconds:1,idleSeconds:2});
db.applicationUsages.length=2;
const corrected = reportingData(db);
assert.equal(corrected.attendanceRecords[0].totalTrackedSeconds,3);
const row = corrected.workSessions[0];
assert.equal(row.productiveSeconds + row.nonproductiveSeconds,1);
assert.equal(corrected.timesheets.length,1);
db.workSessions=[];
db.timesheets=[];
db.applicationUsages=[];
const fallback = reportingData(db);
assert.equal(fallback.timesheets[0].totalTrackedSeconds,700);
assert.equal(fallback.workSessions[0].productiveSeconds,0);
assert.equal(timeTotals({activeSeconds:NaN,idleSeconds:-10,breakSeconds:100}).totalTrackedSeconds,0);
console.log('Daily totals, corrections and productivity passed.');

const mixed = {
  ...db, workSessions:[ws],
  applicationCategories:[
    {applicationName:' Editor ', productivity:'Nonproductive'},
    {executableName:'edit.exe', productivity:'Productive'},
    {applicationName:'editor', productivity:'Productive'}
  ],
  applicationUsages:[
    {...day, executableName:'EDIT.EXE',applicationName:'editor',durationSeconds:90},
    {...day, executableName:'edit.exe',applicationName:'Other',durationSeconds:30},
    {...day, employeeId:'unknown',executableName:'edit.exe',durationSeconds:60}
  ]
};
const projected = reportingData(mixed);
assert.equal(projected.workSessions.length,1);
assert.equal(projected.workSessions[0].productiveSeconds,30);
assert.equal(projected.workSessions[0].nonproductiveSeconds,90);
