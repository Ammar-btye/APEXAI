// Each experiment compares the two most recent clean laps with one fixed
// reference. Timing and steering are observations, not wheel-slip sensors.
const trial = 'Change only this setting. Compare three valid laps with similar fuel, tyres and weather. Revert if the median lap time gets worse.';

function differential(value) {
  return Number.isInteger(value) && value >= 10 && value <= 100 && value % 5 === 0;
}

// Count side-to-side steering reversals while braking. Require an excursion
// on both sides of centre so steering sensor noise cannot count as a reversal.
// LiveSession traces store distance in centimetres and steering in [-1,1].
function reversals(trace, {brakeAt,apex}) {
  if (!Array.isArray(trace) || !Number.isFinite(brakeAt) || !Number.isFinite(apex) ||
      brakeAt >= apex) return null;
  let side = 0, count = 0, samples = 0, last;
  for (const [ms,cm,,brake,throttle,,steering] of trace) {
    if (cm < brakeAt*100) continue;
    if (cm > apex*100) break;
    if (last != null && (ms-last > 150 || ms <= last)) return null;
    last = ms;
    if (!Number.isFinite(steering) || Math.abs(steering)>1) return null;
    if (!(brake > .2 && throttle < .05)) {
      side = 0;
      continue;
    }
    samples++;
    if (Math.abs(steering)<.15) continue;
    const next = Math.sign(steering);
    if (side && side !== next) count++;
    side = next;
  }
  return samples >= 5 ? count : null;
}

function experiment(settings,reference,laps,corners) {
  if (!corners.every(c=>c?.sampled && Number.isFinite(c.deltaMs) && c.deltaMs >= 100))
    return null;
  const mean = key=>Math.round((corners[0][key]+corners[1][key])/2);
  const loss = mean('deltaMs');
  const evidence = corners[0].zone+' · Two laps averaged '+loss+' ms slower than your reference. ';
  const {onThrottle,offThrottle} = settings;
  if (differential(onThrottle) && onThrottle>10 &&
      corners.every(c=>Number.isFinite(c.throttleDeltaM) && c.throttleDeltaM>10)) {
    return {loss,pattern:'Late throttle on exit',setting:'On-throttle differential',current:onThrottle,suggested:onThrottle-5,unit:'%',
      evidence:evidence+'Throttle pickup averaged '+mean('throttleDeltaM')+' m later.',
      reason:'If applying power while turning feels difficult, less locking may help. It can cost acceleration. Late pickup alone does not prove wheelspin.',
      test:trial};
  }

  if (!differential(offThrottle) || offThrottle>=100) return null;
  const baseline = reversals(reference.trace,corners[0]);
  if (baseline == null || !laps.every((lap,i)=>{
    const count = reversals(lap.trace,corners[i]);
    return count != null && count >= baseline+2;
  })) return null;
  return {loss,pattern:'Steering corrections under braking',setting:'Off-throttle differential',current:offThrottle,suggested:offThrottle+5,unit:'%',
    evidence:evidence+'Each had at least two extra steering reversals under braking.',
    reason:'If the rear feels unsettled on entry, more locking may add stability. It can also make the car harder to turn.',
    test:trial};
}

export function setupCoach(record, settings = record?.carSetup) {
  const times = [];
  const result = (status,message,pattern=null,recommendations=[])=>({
    status,message,laps:times.length,times,pattern,recommendations
  });
  if (!record?.setup || !settings ||
      (!differential(settings.onThrottle) && !differential(settings.offThrottle)))
    return result('waiting','Waiting for current differential settings from F1 25.');
  const clean = record.laps.filter(l=>l.valid && l.gap===false && Number.isFinite(l.ms) && l.ms>0 &&
    l.setup===record.setup && l.conditions===record.conditions);
  const reference = clean.find(l=>l.ms===record.referenceMs);
  if (!reference)
    return result('learning','Complete a valid lap without telemetry gaps to set your reference.');
  const laps = clean.filter(l=>l.lap>reference.lap && l.referenceMs===reference.ms).slice(-2);
  for (const lap of [reference,...laps]) {
    times.push({lap:lap.lap,ms:lap.ms,deltaMs:lap.ms-reference.ms});
  }
  if (laps.length<2)
    return result('learning','Complete '+(laps.length?'one more valid lap':'two valid laps')+
      ' with the same setup and weather to compare with your best lap.');

  // Check overall pace before attributing a repeated zone loss to a pattern.
  const slower = times.slice(1).filter(t=>t.deltaMs>=100).length;
  if (slower < 2) {
    return result('stable','Keep your current setup. Both comparison laps must be at least 0.100 s slower than your best before testing a change.',
      slower ? 'Mixed lap pace' : 'Consistent lap pace');
  }

  // A new personal best can redefine the zones. Never pool zone numbers
  // across baselines, and never combine a loss in one corner with another.
  const candidates = laps[0].corners.map(first=>experiment(settings,reference,laps,
    [first,laps[1].corners.find(other=>other.zone===first.zone)])).filter(Boolean);
  const best = candidates.sort((a,b)=>b.loss-a.loss)[0];
  if (!best)
    return result('stable','Keep your current setup. The last two comparison laps show no repeatable signal for a differential change.','Repeated lap time loss');
  const {loss,pattern,...recommendation} = best;
  return result('ready',pattern+'. Try one change in the garage, then compare laps.',pattern,[recommendation]);
}
