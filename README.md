# Office Boy Tracker — Self-Hosted Enterprise Admin Dashboard & Direct Windows Agent Backend

**Office Boy Tracker** is a self-hosted employee monitoring, attendance compliance, and workforce productivity management platform designed for Windows-based workplaces and accounting firms.

> The primary database is local JSON. Some dashboard and employee features support Firebase synchronization when configured. Check deployment settings before handling sensitive data.

---

## 1. Direct Admin-to-Computer Architecture (Section 18)

### Admin Access
- Dedicated administrator sign-in using **username and password** (`POST /api/auth/login`).
- Passwords are salted and hashed using `crypto.scryptSync` and verified via constant-time `crypto.timingSafeEqual`.
- On an empty installation, open the local server at http://127.0.0.1:3000 and choose **Create New Company**. Supply your email, license and a unique password of 12–256 characters. Complete setup before enabling any proxy or LAN deployment.
- Existing administrators use their exact username or email and password. Google, PIN, host codes and default passwords cannot establish administrator sessions. Sessions expire after the configured duration even with background polling. Restarting signs everyone out of the admin dashboard.
- Before upgrading, verify that a named, active super administrator has a unique password. Review any accounts inherited from older installations.
- For offline recovery, stop the server, back up all data directories and use Node 24 or later on the host. Pipe one new password from a protected prompt into `node scripts/recover-admin.mjs "<absolute primary JSON path>" "<active admin email>"`. Never put the password on the command line. Restart and verify access. Recovery requires an existing unique active administrator email and never changes roles.
- Run `node tests/admin-auth.mjs` and `node tests/storage-startup.mjs` on a development machine.

### Windows Computer Enrollment & Revocable Device Credentials
- Every employee's Windows computer is registered with a unique **Device ID** (`WIN-WS-101`), a one-time **Enrollment Token** (`obt_enroll_...`), and a revocable **Device Secret** (`obt_sec_...`).
- Device secrets are hashed with `scrypt` on the server (`store.deviceCredentials`) and never hardcoded into the desktop agent binary.
- Administrators can **Approve**, **Activate**, **Deactivate**, **Revoke**, and **Rotate Credentials** for any registered computer in **Employee Management -> Windows Computers**.
- Connection state is strictly authentic: the application **never simulates a successful computer connection** when no Windows agent is connected.

### Network Connectivity, Firewalls & PostgreSQL Isolation
- **Outbound-Initiated Agent Connections**: Because employee computers may sit behind office routers, carrier NAT, or Windows Defender Firewall, the admin server never initiates inbound connections to employee PCs. Instead, the C#/.NET Windows Agent initiates outbound **HTTPS** (`POST /api/agent/*`) and **WSS** (Socket.IO WebSocket) connections to the backend server.
- **Local Network (LAN) Hosting**: When hosted on an administrator's server on the local network (e.g., `https://192.168.1.10:3000`), allow inbound TCP `3000` (or `443` via Nginx/Caddy TLS reverse proxy) on the host firewall from the LAN subnet.
- **Remote / Internet Computers**: Expose only the TLS 1.3 HTTPS/WSS reverse proxy (`443`) or connect remote workstations over a corporate WireGuard/OpenVPN tunnel.
- **PostgreSQL Security**: Bind PostgreSQL strictly to `listen_addresses = '127.0.0.1'` on port `5432`. Never expose port `5432` to the internet.

---

## 2. Local database and recovery

The running server saves to `office-boy-relational-db.json` in `OBT_DATA_DIR` or the working directory's `data` folder. Packaged Electron uses its user data folder's `data` directory. Use a single server per directory on a local filesystem supporting hard links and atomic replacement. Each save synchronously writes and flushes a temporary file before publishing it. Large workspaces may experience increased latency.

The first changed save checkpoints both the original and updated state. Later snapshots capture the previous primary before the first changed save after restart or after 15 minutes. In-app restore and factory reset also checkpoint the previous state. The newest five local snapshots are retained in the adjacent `.json.backups` folder. Once snapshots exist, startup uses the primary exclusively. An unreadable or missing primary stops startup. Legacy copies are no longer updated.

Snapshots contain sensitive records and credential hashes, including pre-reset data. Restrict access to the host account and maintain protected off-device copies. Checksums detect accidental changes and do not authenticate a backup. A settings SQL export or business JSON export alone cannot recover this installation.

### Offline recovery with Node 24+

1. Stop the server and Electron. Copy the entire data directory to protected storage.
2. From the repository root run `node scripts/recover-database.mjs "<absolute path to office-boy-relational-db.json>"` to list snapshots. Check the organization ID, date and employee count.
3. Select the correct snapshot and run `node scripts/recover-database.mjs "<absolute path to office-boy-relational-db.json>" "<snapshot filename>" --restore`. This rolls back all later records and credentials. Any existing primary is preserved as a separate `.before-recovery-*` file.
4. Restart in isolation. Verify attendance and administrator access and review credentials and device authorizations before reconnecting clients.

Run `node tests/storage-durability.mjs` to exercise interrupted writes and offline recovery using disposable data.

## 3. Running Locally

### Option A: Desktop Application (Electron)
```bash
# Launch as native Windows desktop app (auto-starts backend & loads window)
npm run electron

# Or build production bundle first then launch:
npm run electron:prod
```

### Option B: Web Browser Dashboard
```bash
# Start backend server + Vite SPA dev server
npm run dev
# Open http://localhost:3000 in your browser
```

## Attendance and reconnects

Update the server and employee widget together. Use **End Shift** in the widget or tray to record a logout. Older widgets send a generic disconnect that now leaves the shift pending. Quitting, suspending, losing network access or missing heartbeats for over 90 seconds can mark a computer offline. The server checks every 30 seconds. Timesheets show **Pending sync** without an explicit logout.

If the widget shows **Not synced · Retry**, keep it open, reconnect and retry. A reconnect within the day preserves the first login and reconciles reported daily counters. A new sign-in after a confirmed logout increases the session count. No work time is inferred from the length of a network outage. Daily records still use UTC boundaries. Reconcile missing clock-outs separately before using reports for payroll.

Run `node tests/attendance.mjs` with Node 24 to exercise the LAN handlers using an in-memory clock and simulated transports.
