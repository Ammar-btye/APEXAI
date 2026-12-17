import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtempSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { accounts } from '../accounts.js';
import { bridge } from '../bridge.js';

test('two companion processes can initialize the same account database',async t=>{
  const dir = mkdtempSync(join(tmpdir(),'apex-init-'));
  const file = join(dir,'same.db');
  const first = accounts(file), second = accounts(file);
  t.after(()=>{
    first.close();
    second.close();
    unlinkSync(file);
    rmdirSync(dir);
  });
  await Promise.all([first.ready,second.ready]);
});

async function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(),'apex-login-'));
  const file = join(dir,'account.db');
  const inbox = new Map();
  const users = accounts(file,(email,code)=>inbox.set(email,code));
  const server = createServer(bridge(undefined,users));
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin = 'http://127.0.0.1:'+server.address().port;
  t.after(async()=>{
    server.closeAllConnections();
    await new Promise(done=>server.close(done));
    users.close();
    unlinkSync(file);
    rmdirSync(dir);
  });
  async function call(path,cookie,body) {
    const headers = {origin};
    if (cookie) headers.cookie = cookie;
    if (body) headers['content-type'] = 'application/json';
    return fetch(origin+path,{headers,method:body?'POST':'GET',body:JSON.stringify(body)});
  }
  async function sign(email,password,create=true) {
    const response = await call('/api/auth/'+(create?'sign-up':'sign-in')+'/email',null,
      {name:'Driver',email,password});
    assert.equal(response.status,200);
    assert.equal(response.headers.get('set-cookie'),null);
    const {challenge} = await response.json();
    const verified = await call('/api/auth/'+(create?'sign-up':'sign-in')+'/email',null,
      {name:'Driver',email,password,challenge,code:inbox.get(email)});
    assert.equal(verified.status,200,await verified.text());
    return verified.headers.get('set-cookie').split(';')[0];
  }
  return {call,sign,origin,file,inbox};
}

test('account boundaries survive restart, deny foreign drivers and preserve lap history',async t=>{
  const {call,sign,file,origin} = await fixture(t);
  const password = randomUUID();
  const a = await sign('driver-a@example.org',password);
  const b = await sign('driver-b@example.org',randomUUID());
  const data = await (await call('/account',a,{action:'create',device:'PS5',name:'Home'})).json();
  const {id} = data;
  assert.ok(id);
  assert.ok(!data.pairing);
  const lap = {lap:1,ms:80000,valid:true,corners:[]};
  const record = {id:'real',source:'live',circuit:'Brazil',driver:id,laps:[lap],createdAt:new Date().toISOString()};
  assert.deepEqual(await (await call('/account',a,{action:'save',id,record})).json(),{saved:true});
  await call('/account',a,{action:'select',id});
  await call('/account',a,{action:'preferences',voice:true,intensity:1});
  assert.equal((await call('/account',b,{action:'select',id})).status,403);
  assert.equal((await call('/account',b,{action:'save',id,record})).status,403);
  assert.deepEqual((await (await call('/account',b)).json()).drivers,[]);
  const second = accounts(file);
  try {
    const restored = await second.session({headers:{cookie:a}},origin);
    const state = await second.describe(restored.user,origin);
    assert.deepEqual(state.preferences.selected,id);
    assert.equal(state.preferences.intensity,1);
    assert.equal(state.preferences.voice,1);
    assert.deepEqual((await second.action(restored.user.id,{action:'select',id})).sessions,[record]);
  } finally { second.close(); }
  const bad = await call('/api/auth/sign-in/email',null,{email:'driver-a@example.org',password:randomUUID()});
  assert.equal(bad.status,401);
  const again = await sign('driver-a@example.org',password,false);
  assert.equal((await (await call('/account',again)).json()).drivers[0].id,id);
});

test('logged out requests and foreign pairing commands fail, logout ends the receiver', {timeout:5000},async t=>{
  const {call,sign} = await fixture(t);
  assert.equal((await call('/telemetry')).status,401);
  assert.equal((await call('/pairing',null,{})).status,401);
  const a = await sign('first@example.org',randomUUID());
  const b = await sign('second@example.org',randomUUID());
  const stream = await call('/telemetry',a);
  const reader = stream.body.getReader();
  const read = async()=>new TextDecoder().decode((await reader.read()).value);
  const {channel} = JSON.parse((await read()).slice(6));
  const driver = await (await call('/account',b,{action:'create',device:'PC',name:'Home'})).json();
  const command = {channel,action:'open',driver:driver.id};
  assert.equal((await call('/pairing',b,command)).status,403);
  assert.equal((await call('/pairing',a,command)).status,403);
  const out = await call('/api/auth/sign-out',a,{});
  assert.equal(out.status,200);
  assert.match(await read(),/signedOut/);
  assert.ok((await reader.read()).done);
  assert.equal((await call('/telemetry',a)).status,401);
  assert.equal((await call('/account',a,{action:'select',id:driver.id})).status,401);
});

test('email codes are required, bounded and single use',async t=>{
  const {call,inbox}=await fixture(t);
  const body={name:'Driver',email:'driver@example.org',password:randomUUID()};
  const post=extra=>call('/api/auth/sign-up/email',null,{...body,...extra});
  for (const email of ['empty','a@localhost','@gmail.com','one@two..com','a@@b.com'])
    assert.equal((await post({email})).status,400);
  assert.equal(inbox.size,0);
  const {challenge}=await (await post()).json();
  const code=inbox.get(body.email);
  assert.match(code,/^\d{6}$/);
  assert.equal((await post()).status,429);
  assert.equal((await post({challenge,code,password:randomUUID()})).status,400);
  const success=await post({challenge,code});
  assert.ok(success.headers.get('set-cookie'));
  assert.equal((await post({challenge,code})).status,400);
  body.email='second@example.com';
  const next=await (await post()).json();
  for (let i=0;i<5;i++) assert.equal((await post({...next,code:'wrong'})).status,400);
  assert.equal((await post({...next,code:inbox.get(body.email)})).status,400);
});

test('replacement, cancellation and expiry invalidate codes',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.now()});
  const {call,inbox}=await fixture(t);
  const body={name:'Driver',email:'verify@example.com',password:randomUUID()};
  const post=extra=>call('/api/auth/sign-up/email',null,{...body,...extra});
  async function issue() {
    const response=await post();
    assert.equal(response.status,200);
    return {challenge:(await response.json()).challenge,code:inbox.get(body.email)};
  }
  const first=await issue();
  t.mock.timers.tick(61000);
  const second=await issue();
  assert.equal((await post(first)).status,400);
  await post({challenge:second.challenge,cancel:true});
  assert.equal((await post(second)).status,400);
  t.mock.timers.tick(61000);
  const third=await issue();
  t.mock.timers.tick(600001);
  assert.equal((await post(third)).status,400);
});

test('delivery errors block sessions and a pending account can retry',async t=>{
  const {call,inbox}=await fixture(t);
  const body={name:'Driver',email:'retry@example.org',password:randomUUID()};
  inbox.set=()=>{throw new Error('mail offline');};
  const failed=await call('/api/auth/sign-up/email',null,body);
  assert.equal(failed.status,503);
  assert.equal(failed.headers.get('set-cookie'),null);
  delete inbox.set;
  const path='/api/auth/sign-in/email';
  const {challenge}=await (await call(path,null,body)).json();
  const verified=await call(path,null,{...body,challenge,code:inbox.get(body.email)});
  assert.ok(verified.headers.get('set-cookie'));
});
