import {stripTypeScriptTypes} from 'node:module';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import * as auth from '../src/server/admin-auth.ts';
import * as db from '../src/server/store.ts';
const code=stripTypeScriptTypes(fs.readFileSync(new URL('../server.ts',import.meta.url),'utf8'));
function extract(a,b){let start=code.indexOf(a),end=code.indexOf(b,start);assert(start>=0&&end>start,a);return code.slice(start,end)}
const store=db.createInitialDatabaseState();
const routes={};
let now=Date.now();
const env={...auth,...db,crypto,store,app:{post:(path,...handlers)=>routes[path]=handlers},io:{to:()=>({emit(){}}),in:()=>({disconnectSockets(){}})},Date:class extends Date{static now(){return now}},persist(){},saveDatabaseToDiskSync(){},validateLicenseKey:()=>({valid:true,details:{}}),appendAuditLog(){}};
new Function(...Object.keys(env),[
extract('const activeSessions','const activeAgentSockets'),
extract('function requireAdminAuth','function requireDeviceAuth'),
extract("app.post('/api/auth/login'","app.post('/api/auth/google-login'"),
extract("app.post('/api/auth/logout'","app.post('/api/admins'"),
extract("app.post('/api/company/create'","app.post('/api/company/sync-legacy-data'")
].join('\n'))(...Object.values(env));
function run(path,body={},token=''){
 const req={body,headers:{authorization:'Bearer '+token},socket:{remoteAddress:'127.0.0.1'},hostname:'localhost',is:()=>true};
 const res={code:200,status(n){this.code=n;return this},json(data){this.data=data}};
 const fns=[...routes['/api/'+path]];function next(){fns.shift()(req,res,next)} next();return res;
}
const user={username:'owner',password:'my temporary test account'};
const setup={companyCode:'ABC',companyName:'Example',adminUsername:user.username,adminPassword:user.password,licenseNumber:'fixture'};
assert.equal(run('company/create',{...setup,adminPassword:''}).code,400);
const first=run('company/create',setup);assert(first.data.token);
assert.equal(run('company/create',setup).code,409);
store.db.organization.sessionTimeoutMinutes=1;
assert.equal(run('auth/login',{...user,password:'bad'}).code,401);
const session=()=>run('auth/login',user).data.token;
const token=session();
assert(token);
now+=60000;
assert.equal(run('auth/logout',{},token).code,401);
const a=session(),b=session();
const newPassword='second temporary test account';
assert.equal(run('auth/change-password',{currentPassword:user.password,newPassword},a).code,200);
assert.equal(run('auth/logout',{},b).code,401);
assert.equal(run('auth/login',user).code,401);
user.password=newPassword;
assert.equal(run('auth/logout',{},session()).code,200);
console.log('Setup, login, expiry, password rotation, revocation and logout passed');
