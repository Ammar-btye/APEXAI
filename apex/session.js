import { Engineer } from './engine.js';
import { scenarios, simulate, zones } from './scenario.js';
import { selectReference } from './reference.js';

const context = {
  circuit: 'Interlagos', source: 'synthetic', conditions: 'dry', setup: 'default',
};
export const lengthM = 4309;

// Linear crossing time between adjacent samples, including a final virtual
// endpoint where the fixture generator would take its next integration step.
export function timeAt(samples, distance) {
  if (!samples.length || distance < 0 || distance > lengthM) return null;
  let low = 0, high = samples.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (samples[mid].distance < distance) low = mid + 1;
    else high = mid;
  }
  const b = samples[low];
  if (b?.distance === distance) return b.ms;
  const a = samples[low-1];
  if (!a) return null;
  if (b) return a.ms + (distance-a.distance)*(b.ms-a.ms)/(b.distance-a.distance);
  if (distance > a.distance + a.speedKph/72 || !a.speedKph) return null;
  return a.ms + (distance-a.distance)*3600/a.speedKph;
}

function fixture(changes, lap) {
  const samples = [...simulate(changes, lap)];
  return { ...context, samples, valid: true, ms: Math.round(timeAt(samples, lengthM)) };
}

// Both archived trials precede the replay. Future driver samples must never
// determine the marker for a call that's already been made.
export function demoReference() {
  const baseline = fixture({ 'Zone 2': { penalty: 10 } }, 1);
  const selected = selectReference(zones, baseline, [fixture({}, 2)]);
  if (!selected) throw new Error('No eligible fixture reference');
  return selected;
}

export class ReplaySession {
  constructor(reference, id, createdAt = new Date().toISOString()) {
    this.engineer = new Engineer(reference.zones);
    this.record = {
      ...context, id, createdAt, referenceMs: reference.lap.ms, laps: this.engineer.laps,
    };
    this.load(1);
  }

  load(lap) {
    this.samples = [...simulate(scenarios[lap-1],lap)];
    this.calls = [];
    this.index = 0;
  }

  get done() {
    return this.record.laps.length === scenarios.length;
  }

  step() {
    if (this.done) return null;
    if (this.index === this.samples.length) this.load(this.record.laps.length + 1);
    const sample = this.samples[this.index++];
    const events = this.engineer.ingest(sample);
    for (const { text, priority } of events) this.calls.push({ text, priority, ms: sample.ms });
    const finished = this.index === this.samples.length;
    if (finished) {
      const [s1,s2,ms] = [1,2,3].map(n => Math.round(timeAt(this.samples,lengthM*n/3)));
      const lap = this.engineer.finish(ms);
      // These equal-distance sectors are specific to this synthetic course.
      lap.sectors = [s1,s2-s1,ms-s2];
      lap.calls = this.calls;
      lap.trace = this.samples.map(s => [
        s.ms, Math.round(s.distance*100), Math.round(s.speedKph*100),
        s.brake, s.throttle, s.gear, Math.round(s.offset*100),
      ]);
    }
    return { sample, events, finished };
  }

  finishLap() {
    if (this.done) return null;
    let frame;
    do { frame = this.step(); } while (!frame.finished);
    return frame;
  }
}
