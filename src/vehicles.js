import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const PI = Math.PI, TAU = 2 * PI;
const sides = [-1, 1];
const C = '#17191f', BLACK = '#090b0e', METAL = '#999da5';
const mix = (a, b, t) => a + (b - a) * t;
const pow = (v, n) => Math.sign(v) * Math.abs(v) ** n;
const vec = p => new T.Vector3(...p);

// All labels share a single dynamic texture. Each returned rectangle is in canvas pixels.
function artwork(l, low) {
  const canvas = document.createElement('canvas');
  const size = low ? 512 : 2048;
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.scale(size / 2048, size / 2048);
  const clean = (key, fallback, max = 16) =>
    Array.from(String(l[key] ?? fallback).trim().toUpperCase()).slice(0, max).join('');
  const sponsor = clean('sponsor', 'APEX');
  const partner = clean('partner', 'VECTOR');
  const tyreBrand = clean('tyreBrand', 'PULSE', 10);
  const number = clean('number', '16', 3);
  const shade = color => {
    const { r, g, b } = new T.Color(color);
    return .213 * r + .715 * g + .072 * b;
  };
  const contrast = paint => shade(paint) > .34 ? BLACK : '#ffffff';
  const ink = paint => !l.textColor || l.textColor === 'auto' ? contrast(paint) : l.textColor;
  const tireInk = l.tireColor && l.tireColor !== 'auto' ? l.tireColor : null;
  let cell = 0;
  function tile() {
    const x = cell % 2 * 1024, y = Math.floor(cell++ / 2) * 256;
    return [x, y, 1024, 256];
  }
  function word(text, paint, { italic = true, numeral = false, small = false } = {}) {
    const rect = tile();
    if (!text) return rect;
    const [x, y] = rect;
    const color = numeral ? (l.numberColor && l.numberColor !== 'auto' ? l.numberColor : '#ffffff') : ink(paint);
    const outline = numeral && l.numberStyle === 'outline';
    const block = numeral && l.numberStyle === 'block';
    const edge = contrast(color);
    const needsEdge = numeral || Math.abs(shade(color) - shade(paint)) < .33 ||
      (l.pattern === 'stripe' && paint === l.base);
    ctx.save();
    ctx.translate(x + 512, y + 128);
    ctx.font = block ? '900 180px Impact, "Arial Black", sans-serif' : '900 180px "Arial Black", Helvetica, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    const m = ctx.measureText(text);
    const height = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent || 125;
    const width = m.actualBoundingBoxLeft + m.actualBoundingBoxRight || m.width || 1;
    const shear = italic && !block ? -.21 : 0;
    const stroke = outline ? 16 : numeral ? 12 : needsEdge ? 9 : 0;
    // Include the italic overhang and stroke in the bounds so even single digits fit.
    const fit = Math.max(width, small ? 0 : numeral ? 163 : 335) + height * Math.abs(shear);
    ctx.scale(968 / (fit + stroke), Math.min(192 / height, 235 / (height + stroke)));
    ctx.transform(1, 0, shear, 1, 0, 0);
    const left = (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2 || 0;
    const baseline = (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
    if (stroke) {
      ctx.strokeStyle = edge;
      ctx.lineWidth = stroke;
      ctx.strokeText(text, left, baseline);
    }
    if (outline) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 9;
      ctx.strokeText(text, left, baseline);
    } else {
      ctx.fillStyle = color;
      ctx.fillText(text, left, baseline);
    }
    ctx.restore();
    return rect;
  }
  function mainMark(paint) {
    if (typeof l.logo !== 'string' || !/^[0-6]{1024}$/.test(l.logo)) return word(sponsor, paint);
    const rect = tile();
    const palette = [null, ink(paint), l.base, l.secondary, l.accent, '#ffffff', '#14151a'];
    // Exact pixel boundaries at both texture resolutions prevent seams in solid fills.
    for (let i = 0; i < l.logo.length; i++) {
      const color = palette[l.logo[i]];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(rect[0] + i % 64 * 16, rect[1] + Math.floor(i / 64) * 16, 16, 16);
    }
    // Sample just inside the outermost pixels so adjacent marks cannot bleed into one another.
    return [rect[0] + 4, rect[1] + 4, 1016, 248];
  }
  const labels = {
    sponsor: mainMark(l.base),
    light: mainMark(l.secondary),
    number: word(number, l.base, { numeral: true }),
    secondary: word(partner, l.base, { italic: false }),
    endplate: word(partner, l.secondary, { italic: false }),
    aero: word('///  AERO', l.pattern === 'sweep' ? l.secondary : l.base),
    banner: word(partner, C),
    tech: word(tyreBrand, C, { italic: false }),
    badge: word(clean('badge', 'A', 3), l.pattern === 'sweep' ? l.secondary : l.base, { small: true }),
  };
  const tire = [0, 1280, 768, 768];
  ctx.save();
  ctx.translate(384, 1664);
  ctx.strokeStyle = tireInk || '#f74135';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(0, 0, 352, 0, TAU);
  ctx.stroke();
  ctx.fillStyle = tireInk || '#f3eee1';
  ctx.font = 'italic 900 53px "Arial Black", sans-serif';
  ctx.textAlign = 'center';
  const tireWords = tyreBrand ? [[tyreBrand, 0], ['R • ZERO', PI]] : [];
  const darkLetters = tireInk && shade(tireInk) < .18;
  for (const [text, a] of tireWords) {
    ctx.save();
    const glyphs = Array.from(text);
    const step = Math.min(.221, 1.53 / glyphs.length);
    ctx.rotate(a - (glyphs.length - 1) * step / 2);
    if (darkLetters) {
      ctx.strokeStyle = '#eaeaea';
      ctx.lineWidth = 4;
    }
    for (const ch of glyphs) {
      if (darkLetters) ctx.strokeText(ch, 0, -285, step * 258);
      ctx.fillText(ch, 0, -285, step * 258);
      ctx.rotate(step);
    }
    ctx.restore();
  }
  for (const a of [0, PI]) {
    ctx.beginPath();
    ctx.lineWidth = 12;
    ctx.arc(0, 0, 306, a - .65, a + .65);
    ctx.stroke();
    ctx.fillRect(Math.cos(a) * 282 - 19, -6, 38, 12);
  }
  ctx.restore();
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  return { ...labels, map, tire, tireInk };
}

// Bake the static parts of each assembly into one indexed mesh per surface finish.
function workshop(group, materials, low) {
  const batches = new Map();
  const color = new T.Color();
  function start(key, paint) {
    if (!batches.has(key)) batches.set(key, { pos: [], rgb: [], idx: [], uv: [] });
    color.set(paint);
    return batches.get(key);
  }
  function vertex(b, x, y, z) {
    b.pos.push(x, y, z);
    b.rgb.push(color.r, color.g, color.b);
  }
  function surface(paint, nx, ny, sample, key = 'paint', rect) {
    const b = start(key, paint);
    for (let j = 0; j <= ny; j++) {
      for (let i = 0; i <= nx; i++) {
        const u = i / nx, v = j / ny;
        const n = b.pos.length / 3;
        vertex(b, ...sample(u, v));
        if (rect) b.uv.push((rect[0] + rect[2] * u) / 2048, 1 - (rect[1] + rect[3] * v) / 2048);
        if (i && j) b.idx.push(n - nx - 2, n - nx - 1, n, n - nx - 2, n, n - 1);
      }
    }
  }
  function label(rect, sample, nx = 1, ny = 1) {
    surface('#ffffff', nx, ny, sample, 'decal', rect);
  }
  function add(g, paint, p, key, rotation) {
    if (rotation?.isQuaternion) g.applyQuaternion(rotation);
    else if (rotation) g.applyQuaternion(new T.Quaternion().setFromEuler(new T.Euler(...rotation)));
    g.translate(...p);
    const b = start(key, paint), base = b.pos.length / 3;
    const xyz = g.attributes.position.array;
    for (let i = 0; i < xyz.length; i += 3) {
      vertex(b, xyz[i], xyz[i + 1], xyz[i + 2]);
      if (!g.index) b.idx.push(base + i / 3);
    }
    if (g.index) for (const n of g.index.array) b.idx.push(base + n);
    g.dispose();
  }
  function box(paint, p, dims, key = 'paint', r = 0, rotation) {
    add(r && !low ? new RoundedBoxGeometry(...dims, 1, r) : new T.BoxGeometry(...dims), paint, p, key, rotation);
  }
  function rod(a, b, radius, paint = C, key = 'carbon', endRadius = radius, segments = low ? 5 : 10) {
    const axis = vec(b).sub(vec(a));
    const q = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), axis.clone().normalize());
    add(new T.CylinderGeometry(endRadius, radius, axis.length(), segments), paint, vec(a).lerp(vec(b), .5).toArray(), key, q);
  }
  function pipe(points, radius, paint = C, key = 'carbon') {
    const path = new T.CatmullRomCurve3(points.map(vec));
    add(new T.TubeGeometry(path, points.length * (low ? 2 : 5), radius, low ? 5 : 10), paint, [0, 0, 0], key);
  }
  function ellipsoid(paint, p, radii, key = 'paint') {
    add(new T.SphereGeometry(1, low ? 10 : 24, low ? 6 : 14).scale(...radii), paint, p, key);
  }
  // Stations describe longitudinal sections [z, half-width, bottom, top, lateral offset].
  function hull(paint, stations, exponent = .68, key = 'paint') {
    const count = stations.length - 1;
    const curve = new T.CatmullRomCurve3(stations.map(([z, w, b, t]) => new T.Vector3(w, b, t)), false, 'catmullrom', .48);
    function section(u) {
      const i = Math.min(count - 1, Math.floor(u * count));
      const a = stations[i], b = stations[i + 1], f = u * count - i;
      const { x: w, y: bottom, z: top } = curve.getPoint(u);
      return { z: mix(a[0], b[0], f), x: mix(a[4] || 0, b[4] || 0, f), w, bottom, top };
    }
    const segments = count * (low ? 2 : 4);
    surface(paint, segments, low ? 20 : 40, (u, v) => {
      const { x, z, w, top, bottom } = section(u);
      return [x + w * pow(Math.sin(TAU * v), exponent), mix(bottom, top, .5 - .5 * pow(Math.cos(TAU * v), exponent)), z];
    }, key);
    for (const end of [0, 1]) {
      const { x, z, w, top, bottom } = section(end);
      surface(paint, low ? 20 : 40, 1, (u, v) => [
        x + v * w * pow(Math.sin(TAU * u), exponent), mix(bottom, top, .5 - v * .5 * pow(Math.cos(TAU * u), exponent)), z,
      ], key);
    }
    const edge = t => Math.max(0, 1 - Math.abs(t) ** (2 / exponent)) ** (exponent / 2);
    function side(s, u, h, offset = .005) {
      const { x, z, w, bottom, top } = section(u);
      return [x + s * (w * edge(h * 2 - 1) + offset), mix(bottom, top, h), z];
    }
    function roof(u, across, offset = .005) {
      const { x, z, w, bottom, top } = section(u);
      return [x + w * across, mix(bottom, top, .5 + edge(across) * .5) + offset, z];
    }
    return { side, roof, segments };
  }
  function finish() {
    for (const [key, b] of batches) {
      const geometry = new T.BufferGeometry();
      geometry.setAttribute('position', new T.Float32BufferAttribute(b.pos, 3));
      geometry.setAttribute('color', new T.Float32BufferAttribute(b.rgb, 3));
      if (b.uv.length) geometry.setAttribute('uv', new T.Float32BufferAttribute(b.uv, 2));
      geometry.setIndex(b.idx);
      geometry.computeVertexNormals();
      const mesh = new T.Mesh(geometry, materials[key]);
      mesh.name = key;
      mesh.castShadow = key !== 'decal';
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  }
  return { surface, label, box, rod, pipe, ellipsoid, hull, finish, low };
}

