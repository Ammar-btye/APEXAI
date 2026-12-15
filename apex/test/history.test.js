import assert from 'node:assert/strict';
import test from 'node:test';
import { debrief, loadSessions, profile, saveSession } from '../history.js';

function session(n = 1) {
  return {
    id: String(n), circuit: 'Interlagos', source: 'synthetic',
    createdAt: new Date(1000 * n).toISOString(),
    laps: [{
      lap: 1, ms: 80100, valid: true, sectors: [28000, 27000, 25100],
      calls: [{text: 'Brake', priority: 3, ms: 2500}], inputs: [[0, 150, 0, 1]],
      corners: [
        {zone: 'A', sampled: true, errors: ['Braking early'], deltaMs: 210, followed: false},
        {zone: 'B', sampled: false, errors: []},
      ],
    }],
  };
}

function memory() {
  const data = new Map();
  return { getItem: k => data.get(k), setItem: (k, v) => data.set(k, v) };
}

test('history snapshots telemetry and updates laps in place, capped at eight newest sessions', () => {
  const storage = memory();
  for (let i = 1; i <= 9; i++) assert.ok(saveSession(storage, session(i)));
  const update = session(3);
  update.laps.push({...update.laps[0], lap: 2});
  assert.ok(saveSession(storage, update));
  update.laps[0].ms = 123;
  const list = loadSessions(storage);
  assert.deepEqual(list.map(s => s.id), ['9','8','7','6','5','4','3','2']);
  assert.equal(list[6].laps.length, 2);
  assert.deepEqual(list[6].laps[0], session().laps[0]);
  assert.equal(saveSession(storage, session(1)), false);
});

test('unavailable, malformed or full storage never overwrites existing history', () => {
  assert.deepEqual(loadSessions(null), []);
  assert.equal(saveSession(null, session()), false);
  for (const raw of ['{', '{}', '[null]', '[{"laps":[{}]}]']) {
    let writes = 0;
    const storage = {getItem: () => raw, setItem: () => writes++};
    assert.deepEqual(loadSessions(storage), []);
    assert.equal(saveSession(storage, session()), false);
    assert.equal(writes, 0);
  }
  const storage = memory();
  assert.ok(saveSession(storage, session()));
  storage.setItem = () => { throw new Error('Quota exceeded'); };
  assert.equal(saveSession(storage, session(2)), false);
  assert.deepEqual(loadSessions(storage), [session()]);
});

test('profile scores only sampled corners from valid laps of the same source and circuit', () => {
  const s = session();
  s.laps.push({...s.laps[0], lap: 2, valid: false});
  const p = profile([
    s, session(2), {...session(3), source: 'live'}, {...session(4), circuit: 'Monza'},
    {...session(5), conditions: 'wet'}, {...session(6), setup: 'qualifying'},
  ]);
  assert.equal(p.sessions, 2);
  assert.equal(p.valid, 2);
  assert.deepEqual(p.metrics.map(m => [m.matched, m.total]), [[0,2],[2,2],[2,2],[2,2]]);
  assert.deepEqual(p.recurring, [{zone:'A', error:'Braking early', count:2}]);
  assert.ok(profile([]).metrics.every(m => m.total === 0));
});

test('garage calculates valid-only timings, signed corner deltas and compliance', () => {
  const s = session();
  const first = s.laps[0];
  assert.equal(debrief(s).consistency, null);
  s.laps.push({...first, lap: 2, valid: false, ms: 50000, sectors: [10000, 20000, 20000]});
  s.laps.push({
    lap: 3, ms: 79900, valid: true, sectors: [28100, 26800, 25000],
    corners: [{zone: 'A', sampled: true, errors: [], deltaMs: -10, followed: true, improvementMs: 220}],
  });
  const r = debrief(s);
  assert.deepEqual([r.total,r.valid,r.invalid], [3,2,1]);
  assert.deepEqual([r.best,r.average,r.consistency], [79900,80000,100]);
  assert.deepEqual(r.sectorBests, [28000,26800,25000]);
  assert.deepEqual(r.recurring, []);
  assert.deepEqual(r.corners[0], {
    zone: 'A', sampled: 2, clean: 1, errors: ['Braking early'],
    deltaMs: 100, improvementMs: 220, advised: 2, followed: 1,
  });
  assert.equal(r.corners[1].deltaMs, null);
  assert.match(r.goals[0], /Repeat/);
});

test('garage avoids conflicting advice and never substitutes zero for missing evidence', () => {
  const s = session();
  s.laps.push({...s.laps[0], lap: 2, corners: [
    {zone:'A', sampled:true, errors:['Braking late']},
  ]});
  assert.deepEqual(debrief(s).goals, ['A · Practice consistent braking timing']);
  for (const lap of s.laps) lap.valid = false;
  const r = debrief(s);
  assert.deepEqual([r.best,r.average,r.consistency], [null,null,null]);
  assert.deepEqual(r.sectorBests, []);
  assert.deepEqual(r.goals, []);
});
