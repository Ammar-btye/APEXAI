import venues from './circuits.json' with { type: 'json' };

// The three reverse configurations use the same outlines in the opposite direction.
export const tracks = new Map(venues.map(t => [t.id,t]));
for (const [id,base] of [[39,7],[40,17],[41,26]]) {
  const track = tracks.get(base);
  tracks.set(id,{...track,id,name:track.name+' · Reverse',points:[...track.points].reverse()});
}

const el = id => document.getElementById(id);
const midpoint = (a,b) => a.map((v,i)=>Math.round((v+b[i])/2));

// Keep telemetry in course coordinates. Rotate all visible geometry together
// when the viewport and the circuit have different long axes.
function fitMap(map, wide) {
  const layer = map.querySelector('.circuit-layer');
  if (!layer) return;
  const [w,h] = map.dataset.bounds.split(' ').map(Number);
  const rotate = wide !== (w > h);
  const [width,height] = rotate ? [h,w] : [w,h];
  layer.setAttribute('transform',rotate ? 'translate('+h+' 0) rotate(90)' : 'rotate(0)');
  map.setAttribute('viewBox',[-35,-35,width+70,height+70].join(' '));
}

const mapObserver = typeof ResizeObserver === 'undefined' ? null :
  new ResizeObserver(entries => {
    for (const {target,contentRect} of entries) {
      fitMap(target, contentRect.width >= contentRect.height);
    }
  });

function outline(track) {
  // Rotate the Melbourne outline to put the pit straight along the bottom.
  const points = track.points.slice(0,-1).map(([x,y]) => track.id === 0 ? [x+y,y-x] : [x,y]);
  const xs = points.map(p=>p[0]), ys = points.map(p=>p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys);
  const width = Math.max(...xs)-x0, height = Math.max(...ys)-y0;
  const scale = 1000/Math.max(width,height);
  const screen = points.map(([x,y])=>[Math.round((x-x0)*scale),Math.round((y-y0)*scale)]);
  const start = screen[0];
  const path = ['M'+start+' L'+midpoint(start,screen[1])];
  const arrows = [];
  for (let i=1;i<screen.length;i++) {
    path.push('Q'+screen[i]+' '+midpoint(screen[i],screen[(i+1)%screen.length]));
    const [x,y] = screen[i-1], [u,v] = screen[i];
    if (i > 1 && Math.hypot(u-x,v-y) > 60) {
      arrows.push({x:(x+u)/2,y:(y+v)/2,angle:Math.atan2(v-y,u-x)*180/Math.PI,
        length:Math.hypot(u-x,v-y)});
    }
  }
  const direction = [];
  for (const a of arrows.sort((a,b)=>b.length-a.length)) {
    if (direction.length === 3) break;
    if (Math.hypot(a.x-start[0],a.y-start[1]) < 90 ||
        direction.some(b=>Math.hypot(b.x-a.x,b.y-a.y)<220)) continue;
    direction.push(a);
  }
  const map = el('outline');
  map.dataset.bounds = [width*scale,height*scale].join(' ');
  map.setAttribute('aria-label',track.name+' circuit layout with start and finish');
  // All geometry is numeric and bundled with the app.
  map.innerHTML = `
    <defs>
      <path id="course" d="${path.join('')}Z"/>
      <pattern id="checks" width="12" height="12" patternUnits="userSpaceOnUse">
        <rect width="12" height="12" fill="white"/>
        <path d="M0 0h6v6H0zM6 6h6v6H6z" fill="black"/>
      </pattern>
    </defs>
    <g class="circuit-layer">
    <g fill="none" stroke-linejoin="round">
      <use href="#course" stroke="#aeb5be" stroke-width="32"/>
      <use href="#course" stroke="white" stroke-width="27"/>
      <use href="#course" stroke="#17191d" stroke-width="20"/>
    </g>
    ${direction.map(a=>`<path transform="translate(${a.x} ${a.y}) rotate(${a.angle})"
      fill="#e10600" d="M-15 -8h12L7 0-3 8h-12l10-8z"/>`).join('')}
    <g transform="translate(${start})">
      <rect x="-26" y="-20" width="52" height="40" rx="5" fill="#e10600"/>
      <rect x="-18" y="-12" width="36" height="24" fill="url(#checks)"/>
    </g>
    <circle id="position" hidden r="21" stroke="white" stroke-width="7" fill="currentColor"/>
    </g>
  `;
  fitMap(map,!map.clientHeight || map.clientWidth >= map.clientHeight);
  mapObserver?.observe(map);
}