function wheels(car, materials, l, a, type, low) {
  const formula = type === 'f1';
  car.userData.wheels = [];
  for (const front of [true, false]) for (const s of sides) {
    const radius = formula ? .362 : .337;
    const width = formula ? (front ? .31 : .405) : .315;
    const z = formula ? (front ? -1.72 : 1.81) : (front ? -1.43 : 1.43);
    const wheel = new T.Group();
    wheel.position.set(s * ((formula ? 1 : .983) - width / 2), radius, z);
    wheel.rotation.order = 'YXZ';
    wheel.userData = { radius, front };
    car.userData.wheels.push(wheel);
    car.add(wheel);
    const { surface, rod, label, finish } = workshop(wheel, materials, low);
    const rim = .235, face = width / 2;
    const steps = low ? 16 : 56;
    // A rounded tread, two rolled shoulders, raised sidewalls and a recessed hub.
    const profile = [[-face, rim], [-face, radius - .044], [-face + .008, radius - .018],
      [-face + .021, radius - .005], [-face + .046, radius], [face - .042, radius],
      [face - .022, radius - .004], [face - .006, radius - .018], [face, radius - .042], [face, rim]];
    function lathe(paint, stations) {
      surface(paint, stations.length - 1, steps, (u, v) => {
        const [x, r] = stations[Math.round(u * (stations.length - 1))];
        return [s * x, Math.cos(TAU * v) * r, Math.sin(TAU * v) * r];
      }, 'wheel');
    }
    lathe('#202125', profile);
    lathe(l.rims, [[-face, rim], [face, rim], [face + .004, rim - .007], [face, rim - .017], [face - .08, rim - .018]]);
    const axle = (x, r, depth, c, segments = steps) => rod([s * (x - depth), 0, 0], [s * x, 0, 0], r, c, 'wheel', r, segments);
    axle(face - .06, rim - .01, width - .07, BLACK);
    if (formula) {
      lathe(l.rims, [[face - .024, rim - .009], [face - .003, .189], [face - .009, .094], [face - .024, .062]]);
      lathe(a.tireInk || l.base, [[face - .002, .196], [face, .185]]);
      lathe('#54565c', [[face + .002, .228], [face + .002, .224]]);
    } else {
      axle(face - .019, .217, .03, BLACK);
      axle(face - .017, .173, .017, '#757679');
    }
    if (!formula || !low) {
      for (let i = 0; i < 12; i++) {
        const t = i / 12 * TAU;
        const r = formula ? .176 : .222;
        rod([s * (face - .006), .044 * Math.cos(t), .044 * Math.sin(t)],
          [s * (face - .009), r * Math.cos(t + .12), r * Math.sin(t + .12)],
          formula ? .008 : .015, l.rims, 'wheel', .01, 5);
      }
    }
    axle(face, .069, .07, BLACK, 12);
    axle(face + .009, .044, .018, '#acafb4', 6);
    axle(face + .012, .029, .012, l.base, 12);
    axle(face + .013, .018, .01, BLACK, 10);
    if (!low) label(a.tire, (u, v) => [s * (face + .003), (.5 - v) * radius * 2, s * (.5 - u) * radius * 2]);
    finish();
  }
}

