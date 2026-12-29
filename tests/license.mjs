import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import { activate, licenseStatus, readLicense } from '../src/server/license.ts';
import { createInitialDatabaseState, dashboardState } from '../src/server/store.ts';

const dir = mkdtempSync(join(tmpdir(),'obt-test-'));
const file = join(dir,'issuer.pem');
const cli = (action,...args) => execFileSync(process.execPath,
  ['scripts/issue-license.mjs',action,file,...args],{encoding:'utf8'}).trim();
try {
  const store = createInitialDatabaseState();
  const id = store.db.organization.id;
  const source = stripTypeScriptTypes(readFileSync('server.ts','utf8'));
  const guard = new Function('store','licenseStatus',source.slice(source.indexOf('function requireEnrollmentLicense'),
    source.indexOf("app.post('/api/company/create'"))+';return requireEnrollmentLicense')(store,licenseStatus);
  const allowed = () => {
    let result = false;
    guard({}, {status(code){assert.equal(code,403);return this},json(){}},()=>{result=true});
    return result;
  };
  assert(allowed());
  const key = cli('init');
  const annual = cli('approve',id,'YEARLY');
  assert(!activate(store,annual,Date.now()-10000));
  process.env.OBT_LICENSE_PUBLIC_KEY = key;
  assert(!activate(store,'NPS-OBT-demo'));
  assert(!activate(store,annual.slice(0,-3)+'!'));
  assert(!activate(createInitialDatabaseState(),annual));
  assert(!activate(store,annual,Date.now(),"LIFETIME"));
  assert(activate(store,annual));
  assert(allowed());
  const first = readLicense(annual,id);
  assert(!readLicense(annual,id,first.issued-1));
  assert.equal(licenseStatus(store,first.expires-1).state,'Active');
  assert.equal(licenseStatus(store,first.expires).state,'Expired');
  assert(!activate(store,annual,first.expires));
  assert(!JSON.stringify(dashboardState(store.db)).includes(annual));
  delete process.env.OBT_LICENSE_PUBLIC_KEY;
  assert.equal(licenseStatus(store).state,'Unverified');
  assert(!allowed());
  process.env.OBT_LICENSE_PUBLIC_KEY = key;
  const renewed = cli('approve',id,'YEARLY',new Date(first.expires).toISOString());
  assert(activate(store,renewed));
  assert(licenseStatus(store).expires > first.expires);
  assert(!activate(store,annual));
  assert(activate(store,cli('approve',id,'LIFETIME')));
  assert(!activate(store,renewed));
  assert.equal(licenseStatus(store).expires,null);
  assert.equal(licenseStatus(JSON.parse(JSON.stringify(store))).state,'Active');
} finally { rmSync(dir,{recursive:true,force:true}); }
