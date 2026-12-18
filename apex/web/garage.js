import { debrief, profile } from '../history.js';

const byId = id => document.getElementById(id);
const seconds = ms => Number.isFinite(ms) ? (ms / 1000).toFixed(3) + ' s' : '—';
const signed = (n, unit, digits) => Number.isFinite(n)
  ? (n > 0 ? '+' : '') + n.toFixed(digits) + unit : '—';
const difference = ms => Number.isFinite(ms) ? signed(ms / 1000, ' s', 3) : '—';
const ratio = (value, total) => total ? value + ' / ' + total : '—';

// Use text nodes for all fields, including session data read from browser storage.
function node(tag, ...children) {
  const element = document.createElement(tag);
  element.append(...children);
  return element;
}

function block(tag, className, ...children) {
  const element = node(tag, ...children);
  element.className = className;
  return element;
}

function table(headers, rows) {
  const header = node('tr', ...headers.map(text => node('th', text)));
  const body = rows.map(values => node('tr', ...values.map(value => node('td', value))));
  return block('div', 'table-scroll', node('table', node('thead', header), node('tbody', ...body)));
}

function stats(report, session) {
  const data = [
    ['Best lap', seconds(report.best)], ['Average', seconds(report.average)],
    ['Std. deviation', seconds(report.consistency)], ['Valid laps', report.valid],
    ['Invalid laps', report.invalid],
  ];
  const card = node('article', node('p', [session.circuit, session.source, session.conditions,
    session.setup ? 'Setup ' + session.setup : null, 'Reference ' + seconds(session.referenceMs)]
    .filter(Boolean).join(' · ')), block('dl', 'stats', ...data.map(([label, value]) =>
    block('div', 'stat', node('dt', label), node('dd', value)))));
  const setup = session.carSetup;
  if (setup) {
    const settings = [
      ['Front wing',setup.frontWing], ['Rear wing',setup.rearWing],
      ['On-throttle differential',setup.onThrottle,'%'], ['Off-throttle differential',setup.offThrottle,'%'],
      ['Brake pressure',setup.brakePressure,'%'], ['Front brake bias',setup.brakeBias,'%'],
      ['Engine braking',setup.engineBraking,'%']
    ].filter(([,value])=>Number.isFinite(value));
    if (settings.length) card.append(node('details',node('summary','Car setup for this run'),
      table(['Setting','Value'],settings.map(([name,value,unit=''])=>[name,value+unit]))));
  }
  if (!report.total) card.append(node('p', 'Finish a lap to review this run, or select a saved session.'));
  else if (!report.valid) card.append(node('p', 'No valid laps for comparison.'));
  else card.append(node('p', 'Timing statistics use valid laps. Standard deviation needs at least two.'));
  return card;
}

function lapDetails(lap) {
  const details = node('details', node('summary', 'Lap ' + lap.lap + ' · Inputs and engineer calls'));
  if (lap.corners.length) {
    details.append(table(['Zone', 'Brake', 'Throttle', 'Line', 'Gear', 'Time vs ref.', 'Observation'],
      lap.corners.map(c => [
        c.zone, signed(c.brakeDeltaM, ' m', 1), signed(c.throttleDeltaM, ' m', 1),
        signed(c.lineDeltaM, ' m', 1), signed(c.gearDelta, '', 0), difference(c.deltaMs),
        c.sampled ? c.errors.join(', ') || 'On target' : 'No sample',
      ])), node('p', 'Differences use the reference lap. Positive brake or throttle distance means later input.'));
  }
  const coached = lap.corners.filter(c => typeof c.followed === 'boolean');
  if (coached.length) {
    details.append(node('h3', 'Targeted adjustments'), node('ul', ...coached.map(c =>
      node('li', [c.advice, c.followed ? 'Target met' : 'Target missed',
        'Gain vs previous ' + difference(c.improvementMs)].join(' · ')))));
  }
  if (Array.isArray(lap.calls) && lap.calls.length) {
    details.append(node('h3', 'Generated calls'), node('ul', ...lap.calls.map(call =>
      node('li', seconds(call?.ms) + ' · ' + (call?.text ?? '—')))));
  } else details.append(node('p', 'No calls recorded.'));
  return details;
}

