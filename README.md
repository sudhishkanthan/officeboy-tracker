# Office Boy Tracker — Self-Hosted Enterprise Admin Dashboard & Direct Windows Agent Backend

**Office Boy Tracker** is a self-hosted employee monitoring, attendance compliance, and workforce productivity management platform designed for Windows-based workplaces and accounting firms.

> The primary database is local JSON. Some dashboard and employee features support Firebase synchronization when configured. Check deployment settings before handling sensitive data.

---

## 1. Direct Admin-to-Computer Architecture (Section 18)

### Phase 2 rollout

Upgrade the host and desktop clients together after shifts close and pending shutdown records have been delivered. Keep a protected full backup first. Older clients lack the shift credentials required for status and shutdown requests. Use an isolated network or a trusted HTTPS endpoint. The built-in HTTP listener does not provide transport encryption.

- On first startup, employee passwords and PINs move to salted scrypt verifiers outside the dashboard database. Existing custom credentials continue to work. The old shared value `123456` is retired for both. Employees without a working credential need a reset under My Team → Edit. New passwords require 12–256 characters. PINs require 4–6 digits and a selected employee identity.
- Saved profiles remember account details only. Passwords and PINs cannot be revealed. LAN sessions use a separate shutdown credential for queued end events. Signing in starts a new connection. Updating credentials invalidates the previous shift credentials.
- Super Admin controls administrators, device lifecycle, organization settings, screen monitoring, database export, restore, reset and shift resume. HR Managers and Super Admins can manage employee records, departments, teams, categories and attendance corrections. Team Leads and Auditors retain dashboard and reporting access. Dashboard reads are organization-wide.
- Manual JSON restore preserves current credentials for matching employees. Set new credentials for restored employees who no longer have an account. Full offline recovery also restores sensitive verifier and session material. Restrict access to archives and rotate credentials after offline recovery.
- For remote login enable Firebase Authentication email/password, provision and verify each employee email, and match it to an active employee membership in that company. LAN passwords do not provision Firebase users. Do not rely on client-side checks to enforce Firestore permissions. Verify deployed rules for tenant membership, administrator writes, monitoring and session ownership before remote use. This change does not deploy rules or migrate existing cloud data. Workspace snapshot writes now use organization-prefixed document IDs. Review old documents for sensitive fields, remove old plaintext credentials and rotate exposed passwords. Inspect older local backups and browser profiles separately.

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

The first changed save checkpoints both the original and updated state. Later snapshots capture the previous primary before the first changed save after restart or after 15 minutes. Factory reset also checkpoints the previous state. The newest five local snapshots are retained in the adjacent `.json.backups` folder. Once snapshots exist, startup uses the primary exclusively. An unreadable or missing primary stops startup. Legacy copies are no longer updated.

Snapshots contain sensitive records and credential hashes, including pre-reset data. Restrict access to the host account and maintain protected off-device copies. Checksums detect accidental changes and do not authenticate a backup. A settings SQL export or business JSON export alone cannot recover this installation.

### Workspace backup and restore

In Settings → Admins & DB Backup, download a JSON export for this workspace. It contains sensitive employee data. Store it securely off the host. Use SQL exports only with PostgreSQL tooling. The built-in restore accepts versioned JSON exports up to 100 MiB for the same organization. Older unverified JSON files are rejected. Do not discard them.

The host checks at startup and every 15 minutes. After initial setup it saves the first available copy each calendar day in the organization timezone. A stopped host cannot back up missed days. The local folder keeps up to 30 daily copies and 5 safety copies per organization, separate from the five rolling checkpoints. A disk failure can affect all local copies.

Only a Super Admin can select a local archive or upload a JSON export. Pause tracking and cloud sync activity before restoring. Confirm the selection to replace business records. A verified safety copy of the current disk state is required before replacement. The app keeps current organization settings, administrator accounts, audit history and existing employee passwords and PINs. It clears resume approvals, ends screen monitoring and disconnects sessions. Sign back in and verify data before reconnecting clients. Cloud records are outside this rollback. For a damaged primary or full recovery including credential hashes, use offline recovery below.

### Offline recovery with Node 24+

1. Stop the server and Electron. Copy the entire data directory to protected storage.
2. From the repository root run `node scripts/recover-database.mjs "<absolute path to office-boy-relational-db.json>"` to list snapshots. Check the organization ID, date and employee count.
3. Select the correct snapshot and run `node scripts/recover-database.mjs "<absolute path to office-boy-relational-db.json>" "<snapshot filename>" --restore`. This rolls back all later records and credentials. Any existing primary is preserved as a separate `.before-recovery-*` file.
4. Restart in isolation. Verify attendance and administrator access and review credentials and device authorizations before reconnecting clients.

