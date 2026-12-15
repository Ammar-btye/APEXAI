import assert from 'node:assert/strict';
import test from 'node:test';
import { createState, setSpeed, setVelocity, SPECS, step, TIME_STEP } from '../src/physics.js';

function advance(state, input, seconds) {
  for (let i = 0; i < Math.round(seconds / TIME_STEP); i++) step(state, input);
  return state;
}

const accelerationWindows = {
  f1: { hundred: [2.7, 3.5], twoHundred: [5.5, 6.5] },
  gt3: { hundred: [3.1, 3.9], twoHundred: [8.7, 10.4] },
  nascar: { hundred: [3.9, 5.0], twoHundred: [9.6, 11.3] },
};

function between(value, [lower, upper]) {
  assert.ok(value >= lower && value <= upper, `${value} outside [${lower}, ${upper}]`);
}

for (const [type, windows] of Object.entries(accelerationWindows)) {
  test(`${type} accelerates and reaches its speed envelope through the gearbox`, () => {
    const car = createState(type);
    const spec = SPECS[type];
    let hundred, twoHundred;
    for (let i = 1; i <= 80 / TIME_STEP; i++) {
      step(car, { throttle: 1 });
      if (car.speed >= 100 / 3.6) hundred ??= i * TIME_STEP;
      if (car.speed >= 200 / 3.6) twoHundred ??= i * TIME_STEP;
    }
    between(hundred, windows.hundred);
    between(twoHundred, windows.twoHundred);
    between(car.speed * 3.6, [spec.top - 5, spec.top + 5]);
    assert.equal(car.gear, spec.gears);
    assert.equal(car.x, 0);
    assert.ok(car.z < 0);
    assert.ok(car.fuel > 90 && car.fuel < 100);
    assert.ok(car.tire < 100);
  });
}

function brakingRun(type, initial, target, wet = 0) {
  const car = createState(type);
  car.gear = SPECS[type].gears;
  setSpeed(car, initial / 3.6);
  let time = 0, lock = 0, abs = false;
  while (car.speed > target / 3.6 && time < 10) {
    step(car, { brake: 1, wet });
    time += TIME_STEP;
    lock = Math.max(lock, -car.frontSlip);
    abs ||= car.absActive;
  }
  return { car, time, distance: -car.z, lock, abs };
}

test('downforce-assisted braking slows the F1 car from 325 to 123 km/h', () => {
  const dry = brakingRun('f1', 325, 123);
  const wet = brakingRun('f1', 325, 123, 1);
  between(dry.time, [1.9, 2.5]);
  between(dry.distance, [110, 139]);
  assert.ok(wet.distance > dry.distance * 1.5);
  assert.ok(dry.lock > .9);
  assert.equal(dry.abs, false);
  advance(dry.car, { brake: 1 }, 5);
  assert.equal(dry.car.speed, 0);
});

test('GT3 uses ABS and traction control when grip is limited', () => {
  const wet = brakingRun('gt3', 240, 123, 1);
  assert.equal(wet.abs, true);
  assert.ok(wet.lock < .28);
  const launch = createState('gt3');
  advance(launch, { throttle: 1, wet: 1 }, 1);
  assert.equal(launch.tcActive, true);
  assert.ok(launch.rearSlip < .25);
});

test('manual shifts, steering recovery, and state serialization are deterministic', () => {
  const car = createState('f1');
  advance(car, { throttle: .7, auto: false }, 5);
  assert.equal(car.gear, 1);
  step(car, { throttle: .7, auto: false, shift: 1 });
  assert.equal(car.gear, 2);
  advance(car, { throttle: .7, auto: false }, .5);
  assert.equal(car.gear, 2);

  setSpeed(car, 50);
  car.gear = 5;
  car.heading = 0;
  car.x = car.z = 0;
  const copy = JSON.parse(JSON.stringify(car));
  const steering = { steer: .65, throttle: .34, auto: false };
  advance(car, steering, 1);
  advance(copy, steering, 1);
  assert.deepEqual(copy, car);
  assert.ok(car.x > 1 && car.z < 0 && car.heading > 0);
  assert.ok(car.lateralAcceleration > 15);
  advance(car, {}, 1);
  assert.ok(Math.abs(car.yawRate) < .08);

  car.heading = Math.PI / 2;
  setVelocity(car, 15, 5);
  assert.ok(Math.abs(car.longitudinalSpeed - 15) < .01);
  assert.ok(Math.abs(car.lateralSpeed - 5) < .01);
  setSpeed(car, 0);
  assert.equal(car.speed, 0);
  assert.equal(car.longitudinalSpeed, 0);
});
