import assert from 'node:assert/strict';
import { stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { dailyPresence, timeTotals } from '../src/utils/time-accounting.ts';
import { finishDay } from '../src/server/attendance.ts';

const date = '2026-12-29';
const row = { employeeId:'A', date, id:'row', activeSeconds:91, idleSeconds:0, breakSeconds:0 };
const att = {...row, status:'Present'};
const ts = {...row, attendanceStatus:'Present'};
const employee = {id:'A', employmentStatus:'Active'};
const db = { employees:[employee], attendanceRecords:[att], timesheets:[ts], devices:[],
  workSessions:[{...row, systemLoginAt:date+'T08:00:00Z'}] };
const source = stripTypeScriptTypes(readFileSync(new URL('../server.ts',import.meta.url),'utf8'));
const routes = new Map();
let saves = 0;
const env = {store:{db}, timeTotals, app:{post:(path,...args)=>routes.set(path,args.at(-1))},
  requireAdminAuth(){}, requireHR(){}, appendAuditLog(){}, persist(){saves++},
  io:{to:()=>({emit(){}})}, dashboardState:value=>value};
new Function(...Object.keys(env), source.slice(source.indexOf('const attendanceStatuses'),
  source.indexOf('// Authorized Live Screen')))(...Object.values(env));
function correct(table, body) {
  let code = 200;
  routes.get('/api/'+table+'/:id/correct')({params:{id:'row'},adminUser:{id:'admin'},body},
    {status(n){code=n;return this},json(){}});
  return code;
}
const reason = {correctionReason:'verified'};
for (const fields of [{idleSeconds:86400},{attendanceStatus:'unknown'},{calculationStatus:'Finalized'}]) {
  assert.equal(correct('timesheets',{...reason,...fields}),400);
}
assert.equal(correct('attendance',{correctionNote:'test',lateMinutes:-2,status:'Absent'}),400);
assert.equal(att.status,'Present');
assert.equal(saves,0);
assert.equal(correct('timesheets',{...reason,attendanceStatus:'Half Day',idleSeconds:9}),200);
assert.equal(att.status,'Half Day');
assert.equal(att.totalTrackedSeconds,100);
assert.equal(correct('attendance',{correctionNote:'verified',status:'Late Arrival'}),200);
assert.equal(ts.attendanceStatus,'Late Arrival');
const end = date+'T15:00:00Z';
assert(finishDay(db,employee,end,'',date));
assert.equal(att.lastLogoutAt,end);
assert.equal(ts.systemLogoutAt,end);
assert.equal(ts.calculationStatus,'Corrected');
assert.equal(ts.totalTrackedSeconds,100);
for (const status of ['Leave','Holiday','Weekly Off','Absent','Missing','Inactive']) {
  db.employees.push({id:status,employmentStatus:status==='Inactive'?'Inactive':'Active'});
  if (status!=='Missing') db.attendanceRecords.push({date,employeeId:status,status:status==='Inactive'?'Present':status});
}
assert.deepEqual(dailyPresence(db,date),{present:1,absent:1,unmarked:1});
