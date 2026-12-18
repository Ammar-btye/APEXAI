import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseHTML } from 'linkedom';
import { tracks, displayTrack } from '../web/track.js';

test('online preview works without a receiver, shows all layouts and opens the engineer', async t => {
  const html = readFileSync(new URL('../web/online.html',import.meta.url),'utf8');
  const { document } = parseHTML(html);
  globalThis.document = document;
  t.after(()=>{ delete globalThis.document; });
  const el = id => document.getElementById(id);
  await import('../web/preview.js');
  assert.equal(el('waiting'),null);
  assert.equal(el('country').textContent,'Australia');
  assert.equal(el('venue').textContent,'Albert Park Circuit');
  assert.equal(el('flag').dataset.country,'au');
  assert.equal(document.querySelectorAll('.lap-values dd').length,3);
  const panel = el('radio-panel');
  panel.showModal = () => { panel.open = true; };
  el('engineer').click();
  assert.ok(panel.open);
  assert.match(el('engineer-detail').textContent,/layout/);
  const select = el('track-select');
  assert.equal(select.options.length,27);
  const paths = new Set();
  for (const option of select.options) {
    option.selected = true;
    select.onchange();
    const track = tracks.get(Number(option.value));
    assert.equal(el('venue').textContent,track.name);
    assert.equal(el('engineer-call').textContent,track.name);
    const [, , width, height] = el('outline').getAttribute('viewBox').split(' ').map(Number);
    assert.ok(width >= height,track.name+' fits a wide map');
    assert.ok(el('outline').querySelector('.circuit-layer').contains(el('position')));
    const path = el('course').getAttribute('d');
    assert.match(path,/^M.*Q.*Z$/);
    assert.doesNotMatch(path,/NaN|undefined/);
    paths.add(path);
  }
  assert.equal(paths.size,27);
  Object.defineProperties(el('outline'),{clientHeight:{value:500},clientWidth:{value:320}});
  displayTrack(29);
  const [, , width, height] = el('outline').getAttribute('viewBox').split(' ').map(Number);
  assert.ok(height > width,'Jeddah stays vertical in a portrait map');
  displayTrack(999);
  assert.equal(el('course'),null);
  assert.match(el('track-detail').textContent,/unavailable/);
});
