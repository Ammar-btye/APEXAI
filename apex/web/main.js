import './car-color.js';
import { featurePublisher, featureSnapshot } from './features-channel.js';
import { setupRadio } from './radio.js';
import { setupCoach } from '../setup-coach.js';
import { renderSetupPanel } from './setup-panel.js';
import { LiveSession, identity } from '../live.js';
import { accountAction, signIn } from './account.js';
import { Voice } from '../voice.js';
import { renderGarage, openGarage } from './garage.js';
import { drawCharts } from './charts.js';
import { tracks, displayTrack, showPosition, setupEngineer, briefing } from './track.js';
import { connectDriver } from './pairing.js';

const el = id => document.getElementById(id);
const radio = setupEngineer();
const features = featurePublisher(window);
el('features').onclick = features.open;
el('guide').onclick = () => el('instructions').showModal();
let enableVoice = false;
let driver, sessions = [];
let run, interrupted, last, timer, expires, level = 2, latest;
const synth = window.speechSynthesis;
const localVoice = () => synth?.getVoices().find(v => v.localService && /^en/i.test(v.lang));
const voice = new Voice(synth, text => {
  const line = new SpeechSynthesisUtterance(text);
  line.voice = localVoice();
  return line;
});
voice.level = 0;
let receivedAt = 0;
const questions = setupRadio(radio,()=>({
  s:performance.now()-receivedAt < 500 ? latest : null,run
}),voice);
el('engineer').addEventListener('click',questions.warm);

function silence() {
  last = null;
  clearTimeout(expires);
  if (!voice.active?.radio) voice.stop();
  el('message').textContent = '';
}
function disconnect(reason) {
  features.clear();
  questions.reset();
  renderSetupPanel(null);
  el('car-key').open = false;
  if (radio.open) radio.close();
  el('preview-link').hidden = false;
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
    const record = run.record;
    el('storage-status').textContent = 'Saving lap…';
    accountAction('save',{id:driver.id,record}).then(({saved})=>{
      if (run?.record === record) el('storage-status').textContent = saved ?
        'Saved to your ApexAI account' : 'Could not save this lap';
    }).catch(()=>{
      if (run?.record === record) el('storage-status').textContent = 'Could not save this lap';
    });
    sessions = [run.record,...sessions.filter(s=>s.id!==run.record.id)].slice(0,8);
  }
  el('summary').textContent = run.record.laps.length+' completed laps\n'+
    (run.best ? 'Best '+(run.best.ms/1000).toFixed(3)+' s · '+run.best.zones.length+' braking zones'
      : 'Waiting for a complete valid lap and setup data');
  const previous = run.record.laps.at(-1);
  el('last-time').textContent = previous ? 'Last lap · '+(previous.ms/1000).toFixed(3)+' s'+
    (previous.valid?'':' · Invalid') : 'Last lap · —';
  renderGarage(run.record,sessions);
}

