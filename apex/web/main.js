import { ReplaySession, demoReference } from '../session.js';
import { loadSessions, saveSession, debrief } from '../history.js';
import { Voice } from '../voice.js';
import { renderGarage, openGarage } from './garage.js';
import { createCharts } from './charts.js';

const el = id => document.getElementById(id);
const reference = demoReference();
const drawCharts = createCharts(reference);
let storage;
try { storage = window.localStorage; } catch { /* private browsing */ }
let sessions = loadSessions(storage);
let run, timer, last, level = 2;
const seconds = ms => (ms/1000).toFixed(3)+' s';
const synth = window.speechSynthesis;
const localVoice = () => synth?.getVoices().find(v => v.localService && /^en/i.test(v.lang));
const voice = new Voice(synth, text => {
  const line = new SpeechSynthesisUtterance(text);
  line.voice = localVoice();
  return line;
});
voice.level = 0;

function draw(s) {
  el('lap').textContent = 'Lap '+s.lap+' / 3';
  el('speed').textContent = Math.round(s.speedKph);
  el('gear').textContent = s.gear;
  for (const field of ['brake','throttle']) el(field).value = s[field];
  drawCharts(run.samples,Math.max(1,run.index));
}

function summary() {
  const r = debrief(run.record);
  el('summary').textContent = [
    'Reference '+seconds(reference.lap.ms),
    r.total ? r.valid+' valid / '+r.total+' completed' : 'No completed laps',
    ...(r.valid ? ['Best '+seconds(r.best)+' · Mean '+seconds(r.average)] : []),
    ...run.record.laps.map(l => 'L'+l.lap+'   '+seconds(l.ms)+' · '+l.corners.flatMap(c=>c.errors).length+' deviations'),
  ].join('\n');
  renderGarage(run.record,sessions);
}

function pause() {
  clearInterval(timer);
  timer = null;
  last = null;
  voice.stop();
  el('run').textContent = run.done ? 'Restart replay' : 'Resume';
  el('message').textContent = run.done ? 'Session complete' : 'Replay paused';
}

function reset() {
  run = new ReplaySession(reference,crypto.randomUUID());
  el('finish-lap').disabled = false;
  el('storage-status').textContent = storage
    ? 'Up to eight sessions saved in this browser after each lap.'
    : 'Browser storage unavailable. Results will only last until reload.';
  draw(run.samples[0]);
  summary();
}

function completeLap() {
  const saved = saveSession(storage,run.record);
  el('storage-status').textContent = saved
    ? 'Saved locally · Eight most recent sessions retained in this browser.'
    : 'Could not save this lap. Current results are available in this tab.';
  sessions = [run.record,...sessions.filter(s => s.id !== run.record.id)].slice(0,8);
  summary();
  if (run.done) {
    el('finish-lap').disabled = true;
    pause();
  }
}

function tick() {
  const {sample,events,finished} = run.step();
  for (const event of events) {
    last = { event, expires: performance.now()+event.seconds*1000 };
    el('message').textContent = event.text;
    voice.play(event);
  }
  if (last && performance.now() >= last.expires) {
    last = null;
    el('message').textContent = 'Monitoring';
  }
  draw(sample);
  if (finished) completeLap();
}

el('run').onclick = () => {
  if (timer) return pause();
  if (run.done) reset();
  el('message').textContent = 'Monitoring';
  timer = setInterval(tick,50);
  el('run').textContent = 'Pause';
};
el('finish-lap').onclick = () => {
  if (run.done) return;
  pause();
  const {sample} = run.finishLap();
  draw(sample);
  el('message').textContent = 'Lap '+sample.lap+' complete';
  completeLap();
};
el('garage').onclick = () => {
  pause();
  const r = debrief(run.record);
  el('message').textContent = 'Garage · '+r.total+' laps complete';
  summary();
  openGarage();
};
document.addEventListener('visibilitychange', () => {
  if (document.hidden && timer) pause();
});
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
  if (e.target.matches("select,input,textarea") || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
  const key = e.key.toLowerCase();
  if (key === 's') openGarage();
  else el(({g:'garage',r:'repeat',c:'intensity',m:'mute'})[key])?.click();
});
reset();
