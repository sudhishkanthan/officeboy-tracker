import { createPublicKey, verify } from 'node:crypto';
import type { PersistentStorePayload } from './store.ts';

export type Plan = 'YEARLY' | 'LIFETIME';
export type License = { workspace: string; tier: Plan; issued: number; expires: number | null; serial: string };

export function readLicense(token: unknown, workspace: string, now = Date.now(),
  publicKey = process.env.OBT_LICENSE_PUBLIC_KEY): License | null {
  if (!publicKey || typeof token !== 'string' || token.length > 2048) return null;
  try {
    const parts = token.split('.');
    if (parts.length !== 3 || parts[0] !== 'OB1') return null;
    const [, body, signature] = parts;
    const key = createPublicKey({key: Buffer.from(publicKey, 'base64'), format:'der', type:'spki'});
    const bytes = Buffer.from(signature, 'base64url');
    if (key.asymmetricKeyType !== 'ed25519' || bytes.toString('base64url') !== signature ||
        !verify(null, Buffer.from('OB1.' + body), key, bytes)) return null;
    const data = JSON.parse(Buffer.from(body, 'base64url').toString()) as License;
    if (!workspace || data.workspace !== workspace || !Number.isSafeInteger(data.issued) ||
        data.issued <= 0 || data.issued > now || typeof data.serial !== 'string' ||
        !/^[a-f0-9]{32}$/.test(data.serial)) return null;
    if (data.tier === 'LIFETIME' ? data.expires !== null :
        data.tier !== 'YEARLY' || typeof data.expires !== 'number' ||
        !Number.isSafeInteger(data.expires) || data.expires <= data.issued || data.expires > 8640000000000000) return null;
    return data;
  } catch { return null; }
}

export function licenseStatus(store: PersistentStorePayload, now = Date.now()) {
  const org = store.db.organization;
  const data = readLicense(store.activation, org.id, now);
  const state = !store.activation ? 'Legacy' : !data ? 'Unverified' :
    data.expires !== null && data.expires <= now ? 'Expired' : 'Active';
  return { state, tier: data?.tier, expires: data?.expires, serial: data?.serial.slice(-8) };
}

export function activate(store: PersistentStorePayload, input: unknown, now = Date.now(), requestedPlan?: unknown) {
  const token = typeof input === 'string' ? input.trim() : '';
  const org = store.db.organization;
  const next = readLicense(token, org.id, now);
  if (!next || (requestedPlan !== undefined && requestedPlan !== next.tier) || (next.expires !== null && next.expires <= now)) return false;
  const old = readLicense(store.activation, org.id, now);
  if (old && (old.expires === null || (next.expires !== null && next.expires <= old.expires))) return false;
  store.activation = token;
  delete org.licenseKey;
  org.licenseTier = next.tier;
  org.licensedAt = new Date(now).toISOString();
  return true;
}
