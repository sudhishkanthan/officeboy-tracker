// Run with Node 24+ using node tests/storage-startup.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'obt-startup-'));
const previous = process.cwd();
try {
  process.chdir(root);
  process.env.OBT_DATA_DIR = path.join(root, 'primary');
  process.env.APPDATA = path.join(root, 'profiles');
  const { loadDatabaseFromDisk: load } = await import('../src/server/store.ts');
  const filename = 'office-boy-relational-db.json';
  const primary = path.join(process.env.OBT_DATA_DIR, filename);
  const mirror = path.join(root, 'data', filename);
  const item = load();
  assert.ok(fs.existsSync(primary));
  item.db.organization.name = 'SRA';
  item.db.employees = [{ name: 'test1', username: 'sample', currentStatus: 'Offline' }];
  item.db.timesheets = [{ id: 'retained' }];
  const good = JSON.stringify(item);
  function expectStop() {
    const saved = console.error;
    try {
      console.error = () => {};
      assert.throws(load);
    } finally {
      console.error = saved;
    }
  }

  fs.writeFileSync(primary, good);
  assert.equal(load().db.timesheets[0].id, 'retained');
  assert.equal(fs.readFileSync(primary, 'utf8'), good);
  for (const bad of ['{', '{}', JSON.stringify({ ...item, db: { ...item.db, timesheets: null } })]) {
    fs.writeFileSync(primary, bad);
    expectStop();
    assert.equal(fs.readFileSync(primary, 'utf8'), bad);
  }

  fs.mkdirSync(path.dirname(mirror), { recursive: true });
  fs.writeFileSync(mirror, good);
  expectStop();
  fs.writeFileSync(primary, good);
  fs.writeFileSync(mirror, '{');
  expectStop();
  item.db.organization.id += '-other';
  fs.writeFileSync(mirror, JSON.stringify(item));
  expectStop();
  assert.equal(fs.readFileSync(primary, 'utf8'), good);

  fs.unlinkSync(primary);
  fs.writeFileSync(mirror, '{');
  expectStop();
  assert.ok(!fs.existsSync(primary));
  fs.writeFileSync(mirror, good);
  assert.equal(load().db.timesheets[0].id, 'retained');
  console.log('Startup preservation checks passed.');
} finally {
  process.chdir(previous);
  fs.rmSync(root, { recursive: true, force: true });
}
