import test from 'node:test';
import assert from 'node:assert/strict';
import { demoReports } from '../web/features-demo.js';

test('demo uses three laps to distinguish late power, braking corrections and steady driving',()=>{
  for (const [index,target] of [60,55,undefined].entries()) {
    const reports = [...demoReports(index)];
    assert.deepEqual(reports.map(r=>r.laps),[0,1,2,3]);
    assert.ok(reports.slice(0,3).every(r=>!r.recommendations.length));
    assert.equal(reports.at(-1).times.length,3);
    assert.equal(reports.at(-1).pattern,['Late throttle on exit','Steering corrections under braking','Consistent lap pace'][index]);
    assert.equal(reports.at(-1).recommendations[0]?.suggested,target);
    assert.equal(reports.at(-1).status,target?'ready':'stable');
  }
});
