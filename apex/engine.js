export function validate(s) {
  if (!s || typeof s.session !== 'string' || !s.session ||
      !Number.isInteger(s.lap) || s.lap < 1 || typeof s.valid !== 'boolean' ||
      ![s.ms, s.distance, s.speedKph, s.brake, s.throttle].every(Number.isFinite) ||
      !(s.offset === null || Number.isFinite(s.offset)) ||
      s.ms < 0 || s.distance < 0 || s.speedKph < 0 || !Number.isInteger(s.gear) ||
      s.gear < -1 || s.gear > 8 || s.brake < 0 || s.brake > 1 ||
      s.throttle < 0 || s.throttle > 1) throw new TypeError('Invalid telemetry');
}

function timing(errors, label, actual, target) {
  if (actual === undefined) errors.push('No ' + label + ' detected');
  else if (Math.abs(actual - target) > 10)
    errors.push(label + (actual < target ? ' early' : ' late'));
}

// The same distance crossings are used for both the driver and the reference.
// Linearly interpolate timestamps to avoid comparing different sample positions.
export function observe(o, z, previous, s) {
  const start = z.start ?? z.apex - 150;
  if (s.distance < start) return;
  if (!previous || previous.lap !== s.lap || s.ms - previous.ms > 150 ||
      s.distance - previous.distance > 10) {
    o.gap = true;
    return;
  }
  const timeAt = d => previous.ms + (s.ms - previous.ms) *
    ((d - previous.distance) / (s.distance - previous.distance));
  if (previous.distance < start) o.start = timeAt(start);
  if (s.distance < z.apex && previous.brake <= .1 && s.brake > .1) o.brake ??= s.distance;
  if (s.distance >= z.apex - 25 && previous.throttle <= .2 && s.throttle > .2)
    o.power ??= s.distance;
  if (s.distance >= z.apex && previous.distance < z.apex) o.apex = s;
  if (s.distance >= z.exit && previous.distance < z.exit && o.apex && !o.gap && o.start != null) {
    o.durationMs = timeAt(z.exit) - o.start;
    o.sampled = true;
  }
}

const adjustments = {
  'Braking early': 'Brake later',
  'Braking late': 'Brake earlier',
  'Throttle early': 'Delay throttle',
  'Throttle late': 'Power earlier',
  'Wrong gear': 'Use gear',
  'Missed apex': 'Adjust line',
};

function plan(z, last, retired, counts) {
  // Only request one change at a time. Retire a cue if the same error
  // persisted or if matching the target produced no clear time gain.
  const count = issue => counts.get(z.name + ' · ' + issue) ?? 0;
  const issue = last?.errors
    .filter(error => adjustments[error] && !retired?.has(error))
    .sort((a, b) => count(b) - count(a))[0];
  const gear = 'gear ' + z.gear;
  const marker = 'Brake at ' + Math.round(z.brakeAt) + ' metres';
  if (!issue) return { text: marker + ', ' + gear, focus: null };
  let cue = adjustments[issue];
  if (issue === 'Wrong gear') cue += ' ' + z.gear;
  if (issue === 'Missed apex') cue = last.lineDeltaM > 0 ? 'Aim further left' : 'Aim further right';
  return { text: z.name + ', ' + cue, focus: issue };
}

function assess(z, o, last) {
  const errors = [];
  const sampled = !!o.sampled;
  const brakeDeltaM = sampled && o.brake != null ? o.brake - z.brakeAt : null;
  const throttleDeltaM = sampled && o.power != null ? o.power - z.powerAt : null;
  const gearDelta = sampled ? o.apex.gear - z.gear : null;
  const lineDeltaM = sampled && o.apex.offset !== null && z.offset !== null
    ? o.apex.offset - (z.offset ?? 0) : null;
  if (sampled) {
    timing(errors, 'Braking', o.brake, z.brakeAt);
    timing(errors, 'Throttle', o.power, z.powerAt);
    if (gearDelta !== 0) errors.push('Wrong gear');
    if (Math.abs(lineDeltaM) > 1.5) errors.push('Missed apex');
  }
  const matches = {
    Braking: brakeDeltaM == null ? null : Math.abs(brakeDeltaM) <= 10,
    Throttle: throttleDeltaM == null ? null : Math.abs(throttleDeltaM) <= 10,
    Wrong: gearDelta === 0,
    Missed: Math.abs(lineDeltaM) <= 1.5,
  };
  return {
    zone: z.name, errors, sampled, brakeDeltaM, throttleDeltaM, lineDeltaM, gearDelta,
    durationMs: o.durationMs ?? null,
    deltaMs: sampled && z.durationMs != null ? o.durationMs - z.durationMs : null,
    improvementMs: sampled && last ? last.durationMs - o.durationMs : null,
    advice: o.call?.text ?? null, focus: o.call?.focus ?? null,
    followed: sampled && o.call?.focus ? matches[o.call.focus.split(' ')[0]] : null,
  };
}

