import * as THREE from 'three';
import interlagos from './data/interlagos.json' with { type: 'json' };
import monza from './data/monza.json' with { type: 'json' };

const venues = {
  interlagos: { data: interlagos, halfWidth: 7.4, pitSide: -1, name: 'INTERLAGOS', city: 'SÃO PAULO', accent: '#f2c638', standLocations: [.076,.165,.342,.512,.725,.876], curb: ['#128454', '#eed548', '#f1ede1'] },
  monza: { data: monza, halfWidth: 7, pitSide: 1, name: 'MONZA', city: 'AUTODROMO NAZIONALE', accent: '#e34833', standLocations: [.112,.236,.335,.586,.789,.925], curb: ['#d7513f', '#f3eee0'] },
};

export function createTrack(id = 'interlagos') {
  const venue = venues[id];
  if (!venue) throw new RangeError('Unknown circuit ' + id);
  const feature = venue.data.features[0];
  const coords = feature.geometry.coordinates;
  const [originX, originY] = coords[0];
  const lonScale = 111320 * Math.cos(THREE.MathUtils.degToRad(originY));
  const points = [];
  for (const [lon, lat] of coords) {
    const point = new THREE.Vector3((lon - originX) * lonScale, 0, (originY - lat) * 111320);
    if (!points.length || point.distanceToSquared(points.at(-1)) > .01) points.push(point);
  }
  if (points[0].distanceToSquared(points.at(-1)) < .01) points.pop();
  const path = new THREE.CatmullRomCurve3(points, true, 'centripetal');
  path.arcLengthDivisions = 8192;
  const scale = feature.properties.length / path.getLength();
  points.forEach(point => point.multiplyScalar(scale));
  path.updateArcLengths();
  const length = path.getLength();
  const limits = distance => {
    const d = THREE.MathUtils.euclideanModulo(distance + length / 2, length) - length / 2;
    const blend = THREE.MathUtils.smoothstep(d, 146, 225) + 1 - THREE.MathUtils.smoothstep(d, -286, -214);
    const u = d / length * Math.PI * 2;
    return [-1, 1].map(side => THREE.MathUtils.lerp(
      venue.halfWidth + (side === venue.pitSide ? 2.7 : 7),
      venue.halfWidth + 10 + 5 * Math.sin(u * 6 + side) + 3 * Math.cos(u * 4 + side * 3),
      blend
    ));
  };
  return { id, path, length, halfWidth: venue.halfWidth, limits };
}

function randomGenerator(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext('2d');
}
function texture(ctx, repeat = false) {
  const map = new THREE.CanvasTexture(ctx.canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  if (repeat) map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;
  return map;
}

// Tileable value noise provides broad cloud shapes and variation within the grass.
const noiseTable = new Float32Array(256 * 256);
const noiseRandom = randomGenerator(1972);
for (let i = 0; i < noiseTable.length; i++) noiseTable[i] = noiseRandom();
function noise(x, y, period = 256) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const a = xi % period & 255, b = yi & 255, c = (xi + 1) % period & 255, d = (yi + 1) & 255;
  let u = x - xi, v = y - yi;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const top = noiseTable[a + b * 256] * (1 - u) + noiseTable[c + b * 256] * u;
  const bottom = noiseTable[a + d * 256] * (1 - u) + noiseTable[c + d * 256] * u;
  return top * (1 - v) + bottom * v;
}
function skyTexture() {
  const w = 2048, h = 640;
  const ctx = makeCanvas(w, h), pixels = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const altitude = Math.max(0, .5 - y / h) * 2;
    const blend = Math.pow(altitude, .57);
    const row = 1 / (.22 + altitude);
    for (let x = 0; x < w; x++) {
      const u = x / w;
      let cloud = 0;
      if (altitude > 0) for (let i = 0; i < 6; i++) {
        const frequency = 1 << i;
        cloud += noise(u * 12 * frequency, row * 5 * frequency + 17, 12 * frequency) / (2 << i);
      }
      const density = THREE.MathUtils.smoothstep(cloud, .49, .69);
      cloud = density * THREE.MathUtils.smoothstep(altitude, 0, .06) * .76;
      const idx = (y * w + x) * 4;
      pixels.data[idx] = (211 - 143 * blend) * (1 - cloud) + (234 + density * 18) * cloud;
      pixels.data[idx + 1] = (222 - 79 * blend) * (1 - cloud) + (237 + density * 13) * cloud;
      pixels.data[idx + 2] = (223 - 23 * blend) * (1 - cloud) + (238 + density * 9) * cloud;
      pixels.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(pixels, 0, 0);
  const map = texture(ctx);
  map.mapping = THREE.EquirectangularReflectionMapping;
  return map;
}
function surfaceTexture(type, rng) {
  const ctx = makeCanvas(256, 256), img = ctx.createImageData(256, 256);
  const base = type === 'grass' ? [109, 130, 68] : type === 'gravel' ? [177, 157, 128] : [79, 81, 82];
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    const i = (x + 256 * y) * 4;
    const grain = (rng() - .5) * (type === 'grass' ? 32 : 23);
    const patches = (noise(x / 32, y / 32, 8) - .5) * (type === 'grass' ? 33 : 8);
    for (let k = 0; k < 3; k++) img.data[i + k] = base[k] + patches + grain;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  if (type === 'asphalt') {
    ctx.strokeStyle = 'rgba(31,34,35,.12)';
    for (let i = 0; i < 180; i++) {
      const x = rng() * 256, y = rng() * 256;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + rng(), y + 3 + rng() * 16); ctx.stroke();
    }
  }
  return texture(ctx, true);
}

