import { observe, validate } from './engine.js';

// These keys are explicit IDs. Missing conditions must never match by accident.
const keys = ['source', 'circuit', 'conditions', 'setup'];

function eligible(lap) {
  return lap?.valid === true && Number.isFinite(lap.ms) && lap.ms > 0 &&
    keys.every(key => typeof lap[key] === 'string' && lap[key].trim());
}

function derive(zones, lap) {
  if (!Array.isArray(lap.samples) || !lap.samples.length) return null;
  const results = [];
  let previous;
  let current = {};
  for (const sample of lap.samples) {
    try {
      validate(sample);
    } catch {
      return null;
    }
    if (!sample.valid || sample.ms > lap.ms) return null;
    if (!previous && sample.ms > 150) return null;
    if (previous && (previous.session !== sample.session || previous.lap !== sample.lap ||
        previous.ms >= sample.ms || previous.distance > sample.distance)) return null;
    const zone = zones[results.length];
    if (zone) {
      observe(current, zone, previous, sample);
      if (sample.distance >= zone.exit) {
        if (!current.sampled || current.brake == null || current.power == null ||
            current.apex.gear < 1 || current.power <= current.brake) return null;
        results.push({
          ...zone, brakeAt: current.brake, powerAt: current.power,
          gear: current.apex.gear, offset: current.apex.offset, durationMs: current.durationMs,
        });
        current = {};
      }
    }
    previous = sample;
  }
  if (lap.ms - previous.ms > 150) return null;
  return results.length === zones.length ? results : null;
}

// Only complete, independently timed laps compete. A rejected trace cannot
// contribute even a single marker to another lap's comparison.
export function selectReference(zones, baseline, candidates) {
  if (!zones.length || !eligible(baseline)) return null;
  const matches = candidates.filter(lap =>
    eligible(lap) && lap.ms < baseline.ms && keys.every(k => lap[k] === baseline[k]));
  for (const lap of matches.sort((a, b) => a.ms - b.ms)) {
    const targets = derive(zones, lap);
    if (targets) return { zones: targets, lap };
  }
  return null;
}