// Pinstripes run over the same cross sections as the paint so they follow the panel curvature.
function graphics(w, body, l, start, end) {
  if (l.pattern === 'plain') return;
  const n = body.segments;
  for (const s of sides) {
    if (l.pattern === 'stripe') {
      for (const [paint, x, width] of [[l.secondary, .06, .19], [l.accent, .29, .05]]) {
        w.surface(paint, n, 3, (u, v) => body.roof(mix(start, end, u), s * (x + width * v)));
      }
    }
    for (const [paint, v0, v1] of [[l.secondary, 0, .82], [l.accent, .88, 1]]) {
      w.surface(paint, n, 10, (u, v) => {
        const t = mix(v0, v1, v);
        const h = l.pattern === 'sweep' ? .21 + .64 * u ** 2 : l.pattern === 'split' ? .52 : .3;
        return body.side(s, mix(start, end, u), .035 + t * h);
      });
    }
  }
}
const along = (s, u) => s < 0 ? u : 1 - u;

function formulaCar(w, car, l, a) {
  const { hull, surface, label, box, pipe, rod, ellipsoid, low } = w;
  const { base, secondary, accent } = l;
  car.userData.cockpit = [0, .778, -.287];
  // Survival cell, nose cone and venturi floor.
  const nose = hull(base, [
    [-2.69, .065, .155, .201], [-2.62, .105, .123, .254], [-2.37, .115, .175, .308],
    [-1.85, .151, .265, .429], [-1.28, .202, .244, .55], [-.92, .254, .102, .62],
    [-.58, .309, .071, .651], [-.16, .336, .073, .62], [.25, .347, .078, .66], [.58, .287, .11, .576],
  ], .58);
  graphics(w, nose, l, 0, .74);
  if (l.pattern === 'sweep') {
    for (const s of sides) {
      for (const [color, left, right] of [[secondary, 0, .91], [accent, .94, 1]]) {
        surface(color, 39, 6, (u, v) => {
          const width = .278 + .573 * Math.sin(u * PI);
          return nose.roof(mix(.051, .531, u), s * width * mix(left, right, v), .004);
        });
      }
    }
  }
  label(a.number, (u, v) => nose.roof(mix(.433, .335, v), (.5 - u) * 1.57, .012), 12, 12);
  label(a.badge, (u, v) => nose.roof(mix(.186, .107, v), (.5 - u) * .96, .01), 8, 6);
  label(a.secondary, (u, v) => nose.roof(mix(.566, .517, v), (.5 - u) * 1.54, .009), 8, 5);
  hull(C, [[-1.09, .24, .056, .092], [-.82, .752, .052, .118], [-.42, .806, .052, .1],
    [.93, .814, .053, .086], [1.39, .768, .062, .104], [1.53, .55, .078, .146],
    [2.02, .523, .09, .18], [2.46, .502, .177, .243]], .24, 'carbon');
  // Engine cover and rollover intake.
  const engine = hull(base, [[.105, .18, .58, .79], [.25, .211, .324, .981],
    [.372, .236, .116, 1.068], [.638, .264, .105, 1.032], [1.13, .26, .109, .855],
    [1.693, .187, .111, .655], [2.056, .139, .152, .55], [2.23, .108, .177, .494]], .84);
  hull(secondary, [[.164, .115, .844, 1.028], [.264, .153, .791, 1.074], [.633, .122, .821, 1.032], [.935, .044, .779, .925]], .84);
  hull(BLACK, [[.158, .093, .86, 1.011], [.179, .096, .856, 1.019]], .87, 'carbon');
  box(accent, [0, 1.098, .381], [.18, .042, .064], 'paint', .012);
  box(C, [0, 1.061, .381], [.056, .077, .055], 'carbon');
  hull(base, [[.717, .011, .872, .99], [1.4, .01, .61, .879], [1.927, .005, .55, .749]], .3);
  for (const s of sides) {
    if (l.pattern === 'sweep') {
      for (const [color, left, right] of [[secondary, 0, .939], [accent, .945, 1]]) {
        surface(color, 36, 12, (u, v) => {
          const h = mix(left, right, v);
          const lowEdge = .41 + .536 * Math.cos(u * PI * .596) ** 2;
          return engine.side(s, mix(.243, 1, u), mix(.99, lowEdge, h), .009);
        });
      }
    }
    label(a.number, (u, v) => engine.side(s, mix(.424, .555, along(s, u)), .846 - .228 * v, .014), 8, 10);
    // Undercut sidepods and radiator mouths.
    const pod = hull(base, [
      [-.677, .172, .366, .482, s * .483], [-.537, .241, .271, .557, s * .481],
      [-.286, .286, .187, .593, s * .472], [.123, .31, .175, .578, s * .458],
      [.656, .31, .149, .513, s * .424], [1.084, .261, .123, .404, s * .352],
      [1.43, .161, .119, .275, s * .277], [1.767, .116, .128, .205, s * .216],
    ], .62);
    graphics(w, pod, l, 0, 1);
    if (l.pattern === 'sweep') {
      for (const [color, left, right] of [[secondary, 0, .929], [accent, .939, 1]]) {
        surface(color, 32, 12, (u, v) => {
          const edge = .786 * Math.sin(u * PI * .761);
          return pod.roof(mix(.039, .941, u), s * mix(-.608, edge, mix(left, right, v)), .006);
        });
      }
    }
    label(a.sponsor, (u, v) => pod.side(s, mix(.249, .584, along(s, u)), .901 - .407 * v, .012), 16, 10);
    label(a.aero, (u, v) => pod.roof(mix(.211, .409, along(s, u)), s * mix(-.179, .249, v), .014), 8, 6);
    hull(BLACK, [[-.689, .154, .371, .475, s * .483], [-.648, .171, .357, .478, s * .483]], .52, 'carbon');
    hull(secondary, [[-.803, .197, .333, .359, s * .49], [-.477, .237, .304, .37, s * .488]], .42);
    if (!low) {
      for (let i = 0; i < 8; i++) {
        surface('#464950', 5, 1, (u, v) => pod.roof(.451 + i * .016 + u * .034 + v * .009, s * mix(-.31, .449, u), .012), 'carbon');
      }
      for (let i = 0; i < 3; i++) {
        const x = s * (.52 + i * .118);
        box(C, [x, .155, -.833], [.018, .182, .356], 'carbon', .006, [0, s * .313, .02]);
      }
      pipe([[s * .765, .119, -.706], [s * .813, .096, .083], [s * .806, .087, 1.13]], .009, accent, 'paint');
    }
    // Pushrods, steering links, half-shafts, and wishbones.
    for (const z of [-1.72, 1.81]) {
      const rear = z > 0;
      const x = s * (rear ? .615 : .711);
      const y = rear ? .476 : .434;
      for (const offset of sides) {
        rod([s * .127, y - .035, z + .346 * offset], [x, .415, z], .027);
        rod([s * .115, rear ? .224 : .275, z + .425 * offset], [x, .217, z], .022);
      }
      rod([s * .163, rear ? .533 : .431, z + .206], [x, .228, z - .044], .017, '#383a42');
      rod([0, .352, z], [x, .354, z], rear ? .033 : .014);
    }
    // Cockpit mirrors, headset surround and sculpted halo.
    rod([s * .23, .595, -.586], [s * .465, .672, -.439], .018);
    rod([s * .511, .493, -.598], [s * .499, .68, -.431], .012);
    box(base, [s * .496, .688, -.442], [.184, .084, .115], 'paint', .031);
    box(METAL, [s * .496, .686, -.386], [.154, .055, .011], 'glass', .005);
    pipe([[0, .909, -.549], [s * .174, .896, -.48], [s * .271, .836, -.276],
      [s * .295, .75, .023], [s * .266, .63, .202]], .027);
    pipe([[s * .053, .935, -.541], [s * .19, .918, -.46], [s * .269, .865, -.289],
      [s * .294, .78, .01]], .006, accent, 'paint');
    pipe([[s * .186, .622, -.518], [s * .26, .635, -.191], [s * .235, .662, .107]], .055, base, 'paint');
    // Front wing cascades, with separate cambered aerofoils, slot gaps and endplates.
    for (let blade = 0; blade < 4; blade++) {
      const color = [C, secondary, base, secondary][blade];
      function foil(u, v) {
        const x = blade > 0 ? .098 + .89 * u : .991 * u;
        const arch = .072 * Math.sin(x * PI * 1.19) ** 2;
        const pitch = blade * (.04 + .031 * Math.sin(x * PI) - .016 * x);
        const y = .065 + .54 * arch + pitch + (.024 + .012 * blade) * v ** 1.58;
        const z = -2.783 + .176 * x ** 1.6 + .15 * blade + (.172 - .019 * blade) * v;
        return [s * x, y, z];
      }
      surface(color, low ? 8 : 24, 10, (u, v) => {
        const p = foil(u, .5 - .5 * Math.cos(TAU * v));
        p[1] += Math.sin(TAU * v) * .011;
        return p;
      }, blade ? 'paint' : 'carbon');
      if (!low) {
        const line = Array.from({ length: 12 }, (_, i) => foil(i / 11, .99));
        pipe(line, .006, blade === 3 ? accent : C, 'paint');
        for (const u of [.108, .692, .872]) {
          const p = foil(u, .222);
          if (blade) rod([p[0], p[1] - .048, p[2] - .078], p, .008);
        }
      }
    }
    hull(secondary, [[-2.621, .014, .056, .125, s * .989], [-2.48, .018, .055, .248, s * .989],
      [-2.18, .017, .054, .303, s * .985], [-2.041, .013, .052, .28, s * .963]], .38);
    pipe([[s * .989, .117, -2.616], [s * .989, .245, -2.48], [s * .986, .302, -2.18], [s * .963, .281, -2.041]], .014, base, 'paint');
    hull(base, [[-2.595, .029, .052, .076, s * .99], [-2.222, .044, .051, .085, s * .989], [-2.052, .041, .052, .131, s * .967]], .38);
    label(a.endplate, (u, v) => [s * 1.011, .22 - .098 * v, mix(-2.472, -2.18, along(s, u))]);
    // Rear wing mounting pylons, endplates and diffuser.
    rod([s * .136, .329, 1.916], [s * .131, .808, 2.482], .039);
    hull(secondary, [[2.075, .018, .259, .4, s * .442], [2.235, .023, .252, .812, s * .533],
      [2.413, .021, .256, .923, s * .59], [2.687, .019, .528, .94, s * .59]], .39);
    label(a.number, (u, v) => [s * .616, .851 - .21 * v, mix(2.416, 2.669, along(s, u))]);
    for (const x of [.11, .266, .466]) {
      box(C, [s * x, .137, 2.236], [.018, .19, .434], 'carbon', .009);
    }
  }
  ellipsoid(BLACK, [0, .624, -.155], [.245, .066, .377], 'carbon');
  rod([0, .632, -.589], [0, .911, -.549], .014);
  rod([0, .632, -.589], [0, .696, -.579], .032, C, 'carbon', .012);
  ellipsoid(l.helmet, [0, .767, -.083], [.148, .167, .185]);
  ellipsoid(C, [0, .774, -.118], [.152, .096, .175], 'glass');
  ellipsoid('#193345', [0, .79, -.184], [.142, .067, .112], 'glass');
  ellipsoid(accent, [0, .846, -.124], [.137, .019, .166]);
  hull(base, [[2.199, .509, .692, .71], [2.378, .589, .671, .733], [2.557, .597, .761, .781]], .29);
  hull(secondary, [[2.395, .584, .774, .81], [2.516, .596, .815, .859], [2.711, .604, .988, 1.017]], .24);
  label(a.light, (u, v) => [mix(-.473, .473, u), mix(.966, .827, v), mix(2.712, 2.546, v)]);
  label(a.light, (u, v) => [mix(.477, -.477, u), mix(1.018, .883, v), mix(2.692, 2.508, v)]);
  box(C, [0, .805, 2.444], [.052, .078, .163], 'carbon', .016, [-.565, 0, 0]);
  rod([0, .434, 2.146], [0, .463, 2.435], .078, METAL, 'steel', .072, 20);
  rod([0, .46, 2.419], [0, .464, 2.439], .061, BLACK, 'carbon', .061, 20);
  box('#ff1717', [0, .304, 2.343], [.098, .134, .05], 'lamp', .016);
}