function pointOn(track, distance) {
  const u = THREE.MathUtils.euclideanModulo(distance / track.length, 1);
  const p = track.path.getPointAt(u), t = track.path.getTangentAt(u);
  const n = new THREE.Vector3(-t.z, 0, t.x);
  return { p, t, n, yaw: Math.atan2(-n.z, n.x) };
}
function place(frame, lateral, height, forward = 0) {
  return new THREE.Vector3(frame.p.x + frame.n.x * lateral + frame.t.x * forward, height, frame.p.z + frame.n.z * lateral + frame.t.z * forward);
}

// Frame boxes have local +X on the driver's right and local -Z along the circuit.
class SceneryBatch {
  constructor(scene) {
    this.scene = scene;
    this.batches = new Map();
    this.cube = new THREE.BoxGeometry();
    this.plane = new THREE.PlaneGeometry();
    this.solid = new THREE.MeshStandardMaterial({ roughness: .84 });
    this.object = new THREE.Object3D();
  }
  add(geometry, material, position, scale, yaw, color, roll = 0) {
    let batch = this.batches.get(material);
    if (!batch) {
      batch = { geometry, matrices: [], colors: [] };
      this.batches.set(material, batch);
    }
    this.object.position.copy(position);
    this.object.scale.set(...scale);
    this.object.rotation.set(0, yaw, roll, 'YXZ');
    this.object.updateMatrix();
    batch.matrices.push(this.object.matrix.clone());
    batch.colors.push(color);
  }
  box(f, x, y, z, w, h, l, color, roll = 0) {
    this.add(this.cube, this.solid, place(f, x, y, z), [w, h, l], f.yaw, color, roll);
  }
  face(f, lateral, y, forward, w, h, direction, material) {
    this.add(this.plane, material, place(f, lateral, y, forward), [w, h, 1], Math.atan2(direction.x, direction.z), '#ffffff');
  }
  flush() {
    const color = new THREE.Color();
    for (const [material, batch] of this.batches) {
      const mesh = new THREE.InstancedMesh(batch.geometry, material, batch.matrices.length);
      batch.matrices.forEach((matrix, i) => {
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, color.set(batch.colors[i]));
      });
      mesh.computeBoundingSphere();
      this.scene.add(mesh);
    }
    this.batches.clear();
  }
}

function stripMesh(scene, segments, material, vertex) {
  const positions = [], colors = [], uvs = [], indices = [];
  segments.forEach((segment, i) => {
    const { frame, d } = segment;
    const edges = vertex(segment, i);
    const start = positions.length / 3;
    for (const [offset, height, shade, u] of edges) {
      const p = place(frame, offset, height);
      positions.push(p.x, p.y, p.z); uvs.push(u, d / 12);
      colors.push(shade, shade, shade);
    }
    if (i > 0) for (let j = 0; j < edges.length - 1; j++) {
      const a = start + j - edges.length, b = start + j;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  scene.add(new THREE.Mesh(geometry, material));
}

function createLabel(text, opts = {}) {
  const ctx = makeCanvas(1024, 128);
  ctx.fillStyle = opts.bg || '#122b32';
  ctx.fillRect(0, 0, 1024, 128);
  ctx.fillStyle = opts.accent || '#e7452f';
  for (let i = 0; i < 3; i++) {
    ctx.beginPath(); ctx.moveTo(40 + i * 24, 32); ctx.lineTo(58 + i * 24, 32); ctx.lineTo(34 + i * 24, 96); ctx.lineTo(16 + i * 24, 96); ctx.fill();
  }
  ctx.fillStyle = opts.ink || '#f6f4e9';
  ctx.font = 'italic 900 80px Arial, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, 552, 69, 835);
  return new THREE.MeshBasicMaterial({ map: texture(ctx) });
}
function numberLabel(value) {
  const ctx = makeCanvas(128, 80);
  ctx.fillStyle = '#e9eae2'; ctx.fillRect(0, 0, 128, 80);
  ctx.fillStyle = '#152129'; ctx.font = '900 59px Arial';
  ctx.textAlign = 'center'; ctx.fillText(String(value), 64, 61);
  return new THREE.MeshBasicMaterial({ map: texture(ctx) });
}

function crowdMaterial(rng) {
  const ctx = makeCanvas(1024, 80);
  const clothes = ['#f3e6c6','#223d4b','#efc835','#ae2b22','#46829a','#f8f1e4','#21455d','#a8bcaf','#ef6e36','#384852','#376047'];
  for (let i = 0; i < 86; i++) {
    const x = i * 12 + rng() * 4, y = 17 + rng() * 22;
    ctx.fillStyle = '#343a39'; ctx.fillRect(x - 3, y + 22, 6, 23);
    ctx.fillStyle = clothes[Math.floor(rng() * clothes.length)];
    ctx.beginPath(); ctx.ellipse(x, y + 15, 5.5, 12, -.05 + rng() * .1, 0, 7); ctx.fill();
    ctx.fillStyle = ['#bd8964','#edc4a0','#a37351','#d8a47e'][i % 4];
    ctx.beginPath(); ctx.arc(x, y, 3.8, 0, 7); ctx.fill();
    ctx.fillStyle = '#453a32'; ctx.fillRect(x - 3.7, y - 3.6, 7.4, 2);
  }
  return new THREE.MeshBasicMaterial({ map: texture(ctx), alphaTest: .4, side: THREE.DoubleSide });
}
function meshFence() {
  const ctx = makeCanvas(64, 64);
  ctx.strokeStyle = '#939b99'; ctx.lineWidth = 1.6;
  for (let i = -64; i <= 64; i += 16) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + 64, 64); ctx.moveTo(i, 64); ctx.lineTo(i + 64, 0); ctx.stroke();
  }
  const map = texture(ctx, true); map.repeat.set(7, 4);
  return new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide, transparent: true, opacity: .38, depthWrite: false });
}

