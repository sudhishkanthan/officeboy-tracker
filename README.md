# Office Boy Tracker — Self-Hosted Enterprise Admin Dashboard & Direct Windows Agent Backend

**Office Boy Tracker** is a self-hosted employee monitoring, attendance compliance, and workforce productivity management platform designed for Windows-based workplaces and accounting firms.

> **100% Self-Hosted Architecture**: Built without Google Sign-In, Firebase Authentication, Firebase Firestore, or any third-party cloud database lock-in. All employee activity records, attendance, timesheets, device credentials, and backups remain under the organization's direct control.

---

## 1. Direct Admin-to-Computer Architecture (Section 18)

### Admin Access
- Dedicated administrator sign-in using **username and password** (`POST /api/auth/login`).
- Passwords are salted and hashed using `crypto.scryptSync` and verified via constant-time `crypto.timingSafeEqual`.
- Default initial bootstrap Super Admin credentials:
  - **Username**: `admin`
  - **Password**: `Admin@123`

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

## 2. Self-Hosted PostgreSQL Backup & Restoration Procedures

### In-App Backup & Restore
Navigate to **Settings -> Admins & DB Backup** to:
1. **Export PostgreSQL Dump (`.sql`)**: Generates a transactional SQL dump (`BEGIN; INSERT INTO ... COMMIT;`) matching `prisma/schema.prisma`.
2. **Export Relational Snapshot (`.json`)**: Exports the complete relational state.
3. **Restore Relational Snapshot (`.json`)**: Restores a backup snapshot under `SUPER_ADMIN` authorization.

### Command-Line PostgreSQL Backup & Restore
```bash
# Create a compressed PostgreSQL backup
pg_dump -h 127.0.0.1 -U postgres -d office_boy_tracker -F c -f office_boy_tracker_$(date +%F).dump

# Restore from a PostgreSQL backup
pg_restore -h 127.0.0.1 -U postgres -d office_boy_tracker --clean office_boy_tracker_2026-10-27.dump
```

---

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

### Default Credentials
- **Username**: `admin`
- **Password**: `Admin@123`

