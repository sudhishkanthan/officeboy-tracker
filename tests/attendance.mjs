import * as employeeAuth from '../src/server/employee-auth.ts';
import { reconcileInput } from '../src/utils/lan-recovery.ts';
import { timeTotals } from '../src/utils/time-accounting.ts';
// Node 24. Exercise the LAN handlers with a controlled clock and in-memory transports.
import { stripTypeScriptTypes } from 'node:module';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { dashboardState, createInitialDatabaseState } from '../src/server/store.ts';
import { businessDate } from '../src/utils/business-time.ts';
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
store.db.employees.push({ id:'employee', employeeCode:'EMP01', name:'Sample', employmentStatus:'Active', password:'test only' });
employeeAuth.protectEmployees(store);
const tokens = new Map();
let latest;
const routes = new Map();
let sweep;
function start() {
  const env = {
    dashboardState, ...employeeAuth, ...attendance, reconcileInput, timeTotals, businessDate, requireAdminAuth(req,res,next){next();}, store, crypto, Date:Clock, activeLanSessions:new Map(),
    app:{post(paths,...handlers){
      for (const path of [paths].flat()) routes.set(path,(req,res) => {
        const chain = handlers.slice();
        const next = () => chain.shift()(req,res,next);
        next();
      });
    }},
    io:{to:()=>({emit(){}})}, persist(){}, appendAuditLog(){}, setInterval(fn){sweep=fn;},
  };
  new Function(...Object.keys(env), 'let lastTelemetryStateBroadcast = 0;\n' + source.slice(source.indexOf('function requireOwner('),source.indexOf('const activeAgentSockets')) + source.slice(source.indexOf('function checkShift('),source.indexOf("app.post('/api/auth/pin-unlock'")) + source.slice(from,to))(...Object.values(env));
}
function send(route, data={}) {
  let response;
  const sessionStartedAt = data.sessionStartedAt || latest;
  const token = tokens.get(sessionStartedAt);
  const shiftToken = data.reason === 'shutdown' ? token?.shutdownToken : token?.shiftToken;
  const req = {headers:{},socket:{remoteAddress:'127.0.0.1'},body:{employeeId:'employee',sessionStartedAt,shiftToken,...data}};
  const res = {status(code){throw new Error('Unexpected HTTP ' + code);},json(value){response=value;}};
  routes.get('/api/employee/lan-'+route)(req,res);
  assert(response.success);
  if (route === 'connect') {
    latest = response.sessionStartedAt;
    tokens.set(latest,response);
    assert(!('password' in response.employee));
    assert(!('pin' in response.employee));
  }
  return response;
}
start();
const login = () => send('connect',{password:'test only'}).sessionStartedAt;
assert.throws(()=>send('connect',{}),/401/);
assert.throws(()=>send('connect',{password:'invalid'}),/401/);
const first = login();
assert.throws(()=>send('status',{status:'Active',shiftToken:''}),/401/);
assert.throws(()=>send('disconnect',{reason:'shutdown',shiftToken:tokens.get(first).shiftToken}),/401/);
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
assert.throws(() => pulse(22,resumed),/409/);
assert.equal(db.timesheets[0].activeSeconds,13);
assert.equal(db.timesheets[0].systemLogoutAt,endedAt);
assert.equal(db.attendanceRecords[0].lastLogoutAt,endedAt);
assert.equal(db.workSessions[0].status,'Completed');
assert.equal(db.activityEvents.filter(e=>e.eventType==='SESSION_ENDED').length,1);
time += 1000;
assert.throws(login,/409/);
function approve(role='SUPER_ADMIN', id=db.attendanceRecords[0].id) {
  routes.get('/api/attendance/:id/resume')(
    {params:{id},adminUser:{id:'owner',role}},
    {status(code){ throw new Error('HTTP '+code); },json(){}}
  );
}
assert.throws(() => approve('AUDITOR'), /403/);
approve();
assert.equal(db.attendanceRecords[0].lastLogoutAt,endedAt);
assert.throws(approve,/409/);
assert.throws(() => pulse(24,resumed), /409/);
const returned = login();
assert(!db.workSessions[0].resumeApprovedBy);
assert.equal(db.timesheets[0].activeSeconds,13);
assert.equal(send('disconnect',end).confirmed,false);
assert.equal(db.timesheets[0].sessionCount,2);
assert.equal(db.attendanceRecords[0].lastLogoutAt,null);
assert.equal(db.workSessions[0].systemLogoutAt,null);
assert.equal(db.attendanceRecords[0].firstLoginAt,first);
time += 2000;
assert(send('disconnect',{reason:'shutdown',sessionStartedAt:returned,endedAt:iso()}).confirmed);
assert.equal(db.workSessions[0].closeReason,'shutdown');
assert.throws(login,/409/);
db.organization.workStartTime='21:00';
db.organization.workEndTime='06:00';
time=Date.parse('2026-01-02T15:30:00Z');
const overnight=login();
time=Date.parse('2026-01-02T19:00:00Z');
pulse(600,overnight);
time=Date.parse('2026-01-03T00:30:00Z');
time += 1000;
send('status',{status:'Active',sessionStartedAt:overnight,lastPingAt:iso(),activeSeconds:900,idleSeconds:60,breakSeconds:120});
const sheet = db.timesheets.find(t => t.date === '2026-01-02');
assert.equal(sheet.totalTrackedSeconds,960);
assert.equal(sheet.breakSeconds,120);
Object.assign(sheet,{calculationStatus:'Corrected',activeSeconds:300,idleSeconds:30,breakSeconds:40,totalTrackedSeconds:330});
time += 2000;
pulse(902,overnight);
assert.equal(sheet.activeSeconds,300);
assert.equal(db.attendanceRecords[1].totalTrackedSeconds,330);
assert(send('disconnect',{reason:'shutdown',sessionStartedAt:overnight,endedAt:iso()}).confirmed);
assert.equal(sheet.totalTrackedSeconds,330);
assert.equal(db.attendanceRecords[1].breakSeconds,40);
assert.equal(db.attendanceRecords.length,2);
assert.equal(db.attendanceRecords[1].date,'2026-01-02');
assert.equal(db.attendanceRecords[1].lastLogoutAt,iso());
time=Date.parse('2026-01-03T15:30:00Z');
const offlineSession = login();
assert.equal(db.attendanceRecords.length,3);
time += 180000;
sweep();
const sample = {status:'Active',sessionStartedAt:offlineSession,lastPingAt:iso(),
  durationSeconds:4,activeSeconds:120,idleSeconds:40,breakSeconds:20,
  lanInput:{clicks:12,keys:25}, mouseClicks:2,keyboardEvents:3,executableName:'editor.exe'};
