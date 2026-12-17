// Exercise the real database over loopback with a private, temporary test inbox.
import { createServer } from 'node:http';
import { once } from 'node:events';
import { postgresAccounts } from './accounts.js';
import { bridge } from './bridge.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { loadEnv } from 'vite';
import { postgres } from './database.js';

const {DATABASE_URL:url} = loadEnv('production',process.cwd(),'DATABASE_URL');
assert.ok(url,'Missing DATABASE_URL');
const db = postgres(url).withSchema('apexai');
const emails = [randomUUID(),randomUUID()].map(id=>'apex-check-'+id+'@example.org');
const password = randomUUID();

const inbox = new Map();
const users = postgresAccounts(url,randomUUID()+randomUUID(),(email,code)=>{
  assert.ok(emails.includes(email));
  inbox.set(email,code);
});
const server = createServer(bridge(undefined,users));
server.listen(0,'127.0.0.1');
await once(server,'listening');
const origin='http://127.0.0.1:'+server.address().port;

async function call(path,cookie,body,status=200) {
  const headers = {origin,'content-type':'application/json'};
  if (cookie) headers.cookie = cookie;
  const response = await fetch(origin+path,{
    method:body ? 'POST' : 'GET',headers,body:JSON.stringify(body),redirect:'error',
    signal:AbortSignal.timeout(30000),
  });
  assert.equal(response.status,status,path+' returned HTTP '+response.status);
  return response;
}
async function login(email,mode='sign-up') {
  const path='/api/auth/'+mode+'/email';
  const body={name:'ApexAI check',email,password};
  const first=await call(path,null,body);
  assert.equal(first.headers.get('set-cookie'),null);
  const {challenge}=await first.json();
  const response=await call(path,null,{...body,challenge,code:inbox.get(email)});
  const cookie = response.headers.get('set-cookie')?.split(';')[0];
  assert.ok(cookie,'Missing session');
  return cookie;
}
async function account(cookie,body) {
  return (await call('/account',cookie,body)).json();
}

try {

  assert.ok(!(await account()).user);
  const a = await login(emails[0]);
  const saved=await db.selectFrom('accounts').select(['userId','driver_name','password'])
    .where('email','=',emails[0]).executeTakeFirstOrThrow();
  assert.equal(saved.driver_name,'ApexAI check');
  assert.equal(saved.userId,(await account(a)).user.id);
  assert.ok(saved.password && saved.password!==password);
  const driver = await account(a,{action:'create',device:'PS5',name:'Test profile'});
  assert.ok(driver.id && !driver.pairing);
  const id = driver.id;
  const record = {id:randomUUID(),source:'live',driver:id,circuit:'Australia',createdAt:new Date().toISOString(),
    laps:[{lap:1,ms:82345,valid:true,corners:[]}]};
  await account(a,{action:'select',id});
  assert.ok((await account(a,{action:'preferences',intensity:2,voice:true})).saved);
  assert.ok((await account(a,{action:'save',id,record})).saved);
  const row = await db.selectFrom('apex_driver as d').innerJoin('user as u','u.id','d.owner')
    .innerJoin('apex_preferences as p','p.owner','d.owner')
    .select(['d.history','p.selected','p.voice']).where('u.email','=',emails[0])
    .where('d.id','=',id).executeTakeFirstOrThrow();
  assert.equal(row.selected,id);
  assert.equal(row.voice,1);
  assert.deepEqual(JSON.parse(row.history),[record]);
  console.log('PASS HTTP signup, PS5 profile, preferences and fixture lap verified by direct SQL');
  await call('/api/auth/sign-out',a,{});
  await call('/account',a,{action:'select',id},401);
  const restored = await login(emails[0],'sign-in');
  assert.equal((await account(restored)).preferences.selected,id);
  assert.deepEqual((await account(restored,{action:'select',id})).sessions,[record]);
  console.log('PASS logout invalidates session (401), new login restores profile and lap');
  const b = await login(emails[1]);
  await call('/account',b,{action:'select',id},403);
  await call('/account',b,{action:'save',id,record},403);
  assert.deepEqual((await account(b)).drivers,[]);
  console.log('PASS second account denied both read and write (403)');
} finally {
  try {
    const result = await db.deleteFrom('user').where('email','in',emails).executeTakeFirst();
    const remaining = await db.selectFrom('user').select('id').where('email','in',emails).execute();
    assert.equal(remaining.length,0);
    console.log('Cleanup removed '+result.numDeletedRows+' temporary accounts. Remaining test accounts: 0');
  } finally {
    server.closeAllConnections();
    server.close();
    await users.close();
    await db.destroy();
  }
}
