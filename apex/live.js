import { Engineer, observe } from './engine.js';

export function activity(s) {
  if (s.spectator) return 'Spectating';
  if (s.paused) return 'Paused';
  if (!(s.mode === 18 || (s.mode >= 5 && s.mode <= 14))) return 'Select Time Trial or qualifying';
  if (s.status === 0) return 'In garage';
  if (s.pit || s.status === 2) return 'In pit lane or on in-lap';
  if (s.status === 3 || s.lap < 1 || s.distance < 0) return 'Waiting for flying lap';
  return null;
}

export function identity(s) {
  return [s.session,s.player,s.track,s.length,s.formula,s.mode].join('/');
}

// Infer braking windows solely from this driver's trace. Minimum speed is a
// proxy for corner position. There is no geometric apex or racing-line input.
export function brakingZones(trace) {
  const zones = [];
  let onset, slowest;
  for (let i = 1; i < trace.length; i++) {
    const s = trace[i];
    if (s.brake > .1 && trace[i-1].brake <= .1) {
      onset = slowest = s;
    }
    if (!onset) continue;
    if (s.speedKph < slowest.speedKph) slowest = s;
    if (s.throttle <= .2 || s.brake > .1) continue;
    const start = onset.distance-45;
    const exit = s.distance+65;
    if (onset.speedKph-slowest.speedKph >= 25 && slowest.gear > 0 &&
        start > (zones.at(-1)?.exit ?? 0) && exit < trace.at(-1).distance) {
      const z = {name:'Zone '+(zones.length+1),start,exit,apex:slowest.distance,
        brakeAt:onset.distance,powerAt:s.distance,gear:slowest.gear,offset:null};
      const o = {};
      for (let j=1; j<trace.length; j++) {
        observe(o,z,trace[j-1],trace[j]);
        if (trace[j].distance >= exit) break;
      }
      if (o.sampled && o.brake != null && o.power != null) zones.push({...z,durationMs:o.durationMs});
    }
    onset = null;
  }
  return zones;
}

export class LiveSession {
  constructor(s) {
    this.key = identity(s);
    this.record = {id:crypto.randomUUID(),createdAt:new Date().toISOString(),
      source:'live',circuit:s.track === 16 ? 'Interlagos' : 'F1 25 · Track '+s.track,
      conditions:s.conditions,setup:s.setup,carSetup:s.carSetup ?? null,laps:[]};
    this.engineer = new Engineer([]);
    this.samples = [];
  }

  finish(lastMs) {
    const last = this.samples.at(-1);
    if (!last || this.samples[0].distance > 30 || this.samples[0].ms > 1000 ||
        last.distance < last.length-30 || lastMs < last.ms || lastMs-last.ms > 1000 ||
        this.record.laps.some(l => l.lap === last.lap)) return false;
    const lap = this.engineer.finish(lastMs);
    if (last.s1 && last.s2 && lastMs > last.s1+last.s2)
      lap.sectors = [last.s1,last.s2,lastMs-last.s1-last.s2];
    // Keep the reference used for this comparison, even when this lap
    // becomes the new best. Setup trials must not mix different baselines.
    lap.referenceMs = this.best?.ms ?? null;
    lap.gap = !!this.gap;
    for (const corner of lap.corners) {
      const zone = this.best?.zones.find(z=>z.name === corner.zone);
      if (!zone) continue;
      corner.brakeAt = zone.brakeAt;
      corner.apex = zone.apex;
    }
    lap.calls = this.calls;
    lap.trace = this.samples.map(s=>[s.ms,Math.round(s.distance*100),s.speedKph,s.brake,s.throttle,s.gear,s.steering]);
    lap.conditions = last.conditions;
    lap.setup = last.setup;
    this.record.laps.push(lap);
    if (lap.valid && !this.gap && last.setup && (!this.best || lastMs < this.best.ms)) {
      this.best = {ms:lastMs, samples:this.samples, zones:brakingZones(this.samples)};
      this.record.referenceMs = lastMs;
      this.engineer.zones = this.best.zones;
    }
    return true;
  }

  interrupt() {
    this.samples = [];
    this.engineer = new Engineer(this.best?.zones ?? []);
    this.overlap = this.shift = this.braking = null;
  }

  ingest(s) {
    const previous = this.samples.at(-1);
    const completed = previous && s.lap === previous.lap+1 && this.finish(s.lastMs);
    const inactive = activity(s);
    if (inactive) {
      this.interrupt();
      return {inactive,completed,events:[]};
    }
    if (previous && (s.lap < previous.lap || (s.lap === previous.lap &&
        (s.ms < previous.ms || s.distance < previous.distance)))) this.interrupt();
    if (this.samples.at(-1)?.lap !== s.lap) {
      this.calls = [];
      this.samples = [];
      this.gap = false;
      this.overlap = this.shift = this.braking = null;
    }
    const prev = this.samples.at(-1);
    if (prev && s.ms === prev.ms) return {events:[]};
    if (prev && s.ms-prev.ms > 250) {
      this.gap = true;
      this.overlap = this.shift = this.braking = null;
    }
    const sample = {...s,offset:null};
    this.samples.push(sample);
    const events = this.engineer.ingest(sample);
    // On a first pass, report observed minimum speed as power comes back.
    if (!this.engineer.zones.length) {
      if (prev && prev.brake <= .1 && s.brake > .1) {
        this.braking = {entry:s.speedKph, low:s};
      }
      if (this.braking) {
        if (s.speedKph < this.braking.low.speedKph) this.braking.low = s;
        if (s.brake < .05 && s.throttle > .35) {
          const {entry,low} = this.braking;
          if (entry-low.speedKph >= 25 && low.gear > 0 && low.speedKph > 20)
            events.push({text:'Minimum '+low.speedKph+', gear '+low.gear,priority:1,seconds:2.5});
          this.braking = null;
        }
      }
    }
    // These cues require no target lap. Only report sustained observed inputs.
    const overlap = s.speedKph > 40 && s.throttle > .3 && s.brake > .3;
    const shift = s.lights >= 95 && s.gear > 0 && s.gear < 8 && s.throttle > .9 && s.brake < .05;
    for (const [key,active,delay,text] of [
      ['overlap',overlap,350,'Brake and throttle overlap'],
      ['shift',shift,150,'Shift up'],
    ]) {
      if (!active || (key === 'shift' && prev?.gear !== s.gear)) this[key] = null;
      if (!active) continue;
      this[key] ??= {start:s.ms};
      if (!this[key].sent && s.ms-this[key].start >= delay) {
        this[key].sent = true;
        if (!events.length) events.push({text,priority:2,seconds:key === 'shift'?1.25:2.2});
      }
    }
    for (const {text,priority} of events) this.calls.push({ms:s.ms,text,priority});
    return {completed,events};
  }
}
