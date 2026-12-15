const icons = {
  timer: 'M10 2h4M12 5v2m7-1 1 1m-8 3v4l3 1M20 14a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z',
  cpu: 'M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3',
  globe: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM2 12h20M12 2c6 5 6 15 0 20-6-5-6-15 0-20Z',
  sound: 'M3 9v6h4l5 4V5L7 9ZM16 9q3 3 0 6m3-9q6 6 0 12',
  mute: 'M3 9v6h4l5 4V5L7 9Zm13 1 5 5m0-5-5 5',
  expand: 'M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5',
  left: 'm15 5-7 7 7 7', right: 'm9 5 7 7-7 7', down: 'm6 9 6 6 6-6',
  go: 'M3 12h17m-7-7 7 7-7 7', close: 'M5 5l14 14m0-14L5 19', check:'m4 12 5 5L20 6',
  keyboard: 'M2 5h20v14H2ZM5.5 9h.3m2.9 0H9m2.9 0h.3m2.9 0h.3m2.9 0h.3M5.5 12h.3m2.9 0H9m2.9 0h.3m2.9 0h.3m2.9 0h.3M8 15h8',
  rotate: 'M5 8C1 9 1 14 6 15.5 14 18 22 15 22 12q0-3-5-4M4 12l2 4-4 2M12 3v10',
  zoom: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm5 12 5 5M8 11h6m-3-3v6',
  reset: 'M4 10a8 8 0 1 1 1 7M4 5v5h5',
  camera:'M3 7h4l2-3h6l2 3h4v12H3ZM15.5 13a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0Z',
  pause:'M8 5v14m8-14v14',
};
export const $ = selector => document.querySelector(selector);
export const all = selector => [...document.querySelectorAll(selector)];
export const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[name]}"/></svg>`;
export const tracks = {
  interlagos: {name:'Interlagos', country:'Brazil', km:'4.309'},
  monza: {name:'Monza', country:'Italy', km:'5.793'},
};
export function trackMap(svg, track, race = false) {
  const points = track.path.getSpacedPoints(450);
  const x = points.map(p=>p.x), z = points.map(p=>p.z);
  const dx = Math.max(...x)-Math.min(...x), dz = Math.max(...z)-Math.min(...z);
  const midX = Math.min(...x)+dx/2, midZ = Math.min(...z)+dz/2;
  const {width:w,height:h} = svg.viewBox.baseVal;
  const scale = Math.min((w-14)/dz, (h-14)/dx);
  const project = p => [(w/2-(p.z-midZ)*scale).toFixed(2), (h/2+(p.x-midX)*scale).toFixed(2)];
  const d = 'M'+points.map(project).join('L')+'Z';
  svg.innerHTML = (race ? `<path d="${d}" stroke="#17191dcc" stroke-width="8"/>` : '') +
    `<path d="${d}" stroke="currentColor" stroke-width="${race ? 3 : 3.5}"/>`;
  const dots = new Map();
  return (drivers, id) => {
    for (const [key,dot] of dots) if (!drivers.some(r=>r.id===key)) {dot.remove();dots.delete(key);}
    for (const driver of drivers) {
      if (!dots.has(driver.id)) {
        const dot = document.createElementNS(svg.namespaceURI, 'circle');
        dot.setAttribute('r', driver.id===id ? 6 : 4);
        dot.setAttribute('stroke', '#16181b');
        dot.setAttribute('stroke-width', 1.6);
        dot.setAttribute('fill', driver.id===id ? '#ff4927' : 'white');
        dots.set(driver.id, dot);
        if (driver.id===id) svg.append(dot);
        else svg.insertBefore(dot, svg.children[2] || null);
      }
      const [x,y] = project(driver.state);
      dots.get(driver.id).setAttribute('cx',x);
      dots.get(driver.id).setAttribute('cy',y);
    }
  };
}
export function clock(seconds) {
  if (!Number.isFinite(seconds)) return '–:––.–––';
  const t = Math.floor(Math.max(0,seconds)*1000);
  return Math.floor(t/60000)+':'+String(Math.floor(t/1000)%60).padStart(2,'0')+'.'+String(t%1000).padStart(3,'0');
}
