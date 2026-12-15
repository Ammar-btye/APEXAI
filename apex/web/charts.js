import { createTrack } from '../../src/circuit.js';
import { lengthM, timeAt } from '../session.js';

const channels = {
  speedKph: [0,300,1,'km/h'], brake: [0,100,100,'%'], throttle: [0,100,100,'%'],
  gear: [0,8,1,'gear'], offset: [-4,4,1,'m'], delta: [-2,2,1,'s'],
};

export function createCharts(reference) {
  const track = createTrack();
  const points = track.path.getSpacedPoints(500);
  const xs = points.map(p => p.x), ys = points.map(p => p.z);
  const x0 = Math.min(...xs), y0 = Math.min(...ys);
  const w = Math.max(...xs)-x0, h = Math.max(...ys)-y0;
  const scale = Math.min(450/w,260/h);
  function xy(d) {
    const p = track.path.getPointAt(d / lengthM);
    return [250+(p.x-x0-w/2)*scale,155+(p.z-y0-h/2)*scale];
  }
  const curve = (from,to,n) => Array.from({length:n+1},(_,i) =>
    xy(from+(to-from)*i/n).join(',')).join(' ');
  const svg = document.querySelector('.map svg');
  svg.innerHTML =
    `<polyline points="${curve(0,lengthM,500)}" fill="none" stroke="#526574" stroke-width="7"/>` +
    reference.zones.map((z,i) => {
      const [x,y] = xy(z.apex);
      return `<polyline points="${curve(z.brakeAt,z.apex,24)}" fill="none" stroke="#fa7865" stroke-width="7"/>
        <g role="button" tabindex="0" aria-label="Show Zone ${i+1} marker" data-index="${i}" style="cursor:pointer">
          <circle cx="${x}" cy="${y}" r="12" fill="#fcd083"/>
          <text x="${x}" y="${y+5}" text-anchor="middle" fill="#101921" font-size="14" font-weight="bold">${i+1}</text>
        </g>`;
    }).join('') + '<circle id="car" r="7" fill="#66f4ce" stroke="white" pointer-events="none"/>';
  const marker = document.getElementById('marker-info');
  function showZone(i) {
    const z = reference.zones[i];
    marker.textContent = z.name+' · Brake at '+Math.round(z.brakeAt)+' m ('+Math.round(z.apex-z.brakeAt)+' m before apex) · Gear '+z.gear;
  }
  for (const g of svg.querySelectorAll('g')) {
    g.onclick = () => showZone(Number(g.dataset.index));
    g.onpointerenter = g.onclick;
    g.onkeydown = event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        g.onclick();
      }
    };
  }
  showZone(0);
  const car = document.getElementById('car');
  const canvas = document.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const channel = document.getElementById('channel');
  const trace = reference.lap.samples;
  const delta = s => (s.ms - timeAt(trace,s.distance))/1000;
  let current, cursor;
  const times = new WeakMap();
  function draw(samples,count) {
    current = {samples,count};
    const sample = samples[count-1];
    const [x,y] = xy(sample.distance);
    car.setAttribute('cx',x);
    car.setAttribute('cy',y);
    const key = channel.value;
    const [min,max,factor,unit] = channels[key];
    const px = d => 48 + d/lengthM*650;
    const py = value => 146-(value-min)/(max-min)*132;
    ctx.clearRect(0,0,700,160);
    ctx.font = '16px monospace';
    ctx.fillStyle = '#9daeba';
    for (const v of [min,(min+max)/2,max]) {
      ctx.fillText(String(v),2,py(v)+5);
      ctx.fillRect(48,py(v),650,1);
    }
    function value(s) {
      if (key !== 'delta') return s[key]*factor;
      if (!times.has(s)) times.set(s,delta(s));
      return times.get(s);
    }
    function plot(data,n,color) {
      ctx.beginPath();
      for (let i=0;i<n;i++) ctx.lineTo(px(data[i].distance),py(value(data[i])));
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    plot(trace,trace.length,'#8594a1');
    plot(samples,count,'#66f4ce');
    const label = document.getElementById('delta');
    if (cursor != null) {
      const d = Math.min(cursor,sample.distance);
      const a = samples.find(s=>s.distance>=d);
      const b = trace.find(s=>s.distance>=d) ?? trace.at(-1);
      ctx.fillRect(px(d),0,1,160);
      const format = s => value(s).toFixed(key === 'delta' || key === 'offset' ? 2 : 0);
      label.textContent = Math.round(d)+' m · Driver '+format(a)+' / Ref '+format(b)+' '+unit;
    } else {
      const diff = delta(sample);
      label.textContent = 'Estimated delta '+(diff>0?'+':'')+diff.toFixed(3)+' s · '+Math.round(sample.distance)+' m';
    }
  }
  channel.onchange = () => draw(current.samples,current.count);
  canvas.onpointermove = event => {
    const bounds = canvas.getBoundingClientRect();
    cursor = Math.max(0,((event.clientX-bounds.left)*700/bounds.width-48)/650*lengthM);
    draw(current.samples,current.count);
  };
  canvas.onpointerleave = () => {
    cursor = null;
    draw(current.samples,current.count);
  };
  return draw;
}
