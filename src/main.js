import * as THREE from 'three';
import circuit from './data/interlagos.json';
import './style.css';

const CARS = [
  { name: 'FORMULA ONE', class: 'F1', note: 'Maximum downforce. Instant response.', color: '#ec5b35', power: 920, mass: 800, grip: 1.42, top: 335, ratios: [3.2, 2.5, 2, 1.65, 1.4, 1.2, 1.04, .91] },
  { name: 'GT3', class: 'GT3', note: 'Balanced grip. Built for endurance.', color: '#64c9d0', power: 560, mass: 1280, grip: 1.12, top: 275, ratios: [3.1, 2.3, 1.75, 1.4, 1.17, 1] },
  { name: 'NASCAR', class: 'NASCAR', note: 'Raw power. Heavy through the turns.', color: '#eab455', power: 670, mass: 1540, grip: .94, top: 310, ratios: [2.8, 2.0, 1.5, 1.14, .9] },
];
const $ = s => document.querySelector(s);
const cards = $('#cars');
let selected = 0;
function renderCards() {
  cards.replaceChildren(...CARS.map((car, i) => {
    const button = document.createElement('button');
    button.className = `car-card ${selected === i ? 'selected' : ''}`;
    button.style.setProperty('--car', car.color);
    button.innerHTML = `<span class="car-number">0${i + 1} <span>↗</span></span><span class="car-icon">${car.class === 'F1' ? '⟿' : car.class === 'GT3' ? '▰' : '⬟'}</span><strong>${car.name}</strong><small>${car.note}</small><span class="car-spec">${car.power} HP <i></i> ${car.mass} KG</span>`;
    button.addEventListener('click', () => { selected = i; renderCards(); });
    return button;
  }));
}
renderCards();

const raw = circuit.features[0].geometry.coordinates;
const lon = raw.map(p => p[0]), lat = raw.map(p => p[1]);
const midLon = (Math.min(...lon) + Math.max(...lon)) / 2;
const midLat = (Math.min(...lat) + Math.max(...lat)) / 2;
const metersLon = 111320 * Math.cos(midLat * Math.PI / 180);
const points = raw.map(([x, y]) => new THREE.Vector3((x - midLon) * metersLon, 0, -(y - midLat) * 111320));
const track = new THREE.CatmullRomCurve3(points, true, 'centripetal');
const trackLength = track.getLength();
const samples = track.getSpacedPoints(900);
let renderer, scene, camera, carMesh, roadPoints, run, raf;
const keys = new Set();
const clamp = THREE.MathUtils.clamp;
const format = ms => `${String(Math.floor(ms / 60000)).padStart(2, '0')}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}.${String(Math.floor(ms % 1000)).padStart(3, '0')}`;

