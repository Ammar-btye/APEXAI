import { accounts } from '../accounts.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createSocket } from 'node:dgram';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { Feed, bridge } from '../bridge.js';
import { LiveSession } from '../live.js';
import { simulate } from '../scenario.js';

function packet(id, frame=1) {
  const data = Buffer.alloc({1:753,2:1285,5:1133,6:1352}[id]);
  data.writeUInt16LE(2025);
  data[2]=25; data[5]=1; data[6]=id; data[27]=2;
  data.writeBigUInt64LE(123n,7);
  data.writeUInt32LE(frame,23);
  if (id===1) {
    data.writeUInt16LE(4309,33);
    data[35]=18; data[36]=16;
  } else if (id===2) {
    data.writeUInt32LE(34200,147);
    data.writeFloatLE(1934.5,163);
    data[176]=5; data[179]=1; data[187]=1;
  } else if (id===5) data[129]=23;
  else {
    data.writeUInt16LE(220,149);
    data.writeFloatLE(1,151);
    data[164]=5; data[168]=98;
  }
  return data;
}

test('live feed requires fresh session and matching player, sender, session and frame',()=>{
  const feed = new Feed('a');
  const push = (p,t=0,host='a')=>feed.accept(p,host,t);
  assert.equal(push(packet(6)),undefined);
  push(packet(1));
  push(packet(5));
  push(packet(2));
  const bad = packet(6);
  bad[27]=1;
  assert.equal(push(bad),undefined);
  bad[27]=2; bad[7]=11;
  assert.equal(push(bad),undefined);
  assert.equal(push(packet(6),0,'b'),undefined);
  assert.equal(push(packet(6,2)),undefined);
  const s = push(packet(6));
  assert.equal(s.speedKph,220);
  assert.equal(s.lap,5);
  assert.equal(s.ms,34200);
  assert.equal(s.distance,1934.5);
  assert.equal(s.status,1);
  assert.equal(s.sector,2);
  assert.equal(s.lights,98);
  assert.ok(s.setup);
  assert.equal(push(packet(2)),undefined);
  assert.equal(push(packet(2,2),300),undefined);
  assert.equal(push(packet(6,2),2200),undefined);
  for (const id of [1,2,6]) assert.equal(push(packet(id,5),6000,'b'),undefined);
  push(packet(1,6),6100);
  push(packet(2,6),6100);
  assert.equal(push(packet(6,6),6100).lap,5);
});

test('UDP loopback withholds telemetry until pedal check and source confirmation', {timeout:6000},async t=>{
  let code;
  const users = accounts(undefined,(_,value)=>{code=value;});
  t.after(()=>users.close());
  const middleware = bridge(undefined,users);
  const server = createServer((req,res)=>middleware(req,res,()=>res.end()));
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const sender = createSocket('udp4');
  const controller = new AbortController();
  t.after(()=>{
    controller.abort();
    sender.close();
    server.closeAllConnections();
    server.close();
  });
  const origin = 'http://127.0.0.1:'+server.address().port;
  const password=randomUUID();
  const register = extra=>fetch(origin+'/api/auth/sign-up/email',{method:'POST',
    headers:{origin,'content-type':'application/json'},
    body:JSON.stringify({email:'driver@example.com',name:'Driver',password,...extra})});
  const {challenge} = await (await register({})).json();
  const signup = await register({challenge,code});
  const cookie = signup.headers.get('set-cookie').split(';')[0];
  const result = await fetch(origin+'/account',{method:'POST',headers:{origin,cookie,'content-type':'application/json'},
    body:JSON.stringify({action:'create',device:'PS5',name:'Driver'})});
  const driver = await result.json();
  const response = await fetch(origin+'/telemetry',{headers:{cookie},signal:controller.signal});
  let channel,started=false,confirmed=false,checking=false;
  async function command(action,fields={},expected=204) {
    const result = await fetch(origin+'/pairing',{method:'POST',
      headers:{origin,cookie,'Content-Type':'application/json'},
      body:JSON.stringify({channel,action,...fields})});
    assert.equal(result.status,expected);
  }
  let pending = '';
  for await (const chunk of response.body) {
    pending += Buffer.from(chunk).toString();
    const lines = pending.split('\n\n');
    pending = lines.pop();
    for (const line of lines) {
      const event = JSON.parse(line.slice(6));
      if (event.channel) {
        channel = event.channel;
        await command('open',{driver:driver.id});
      }
      const p = event.pairing;
      if (p?.listening && !started) {
        started = true;
        await command('start');
        await command('confirm',{candidate:'127.0.0.1'},409);
      }
      if (p?.challenge && !checking) {
        checking = true;
        sender.send(packet(1),p.port,'127.0.0.1');
        for (let frame=0;frame<=2*p.challenge.target;frame++) {
          const controls = packet(6,frame);
          controls.writeUInt16LE(0,149);
          controls.writeFloatLE(0,151);
          controls.writeFloatLE(frame%2,159);
          sender.send(packet(2,frame),p.port,'127.0.0.1');
          sender.send(controls,p.port,'127.0.0.1');
        }
      }
      if (p?.challenge?.candidate && !confirmed) {
        assert.equal(p.challenge.candidate,'127.0.0.1');
        await command('confirm',{candidate:'127.0.0.2'},409);
        await command('confirm',{candidate:p.challenge.candidate,remember:true});
        confirmed=true;
      }
      if (p?.host) for (const id of [1,2,6]) sender.send(packet(id,30),p.port,'127.0.0.1');
      if (event.sample) {
        assert.ok(confirmed);
        assert.equal(event.sample.lap,5);
        assert.equal(event.sample.speedKph,220);
        return;
      }
    }
  }
  assert.fail('No telemetry event');
});

const context = {track:16,mode:18,length:4309,setup:'test',conditions:'Clear',status:1};
test('live coaching starts before lap one ends and only learns markers from valid player data',()=>{
  const run = new LiveSession(context);
  const trace = [...simulate({})].map(s=>({...s,...context}));
  for (const s of trace.slice(0,10)) run.ingest({...s,lights:100,gear:5});
  assert.equal(run.calls[0].text,'Shift up');
  assert.equal(run.record.laps.length,0);
  assert.equal(run.best,undefined);
  for (const s of trace.slice(10)) run.ingest(s);
  assert.ok(run.calls.some(c => c.text.startsWith('Minimum ')));
  const next = run.ingest({...trace[0],lap:2,lastMs:trace.at(-1).ms+50});
  assert.equal(next.completed,true);
  assert.equal(run.best.zones.length,5);
  assert.ok(next.events[0].text.includes('Brake'));
  assert.equal(run.record.laps[0].trace[0][0],0);
});

test('incomplete or invalid traces cannot produce targets, garage and pause silence the engineer',()=>{
  for (const start of [0,100]) {
    const run = new LiveSession(context);
    const trace = [...simulate({})].map(s=>({...s,...context}));
    for (const s of trace.slice(start)) run.ingest({...s,valid:start!==0});
    run.ingest({...trace[0],lap:2,lastMs:trace.at(-1).ms+50});
    assert.equal(run.best,undefined);
    assert.equal(run.record.laps.length,start===0?1:0);
    for (const flag of [{paused:true},{status:0},{spectator:true},{mode:15}]) {
      const result = run.ingest({...trace[2],...flag});
      assert.ok(result.inactive);
      assert.deepEqual(result.events,[]);
    }
  }
});
