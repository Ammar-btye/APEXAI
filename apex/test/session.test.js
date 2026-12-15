import test from 'node:test';
import assert from 'node:assert/strict';
import { ReplaySession, demoReference, timeAt, lengthM } from '../session.js';
import { loadSessions, saveSession, debrief, profile } from '../history.js';

test('fixture reference and interpolated time delta use distance, not sample index', () => {
  const { lap } = demoReference();
  assert.equal(timeAt(lap.samples,0),0);
  assert.equal(timeAt(lap.samples,1.75),25);
  assert.equal(timeAt(lap.samples,lengthM+1),null);
  assert.equal(Math.round(timeAt(lap.samples,lengthM)),lap.ms);
});

test('silent lap completion matches uninterrupted playback, survives reload and restart', () => {
  const reference = demoReference();
  const run = new ReplaySession(reference,'run');
  const control = new ReplaySession(reference,'run',run.record.createdAt);
  while (!control.done) control.step();
  const cache = new Map();
  const storage = { getItem: k => cache.get(k) ?? null, setItem: (k,v) => cache.set(k,v) };
  for (let i=1;i<=3;i++) {
    run.step();
    run.step();
    assert.equal(run.finishLap().sample.lap,i);
    const lap = run.record.laps.at(-1);
    assert.equal(lap.sectors.reduce((a,b)=>a+b),lap.ms);
    assert.ok(lap.calls.length && lap.trace.length);
    assert.equal(saveSession(storage,run.record),true);
    assert.equal(loadSessions(storage).length,1);
  }
  assert.equal(run.finishLap(),null);
  assert.deepEqual(run.record,control.record);
  const saved = loadSessions(storage);
  const report = debrief(saved[0]);
  assert.equal(report.valid,3);
  assert.equal(report.best,reference.lap.ms);
  assert.ok(report.recurring.some(c => c.zone === 'Zone 1'));
  assert.equal(profile(saved).valid,3);
  assert.equal(new ReplaySession(reference,'another').record.laps.length,0);
  assert.equal(loadSessions(storage)[0].laps.length,3);
});