function addRacingSurface(scene, batch, track, sections, venue, rng) {
  const width = track.halfWidth;
  const asphalt = surfaceTexture('asphalt', rng), gravel = surfaceTexture('gravel', rng);
  const pavement = new THREE.MeshStandardMaterial({ map: asphalt, vertexColors: true, roughness: .93 });
  stripMesh(scene, sections, pavement, ({ d, bend }) => {
    const rubber = THREE.MathUtils.clamp(bend * 155, -1, 1) * width * .28 + Math.sin(d * .008) * .55;
    return [
      [-width, .018, 1.03, 0], [-width + 1.1, .018, 1.04, .15],
      [rubber - 2.65, .018, .91, (rubber + width - 2.65) / 8],
      [rubber - 1.2, .018, .76, (rubber + width - 1.2) / 8],
      [rubber + .3, .018, .83, (rubber + width + .3) / 8],
      [rubber + 1.4, .018, .74, (rubber + width + 1.4) / 8],
      [rubber + 2.7, .018, .91, (rubber + width + 2.7) / 8],
      [width, .018, 1.02, width / 4],
    ];
  });
  const white = new THREE.MeshStandardMaterial({ color: '#eeeae0', roughness: .94, vertexColors: true });
  const runoff = new THREE.MeshStandardMaterial({ map: gravel, vertexColors: true, roughness: 1 });
  for (const side of [-1, 1]) {
    stripMesh(scene, sections, white, () => [
      [side * width - .075, .031, 1, 0], [side * width + .075, .031, 1, 1],
    ]);
    stripMesh(scene, sections, runoff, ({ bend, limits }) => {
      // Opposite the apex, escaping cars meet a wider gravel apron.
      const extra = THREE.MathUtils.smoothstep(-side * bend, .0009, .007) * (limits[(side + 1) / 2] - width - 1);
      const inner = side * (width + .28), outer = side * (width + .33 + extra);
      return [[Math.min(inner, outer), -.009, 1, 0], [Math.max(inner, outer), -.009, 1, Math.max(.1, extra / 7)]];
    });
  }
  const steps = Math.ceil(track.length / 2.15), step = track.length / steps;
  for (let i = 0; i < steps; i++) {
    const d = (i + .5) * step, section = sections[Math.floor(d / track.length * (sections.length - 1))];
    if (Math.abs(section.bend) < .0021) continue;
    const side = Math.sign(section.bend), f = pointOn(track, d);
    const color = venue.curb[i % venue.curb.length];
    batch.box(f, side * (width + .57), .047, 0, 1.05, .085, step + .04, color);
    if (Math.abs(section.bend) > .004) batch.box(f, side * (width + 1.58), .011, 0, .96, .035, step + .04, '#497862');
  }
  const apron = new THREE.MeshStandardMaterial({ color: '#68716c', roughness: .95, vertexColors: true });
  const finishStraight = sections.filter(s => s.d < 152);
  const gridStraight = sections.filter(s => s.d > track.length - 221);
  for (const portion of [gridStraight, finishStraight]) {
    const side = venue.pitSide;
    stripMesh(scene, portion, apron, ({limits}) => {
      const outer = side * (limits[(side+1)/2] + .1), inner = side * (width + .075);
      return [[Math.min(outer,inner),.008,.77,0],[Math.max(outer,inner),.008,1,1]];
    });
  }
  const grid = pointOn(track, 0);
  for (let row = 0; row < 2; row++) for (let col = 0; col < 32; col++) {
    batch.box(grid, -width + (col + .5) * width / 16, .045, row * .45, width / 16, .02, .45, (row + col) % 2 ? '#313335' : '#efeee4');
  }
  for (let i = 0; i < 22; i++) {
    const f = pointOn(track, -8 - i * 7.5);
    const x = (i % 2 ? 1 : -1) * width * .44;
    batch.box(f, x, .044, 0, 2.85, .019, .12, '#e1dfd7');
    for (const side of [-1, 1]) batch.box(f, x + side * 1.36, .044, -.62, .12, .019, 1.25, '#e1dfd7');
    batch.box(f, x, .044, -1.4, 1.05, .019, .105, '#e5b744');
  }
}

function addTireMarks(scene, track, sections, rng) {
  const vertices = [], indices = [], colors = [];
  function mark(start, length, offset, drift, opacity) {
    const count = Math.ceil(length / 2.8);
    const first = vertices.length / 3;
    for (let j = 0; j <= count; j++) {
      const u = j / count;
      const f = pointOn(track, start + u * length);
      const center = offset + drift * u * u;
      for (const edge of [-.105,.105]) {
        const p = place(f, center + edge, .035);
        vertices.push(p.x,p.y,p.z);
        colors.push(.06,.065,.065,opacity * Math.sin(u * Math.PI) * (.82 + rng() * .18));
      }
      if (j) {
        const a = first + 2 * j - 2;
        indices.push(a,a+1,a+2,a+1,a+3,a+2);
      }
    }
  }
  for (let i=0; i<14; i++) {
    const gridSpot = -8 - i * 7.5;
    const x = (i % 2 ? 1 : -1) * track.halfWidth * .44;
    for (const side of [-1,1]) mark(gridSpot - 3.5, 4.8 + rng() * 6, x + side*.76, .09, .26);
  }
  for (let i=0; i<sections.length; i+=15) {
    const {d,bend}=sections[i];
    if (Math.abs(bend)<.005 || rng()>.41) continue;
    const offset = (rng()-.5)*3.3, drift = Math.sign(bend)*(.25+rng()*1.4);
    for (const side of [-1,1]) mark(d-35, 19+rng()*29, offset + side*.83, drift, .11+rng()*.14);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,4));
  geometry.setIndex(indices);
  scene.add(new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({ vertexColors:true, transparent:true, depthWrite:false })));
}