export class Engineer {
  constructor(zones) {
    this.zones = zones;
    this.laps = [];
    this.counts = new Map();
    this.latest = new Map();
    this.retired = new Map();
  }

  ingest(s) {
    validate(s);
    const previous = this.previous;
    if (s.lap <= this.laps.at(-1)?.lap) return [];
    if (previous && (s.session !== previous.session || s.lap < previous.lap ||
        (s.lap === previous.lap && (s.ms <= previous.ms || s.distance < previous.distance)))) return [];
    if (previous?.lap !== s.lap) {
      this.current = { lap: s.lap, valid: true, corners: [] };
      this.index = 0;
      this.observation = {};
    }
    this.previous = s;
    this.current.valid &&= s.valid;
    const z = this.zones[this.index];
    const o = this.observation;
    const events = [];
    if (!z) return events;
    const d = s.distance;
    const untilBrake = (z.brakeAt - d) * 3.6 / Math.max(1, s.speedKph);
    const last = this.latest.get(z.name);
    observe(o, z, previous, s);
    if (!o.call && untilBrake <= 3.3 && untilBrake > 1.6) {
      o.call = plan(z, last, this.retired.get(z.name), this.counts);
      events.push({ priority: 2, text: o.call.text, seconds: untilBrake });
    }
    if (!o.gap && d >= z.brakeAt && d < z.apex && o.brake == null && !o.warned && s.brake <= .1) {
      const seconds = (z.apex - d) * 3.6 / Math.max(1, s.speedKph);
      if (seconds > 1.3) {
        events.push({ priority: 3, text: 'Brake', seconds });
        o.warned = true;
      }
    }
    if (d >= z.exit) {
      const corner = assess(z, o, last);
      this.current.corners.push(corner);
      const next = this.zones[++this.index];
      const seconds = next ? (next.brakeAt - d) * 3.6 / Math.max(1, s.speedKph) - 3.3 : 5;
      if (corner.sampled && seconds > 2) events.push({
        priority: 1, text: corner.errors[0] ?? 'On target', seconds: Math.min(seconds, 4),
      });
      this.observation = {};
    }
    return events;
  }

  // Completion requires an explicit timing result, never an inferred last sample.
  finish(ms) {
    if (!this.current || !Number.isFinite(ms) || ms < this.previous.ms ||
        this.laps.at(-1)?.lap === this.current.lap) throw new Error('Invalid lap result');
    const lap = { ...this.current, ms };
    this.laps.push(lap);
    if (lap.valid) for (const c of lap.corners) {
      if (!c.sampled) continue;
      this.latest.set(c.zone, c);
      // One sample interval is the minimum gain considered here. This is a
      // replay heuristic, never a claim that the instruction caused a gain.
      if (c.focus && (c.followed === false || (c.followed && c.improvementMs < 50))) {
        if (!this.retired.has(c.zone)) this.retired.set(c.zone, new Set());
        this.retired.get(c.zone).add(c.focus);
      }
      for (const error of c.errors) {
        const key = c.zone + ' · ' + error;
        this.counts.set(key, (this.counts.get(key) ?? 0) + 1);
      }
    }
    return lap;
  }

  report() {
    const times = this.laps.filter(l => l.valid).map(l => l.ms);
    return {
      total: this.laps.length, valid: times.length,
      best: times.length ? Math.min(...times) : null,
      average: times.length ? times.reduce((a,b) => a+b, 0) / times.length : null,
      recurring: [...this.counts].filter(([, n]) => n > 1).sort((a,b) => b[1]-a[1]),
    };
  }
}
