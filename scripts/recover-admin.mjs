// Offline host-owner utility. Run with Node 24+, the server stopped and a verified backup.
// Password comes from stdin, never argv. Recovery never creates or promotes a user.
import fs from 'node:fs';
import path from 'node:path';
import { hashPassword } from '../src/server/store.ts';
import { validNewPassword } from '../src/server/admin-auth.ts';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';

const [, , file, email] = process.argv;
assert(file && path.isAbsolute(file) && email, 'Supply an absolute primary database path and administrator email.');
assert(!process.stdin.isTTY, 'Pipe the new password from a protected prompt.');
const original = fs.readFileSync(file, 'utf8');
const data = JSON.parse(original);
const matches = data.db.adminUsers.filter(u => u.isActive && u.email?.toLowerCase() === email.toLowerCase());
assert(matches.length === 1 && matches[0].id, 'Expected one active administrator.');
const adminId = matches[0].id;
let password = '';
process.stdin.setEncoding('utf8');
for await (const part of process.stdin) password += part;
password = password.replace(/\r?\n$/, '');
assert(validNewPassword(password) && !/[\r\n]/.test(password), 'Use 12 to 256 characters without surrounding spaces.');
const {hash, salt} = hashPassword(password);
data.credentials = data.credentials.filter(c => c.adminId !== adminId);
data.credentials.push({ adminId, passwordHash: hash, passwordSalt: salt });
delete data.sessions;
const temporary = file + '.' + randomUUID() + '.tmp';
try {
  fs.writeFileSync(temporary, JSON.stringify(data), { flag: 'wx', mode: 0o600, flush: true });
  assert(fs.readFileSync(file, 'utf8') === original, 'Database changed. Stop the server and retry.');
  fs.renameSync(temporary, file);
} finally {
  fs.rmSync(temporary, { force: true });
}
console.log('Updated the selected administrator. Restart the server and sign in.');