function addBarriers(batch, track, venue, fence, labels) {
  const count = Math.ceil(track.length / 5);
  const step = track.length / count;
  for (let i = 0; i < count; i++) {
    const d = i * step, dNext = (i + 1) * step;
    const f = pointOn(track, d), next = pointOn(track, dNext);
    const limits = track.limits(d), limitsNext = track.limits(dNext);
    const straight = d < 145 || d > track.length - 217;
    for (const side of [-1, 1]) {
      const j = (side + 1) / 2;
      const concrete = straight || (Math.floor(d / 175) + j) % 6 === 2;
      const thick = concrete ? .45 : .12;
      const a = place(f, side * (limits[j] + thick / 2), 0), b = place(next, side * (limitsNext[j] + thick / 2), 0);
      const length = a.distanceTo(b), t = b.clone().sub(a).normalize();
      const center = a.clone().lerp(b, .5), n = new THREE.Vector3(-t.z, 0, t.x);
      const seg = { p: center, t, n, yaw: Math.atan2(-n.z, n.x) };
      const towardTrack = n.clone().multiplyScalar(-side);
      if (concrete) {
        batch.box(seg, 0, .62, 0, thick, 1.24, length + .08, i % 7 ? '#b6b8af' : '#aeb1a8');
        batch.box(seg, 0, 1.26, 0, thick + .04, .075, length + .08, '#d7d8cc');
        const advert = straight ? i % 8 < 6 : i % 12 < 6;
        if (advert) batch.face(seg, -side * (thick / 2 + .015), .67, 0, length, .94, towardTrack, labels[(Math.floor(i / 16) + j) % labels.length]);
      } else {
        batch.box(seg, side * .19, .53, -length * .4, .16, 1.05, .13, '#656e6b');
        for (let rail = 0; rail < 3; rail++) {
          batch.box(seg, 0, .28 + rail * .32, 0, thick, .27, length + .09, rail % 2 ? '#a4aaa6' : '#b8beb7');
          batch.box(seg, -side * .045, .34 + rail * .32, 0, thick, .04, length + .09, '#d0d1c6');
        }
      }
      const pitWall = straight && side === venue.pitSide;
      if (!pitWall && (straight || Math.floor(d / 120) % 4 !== 2)) {
        batch.box(seg, side * .35, 2.15, -length * .5, .085, 4.2, .085, '#687775');
        batch.box(seg, side * .35, 4.19, 0, .055, .055, length + .06, '#788582');
        batch.face(seg, side * .35, 2.62, 0, length, 3.12, towardTrack, fence);
      }
    }
  }
}

function addStand(batch, track, d, side, distance, length, rows, seatColor, crowd, label, roofed = true) {
  const f = pointOn(track, d), towardTrack = f.n.clone().multiplyScalar(-side);
  const depth = rows * .88;
  const base = 1.7;
  batch.box(f, side * (distance + depth / 2), .06, 0, depth + 3, .19, length + 2, '#8b8e83');
  for (let row = 0; row < rows; row++) {
    const x = side * (distance + .88 * row), y = base + .45 * row;
    batch.box(f, x, y - .19, 0, .94, .39, length, '#acaca2');
    batch.box(f, x + side * .12, y + .09, 0, .38, .19, length - .5, row % 4 ? seatColor : '#b7c7ba');
    const blocks = Math.ceil(length / 15), block = length / blocks;
    for (let b = 0; b < blocks; b++) {
      const z = -.5 * length + (b + .5) * block;
      batch.face(f, x, y + .57, z, block - 1, 1.21, towardTrack, crowd);
      batch.box(f, x, y + .024, z - block / 2 + .14, .85, .045, .65, '#dfc97d');
    }
  }
  const top = base + rows * .45;
  for (let z = -length / 2 + 1; z <= length / 2; z += 7.5) {
    batch.box(f, side * distance, base / 2, z, .24, base, .24, '#58656b');
    batch.box(f, side * (distance + depth - 1), top / 2, z, .37, top, .35, '#52646a');
  }
  batch.box(f, side * (distance - .65), base - .48, 0, .26, 1.05, length, '#33434a');
  for (let z = -length / 2 + 6; z < length / 2; z += 13) batch.face(f, side * (distance - .80), base - .48, z, 11.8, .92, towardTrack, label);
  if (!roofed) return;
  const roofY = top + 3.8;
  batch.box(f, side * (distance + depth * .47), roofY, 0, depth + 4.8, .25, length + 1.4, '#d7dbd6', side * .063);
  batch.box(f, side * (distance - 2.4), roofY - .34, 0, .22, .48, length + 1.4, '#314449');
  for (let z = -length / 2 + .6; z < length / 2; z += 7.5) {
    batch.box(f, side * (distance + depth), roofY / 2, z, .24, roofY, .29, '#66757a');
    batch.box(f, side * (distance + depth * .48), roofY - .48, z, depth + 4.4, .27, .22, '#57666b', side * .1);
    batch.box(f, side * (distance + depth - 1.8), roofY - 1.3, z, 4.6, .15, .18, '#57666b', side * .46);
  }
}

