import test from 'node:test';
import assert from 'node:assert/strict';
import { setupCoach } from '../setup-coach.js';

function fixture() {
  const common = {setup:'a',conditions:'Clear'};
  const carSetup = {onThrottle:75,offThrottle:50};
  const referenceMs = 80000;
  const laps = [1,2,3].map(lap=>({
    ...common,lap,valid:true,gap:false,ms:referenceMs+100*(lap-1),
    referenceMs:lap===1 ? null : referenceMs,
    corners:lap===1 ? [] : [{zone:'Zone 1',sampled:true,deltaMs:100+10*lap,throttleDeltaM:12+lap,
      brakeAt:120,apex:150}]
  }));
  return {...common,referenceMs,carSetup,laps};
}

test('one conservative trial targets the largest repeated loss, using the actual setting',()=>{
  const run = fixture();
  for (const lap of run.laps.slice(1))
    lap.corners.push({...lap.corners[0],zone:'Zone 2',deltaMs:300});
  const report = setupCoach(run);
  assert.equal(report.status,'ready');
  assert.equal(report.recommendations.length,1);
  const [r] = report.recommendations;
  assert.equal(r.current,75);
  assert.equal(r.suggested,70);
  assert.match(r.evidence,/Zone 2.*300 ms.*15 m/);
  assert.equal(run.carSetup.onThrottle,75);
  assert.equal(setupCoach(run,null).status,'waiting');
  assert.equal(setupCoach(run,{onThrottle:10}).status,'stable');
  for (const onThrottle of [0,11,101,NaN]) assert.equal(setupCoach(run,{onThrottle}).status,'waiting');
});

test('incomplete comparisons, invalid laps and different baselines cannot drive an experiment',()=>{
  for (const bad of [{setup:'b'},{conditions:'Rain'},{valid:false},{gap:true},{gap:undefined},{referenceMs:81000}]) {
    const run = fixture();
    Object.assign(run.laps[1],bad);
    assert.equal(setupCoach(run).status,'learning');
  }
  const run = fixture();
  run.referenceMs = run.laps[2].ms = 79000;
  assert.equal(setupCoach(run).laps,1);
  run.laps = [];
  assert.equal(setupCoach(run).laps,0);
});

test('only recent, sampled, like-for-like zone losses count',()=>{
  for (const change of [{sampled:false},{zone:'Zone 2'},{deltaMs:99},{deltaMs:null},
      {throttleDeltaM:10},{throttleDeltaM:-30}]) {
    const run = fixture();
    const lap = structuredClone(run.laps.at(-1));
    lap.lap++;
    Object.assign(lap.corners[0],change);
    run.laps.push(lap);
    assert.equal(setupCoach(run).status,'stable');
  }
});

test('braking trial requires more steering reversals than the reference, without gaps or noise',()=>{
  const run = fixture();
  function trace(turns) {
    return turns.map((steer,i)=>[i*50,12000+i*300,160-i*4,.7,0,4,steer]);
  }
  const smooth = trace([0,.1,.2,.3,.4,.5]);
  const corrections = trace([0,.2,-.2,.3,.4,.5]);
  run.laps[0].trace=smooth;
  for (const lap of run.laps.slice(1)) {
    lap.trace=corrections;
    lap.corners[0].throttleDeltaM=0;
  }
  const [r] = setupCoach(run).recommendations;
  assert.equal(r.setting,'Off-throttle differential');
  assert.equal(r.suggested,55);
  assert.equal(setupCoach(run,{offThrottle:100}).status,'stable');
  run.laps[0].trace=corrections;
  assert.equal(setupCoach(run).status,'stable');
  run.laps[0].trace=smooth;
  run.laps[1].trace=trace([0,.1,-.1,.3,.4,.5]);
  assert.equal(setupCoach(run).status,'stable');
  run.laps[1].trace=structuredClone(corrections);
  run.laps[1].trace[5][0]+=200;
  assert.equal(setupCoach(run).status,'stable');
});

test('lap pace gates the recommendation even with identical corner evidence',()=>{
  const run = fixture();
  run.laps[1].ms = 80099;
  assert.equal(setupCoach(run).pattern,'Mixed lap pace');
  assert.equal(setupCoach(run).recommendations.length,0);
  run.laps[2].ms = 80020;
  assert.equal(setupCoach(run).pattern,'Consistent lap pace');
  run.laps[1].ms = run.laps[2].ms = 80100;
  assert.equal(setupCoach(run).pattern,'Late throttle on exit');
  run.laps[1].corners = [];
  assert.equal(setupCoach(run).recommendations.length,0);
});
