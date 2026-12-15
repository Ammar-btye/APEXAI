import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseHTML } from 'linkedom';
import { loadSessions } from '../history.js';

test('dashboard runs, pauses for garage, switches charts and recalls saved sessions', async t => {
  const html = readFileSync(new URL('../web/index.html',import.meta.url),'utf8');
  const { document } = parseHTML(html);
  const el = id => document.getElementById(id);
  const cache = new Map();
  const localStorage = {getItem:k=>cache.get(k), setItem:(k,v)=>cache.set(k,v)};
  globalThis.window = {localStorage};
  globalThis.document = document;
  t.after(() => {
    delete globalThis.window;
    delete globalThis.document;
  });
  // LinkeDOM does not implement canvas drawing, scroll or native select defaults.
  const canvas = document.querySelector('canvas');
  const noop = () => {};
  let lines = 0;
  canvas.getContext = () => ({
    clearRect:noop, fillText:noop, fillRect:noop, beginPath:noop, stroke:noop,
    lineTo(x,y) { assert.ok(Number.isFinite(x+y)); lines++; },
  });
  el('debrief').scrollIntoView = noop;
  el('sessions').selectedIndex = 0;
  el('channel').firstElementChild.selected = true;
  await import('../web/main.js');
  el('run').click();
  assert.equal(el('run').textContent,'Pause');
  el('garage').click();
  assert.equal(el('run').textContent,'Resume');
  for (let i=0;i<3;i++) el('finish-lap').click();
  assert.equal(el('finish-lap').disabled,true);
  assert.equal(loadSessions(localStorage)[0].laps.length,3);
  assert.match(el('garage-view').textContent,/Braking early/);
  assert.match(el('profile').textContent,/3 valid laps/);
  for (const option of el('channel').options) {
    option.selected = true;
    lines = 0;
    el('channel').onchange();
    assert.ok(lines>2000);
  }
  el('run').click();
  el('run').click();
  assert.equal(el('sessions').options.length,2);
  el('sessions').selectedIndex = 1;
  el('sessions').onchange();
  assert.equal(el('garage-view').querySelectorAll('details').length,3);
  el('garage').click();
  assert.equal(el('garage-view').querySelectorAll('details').length,0);
});