function pitLane(batch, track, venue, labels) {
  const side = venue.pitSide, inside = track.halfWidth + 2.7;
  const colors = ['#c94137','#2f666d','#df9b37','#458071','#49687c','#373c45'];
  for (let z = -204; z < 144; z += 8) {
    const f = pointOn(track, z);
    batch.box(f, side * (inside + 10.3), -.022, 0, 20.4, .055, 8.22, '#717776');
    batch.box(f, side * (inside + 6.15), .022, 0, .16, .02, 8.06, '#e1dfc9');
    batch.box(f, side * (inside + 13.5), .022, 0, .17, .021, 8.06, '#f1ca53');
  }
  for (let i = 0; i < 24; i++) {
    const f = pointOn(track, -181 + i * 11.8), x = side * (inside + 23);
    const n = f.n.clone().multiplyScalar(-side);
    batch.box(f, x + side * 6, 3.18, 0, 12.2, 6.36, 11.93, '#b5b6ad');
    batch.box(f, x - side * .13, 1.8, 0, .18, 3.55, 10.85, '#303a40');
    batch.box(f, x - side * .21, 1.9, -.5, .125, 3.25, 8.9, i % 3 ? '#505c61' : '#39454a');
    for (let y = .5; y < 3.5; y += .36) batch.box(f, x - side * .29, y, -.5, .06, .032, 8.9, '#717879');
    batch.box(f, x - side * .28, 3.79, 0, .32, .32, 11.8, colors[Math.floor(i / 2) % colors.length]);
    batch.box(f, x - side * .18, 5.19, 0, .2, 1.74, 11.58, '#3b5863');
    for (let z = -5.6; z < 5.7; z += 2.85) batch.box(f, x - side * .31, 5.2, z, .12, 1.77, .12, '#bbc5c4');
    batch.box(f, x + side * 4, 6.39, 0, 13.4, .28, 12, '#e5e3d7');
    batch.box(f, x - side * 1.1, 4.03, 0, 2.7, .23, 11.93, '#d0d1c7');
    if (i % 4 === 1) batch.face(f, x - side * .37, 5.2, 0, 8, 1.25, n, labels[1]);
    if (i % 2 === 1) {
      batch.box(f, side * (inside + 1.8), 1.25, 0, 1.8, 2.5, 3.2, '#3c4d51');
      batch.box(f, side * (inside + 1.8), 2.58, 0, 2.4, .18, 3.8, '#d2d4ca');
    }
  }
  const f = pointOn(track, 114), x = side * (inside + 29);
  batch.box(f, x, 6, 0, 12, 12, 14, '#b9bcb2');
  for (const y of [6, 9, 12.5]) {
    batch.box(f, x, y, 0, 13, 2.1, 15, '#3d5863');
    batch.box(f, x, y + 1.1, 0, 14.2, .3, 15.9, '#d9ddd1');
  }
}

