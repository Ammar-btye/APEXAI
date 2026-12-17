import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseHTML } from 'linkedom';
import { displayTrack, showPosition } from '../web/track.js';

test('player marker and lap clock follow each game sample, including timing-line crossings', async t => {
  const html = readFileSync(new URL('../web/index.html',import.meta.url),'utf8');
  globalThis.document = parseHTML(html).document;
  t.after(()=>{ delete globalThis.document; });
  const el = id => document.getElementById(id);
  const saved = new Map([['demoCarColor','Green']]);
  globalThis.window = {localStorage:{getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)}};
  t.after(()=>{ delete globalThis.window; });
  await import('../web/car-color.js');
  displayTrack(16,4300);
  // LinkeDOM lacks SVG geometry. Use a known path length distinct from lap metres.
  el('course').getTotalLength = () => 860;
  el('course').getPointAtLength = x => ({x,y:2*x});
  const sample = {status:1,lap:2,sector:3,ms:62004,length:4300,distance:3225};
  showPosition(sample);
  assert.equal(el('map-time').textContent,'1:02.004');
  assert.equal(el('map-lap').textContent,'Lap 2 · S3 · 3225 m');
  assert.equal(el('position').getAttribute('cx'),'645');
  assert.equal(el('position').getAttribute('cy'),'1290');
  assert.equal(el('car-key').hidden,false);
  const choices = el('car-key').querySelectorAll('input');
  assert.equal(choices.length,8);
  assert.equal(el('color-name').textContent,'Green');
  el('car-key').open = true;
  choices[2].onchange();
  assert.equal(saved.get('apexCarColor'),'Violet');
  assert.equal(document.querySelector('.track-map').style.getPropertyValue('--player-color'),'#9245ff');
  for (const [distance,x] of [[-5,859],[4300,0],[4305,1],[10,2]]) {
    showPosition({...sample,distance});
    assert.equal(el('position').hasAttribute('hidden'),false);
    assert.equal(Number(el('position').getAttribute('cx')),x);
  }
  for (const inactive of [{pit:true},{status:0},{spectator:true},{distance:5000}]) {
    showPosition({...sample,...inactive});
    assert.equal(el('position').hasAttribute('hidden'),true);
    assert.equal(el('car-key').hidden,true);
    assert.equal(el('car-key').open,false);
  }
  displayTrack(999);
  showPosition({...sample,ms:100});
  assert.equal(el('position'),null);
  assert.equal(el('map-time').textContent,'0:00.100');
});
