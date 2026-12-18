import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveSession } from '../live.js';
import { simulate } from '../scenario.js';
import { setupCoach } from '../setup-coach.js';

const carSetup = {frontWing:25,rearWing:22,onThrottle:65,offThrottle:50,
  brakePressure:100,brakeBias:55,engineBraking:50};
const context = {track:16,mode:18,length:4309,setup:'baseline',carSetup,conditions:'Clear',status:1};
const slower = {'Zone 1':{power:22,penalty:10}};

function drive(changes, gapLap) {
  const run = new LiveSession(context);
  const reports = [];
  let lastMs;
  for (let lap=1; lap<=changes.length; lap++) {
    for (const s of simulate(changes[lap-1],lap)) {
      if (lap===gapLap && s.ms>40000 && s.ms<40500) continue;
      const {completed} = run.ingest({...context,...s,lastMs,steering:0});
      if (completed) reports.push(setupCoach(run.record,context.carSetup));
      lastMs = s.ms+50;
    }
  }
  run.setupReport = reports.at(-1);
  return {run,reports};
}

test('setup recommendations follow completed laps, the recorded reference and measured losses',()=>{
  const {run,reports} = drive([{},slower,slower,{}]);
  const [base,first,second] = run.record.laps;
  assert.equal(base.referenceMs,null);
  assert.equal(first.referenceMs,base.ms);
  assert.equal(second.referenceMs,base.ms);
  assert.ok(first.corners[0].brakeAt < first.corners[0].apex);
  assert.deepEqual(reports.slice(0,2).map(r=>r.recommendations.length),[0,0]);
  const item = run.setupReport.recommendations[0];
  assert.equal(item.current,65);
  assert.equal(item.suggested,60);
  assert.match(item.evidence,/Zone 1.*347 ms/);
});

test('a telemetry gap outside the affected corner still excludes the entire comparison lap',()=>{
  const {run} = drive([{},slower,slower,{}],2);
  assert.equal(run.record.laps[1].gap,true);
  assert.deepEqual(run.setupReport.recommendations,[]);
});
