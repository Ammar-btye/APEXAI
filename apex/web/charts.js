const ranges = {speedKph:400, gear:8, brake:1, throttle:1, delta:4};

function difference(s,trace) {
  if (!trace || s.distance < trace[0].distance) return null;
  let lo = 0, hi = trace.length;
  while (lo < hi) {
    const mid = (lo+hi) >>> 1;
    if (trace[mid].distance < s.distance) lo = mid+1;
    else hi = mid;
  }
  const a = trace[lo-1], b = trace[lo];
  if (!b) return null;
  if (!a || b.distance === s.distance) return (s.ms-b.ms)/1000;
  return (s.ms-a.ms-(b.ms-a.ms)*(s.distance-a.distance)/(b.distance-a.distance))/1000;
}

export function drawCharts(run,s) {
  const ctx = document.querySelector('canvas').getContext('2d');
  const key = document.getElementById('channel').value;
  const trace = run.best?.samples;
  const delta = difference(s,trace);
  document.getElementById('delta').textContent = delta === null ?
    'No comparable time at this distance' : 'Estimated gap to best '+(delta>0?'+':'')+delta.toFixed(3)+' s';
  ctx.clearRect(0,0,700,160);
  ctx.fillStyle = '#35434d';
  for (const y of [8,80,152]) ctx.fillRect(0,y,700,1);
  function plot(samples,color) {
    ctx.beginPath();
    for (const p of samples) {
      const value = key === 'delta' ? difference(p,trace) : p[key];
      if (value === null) continue;
      ctx.lineTo(p.distance/s.length*700,(key === 'delta'?80:152)-value/ranges[key]*144);
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  if (trace) plot(trace,'#8594a1');
  plot(run.samples,'#66f4ce');
}
