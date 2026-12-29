import assert from 'node:assert/strict';
import fs from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const source=stripTypeScriptTypes(fs.readFileSync(new URL('../src/services/firebase.ts',import.meta.url),'utf8'));
const start=source.indexOf('async function authenticateEmployeeViaFirebase');
const fn=source.slice(start,source.indexOf('export async function',start));
const email='staff@example.invalid';
let member={companyCode:'DEMO',status:'Active',role:'employee',email,password:'obsolete'};
let verified=true;
let signedOut=0;
const env={
  getFirebaseFirestore:()=>({db:{}}),getFirebaseAuth:()=>({auth:{}}),
  setPersistence:async()=>{},inMemoryPersistence:{},
  signInWithEmailAndPassword:async(_,address,pass)=>{
    if(pass!=='fixture') throw new Error();
    return {user:{email:address,emailVerified:verified}};
  },
  signOut:async()=>{signedOut++},
  doc:(_,collection,key)=>[collection,key],
  getDoc:async ref=>{
    assert.deepEqual(ref,['company_members','DEMO_'+email]);
    return {data:()=>({...member})};
  }
};
const login=new Function(...Object.keys(env),fn+';return authenticateEmployeeViaFirebase')(...Object.values(env));
const result=await login('demo',email,'fixture');
assert(result.success);
assert(!('password' in result.member));
assert(!(await login('demo',email,'obsolete')).success);
verified=false;
assert(!(await login('demo',email,'fixture')).success);
verified=true;
for(const change of [{role:'admin'},{status:'Archived'},{companyCode:'OTHER'},{email:'other@example.invalid'}]) {
  const previous=member;
  member={...member,...change};
  assert(!(await login('demo',email,'fixture')).success);
  member=previous;
}
assert.equal(signedOut,6);
console.log('Firebase identity and company membership checks passed with mock transports.');
