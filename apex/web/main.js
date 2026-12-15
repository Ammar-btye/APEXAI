import { LiveSession, identity } from '../live.js';
import { loadSessions, saveSession } from '../history.js';
import { Voice } from '../voice.js';
import { renderGarage, openGarage } from './garage.js';
import { drawCharts } from './charts.js';

const el = id => document.getElementById(id);
let storage;
try { storage = window.localStorage; } catch { /* private browsing */ }
let sessions = loadSessions(storage).filter(s => s.source === 'live');
let run, interrupted, last, timer, expires, level = 2, latest;
const synth = window.speechSynthesis;
const localVoice = () => synth?.getVoices().find(v => v.localService && /^en/i.test(v.lang));
const voice = new Voice(synth, text => {
  const line = new SpeechSynthesisUtterance(text);
  line.voice = localVoice();
  return line;
});
voice.level = 0;

function silence() {
  last = null;
  clearTimeout(expires);
  voice.stop();
  el('message').textContent = '';
}
function disconnect(reason) {
  clearTimeout(timer);
  silence();
  if (run) {
    run.interrupt();
    interrupted = run;
  }
  run = latest = null;
  el('live').hidden = el('nav').hidden = true;
  el('waiting').hidden = false;
  el('status').textContent = 'Offline';
  el('status').classList.remove('connected');
  el('reason').textContent = reason;
}

function refresh(savedLap) {
  if (savedLap) {
    const saved = saveSession(storage,run.record);
    el('storage-status').textContent = saved ? 'Saved in this browser' : 'Local save unavailable';
    sessions = [run.record,...sessions.filter(s=>s.id!==run.record.id)].slice(0,8);
  }
  el('summary').textContent = run.record.laps.length+' completed laps\n'+
    (run.best ? 'Best '+(run.best.ms/1000).toFixed(3)+' s · '+run.best.zones.length+' braking zones'
      : 'Waiting for a complete valid lap and setup data');
  renderGarage(run.record,sessions);
}

function receive(s) {
  clearTimeout(timer);
  timer = setTimeout(()=>disconnect('Signal lost. Waiting for fresh telemetry.'),2000);
  const changed = !run || run.key !== identity(s) || run.record.conditions !== s.conditions ||
    run.record.setup !== s.setup;
  if (changed) {
    silence();
    if (interrupted?.key === identity(s) && interrupted.record.setup === s.setup &&
        interrupted.record.conditions === s.conditions) {
      run = interrupted;
      interrupted = null;
    } else {
      run = new LiveSession(s);
      if (s.setup || interrupted?.key !== run.key) interrupted = null;
    }
    el('storage-status').textContent = '';
    el('waiting').hidden = true;
    el('live').hidden = el('nav').hidden = false;
    el('status').textContent = 'Connected · F1 25';
    el('status').classList.add('connected');
    el('circuit').textContent = run.record.circuit;
    el('mode').textContent = (s.mode === 18?'Time Trial':s.mode>=5 && s.mode<=14?'Qualifying':'F1 25')+' / '+s.conditions;
  }
  const {events,completed,inactive} = run.ingest(s);
  if (changed || completed) refresh(completed);
  if (last && (inactive || latest?.lap !== s.lap || latest.ms > s.ms ||
      (last.event.text === 'Shift up' && (latest.gear !== s.gear || s.throttle < .9)) ||
      (last.event.text === 'Brake' && s.brake > .1) ||
      (last.event.priority === 1 && s.brake > .1))) silence();
  if (s.status === 0 && latest?.status !== 0) openGarage();
  latest = s;
  el('lap').textContent = 'Lap '+s.lap+' · S'+s.sector+(s.valid?'':' · Invalid');
  el('clock').textContent = (s.ms/1000).toFixed(3)+' s';
  el('distance').textContent = Math.round(s.distance)+' / '+s.length+' m · '+s.rpm+' rpm';
  el('progress').max = s.length;
  el('progress').value = Math.max(s.distance,0);
  el('speed').textContent = s.speedKph;
  el('gear').textContent = s.gear === -1?'R':s.gear || 'N';
  for (const field of ['brake','throttle']) el(field).value = s[field];
  if (!last) el('message').textContent = inactive ?? (s.brake>.1 ? 'Braking · '+Math.round(s.brake*100)+'%' :
    s.throttle>.1 ? 'Throttle · '+Math.round(s.throttle*100)+'%' : 'Coasting');
  for (const event of events) {
    last = { event, expires: performance.now()+event.seconds*1000 };
    el('message').textContent = event.text;
    voice.play(event);
    clearTimeout(expires);
    expires = setTimeout(silence,event.seconds*1000);
  }
  drawCharts(run,s);
}
el('channel').onchange = () => { if (run) drawCharts(run,latest); };
el('garage').onclick = openGarage;
el('repeat').onclick = () => {
  if (last) voice.play({...last.event, seconds:(last.expires-performance.now())/1000});
};
el('mute').onclick = () => {
  voice.stop();
  if (!voice.level && !localVoice()) {
    el('mute').textContent = 'No local English voice · Retry M';
    return;
  }
  voice.level = voice.level ? 0 : level;
  el('mute').textContent = voice.level ? 'Mute · M' : 'Enable voice · M';
};
el('intensity').onclick = () => {
  level = 3-level;
  if (voice.level) voice.level = level;
  el('intensity').textContent = level === 2 ? 'Full · C' : 'Essential · C';
};
document.addEventListener('keydown', e => {
  if (!run || e.target.matches('select,input,textarea') || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
  const key = e.key.toLowerCase();
  if (key === 's') openGarage();
  else el(({g:'garage',r:'repeat',c:'intensity',m:'mute'})[key])?.click();
});

const stream = new EventSource('/telemetry');
stream.onerror = () => disconnect('Local receiver unavailable. Retrying automatically.');
stream.onmessage = e => {
  const {sample,sent,addresses,error,listening} = JSON.parse(e.data);
  if (addresses) el('addresses').textContent = addresses.join('\n') || 'Check Wi-Fi settings';
  if (error) disconnect('UDP receiver unavailable ('+error+'). Retrying automatically.');
  if (listening) el('reason').textContent = 'Waiting for F1 25 telemetry from a console or PC.';
  if (sample && Date.now()-sent < 500) receive(sample);
};
