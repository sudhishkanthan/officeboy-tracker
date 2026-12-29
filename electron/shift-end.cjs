// Windows may terminate the network stack before the final request completes.
// Save the observed instant first and replay it without changing the timestamp.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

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
    record(data, endedAt = new Date().toISOString()) {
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