function strip(width, color, height = 0) {
  const verts = [], indices = [];
  for (let i = 0; i < samples.length; i++) {
    const p = samples[i], t = track.getTangentAt(i / (samples.length - 1));
    const n = new THREE.Vector3(-t.z, 0, t.x);
    for (const side of [-1, 1]) verts.push(p.x + n.x * width * side, height, p.z + n.z * width * side);
    if (i) { const a = (i - 1) * 2; indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setIndex(indices); geo.computeVertexNormals();
  scene.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide, roughness: 1 })));
}
function initScene() {
  if (renderer) return;
  const canvas = $('#game');
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  scene = new THREE.Scene(); scene.background = new THREE.Color('#1b2a2b');
  camera = new THREE.PerspectiveCamera(52, 1, 1, 3000);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x35433a, 2.3));
  const sun = new THREE.DirectionalLight(0xffffff, 2); sun.position.set(100, 300, 80); scene.add(sun);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(5000, 5000), new THREE.MeshStandardMaterial({ color: '#32473d', roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -1; scene.add(ground);
  strip(17, '#e1ddd1', .01); strip(14, '#252b2e', .04);
  const lineGeo = new THREE.BoxGeometry(28, .08, 2);
  const start = track.getPointAt(0), tangent = track.getTangentAt(0);
  const line = new THREE.Mesh(lineGeo, new THREE.MeshBasicMaterial({ color: '#ffffff' }));
  line.position.copy(start); line.position.y = .11; line.rotation.y = Math.atan2(-tangent.z, tangent.x); scene.add(line);
  carMesh = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(5, 1.8, 9), new THREE.MeshStandardMaterial({ color: CARS[selected].color, metalness: .35, roughness: .32 }));
  body.position.y = 1.3; carMesh.add(body);
  const cockpit = new THREE.Mesh(new THREE.BoxGeometry(3.1, 1.1, 3), new THREE.MeshStandardMaterial({ color: '#10171b', metalness: .4, roughness: .2 }));
  cockpit.position.set(0, 2.4, -1); carMesh.add(cockpit);
  for (const x of [-2.7, 2.7]) for (const z of [-3, 3]) {
    const wheel = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.5, 2.3), new THREE.MeshStandardMaterial({ color: '#0b1011' }));
    wheel.position.set(x, 1, z); carMesh.add(wheel);
  }
  scene.add(carMesh);
  roadPoints = samples.map(p => new THREE.Vector2(p.x, p.z));
  new ResizeObserver(() => { const box = canvas.getBoundingClientRect(); if (!box.width || !box.height) return; renderer.setSize(box.width, box.height, false); camera.aspect = box.width / box.height; camera.updateProjectionMatrix(); }).observe(canvas);
}
function nearestRoad(pos) {
  let closest = Infinity, index = 0;
  for (let i = 0; i < roadPoints.length; i++) { const d = roadPoints[i].distanceToSquared(new THREE.Vector2(pos.x, pos.z)); if (d < closest) { closest = d; index = i; } }
  return { distance: Math.sqrt(closest), progress: index / (roadPoints.length - 1) };
}
function newRun() {
  initScene();
  carMesh.children[0].material.color.set(CARS[selected].color);
  const p = track.getPointAt(.002), t = track.getTangentAt(.002);
  run = { pos: p.clone(), heading: Math.atan2(t.x, -t.z), speed: 0, gear: 1, rpm: 1000, fuel: 100, tire: 100, lap: 1, lapStart: performance.now(), best: Infinity, last: performance.now(), progress: .002, started: performance.now() + 2800, finished: false };
  $('#finish').hidden = true; $('#countdown').textContent = '3';
  cancelAnimationFrame(raf); raf = requestAnimationFrame(frame);
}
function frame(now) {
  const dt = Math.min((now - run.last) / 1000, .05); run.last = now;
  const car = CARS[selected];
  if (now < run.started) $('#countdown').textContent = String(Math.max(1, Math.ceil((run.started - now) / 1000)));
  else $('#countdown').textContent = now < run.started + 650 ? 'GO!' : '';
  if (now >= run.started && !run.finished) {
    const road = nearestRoad(run.pos);
    const offroad = road.distance > 17;
    const throttle = keys.has('w') || keys.has('arrowup');
    const brake = keys.has('s') || keys.has('arrowdown');
    const steer = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
    const speedKmh = run.speed * 3.6;
    const gearMax = car.top * (run.gear / car.ratios.length) * 1.18;
    const torque = clamp(1 - Math.abs(run.rpm - 6500) / 7000, .35, 1);
    const acceleration = throttle ? (car.power / car.mass) * 13 * torque * clamp(1 - speedKmh / Math.max(gearMax, 60), .08, 1) : 0;
    const drag = .012 * run.speed + .00016 * run.speed ** 2;
    run.speed = clamp(run.speed + (acceleration - drag - (brake ? 19 : 0) - (offroad ? 5 : 0)) * dt, 0, car.top / 3.6);
    if (offroad) run.speed = Math.min(run.speed, 32);
    const turnRate = steer * (run.speed / 18) * .35 * car.grip * (offroad ? .5 : 1) / (1 + run.speed / 80);
    run.heading += turnRate * dt;
    run.pos.x += Math.sin(run.heading) * run.speed * dt;
    run.pos.z -= Math.cos(run.heading) * run.speed * dt;
    run.rpm = clamp(900 + speedKmh / Math.max(gearMax, 50) * 7600, 900, 9000);
    run.fuel = Math.max(0, run.fuel - (throttle ? .015 : .003) * dt);
    run.tire = Math.max(0, run.tire - Math.abs(steer) * run.speed * .00005 * dt);
    if (road.progress < .08 && run.progress > .88 && now - run.lapStart > 15000) {
      const lapTime = now - run.lapStart; run.best = Math.min(run.best, lapTime); run.lapStart = now; run.lap++;
      if (run.lap > 3) { run.finished = true; $('#finish').hidden = false; $('#result').textContent = `BEST LAP ${format(run.best)} · ${car.name}`; }
    }
    run.progress = road.progress;
    $('#surface').textContent = offroad ? 'OFF TRACK · SLOW DOWN' : `TRACK · DRY · FUEL ${Math.round(run.fuel)}%`;
  }
  carMesh.position.copy(run.pos); carMesh.rotation.y = -run.heading;
  const behind = new THREE.Vector3(-Math.sin(run.heading) * 55, 62, Math.cos(run.heading) * 55);
  camera.position.lerp(run.pos.clone().add(behind), .08);
  camera.lookAt(run.pos.x, 0, run.pos.z);
  $('#speed').textContent = String(Math.round(run.speed * 3.6)).padStart(3, '0');
  $('#gear').textContent = run.gear;
  $('#rpm').textContent = `${Math.round(run.rpm / 100) * 100} RPM`;
  $('#lap').textContent = `${Math.min(run.lap, 3)} / 3`;
  $('#lap-time').textContent = format(Math.max(0, now - run.lapStart));
  $('#best').textContent = Number.isFinite(run.best) ? format(run.best) : '--:--.---';
  renderer.render(scene, camera);
  raf = requestAnimationFrame(frame);
}
function showRace() { $('#home').hidden = true; $('#race').hidden = false; newRun(); }
$('#start').addEventListener('click', showRace);
$('#again').addEventListener('click', newRun);
$('#reset').addEventListener('click', newRun);
$('#back').addEventListener('click', () => { cancelAnimationFrame(raf); keys.clear(); $('#race').hidden = true; $('#home').hidden = false; });
window.addEventListener('keydown', event => {
  const key = event.key.toLowerCase();
  if (['w','a','s','d','q','e','arrowup','arrowdown','arrowleft','arrowright'].includes(key) && !$('#race').hidden) event.preventDefault();
  keys.add(key);
  if (!run || $('#race').hidden || event.repeat) return;
  if (key === 'e') run.gear = Math.min(CARS[selected].ratios.length, run.gear + 1);
  if (key === 'q') run.gear = Math.max(1, run.gear - 1);
});
window.addEventListener('keyup', event => keys.delete(event.key.toLowerCase()));
window.addEventListener('blur', () => keys.clear());
