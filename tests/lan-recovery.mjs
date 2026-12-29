import assert from 'node:assert/strict';
import { LanRetry, boundedSample, reconcileInput } from '../src/utils/lan-recovery.ts';

const retry = new LanRetry();
for (const delay of [4000,8000,16000,32000,32000]) {
  const now = retry.retryAt;
  retry.failed(now);
  assert.equal(retry.retryAt - now, delay);
}
retry.reset();
assert.equal(retry.retryAt,0);
retry.failed(1000);
assert.equal(retry.retryAt,5000);
assert.equal(await boundedSample(new Promise(() => {}),5),null);
assert.equal(await boundedSample(Promise.reject(new Error('IPC'))),null);
assert.equal(await boundedSample(Promise.resolve(7)),7);
const ws = {mouseEventsCount:10,keyboardEventsCount:5};
for (const clicks of [3,3,2,NaN,-1,5]) reconcileInput(ws,{clicks,keys:2});
assert.equal(ws.mouseEventsCount,15);
assert.equal(ws.keyboardEventsCount,7);
console.log('LAN backoff, IPC timeout and input reconciliation passed.');
