import { randomInt, createHash, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { dirname } from 'node:path';

// Store only a digest of the browser's random profile key. Never infer a new
// device from an idle receiver, even if the existing address stops sending.
export function registry(file) {
  let entries = {};
  if (file) {
    try {
      entries = JSON.parse(readFileSync(file,'utf8'));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  function put(id,entry) {
    const next = {...entries,[id]:entry};
    if (file) {
      mkdirSync(dirname(file),{recursive:true,mode:0o700});
      const temp = file+'.'+randomUUID();
      writeFileSync(temp,JSON.stringify(next),{mode:0o600,flag:'wx'});
      renameSync(temp,file);
    }
    entries = next;
    return entry;
  }
  function assign(id) {
    const used = new Set(Object.values(entries).map(p=>p.port));
    const first = randomInt(30000,49000);
    for (let i=0; i<19000; i++) {
      const port = 30000+(first-30000+i)%19000;
      if (!used.has(port)) return put(id,{id,port,host:null});
    }
    throw new Error('No available ports');
  }
  return {
    open(token) {
      if (typeof token !== 'string' || !/^[a-f0-9-]{36}$/.test(token)) throw new Error('Invalid profile');
      const id = createHash('sha256').update(token).digest('hex');
      return entries[id] ?? assign(id);
    },
    remember(entry,host) { return put(entry.id,{...entry,host}); },
    assign,
  };
}

// Each source has an independent packet assembler and pedal state. Start
// released, cross both thresholds and return to released for every press.
export class Challenge {
  candidates = new Map();
  constructor(now, target = randomInt(3,6)) {
    this.target = target;
    this.deadline = now+60000;
  }
  observe(host,s,now) {
    if (now >= this.deadline) return;
    const key = s.session+'/'+s.player;
    let state = this.candidates.get(host);
    if (!state || state.key !== key || now-state.seen > 1000) {
      state = {key,count:0,phase:'neutral'};
      this.candidates.set(host,state);
    }
    state.seen = now;
    if (s.speedKph !== 0 || s.spectator || s.paused || s.throttle > .1) {
      state.count = 0;
      state.phase = 'neutral';
      return;
    }
    if (state.phase === 'neutral' && s.brake <= .1) state.phase = 'ready';
    else if (state.phase === 'ready' && s.brake >= .6) state.phase = 'pressed';
    else if (state.phase === 'pressed' && s.brake <= .1) {
      state.phase = 'ready';
      state.count++;
    }
  }
  progress(now) {
    const active = [...this.candidates].filter(([,s])=>now-s.seen <= 1000);
    const matches = active.filter(([,s])=>s.count === this.target && s.phase === 'ready');
    if (matches.length > 1) this.ambiguous = true;
    return {
      target:this.target,
      count:Math.max(0,...active.map(([,s])=>s.count)),
      ambiguous:!!this.ambiguous,
      candidate:!this.ambiguous && now < this.deadline && matches.length === 1 ? matches[0][0] : null,
      seconds:Math.max(0,Math.ceil((this.deadline-now)/1000)),
    };
  }
}
