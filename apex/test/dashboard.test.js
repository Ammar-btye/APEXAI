import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseHTML } from 'linkedom';
import { loadSessions } from '../history.js';

test('dashboard remains gated until telemetry arrives, gives in-lap feedback and stops on loss', async t => {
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
  let stream;
  globalThis.EventSource = class {
    constructor(url) { assert.equal(url,'/telemetry'); stream = this; }
  };
  t.after(()=>{delete globalThis.EventSource;});
  await import('../web/main.js');
  const send = data => stream.onmessage({data:JSON.stringify(data)});
  assert.equal(el('live').hidden,true);
  assert.match(el('waiting').textContent,/No connection established/);
  assert.equal(el('run'),null);
  send({addresses:['127.0.0.1']});
  send({listening:20777});
  assert.equal(el('live').hidden,true);
  const sample = {session:'test',track:16,mode:18,status:1,conditions:'Clear',setup:null,
    length:4309,lap:1,ms:0,distance:0,speedKph:130,throttle:.5,brake:.5,gear:4,valid:true};
  send({sample,sent:Date.now()-3000});
  assert.equal(el('live').hidden,true);
  for (let i=0;i<=8;i++) send({sample:{...sample,ms:i*50,distance:i*2},sent:Date.now()});
  assert.equal(el('live').hidden,false);
  assert.equal(el('message').textContent,'Brake and throttle overlap');
  assert.equal(loadSessions(localStorage).length,0);
  assert.ok(lines>0);
  el('garage').click();
  await new Promise(resolve=>setTimeout(resolve,2100));
  assert.equal(el('live').hidden,true);
  assert.equal(el('message').textContent,'');
  send({sample,sent:Date.now()});
  assert.equal(el('live').hidden,false);
  stream.onerror();
  assert.equal(el('live').hidden,true);
});
