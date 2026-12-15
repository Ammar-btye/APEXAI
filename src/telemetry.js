// A recorded flying lap is an independent reference, never a source of control inputs.
const sessions = { monza: 9586, interlagos: 9627 };
const base = 'https://api.openf1.org/v1/';

async function query(endpoint, params) {
  const response = await fetch(base + endpoint + '?' + new URLSearchParams(params), {
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error('OpenF1 unavailable');
  return response.json();
}

export async function loadReference(track) {
  const params = { session_key: sessions[track], driver_number: 16 };
  const laps = await query('laps', params);
  const lap = laps.filter(l => l.date_start && !l.is_pit_out_lap && l.lap_duration > 60)
    .sort((a,b) => a.lap_duration - b.lap_duration)[0];
  const start = Date.parse(lap.date_start);
  const samples = await query('car_data', {
    ...params, 'date>': new Date(start).toISOString(),
    'date<': new Date(start + lap.lap_duration * 1000).toISOString(),
  });
  // Integrate measured speed to compare at a common fraction of the circuit.
  let meters = 0, previous = start;
  const trace = samples.map(s => {
    const t = Date.parse(s.date);
    meters += (t - previous) * s.speed / 3600;
    previous = t;
    return [meters, s.speed, s.n_gear, s.rpm];
  });
  if (trace.length < 100 || !(meters > 3800 && meters < 6400)) throw new Error('Incomplete telemetry');
  return { duration: lap.lap_duration, lap: lap.lap_number, trace: trace.map(([d, ...data]) =>
    [Math.round(d / meters * 10000), ...data]) };
}