function timing(session, report) {
  const rows = session.laps.map(lap => [
    'L' + lap.lap, seconds(lap.ms), ...[0, 1, 2].map(i => seconds(lap.sectors?.[i])),
    lap.valid ? 'Valid' : 'Invalid',
  ]);
  if (report.sectorBests.length) {
    rows.push(['Best sectors', '—', ...report.sectorBests.map(seconds), 'Valid only']);
  }
  return node('article', node('h2', 'Lap breakdown'),
    table(['Lap', 'Time', 'Sector 1', 'Sector 2', 'Sector 3', 'Status'], rows),
    node('p', 'Sectors split this simulated lap into three equal distances.'),
    ...session.laps.map(lapDetails));
}

function corners(report) {
  return node('article', node('h2', 'Zone comparison'),
    table(['Zone', 'Clean passes', 'Mean vs ref.', 'Latest gain', 'Cue targets met', 'Deviations'],
      report.corners.map(c => [
        c.zone, ratio(c.clean, c.sampled), difference(c.deltaMs), difference(c.improvementMs),
        ratio(c.followed, c.advised), c.sampled ? c.errors.join(', ') || 'None' : 'No sample',
      ])),
    node('p', 'A positive mean gap is slower than the reference. A positive gain is faster than the previous valid pass. Cue matches track inputs against targets. These timing differences cannot isolate the effect of advice.'));
}

function repeats(items) {
  if (!items.length) return node('p', 'No repeated deviations recorded.');
  return node('ul', ...items.map(r => node('li', r.zone + ' · ' + r.error + ' × ' + r.count)));
}

function goals(report) {
  return node('article', node('h2', 'Next run'),
    report.goals.length ? node('ol', ...report.goals.map(goal => node('li', goal)))
      : node('p', report.valid ? 'No adjustments flagged.' : 'Complete a valid lap to set priorities.'),
    node('h3', 'Recurring this run'), repeats(report.recurring));
}

function driverProfile(selected, sessions) {
  const comparable = [selected, ...sessions.filter(s => s.id !== selected.id)].filter(s =>
    s.laps.length && s.circuit === selected.circuit && s.source === selected.source &&
    s.conditions === selected.conditions && s.setup === selected.setup);
  const result = profile(comparable);
  const panel = node('article', node('h2', 'Driver profile'),
    node('p', [selected.circuit, selected.source, result.sessions + ' runs',
      result.valid + ' valid laps'].join(' · ')));
  panel.id = 'profile';
  if (!result.metrics.some(m => m.total)) {
    panel.append(node('p', 'Complete a valid lap to see target matches.'));
    return panel;
  }
  panel.append(node('h3', 'Matches by sampled zone'));
  for (const { name, matched, total } of result.metrics) {
    const meter = node('meter');
    meter.max = total;
    meter.value = matched;
    panel.append(block('label', 'metric', node('span', name), meter, ratio(matched, total)));
  }
  panel.append(node('h3', 'Recurring across the profile'), repeats(result.recurring));
  return panel;
}

export function renderGarage(session, sessions) {
  const picker = byId('sessions');
  const previous = picker.value;
  const runs = [session, ...sessions.filter(s => s.id !== session.id)];
  picker.replaceChildren(...runs.map((run, index) => {
    const title = index ? new Date(run.createdAt).toLocaleString() + ' · ' + run.source : 'Current run';
    const option = node('option', title + ' · ' + run.laps.length + (run.laps.length === 1 ? ' lap' : ' laps'));
    option.value = index ? run.id : '';
    return option;
  }));
  if (runs.slice(1).some(s => s.id === previous)) picker.value = previous;
  picker.onchange = () => {
    const selected = runs[picker.selectedIndex] ?? session;
    const report = debrief(selected);
    const blocks = [stats(report, selected)];
    if (report.total) blocks.push(timing(selected, report));
    if (report.corners.length) blocks.push(corners(report));
    blocks.push(block('div', 'grid', goals(report), driverProfile(selected, runs)));
    byId('garage-view').replaceChildren(...blocks);
  };
  picker.onchange();
}

export function openGarage() {
  const picker = byId('sessions');
  picker.selectedIndex = 0;
  picker.onchange();
  byId('garage-heading').focus({ preventScroll: true });
  byId('debrief').scrollIntoView();
}
