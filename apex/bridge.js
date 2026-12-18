import { selectObservation } from './analyst.js';
import { createSocket } from 'node:dgram';
import { networkInterfaces } from 'node:os';
import { randomUUID, createHash } from 'node:crypto';
import { Challenge, registry } from './pairing.js';
import { accounts, localOrigin } from './accounts.js';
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
    // A blank entry explicitly withdraws a previously reported setup.
    if (!bytes.some(Boolean)) return {...header,setup:null,carSetup:null};
    const carSetup = {
      frontWing:bytes[0],rearWing:bytes[1],onThrottle:bytes[2],offThrottle:bytes[3],
      brakePressure:bytes[26],brakeBias:bytes[27],engineBraking:bytes[28],
    };
    // Retain the complete setup fingerprint for reference matching, even
    // when individual values cannot support a setup recommendation.
    const setup = createHash('sha256').update(bytes).digest('hex').slice(0,16);
    const valid = carSetup.frontWing <= 50 && carSetup.rearWing <= 50 &&
      carSetup.brakePressure > 0 && carSetup.brakeBias > 0 &&
      Object.values(carSetup).every(value=>value <= 100);
    return {...header,setup,carSetup:valid ? carSetup : null};
  }
  const i = 29+57*player;
  const distance = p.readFloatLE(i+20);
  if (!Number.isFinite(distance) || p[i+34]>2 || p[i+36]>2 || p[i+37]>1 || p[i+44]>4) return null;
  return {...header, distance, lap:p[i+33], ms:p.readUInt32LE(i+4), lastMs:p.readUInt32LE(i),
    sector:p[i+36]+1, valid:!p[i+37], pit:!!p[i+34], status:p[i+44],
    s1:p.readUInt16LE(i+8)+60000*p[i+10], s2:p.readUInt16LE(i+11)+60000*p[i+13]};
}

