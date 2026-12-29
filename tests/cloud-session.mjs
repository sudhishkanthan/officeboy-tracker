import assert from 'node:assert/strict';
import { stripTypeScriptTypes } from 'node:module';
import fs from 'node:fs';
import { cloudEmployee, cloudEventKey, reconcileCloudSession, withCloudHistory } from '../src/utils/cloud-session.ts';
import { reportingData } from '../src/utils/time-accounting.ts';

const sample = { companyCode:'TEAM',employeeId:'a',employeeCode:'E1',date:'2026-01-01',
  status:'Active', sessionStartedAt:'2026-01-01T08:00:00Z',lastPingAt:'2026-01-01T09:00:00Z',
  activeSeconds:100,idleSeconds:20,breakSeconds:25,totalElapsedSeconds:145 };
const later = {...sample,lastPingAt:'2026-01-01T09:00:10Z',activeSeconds:110,idleSeconds:0};
const end = {...later,status:'Offline',endedAt:later.lastPingAt};
const after = {...later,lastPingAt:'2026-01-01T09:01:00Z'};
assert.notEqual(cloudEventKey(end),cloudEventKey(later));
assert.equal(reconcileCloudSession(sample,sample),null);
assert.equal(reconcileCloudSession(sample,undefined,later),null);
assert.equal(reconcileCloudSession(after,end),null);
assert.equal(reconcileCloudSession(after,undefined,end),null);
assert.equal(reconcileCloudSession(after,{...sample,companyCode:'OTHER'}),null);
const result = reconcileCloudSession(later,sample);
assert.equal(result.totalTrackedSeconds,130);
assert.equal(result.totalElapsedSeconds,155);
const resume = {...after,sessionStartedAt:'2026-01-01T09:00:50Z'};
assert.equal(reconcileCloudSession(resume,end),null);
assert(reconcileCloudSession({...resume,lanSignIn:true},end));
assert.equal(reconcileCloudSession(end,resume),null);
assert.equal(reconcileCloudSession(end,end).endedAt,end.endedAt);
const db = {organization:{companyCode:'TEAM',timezone:'UTC'},employees:[{id:'a'}],timesheets:[],
  workSessions:[],attendanceRecords:[],applicationUsages:[],applicationCategories:[]};
assert.equal(cloudEmployee([{id:'a'},{id:'b',employeeCode:'E1'}],sample),undefined);
const now = Date.parse('2026-01-03T12:00:00Z');
const view = reportingData(withCloudHistory(db,[{...sample,companyCode:'X'},sample,
  {...end,activeSeconds:undefined,totalElapsedSeconds:145,idleSeconds:20}],now));
assert.equal(view.workSessions.length,1);
assert.equal(view.attendanceRecords[0].breakSeconds,25);
assert.equal(view.timesheets[0].totalTrackedSeconds,120);
assert.equal(view.timesheets[0].systemLogoutAt,end.endedAt);
assert.equal(db.timesheets.length,0);
assert.equal(withCloudHistory(db,[sample],Date.parse(sample.lastPingAt)).timesheets.length,0);
const corrected = {...db,timesheets:[{...sample,calculationStatus:'Corrected',activeSeconds:4}]};
assert.deepEqual(withCloudHistory(corrected,[end],now),corrected);

// Run the actual writer against a transactional in-memory Firestore double.
const source = stripTypeScriptTypes(fs.readFileSync(new URL('../src/services/firebase.ts',import.meta.url),'utf8'));
const start = source.indexOf('async function syncEmployeeSessionToFirebase');
const writer = source.slice(start,source.indexOf('export function subscribeToCompanySessions',start));
const records = new Map();
let fail = false;
async function runTransaction(_,callback) {
  const staged = new Map();
  const accepted = await callback({get:async ref=>({data:()=>records.get(ref)}),
    set(ref,data){ staged.set(ref,data); }});
  if (fail) throw new Error('simulated commit failure');
  for (const [ref,data] of staged) records.set(ref,data);
  return accepted;
}
const write = new Function('getFirebaseFirestore','doc','runTransaction','reconcileCloudSession','console',
  writer+';return syncEmployeeSessionToFirebase')(()=>({db:{}}),(_,col,id)=>col+'/'+id,runTransaction,reconcileCloudSession,{warn(){}});
assert(await write({...sample,email:undefined}));
assert.equal(records.size,2);
const [live,daily] = [...records.values()];
assert.deepEqual(live,daily);
assert(!('email' in live));
fail=true;
assert.equal(await write(end),false);
assert([...records.values()].every(r=>r.status==='Active'));
fail=false;
assert(await write(end));
assert.equal(await write(after),false);
assert([...records.values()].every(r=>r.endedAt===end.endedAt));
console.log('Cloud ordering, atomic writes, closure and historical reporting passed.');
