// Windows may terminate the network stack before the final request completes.
// Save the observed instant first and replay it without changing the timestamp.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const { Worker, workerData, isMainThread } = require('node:worker_threads');

// Windows can terminate the main event loop as soon as session-end returns.
// A separate thread can finish a short HTTP exchange while the callback waits.
if (!isMainThread && workerData?.officeShutdown) {
  const { origin, event, signal } = workerData;
  const state = new Int32Array(signal);
  const done = (code) => {
    Atomics.store(state, 0, code);
    Atomics.notify(state, 0);
  };
  fetch(origin + '/api/employee/lan-disconnect', {
    method:'POST', headers:{'Content-Type':'application/json'}, redirect:'error',
    body:JSON.stringify(event), signal:AbortSignal.timeout(1150)
  }).then(r=>r.ok ? r.json() : null)
    .then(r=>done(r?.confirmed || r?.superseded ? 1 : -1)).catch(()=>done(-1));
}

function deliverBeforeExit(origin,event) {
  const signal = new SharedArrayBuffer(4);
  const state = new Int32Array(signal);
  const file = __filename.replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep);
  const worker = new Worker(file, {workerData:{officeShutdown:true,origin,event,signal}});
  worker.on('error',err=>console.warn('[Attendance] Shutdown delivery pending:',err.message));
  worker.unref();
  Atomics.wait(state,0,0,1600);
  return Atomics.load(state,0) === 1;
}

function shutdownQueue(directory, post) {
  const sending = new Set();
  async function send(file) {
    if (sending.has(file)) return;
    sending.add(file);
    try {
      const { origin, event } = JSON.parse(fs.readFileSync(file, 'utf8'));
      const result = await post(origin, event);
      if (result?.confirmed || result?.superseded) fs.unlinkSync(file);
    } catch (err) {
      console.warn('[Attendance] Shutdown record pending delivery:', err.message);
    } finally {
      sending.delete(file);
    }
  }
  return {
    record(data, endedAt = new Date().toISOString(), exiting = false) {
      if (!data.employeeId || !data.sessionStartedAt || !data.serverUrl) return;
      const url = new URL(data.serverUrl);
      if (!['https:', 'http:'].includes(url.protocol) || url.hostname === 'firebase.google.com') return;
      const event = {
        employeeId: data.employeeId, sessionStartedAt: data.sessionStartedAt,
        reason: 'shutdown', shiftToken: data.shutdownToken, endedAt, activeSeconds: data.activeSeconds,
        idleSeconds: data.idleSeconds, breakSeconds: data.breakSeconds, lanInput: data.lanInput,
      };
      fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
      const file = path.join(directory, crypto.randomUUID() + '.json');
      fs.writeFileSync(file + '.tmp', JSON.stringify({origin:url.origin, event}), {mode:0o600, flag:'wx', flush:true});
      fs.renameSync(file + '.tmp', file);
      if (exiting) {
        // Leave unconfirmed events on disk for the existing startup replay.
        if (!deliverBeforeExit(url.origin,event)) return false;
        fs.unlinkSync(file);
        return true;
      }
      return send(file);
    },
    async retry() {
      if (!fs.existsSync(directory)) return;
      for (const name of fs.readdirSync(directory)) {
        if (/^[0-9a-f-]{36}\.json$/.test(name)) await send(path.join(directory,name));
      }
    },
  };
}
module.exports = { shutdownQueue };
