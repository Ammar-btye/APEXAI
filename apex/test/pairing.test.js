import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { registry, Challenge } from '../pairing.js';
import { loadSessions, saveSession, profile } from '../history.js';

test('different profiles keep unique ports and remembered addresses across restarts',t=>{
  const dir = mkdtempSync(join(tmpdir(),'apex-pair-test-'));
  const file = join(dir,'pairings.json');
  t.after(()=>{unlinkSync(file); rmdirSync(dir);});
  const first = randomUUID(), second = randomUUID();
  const db = registry(file);
  const a = db.open(first), b = db.open(second);
  assert.notEqual(a.port,b.port);
  const saved = db.remember(a,'192.168.0.25');
  assert.ok(!readFileSync(file,'utf8').includes(first));
  const reloaded = registry(file);
  assert.deepEqual(reloaded.open(first),saved);
  assert.deepEqual(reloaded.open(second),b);
  reloaded.remember(saved,null);
  assert.deepEqual(registry(file).open(first),a);
  assert.notEqual(reloaded.assign(a.id).port,a.port);
});

const base = {session:'one',player:0,speedKph:0,throttle:0};
function pedals(check,host,sequence,now=0,options={}) {
  for (const brake of sequence) check.observe(host,{...base,...options,brake},now++);
}

test('pedal check rejects held inputs, rolling cars, interrupted traces and expired checks',()=>{
  for (const options of [{speedKph:1},{throttle:.7},{paused:true},{spectator:true}]) {
    const check = new Challenge(0,3);
    pedals(check,'a',[0,1,0,1,0,1,0],0,options);
    assert.equal(check.progress(10).count,0);
  }
  const check = new Challenge(0,3);
  pedals(check,'a',[1,1,0,1,1,1,0]);
  assert.equal(check.progress(10).count,1);
  pedals(check,'a',[0,1,0],20,{session:'two'});
  assert.equal(check.progress(30).count,1);
  pedals(check,'a',[0,1,0,1,0],2000,{session:'two'});
  assert.equal(check.progress(2010).count,2);
  assert.equal(check.progress(2010).candidate,null);
  pedals(check,'a',[0,1,0,1,0,1,0],59900);
  assert.equal(check.progress(59910).candidate,'a');
  assert.equal(check.progress(60000).candidate,null);
});

test('two senders cannot combine presses or win an ambiguous check by disconnecting',()=>{
  const check = new Challenge(0,3);
  pedals(check,'a',[0,1,0,1,0]);
  pedals(check,'b',[0,1,0]);
  assert.equal(check.progress(10).candidate,null);
  pedals(check,'a',[1,0],20);
  assert.equal(check.progress(30).candidate,'a');
  pedals(check,'b',[1,0,1,0],40);
  assert.ok(check.progress(50).ambiguous);
  pedals(check,'a',[0],950);
  assert.equal(check.progress(1200).candidate,null);
});

test('saved sessions and profile scores are separate even on a shared browser',()=>{
  const map = new Map();
  const storage = {getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};
  const save = driver => saveSession(storage,{driver,id:'session',source:'live',
    createdAt:new Date().toISOString(),circuit:'Melbourne',
    laps:[{lap:1,valid:true,ms:80000,corners:[]}]});
  for (const driver of ['a','b',undefined]) assert.ok(save(driver));
  assert.deepEqual(loadSessions(storage,'a').map(s=>s.driver),['a']);
  assert.deepEqual(loadSessions(storage,'b').map(s=>s.driver),['b']);
  assert.equal(loadSessions(storage).length,1);
  assert.equal(profile([...loadSessions(storage,'a'),...loadSessions(storage,'b')]).sessions,1);
});
