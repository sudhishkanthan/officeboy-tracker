import queue from '../electron/shift-end.cjs';
import assert from 'node:assert/strict';
import { execFileSync, fork } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';

const temp = mkdtempSync(join(tmpdir(),'officeboy-release-'));
const privateFile = join(temp,'temporary.pem');
const issue = (op,...args) => execFileSync(process.execPath,
  ['scripts/issue-license.mjs',op,privateFile,...args],{encoding:'utf8'}).trim();
let child;
try {
  const env = {...process.env, PORT:'0', OBT_LOOPBACK_ONLY:'1', NODE_ENV:'production',
    ELECTRON_DIST_PATH:'', OBT_DATA_DIR:temp, OBT_LICENSE_PUBLIC_KEY:issue('init')};
  async function start() {
    child = fork('dist-server/server.cjs',[],{env});
    const [{port}] = await once(child,'message',{signal:AbortSignal.timeout(15000)});
    return 'http://127.0.0.1:'+port;
  }
  async function stop() {
    const ended = once(child,'exit');
    child.kill();
    await ended;
    child = undefined;
  }
  let base = await start();
  const request = (path,body,token) => fetch(base+'/api/'+path,{
    method:body?'POST':'GET',signal:AbortSignal.timeout(8000),
    headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},
    body:JSON.stringify(body)
  });
  const html = await (await fetch(base)).text();
  const script = html.match(/src="(\/assets\/[^"]+\.js)"/);
  assert(script);
  assert.match((await fetch(base+script[1])).headers.get('content-type'),/javascript/);
  const {workspace} = await (await request('license/request')).json();
  assert(workspace);
  const user = {username:'owner', password:randomUUID()};
  const setup = {adminUsername:user.username,adminPassword:user.password,adminEmail:'owner@example.invalid',
    companyName:'Test Office',companyCode:'TEST-1234',licensePlan:'YEARLY'};
  assert.equal((await request('company/create',{...setup,licenseNumber:'invalid'})).status,400);
  const licenseNumber = issue('approve',workspace,'YEARLY');
  const created = await request('company/create',{...setup,licenseNumber});
  assert.equal(created.status,200);
  const {token} = await created.json();
  assert(token);
  assert.equal((await request('license/status')).status,401);
  const initial = await request('bootstrap',undefined,token);
  assert.equal(initial.status,200);
  assert(!(await initial.text()).includes(licenseNumber));
  await stop();
  base = await start();
  const login = await (await request('auth/login',user)).json();
  assert(login.token);
  const status = await (await request('license/status',undefined,login.token)).json();
  assert.equal(status.state,'Active');
  assert.equal(status.tier,'YEARLY');
  assert.equal((await request('license/activate',{key:issue('approve',workspace,'LIFETIME')},login.token)).status,200);
  const employee = {name:'Shutdown Test',username:'staff',email:'staff@example.invalid',password:randomUUID()};
  assert((await request('employees',employee,login.token)).ok);
  const connect = () => request('employee/lan-connect',{companyCode:setup.companyCode,
    username:employee.username,password:employee.password});
  const shift = await (await connect()).json();
  assert(shift.shutdownToken);
  const instant = new Date().toISOString();
  const pending = queue.shutdownQueue(join(temp,'events'),async()=>({confirmed:false}));
  const event = {employeeId:shift.employee.id,serverUrl:base,sessionStartedAt:shift.sessionStartedAt,
    shutdownToken:shift.shutdownToken};
  assert.equal(pending.record(event,instant,true),true);
  const snapshot = (await (await request('bootstrap',undefined,login.token)).json()).db;
  assert.equal(snapshot.timesheets[0].calculationStatus,'Finalized');
  assert.equal(snapshot.attendanceRecords[0].lastLogoutAt,instant);
  assert.equal(snapshot.workSessions[0].closeReason,'shutdown');
  assert.equal((await connect()).status,409);
  assert((await request('attendance/'+snapshot.attendanceRecords[0].id+'/resume',{},login.token)).ok);
  assert((await connect()).ok);
  await stop();
  console.log('Shutdown delivery, timesheet finalization and owner resume passed.');
  console.log('Production assets, setup, restart, login and activation passed.');
} finally {
  if (child && child.exitCode === null && child.signalCode === null) {
    const ended = once(child,'exit');
    child.kill();
    await ended;
  }
  rmSync(temp,{recursive:true,force:true,maxRetries:3});
}
