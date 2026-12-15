import test from 'node:test';
import assert from 'node:assert/strict';
import { Engineer } from '../engine.js';
import { simulate, scenarios, zones } from '../scenario.js';
import { Voice } from '../voice.js';

test('three laps detect scripted deviations and avoid talking over next approach', () => {
  const e = new Engineer(zones);
  const events = [];
  for (const [i, changes] of scenarios.entries()) {
    for (const sample of simulate(changes,i+1)) events.push(...e.ingest(sample));
    e.finish(e.previous.ms+50);
  }
  const errors = e.laps.map(l => l.corners.flatMap(c => c.errors));
  assert.deepEqual(errors, [
    ['Braking early','Wrong gear','Throttle early','Missed apex','Braking late'],
    ['Braking early','Throttle late'], [],
  ]);
  assert.deepEqual(e.report().recurring,[['Zone 1 · Braking early',2]]);
  assert.equal(events.filter(e=>e.priority===2).length,15);
  assert.equal(events.filter(e=>e.priority===3).length,1);
  assert.ok(!events.some(e=>e.text==='Missed apex'));
  assert.equal(e.report().best,e.laps[2].ms);
});

test('reject malformed data, ignore reordered samples and exclude invalid lap', () => {
  const e = new Engineer(zones);
  const [a,b] = simulate({});
  assert.throws(()=>e.ingest({...a, brake: NaN}),TypeError);
  e.ingest({...b,valid:false});
  e.ingest(a);
  assert.equal(e.previous.ms,b.ms);
  e.finish(100);
  assert.equal(e.report().best,null);
  assert.throws(()=>e.finish(100));
});

test('speech preemption, expiry budget, mute and essential mode', () => {
  const spoken = [];
  const v = new Voice({speak: l=>spoken.push(l.text),cancel(){}}, text=>({text}));
  const play = (priority, seconds=3) => v.play({priority,text:String(priority),seconds});
  play(1); play(3); play(2); v.stop();
  play(3,.1);
  v.level=1; play(1); play(2); v.stop();
  v.level=0; play(3);
  assert.deepEqual(spoken,['1','3','2']);
});

import { replay } from '../replay.js';

test('a serialized lap reproduces the same report and calls', () => {
  const e = new Engineer(zones);
  const other = new Engineer(zones);
  const samples = [...simulate(scenarios[0])];
  const events = samples.flatMap(s => e.ingest(s));
  const ms = samples.at(-1).ms + 50;
  e.finish(ms);
  const recording = [...samples,{type:'finish',lap:1,ms}].map(s=>JSON.stringify(s)).join('\n');
  assert.deepEqual(replay(recording,other),events);
  assert.deepEqual(other.laps,e.laps);
  assert.throws(()=>replay(JSON.stringify(samples[0]),new Engineer(zones)),/Incomplete/);
});