export function createCar(type = 'f1', livery = {}, { lowDetail = false } = {}) {
  const l = {
    base: '#ff4325', secondary: '#14161b', accent: '#fff4dc', rims: '#242528',
    helmet: '#ffd236', number: '16', sponsor: 'APEX', pattern: 'sweep', finish: 'gloss', ...livery,
  };
  const artworkMap = artwork(l, lowDetail);
  const settings = { vertexColors: true, side: T.DoubleSide };
  const standard = (roughness, metalness, extra) => new T.MeshStandardMaterial({ ...settings, roughness, metalness, ...extra });
  const materials = {
    paint: standard({ gloss: .23, matte: .72, metallic: .283 }[l.finish] ?? .23, l.finish === 'metallic' ? .69 : .16),
    carbon: standard(.427, .19),
    steel: standard(.32, .69),
    glass: standard(.121, .46),
    window: standard(.118, .38, { side: T.FrontSide }),
    wheel: standard(.612, .12),
    decal: standard(.326, .067, { map: artworkMap.map, alphaTest: .38, polygonOffset: true, polygonOffsetFactor: -1 }),
    banner: standard(.326, .067, { side: T.BackSide, map: artworkMap.map, alphaTest: .38 }),
    lamp: new T.MeshBasicMaterial(settings),
    shift: new T.MeshBasicMaterial(settings),
  };
  const car = new T.Group();
  car.name = type;
  const shop = workshop(car, materials, lowDetail);
  if (type === 'f1') formulaCar(shop, car, l, artworkMap);
  else coupe(shop, car, l, artworkMap, type === 'nascar');
  if (!lowDetail) controls(car, l, materials, shop);
  shop.finish();
  if (!lowDetail) {
    const strip = car.getObjectByName('shift');
    car.userData.shiftColors = strip.geometry.attributes.color.setUsage(T.DynamicDrawUsage);
    updateCockpit(car, 0, 0);
  }
  wheels(car, materials, l, artworkMap, type, lowDetail);
  return car;
}

