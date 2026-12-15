import { createSocket } from 'node:dgram';
import { networkInterfaces } from 'node:os';
import { createHash } from 'node:crypto';
import { decode } from './udp.js';

const sizes = {1:753, 2:1285, 5:1133, 6:1352};
const weather = ['Clear','Light cloud','Overcast','Light rain','Heavy rain','Storm'];

// EA F1 25 v3. Offsets are relative to the 29-byte header or player record.
export function unpack(p) {
  const kind = p[6], player = p[27];
  if (p.length !== sizes[kind] || p.readUInt16LE() !== 2025 ||
      p[2] !== 25 || p[5] !== 1 || player >= 22) return null;
  const header = {kind, player, session:p.readBigUInt64LE(7).toString(), frame:p.readUInt32LE(23)};
  if (kind === 6) {
    const controls = decode(p);
    const lights = p[29+60*player+19];
    if (!controls || lights > 100 || controls.speedKph > 500) return null;
    return {...header, ...controls, lights};
  }
  if (kind === 1) {
    const length = p.readUInt16LE(33), track = p.readInt8(36);
    if (track < 0 || !length || !weather[p[29]] || p[44]>1 || p[45]>1) return null;
    return {...header, length, track, mode:p[35], formula:p[37],
      conditions:weather[p[29]], paused:!!p[44], spectator:!!p[45]};
  }
  if (kind === 5) {
    const i = 29+50*player;
    const bytes = p.subarray(i,i+50);
    if (!bytes.some(Boolean)) return null;
    return {...header, setup:createHash('sha256').update(bytes).digest('hex').slice(0,16)};
  }
  const i = 29+57*player;
  const distance = p.readFloatLE(i+20);
  if (!Number.isFinite(distance) || p[i+34]>2 || p[i+36]>2 || p[i+37]>1 || p[i+44]>4) return null;
  return {...header, distance, lap:p[i+33], ms:p.readUInt32LE(i+4), lastMs:p.readUInt32LE(i),
    sector:p[i+36]+1, valid:!p[i+37], pit:!!p[i+34], status:p[i+44],
    s1:p.readUInt16LE(i+8)+60000*p[i+10], s2:p.readUInt16LE(i+11)+60000*p[i+13]};
}

export class Feed {
  pending = new Map();
  lastFrame = -1;
  accept(bytes, host, now) {
    const part = unpack(bytes);
    if (!part) return;
    const key = [host,part.session,part.player].join('/');
    if (part.kind === 1) {
      if (key !== this.key) {
        if (this.host && host !== this.host && now-this.seen < 2000) return;
        this.pending.clear();
        this.key = key;
        this.host = host;
        this.lastFrame = -1;
        this.info = this.setup = null;
      }
      if (this.info && part.frame <= this.info.frame) {
        if (now-this.updated < 2000) return;
        this.lastFrame = -1;
        this.pending.clear();
        this.setup = null;
      }
      this.info = part;
      this.updated = now;
      return;
    }
    if (key !== this.key || now-this.updated > 2000) return;
    if (part.kind === 5) {
      if (!this.setup || part.frame > this.setup.frame) {
        this.setup = part;
        this.setupAt = now;
      }
      return;
    }
    if (part.frame <= this.lastFrame) return;
    for (const [frame,pair] of this.pending) {
      if (now-pair.time > 200 || frame <= this.lastFrame) this.pending.delete(frame);
    }
    const pair = this.pending.get(part.frame) ?? {time:now};
    pair[part.kind] = part;
    if (this.pending.size >= 32) this.pending.delete(this.pending.keys().next().value);
    this.pending.set(part.frame,pair);
    if (!pair[2] || !pair[6] || pair[2].distance > this.info.length+10) return;
    this.lastFrame = part.frame;
    this.seen = now;
    const sample = {...this.info,...pair[2],...pair[6],
      setup:this.setup && now-this.setupAt < 2000 ? this.setup.setup : null};
    delete sample.kind;
    return sample;
  }
}

// Open UDP only while a local dashboard is subscribed. The browser treats
// a connected event stream as transport only, never as simulator presence.
export function bridge(port = 20777) {
  const clients = new Set();
  let socket, retry, status = {};
  function broadcast(data) {
    const chunk = 'data: '+JSON.stringify(data)+'\n\n';
    for (const res of clients) if (!res.writableNeedDrain) res.write(chunk);
  }
  function start() {
    const feed = new Feed();
    socket = createSocket('udp4');
    socket.on('message',(bytes,remote) => {
      const sample = feed.accept(bytes,remote.address,performance.now());
      if (sample) broadcast({sample, sent:Date.now()});
    });
    socket.on('error',error => {
      status = {error:error.code};
      broadcast(status);
      socket.close();
      socket = null;
      retry = setTimeout(start,3000);
    });
    socket.on('listening',()=>{
      status = {listening:socket.address().port};
      broadcast(status);
    });
    socket.bind(port);
  }
  function close() {
    clearTimeout(retry);
    socket?.close();
    socket = null;
    status = {};
  }
  return function middleware(req,res,next) {
    if (req.url === '/apex/web' || req.url === '/apex/web/' || req.url === '/apex/web/index.html') {
      res.writeHead(302,{Location:'/'});
      return res.end();
    }
    if (req.url !== '/telemetry') return next();
    if (!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress) ||
        (req.headers.origin && req.headers.origin !== 'http://'+req.headers.host)) {
      res.writeHead(403);
      return res.end();
    }
    res.writeHead(200, {'Content-Type':'text/event-stream','Cache-Control':'no-store'});
    const addresses = Object.values(networkInterfaces()).flat()
      .filter(a => !a.internal && a.family === 'IPv4').map(a => a.address);
    res.write('data: '+JSON.stringify({addresses,...status})+'\n\n');
    clients.add(res);
    if (clients.size === 1) start();
    res.on('close',()=>{
      clients.delete(res);
      if (!clients.size) close();
    });
  };
}
