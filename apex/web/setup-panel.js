import { renderPace } from './pace.js';

const labels = {
  waiting:'Waiting for setup',
  learning:'Collecting laps',
  stable:'Keep current setup',
  ready:'Suggested test'
};

export function renderSetupPanel(report) {
  const el = id => document.getElementById('setup-'+id);
  const panel = el('coach');
  renderPace(report?.times,report?.pattern);
  panel.hidden = el('link').hidden = !report;
  const suggestion = report?.status === 'ready' ? report.recommendations[0] : null;
  el('status').textContent = labels[report?.status] ?? '';
  el('message').textContent = report?.message ?? '';
  el('experiment').hidden = !suggestion;
  for (const field of ['setting','evidence','reason','test']) {
    el(field).textContent = suggestion?.[field] ?? '';
  }
  for (const field of ['current','suggested']) {
    el(field).textContent = suggestion ? suggestion[field]+(suggestion.unit ?? '') : '';
  }
}