const lampOff = new T.Color('#25282b');
const lampOn = ['#23ff7a', '#ff2748', '#428bff'].map(c => new T.Color(c));

export function updateCockpit(car, steerAngle, rpmRatio) {
  const state = car.userData;
  if (!state.steering) return;
  state.steering.rotation.z = -steerAngle * 3.5;
  const count = car.name === 'f1' ? 13 : 15;
  const lit = Math.round(T.MathUtils.clamp((rpmRatio - .56) / .397, 0, 1) * count);
  if (state.lit === lit) return;
  state.lit = lit;
  const colors = state.shiftColors;
  const stride = colors.count / count;
  for (let i = 0; i < count; i++) {
    const color = i >= lit ? lampOff : lampOn[Math.floor(3 * i / count)];
    for (let j = i * stride; j < (i + 1) * stride; j++) colors.setXYZ(j, color.r, color.g, color.b);
  }
  colors.needsUpdate = true;
}

function controls(car, l, materials, body) {
  const formula = car.name === 'f1';
  const [x, eyeHeight, z] = car.userData.cockpit;
  const steering = new T.Group();
  const color = formula ? l.accent : l.helmet;
  const center = eyeHeight - (formula ? .165 : .279);
  const depth = z - (formula ? .213 : .397);
  steering.name = 'Steering wheel';
  steering.position.set(x, center + (formula ? 0 : .022), depth + (formula ? 0 : .068));
  steering.rotation.x = -.142;
  car.userData.steering = steering;
  car.add(steering);
  const { rod, pipe, box, finish } = workshop(steering, materials, false);
  if (formula) {
    box(C, [0, .017, 0], [.232, .112, .059], 'carbon', .023);
    for (const s of sides) {
      pipe([[s * .079, .053, 0], [s * .127, .069, 0], [s * .128, -.04, 0], [s * .082, -.057, 0]],
        .021, '#282a30');
      for (let i = 0; i < 3; i++) {
        const p = s * (.074 + i * .014);
        rod([p, .047, .024], [p, .047, .034], .006, [color, '#dd4239', '#38c1e5'][i], 'paint');
      }
    }
    box(BLACK, [0, .021, .031], [.115, .069, .005], 'carbon');
    for (let i = 0; i < 13; i++) {
      box(BLACK, [(i - 6) * .009, .064, .027], [.007, .005, .006], 'shift');
    }
  } else {
    body.box(C, [0, eyeHeight - .252, -.607], [1.394, .144, .158], 'carbon', .037);
    body.box(color, [0, eyeHeight - .199, -.54], [1.353, .013, .034], 'paint', .006);
    body.box(BLACK, [x, center + .065, depth + .021], [.394, .156, .097], 'carbon', .043);
    body.box('#223340', [x, center + .068, depth + .071], [.207, .091, .008], 'glass', .004);
    for (let i = 0; i < 15; i++) {
      body.box(BLACK, [x + (i - 7) * .012, center + .119, depth + .072], [.01, .006, .011], 'shift');
    }
    const rimPoint = t => [Math.sin(t) * .155, Math.cos(t) * .148, .061];
    pipe(Array.from({ length: 26 }, (_, i) => rimPoint(i / 25 * TAU)), .018, '#26282e');
    pipe([rimPoint(-.064), rimPoint(0), rimPoint(.064)], .019, color, 'paint');
    box(C, [0, 0, .046], [.279, .081, .047], 'carbon', .016);
    for (const s of sides) {
      box(METAL, [s * .123, .015, .018], [.033, .136, .011], 'carbon', .006);
      rod([s * .098, .014, .066], [s * .098, .014, .078], .012, color, 'paint');
    }
  }
  finish();
}

