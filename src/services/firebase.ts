import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import {
  getFirestore,
  Firestore,
  collection,
  doc,
  setDoc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp,
  enableIndexedDbPersistence,
} from 'firebase/firestore';
import {
  getAuth,
  Auth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  type User,
} from 'firebase/auth';
import type {
  Employee,
  ActivityEvent,
  Timesheet,
  DatabaseState,
  EmployeeActivityStatus,
} from '../types';
import { IN_CODE_FIREBASE_CONFIG, isInCodeFirebaseConfigured } from '../firebaseConfig';

export type { User };

export interface FirebaseConfig {
  apiKey: string;
  authDomain?: string;
  databaseURL?: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
  measurementId?: string;
}

const STORAGE_KEY = 'obt_firebase_config';

/**
 * Returns the effective Firebase configuration.
 * Priority 1: Direct in-code configuration in `src/firebaseConfig.ts`
 * Priority 2: Custom runtime override saved in localStorage
 * Priority 3: Vite environment variables (VITE_FIREBASE_*)
 */
export function getSavedFirebaseConfig(): FirebaseConfig | null {
  // 1. Highest priority: In-code configuration (src/firebaseConfig.ts)
  if (isInCodeFirebaseConfigured()) {
    return {
      apiKey: IN_CODE_FIREBASE_CONFIG.apiKey,
      authDomain: IN_CODE_FIREBASE_CONFIG.authDomain || `${IN_CODE_FIREBASE_CONFIG.projectId}.firebaseapp.com`,
      databaseURL: IN_CODE_FIREBASE_CONFIG.databaseURL,
      projectId: IN_CODE_FIREBASE_CONFIG.projectId,
      storageBucket: IN_CODE_FIREBASE_CONFIG.storageBucket,
      messagingSenderId: IN_CODE_FIREBASE_CONFIG.messagingSenderId,
      appId: IN_CODE_FIREBASE_CONFIG.appId,
      measurementId: IN_CODE_FIREBASE_CONFIG.measurementId,
    };
  }

  // 2. Second priority: Local storage override if user configured via UI
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.apiKey && parsed.projectId) {
        return parsed;
      }
    }
  } catch {
    // Ignore JSON parse errors
  }

  // 3. Fallback: Vite Environment Variables
  const envKey = import.meta.env.VITE_FIREBASE_API_KEY;
  const envProject = import.meta.env.VITE_FIREBASE_PROJECT_ID;
  const envAppId = import.meta.env.VITE_FIREBASE_APP_ID;

  if (envKey && envProject) {
    return {
      apiKey: envKey,
      authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || `${envProject}.firebaseapp.com`,
      projectId: envProject,
      storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || `${envProject}.appspot.com`,
      messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
      appId: envAppId || '',
    };
  }

  return null;
}

export function isUsingInCodeConfig(): boolean {
  return isInCodeFirebaseConfigured();
}

export function saveFirebaseConfig(config: FirebaseConfig): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
}

export function clearFirebaseConfig(): void {
  localStorage.removeItem(STORAGE_KEY);
}

export function isFirebaseConfigured(): boolean {
  const config = getSavedFirebaseConfig();
  return Boolean(config && config.apiKey && config.projectId);
}

let firebaseAppInstance: FirebaseApp | null = null;
let firestoreInstance: Firestore | null = null;
let authInstance: Auth | null = null;

export function getFirebaseFirestore(): { app: FirebaseApp; db: Firestore } | null {
  const config = getSavedFirebaseConfig();
  if (!config || !config.apiKey || !config.projectId) {
    return null;
  }

  try {
    if (!firebaseAppInstance) {
      const existingApps = getApps();
      if (existingApps.length > 0) {
        firebaseAppInstance = getApp();
      } else {
        firebaseAppInstance = initializeApp(config);
      }
    }

    if (!firestoreInstance && firebaseAppInstance) {
      firestoreInstance = getFirestore(firebaseAppInstance);
      try {
        // Enable offline caching if available in browser
        enableIndexedDbPersistence(firestoreInstance).catch(() => {
          // Persistence can only be enabled in one tab at a time or might fail in some environments
        });
      } catch {
        // Ignore persistence fallback
      }
    }

    if (firebaseAppInstance && firestoreInstance) {
      return { app: firebaseAppInstance, db: firestoreInstance };
    }
  } catch (err) {
    console.error('[Firebase] Failed to initialize Firestore:', err);
  }

  return null;
}

