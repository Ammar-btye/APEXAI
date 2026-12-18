import test from 'node:test';
import assert from 'node:assert/strict';
import { Feed, unpack } from '../bridge.js';

const player = 21;
const offset = 29+player*50;
function packet(kind, frame, session=15n) {
  const p = Buffer.alloc({1:753,2:1285,5:1133,6:1352}[kind]);
  p.writeUInt16LE(2025);
  p[2]=25; p[5]=1; p[6]=kind; p[27]=player;
  p.writeBigUInt64LE(session,7);
  p.writeUInt32LE(frame,23);
  if (kind===1) {
    p.writeUInt16LE(4309,33);
    p[35]=18;
    p[36]=16;
  }
  if (kind===5) {
    p.set([22,21,65,50],offset);
    p.set([98,55,80],offset+26);
    p.writeFloatLE(22.5,offset+29);
  }
  return p;
}

test('setup values and fingerprint belong to the player only',()=>{
  const p = packet(5,10);
  const {setup,carSetup} = unpack(p);
  assert.deepEqual(carSetup,{frontWing:22,rearWing:21,onThrottle:65,offThrottle:50,
    brakePressure:98,brakeBias:55,engineBraking:80});
  p[29] = 40;
  p.writeFloatLE(25,offset+50); // Next pit-stop wing setting is outside this car's record.
  assert.equal(unpack(p).setup,setup);
  p.writeFloatLE(23.5,offset+29);
  assert.notEqual(unpack(p).setup,setup);
  p[offset+2]=255;
  assert.equal(unpack(p).carSetup,null);
  p.fill(0,offset,offset+50);
  assert.equal(unpack(p).setup,null);
});

test('setup coaching values follow the active session, frame, source and freshness window',()=>{
  const feed = new Feed('driver');
  const push = (p,t=0) => feed.accept(p,'driver',t);
  function sample(frame,t=0,session) {
    push(packet(2,frame,session),t);
    return push(packet(6,frame,session),t);
  }
  push(packet(1,1));
  feed.accept(packet(5,1),'other',0);
  push(packet(5,1,99n));
  assert.equal(sample(1).carSetup,null);
  push(packet(5,3));
  assert.equal(sample(2).carSetup,null);
  assert.equal(sample(3).carSetup.frontWing,22);
  const paused = packet(1,4);
  paused[44]=1;
  push(paused);
  assert.equal(sample(4).carSetup,null);
  push(packet(1,5),1000);
  assert.equal(sample(5,2000).carSetup,null);
  push(packet(5,6),2100);
  assert.equal(sample(6,2100).carSetup.onThrottle,65);
  push(packet(5,7).fill(0,offset),2150);
  push(packet(5,6),2151);
  assert.equal(sample(7,2151).carSetup,null);
  push(packet(5,8),2200);
  push(packet(1,9,16n),2300);
  assert.equal(sample(9,2300,16n).carSetup,null);
});
