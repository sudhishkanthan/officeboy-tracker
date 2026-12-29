import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {stripTypeScriptTypes} from 'node:module';
import {employeeLogin, protectEmployees, shiftToken, validShiftToken, validEmployeeChange} from '../src/server/employee-auth.ts';

const cwd=process.cwd();
const root=fs.mkdtempSync(path.join(os.tmpdir(),'obt-auth-'));
try {
  process.chdir(root);
  process.env.OBT_DATA_DIR=root;
  process.env.APPDATA=path.join(root,'profile');
  const db=await import('../src/server/store.ts');
  assert.equal(path.dirname(db.DB_PATH),root);
  const legacy=db.createInitialDatabaseState();
  legacy.db.organization.companyCode='DEMO';
  legacy.db.organization.hostSecurityCode='fixture-host-code';
  legacy.db.monitoringSessions=[{id:'monitor',lastFrameDataUrl:'fixture-frame'}];
  const password='example migration password';
  const base={employmentStatus:'Active',currentStatus:'Offline',password};
  legacy.db.employees=[
    {...base,id:'a',employeeCode:'A',pin:'4592'},
    {...base,id:'b',employeeCode:'B',pin:'3841'},
    {...base,id:'c',employeeCode:'C',password:'123456'}
  ];
  fs.writeFileSync(db.DB_PATH,JSON.stringify(legacy));
  const store=db.loadDatabaseFromDisk();
  const first=fs.readFileSync(db.DB_PATH,'utf8');
  assert(!first.includes(password));
  assert(!first.includes('"pin":"4592"'));
  assert(!JSON.stringify(store.db).includes('sessionKey'));
  assert(!JSON.stringify(db.dashboardState(store.db)).includes('fixture-'));
  assert.notEqual(store.employeeCredentials[0].password.hash,store.employeeCredentials[1].password.hash);
  assert.deepEqual(db.loadDatabaseFromDisk().employeeCredentials,store.employeeCredentials);
  assert.equal(fs.readFileSync(db.DB_PATH,'utf8'),first);
  const login=(args)=>employeeLogin(store,{companyCode:'DEMO',username:'A',...args});
  const a=login({password});
  assert.equal(a.id,'a');
  assert.equal(login({pin:'4592'}).id,'a');
  for (const bad of [{},{password:''},{pin:'3841'},{username:'C',password:'123456'},
    {password,companyCode:'OTHER'},{password,employeeId:'b'},{password,companyCode:''}]) assert(!login(bad));
  const start=new Date().toISOString();
  const token=shiftToken(store,'a',start);
  assert(validShiftToken(store,a,start,token));
  assert(!validShiftToken(store,a,start,token,true));
  assert(!validShiftToken(store,a,start,shiftToken(store,'b',start)));
  assert(!validShiftToken(store,a,'2026-01-01',token));
  store.db.devices.push({id:'d',employeeId:'a',isAuthorized:false,enrollmentStatus:'Revoked'});
  assert(!login({password}));
  assert(!validShiftToken(store,a,start,token));
  store.db.devices=[];
  a.password='another example password';
  protectEmployees(store);
  assert(!validShiftToken(store,a,start,token));
  assert(!login({password}));
  assert(login({password:'another example password'}));
  assert(!validEmployeeChange({password:'123456'},true));
  assert(!validEmployeeChange({pin:'123456'}));
  assert(validEmployeeChange({password:'unique example password'},true));
  a.isArchived=true;
  protectEmployees(store);
  assert(!login({pin:'4592'}));
  const source=stripTypeScriptTypes(fs.readFileSync(new URL('../server.ts',import.meta.url),'utf8'));
  const policy=source.slice(source.indexOf('function requireHR('),source.indexOf("app.post('/api/employees'"));
  const requireHR=new Function(policy+';return requireHR')();
  for (const role of ['HR_MANAGER','SUPER_ADMIN','AUDITOR','TEAM_LEAD']) {
    let result;
    requireHR({adminUser:{role}},{status(n){result=n;return this},json(){}},()=>{result=200});
    assert.equal(result,['HR_MANAGER','SUPER_ADMIN'].includes(role)?200:403);
  }
  console.log('Employee migration, credential isolation, revocation and write permissions passed.');
} finally {
  process.chdir(cwd);
  fs.rmSync(root,{recursive:true,force:true});
}