export function getFirebaseAuth(): { app: FirebaseApp; auth: Auth } | null {
  const fb = getFirebaseFirestore();
  if (!fb) return null;

  try {
    if (!authInstance) {
      authInstance = getAuth(fb.app);
    }
    return { app: fb.app, auth: authInstance };
  } catch (err) {
    console.error('[Firebase Auth] Failed to initialize Auth:', err);
    return null;
  }
}

export async function signInWithGoogle(): Promise<User> {
  const fbAuth = getFirebaseAuth();
  if (!fbAuth) {
    throw new Error('Firebase is not configured. Please define your project keys in src/firebaseConfig.ts.');
  }

  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    const credential = await signInWithPopup(fbAuth.auth, provider);
    return credential.user;
  } catch (err: unknown) {
    const firebaseError = err as { code?: string; message?: string };
    if (firebaseError?.code === 'auth/configuration-not-found' || (typeof firebaseError?.message === 'string' && firebaseError.message.includes('configuration-not-found'))) {
      throw new Error(
        'Firebase Authentication is not enabled yet in your Firebase Project ("officeboy-tracker"). In console.firebase.google.com ➔ Build ➔ Authentication, click "Get Started" and enable Google Sign-In. Meanwhile, you can enter your Google email below to sign in!'
      );
    }
    if (firebaseError?.code === 'auth/popup-blocked') {
      throw new Error(
        'Google Sign-In popup window was blocked. Please allow popups or restart the desktop app.'
      );
    }
    if (firebaseError?.code === 'auth/unauthorized-domain') {
      throw new Error(
        `Firebase domain unauthorized for "${window.location.hostname}". Please verify localhost is added in Firebase Console -> Authentication -> Settings -> Authorized Domains.`
      );
    }
    if (firebaseError?.code === 'auth/operation-not-allowed') {
      throw new Error(
        'Google Sign-In provider is disabled in Firebase Console. Go to Firebase Console -> Build -> Authentication -> Sign-in method -> Google and click Enable.'
      );
    }
    if (firebaseError?.code === 'auth/popup-closed-by-user') {
      throw new Error('Google Sign-In popup was closed before completing authentication.');
    }
    throw err;
  }
}

export async function signOutFirebase(): Promise<void> {
  const fbAuth = getFirebaseAuth();
  if (!fbAuth) return;
  await signOut(fbAuth.auth);
}

export function onFirebaseAuthStateChanged(callback: (user: User | null) => void): () => void {
  const fbAuth = getFirebaseAuth();
  if (!fbAuth) {
    callback(null);
    return () => { };
  }
  return onAuthStateChanged(fbAuth.auth, callback);
}

export function getCurrentFirebaseUser(): User | null {
  const fbAuth = getFirebaseAuth();
  return fbAuth ? fbAuth.auth.currentUser : null;
}

// Test Firebase Credentials
export async function testFirebaseConnection(config: FirebaseConfig): Promise<{ success: boolean; message: string }> {
  try {
    const tempApp = initializeApp(config, `test-app-${Date.now()}`);
    const tempDb = getFirestore(tempApp);
    const testDoc = doc(tempDb, '_system_check', 'ping');
    await setDoc(testDoc, {
      pingAt: new Date().toISOString(),
      source: 'Office Boy Tracker Cloud Diagnostic',
    });
    return { success: true, message: `Successfully connected to Firebase Project "${config.projectId}"!` };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { success: false, message: `Firebase Connection Failed: ${msg}` };
  }
}

export interface InviteRequest {
  id: string;
  username: string;
  email?: string;
  displayName?: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  employeeCode: string;
  createdAt: string;
}

