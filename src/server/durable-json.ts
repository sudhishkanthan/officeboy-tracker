import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const digest = (text: string) => crypto.createHash('sha256').update(text).digest('hex');
export const backupDir = (file: string) => file + '.backups';
const snapshotName = /^snapshot-\d{13}-[0-9a-f-]{36}\.json$/;

export function atomicWrite(file: string, text: string, exclusive = false) {
  const temp = file + '.' + crypto.randomUUID() + '.tmp';
  const fd = fs.openSync(temp, 'wx', 0o600);
  try {
    try {
      fs.writeFileSync(fd, text, 'utf8');
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    // Linking publishes the initial file without replacing another process's copy.
    if (exclusive) fs.linkSync(temp, file);
    else fs.renameSync(temp, file);
    if (process.platform !== 'win32') {
      const dir = fs.openSync(path.dirname(file), 'r');
      try { fs.fsyncSync(dir); } finally { fs.closeSync(dir); }
    }
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

export function snapshots(file: string) {
  try {
    return fs.readdirSync(backupDir(file)).filter(name => snapshotName.test(name)).sort().reverse();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}

export function readSnapshot(file: string) {
  const { payload, checksum } = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (typeof payload !== 'string' || digest(payload) !== checksum) throw new Error('Snapshot checksum mismatch');
  return payload;
}

export function checkpoint(file: string, payload: string) {
  const dir = backupDir(file);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const previous = snapshots(file);
  const target = path.join(dir, 'snapshot-' + Date.now() + '-' + crypto.randomUUID() + '.json');
  atomicWrite(target, JSON.stringify({ checksum: digest(payload), payload }), true);
  if (readSnapshot(target) !== payload) throw new Error('Snapshot verification failed');
  for (const name of previous.slice(4)) fs.unlinkSync(path.join(dir, name));
}

// Separate retention pools so frequent checkpoints cannot evict daily or safety copies.
const archiveName = /^(daily|safety)-\d{13}-\d{4}-\d{2}-\d{2}-[0-9a-f]{16}-[0-9a-f-]{36}\.json$/;

export function archives(file: string) {
  try {
    return fs.readdirSync(backupDir(file)).filter(name => archiveName.test(name))
      .sort((a,b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}

export function archive(file: string, payload: string, kind: 'daily' | 'safety', day: string, now: number, org: string) {
  const dir = backupDir(file);
  fs.mkdirSync(dir, {recursive:true, mode:0o700});
  const tag = '-' + digest(org).slice(0,16) + '-';
  const previous = archives(file).filter(n => n.startsWith(kind + '-') && n.includes(tag));
  const name = kind + '-' + now + '-' + day + tag + crypto.randomUUID() + '.json';
  if (!archiveName.test(name)) throw new Error('Invalid archive name');
  const target = path.join(dir,name);
  atomicWrite(target, JSON.stringify({checksum:digest(payload), payload}), true);
  if (readSnapshot(target) !== payload) throw new Error('Archive verification failed');
  for (const stale of previous.slice(kind === 'daily' ? 29 : 4)) fs.unlinkSync(path.join(dir,stale));
  return name;
}