export function disposeCar(car) {
  const materials = new Set();
  const maps = new Set();
  car.traverse(node => {
    if (node.isMesh) {
      node.geometry.dispose();
      materials.add(node.material);
    }
  });
  for (const material of materials) {
    if (material.map) maps.add(material.map);
    material.dispose();
  }
  for (const map of maps) map.dispose();
}

// Both enclosed cars use the same wheelbase, with separate body and greenhouse profiles.
function coupe(w, car, l, a, stock) {
  const { base, accent, secondary } = l;
  const { box, surface, rod, pipe, hull, label, low } = w;
  const nose = stock ? -2.47 : -2.33, tail = stock ? 2.48 : 2.286;
  const belt = stock ? .826 : .742;
  const height = stock ? 1.327 : 1.198;
  const roofStart = stock ? -.145 : -.224;
  const roofEnd = stock ? .78 : .636;
  const back = stock ? 1.716 : 1.614;
  const screenStart = stock ? -.928 : -1.092;
  const roofWidth = stock ? .664 : .62;
  car.userData.cockpit = [-.293, height - .18, -.257];
  const body = hull(base, [
    [nose, .712, .131, stock ? .572 : .39], [nose + .097, .905, .112, stock ? .648 : .466],
    [-1.982, .936, .104, stock ? .704 : .617], [-1.526, .958, .101, stock ? .751 : .731],
    [-1.018, .926, .091, belt], [-.462, .919, .083, belt + .012],
    [.402, .916, .085, belt + .029], [1.112, .943, .104, belt + .069],
    [1.586, .961, .121, belt + .069], [tail - .142, .936, .165, belt + .02],
    [tail, .781, .19, belt - .026],
  ], stock ? .29 : .388);
  graphics(w, body, l, 0, 1);
  // The broad splitter curls out at the corners.
  hull(C, [[nose - .084, .691, .064, .098], [nose + .044, .935, .063, .129],
    [-2.03, .989, .065, .115], [-1.844, .937, .064, .091]], .346, 'carbon');
  box(C, [0, .114, .13], [1.763, .125, 4.126], 'carbon', .036);
  box(C, [0, .199, tail - .096], [1.757, .213, .212], 'carbon', .046);
  for (const s of sides) {
    // Rolled fender lips, recessed wheel well shadows and rocker extensions.
    for (const z of [-1.43, 1.43]) {
      const endAngle = PI * .7;
      for (const [r, r2, paint, off] of [[.312, .371, BLACK, .982], [.365, .409, base, 1.003]]) {
        surface(paint, low ? 14 : 40, 5, (u, v) => {
          const t = mix(-endAngle, endAngle, u), radius = mix(r, r2, v);
          const x = paint === BLACK ? off : off - .076 * v ** 2;
          return [s * x, .337 + radius * Math.cos(t), z + radius * Math.sin(t)];
        });
      }
    }
    box(C, [s * .914, .098, 0], [.14, .082, 2.094], 'carbon', .016);
    box(accent, [s * .979, .125, 0], [.019, .015, 2.038]);
    box(secondary, [s * .922, .713, .411], [.026, .029, .128], 'paint', .011);
    // Door seams and safety markings.
    for (const u of [.417, .639]) {
      pipe([.203, .351, .607, .895].map(f => body.side(s, u, f, .009)), .004, C);
    }
    label(a.number, (u, v) => body.side(s, mix(.444, .585, along(s, u)), .752 - v * .538, .017), 10, 16);
    label(a.sponsor, (u, v) => body.side(s, mix(.431, .582, along(s, u)), .89 - v * .133, .015), 12, 6);
    label(a.tech, (u, v) => body.side(s, mix(.438, .555, along(s, u)), .19 - v * .103, .014), 10, 5);
    // A-pillar mirror.
    rod([s * .797, belt - .017, -.733], [s * 1.039, belt + .104, -.605], .021);
    box(base, [s * 1.046, belt + .111, -.591], [.192, .104, .148], 'paint', .041);
    box(l.helmet, [s * 1.046, belt + .135, -.592], [.19, .073, .148], 'paint', .034);
    box(METAL, [s * 1.046, belt + .111, -.518], [.148, .064, .011], 'glass', .006);
    for (const x of [.139, .417, .634]) {
      box(C, [s * x, .146, tail - .23], [.024, .179, .566], 'carbon', .012);
    }
    if (!stock) {
      // Canards and side cooling ducts.
      for (let i = 0; i < 2; i++) {
        box(C, [s * .928, .21 + i * .108, -2.113], [.136, .022, .322], 'carbon', .01, [-.192, s * .176, 0]);
      }
      surface(C, 6, 7, (u, v) => body.side(s, mix(.607, .676 - .023 * v, u), .719 - v * .423, .019), 'carbon');
      for (let j = 0; j < 4; j++) {
        surface(C, 4, 1, (u, v) => body.roof(.29 + j * .023 + v * .013, s * mix(.615, .806, u)), 'carbon');
      }
    }
    // Dark inset lamps with individual daytime running lights.
    if (stock) {
      const yaw = -s * .186;
      box(BLACK, [s * .592, .473, nose - .008], [.443, .117, .067], 'glass', .023, [0, yaw, 0]);
      for (let i = 0; i < 3; i++) {
        box('#e3f1ff', [s * (.453 + i * .13), .48, nose - .069 + i * .024], [.108, .032, .021], 'lamp');
      }
    } else {
      const lamp = (u, v, offset) => body.roof(.071 + .104 * v + .027 * u, s * (.489 + .329 * u - .031 * v), offset);
      surface(BLACK, 9, 7, (u, v) => lamp(u, v, .014), 'glass');
      for (const y of [.137, .687]) surface('#deefff', 11, 2, (u, v) => lamp(.083 + .846 * u, y + .117 * v, .023), 'lamp');
      surface('#deefff', 1, 7, (u, v) => lamp(.877 + .055 * u, .15 + .606 * v, .023), 'lamp');
    }
    box(BLACK, [s * .545, belt - .164, tail], [.526, .136, .076], 'glass', .021);
    for (let i = 0; i < (stock ? 3 : 1); i++) {
      box('#ff1927', [s * (stock ? .393 + i * .154 : .542), belt - .16, tail + .041],
        [stock ? .106 : .457, stock ? .086 : .038, .012], 'lamp');
    }
    rod([s * .349, .278, tail - .04], [s * .349, .26, tail + .077], .069, METAL, 'steel', .071, 16);
    rod([s * .349, .261, tail + .075], [s * .349, .26, tail + .081], .056, BLACK, 'carbon', .058, 16);
  }
  const grilleHeight = stock ? .202 : .19;
  if (stock) {
    box(C, [0, .473, nose - .014], [.744, .104, .052], 'carbon', .022);
    label(a.tech, (u, v) => [.427 * (.5 - u), .509 - .077 * v, nose - .046]);
  }
  box(BLACK, [0, .257, nose - .012], [stock ? 1.083 : .889, grilleHeight, .063], 'carbon', .026);
  for (let j = 0; j < (low ? 3 : 7); j++) {
    box('#373b42', [0, .183 + j * (low ? .06 : .023), nose - .044], [stock ? .994 : .793, .006, .012], 'carbon');
  }
  for (const s of sides) {
    box(BLACK, [s * .697, .259, nose + .002], [.236, .167, .112], 'carbon', .026, [0, -s * .277, 0]);
    rod([s * .614, .097, nose - .075], [s * .564, .333, nose - .031], .012, METAL, 'steel');
  }
  if (l.pattern === 'sweep') {
    for (const s of sides) {
      for (const [color, x, x2] of [[secondary, 0, .918], [accent, .964, 1]]) {
        surface(color, 18, 5, (u, v) => {
          const edge = mix(.307, .728, 1 - (1 - u) ** 2);
          return body.roof(mix(.084, .446, u), s * edge * mix(x, x2, v), .006);
        });
      }
    }
  }
  label(l.pattern === 'sweep' ? a.light : a.sponsor, (u, v) =>
    body.roof(mix(.317, .204, v), (.5 - u) * .992, .017), 16, 12);
  if (!low) {
    for (let i = 0; i < 4; i++) {
      surface(BLACK, 20, 2, (u, v) => body.roof(.335 + .011 * i + .008 * v, .813 * (u - .5), .017), 'carbon');
    }
    for (const s of sides) {
      for (const z of [.177, .353]) {
        const p = body.roof(z, s * .678, .007);
        rod(p, vec(p).add(new T.Vector3(0, .012, 0)).toArray(), .026, METAL, 'steel');
      }
    }
  }
  label(a.badge, (u, v) => body.roof(mix(.083, .04, v), (.5 - u) * .155, .013), 4, 4);
  label(a.sponsor, (u, v) => [mix(-.315, .315, u), .518 - v * .114, tail + .008]);
  // Only the exterior of the window panes renders. The cockpit view looks through them.
  function windshield(u, v) {
    return [(2 * u - 1) * mix(roofWidth, .808, v), mix(height - .045, belt - .035, v) + .029 * Math.sin(PI * v),
      mix(roofStart, screenStart, v) - .076 * Math.sin(PI * u)];
  }
  surface('#131d2b', 14, 6, windshield, 'window');
  surface(C, 14, 3, (u, v) => {
    const p = windshield(u, v * .252);
    p[2] -= .01;
    return p;
  }, 'window');
  surface('#ffffff', 12, 3, (u, v) => {
    const p = windshield(.813 - u * .626, .016 + v * .206);
    p[2] -= .025;
    return p;
  }, 'banner', a.banner);
  surface('#182331', 12, 4, (u, v) => [(1 - 2 * u) * mix(roofWidth, .794, v),
    mix(height - .064, belt + .042, v), mix(roofEnd, back, v)], 'window');
  for (const s of sides) {
    const sideGlass = (u, v) => [s * mix(roofWidth, .802, v), mix(height - .053, belt - .017, v),
      mix(mix(roofStart, screenStart, v), mix(roofEnd, back, v), u)];
    surface('#131d2b', 8, 3, (u, v) => sideGlass(along(-s, u), v), 'window');
    rod(sideGlass(0, 1), sideGlass(0, 0), .04, base, 'paint');
    rod(sideGlass(0, 0), sideGlass(1, 0), .048, base, 'paint');
    rod(sideGlass(1, 0), sideGlass(1, 1), .081, base, 'paint');
    rod(sideGlass(.666, 0), sideGlass(.572, 1), .032);
    rod(sideGlass(0, 1), sideGlass(1, 1), .034, base, 'paint');
  }
  const roof = hull(base, [[roofStart - .086, roofWidth - .042, height - .077, height - .012],
    [roofStart + .21, roofWidth, height - .055, height + .01],
    [roofEnd - .226, roofWidth, height - .056, height + .007],
    [roofEnd + .059, roofWidth, height - .097, height - .019]], .376);
  if (stock) {
    label(a.number, (u, v) => roof.roof(mix(.166, .865, u), mix(.629, -.629, v), .011), 14, 12);
    box(secondary, [0, belt + .094, tail - .094], [1.781, .224, .054], 'paint', .016, [.427, 0, 0]);
    box(accent, [0, belt + .196, tail - .047], [1.782, .018, .055]);
  } else {
    graphics(w, roof, l, 0, 1);
    for (const s of sides) {
      box(C, [s * .451, .974, 2.014], [.042, .537, .157], 'carbon', .016, [.269, 0, 0]);
      box(secondary, [s * .991, 1.237, 2.124], [.022, .203, .449], 'paint', .011);
      label(a.number, (u, v) => [s * 1.005, 1.315 - .153 * v, 2.017 + .214 * along(s, u)]);
    }
    box(secondary, [0, 1.243, 2.124], [1.985, .044, .374], 'paint', .02, [-.217, 0, 0]);
    label(a.light, (u, v) => [.832 * (.5 - u), mix(1.305, 1.244, v), mix(2.266, 1.991, v)]);
  }
}
