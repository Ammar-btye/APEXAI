import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseHTML } from 'linkedom';
import { renderFeatures } from '../web/features-render.js';

const el = id => document.getElementById(id);
const rows = () => [...el('settings-body').querySelectorAll('tr')];
const active = {
  driver:'Driver <img src=x>',circuit:'Monaco',mode:'Time Trial',conditions:'Clear',lap:4,
  carSetup:{frontWing:0,rearWing:22,onThrottle:65,offThrottle:50,brakePressure:100,brakeBias:55,engineBraking:60},
  report:{status:'ready',message:'Try one change.',laps:3,recommendations:[{
    setting:'On-throttle differential',current:65,suggested:60,unit:'%',
    evidence:'Zone 1 · 230 ms lost.',reason:'Trade-off',test:'Compare three valid laps.'
  }]}
};
function load(t) {
  const html = readFileSync(new URL('../web/features.html',import.meta.url),'utf8');
  globalThis.document = parseHTML(html).document;
  t.after(()=>{ delete globalThis.document; });
}

test('Features keeps live setup, recommendation and measured evidence in sync',t=>{
  load(t);
  renderFeatures(null);
  assert.equal(el('waiting').hidden,false);
  assert.equal(el('features-live').hidden,true);
  renderFeatures(active);
  assert.equal(el('waiting').hidden,true);
  assert.equal(el('features-live').hidden,false);
  assert.equal(el('connection').textContent,'Live');
  assert.equal(el('driver').textContent,active.driver);
  assert.equal(el('driver').querySelector('img'),null);
  assert.equal(el('lap').textContent,'Lap 4');
  assert.equal(el('lap-progress').value,3);
  assert.equal(el('setup-experiment').hidden,false);
  assert.equal(el('setup-evidence').textContent,active.report.recommendations[0].evidence);
  assert.equal(el('setup-current').textContent,'65%');
  assert.equal(el('setup-suggested').textContent,'60%');
  assert.deepEqual(rows().map(r=>r.querySelector('.current').textContent),
    ['0','22','65%','50%','100%','55%','60%']);
  assert.deepEqual(rows().filter(r=>r.classList.contains('changed')).map(r=>r.dataset.setting),['onThrottle']);
  assert.equal(rows()[2].querySelector('.suggested').textContent,'60%');

  renderFeatures({...active,paused:true,report:{status:'learning',message:'One more lap.',laps:2}});
  assert.equal(el('connection').textContent,'Paused');
  assert.equal(el('lap-count').textContent,'2 / 3');
  assert.equal(el('setup-message').textContent,'One more lap.');
  assert.ok(el('setup-experiment').hidden);
  assert.equal(el('setup-evidence').textContent,'');
  assert.equal(el('settings-body').querySelector('.changed'),null);
});

test('Features clears stale suggestions and previous driver data',t=>{
  load(t);
  for (const update of [{carSetup:{onThrottle:60}},{carSetup:null},{report:null},null]) {
    renderFeatures(active);
    renderFeatures(update && {...active,...update});
    assert.ok(el('setup-experiment').hidden);
    assert.equal(el('setup-suggested').textContent,'');
    assert.ok(rows().every(row=>row.querySelector('.suggested').textContent==='—'));
  }
  assert.equal(el('features-live').hidden,true);
  assert.equal(el('driver').textContent,'—');
  assert.ok(rows().every(row=>row.querySelector('.current').textContent==='—'));
});