export function displayTrack(id, length) {
  const t = tracks.get(id);
  el('flag').hidden = !t;
  el('country').textContent = t?.country ?? 'F1 25';
  el('venue').textContent = t?.name ?? 'Track '+id;
  el('outline').toggleAttribute('hidden',!t);
  document.querySelector('.key').hidden = !t;
  if (!t) {
    el('track-detail').textContent = 'Map unavailable for this track';
    el('outline').replaceChildren();
    return;
  }
  el('flag').dataset.country = t.code;
  el('track-detail').textContent = t.city+' / '+((length || t.length)/1000).toFixed(3)+' km';
  outline(t);
}

export function showPosition(sample) {
  const { distance, length, lap, sector, ms } = sample;
  const unavailable = sample.spectator ? 'Spectating' : sample.status === 0 ? 'In garage' :
    sample.pit ? 'Pit lane' : null;
  const state = unavailable || (sample.paused ? 'Paused' : 'Live timing');
  el('map-state').textContent = state;
  const seconds = String(Math.floor(ms/1000)%60).padStart(2,'0');
  el('map-time').textContent = Math.floor(ms/60000)+':'+seconds+'.'+String(ms%1000).padStart(3,'0');
  el('map-lap').textContent = 'Lap '+lap+' · S'+sector+' · '+Math.round(distance)+' m';

  const path = el('course'), marker = el('position');
  // Negative lap distances locate the car before the timing line. The receiver
  // also allows up to ten metres beyond the line as the game rolls the lap over.
  const valid = length > 0 && Number.isFinite(distance) && distance >= -length && distance <= length+10;
  const visible = !unavailable && valid && !!path?.getTotalLength;
  el('car-key').hidden = !visible;
  marker?.toggleAttribute('hidden',!visible);
  if (!visible) {
    el('car-key').open = false;
    return;
  }
  const metres = distance < 0 ? distance+length : distance%length;
  const p = path.getPointAtLength(metres/length*path.getTotalLength());
  marker.setAttribute('cx',p.x);
  marker.setAttribute('cy',p.y);
}

export function setupEngineer() {
  const dialog = document.createElement('dialog');
  dialog.id = 'radio-panel';
  dialog.setAttribute('aria-labelledby','engineer-title');
  dialog.innerHTML = `
    <div class="drawer-head">
      <h2 id="engineer-title">AI Engineer</h2>
      <form method="dialog"><button class="close" aria-label="Close AI Engineer">×</button></form>
    </div>
    <div class="briefing">
      <div class="label" id="engineer-context"></div>
      <p id="engineer-call" aria-live="polite"></p>
      <p id="engineer-detail"></p>
    </div>
    <div class="briefing"><h3>Session notes</h3><ul id="engineer-notes"></ul></div>`;
  document.body.append(dialog);
  el('engineer').onclick = () => dialog.showModal();
  dialog.onclick = e => {
    if (e.target === dialog && e.clientX < dialog.getBoundingClientRect().left) dialog.close();
  };
  return dialog;
}

export function briefing(context,call,detail,notes) {
  if (el('engineer-context').textContent !== context) el('engineer-context').textContent = context;
  if (el('engineer-call').textContent !== call) el('engineer-call').textContent = call;
  el('engineer-detail').textContent = detail;
  const list = el('engineer-notes');
  const key = notes.join('\n');
  if (key !== list.dataset.key) {
    list.dataset.key = key;
    list.replaceChildren(...notes.map(note=>{
      const item = document.createElement('li');
      item.textContent = note;
      return item;
    }));
  }
}