function receive(s) {
  if (enableVoice && !voice.level && localVoice()) {
    questions.warm();
    voice.level = level;
    el('mute').textContent = 'Mute · M';
  }
  clearTimeout(timer);
  timer = setTimeout(()=>disconnect('Signal lost. Waiting for fresh telemetry.'),2000);
  const changed = !run || run.key !== identity(s) || run.record.conditions !== s.conditions ||
    run.record.setup !== s.setup;
  if (changed) {
    questions.reset();
    if (el('instructions').open) el('instructions').close();
    el('preview-link').hidden = true;
    displayTrack(s.track,s.length);
    silence();
    if (interrupted?.key === identity(s) && interrupted.record.setup === s.setup &&
        interrupted.record.conditions === s.conditions) {
      run = interrupted;
      interrupted = null;
    } else {
      run = new LiveSession(s);
      run.record.driver = driver.id;
      if (s.setup || interrupted?.key !== run.key) interrupted = null;
    }
    el('storage-status').textContent = '';
    el('waiting').hidden = true;
    el('live').hidden = el('nav').hidden = false;
    el('status').textContent = driver.name+' · '+driver.device;
    el('status').classList.add('connected');
    el('circuit').textContent = tracks.get(s.track)?.name ?? run.record.circuit;
    el('mode').textContent = (s.mode === 18?'Time Trial':s.mode>=5 && s.mode<=14?'Qualifying':'F1 25')+' / '+s.conditions;
  }
  // A run can start paused, with a fingerprint but no decoded settings.
  const setupArrived = !run.record.carSetup && !!s.carSetup;
  if (setupArrived) run.record.carSetup = s.carSetup;
  const {events,completed,inactive} = run.ingest(s);
  if (changed || completed || setupArrived) {
    run.setupReport = setupCoach(run.record, run.record.carSetup);
    renderSetupPanel(run.setupReport);
    refresh(completed);
  }
  features.publish(featureSnapshot(run,s,el('circuit').textContent,driver.name));
  if (last && (inactive || latest?.lap !== s.lap || latest.ms > s.ms ||
      (last.event.text === 'Shift up' && (latest.gear !== s.gear || s.throttle < .9)) ||
      (last.event.text === 'Brake' && s.brake > .1) ||
      (last.event.priority === 1 && s.brake > .1))) silence();
  if (s.status === 0 && latest?.status !== 0) openGarage();
  if (inactive && voice.active?.radio) voice.stop();
  receivedAt = performance.now();
  latest = s;
  showPosition(s);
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
    if (event.priority===3 && questions.listening()) questions.reset();
    if (!questions.listening()) voice.play(event);
    clearTimeout(expires);
    expires = setTimeout(silence,event.seconds*1000);
  }
  if (radio.open || changed || events.length || inactive) updateBriefing(inactive);
  drawCharts(run,s);
}
function updateBriefing(inactive) {
  const s = latest;
  const notes = (run.calls ?? []).slice(-4).reverse().map(call =>
    (call.ms/1000).toFixed(1)+' s · '+call.text);
  const context = 'Lap '+s.lap+' / Sector '+s.sector+' / '+(s.valid?'Valid':'Invalid');
  const detail = s.speedKph+' km/h in gear '+el('gear').textContent+' · '+
    Math.round(s.throttle*100)+'% throttle · '+Math.round(s.brake*100)+'% brake input';
  briefing(context,inactive ?? last?.event.text ?? 'Monitoring inputs',detail,
    notes.length ? notes : ['No coaching calls on this lap yet.']);
}
el('engineer').addEventListener('click',()=>updateBriefing(
  latest && !run.samples.length ? el('message').textContent : null));
el('channel').onchange = () => { if (run) drawCharts(run,latest); };
el('garage').onclick = openGarage;
function savePreferences() {
  accountAction('preferences',{voice:enableVoice,intensity:level}).catch(()=>{
    el('storage-status').textContent = 'Voice preferences couldn’t be saved.';
  });
}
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
  enableVoice = !!voice.level;
  if (enableVoice) questions.warm();
  savePreferences();
  el('mute').textContent = voice.level ? 'Mute · M' : 'Enable voice · M';
};
el('intensity').onclick = () => {
  level = 3-level;
  savePreferences();
  if (voice.level) voice.level = level;
  el('intensity').textContent = level === 2 ? 'Full · C' : 'Essential · C';
};
document.addEventListener('keydown', e => {
  if (!run || e.target.matches('select,input,textarea') || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
  const key = e.key.toLowerCase();
  if (key === 's') openGarage();
  else el(({g:'garage',r:'repeat',c:'intensity',m:'mute'})[key])?.click();
});

async function start() {
  const account = await signIn();
  if (!account) return;
  level = account.preferences?.intensity ?? 2;
  enableVoice = !!account.preferences?.voice;
  el('intensity').textContent = level === 2 ? 'Full · C' : 'Essential · C';
  await connectDriver(account, {select:selectDriver,disconnect,receive});
}

function selectDriver(next,history) {
  disconnect('Select a saved device or add a PS5 or PC.');
  interrupted = null;
  voice.level = 0;
  el('mute').textContent = 'Enable voice · M';
  driver = next;
  sessions = history;
  el('garage-view').replaceChildren();
  el('sessions').replaceChildren();
  el('engineer-notes').replaceChildren();
  delete el('engineer-notes').dataset.key;
  el('engineer-call').textContent = '';
  el('engineer-detail').textContent = '';
}

export const ready = start();