// Submit an employee invite / connect request by username
export async function submitFirebaseInviteRequest(
  username: string,
  email?: string,
  displayName?: string
): Promise<InviteRequest> {
  const fb = getFirebaseFirestore();
  const id = `inv_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
  const cleanUser = username.trim().toLowerCase();
  const employeeCode = `EMP-${cleanUser.slice(0, 4).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`;

  const req: InviteRequest = {
    id,
    username: cleanUser,
    email: email || `${cleanUser}@officeboy.local`,
    displayName: displayName || cleanUser.charAt(0).toUpperCase() + cleanUser.slice(1),
    status: 'APPROVED',
    employeeCode,
    createdAt: new Date().toISOString(),
  };

  if (fb) {
    const reqDoc = doc(fb.db, 'invite_requests', id);
    await setDoc(reqDoc, req);

    // Auto-register in Firebase employees collection so admin and peers see it live
    const empDoc = doc(fb.db, 'employees', id);
    await setDoc(
      empDoc,
      {
        id,
        organizationId: 'org_main',
        employeeCode,
        name: req.displayName,
        email: req.email,
        departmentId: 'dept_operations',
        departmentName: 'Operations',
        designation: 'Staff Member',
        employmentStatus: 'Active',
        currentStatus: 'Active',
        avatarColor: '#15437E',
        isDemoRecord: false,
        lastSyncAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
  }

  return req;
}

// Real-time listener for invite requests
export function subscribeToFirebaseInviteRequests(
  onRequests: (reqs: InviteRequest[]) => void
): () => void {
  const fb = getFirebaseFirestore();
  if (!fb) return () => { };

  const colRef = collection(fb.db, 'invite_requests');
  return onSnapshot(
    colRef,
    (snapshot) => {
      const list: InviteRequest[] = [];
      snapshot.forEach((d) => {
        list.push(d.data() as InviteRequest);
      });
      onRequests(list);
    },
    (err) => {
      console.warn('[Firebase] Invite requests snapshot error:', err);
    }
  );
}

// Subscribe to real-time employee roster
export function subscribeToFirebaseEmployees(
  onEmployees: (employees: Employee[]) => void,
  onError?: (err: Error) => void
): () => void {
  const fb = getFirebaseFirestore();
  if (!fb) return () => { };

  const colRef = collection(fb.db, 'employees');
  return onSnapshot(
    colRef,
    (snapshot) => {
      const employees: Employee[] = [];
      snapshot.forEach((d) => {
        employees.push(d.data() as Employee);
      });
      onEmployees(employees);
    },
    (err) => {
      console.error('[Firebase] Employees snapshot error:', err);
      if (onError) onError(err);
    }
  );
}

// Sync Employee Status / Presence to Firebase
export async function updateFirebaseEmployeePresence(
  employeeId: string,
  status: EmployeeActivityStatus,
  meta?: {
    activeApplication?: string;
    activeWindowTitle?: string;
    productivityClassification?: string;
    lanIp?: string;
    hostname?: string;
  }
): Promise<void> {
  const fb = getFirebaseFirestore();
  if (!fb) return;

  const empRef = doc(fb.db, 'employees', employeeId);
  const now = new Date().toISOString();
  await setDoc(
    empRef,
    {
      currentStatus: status,
      lastSyncAt: now,
      ...(meta?.activeApplication ? { lastActiveExe: meta.activeApplication } : {}),
      ...(meta?.activeWindowTitle ? { lastActiveWindowTitle: meta.activeWindowTitle } : {}),
      ...(meta?.lanIp ? { lanIp: meta.lanIp } : {}),
      ...(meta?.hostname ? { hostname: meta.hostname } : {}),
      updatedAt: now,
    },
    { merge: true }
  );

  // Also publish live presence ping into active_sessions collection
  const sessionRef = doc(fb.db, 'active_sessions', employeeId);
  await setDoc(
    sessionRef,
    {
      employeeId,
      status,
      lastPingAt: now,
      ...meta,
    },
    { merge: true }
  );
}

// Sync Telemetry Event
export async function pushFirebaseTelemetryEvent(event: ActivityEvent): Promise<void> {
  const fb = getFirebaseFirestore();
  if (!fb) return;

  const eventDoc = doc(fb.db, 'activity_events', event.id);
  await setDoc(eventDoc, {
    ...event,
    syncedAt: serverTimestamp(),
  });
}

// Subscribe to Telemetry Events for a specific Employee
export function subscribeToFirebaseTelemetry(
  employeeId: string,
  onEvents: (events: ActivityEvent[]) => void
): () => void {
  const fb = getFirebaseFirestore();
  if (!fb) return () => { };

  const col = collection(fb.db, 'activity_events');
  const q = query(
    col,
    where('employeeId', '==', employeeId),
    orderBy('timestamp', 'desc'),
    limit(100)
  );

  return onSnapshot(q, (snapshot) => {
    const list: ActivityEvent[] = [];
    snapshot.forEach((docSnap) => {
      list.push(docSnap.data() as ActivityEvent);
    });
    onEvents(list);
  });
}

// Sync Entire Database Snapshot (Admin Backup & Restore)
export async function syncDatabaseToFirebase(dbState: DatabaseState): Promise<void> {
  const fb = getFirebaseFirestore();
  if (!fb) throw new Error('Firebase is not configured.');

  // Sync Organization
  if (dbState.organization) {
    await setDoc(doc(fb.db, 'organization', dbState.organization.id), dbState.organization);
  }

  // Sync Employees
  for (const emp of dbState.employees) {
    await setDoc(doc(fb.db, 'employees', emp.id), emp, { merge: true });
  }

  // Sync Departments
  for (const dept of dbState.departments) {
    await setDoc(doc(fb.db, 'departments', dept.id), dept, { merge: true });
  }

  // Sync Devices
  for (const dev of dbState.devices) {
    await setDoc(doc(fb.db, 'devices', dev.id), dev, { merge: true });
  }

  // Sync Timesheets
  for (const ts of dbState.timesheets) {
    await setDoc(doc(fb.db, 'timesheets', ts.id), ts, { merge: true });
  }

  // Store metadata
  await setDoc(doc(fb.db, '_system_meta', 'latest_sync'), {
    syncedAt: new Date().toISOString(),
    employeeCount: dbState.employees.length,
    deviceCount: dbState.devices.length,
    timesheetCount: dbState.timesheets.length,
  });
}

// Pull Database Snapshot from Firebase
export async function pullDatabaseFromFirebase(): Promise<Partial<DatabaseState> | null> {
  const fb = getFirebaseFirestore();
  if (!fb) return null;

  const employeesSnap = await getDocs(collection(fb.db, 'employees'));
  const employees: Employee[] = [];
  employeesSnap.forEach((d) => employees.push(d.data() as Employee));

  const timesheetsSnap = await getDocs(collection(fb.db, 'timesheets'));
  const timesheets: Timesheet[] = [];
  timesheetsSnap.forEach((d) => timesheets.push(d.data() as Timesheet));

  return {
    employees,
    timesheets,
  };
}

// ============================================================================
// COMPANY & AUTHORIZED CLOUD MEMBER MANAGEMENT (FIREBASE FIRESTORE)
// ============================================================================

export interface CompanyCloudRecord {
  companyCode: string;
  companyName: string;
  adminEmail: string;
  adminName: string;
  licenseKey?: string;
  licenseTier?: string;
  isHostConfigured: boolean;
  updatedAt: string;
  createdAt?: string;
}

export interface CompanyMemberCloudRecord {
  id: string; // `${companyCode}_${email}`
  companyCode: string;
  companyName: string;
  email: string;
  username?: string;
  password?: string;
  name: string;
  employeeCode: string;
  designation: string;
  departmentName: string;
  role: 'admin' | 'employee';
  status: 'Active' | 'Inactive' | 'Archived';
  invitedBy?: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * 1. Sync Company Code, License & Admin Identity to Firebase Cloud
 */
export async function syncCompanyToFirebase(data: {
  companyCode: string;
  companyName: string;
  adminEmail: string;
  adminName?: string;
  licenseKey?: string;
  licenseTier?: string;
}): Promise<void> {
  const fb = getFirebaseFirestore();
  if (!fb) return;

  const code = (data.companyCode || '').trim().toUpperCase();
  if (!code) return;

  const now = new Date().toISOString();
  const cleanEmail = (data.adminEmail || '').trim().toLowerCase();

  const compRef = doc(fb.db, 'companies', code);
  await setDoc(
    compRef,
    {
      companyCode: code,
      companyName: data.companyName.trim(),
      adminEmail: cleanEmail,
      adminName: data.adminName || 'Administrator',
      licenseKey: data.licenseKey || '',
      licenseTier: data.licenseTier || 'ENTERPRISE',
      isHostConfigured: true,
      updatedAt: now,
    },
    { merge: true }
  );

  // Register Admin in company_members
  if (cleanEmail) {
    const adminMemberRef = doc(fb.db, 'company_members', `${code}_${cleanEmail}`);
    await setDoc(
      adminMemberRef,
      {
        id: `${code}_${cleanEmail}`,
        companyCode: code,
        companyName: data.companyName.trim(),
        email: cleanEmail,
        name: data.adminName || 'Administrator',
        employeeCode: 'ADMIN-01',
        designation: 'Workspace Administrator (License Owner)',
        departmentName: 'Executive',
        role: 'admin',
        status: 'Active',
        updatedAt: now,
      },
      { merge: true }
    );
  }
}

/**
 * 2. Add / Invite User by Email ID to Company in Firebase Cloud
 */
export async function addCompanyMemberToFirebase(member: {
  companyCode: string;
  companyName: string;
  email: string;
  username?: string;
  password?: string;
  name?: string;
  employeeCode?: string;
  designation?: string;
  departmentName?: string;
  role?: 'employee' | 'admin';
  invitedBy?: string;
}): Promise<CompanyMemberCloudRecord | null> {
  const fb = getFirebaseFirestore();
  if (!fb) return null;

  const code = (member.companyCode || '').trim().toUpperCase();
  const cleanEmail = (member.email || '').trim().toLowerCase();
  if (!code || !cleanEmail) return null;

  const now = new Date().toISOString();
  const id = `${code}_${cleanEmail}`;
  const empCode =
    member.employeeCode ||
    `EMP-${cleanEmail.slice(0, 4).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`;

  const record: CompanyMemberCloudRecord = {
    id,
    companyCode: code,
    companyName: member.companyName || 'Office Boy Workspace',
    email: cleanEmail,
    username: (member.username || cleanEmail.split('@')[0]).toLowerCase(),
    password: member.password || '123456',
    name: member.name || cleanEmail.split('@')[0],
    employeeCode: empCode,
    designation: member.designation || 'Staff Member',
    departmentName: member.departmentName || 'Operations',
    role: member.role || 'employee',
    status: 'Active',
    invitedBy: member.invitedBy || 'admin',
    createdAt: now,
    updatedAt: now,
  };

  // 1. Save to company_members collection
  await setDoc(doc(fb.db, 'company_members', id), record, { merge: true });

  // 2. Also register in employees collection for live roster view
  await setDoc(
    doc(fb.db, 'employees', empCode),
    {
      id: empCode,
      organizationId: code,
      companyCode: code,
      companyName: record.companyName,
      employeeCode: empCode,
      name: record.name,
      email: cleanEmail,
      username: record.username,
      designation: record.designation,
      departmentName: record.departmentName,
      employmentStatus: 'Active',
      currentStatus: 'Offline',
      role: record.role,
      updatedAt: now,
    },
    { merge: true }
  );

  return record;
}

/**
 * 3. Remove / Archive User from Company in Firebase Cloud
 */
export async function removeCompanyMemberFromFirebase(
  companyCode: string,
  email: string
): Promise<void> {
  const fb = getFirebaseFirestore();
  if (!fb) return;

  const code = (companyCode || '').trim().toUpperCase();
  const cleanEmail = (email || '').trim().toLowerCase();
  if (!code || !cleanEmail) return;

  const id = `${code}_${cleanEmail}`;
  const memberRef = doc(fb.db, 'company_members', id);
  await setDoc(memberRef, { status: 'Archived', updatedAt: new Date().toISOString() }, { merge: true });
}

/**
 * 4. Find Company Memberships by Email (Cloud Single Sign-On Lookup)
 */
export async function findCompanyMembershipsByEmail(
  email: string
): Promise<CompanyMemberCloudRecord[]> {
  const fb = getFirebaseFirestore();
  if (!fb) return [];

  const cleanEmail = (email || '').trim().toLowerCase();
  if (!cleanEmail) return [];

  try {
    const colRef = collection(fb.db, 'company_members');
    const q = query(colRef, where('email', '==', cleanEmail));
    const snap = await getDocs(q);
    const results: CompanyMemberCloudRecord[] = [];
    snap.forEach((d) => {
      const data = d.data() as CompanyMemberCloudRecord;
      if (data && data.status !== 'Archived') {
        results.push(data);
      }
    });
    return results;
  } catch (err) {
    console.warn('[Firebase Cloud] Membership lookup notice:', err);
    return [];
  }
}

/**
 * 5. Fetch Company Details by Company Code
 */
export async function getCompanyByCode(companyCode: string): Promise<CompanyCloudRecord | null> {
  const fb = getFirebaseFirestore();
  if (!fb) return null;

  const code = (companyCode || '').trim().toUpperCase();
  if (!code) return null;

  try {
    const snap = await getDoc(doc(fb.db, 'companies', code));
    if (snap.exists()) {
      return snap.data() as CompanyCloudRecord;
    }
  } catch (err) {
    console.warn('[Firebase Cloud] Get company error:', err);
  }
  return null;
}

/**
 * 6. Authenticate Employee Directly via Firebase Cloud
 * Enables remote employees on DIFFERENT LANs / Wi-Fi to sign in from anywhere!
 */
export async function authenticateEmployeeViaFirebase(
  companyCode: string,
  usernameOrEmail: string,
  password?: string
): Promise<{
  success: boolean;
  member?: CompanyMemberCloudRecord;
  company?: CompanyCloudRecord;
  error?: string;
}> {
  const fb = getFirebaseFirestore();
  if (!fb) {
    return { success: false, error: 'Firebase Cloud service is not connected.' };
  }

  const code = (companyCode || '').trim().toUpperCase();
  const identifier = (usernameOrEmail || '').trim().toLowerCase();
  const inputPass = (password || '').trim();

  if (!code || !identifier) {
    return { success: false, error: 'Company Code and Username or Email are required.' };
  }

  try {
    // 1. Verify company exists in Firebase Cloud
    const comp = await getCompanyByCode(code);
    if (!comp) {
      return {
        success: false,
        error: `Company Code "${code}" is not registered in Firebase Cloud. Please check the code with your administrator.`,
      };
    }

    // 2. Query company_members for this company
    const colRef = collection(fb.db, 'company_members');
    const q = query(colRef, where('companyCode', '==', code));
    const snap = await getDocs(q);

    let matchedMember: CompanyMemberCloudRecord | null = null;
    snap.forEach((d) => {
      const data = d.data() as CompanyMemberCloudRecord;
      if (data && data.status !== 'Archived') {
        const em = (data.email || '').toLowerCase();
        const un = (data.username || '').toLowerCase();
        const ec = (data.employeeCode || '').toLowerCase();
        const nm = (data.name || '').toLowerCase();
        if (em === identifier || un === identifier || ec === identifier || nm === identifier) {
          matchedMember = data;
        }
      }
    });

    if (!matchedMember) {
      return {
        success: false,
        error: `User "${usernameOrEmail}" is not found under company "${comp.companyName}" (${code}) in Firebase Cloud.`,
      };
    }

    // 3. Password Verification (if configured on member record)
    const validMember = matchedMember as CompanyMemberCloudRecord;
    if (validMember.password && inputPass) {
      if (validMember.password.trim() !== inputPass) {
        return { success: false, error: 'Incorrect password for this employee account.' };
      }
    }

    return {
      success: true,
      member: validMember,
      company: comp,
    };
  } catch (err: any) {
    console.error('[Firebase Cloud Login Error]:', err);
    return { success: false, error: err.message || 'Firebase Cloud connection failed.' };
  }
}

/**
 * 7. Find Company by Administrator Email (for Cloud Admin Login)
 */
export async function findCompanyByAdminEmail(email: string): Promise<CompanyCloudRecord | null> {
  const fb = getFirebaseFirestore();
  if (!fb) return null;
  const cleanEmail = (email || '').trim().toLowerCase();
  if (!cleanEmail) return null;
  try {
    const colRef = collection(fb.db, 'companies');
    const q = query(colRef, where('adminEmail', '==', cleanEmail));
    const snap = await getDocs(q);
    if (!snap.empty) {
      return snap.docs[0].data() as CompanyCloudRecord;
    }
  } catch (err) {
    console.warn('[Firebase Cloud] Company admin lookup notice:', err);
  }
  return null;
}

/**
 * 8. Live Cloud Session Streaming for Remote Workers across DIFFERENT LANs
 */
export interface CloudSessionPayload {
  companyCode: string;
  employeeId: string;
  employeeCode?: string;
  email?: string;
  name?: string;
  status: EmployeeActivityStatus;
  sessionStartedAt: string;
  endedAt?: string | null;
  breakSeconds?: number;
  totalElapsedSeconds: number;
  activeSeconds: number;
  idleSeconds: number;
  activeApplication?: string;
  executableName?: string;
  windowTitle?: string;
  productivityClassification?: string;
  lastPingAt?: string;
  date?: string;
  hostname?: string;
  deviceName?: string;
}

export async function syncEmployeeSessionToFirebase(payload: CloudSessionPayload): Promise<boolean> {
  const fb = getFirebaseFirestore();
  if (!fb) return false;

  const code = (payload.companyCode || '').trim().toUpperCase();
  const cleanEmail = (payload.email || '').trim().toLowerCase();
  const empCode = (payload.employeeCode || '').trim();
  const docKey = `${code}_${cleanEmail || empCode || payload.employeeId}`.replace(/[\/\\#\$\?]/g, '_');

  if (!docKey) return false;

  const now = new Date().toISOString();
  const today = payload.date || now.slice(0, 10);

  const sessionDoc: CloudSessionPayload = {
    ...payload,
    companyCode: code,
    endedAt: payload.status === 'Offline' ? payload.endedAt ?? null : null,
    lastPingAt: now,
    date: today,
  };

  try {
    // 1. Write live session to company_sessions collection
    await setDoc(doc(fb.db, 'company_sessions', docKey), sessionDoc, { merge: true });

    // 2. Also write historical daily record so previous days are NEVER overwritten or lost
    const dailyKey = `${code}_${empCode || cleanEmail || payload.employeeId}_${today}`.replace(/[\/\\#\$\?]/g, '_');
    await setDoc(doc(fb.db, 'company_daily_records', dailyKey), sessionDoc, { merge: true });

    // 3. Also update live employee roster record
    const rosterKey = empCode || cleanEmail || payload.employeeId;
    if (rosterKey) {
      await setDoc(
        doc(fb.db, 'employees', rosterKey),
        {
          id: rosterKey,
          organizationId: code,
          companyCode: code,
          name: payload.name || 'Remote Employee',
          email: cleanEmail,
          employeeCode: empCode,
          currentStatus: payload.status,
          lastSyncAt: now,
          lastActiveExe: payload.activeApplication,
          lastActiveWindowTitle: payload.windowTitle || '',
          totalTrackedSeconds: payload.totalElapsedSeconds,
          hostname: payload.hostname || payload.deviceName || '',
          updatedAt: now,
        },
        { merge: true }
      );
    }
    return true;
  } catch (err) {
    console.warn('[Firebase Cloud Session Sync Notice]', err);
    return false;
  }
}

/**
 * 9. Real-Time Subscription to Live Cloud Sessions (for Administrator Portal)
 */
export function subscribeToCompanySessions(
  companyCode: string,
  onSessions: (sessions: CloudSessionPayload[]) => void,
  onError?: (err: Error) => void
): () => void {
  const fb = getFirebaseFirestore();
  if (!fb) return () => { };

  const code = (companyCode || '').trim().toUpperCase();
  if (!code) return () => { };

  try {
    const colRef = collection(fb.db, 'company_sessions');
    const q = query(colRef, where('companyCode', '==', code));
    return onSnapshot(
      q,
      (snapshot) => {
        const sessions: CloudSessionPayload[] = [];
        snapshot.forEach((d) => {
          const data = d.data() as CloudSessionPayload;
          if (data) {
            sessions.push(data);
          }
        });
        onSessions(sessions);
      },
      (err) => {
        console.error('[Firebase Company Sessions Error]', err);
        if (onError) onError(err);
      }
    );
  } catch (err) {
    console.warn('[Firebase Subscribe Error]', err);
    return () => { };
  }
}

/**
 * 10. Live Cross-Network Screen Monitoring Signaling & Frame Relay
 */
export interface MonitoringRequestDoc {
  companyCode: string;
  employeeKey: string;
  active: boolean;
  purpose?: string;
  updatedAt: string;
}

export interface LiveScreenFrameDoc {
  companyCode: string;
  employeeKey: string;
  frameDataUrl: string;
  capturedAt: string;
}

function sanitizeMonitoringKey(val: string): string {
  return (val || '').trim().toLowerCase().replace(/[\/\\#\$\?\s]/g, '_');
}

/**
 * Admin: Request or cancel live screen monitoring for an employee
 */
export async function setFirebaseMonitoringRequest(
  companyCode: string,
  employeeKeys: string[],
  active: boolean,
  purpose?: string
): Promise<void> {
  const fb = getFirebaseFirestore();
  if (!fb) return;

  const code = (companyCode || '').trim().toUpperCase();
  if (!code) return;

  const now = new Date().toISOString();
  const keys = Array.from(new Set(employeeKeys.map((k) => sanitizeMonitoringKey(k)).filter(Boolean)));

  for (const k of keys) {
    const docKey = `${code}_${k}`;
    try {
      await setDoc(
        doc(fb.db, 'monitoring_requests', docKey),
        {
          companyCode: code,
          employeeKey: k,
          active,
          purpose: purpose || 'Live Screen Inspection',
          updatedAt: now,
        },
        { merge: true }
      );
    } catch (err) {
      console.warn('[Firebase] setFirebaseMonitoringRequest error for key', k, err);
    }
  }
}

/**
 * Employee: Subscribe to monitoring requests directed at this employee
 */
export function subscribeToFirebaseMonitoringRequest(
  companyCode: string,
  employeeKeys: string[],
  onStatus: (active: boolean) => void
): () => void {
  const fb = getFirebaseFirestore();
  if (!fb) return () => { };

  const code = (companyCode || '').trim().toUpperCase();
  if (!code) return () => { };

  const keys = Array.from(new Set(employeeKeys.map((k) => sanitizeMonitoringKey(k)).filter(Boolean)));
  if (keys.length === 0) return () => { };

  const unsubscribers: Array<() => void> = [];

  for (const k of keys) {
    const docKey = `${code}_${k}`;
    try {
      const unsub = onSnapshot(
        doc(fb.db, 'monitoring_requests', docKey),
        (snap) => {
          if (snap.exists()) {
            const data = snap.data();
            onStatus(Boolean(data?.active));
          } else {
            onStatus(false);
          }
        },
        (err) => {
          console.warn('[Firebase] subscribeToFirebaseMonitoringRequest error for key:', k, err);
        }
      );
      unsubscribers.push(unsub);
    } catch (err) {
      console.warn('[Firebase] listen monitoring request setup error:', err);
    }
  }

  return () => {
    unsubscribers.forEach((u) => u());
  };
}

/**
 * Employee: Upload live screen frame to Firebase Cloud
 */
export async function uploadFirebaseScreenFrame(
  companyCode: string,
  employeeKeys: string[],
  frameDataUrl: string
): Promise<void> {
  const fb = getFirebaseFirestore();
  if (!fb || !frameDataUrl) return;

  const code = (companyCode || '').trim().toUpperCase();
  if (!code) return;

  const now = new Date().toISOString();
  const keys = Array.from(new Set(employeeKeys.map((k) => sanitizeMonitoringKey(k)).filter(Boolean)));

  for (const k of keys) {
    const docKey = `${code}_${k}`;
    try {
      await setDoc(
        doc(fb.db, 'live_screen_frames', docKey),
        {
          companyCode: code,
          employeeKey: k,
          frameDataUrl,
          capturedAt: now,
        },
        { merge: true }
      );
    } catch (err) {
      console.warn('[Firebase] uploadFirebaseScreenFrame error for key:', k, err);
    }
  }
}

/**
 * Admin: Subscribe to incoming live screen frames from a remote employee
 */
export function subscribeToFirebaseScreenFrame(
  companyCode: string,
  employeeKeys: string[],
  onFrame: (frameDataUrl: string, capturedAt: string) => void
): () => void {
  const fb = getFirebaseFirestore();
  if (!fb) return () => { };

  const code = (companyCode || '').trim().toUpperCase();
  if (!code) return () => { };

  const keys = Array.from(new Set(employeeKeys.map((k) => sanitizeMonitoringKey(k)).filter(Boolean)));
  if (keys.length === 0) return () => { };

  const unsubscribers: Array<() => void> = [];

  for (const k of keys) {
    const docKey = `${code}_${k}`;
    try {
      const unsub = onSnapshot(
        doc(fb.db, 'live_screen_frames', docKey),
        (snap) => {
          if (snap.exists()) {
            const data = snap.data();
            if (data?.frameDataUrl) {
              onFrame(data.frameDataUrl, data.capturedAt || new Date().toISOString());
            }
          }
        },
        (err) => {
          console.warn('[Firebase] subscribeToFirebaseScreenFrame error for key:', k, err);
        }
      );
      unsubscribers.push(unsub);
    } catch (err) {
      console.warn('[Firebase] listen live screen frame setup error:', err);
    }
  }

  return () => {
    unsubscribers.forEach((u) => u());
  };
}

/**
 * 12. Fetch Historical Company Daily Records (for Previous Days Timesheets & Attendance)
 */
export async function fetchCompanyDailyRecords(companyCode: string): Promise<CloudSessionPayload[]> {
  const fb = getFirebaseFirestore();
  if (!fb) return [];

  const code = (companyCode || '').trim().toUpperCase();
  if (!code) return [];

  try {
    const colRef = collection(fb.db, 'company_daily_records');
    const q = query(colRef, where('companyCode', '==', code));
    const snap = await getDocs(q);
    const records: CloudSessionPayload[] = [];
    snap.forEach((d) => {
      const data = d.data() as CloudSessionPayload;
      if (data) records.push(data);
    });
    return records;
  } catch (err) {
    console.warn('[Fetch Company Daily Records Error]', err);
    return [];
  }
}


