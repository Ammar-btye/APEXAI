import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseHTML } from 'linkedom';
import { renderSetupPanel } from '../web/setup-panel.js';

test('setup guidance only shows a test with evidence and clears on a new run or disconnect', t => {
  const html = readFileSync(new URL('../web/index.html',import.meta.url),'utf8');
  globalThis.document = parseHTML(html).document;
  t.after(()=>{ delete globalThis.document; });
  const el = id => document.getElementById('setup-'+id);
  assert.ok(el('coach').hidden && el('link').hidden);
  const suggestion = {
    setting:'On-throttle differential',current:75,suggested:70,unit:'%',
    evidence:'Zone 1 · 2 laps averaged 145 ms slower than your reference.',
    reason:'Less locking can reduce acceleration.',
    test:'Compare three valid laps under the same conditions.'
  };
  renderSetupPanel({status:'ready',message:'Try one change.',laps:3,recommendations:[suggestion],
    pattern:'Late throttle on exit', times:[{lap:1,ms:80000,deltaMs:0},{lap:2,ms:80300,deltaMs:300},{lap:3,ms:80200,deltaMs:200}]});
  assert.equal(document.getElementById('pace-pattern').textContent,'Late throttle on exit');
  assert.match(document.getElementById('lap-times').textContent,/80.300 s\+0.300 s/);
  assert.equal(el('link').getAttribute('href'),'#setup-coach');
  assert.equal(el('link').hidden,false);
  assert.equal(el('coach').hidden,false);
  assert.equal(el('experiment').hidden,false);
  assert.equal(el('current').textContent,'75%');
  assert.equal(el('suggested').textContent,'70%');
  for (const key of ['setting','evidence','reason','test']) assert.equal(el(key).textContent,suggestion[key]);
  for (const status of ['waiting','learning','stable']) {
    renderSetupPanel({status,message:'No change yet.',laps:0,recommendations:[]});
    assert.equal(el('message').textContent,'No change yet.');
    assert.ok(el('experiment').hidden);
    assert.equal(el('evidence').textContent,'');
    assert.equal(el('suggested').textContent,'');
  }
  renderSetupPanel(null);
  assert.equal(document.getElementById('lap-times').children.length,0);
  assert.ok(el('coach').hidden && el('link').hidden);
  assert.equal(el('message').textContent,'');
});
