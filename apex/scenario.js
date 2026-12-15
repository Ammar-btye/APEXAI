// Synthetic test windows on the simulator's Interlagos spline. Never use as game markers.
export const zones = [325, 1390, 2310, 2730, 3225].map((apex, i) => ({
  name: 'Zone ' + (i + 1), apex, brakeAt: apex - 100, powerAt: apex + 20,
  gear: [3, 4, 3, 2, 3][i], exit: apex + 120,
}));

export function* simulate(changes, lap = 1) {
  let distance = 0;
  for (let ms = 0; distance < 4309; ms += 50) {
    const zone = zones.find(z => distance <= z.exit + 30);
    const mod = changes[zone?.name] ?? {};
    const relative = distance - (zone?.apex ?? Infinity);
    const braking = relative >= -100 + (mod.brake ?? 0) && relative < -10;
    const power = relative >= 20 + (mod.power ?? 0);
    const speedKph = Math.min(252, 100 + Math.abs(relative) * 1.1)
      - (Math.abs(relative) < 90 ? mod.penalty ?? 0 : 0);
    yield {
      session: 'fixture', lap, ms, distance, speedKph,
      brake: braking ? 0.85 : 0, throttle: power || relative < -130 ? 1 : 0,
      gear: Math.abs(relative) < 50 ? zone.gear + (mod.gear ?? 0) : 7,
      offset: Math.max(0, 1 - Math.abs(relative) / 60) * (mod.line ?? 0),
      valid: true,
    };
    distance += speedKph / 72;
  }
}

export const scenarios = [
  { 'Zone 1': { brake: -25, penalty: 12 }, 'Zone 2': { gear: 1, penalty: 5 },
    'Zone 3': { power: -18, penalty: 7 }, 'Zone 4': { line: 3, penalty: 8 },
    'Zone 5': { brake: 22, penalty: 9 } },
  { 'Zone 1': { brake: -18, penalty: 7 }, 'Zone 3': { power: 22, penalty: 4 } },
  {},
];
