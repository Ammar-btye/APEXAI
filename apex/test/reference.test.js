import test from 'node:test';
import assert from 'node:assert/strict';
import { Engineer } from '../engine.js';
import { selectReference } from '../reference.js';
import { simulate, scenarios, zones } from '../scenario.js';

function lap(mods = {}) {
  const samples = [...simulate(mods)];
  return {
    source: 'synthetic', circuit: 'interlagos', setup: 'default', conditions: 'dry',
    valid: true, ms: samples.at(-1).ms + 50, samples,
  };
}

const baseline = lap(scenarios[0]);
const target = lap();

function run(engine, mods, number) {
  const events = [...simulate(mods, number)].flatMap(sample => engine.ingest(sample));
  const result = engine.finish(engine.previous.ms + 50);
  return { events, result };
}

test('selects the fastest valid comparable lap with complete corner windows', () => {
  const slower = lap(scenarios[1]);
  const picked = selectReference(zones, baseline, [slower, target]);
  assert.equal(picked.lap, target);
  for (const key of ['source', 'setup', 'circuit', 'conditions']) {
    assert.equal(selectReference(zones, baseline, [{...target, [key]:'other'}]), null);
    assert.equal(selectReference(zones, {...baseline,[key]:''}, [{...target, [key]:''}]), null);
  }
  const samples = target.samples;
  const broken = [
    {...target, valid:false}, {...target, ms:baseline.ms}, {...target, ms:baseline.ms + 1},
    {...target, samples:samples.slice(0, -500)},
    {...target, samples:samples.slice(0, -10)},
    {...target, samples:samples.slice(10)},
    {...target, samples:samples.filter(s => s.distance < 300 || s.distance > 350)},
    {...target, samples:samples.map((s,i) => i === 3 ? {...s,valid:false} : s)},
    {...target, samples:[...samples, samples[0]]},
    {...target, samples:[...samples, null]},
  ];
  assert.equal(selectReference(zones, baseline, broken), null);
  assert.equal(selectReference(zones, baseline, [...broken,slower]).lap, slower);
});

test('extracts brake, throttle, gear and line from samples, without mutating defaults', () => {
  const mods = { 'Zone 1': { brake: 18, power: 16, gear: -1, line: 3 } };
  const ref = selectReference(zones, baseline, [lap(mods)]);
  const first = ref.zones[0];
  assert.ok(first.brakeAt - zones[0].brakeAt >= 18);
  assert.ok(first.powerAt - zones[0].powerAt >= 16);
  assert.equal(first.gear, 2);
  assert.ok(first.offset > 2.9);
  const engine = new Engineer(ref.zones);
  const { result, events } = run(engine, mods, 1);
  assert.ok(events[0].text.includes(String(Math.round(first.brakeAt))));
  assert.deepEqual(result.corners[0].errors, []);
  assert.equal(result.corners[0].deltaMs, 0);
  const other = run(engine, {}, 2).result.corners[0];
  assert.deepEqual(other.errors, ['Braking early','Throttle early','Wrong gear','Missed apex']);
});

test('focused cues give way to another issue after failure and track matching separately from time', () => {
  const engine = new Engineer(selectReference(zones,baseline,[target]).zones);
  const mistakes = { 'Zone 1': {brake:-18, gear:1, penalty:8} };
  const a = run(engine, mistakes, 1).result.corners[0];
  assert.ok(a.deltaMs > 0);
  assert.equal(a.followed, null);
  const b = run(engine, mistakes, 2).result.corners[0];
  assert.equal(b.focus, 'Braking early');
  assert.equal(b.followed, false);
  const c = run(engine, {}, 3).result.corners[0];
  assert.equal(c.focus, 'Wrong gear');
  assert.equal(c.followed, true);
  assert.ok(c.improvementMs > 0);
  run(engine, mistakes, 4);
  assert.equal(run(engine, mistakes, 5).result.corners[0].focus, 'Wrong gear');
});

test('a sampling gap leaves the corner ungraded and suppresses corrective speech', () => {
  const engine = new Engineer(zones);
  const events = baseline.samples.filter(s => s.distance < 200 || s.distance > 240)
    .flatMap(s => engine.ingest(s));
  const first = engine.finish(baseline.ms).corners[0];
  assert.equal(first.sampled, false);
  assert.equal(first.brakeDeltaM, null);
  assert.equal(first.durationMs, null);
  assert.deepEqual(first.errors, []);
  assert.equal(events.filter(e=>e.priority===3).length,1); // only Zone 5
});

test('meeting a target without a time change retires the cue and preserves unknown inputs', () => {
  const engine = new Engineer(zones);
  const wrongGear = { 'Zone 1': {gear:1} };
  run(engine, wrongGear, 1);
  const match = run(engine, {}, 2).result.corners[0];
  assert.equal(match.followed, true);
  assert.equal(match.improvementMs, 0);
  run(engine, wrongGear, 3);
  assert.equal(run(engine, wrongGear, 4).result.corners[0].focus, null);
  for (const s of simulate({}, 5)) engine.ingest({...s, throttle:0, brake:0});
  const c = engine.finish(engine.previous.ms + 50).corners[0];
  assert.deepEqual(c.errors, ['No Braking detected', 'No Throttle detected']);
  assert.equal(c.brakeDeltaM, null);
  assert.equal(c.throttleDeltaM, null);
});
