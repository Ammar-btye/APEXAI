import { renderPace } from './pace.js';

const byId = id => document.getElementById(id);
const labels = {
  waiting:'Waiting for setup',
  learning:'Collecting laps',
  stable:'Keep current setup',
  ready:'Suggested test'
};

function write(element, value) {
  const text = String(value ?? '—');
  if (element.textContent !== text) element.textContent = text;
}

export function renderFeatures(snapshot) {
  const {report,carSetup,circuit,conditions,lap,mode,driver,paused} = snapshot ?? {};
  const online = !!snapshot;
  byId('waiting').hidden = online;
  byId('features-live').hidden = !online;
  const connection = byId('connection');
  connection.classList.toggle('connected',online && !paused);
  write(connection,!online ? 'Offline' : paused ? 'Paused' : 'Live');
  write(byId('circuit'),circuit);
  write(byId('conditions'),conditions);
  write(byId('lap'),Number.isInteger(lap) && lap > 0 ? 'Lap '+lap : null);
  write(byId('mode'),mode);
  write(byId('driver'),driver);

  const candidate = report?.status === 'ready' && report.recommendations?.[0];
  const target = {'On-throttle differential':'onThrottle','Off-throttle differential':'offThrottle'}[candidate?.setting];
  let suggestion = null;
  for (const row of byId('settings-body').querySelectorAll('tr')) {
    const key = row.dataset.setting;
    const unit = key === 'frontWing' || key === 'rearWing' ? '' : '%';
    const current = carSetup?.[key];
    const valid = Number.isFinite(current) && current >= 0 && current <= (unit ? 100 : 50);
    // Never display a prior run's target against a new setup.
    const changed = valid && target === key &&
      candidate.current === current && Number.isFinite(candidate.suggested);
    if (changed) suggestion = candidate;
    row.classList.toggle('changed',changed);
    write(row.querySelector('.current'),valid ? current+unit : null);
    write(row.querySelector('.suggested'),changed ? candidate.suggested+unit : null);
  }

  const state = !carSetup || !Object.hasOwn(labels,report?.status) ||
    (report.status === 'ready' && !suggestion) ? 'waiting' : report.status;
  const count = state !== 'waiting' && Number.isInteger(report.laps) ? Math.max(0,Math.min(3,report.laps)) : 0;
  const times = state === 'waiting' ? [] : report.times ?? [];
  renderPace(times,report?.pattern);
  write(byId('lap-count'),count+' / 3');
  byId('lap-progress').value = count;
  write(byId('setup-status'),labels[state]);
  write(byId('setup-message'),state === report?.status && report.message ||
    'Waiting for current setup data from F1 25.');
  byId('setup-experiment').hidden = !suggestion;
  for (const field of ['setting','evidence','reason','test']) {
    write(byId('setup-'+field),suggestion?.[field] ?? '');
  }
  for (const field of ['current','suggested']) {
    write(byId('setup-'+field),suggestion ? suggestion[field]+(suggestion.unit ?? '') : '');
  }
}
