// Node 24. Exercise the LAN handlers with a controlled clock and in-memory transports.
import { stripTypeScriptTypes } from 'node:module';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createInitialDatabaseState } from '../src/server/store.ts';
import * as attendance from '../src/server/attendance.ts';

let time = Date.parse('2026-01-01T10:00:00Z');
class Clock extends Date {
  constructor(...args) { super(...(args.length ? args : [time])); }
  static now() { return time; }
}
const iso = () => new Clock().toISOString();
const source = stripTypeScriptTypes(fs.readFileSync(new URL('../server.ts',import.meta.url),'utf8'));
const from = source.indexOf("app.post(['/api/employee/lan-connect'");
const to = source.indexOf("app.post('/api/employees'", from);
assert(from >= 0 && to > from);
const store = createInitialDatabaseState();
store.db.employees.push({ id:'employee', employeeCode:'EMP01', name:'Sample', password:'test only' });
const routes = new Map();
let sweep;
function start() {
  const env = {
    ...attendance, store, crypto, Date:Clock, activeLanSessions:new Map(),
    app:{post(paths,fn){for (const path of [paths].flat()) routes.set(path,fn);}},
    io:{to:()=>({emit(){}})}, persist(){}, appendAuditLog(){}, setInterval(fn){sweep=fn;},
  };
  new Function(...Object.keys(env), 'let lastTelemetryStateBroadcast = 0;\n' + source.slice(from,to))(...Object.values(env));
}
function send(route, data={}) {
  let response;
  const req = {headers:{},socket:{remoteAddress:'127.0.0.1'},body:{employeeId:'employee',...data}};
  const res = {status(code){throw new Error('Unexpected HTTP ' + code);},json(value){response=value;}};
  routes.get('/api/employee/lan-'+route)(req,res);
  assert(response.success);
  return response;
}
start();
const login = () => send('connect',{password:'test only'}).sessionStartedAt;
const first = login();
const pulse = (activeSeconds, sessionStartedAt=first) => send('status',{
  status:'Active', sessionStartedAt, lastPingAt:iso(), activeSeconds, mouseClicks:1,
});
time += 4000;
pulse(4);
pulse(4);
const db = store.db;
assert.equal(db.workSessions[0].mouseEventsCount,1);
time += 120000;
sweep();
assert.equal(db.employees[0].currentStatus,'Offline');
assert.equal(db.timesheets[0].systemLogoutAt,null);
assert.equal(db.attendanceRecords[0].lastLogoutAt,null);
assert.equal(db.workSessions[0].activeSeconds,4);
assert.notEqual(db.workSessions[0].status,'Completed');
start();
pulse(8);
assert.equal(db.workSessions[0].activeSeconds,8);
send('status',{source:'firebase',lastPingAt:first,status:'Offline'});
assert.equal(db.employees[0].currentStatus,'Active');
send('disconnect');
assert.equal(db.workSessions[0].systemLogoutAt,null);
time += 1000;
const resumed = login();
for (const rows of [db.attendanceRecords,db.timesheets,db.workSessions]) assert.equal(rows.length,1);
assert.equal(db.attendanceRecords[0].firstLoginAt, first);
assert.equal(db.activityEvents.filter(e=>e.eventType==='SESSION_STARTED').length,1);
time += 4000;
pulse(12,resumed);
const endedAt = iso();
const end = { reason:'end-shift',sessionStartedAt:resumed,endedAt,activeSeconds:13 };
assert.equal(send('disconnect',end).confirmed,true);
time += 1000;
assert.equal(send('disconnect',end).confirmed,true);
pulse(22,resumed);
assert.equal(db.timesheets[0].activeSeconds,13);
assert.equal(db.timesheets[0].systemLogoutAt,endedAt);
assert.equal(db.attendanceRecords[0].lastLogoutAt,endedAt);
assert.equal(db.workSessions[0].status,'Completed');
assert.equal(db.activityEvents.filter(e=>e.eventType==='SESSION_ENDED').length,1);
time += 1000;
login();
assert.equal(send('disconnect',end).confirmed,false);
assert.equal(db.timesheets[0].sessionCount,2);
assert.equal(db.attendanceRecords[0].lastLogoutAt,null);
assert.equal(db.workSessions[0].systemLogoutAt,null);
assert.equal(db.attendanceRecords[0].firstLoginAt,first);
console.log('Attendance and reconnect checks passed.');
