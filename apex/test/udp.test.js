import test from 'node:test';
import assert from 'node:assert/strict';
import { createSocket } from 'node:dgram';
import { once } from 'node:events';
import { listen, decode } from '../udp.js';

function fixture() {
  const data = Buffer.alloc(1352);
  data.writeUInt16LE(2025);
  data[2]=25; data[5]=1; data[6]=6; data[27]=21;
  data.writeBigUInt64LE(2n**63n+1n,7);
  data.writeUInt32LE(91,23);
  data.writeUInt16LE(224,1289);
  data.writeFloatLE(.25,1291);
  data.writeFloatLE(-.5,1295);
  data.writeFloatLE(.75,1299);
  data.writeInt8(-1,1304);
  data.writeUInt16LE(9300,1305);
  return data;
}

test('packed player data, precise session ID and malformed input', () => {
  const data = fixture();
  assert.deepEqual(decode(data),{
    session:'9223372036854775809',player:21,frame:91,speedKph:224,
    throttle:.25,steering:-.5,brake:.75,gear:-1,rpm:9300,
  });
  assert.equal(decode(data.subarray(1)),null);
  for (const i of [0,2,5,6,27]) {
    const bad = fixture();
    bad[i]=255;
    assert.equal(decode(bad),null);
  }
  data.writeFloatLE(NaN,1299);
  assert.equal(decode(data),null);
});

test('loopback counts duplicate packets, times out and recovers', {timeout:6500}, async t => {
  const sender = createSocket('udp4');
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  const reports = [];
  const receiver = listen(0, report => {
    reports.push(report);
    if (reports.length===2) send();
    if (reports.length===3) resolve();
  });
  function send() { sender.send(fixture(),receiver.address().port,'127.0.0.1'); }
  t.after(()=>{receiver.close(); sender.close();});
  await once(receiver,'listening');
  send(); send();
  await promise;
  assert.equal(reports[0].stale,1);
  assert.match(reports[1],/lost/);
  assert.equal(reports[2].speedKph,224);
});