function treeMaterial(rng, type) {
  const ctx = makeCanvas(256, 320);
  const crown = type % 2 ? 86 : 106, broad = type === 2 ? .75 : 1;
  const centerX = 128;
  ctx.lineCap = 'round';
  // Tapering trunk and individually branched clusters leave an irregular skyline.
  ctx.fillStyle = '#5a5948';
  ctx.beginPath(); ctx.moveTo(124, 319); ctx.lineTo(125, 102); ctx.lineTo(130, 103); ctx.lineTo(132, 319); ctx.fill();
  const tips = [];
  for (let j = 0; j < 76; j++) {
    const a = rng() * Math.PI * 2, radius = Math.sqrt(rng());
    const x = centerX + Math.cos(a) * crown * broad * radius, y = 125 + Math.sin(a) * (94 + type * 4) * radius + (type === 1 ? .27 * Math.abs(x-centerX) : 0);
    ctx.strokeStyle = j % 2 ? '#696957' : '#51584b'; ctx.lineWidth = .8 + rng() * 2.4;
    ctx.beginPath(); ctx.moveTo(128, 184 + rng() * 59); ctx.quadraticCurveTo(130 + (x - 128) * .31, 198, x, y); ctx.stroke();
    tips.push([x,y]);
  }
  tips.sort((a,b) => a[1] - b[1]);
  const baseHue = 84 + type * 5;
  for (const [x, y] of tips) {
    const light = 18 + (1 - y / 285) * 13 + rng() * 6;
    const r = 11 + rng() * 13;
    const gradient = ctx.createRadialGradient(x - r * .35, y - r * .5, 1, x, y, r);
    gradient.addColorStop(0, 'hsl(' + baseHue + ', 27%, ' + (light + 5) + '%)');
    gradient.addColorStop(1, 'hsl(' + (baseHue + 15) + ', 24%, ' + (light - 7) + '%)');
    ctx.fillStyle = gradient;
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    for (let j = 0; j < 75; j++) {
      const a = rng() * Math.PI * 2, rad = Math.sqrt(rng()) * r;
      const bx = Math.cos(a) * rad, by = Math.sin(a) * rad;
      ctx.fillStyle = 'hsl(' + (baseHue + rng() * 16) + ', 26%, ' + (light + 4 - by / r * 7 + rng() * 10) + '%)';
      ctx.beginPath(); ctx.ellipse(x + bx, y + by, 1 + rng() * 3, 1 + rng() * 2, rng(), 0, 7); ctx.fill();
    }
  }
  return new THREE.MeshBasicMaterial({ map: texture(ctx), alphaTest: .46, side: THREE.DoubleSide });
}
function shadowMaterial() {
  const ctx = makeCanvas(64, 64);
  const shade = ctx.createRadialGradient(32, 32, 1, 32, 32, 32);
  shade.addColorStop(0, 'rgba(26,34,25,.35)'); shade.addColorStop(1, 'rgba(26,34,25,0)');
  ctx.fillStyle = shade; ctx.fillRect(0, 0, 64, 64);
  return new THREE.MeshBasicMaterial({ map: texture(ctx), transparent: true, depthWrite: false });
}
function addLandscape(scene, batch, track, sections, rng) {
  const grass = surfaceTexture('grass', rng);
  grass.repeat.set(950, 950);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(13000, 13000), new THREE.MeshStandardMaterial({ map: grass, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -.08; scene.add(ground);

  const box = new THREE.Box3().setFromPoints(track.path.points);
  const center = box.getCenter(new THREE.Vector3()), span = box.getSize(new THREE.Vector3());
  const trees = [0,1,2].map(i => treeMaterial(rng, i));
  const shade = shadowMaterial();
  const shadowGeo = new THREE.PlaneGeometry().rotateX(-Math.PI / 2);
  const road = sections.filter((_, i) => i % 4 === 0).map(s => s.frame.p);
  const grid = new Map();
  for (const p of road) {
    const key = Math.floor(p.x / 60) + ',' + Math.floor(p.z / 60);
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(p);
  }
  function clearOfCircuit(x, z, radius) {
    const cellX = Math.floor(x / 60), cellZ = Math.floor(z / 60);
    const reach = Math.ceil(radius / 60);
    for (let i = -reach; i <= reach; i++) for (let j = -reach; j <= reach; j++) {
      const nearby = grid.get((cellX + i) + ',' + (cellZ + j));
      if (nearby?.some(p => (x - p.x) ** 2 + (z - p.z) ** 2 < radius * radius)) return false;
    }
    return true;
  }
  const wooded = track.id === 'monza';
  for (let group = 0; group < (wooded ? 315 : 235); group++) {
    const x = box.min.x - 230 + rng() * (span.x + 460), z = box.min.z - 230 + rng() * (span.z + 460);
    for (let k = 0; k < 5; k++) {
      const tx = x + (rng() - .5) * 74, tz = z + (rng() - .5) * 74;
      if (!clearOfCircuit(tx, tz, wooded ? 53 : 59)) continue;
      const h = (wooded ? 9 : 7) + rng() * 13, w = h * (.75 + rng() * .35), yaw = rng() * Math.PI;
      const mat = trees[Math.floor(rng() * trees.length)];
      const p = new THREE.Vector3(tx, h / 2 - .25, tz);
      batch.add(batch.plane, mat, p, [w,h,1], yaw, '#ffffff');
      batch.add(batch.plane, mat, p, [w,h,1], yaw + Math.PI / 2, '#f1f2e9');
      batch.add(shadowGeo, shade, new THREE.Vector3(tx, -.052, tz), [w * 1.18,1,w], yaw, '#ffffff');
    }
  }
  for (const side of [-1, 1]) {
    const end = track.length - 230;
    for (let d = 200; d < end; d += wooded ? 8 : 16) {
      const f = pointOn(track, d);
      if (!wooded && Math.sin(d * .014 + side) < -.05) continue;
      const standPositions = venues[track.id].standLocations;
      if (standPositions.some((u,i) => Math.abs(u*track.length - d) < 42 && side === (i%3===0 ? -venues[track.id].pitSide : venues[track.id].pitSide))) continue;
      for (let row = 0; row < (wooded ? 3 : 2); row++) {
        const x = side * (track.limits(d)[(side+1)/2] + 18 + row * 12 + rng() * 14);
        const p = place(f, x, 0, rng() * 12);
        if (!clearOfCircuit(p.x,p.z,34)) continue;
        const h = (wooded ? 12 : 8) + rng() * 12, w = h * (.78 + rng() * .35);
        p.y = h / 2 - .25;
        const mat = trees[Math.floor(rng() * trees.length)], yaw = rng() * Math.PI;
        const tint = ['#f1f1e1','#d7e6d7','#e4e5c3','#e6ebdb','#c8dbc7'][Math.floor(rng()*5)];
        batch.add(batch.plane,mat,p,[w,h,1],yaw,tint);
        batch.add(batch.plane,mat,p,[w,h,1],yaw+Math.PI/2,tint);
        const shadowCenter = new THREE.Vector3(p.x+h*.26, -.051, p.z-h*.19);
        batch.add(shadowGeo,shade,shadowCenter,[w*1.5,1,h*1.4],yaw,'#ffffff');
      }
    }
  }
  if (!wooded) {
    const walls = ['#cbbcac','#c9c7b7','#b4b5ab','#c1ac9c','#b4bbb5','#d5cdbc'];
    const fixed = { t: new THREE.Vector3(0,0,-1), n: new THREE.Vector3(1,0,0), yaw: 0 };
    for (let i = 0; i < 390; i++) {
      const a = rng() * Math.PI * 2;
      const spread = rng() * 530;
      const x = center.x + Math.cos(a) * (span.x * .62 + 180 + spread);
      const z = center.z + Math.sin(a) * (span.z * .62 + 190 + spread);
      const h = 5 + Math.pow(rng(), 2.3) * 40, w = 5 + rng() * 13, depth = 6 + rng() * 14;
      const f = {...fixed, p: new THREE.Vector3(x,0,z)};
      batch.box(f,0,h/2,0,w,h,depth,walls[i % walls.length]);
      batch.box(f,0,h + .23,0,w + .5,.5,depth + .5,'#afa99c');
      if (h > 20) for (let y = 3; y < h; y += 3.2) batch.box(f,0,y,0,w + .08,.61,depth + .08,'#879293');
    }
  }
  const count = 168, positions = [], indices = [], colors = [];
  for (let i = 0; i <= count; i++) {
    const a = i / count * Math.PI * 2;
    const radius = Math.max(span.x, span.z) * .54 + 950;
    const x = center.x + Math.cos(a) * radius, z = center.z + Math.sin(a) * radius;
    const h = (wooded ? 24 : 55) + (wooded ? 34 : 95) * (.53 + .28 * Math.sin(a * 5 + .2) + .15 * Math.cos(a * 11 - 1) + .07 * Math.sin(a * 27));
    positions.push(x,-1,z, x,h,z);
    colors.push(.22,.28,.19, .28,.35,.27);
    if (i) indices.push(i*2-2,i*2-1,i*2,i*2-1,i*2+1,i*2);
  }
  const hills = new THREE.BufferGeometry();
  hills.setAttribute('position', new THREE.Float32BufferAttribute(positions,3));
  hills.setAttribute('color', new THREE.Float32BufferAttribute(colors,3)); hills.setIndex(indices);
  scene.add(new THREE.Mesh(hills,new THREE.MeshBasicMaterial({ vertexColors:true, side:THREE.DoubleSide })));
}

function flagMaterial(id) {
  const ctx = makeCanvas(144, 88);
  if (id === 'interlagos') {
    ctx.fillStyle = '#26734d'; ctx.fillRect(0,0,144,88);
    ctx.fillStyle = '#f5ca3c'; ctx.beginPath(); ctx.moveTo(12,44); ctx.lineTo(72,9); ctx.lineTo(131,44); ctx.lineTo(72,79); ctx.fill();
    ctx.fillStyle = '#264e7b'; ctx.beginPath(); ctx.arc(72,44,19,0,7); ctx.fill();
    ctx.strokeStyle = '#f7f5e5'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(54,39); ctx.quadraticCurveTo(75,40,89,51); ctx.stroke();
  } else {
    ['#277d55','#f1eee1','#cd4c42'].forEach((c,i) => {ctx.fillStyle=c; ctx.fillRect(i*48,0,48,88);});
  }
  return new THREE.MeshBasicMaterial({map:texture(ctx),side:THREE.DoubleSide});
}
function addRaceFurniture(batch, track, venue) {
  const f = pointOn(track, 24), width = track.halfWidth;
  const banner = makeCanvas(2048,128);
  banner.fillStyle = '#263a3c'; banner.fillRect(0,0,2048,128);
  banner.fillStyle = venue.accent; banner.fillRect(0,0,2048,6);
  banner.textAlign='center'; banner.textBaseline='middle';
  banner.fillStyle='#f0f1e7'; banner.font='italic 900 92px Arial';
  banner.fillText(venue.name,1024,68);
  banner.font='bold 36px Arial';
  banner.fillStyle='#d0d8cc'; banner.fillText('APEX RACING',263,68);
  banner.fillText(venue.city,1785,68,445);
  const board = new THREE.MeshBasicMaterial({map:texture(banner)});
  const [left,right] = track.limits(24), span = left + right + 2.2, x = (right-left)/2;
  const front = f.t.clone().negate();
  for (const offset of [-left - 1.1, right + 1.1]) {
    for (const z of [-.65,.65]) batch.box(f,offset,3.6,z,.26,7.2,.26,'#718082');
    for (let y = .6; y < 7.1; y += .75) batch.box(f,offset,y,0,.2,.14,1.56,'#879497');
    batch.box(f,offset,.58,0,.95,1.16,2.1,'#a7ada7');
  }
  batch.box(f,x,7.1,0,span,1.64,1.67,'#2c3e43');
  batch.box(f,x,7.96,0,span+.2,.12,1.76,'#c6c9c3');
  batch.face(f,x,7.13,-.853,span-.3,1.50,front,board);
  batch.box(f,x,5.98,-.15,4.3,.91,.59,'#1b2528');
  for (let i = 0; i < 5; i++) {
    batch.box(f,x-1.57+i*.79,5.99,-.46,.52,.65,.12,'#101517');
    for (let j=0; j<2; j++) batch.box(f,x-1.57+i*.79,5.84+.29*j,-.54,.21,.21,.04,'#6e2827');
  }
  const flag = flagMaterial(track.id), side = -venue.pitSide;
  for(let i = 0; i < 9; i++) {
    const flagFrame = pointOn(track,-155+i*34), lateral = side*(width+12.1);
    batch.box(flagFrame,lateral,5,0,.1,10,.1,'#c0c5c0');
    batch.face(flagFrame,lateral,9.25,1.07,2.1,1.37,flagFrame.n,flag);
  }
  for (let d = -200; d < 175; d += 48) {
    const f = pointOn(track,d), side=venue.pitSide, x=side*(width+15.6);
    batch.box(f,x,6.2,0,.18,12.4,.18,'#8d9a9b');
    batch.box(f,x-side*.82,12.4,0,1.8,.13,.14,'#8c9696');
    batch.box(f,x-side*1.64,12.33,0,.88,.20,.43,'#b7beb9');
    batch.box(f,x-side*1.64,12.21,0,.73,.05,.35,'#e9e6cb');
  }
  const timing = makeCanvas(160,512);
  timing.fillStyle='#233038'; timing.fillRect(0,0,160,512);
  timing.textAlign='center'; timing.fillStyle=venue.accent; timing.font='900 25px Arial';
  timing.fillText(venue.name,80,43,145);
  const bounds = new THREE.Box3().setFromPoints(track.path.points);
  const size = bounds.getSize(new THREE.Vector3()), center = bounds.getCenter(new THREE.Vector3());
  const scale = 128 / Math.max(size.x,size.z);
  timing.beginPath();
  for (let i=0; i<=160; i++) {
    const p=track.path.getPointAt(i/160), x=80+(p.x-center.x)*scale, y=133+(p.z-center.z)*scale;
    if (i===0) timing.moveTo(x,y);
    else timing.lineTo(x,y);
  }
  timing.lineWidth=3; timing.strokeStyle='#eaece3'; timing.stroke();
  const stats = [['LAP / KM',(track.length/1000).toFixed(3)],['CORNERS',track.id==='monza'?'11':'15'],['SECTORS','3']];
  stats.forEach(([label,value],i)=>{
    const y=246+i*94;
    timing.fillStyle='#58645e'; timing.fillRect(13,y-25,134,2);
    timing.fillStyle='#b9c4ba'; timing.font='bold 17px Arial'; timing.fillText(label,80,y);
    timing.fillStyle='#eebd61'; timing.font='bold 35px monospace'; timing.fillText(value,80,y+41);
  });
  const pylon = pointOn(track,68), offset=venue.pitSide*(width+10);
  batch.box(pylon,offset,3.4,0,.95,6.8,1.1,'#758184');
  batch.box(pylon,offset,10.4,0,2.9,8.6,.68,'#33434a');
  batch.face(pylon,offset,10.4,-.35,2.7,8.35,pylon.t.clone().negate(),new THREE.MeshBasicMaterial({map:texture(timing)}));
  // One distance-board group per approach to a substantial bend after a straight.
  const signs = [150,100,50].map(n=>numberLabel(n));
  let lastMarker = -250;
  for (let d = 170; d < track.length; d += 10) {
    if (d - lastMarker < 260) continue;
    const prev = pointOn(track, d-85), f = pointOn(track,d), next = pointOn(track,d+28);
    const turn = next.t.dot(f.n);
    if (Math.abs(turn) < .24 || Math.abs(prev.t.dot(f.n)) > .15) continue;
    const side = -Math.sign(turn);
    [150,100,50].forEach((meters,i)=>{
      const f = pointOn(track,d-meters), offset=side*(track.halfWidth+1.7);
      batch.box(f,offset,.61,0,.12,1.22,.12,'#677373');
      batch.box(f,offset,1.3,0,1.62,.91,.12,'#ece8d6');
      batch.face(f,offset,1.3,-.067,1.56,.86,f.t.clone().negate(),signs[i]);
    });
    lastMarker=d;
  }
  // Trackside marshal shelters and equipment breaks punctuate the perimeter fence.
  for (let d=280; d<track.length-270; d+=230) {
    const f = pointOn(track,d), side=Math.floor(d/200)%2?1:-1, offset=side*(track.limits(d)[(side+1)/2]+2.2);
    batch.box(f,offset,.7,0,2.9,1.4,3.75,'#c0bfb3');
    batch.box(f,offset,1.58,0,2.94,.33,3.79,'#d76d3b');
    for (const x of [-1.23,1.23]) for(const z of [-1.6,1.6]) batch.box(f,offset+x,2.38,z,.1,1.5,.1,'#566566');
    batch.box(f,offset,3.17,0,3.48,.17,4.2,'#c0c7bc');
  }
}

export function buildCircuit(scene, track) {
  const venue = venues[track.id], rng = randomGenerator(track.id === 'monza' ? 1922 : 1940);
  scene.background = skyTexture();
  scene.fog = new THREE.FogExp2('#c7d2cd', track.id === 'monza' ? .00054 : .00063);
  scene.add(new THREE.HemisphereLight(0xf5f8ff, 0x92886b, 1.85));
  const sun = new THREE.DirectionalLight(0xffefd2, 2.05);
  sun.position.set(-230, 340, 175);
  scene.add(sun);
  const batch = new SceneryBatch(scene), count = Math.ceil(track.length / 2.8), sections = [];
  for (let i=0; i<=count; i++) {
    const d = i / count * track.length, frame = pointOn(track,d);
    const bend = (pointOn(track,d+9).t.dot(frame.n)-pointOn(track,d-9).t.dot(frame.n))/18;
    sections.push({frame,d,bend,limits:track.limits(d)});
  }
  const labels = [
    createLabel(venue.name, { bg: '#233737', accent: venue.accent }),
    createLabel('APEX RACING', { bg: '#a53930', accent: '#f4d3ae' }),
    createLabel(venue.city, { bg: track.id === 'monza' ? '#315846' : '#235e53', accent: '#e4c86d' }),
  ];
  const crowd = crowdMaterial(rng), fence = meshFence();
  addLandscape(scene,batch,track,sections,rng);
  addRacingSurface(scene,batch,track,sections,venue,rng);
  addTireMarks(scene,track,sections,rng);
  addBarriers(batch,track,venue,fence,labels);
  pitLane(batch,track,venue,labels);
  const stands = track.id === 'monza' ? ['#56776a','#435d69'] : ['#55858b','#637e79'];
  for (let i = 0; i < 5; i++) addStand(batch,track,-165+i*65,-venue.pitSide,track.halfWidth+13.4,61,11,stands[i%2],crowd,labels[2]);
  const areas = venue.standLocations;
  for (let i=0; i<areas.length; i++) {
    const d = areas[i]*track.length, side=i%3===0?-venue.pitSide:venue.pitSide;
    addStand(batch,track,d,side,track.limits(d)[(side+1)/2]+11,38+i%3*8,7+i%3,stands[i%2],crowd,labels[i%3],i%3!==1);
  }
  addRaceFurniture(batch,track,venue);
  batch.flush();
  return scene;
}
