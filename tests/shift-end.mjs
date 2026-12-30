import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import queue from '../electron/shift-end.cjs';
import { businessDate, localParts, validSchedule, shiftDate } from '../src/utils/business-time.ts';

const ist = {timezone:'Asia/Kolkata', workStartTime:'09:30', workEndTime:'18:30'};
assert(validSchedule(ist));
assert(!validSchedule({...ist,timezone:'Invalid/Zone'}));
assert(!validSchedule({...ist,workEndTime:'25:30'}));
assert.equal(businessDate('2026-12-31T18:29:59Z',ist),'2026-12-31');
assert.equal(businessDate('2026-12-31T18:30:00Z',ist),'2027-01-01');
assert.equal(localParts('2026-12-31T18:30:00Z',ist).hm,'00:00');
const night = {...ist, workStartTime:'21:00', workEndTime:'06:00'};
assert.equal(businessDate('2027-01-01T00:30:00Z',night),'2026-12-31');
assert.equal(businessDate('2027-01-01T01:00:00Z',night),'2027-01-01');
assert.equal(shiftDate('2024-03-01',-1),'2024-02-29');
const ny = {...night,timezone:'America/New_York'};
assert.equal(localParts('2026-03-08T06:59:59Z',ny).hm,'01:59');
assert.equal(localParts('2026-03-08T07:00:00Z',ny).hm,'03:00');
for (const hour of ['05','06']) {
  assert.equal(businessDate('2026-11-01T'+hour+':30:00Z',ny),'2026-10-31');
}
const dir = mkdtempSync(path.join(tmpdir(),'obt-events-'));
try {
  const instant = '2027-01-01T00:05:01.000Z';
  const data = {serverUrl:'http://localhost:3000',employeeId:'fixture',shiftToken:'live-only',shutdownToken:'end-only',sessionStartedAt:'2026-12-31T15:30:00Z',activeSeconds:1200,lanInput:{clicks:12,keys:40}};
  const offline = queue.shutdownQueue(dir,async () => ({confirmed:false}));
  // A failed bounded send must retain its durable event for the next launch.
  assert.equal(offline.record({...data,serverUrl:'http://127.0.0.1:1'},instant,true),false);
  assert.equal(readdirSync(dir).length,1);
  await queue.shutdownQueue(dir,async()=>({superseded:true})).retry();
  assert.equal(readdirSync(dir).length,0);
  await offline.record(data,instant);
  assert.equal(readdirSync(dir).length,1);
  const calls = [];
  const restart = queue.shutdownQueue(dir,async (origin, body) => {
    calls.push({origin,body});
    return {confirmed:true};
  });
  await Promise.all([restart.retry(),restart.retry()]);
  assert.equal(calls.length,1);
  assert.equal(calls[0].origin,data.serverUrl);
  assert.equal(calls[0].body.endedAt,instant);
  assert.equal(calls[0].body.activeSeconds,1200);
  assert.deepEqual(calls[0].body.lanInput,data.lanInput);
  assert.equal(calls[0].body.reason,'shutdown');
  assert.equal(calls[0].body.shiftToken,'end-only');
  assert(!JSON.stringify(calls[0]).includes('live-only'));
  assert.equal(readdirSync(dir).length,0);
} finally {
  rmSync(dir,{recursive:true,force:true});
}
console.log('Timezone, overnight and shutdown replay checks passed.');
