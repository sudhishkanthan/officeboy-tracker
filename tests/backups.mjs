import assert from 'node:assert/strict';
import { stripTypeScriptTypes } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { businessDate } from '../src/utils/business-time.ts';
import { backupDir, readSnapshot } from '../src/server/durable-json.ts';

const cwd = process.cwd();
const root = fs.mkdtempSync(path.join(os.tmpdir(),'obt-backup-'));
try {
  process.chdir(root);
  process.env.OBT_DATA_DIR = root;
  process.env.APPDATA = path.join(root,'profile');
  const db = await import('../src/server/store.ts');
  const backups = await import('../src/server/backups.ts');
  assert.equal(path.dirname(db.DB_PATH),root);
  const {protectEmployees,employeeLogin}=await import('../src/server/employee-auth.ts');
  const store = db.loadDatabaseFromDisk();
  const org = store.db.organization.id;
  const now = Date.parse('2026-01-01T18:29:59Z');
  const list = kind => backups.listBackups(org).filter(item=>item.kind===kind);
  assert.equal(backups.saveArchive('daily',now),undefined);
  const admin = {id:'owner',name:'Admin',username:'owner',role:'SUPER_ADMIN',isActive:true};
  store.db.adminUsers.push(admin);
  store.credentials.push({adminId:'owner',passwordHash:'fixture',passwordSalt:'test'});
  store.db.employees.push({id:'e',organizationId:org,employeeCode:'E1',name:'Original',employmentStatus:'Active',currentStatus:'Active'});
  store.db.monitoringSessions.push({id:'m',status:'Active',lastFrameDataUrl:'secret-frame'});
  db.saveDatabaseToDisk(store);
  const first = backups.saveArchive('daily',now);
  assert(first.includes('2026-01-01'));
  assert.equal(backups.saveArchive('daily',now),undefined);
  assert(backups.saveArchive('daily',now+1000).includes('2026-01-02'));
  const local = name => path.join(backupDir(db.DB_PATH),name);
  fs.writeFileSync(local(first),'damaged');
  assert.throws(()=>backups.prepareRestore(store,{name:first}));
  assert(backups.saveArchive('daily',now));
  for(let i=1;i<=33;i++) backups.saveArchive('daily',now+i*86400000);
  assert.equal(list('daily').length,30);
  for(let i=0;i<7;i++) backups.saveArchive('safety',now+i);
  assert.equal(list('safety').length,5);
  assert.equal(list('daily').length,30);

  // Exercise the actual Express callbacks using isolated transports.
  const code=stripTypeScriptTypes(fs.readFileSync(new URL('../server.ts',import.meta.url),'utf8'));
  function section(a,b) {
    const start=code.indexOf(a), end=code.indexOf(b,start);
    assert(start>=0 && end>start,a);
    return code.slice(start,end);
  }
  const routes=new Map();
  const register=(url,...handlers)=>routes.set(url,handlers);
  let revoked=0, failed=false;
  const env={...backups,protectEmployees,store,crypto,businessDate,app:{post:register,get:register},
    requireAdminAuth:(_req,_res,next)=>next(),revokeSessions(){revoked++},
    saveDatabaseToDisk(data){if(failed) throw new Error('simulated write failure');db.saveDatabaseToDisk(data)},
    activeLanSessions:new Map(),pendingGoogleAuthSessions:new Map(),activeAgentSockets:new Map(),
    io:{disconnectSockets(){}},console:{error(){}}};
  const current=new Function(...Object.keys(env),[
    section('function requireOwner','const activeAgentSockets'),
    section('function persist()', 'function requireAdminAuth'),
    section("app.get('/api/database/archives'", "app.post('/api/database/factory-reset'"),
    'return () => store;'
  ].join('\n'))(...Object.values(env));
  function call(route,body,role='SUPER_ADMIN') {
    const chain=[...routes.get('/api/database/'+route)];
    const req={adminUser:{...admin,role},body,query:{format:'json'}};
    const res={code:200,status(n){this.code=n;return this},setHeader(){},json(v){this.data=v},send(v){this.data=JSON.parse(v)}};
    function next(){chain.shift()(req,res,next)}
    next();
    return res;
  }
  const legacy=structuredClone(store);
  legacy.db.employees[0].organizationId='org_main';
  assert.equal(backups.prepareRestore(store,backups.manualBackup(legacy)).db.employees[0].organizationId,org);
  const snapshot=call('backup').data;
  assert(!snapshot.payload.includes('secret-frame'));
  assert(!snapshot.payload.includes('passwordHash'));
  assert.equal(call('archives',{},'AUDITOR').code,403);
  assert.equal(call('restore',snapshot,'TEAM_LEAD').code,403);
  assert.equal(call('restore',{...snapshot,payload:snapshot.payload+' '}).code,400);
  assert.equal(call('restore',{name:'../outside'}).code,400);
  assert.equal(call('restore',store.db).code,400);
  for (const change of [
    data=>delete data.db.devices,
    data=>data.db.organization.id='other',
    data=>data.db.employees.push(data.db.employees[0]),
    data=>data.db.timesheets.push({id:'invalid'})
  ]) {
    const invalid=structuredClone(store);
    change(invalid);
    assert.equal(call('restore',backups.manualBackup(invalid)).code,400);
  }
  store.db.employees[0].name='Current';
  store.db.employees[0].password='current-password';
  store.db.adminUsers[0].name='Current owner';
  db.saveDatabaseToDisk(store);
  const before=fs.readFileSync(db.DB_PATH,'utf8');
  failed=true;
  assert.equal(call('restore',snapshot).code,500);
  assert.equal(current(),store);
  assert.equal(fs.readFileSync(db.DB_PATH,'utf8'),before);
  assert.equal(revoked,0);
  failed=false;
  assert.equal(call('restore',snapshot).code,200);
  assert.equal(revoked,1);
  const restored=current();
  assert.equal(restored.db.employees[0].name,'Original');
  assert.equal(restored.db.employees[0].currentStatus,'Offline');
  assert.equal(restored.db.employees[0].password,undefined);
  assert(employeeLogin(restored,{employeeId:'e',password:'current-password'}));
  assert.equal(restored.db.adminUsers[0].name,'Current owner');
  assert.equal(restored.db.monitoringSessions[0].status,'Ended');
  assert.equal(restored.db.auditLogs[0].action,'DATABASE_RESTORED');
  const safety=restored.db.auditLogs[0].details.split(' ').at(-1);
  assert.equal(JSON.parse(readSnapshot(local(safety))).db.employees[0].name,'Current');
  assert.equal(call('restore',{name:safety}).code,200);
  assert.equal(current().db.employees[0].name,'Current');
  const daily=list('daily')[0].name;
  fs.writeFileSync(db.DB_PATH,'corrupted');
  assert.equal(call('restore',snapshot).code,500);
  assert.equal(fs.readFileSync(db.DB_PATH,'utf8'),'corrupted');
  const recovery=fileURLToPath(new URL('../scripts/recover-database.mjs',import.meta.url));
  const run=spawnSync(process.execPath,[recovery,db.DB_PATH,daily,'--restore'],{encoding:'utf8'});
  assert.equal(run.status,0,run.stderr);
  assert.equal(db.loadDatabaseFromDisk().db.employees[0].name,'Original');
  console.log('Backup scheduling, retention, isolation, rollback, permissions and recovery passed.');
} finally {
  process.chdir(cwd);
  fs.rmSync(root,{recursive:true,force:true});
}
