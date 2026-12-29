import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const script = fileURLToPath(import.meta.url);
const recovery = fileURLToPath(new URL('../scripts/recover-database.mjs', import.meta.url));
const initialCwd = process.cwd();
const child = process.argv[2];
if (child) assert(process.env.OBT_TEST_CHILD === process.cwd() && ['before','after'].includes(child));
const root = child ? process.cwd() : fs.mkdtempSync(path.join(os.tmpdir(), 'obt-durable-'));
process.chdir(root);
process.env.OBT_DATA_DIR = path.join(root, 'primary');
process.env.APPDATA = path.join(root, 'profile');
const primary = path.join(process.env.OBT_DATA_DIR, 'office-boy-relational-db.json');
const store = await import('../src/server/store.ts');
const files = await import('../src/server/durable-json.ts');
const read = () => fs.readFileSync(primary, 'utf8');
const run = (...args) => spawnSync(process.execPath, args, {encoding:'utf8', env:{...process.env, OBT_TEST_CHILD:root}});
if (child) {
  const state = store.loadDatabaseFromDisk();
  state.db.organization.name = 'new';
  const original = fs.renameSync;
  fs.renameSync = (from, to) => {
    if (to === primary && child === 'before') process.exit(71);
    original(from, to);
    if (to === primary && child === 'after') process.exit(72);
  };
  store.saveDatabaseToDisk(state);
  throw new Error('No replacement observed');
}
try {
  const state = store.loadDatabaseFromDisk();
  state.db.organization.name = 'old';
  state.db.monitoringSessions.push({id:'example',lastFrameDataUrl:'private'});
  store.saveDatabaseToDisk(state);
  const original = read();
  assert(!original.includes('private'));
  assert(files.snapshots(primary).some(name => files.readSnapshot(path.join(files.backupDir(primary), name)) === original));
  assert.equal(run(script,'before').status,71);
  assert.equal(read(),original);
  assert.equal(run(script,'after').status,72);
  assert.equal(JSON.parse(read()).db.organization.name,'new');
  const updated = store.loadDatabaseFromDisk();
  updated.db.organization.name = 'saved';
  const rename = fs.renameSync;
  try {
    fs.renameSync = () => { throw new Error('Simulated rename failure'); };
    assert.throws(() => store.saveDatabaseToDiskSync(updated), /Simulated/);
  } finally { fs.renameSync = rename; }
  assert.equal(JSON.parse(read()).db.organization.name,'new');
  await store.flushDatabaseToDiskAsync(updated);
  for (let i=0; i<7; i++) store.checkpointDatabase();
  const list = files.snapshots(primary);
  assert.equal(list.length,5);
  const backup = path.join(files.backupDir(primary),list[0]);
  const saved = JSON.parse(fs.readFileSync(backup,'utf8'));
  saved.payload += ' ';
  fs.writeFileSync(backup,JSON.stringify(saved));
  fs.writeFileSync(primary,'damaged');
  assert.throws(() => store.saveDatabaseToDiskSync(updated), /outside this process/);
  assert.notEqual(run(recovery,primary,list[0],'--restore').status,0);
  assert.equal(read(),'damaged');
  const restored = run(recovery,primary,list[1],'--restore');
  assert.equal(restored.status,0,restored.stderr);
  assert.equal(store.loadDatabaseFromDisk().db.organization.name,'saved');
  const previous = fs.readdirSync(process.env.OBT_DATA_DIR).find(name => name.includes('.before-recovery-'));
  assert.equal(fs.readFileSync(path.join(process.env.OBT_DATA_DIR,previous),'utf8'),'damaged');
  fs.unlinkSync(primary);
  const log = console.error;
  try {
    console.error = () => {};
    assert.throws(() => store.loadDatabaseFromDisk());
  } finally { console.error = log; }
  assert(!fs.existsSync(primary));
  console.log('Crash boundaries, failed writes, retention and recovery passed.');
} finally {
  process.chdir(initialCwd);
  fs.rmSync(root, {recursive:true,force:true});
}
