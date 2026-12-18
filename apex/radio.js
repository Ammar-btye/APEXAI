// Nearest-example classifier. Inverse document frequency downweights shared
// words such as "lap". Reject weak matches instead of guessing a reading.
const examples = {
  check:['radio check','can you hear me','hello'],
  setup:['setup','set up','car setup','setup advice','setup recommendation','any setup recommendations',
    'what should I change on my car','how can I improve my setup','recommend a setup',
    'what setup changes should I try','what should I change in my setup'],
  speed:['speed','how fast am I going','current speed'],
  gear:['gear','what gear am I in'],
  rpm:['rpm','engine revs','revs'],
  pedals:['brake','braking','throttle','pedals','pedal inputs','brake pressure'],
  lap:['lap','current lap','lap number','what lap am I on'],
  sector:['sector','current sector'],
  best:['best lap','fastest lap','best time','personal best'],
  last:['last lap','last lap time','previous lap'],
  time:['lap time','current lap time','lap clock'],
  analysis:['analyse my lap','analyze my last lap','compare laps','lap analysis',
    'where did I lose time','where am I losing time','how can I improve',
    'feedback','advice','review my braking','what can I improve','how was my last lap',
    'where did I brake late','where did I brake early','where am I slow',
    'which corner cost me time','how was my braking','am I braking too late','what went wrong','review my lap','why was I slower']
};
const tokens = text => new Set((text.toLowerCase().match(/[a-z]+/g) ?? [])
  .filter(word=>!['my','me','i','am','is','the','a','s','what','in','on','please','tell'].includes(word)));
const training = Object.entries(examples).flatMap(([intent,phrases])=>
  phrases.map(text=>({intent,words:tokens(text)})));
const df = new Map();
for (const {words} of training) for (const word of words) df.set(word,(df.get(word)??0)+1);
const weight = word => Math.log(1+training.length/(df.get(word)??1))**2;
const norm = words => Math.sqrt([...words].reduce((sum,w)=>sum+weight(w),0));
for (const row of training) row.norm = norm(row.words);

export function classify(text) {
  const words = tokens(text), length = norm(words);
  if (!length) return 'unknown';
  let best = .65, intent = 'unknown';
  for (const row of training) {
    let dot = 0;
    for (const w of row.words) if (words.has(w)) dot += weight(w);
    const score = dot / (length*row.norm);
    if (score > best) { best = score; intent = row.intent; }
  }
  return intent;
}

export function reading(intent,s,run) {
  const seconds = ms => (ms/1000).toFixed(3)+' seconds.';
  switch (intent) {
    case 'check': return 'Loud and clear.';
    case 'setup': {
      const report = run.setupReport;
      const item = report?.recommendations[0];
      if (!item) return report?.message ?? 'Waiting for car setup data.';
      return 'Try '+item.setting+' from '+item.current+item.unit+' to '+item.suggested+item.unit+'. '+item.evidence;
    }
    case 'speed': return s.speedKph+' kilometres per hour.';
    case 'gear': return s.gear===-1?'Reverse.':s.gear===0?'Neutral.':'Gear '+s.gear+'.';
    case 'rpm': return s.rpm+' RPM.';
    case 'pedals': return Math.round(s.throttle*100)+' percent throttle, '+Math.round(s.brake*100)+' percent brake.';
    case 'lap': return 'Lap '+s.lap+'.';
    case 'sector': return 'Sector '+s.sector+'.';
    case 'time': return seconds(s.ms);
    case 'best': return run.best ? 'Best valid reference, '+seconds(run.best.ms) : 'No valid reference lap yet.';
    case 'last': {
      const lap = run.record.laps.at(-1);
      return lap ? 'Lap '+lap.lap+', '+seconds(lap.ms)+(lap.valid?'':' Invalid lap.') : 'No completed lap yet.';
    }
    default: return 'Try speed, gear, last lap, or where did I lose time?';
  }
}

// Only compare measured zones from the last completed lap against the
// reference used on that lap. Never ask the language model to invent numbers.
export function observations(lap) {
  if (!lap?.valid) return [];
  return lap.corners.filter(z=>z.sampled && Number.isFinite(z.deltaMs))
    .sort((a,b)=>b.deltaMs-a.deltaMs).slice(0,6).map(z=>{
      const delta = Math.round(z.deltaMs);
      const timing = delta===0?'matched the reference':
        Math.abs(delta)+' milliseconds '+(delta>0?'slower':'faster')+' than the reference';
      const issues = z.errors.filter(e=>['Braking early','Braking late','Throttle early','Throttle late','Wrong gear'].includes(e));
      return 'Lap '+lap.lap+', '+z.zone+', '+timing+'.'+(issues.length?' '+issues.join(', ')+'.':'');
    });
}
