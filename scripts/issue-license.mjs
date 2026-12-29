// Developer workstation only. Keep the private PEM outside this repository.
import { generateKeyPairSync, randomBytes, sign, createPrivateKey } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
const [, , command, file, workspace, tier, priorExpiry] = process.argv;
if (command === 'init' && file) {
  const {publicKey, privateKey} = generateKeyPairSync('ed25519');
  writeFileSync(file, privateKey.export({type:'pkcs8',format:'pem'}), {mode:0o600,flag:'wx'});
  console.log(publicKey.export({type:'spki',format:'der'}).toString('base64'));
} else if (command === 'approve' && file && /^[A-Za-z0-9_-]{1,128}$/.test(workspace || '') &&
    ['YEARLY','LIFETIME'].includes(tier)) {
  const key = createPrivateKey(readFileSync(file));
  if (key.asymmetricKeyType !== 'ed25519') throw Error('Expected an Ed25519 issuer key');
  const issued = Date.now();
  const end = new Date(priorExpiry || issued);
  if (!Number.isFinite(+end) || +end < issued || (priorExpiry && tier !== 'YEARLY')) throw Error('Invalid prior expiry');
  const month = end.getUTCMonth();
  end.setUTCFullYear(end.getUTCFullYear()+1);
  if (end.getUTCMonth() !== month) end.setUTCDate(0);
  const data = {workspace, tier, issued, expires:tier === 'YEARLY' ? +end : null,
    serial:randomBytes(16).toString('hex')};
  const message = 'OB1.' + Buffer.from(JSON.stringify(data)).toString('base64url');
  console.log(message + '.' + sign(null, Buffer.from(message), key).toString('base64url'));
} else {
  throw Error('Use init PRIVATE_FILE or approve PRIVATE_FILE WORKSPACE_ID YEARLY|LIFETIME [PRIOR_EXPIRY_ISO]');
}
