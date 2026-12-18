import test from 'node:test';
import assert from 'node:assert/strict';
import { classify, reading, observations } from '../radio.js';
import { selectObservation } from '../analyst.js';
import { Voice } from '../voice.js';
import { parseHTML } from 'linkedom';
import { setupRadio } from '../web/radio.js';

test('quick questions use current telemetry, unknown inputs do not fabricate readings',()=>{
  for (const [text,intent] of Object.entries({
    'How fast am I going?':'speed','What gear am I in?':'gear','what lap am I on':'lap',
    'my best lap time':'best','last lap time':'last','radio check':'check',
    'what setup changes should I try':'setup','setup advice':'setup','any setup recommendations':'setup',
    'where did I lose time':'analysis','where did I brake late':'analysis','tyre pressure':'unknown'
  })) assert.equal(classify(text),intent,text);
  assert.equal(reading('gear',{gear:0}),'Neutral.');
  assert.equal(reading('gear',{gear:-1}),'Reverse.');
  assert.equal(reading('speed',{speedKph:175}),'175 kilometres per hour.');
});

const lap = {valid:true,lap:3,corners:[
  {zone:'Zone 1',sampled:true,deltaMs:-10,errors:[]},
  {zone:'Zone 2',sampled:true,deltaMs:125,errors:['Braking late']},
  {zone:'Zone 3',sampled:false,deltaMs:555,errors:[]}
]};
test('analyst can only select a measured observation',async()=>{
  const options = observations(lap);
  assert.equal(options.length,2);
  assert.match(options[0],/Zone 2.*125 milliseconds slower.*Braking late/);
  assert.deepEqual(observations({...lap,valid:false}),[]);
  const signal = new AbortController().signal;
  for (const index of [1,-1,2,'invented']) {
    const result = await selectObservation({question:'review my lap',options},signal,
      async()=>({ok:true,json:async()=>({message:{content:JSON.stringify({index})}})}));
    assert.equal(result,index===1?1:null);
  }
});

test('radio rejects stale data, handles missing Ollama and cancels a pending review',async t=>{
  const {document} = parseHTML('<dialog><div class="drawer-head"></div></dialog>');
  const oldFetch = globalThis.fetch;
  let rec;
  globalThis.document = document;
  globalThis.window = {SpeechRecognition:class {
    get processLocally(){return this.local;}
    set processLocally(value){this.local=value;}
    start(){rec=this;}
    abort(){}
  }};
  t.after(()=>{globalThis.fetch=oldFetch;delete globalThis.document;delete globalThis.window;});
  const s = {gear:6,mode:18,status:1,lap:4,distance:400};
  const state = {s,run:{record:{laps:[lap]}}};
  const radio = setupRadio(document.querySelector('dialog'),()=>state,{level:0,stop(){}});
  const find = sel=>document.querySelector(sel);
  function ask(q) {
    find('input').value=q;
    return find('form').onsubmit({preventDefault(){}});
  }
  find('.talk').click();
  assert.equal(rec.processLocally,true);
  rec.onresult({resultIndex:0,results:[{0:{transcript:'Gear'},isFinal:true}]});
  assert.equal(find('.reply').textContent,'Gear 6.');
  state.run.setupReport = {message:'Collecting laps.',recommendations:[]};
  await ask('setup advice');
  assert.equal(find('.reply').textContent,'Collecting laps.');
  state.run.setupReport.recommendations.push({setting:'On-throttle differential',current:65,suggested:60,
    unit:'%',evidence:'Repeated loss on exit.'});
  await ask('recommend a setup');
  assert.match(find('.reply').textContent,/65% to 60%.*Repeated loss/);
  state.s=null;
  await ask('Gear');
  assert.match(find('.reply').textContent,/fresh telemetry/);
  state.s=s;
  globalThis.fetch=async()=>{throw new Error('offline');};
  await ask('review my lap');
  assert.match(find('.reply').textContent,/Zone 2/);
  let resolve;
  globalThis.fetch=()=>new Promise(r=>{resolve=r;});
  const pending=ask('where did I lose time');
  await ask('gear');
  resolve({ok:true,json:async()=>({index:1})});
  await pending;
  assert.equal(find('.reply').textContent,'Gear 6.');
  radio.reset();
  assert.equal(find('input').value,'');
});

test('urgent coaching can preempt a cached radio clip',()=>{
  const spoken=[];
  const voice=new Voice({cancel(){},speak(line){spoken.push(line.text);}},text=>({text}));
  let paused=false;
  const clip={play:async()=>{},pause(){paused=true;}};
  voice.play({clip,text:'Gear 6.',seconds:4,priority:2});
  voice.play({text:'Brake',seconds:2,priority:3});
  assert.ok(paused);
  assert.deepEqual(spoken,['Brake']);
  voice.stop();
});
