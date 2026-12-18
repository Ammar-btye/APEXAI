import test from 'node:test';
import assert from 'node:assert/strict';
import { featurePublisher, featureSnapshot, subscribeFeatures } from '../web/features-channel.js';

function tab(pathname) {
  const listeners = {};
  return {
    location:{origin:'http://localhost:5173',pathname},
    addEventListener(type,handle) { listeners[type]=handle; },
    emit(type,event) { listeners[type](event); }
  };
}

test('Features syncs only with the opening dashboard and clears on loss', t=>{
  t.mock.timers.enable({apis:['Date','setTimeout'],now:10000});
  const main = tab('/'), child = tab('/features.html');
  const origin = main.location.origin;
  let latest, opens=0, updates=0;
  child.opener=main;
  main.open=()=>{ opens++; return child; };
  child.focus=()=>{};
  main.postMessage=(data,target)=>{
    assert.equal(target,origin);
    main.emit('message',{data,source:child,origin});
  };
  child.postMessage=(data,target)=>{
    assert.equal(target,origin);
    updates++;
    child.emit('message',{data,source:main,origin});
  };
  const publisher=featurePublisher(main);
  const current=featureSnapshot({setupReport:{status:'learning'},record:{laps:['private'],carSetup:{onThrottle:60}}},
    {conditions:'Clear',mode:18,lap:2,session:'private'},'Monaco','Driver');
  assert.ok(!JSON.stringify(current).includes('private'));
  publisher.publish(current);
  publisher.open();
  subscribeFeatures(child,state=>{latest=state;});
  assert.equal(latest,current);
  assert.equal(updates,1);
  main.emit('message',{source:{},origin,data:{type:'apex:features-ready'}});
  assert.equal(updates,1);
  const data={type:'apex:features-update',snapshot:null};
  child.emit('message',{source:main,origin:'https://example.org',data});
  child.emit('message',{source:{},origin,data});
  assert.equal(latest,current);
  publisher.open();
  assert.equal(opens,1);
  publisher.publish({...current,paused:true});
  assert.equal(latest.paused,true);
  t.mock.timers.tick(2001);
  assert.equal(latest,null);
  child.emit('pageshow');
  assert.equal(latest,null);
  publisher.publish(current);
  assert.equal(latest,current);
  main.emit('pagehide');
  assert.equal(latest,null);
});
