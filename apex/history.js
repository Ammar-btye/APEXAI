// One atomic snapshot. Quota failures leave the last successful save intact.
const key = 'apexai.sessions.v1';
const limit = 8;

function validSession(s) {
  return s && [s.id, s.circuit, s.source, s.createdAt].every(v => typeof v === 'string' && v.trim()) &&
    Number.isFinite(Date.parse(s.createdAt)) && Array.isArray(s.laps) &&
    s.laps.every(l => l && Number.isInteger(l.lap) && l.lap > 0 &&
      Number.isFinite(l.ms) && l.ms > 0 && typeof l.valid === 'boolean' &&
      Array.isArray(l.corners) && l.corners.every(c => c &&
        typeof c.zone === 'string' && typeof c.sampled === 'boolean' &&
        Array.isArray(c.errors) && c.errors.every(e => typeof e === 'string')));
}

function newest(a, b) {
  return Date.parse(b.createdAt) - Date.parse(a.createdAt);
}

function scopedKey(driver) {
  return driver ? key+'.'+driver : key;
}

function read(storage,driver) {
  const sessions = JSON.parse(storage.getItem(scopedKey(driver)) ?? '[]');
  if (!Array.isArray(sessions)) throw new TypeError('Unrecognized session history');
  return sessions;
}

export function loadSessions(storage,driver) {
  try {
    return read(storage,driver).filter(s=>validSession(s) && s.driver === driver).sort(newest).slice(0, limit);
  } catch {
    return [];
  }
}

export function saveSession(storage, session) {
  if (!validSession(session) || !session.laps.length) return false;
  try {
    const sessions = read(storage,session.driver);
    if (!sessions.every(validSession)) return false;
    const retained = [session, ...sessions.filter(s => s.id !== session.id)]
      .sort(newest).slice(0, limit);
    if (!retained.includes(session)) return false;
    storage.setItem(scopedKey(session.driver), JSON.stringify(retained));
    return true;
  } catch {
    return false;
  }
}

function mean(values) {
  return values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : null;
}

function observations(laps) {
  return laps.flatMap(l => l.corners.filter(c => c.sampled));
}

function issues(samples) {
  const counts = new Map();
  for (const {zone, errors} of samples) {
    for (const error of new Set(errors)) {
      const id = JSON.stringify([zone, error]);
      if (!counts.has(id)) counts.set(id, {zone, error, count: 0});
      counts.get(id).count++;
    }
  }
  return [...counts.values()].sort((a, b) => b.count - a.count);
}

// Use the engine's classifications so thresholds stay consistent between views.
export function profile(sessions) {
  const keys = ['driver','source', 'circuit', 'conditions', 'setup'];
  const comparable = sessions.filter(s => keys.every(key => s[key] === sessions[0][key]));
  const laps = comparable.flatMap(s => s.laps.filter(l => l.valid));
  const samples = observations(laps);
  const metrics = [
    ['Braking point', /Braking/],
    ['Throttle timing', /Throttle/],
    ['Apex gear', /Wrong gear/],
    ['Apex line', /Missed apex/],
  ].map(([name, miss]) => {
    const scored = name === 'Apex line' ? samples.filter(c => c.lineDeltaM !== null) : samples;
    return { name, total: scored.length,
      matched: scored.filter(c => !c.errors.some(e => miss.test(e))).length };
  });
  return {
    sessions: comparable.length, valid: laps.length, metrics,
    recurring: issues(samples).filter(item => item.count > 1),
  };
}

const actions = new Map([
  ['Braking early', 'Move braking later toward the reference marker'],
  ['Braking late', 'Move braking earlier toward the reference marker'],
  ['Throttle early', 'Delay throttle toward the reference pickup point'],
  ['Throttle late', 'Aim for the earlier reference throttle pickup'],
  ['Wrong gear', 'Check the reference gear before turn-in'],
  ['Missed apex', 'Compare your apex position with the reference line'],
  ['No Braking detected', 'Check brake input through the approach'],
  ['No Throttle detected', 'Check throttle input through the exit'],
]);

export function debrief(session) {
  const laps = session.laps.filter(l => l.valid);
  const times = laps.map(l => l.ms);
  const average = mean(times);
  const consistency = times.length > 1 ?
    Math.sqrt(mean(times.map(ms => (ms - average) ** 2))) : null;
  const sectors = laps.map(l => l.sectors).filter(s => Array.isArray(s) &&
    s.length === 3 && s.every(t => Number.isFinite(t) && t > 0));
  const samples = observations(laps);
  const ranked = issues(samples);
  const zones = new Set(laps.flatMap(l => l.corners.map(c => c.zone)));
  const corners = [...zones].map(zone => {
    const group = samples.filter(c => c.zone === zone);
    const deltas = group.map(c => c.deltaMs).filter(Number.isFinite);
    const latest = group.at(-1);
    return {
      zone, sampled: group.length, clean: group.filter(c => !c.errors.length).length,
      errors: [...new Set(group.flatMap(c => c.errors))],
      deltaMs: mean(deltas),
      improvementMs: Number.isFinite(latest?.improvementMs) ? latest.improvementMs : null,
      advised: group.filter(c => typeof c.followed === 'boolean').length,
      followed: group.filter(c => c.followed === true).length,
    };
  });
  // Rank affected laps first and use time difference only as a tiebreaker.
  const goals = corners.filter(c => c.errors.length)
    .sort((a,b) => (b.sampled - b.clean) - (a.sampled - a.clean) ||
      (b.deltaMs ?? 0) - (a.deltaMs ?? 0))
    .slice(0, 3).map(({zone, errors}) => {
      const latest = samples.findLast(c => c.zone === zone);
      const current = latest.errors[0];
      const issue = current ?? errors[0];
      let action = actions.get(issue) ?? 'Review ' + issue;
      if (!current) {
        let target = 'approach';
        if (issue.includes('Braking')) target = 'braking point';
        if (issue.includes('Throttle')) target = 'throttle pickup';
        if (issue === 'Wrong gear') target = 'apex gear';
        if (issue === 'Missed apex') target = 'apex line';
        action = 'Repeat the last clean ' + target;
      } else {
        const timing = current.match(/^(Braking|Throttle) (early|late)$/);
        if (timing && errors.some(e => e !== current && e.startsWith(timing[1] + ' '))) {
          action = 'Practice consistent ' + timing[1].toLowerCase() + ' timing';
        }
      }
      return zone + ' · ' + action;
    });
  return {
    total: session.laps.length, valid: laps.length, invalid: session.laps.length - laps.length,
    best: times.length ? Math.min(...times) : null, average, consistency,
    sectorBests: sectors.length ? [0, 1, 2].map(i => Math.min(...sectors.map(s => s[i]))) : [],
    recurring: ranked.filter(item => item.count > 1), goals, corners,
  };
}
