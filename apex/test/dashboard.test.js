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
    close() {}
  };
  const commands = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (path,opts) => {
    if (path === '/account') {
      const action = opts?.body && JSON.parse(opts.body).action;
      return {ok:true,json:async()=>action==='create' ? {id:'test',device:'PS5',name:'Ammar'} :
        action==='select' ? {sessions:[]} : {user:{id:'local',name:'Ammar'},drivers:[]}};
    }
    assert.equal(path,'/pairing');
    commands.push(JSON.parse(opts.body));
    return {ok:true};
  };
  t.after(()=>{globalThis.fetch = originalFetch;});
  t.after(()=>{delete globalThis.EventSource;});
  await (await import('../web/main.js')).ready;
  assert.ok(el('access').hidden);
  const send = data => stream.onmessage({data:JSON.stringify(data)});
  assert.equal(el('live').hidden,true);
  assert.match(el('waiting').textContent,/No connection established/);
  assert.equal(el('run'),null);
  send({addresses:['127.0.0.1'],channel:'first',owner:'local'});
  el('driver-name').value = 'Ammar';
  el('device').firstElementChild.selected = true;
  await el('driver-form').onsubmit({preventDefault(){}});
  send({addresses:['127.0.0.1'],channel:'second',owner:'local'});
  assert.equal(commands[0].action,'open');
  send({pairing:{port:38472,listening:true}});
  assert.equal(el('port').textContent,'38472');
  el('start-check').click();
  assert.equal(commands.at(-1).action,'start');
  assert.equal(el('live').hidden,true);
  const sample = {session:'test',track:16,mode:18,status:1,conditions:'Clear',setup:null,
    length:4309,lap:1,ms:0,distance:0,speedKph:130,throttle:.5,brake:.5,gear:4,valid:true};
  send({sample,sent:Date.now()});
  assert.equal(el('live').hidden,true);
  send({pairing:{port:38472,listening:true,challenge:{target:3,count:3,candidate:'127.0.0.1',seconds:20}}});
  el('confirm').click();
  assert.equal(commands.at(-1).candidate,'127.0.0.1');
  send({pairing:{port:38472,listening:true,host:'127.0.0.1'}});
  send({sample,sent:Date.now()-3000});
  assert.equal(el('live').hidden,true);
  for (let i=0;i<=8;i++) send({sample:{...sample,ms:i*50,distance:i*2},sent:Date.now()});
  assert.equal(el('live').hidden,false);
  assert.equal(el('message').textContent,'Brake and throttle overlap');
  assert.ok(el('setup-message').textContent);
  assert.equal(el('setup-coach').hidden,false);
  assert.equal(el('preview-link').hidden,true);
  assert.equal(el('flag').dataset.country,'br');
  assert.match(el('venue').textContent,/Interlagos/);
  const radio = el('radio-panel');
  radio.showModal = () => { radio.open = true; };
  radio.close = () => { radio.open = false; };
  el('engineer').click();
  assert.ok(radio.open);
  assert.equal(el('engineer-call').textContent,'Brake and throttle overlap');
  assert.equal(loadSessions(localStorage).length,0);
  assert.ok(lines>0);
  const settings = {...sample,setup:'setup-a',ms:500,distance:25};
  send({sample:{...settings,paused:true},sent:Date.now()});
  assert.equal(el('setup-status').textContent,'Waiting for setup');
  send({sample:{...settings,carSetup:{onThrottle:65,offThrottle:50}},sent:Date.now()});
  assert.equal(el('setup-status').textContent,'Collecting laps');
  assert.match(el('garage-view').textContent,/On-throttle differential65%/);
  el('garage').click();
  await new Promise(resolve=>setTimeout(resolve,2100));
  assert.equal(el('live').hidden,true);
  assert.equal(radio.open,false);
  assert.equal(el('setup-coach').hidden,true);
  assert.equal(el('preview-link').hidden,false);
  assert.equal(el('message').textContent,'');
  send({sample,sent:Date.now()});
  assert.equal(el('live').hidden,false);
  stream.onerror();
  assert.equal(el('live').hidden,true);
});
