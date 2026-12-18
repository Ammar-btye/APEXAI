import { LiveSession } from '../live.js';
import { simulate } from '../scenario.js';
import { setupCoach } from '../setup-coach.js';

const carSetup = {frontWing:25,rearWing:22,onThrottle:65,offThrottle:50,brakePressure:100,brakeBias:55,engineBraking:50};
const base = {track:16,mode:18,length:4309,setup:'demo',carSetup,conditions:'Clear',status:1};

// Finish each synthetic lap at the same rollover used by the live receiver.
// The demo varies the input traces only. The coach sees the same data as in a live run.
const runs = [
  [{power:22,penalty:10},{power:18,penalty:8}],
  [{penalty:9,corrections:true},{penalty:12,corrections:true}],
  [{},{}]
];
export function* demoReports(index=0) {
  const run = new LiveSession(base);
  let lastMs = 0;
  for (let lap=1;lap<=4;lap++) {
    const input = runs[index][lap-2] ?? {};
    for (const s of simulate({'Zone 1':input},lap)) {
      const steering = input.corrections && s.brake && s.distance<325
        ? (s.distance<250 || s.distance>280 ? .3 : -.3) : 0;
      run.ingest({...s,...base,steering,lastMs});
      if (s.ms===0) yield setupCoach(run.record);
      if (lap===4) return;
      lastMs = s.ms+50;
    }
  }
}

export function startDemo(render) {
  const el = id=>document.getElementById(id);
  document.title = 'Car setup demo · ApexAI';
  document.querySelector('h1').textContent = 'Car setup demo';
  el('demo-controls').hidden = false;
  const stages = ['Setting the reference','First comparison','Second comparison','Three laps complete'];
  let reports, timer, step, runIndex = 0;
  function advance() {
    clearTimeout(timer);
    const report = reports.next().value;
    if (!report) return;
    render({report,carSetup,circuit:'Interlagos',driver:'Demo driver',mode:'Time Trial',
      conditions:'Clear',lap:Math.min(step+1,3)});
    el('connection').textContent = 'Simulated';
    el('connection').classList.remove('connected');
    el('demo-stage').textContent = stages[step];
    el('advance').disabled = step===3;
    if (++step<4) timer = setTimeout(advance,2000);
  }
  function restart() {
    reports = demoReports(runIndex);
    runIndex = (runIndex+1)%runs.length;
    step = 0;
    advance();
  }
  el('restart').onclick = restart;
  el('advance').onclick = advance;
  restart();
}
