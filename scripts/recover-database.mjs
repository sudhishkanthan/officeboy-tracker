// Usage: node scripts/recover-database.mjs <absolute primary path> [snapshot filename --restore]
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { parseStore } from '../src/server/store.ts';
import { archives, atomicWrite, backupDir, readSnapshot, snapshots } from '../src/server/durable-json.ts';

const [, , file, name, confirm] = process.argv;
if (!file || !path.isAbsolute(file)) throw new Error('Supply the absolute primary database path.');
const names = [...snapshots(file), ...archives(file)];
function inspect(entry) {
  const source = path.join(backupDir(file), entry);
  const raw = readSnapshot(source);
  const state = parseStore(raw, source);
  return { raw, state };
}
if (!name) {
  if (!names.length) console.log('No local snapshots found.');
  for (const entry of names) {
    try {
      const { state: { db } } = inspect(entry);
      console.log(entry, new Date(Number(entry.split('-')[1])).toISOString(),
        JSON.stringify(db.organization.name), db.organization.id, db.employees.length, 'employees');
    } catch {
      console.error(entry, 'INVALID');
      process.exitCode = 1;
    }
  }
} else {
  if (confirm !== '--restore' || !names.includes(name)) throw new Error('Select a listed snapshot and pass --restore.');
  const { raw } = inspect(name);
  let previous;
  try { previous = fs.readFileSync(file); } catch (err) { if (err.code !== 'ENOENT') throw err; }
  if (previous) {
    const safe = file + '.before-recovery-' + randomUUID();
    fs.writeFileSync(safe, previous, { flag: 'wx', mode: 0o600, flush: true });
    if (!fs.readFileSync(safe).equals(previous)) throw new Error('Could not verify the preservation copy.');
    console.log('Preserved previous file at', safe);
    if (!fs.readFileSync(file).equals(previous)) throw new Error('Primary changed. Stop the server first.');
  }
  atomicWrite(file, raw, !previous);
  console.log('Restored', name, 'Review administrator credentials and device access before reopening the server.');
}