send('status',sample);
const recovered = db.workSessions.find(w => w.connectionStartedAt === offlineSession);
assert.equal(recovered.activeSeconds,120);
assert.equal(recovered.idleSeconds,40);
assert.equal(recovered.breakSeconds,20);
assert.equal(recovered.mouseEventsCount,12);
assert.equal(recovered.keyboardEventsCount,25);
assert.equal(db.applicationUsages.find(u => u.date === recovered.date && u.executableName === 'editor.exe').durationSeconds,4);
assert(send('status',sample).ignored);
time += 4000;
send('status',{...sample,lastPingAt:iso(),mouseClicks:0,keyboardEvents:0});
assert.equal(recovered.mouseEventsCount,12);
assert.equal(recovered.keyboardEventsCount,25);
time += 4000;
send('status',{...sample,lastPingAt:iso(),lanInput:{clicks:14,keys:35}});
assert.equal(recovered.mouseEventsCount,14);
assert.equal(recovered.keyboardEventsCount,35);
time += 1000;
const next = login();
assert.throws(() => send('status',{...sample,lastPingAt:iso()}),/409/);
time += 4000;
send('status',{...sample,sessionStartedAt:next,lastPingAt:iso(),lanInput:{clicks:1,keys:1}});
assert.equal(recovered.mouseEventsCount,15);
const final = {reason:'shutdown',sessionStartedAt:next,endedAt:iso(),lanInput:{clicks:3,keys:4}};
assert(send('disconnect',final).confirmed);
assert(send('disconnect',final).confirmed);
assert.equal(recovered.mouseEventsCount,17);
assert.equal(recovered.keyboardEventsCount,39);
assert.throws(() => send('status',sample),/409/);
// Fresh LAN takes precedence. Fall back to the cloud only after a missed LAN lease.
time=Date.parse('2026-01-04T15:30:00Z');
const lan=login();
time+=4000;
pulse(4,lan);
const handoff = db.workSessions.find(w=>w.connectionStartedAt===lan);
const remote = () => send('status',{source:'firebase',sessionStartedAt:lan,lastPingAt:iso(),
  status:'Idle',activeSeconds:50,idleSeconds:30,breakSeconds:20});
time+=10000;
assert(remote().ignored);
assert.equal(handoff.activeSeconds,4);
assert.equal(handoff.status,'Active');
time+=91000;
sweep();
assert(!remote().ignored);
assert.equal(handoff.activeSeconds,50);
assert.equal(handoff.idleSeconds,30);
assert.equal(handoff.breakSeconds,20);
assert.equal(handoff.status,'Idle');
assert(remote().ignored);
time+=4000;
pulse(54,lan);
time+=5000;
assert(remote().ignored);
assert.equal(handoff.status,'Active');
assert.equal(handoff.activeSeconds,54);
assert(send('disconnect',{reason:'shutdown',sessionStartedAt:lan,endedAt:iso()}).confirmed);
time+=120000;
assert.throws(remote,/409/);
assert.throws(login,/409/);
console.log('Attendance, reconnect and LAN/cloud handoff checks passed.');

// Offline closure must not race a new heartbeat or grant an automatic return.
time=Date.parse('2026-01-05T10:00:00Z');
const startOffline=login();
time+=5000;
pulse(5,startOffline);
const pending=db.workSessions.find(w=>w.connectionStartedAt===startOffline);
const record=db.attendanceRecords.find(a=>a.date===pending.date);
const offlineSheet=db.timesheets.find(t=>t.date===pending.date);
function closeOffline(role='SUPER_ADMIN',last=pending.lastLanReceivedAt) {
  routes.get('/api/attendance/:id/close-offline')(
    {params:{id:record.id},adminUser:{id:'owner',role},body:{last,start:startOffline}},
    {status(code){throw new Error('HTTP '+code)},json(){}}
  );
}
assert.throws(closeOffline,/409/);
time+=125000;
sweep();
assert(!record.lastLogoutAt);
assert.throws(()=>closeOffline('AUDITOR'),/403/);
assert.throws(()=>closeOffline('SUPER_ADMIN',startOffline),/409/);
closeOffline();
assert.equal(record.lastLogoutAt,pending.lastLanReceivedAt);
assert.equal(offlineSheet.calculationStatus,'Finalized');
assert.equal(offlineSheet.systemLogoutAt,record.lastLogoutAt);
assert.equal(pending.closeReason,'admin-offline');
assert.throws(closeOffline,/409/);
assert.throws(login,/409/);
approve('SUPER_ADMIN',record.id);
login();
assert.equal(offlineSheet.calculationStatus,'In Progress');
