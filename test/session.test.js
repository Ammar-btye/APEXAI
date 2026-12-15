import assert from 'node:assert/strict';
import test from 'node:test';
import { setSpeed, TIME_STEP } from '../src/physics.js';
import { advance, createSession, ranking } from '../src/session.js';

const options = { track: 'interlagos', type: 'f1', laps: 2 };
const player = { id: 'driver', name: 'Driver' };

function closeTo(actual, expected, tolerance = 1e-6) {
  assert.ok(Math.abs(actual - expected) < tolerance, `Expected ${actual} to be within ${tolerance} of ${expected}`);
}

function placeDriver(session, driver, distance, { offset = 0, speed = 0, headingOffset = 0 } = {}) {
  const point = session.road.point(distance, offset);
  Object.assign(driver, { distance, offset });
  Object.assign(driver.state, { x: point.x, z: point.z, heading: point.heading + headingOffset, yawRate: 0 });
  setSpeed(driver.state, speed);
}

test('time trial starts timing at the line and records the best lap and finish', () => {
  const session = createSession(options, [player]);
  const [driver] = session.drivers;
  const original = structuredClone(driver.state);
  advance(session, { [driver.id]: { throttle: 1 } });
  assert.equal(session.time, -4 + TIME_STEP);
  assert.deepEqual(driver.state, original);
  assert.equal(driver.started, false);

  // Place the driver just before each timing line. The movement across the
  // line and the timing decisions still run through the normal simulation.
  session.time = 2;
  placeDriver(session, driver, -.15, { speed: 32 });
  advance(session, {});
  assert.equal(driver.started, true);
  assert.equal(driver.completed, 0);
  assert.equal(driver.lapStart, session.time);

  const length = session.track.length;
  session.time = driver.lapStart + 75 - TIME_STEP;
  placeDriver(session, driver, length - .15, { speed: 32 });
  advance(session, {});
  assert.equal(driver.completed, 1);
  closeTo(driver.best, 75);
  assert.equal(driver.finished, false);

  session.time = driver.lapStart + 69 - TIME_STEP;
  placeDriver(session, driver, 2 * length - .15, { speed: 32 });
  advance(session, {});
  assert.equal(driver.completed, 2);
  assert.equal(driver.finished, true);
  closeTo(driver.best, 69);
  assert.equal(driver.finishTime, session.time);
  const finishedDistance = driver.distance;
  advance(session, { [driver.id]: { throttle: 1 } });
  assert.equal(driver.distance, finishedDistance);
  assert.equal(driver.completed, 2);
});

test('recovering keeps the current lap, fuel and tires and backtracking cannot count another lap', () => {
  const session = createSession(options, [player]);
  const [driver] = session.drivers;
  const line = session.track.length;
  session.time = 84;
  Object.assign(driver, { started: true, completed: 1, lapStart: 82, best: 80 });

  placeDriver(session, driver, line + .12, { speed: 32, headingOffset: Math.PI });
  advance(session, {});
  assert.ok(driver.distance < line);
  assert.equal(driver.completed, 1);
  assert.equal(driver.lapStart, 82);

  placeDriver(session, driver, line + 20, { offset: 4, speed: 25 });
  Object.assign(driver.state, { fuel: 45, tire: 59, frontTire: 56, rearTire: 62 });
  advance(session, { [driver.id]: { reset: true } });
  assert.equal(driver.state.speed, 0);
  closeTo(driver.offset, 0);
  closeTo(driver.distance, line + 20);
  assert.equal(driver.completed, 1);
  assert.equal(driver.lapStart, 82);
  assert.equal(driver.best, 80);
  closeTo(driver.state.fuel, 45, .00001);
  assert.deepEqual([driver.state.tire, driver.state.frontTire, driver.state.rearTire], [59, 56, 62]);

  placeDriver(session, driver, line - .15, { speed: 32 });
  advance(session, {});
  assert.ok(driver.distance > line);
  assert.equal(driver.completed, 1);
});

test('cars hitting either wall rebound inward without teleporting down the circuit', () => {
  for (const side of [-1, 1]) {
    const session = createSession(options, [player]);
    const [driver] = session.drivers;
    session.time = 1;
    const distance = -20;
    const wall = session.track.limits(distance)[side > 0 ? 1 : 0];
    placeDriver(session, driver, distance, { offset: side * (wall - .2), speed: 34, headingOffset: side * .7 });
    driver.state.yawRate = side * .3;
    advance(session, {});

    assert.ok(Math.abs(driver.distance - distance) < 1);
    assert.ok(Math.abs(driver.offset) + .95 < wall);
    assert.ok(driver.state.speed < 34);
    assert.equal(driver.state.yawRate, 0);
    const roadHeading = session.road.point(driver.distance, 0).heading;
    const angle = driver.state.heading - roadHeading;
    const lateral = driver.state.longitudinalSpeed * Math.sin(angle) + driver.state.lateralSpeed * Math.cos(angle);
    assert.ok(side * lateral < 0);
  }
});

test('rear-end contact separates chassis and transfers momentum', () => {
  const session = createSession(options, [player, { id: 'lead', name: 'Lead' }]);
  const [rear, lead] = session.drivers;
  session.time = 1;
  placeDriver(session, rear, -41.6, { speed: 30 });
  placeDriver(session, lead, -37);
  advance(session, {});
  const gap = Math.hypot(rear.state.x - lead.state.x, rear.state.z - lead.state.z);
  assert.ok(gap >= 4.79 && gap <= 4.86);
  assert.ok(lead.state.speed > 14 && lead.state.speed < 18);
  assert.ok(rear.state.speed > 11 && rear.state.speed < 15);
  closeTo(rear.state.speed + lead.state.speed, 30, .3);
});

test('AI drivers complete a full circuit and rank by finish time', () => {
  const session = createSession({ ...options, track: 'monza', laps: 1 }, [
    { id: 'club', name: 'Club pace', ai: .69 },
    { id: 'pro', name: 'Pro pace', ai: 1 },
  ]);
  for (let i = 0; i < 200 / TIME_STEP && session.drivers.some(driver => !driver.finished); i++) {
    advance(session, {});
  }
  assert.ok(session.drivers.every(driver => driver.finished && driver.completed === 1));
  const [winner, runnerUp] = ranking(session.drivers);
  assert.equal(winner.id, 'pro');
  assert.ok(winner.finishTime < runnerUp.finishTime);
  for (const driver of session.drivers) {
    assert.ok(driver.best > 50 && driver.best < 180);
    assert.ok(driver.best < driver.finishTime);
  }
});