Run `npm test` with Node 24+ from the repository root for the regression suite. Tests use disposable directories, a controlled clock and simulated transports. Before release, run `npm run lint`, `npm run build` and `npm run build:server` with dependencies installed. On a disposable Windows installation verify manual export, cancellation, restore and sign-in. Test a LAN outage and shutdown followed by admin-approved resume, then repeat with a test Firebase project.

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

## Attendance, shutdown and returning to work

Update the server, dashboard and Windows client together. **End Shift** and a confirmed Windows session end (shutdown, restart or sign-out) close the current shift. Closing the app, sleep and connection loss only affect connectivity. The LAN desktop client records the shutdown time locally before sending it. If delivery fails, it retries at startup and every 30 seconds while running. A sudden power cut cannot produce a Windows session-end event. Review pending records manually if the computer never reconnects. Firebase-only clients without a LAN host should use **End Shift** before shutdown.

For a return during the same business day, a Super Admin opens **Attendance → Daily → Resume Shift**. This records approval in the audit log and changes the button to **Awaiting sign-in**. The next successful employee login consumes approval. The first login and accumulated totals stay intact, and the gap between sessions is excluded. An approval is specific to one closed shift. A new business day does not need approval.

Configure the timezone and working hours under organization settings. UTC timestamps remain unchanged. Business dates use the configured timezone, defaulting to Asia/Kolkata. For an overnight schedule such as 21:00 to 06:00, new logins up to and including the end minute belong to the preceding date. The active LAN session keeps its starting date across midnight. Existing historical records are not reclassified.

Run `node tests/attendance.mjs` and `node tests/shift-end.mjs` with Node 24 to test the attendance handlers, timezone boundaries and shutdown queue. Verify real Windows shutdown and restart on a test workstation before deployment.

## Offline licensing and manual approval

Before shipping a host, use Node 24 on the developer workstation to run
`node scripts/issue-license.mjs init /secure/issuer.pem` once. Replace the path with a protected location outside the project, restrict file permissions and keep a secure backup. The command prints the public verification key. Set that value as `OBT_LICENSE_PUBLIC_KEY` in the Office Boy host process environment and restart it. Use the same public key after updates. Never distribute the private file or place it in the app, repository or customer backup.

1. During local setup, choose Yearly or Lifetime and send the displayed workspace ID, requested plan and payment reference to the issuer privately. Existing owners can find the ID in Settings → General.
2. Independently verify payment and record the approval. On the developer machine run `node scripts/issue-license.mjs approve /secure/issuer.pem WORKSPACE_ID YEARLY` or use `LIFETIME`. Replace WORKSPACE_ID with the exact ID. Send the resulting signed key privately to the customer.
3. Paste the key during company creation or use Activate in General settings as a super administrator. The signed plan determines access. Yearly validity starts at issuance. For early renewal append the verified prior expiry as an ISO UTC timestamp after YEARLY to preserve remaining time. The server rejects shorter or equal renewals and lifetime downgrades.

An expired or unverifiable signed license blocks manual employee creation, device enrollment through the Devices API and legacy staff import. Existing attendance collection, automatic device association, sign-in, exports and renewal stay available. Older installations without a signed activation remain operational under Legacy until upgraded. Local recovery archives include activation. In-app restores retain the current host license.

This offline model trusts the host, database and clock. It binds to the workspace ID, not physical hardware. It does not prevent full database cloning or provide remote revocation. Payment verification, issuance records and delivery are manual.

## Windows release candidate

Use a clean checkout on Windows x64 with Node 24 and the .NET Framework compiler. Run `npm ci`, then `npm run verify:release`. The smoke test starts the bundled server on a temporary local port with an isolated database and throwaway issuer, then tests registration, restart and renewal. Run `npm run package` for the NSIS installer and portable executable. Packaging does not publish releases.

The Windows candidate workflow checks packaged files and attaches the two executables and SHA-256 checksums to the workflow run for 14 days. These are unsigned test builds. Keep the issuer private key off the build machine. Configure the host verification key before creating a real workspace.

Before distribution, verify both builds on Windows, including upgrade from a backup of the previous version, first launch, employee login, network loss, shutdown, single-use owner resume, report export, restore and uninstall. Check the collector on a consenting test workstation. Sign and verify distribution binaries and regenerate checksums after signing.