export class Feed {
  constructor(allowedHost) {
    this.allowedHost = allowedHost;
  }
  pending = new Map();
  lastFrame = -1;
  accept(bytes, host, now) {
    if (host !== this.allowedHost) return;
    const part = unpack(bytes);
    if (!part) return;
    const key = [host,part.session,part.player].join('/');
    if (part.kind === 1) {
      if (key !== this.key) {
        this.pending.clear();
        this.key = key;
        this.lastFrame = -1;
        this.info = this.setup = null;
      }
      if (this.info && part.frame <= this.info.frame) {
        if (now-this.updated < 2000) return;
        this.lastFrame = -1;
        this.info = null;
      }
      if (!this.info || ['track','length','formula','mode','conditions','spectator'].some(k=>part[k]!==this.info[k])) {
        this.setup = null;
        this.setupFrom = part.frame;
        this.pending.clear();
      }
      this.info = part;
      this.updated = now;
      return;
    }
    if (key !== this.key || now-this.updated > 2000) return;
    if (part.kind === 5) {
      if (!this.info.spectator && part.frame >= this.setupFrom && (!this.setup || part.frame > this.setup.frame)) {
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
    const setup = this.setup && this.setup.frame <= part.frame && now-this.setupAt < 2000 ? this.setup : null;
    const sample = {...this.info,...pair[2],...pair[6],
      setup:setup?.setup ?? null,carSetup:this.info.paused ? null : setup?.carSetup ?? null};
    delete sample.kind;
    return sample;
  }
}

// One tab owns a profile's receiver. Keep the pairing control channel and
// stream local. A connected SSE client alone never opens a telemetry feed.
function receiver(store,send,owners) {
  let socket, entry, challenge, timer, feed, lastStatus, listening = false;
  const feeds = new Map();
  function cancel() {
    clearInterval(timer);
    feeds.clear();
    challenge = null;
    lastStatus = null;
  }
  function close() {
    cancel();
    if (entry) owners.delete(entry.id);
    socket?.close();
    socket = entry = feed = null;
    listening = false;
  }
  function status() {
    const progress = challenge?.progress(performance.now());
    if (progress?.seconds === 0) cancel();
    const pairing = {port:entry.port,host:entry.host,listening,
      challenge:challenge ? progress : null,expired:progress?.seconds === 0};
    const encoded = JSON.stringify(pairing);
    if (lastStatus !== encoded && send({pairing})) lastStatus = encoded;
  }
  function accept(bytes,remote) {
    const host = remote.address;
    const now = performance.now();
    if (entry.host) {
      if (entry.host !== host) return;
      const sample = feed.accept(bytes,host,now);
      if (sample) send({sample,sent:Date.now()});
      return;
    }
    if (!challenge) return;
    if (!feeds.has(host)) {
      if (feeds.size >= 8 || bytes[6] !== 1 || !unpack(bytes)) return;
      feeds.set(host,new Feed(host));
    }
    const sample = feeds.get(host).accept(bytes,host,now);
    if (sample) challenge.observe(host,sample,now);
  }
  function bind() {
    const udp = createSocket('udp4');
    socket = udp;
    feed = new Feed(entry.host);
    udp.on('message',(bytes,remote)=>{
      if (socket === udp) accept(bytes,remote);
    });
    udp.on('error',error=>{
      if (socket !== udp) return;
      listening = false;
      cancel();
      socket = null;
      udp.close();
      status();
      send({error:error.code});
    });
    udp.on('listening',()=>{
      if (socket !== udp) return;
      listening = true;
      status();
    });
    udp.bind(entry.port);
  }
  function act({action,token,candidate,remember}) {
    if (action === 'open') {
      const profile = store.open(token);
      if (owners.has(profile.id) && profile.id !== entry?.id) return 'Profile open in another tab';
      close();
      entry = profile;
      owners.add(entry.id);
      bind();
    } else if (action === 'close') {
      close();
      return;
    } else if (!entry) return 'Select a profile';
    else if (action === 'forget') {
      entry = store.remember(entry,null);
      cancel();
      feed = null;
    } else if (action === 'port' && !socket) {
      entry = store.assign(entry.id);
      bind();
    } else if (action === 'start' && !entry.host && listening) {
      cancel();
      challenge = new Challenge(performance.now());
      timer = setInterval(status,150);
    } else if (action === 'cancel') cancel();
    else if (action === 'confirm' && challenge) {
      const result = challenge.progress(performance.now());
      if (!result.seconds || !candidate || candidate !== result.candidate)
        return 'Check expired or source changed. Repeat the pedal check.';
      entry = remember === true ? store.remember(entry,candidate) : {...entry,host:candidate};
      feed = feeds.get(candidate);
      cancel();
    } else return 'Pairing action unavailable';
    status();
  }
  return {act,close};
}

export function bridge(file,users=accounts()) {
  const store = registry(file);
  let analyzing = false;
  const channels = new Map(), owners = new Set();
  function revoke(id) {
    for (const ch of channels.values()) if (ch.session.id === id) ch.end();
  }

  return async function middleware(req,res,next) {
    if (['/apex/web','/apex/web/','/apex/web/index.html'].includes(req.url)) {
      res.writeHead(302,{Location:'/'});
      return res.end();
    }
    const path = req.url.split('?')[0];
    const auth = path.startsWith('/api/auth/');
    if (!auth && !['/telemetry','/pairing','/account','/analysis'].includes(path)) return next();
    const origin = localOrigin(req);
    const callback = path === '/api/auth/callback/apple' && req.headers.origin === 'https://appleid.apple.com';
    if (!origin || (!callback && (req.headers.origin || req.method === 'POST') && req.headers.origin !== origin))
      return res.writeHead(403).end();
    res.setHeader('Cache-Control','no-store');
    try {
      if (auth) {
        if (path === '/api/auth/sign-out' && req.method === 'POST') {
          const current = await users.session(req,origin);
          if (current) res.once('finish',()=>{
            if (res.statusCode < 300) revoke(current.session.id);
          });
        }
        return await users.handle(req,res,origin);
      }
      const current = await users.session(req,origin);
      function json(data) {
        res.setHeader('Content-Type','application/json');
        res.end(JSON.stringify(data));
      }
      if (path === '/account' && req.method === 'GET') return json(await users.describe(current?.user,origin));
      if (!current) return res.writeHead(401).end('Sign in to ApexAI');
      const {session,user} = current;
      if (path !== '/telemetry') {
        if (req.method !== 'POST' || req.headers['content-type'] !== 'application/json')
          return res.writeHead(403).end();
        let raw = '';
        req.setEncoding('utf8');
        for await (const chunk of req) {
          raw += chunk;
          if (raw.length > (path === '/account' ? 8*1024*1024 : path === '/analysis' ? 4096 : 1024))
            return res.writeHead(413).end();
        }
        const body = JSON.parse(raw);
        if (!await users.valid(session)) return res.writeHead(401).end();
        if (path === '/analysis') {
          if (analyzing) return json({index:null});
          analyzing = true;
          const controller = new AbortController();
          res.once('close',()=>controller.abort());
          try {
            const index = await selectObservation(body,controller.signal).catch(()=>null);
            if (!res.destroyed) json({index});
          } finally { analyzing = false; }
          return;
        }
        if (path === '/account') {
          const data = await users.action(user.id,body);
          return data ? json(data) : res.writeHead(403).end('Invalid profile or request');
        }
        const channel = channels.get(body.channel);
        if (channel?.session.id !== session.id) return res.writeHead(403).end('Receiver disconnected');
        if (body.action === 'open') {
          const driver = await users.find(user.id,body.driver);
          if (!driver) return res.writeHead(403).end('Select your own driver profile');
          if (!channels.has(body.channel)) return res.writeHead(403).end('Receiver disconnected');
          body.token = driver.pairing;
        }
        const problem = channel.act(body);
        return res.writeHead(problem ? 409 : 204).end(problem);
      }
      if (req.method !== 'GET') return res.writeHead(405).end();
      res.writeHead(200, {'Content-Type':'text/event-stream'});
      function send(data) {
        if (res.writableNeedDrain || res.destroyed || res.writableEnded) return false;
        res.write('data: '+JSON.stringify(data)+'\n\n');
        return true;
      }
      const channel = randomUUID();
      const client = receiver(store,send,owners);
      function close() {
        if (!channels.delete(channel)) return;
        clearInterval(check);
        client.close();
      }
      function end() {
        close();
        send({signedOut:true});
        res.end();
      }
      // Sign-out revokes locally on response. Check external revocation
      // periodically without querying Postgres on every telemetry frame.
      const check = setInterval(async()=>{
        try {
          if (!await users.valid(session) && channels.has(channel)) end();
        } catch {
          if (channels.has(channel)) end();
        }
      },30000);
      channels.set(channel,{...client,session,end});
      const addresses = Object.values(networkInterfaces()).flat()
        .filter(a => !a.internal && a.family === 'IPv4').map(a => a.address);
      send({addresses,channel,owner:user.id});
      res.on('close',close);
    } catch {
      if (!res.headersSent) res.writeHead(400);
      res.end('Unable to process the request.');
    }
  };
}
