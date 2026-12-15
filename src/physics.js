// Representative circuit setups. Published mass, power and gear count anchor
// the classes; torque curves, individual ratios and aero maps are calibrated.
const CONFIGS = {
  f1: {
    name: 'FORMULA ONE', power: 1000, mass: 800, top: 349, redline: 15000,
    wheelbase: 3.60, track: 1.62, cgHeight: .31, frontWeight: .455,
    wheelRadius: .365, wheelMass: 26, yawInertia: 1.53,
    // Gears 2–8 fit the median RPM/speed on the bundled OpenF1 laps
    // away from shifts, assuming the rolling radius and final drive here.
    // Neither reference lap used first gear, so launch gearing is estimated.
    ratios: [3.84, 3.125, 2.740, 2.299, 1.925, 1.666, 1.448, 1.288],
    finalDrive: 3.80, efficiency: .94, idle: 3600, shiftRpm: 12150,
    shiftTime: .055, launchRpm: 8200, launchClutch: .92, lowGearTorque: [.39, .60, .83],
    torque: [[3600, .42], [5500, .65], [7500, .88], [9200, 1], [10500, .99],
      [11750, .88], [12800, .79], [14000, .68], [15000, .58]],
    dragArea: 1.16, liftArea: 4.10, frontAero: .446, rolling: .013,
    gripX: 1.75, gripY: 1.83, rearGrip: .99, wetGrip: .60,
    lateralStiffness: 15.4, rearStiffness: 1.17, longitudinalStiffness: 24, slideLoss: .24,
    brakeForce: 36700, brakeBias: .58, abs: false, tc: false, engineBrake: 740,
    steeringLock: .47, steeringTime: .075, rollBias: .51,
    fuelKg: 110, consumption: .139, tireOptimum: 91, tireWear: .0105,
  },
  gt3: {
    name: 'GT3', power: 558, mass: 1250, top: 282, redline: 9250,
    wheelbase: 2.507, track: 1.68, cgHeight: .44, frontWeight: .418,
    wheelRadius: .343, wheelMass: 32, yawInertia: 1.33,
    ratios: [3.15, 2.35, 1.83, 1.51, 1.24, .995],
    finalDrive: 4.14, efficiency: .91, idle: 1250, shiftRpm: 9000,
    shiftTime: .084, launchRpm: 4100, launchClutch: .73, lowGearTorque: [.89],
    torque: [[1250, .42], [2900, .66], [4600, .83], [6200, 1], [7400, .99],
      [8400, .92], [9000, .82], [9250, .78]],
    dragArea: 1.07, liftArea: 1.34, frontAero: .415, rolling: .015,
    gripX: 1.53, gripY: 1.60, rearGrip: 1.03, wetGrip: .67,
    lateralStiffness: 14.6, rearStiffness: 1.12, longitudinalStiffness: 23, slideLoss: .23,
    brakeForce: 26000, brakeBias: .60, abs: true, tc: true, engineBrake: 1120,
    steeringLock: .53, steeringTime: .088, rollBias: .48,
    fuelKg: 84, consumption: .315, tireOptimum: 86, tireWear: .0077,
  },
  nascar: {
    name: 'NASCAR', power: 670, mass: 1497, top: 312, redline: 9000,
    wheelbase: 2.794, track: 1.70, cgHeight: .54, frontWeight: .527,
    wheelRadius: .348, wheelMass: 38, yawInertia: 1.63,
    ratios: [2.61, 1.85, 1.40, 1.11, .871],
    finalDrive: 4.17, efficiency: .90, idle: 1100, shiftRpm: 8650,
    shiftTime: .135, launchRpm: 4800, launchClutch: .82, lowGearTorque: [.72],
    torque: [[1100, .40], [2800, .65], [4200, .82], [5750, 1], [7000, .99],
      [8000, .93], [8650, .85], [9000, .80]],
    dragArea: .956, liftArea: .72, frontAero: .428, rolling: .016,
    gripX: 1.41, gripY: 1.43, rearGrip: .99, wetGrip: .63,
    lateralStiffness: 12.2, rearStiffness: 1.17, longitudinalStiffness: 21, slideLoss: .28,
    brakeForce: 25200, brakeBias: .65, abs: false, tc: false, engineBrake: 1400,
    steeringLock: .54, steeringTime: .104, rollBias: .60,
    fuelKg: 58, consumption: .325, tireOptimum: 84, tireWear: .0091,
  },
};

const G = 9.81;
const HALF_AIR_DENSITY = .6;
const HP_IN_WATTS = 745.7;
const RPM_PER_RADIAN = 60 / (2 * Math.PI);
export const TIME_STEP = 1 / 120;

const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
const unit = n => clamp(n, 0, 1);
const mix = (a, b, t) => a + (b - a) * t;
const smooth = t => t * t * (3 - 2 * t);
const approach = (current, target, dt, time) => mix(current, target, dt / (time + dt));
const slowBy = (value, amount) => Math.sign(value) * Math.max(0, Math.abs(value) - amount);

for (const spec of Object.values(CONFIGS)) {
  const peakPowerPerNm = Math.max(...spec.torque.map(([rpm, tq]) => rpm * tq / RPM_PER_RADIAN));
  spec.peakTorque = spec.power * HP_IN_WATTS / peakPowerPerNm;
  spec.gears = spec.ratios.length;
}
export const SPECS = Object.freeze(Object.fromEntries(Object.entries(CONFIGS).map(([type, spec]) => [
  type, Object.freeze({
    name: spec.name, power: spec.power, mass: spec.mass, redline: spec.redline, gears: spec.gears,
    top: spec.top, ratios: Object.freeze([...spec.ratios]), finalDrive: spec.finalDrive,
    abs: spec.abs, tc: spec.tc,
  }),
])));

export function createState(type, x = 0, z = 0, heading = 0) {
  const spec = Object.hasOwn(CONFIGS, type) ? CONFIGS[type] : null;
  if (!spec) throw new RangeError('Unknown vehicle class');
  return {
    type, x, z, heading, speed: 0, longitudinalSpeed: 0, lateralSpeed: 0, yawRate: 0,
    yawAcceleration: 0, rpm: spec.idle, gear: 1, fuel: 100, tire: 100,
    frontTire: 100, rearTire: 100, frontTemp: spec.tireOptimum - 6, rearTemp: spec.tireOptimum - 6,
    throttle: 0, brake: 0, steerAngle: 0, shiftTimer: 0, shiftCooldown: 0,
    longitudinalAcceleration: 0, lateralAcceleration: 0, frontWheelSpeed: 0, rearWheelSpeed: 0,
    frontSlip: 0, rearSlip: 0, frontSlipAngle: 0, rearSlipAngle: 0,
    absActive: false, tcActive: false, downforce: 0,
  };
}

// Use these when the collision system needs to change the actual motion.
export function setSpeed(state, speed) {
  const target = Math.max(0, speed);
  const current = Math.hypot(state.longitudinalSpeed, state.lateralSpeed);
  if (current > .001) {
    const scale = target / current;
    state.longitudinalSpeed *= scale;
    state.lateralSpeed *= scale;
  } else {
    state.longitudinalSpeed = target;
    state.lateralSpeed = 0;
  }
  state.speed = target;
  state.frontWheelSpeed = state.longitudinalSpeed;
  state.rearWheelSpeed = state.longitudinalSpeed;
}

export function setVelocity(state, vx, vz) {
  const sin = Math.sin(state.heading);
  const cos = Math.cos(state.heading);
  state.longitudinalSpeed = vx * sin - vz * cos;
  state.lateralSpeed = vx * cos + vz * sin;
  state.speed = Math.hypot(vx, vz);
  state.frontWheelSpeed = state.longitudinalSpeed;
  state.rearWheelSpeed = state.longitudinalSpeed;
}

function torqueAt(spec, rpm) {
  const curve = spec.torque;
  for (let i = 1; i < curve.length; i++) {
    const [highRpm, highTorque] = curve[i];
    if (rpm <= highRpm) {
      const [lowRpm, lowTorque] = curve[i - 1];
      return spec.peakTorque * mix(lowTorque, highTorque, unit((rpm - lowRpm) / (highRpm - lowRpm)));
    }
  }
  return spec.peakTorque * curve.at(-1)[1];
}

function updateGear(state, spec, input, dt) {
  state.shiftTimer = Math.max(0, state.shiftTimer - dt);
  state.shiftCooldown = Math.max(0, state.shiftCooldown - dt);
  if (state.shiftTimer > 0) return;

  const rpmAtRatio = Math.max(0, state.longitudinalSpeed) * RPM_PER_RADIAN / spec.wheelRadius * spec.finalDrive;
  const currentRpm = rpmAtRatio * spec.ratios[state.gear - 1];
  const lowerRpm = rpmAtRatio * spec.ratios[state.gear - 2];
  let shift = Math.sign(input.shift ?? 0);
  if (!shift && input.auto !== false && state.shiftCooldown === 0) {
    const tractionRpm = currentRpm * clamp(1 + state.rearSlip, 1, 1.07);
    if (tractionRpm > spec.shiftRpm && state.throttle > .38) shift = 1;
    else if (currentRpm < spec.shiftRpm * mix(.58, .76, state.brake) && lowerRpm < spec.shiftRpm * .92) shift = -1;
  }
  if (shift < 0 && lowerRpm > spec.redline * .99) return;

  const target = clamp(state.gear + shift, 1, spec.gears);
  if (target === state.gear) return;
  state.gear = target;
  state.shiftTimer = spec.shiftTime;
  state.shiftCooldown = spec.shiftTime + .09;
}

// Outside tires carry more load. Their extra grip is smaller than the grip
// the inside tires lose, so the axle's total force falls with load transfer.
function effectiveLoad(load, transfer, reference) {
  const half = load * .5;
  const shift = clamp(transfer, -half * .98, half * .98);
  const left = half - shift;
  const right = half + shift;
  return left * Math.pow(left / reference, -.13) + right * Math.pow(right / reference, -.13);
}

function tireCondition(wear, temp, optimum) {
  return (1 - .30 * Math.pow(1 - wear / 100, 1.35)) *
    (1 - .15 * unit(Math.abs(temp - optimum) / 50));
}

// Fiala-style brush saturation in a combined longitudinal/lateral friction
// ellipse, followed by a gradual drop from peak force to sliding friction.
function brushScale(magnitude, slideLoss) {
  if (magnitude < 3) return 1 - magnitude / 3 + magnitude * magnitude / 27;
  return (1 - slideLoss * smooth(unit((magnitude - 3) / 8))) / magnitude;
}

function axleForce(wheel, forward, side, load, grip, drive, brake, spec, dt, rear = false) {
  const slipSpeed = Math.max(4.5, Math.abs(forward));
  const slipAngle = -Math.atan2(side, slipSpeed);
  const lateralSlip = spec.lateralStiffness * (rear ? spec.rearStiffness : 1) * Math.tan(slipAngle);
  const capX = load * grip * spec.gripX;
  const capY = load * grip * spec.gripY;
  const travel = dt / spec.wheelMass;
  const freeWheel = wheel + drive * travel;
  const brakeTravel = brake * travel;

  // Solve wheel rotation and contact force together. Explicit integration
  // of a stiff tire at parking-lot speeds makes the contact oscillate.
  const radius = capX * travel;
  let low = slowBy(freeWheel - radius, brakeTravel);
  let high = slowBy(freeWheel + radius, brakeTravel);
  for (let i = 0; i < 12; i++) {
    const trial = (low + high) * .5;
    const sx = spec.longitudinalStiffness * (trial - forward) / slipSpeed;
    const force = capX * sx * brushScale(Math.hypot(sx, lateralSlip), spec.slideLoss);
    if (trial > slowBy(freeWheel - force * travel, brakeTravel)) high = trial;
    else low = trial;
  }
  const wheelSpeed = (low + high) * .5;
  const slip = (wheelSpeed - forward) / slipSpeed;
  const sx = spec.longitudinalStiffness * slip;
  const scale = brushScale(Math.hypot(sx, lateralSlip), spec.slideLoss);
  return { x: sx * scale * capX, y: lateralSlip * scale * capY, wheelSpeed, slip, slipAngle };
}

function tractionBudget(load, grip, side, forward, spec, rear = false) {
  const angle = Math.atan2(side, Math.max(4.5, Math.abs(forward)));
  const demand = spec.lateralStiffness * (rear ? spec.rearStiffness : 1) * Math.tan(angle);
  const lateral = Math.min(.97, Math.abs(demand * brushScale(Math.abs(demand), spec.slideLoss)));
  return spec.gripX * load * grip * Math.sqrt(1 - lateral * lateral);
}

function tireUse(contact, forward) {
  return Math.abs(contact.x * (contact.wheelSpeed - forward)) +
    Math.abs(contact.y * Math.tan(contact.slipAngle) * Math.max(4.5, Math.abs(forward)));
}

export function step(state, input, dt = TIME_STEP) {
  const spec = CONFIGS[state.type];
  const mass = spec.mass + spec.fuelKg * state.fuel / 100;
  const wheelbase = spec.wheelbase;
  const frontArm = wheelbase * (1 - spec.frontWeight);
  const rearArm = wheelbase * spec.frontWeight;
  const u = state.longitudinalSpeed;
  const v = state.lateralSpeed;
  const speed = state.speed;
  const yaw = state.yawRate;
  const offroad = Boolean(input.offroad);
  const wet = unit(input.wet ?? 0);
  const surface = (offroad ? .51 : 1) * (1 - wet * (1 - spec.wetGrip + .12 * smooth(unit((speed - 24) / 52))));
  const air = HALF_AIR_DENSITY * speed * speed;

  state.throttle = approach(state.throttle, unit(input.throttle ?? 0), dt, .072);
  state.brake = approach(state.brake, unit(input.brake ?? 0), dt, .047);
  const gas = state.fuel > 0 ? Math.max(0, state.throttle - state.brake * 1.35) : 0;

  // Scale the steering rack's available travel with speed for binary keys.
  // Faster corners still benefit from the aero load in the physical model.
  const steerBase = G + air * spec.liftArea / mass;
  const availableSteer = Math.min(spec.steeringLock,
    .016 + Math.atan(wheelbase * steerBase * spec.gripY * .90 / Math.max(1, speed * speed)));
  state.steerAngle = approach(state.steerAngle, clamp(input.steer ?? 0, -1, 1) * availableSteer, dt, spec.steeringTime);
  const sin = Math.sin(state.steerAngle);
  const cos = Math.cos(state.steerAngle);
  const frontLateral = v + frontArm * yaw;
  const frontForward = u * cos + frontLateral * sin;
  const frontSide = frontLateral * cos - u * sin;
  const rearSide = v - rearArm * yaw;

  const downforce = air * spec.liftArea;
  const frontStatic = mass * G * spec.frontWeight;
  const transfer = mass * state.longitudinalAcceleration * spec.cgHeight / wheelbase;
  const totalLoad = mass * G + downforce;
  const frontLoad = clamp(frontStatic + downforce * spec.frontAero - transfer, totalLoad * .10, totalLoad * .90);
  const crossTransfer = mass * state.lateralAcceleration * spec.cgHeight / spec.track;
  const frontTireLoad = effectiveLoad(frontLoad, crossTransfer * spec.rollBias, spec.mass * G * spec.frontWeight * .5);
  const rearTireLoad = effectiveLoad(totalLoad - frontLoad, crossTransfer * (1 - spec.rollBias),
    spec.mass * G * (1 - spec.frontWeight) * .5);
  const frontGrip = surface * tireCondition(state.frontTire, state.frontTemp, spec.tireOptimum);
  const rearGrip = surface * spec.rearGrip * tireCondition(state.rearTire, state.rearTemp, spec.tireOptimum);

  updateGear(state, spec, input, dt);
  const ratio = spec.ratios[state.gear - 1] * spec.finalDrive;
  const coupledRpm = Math.max(0, state.rearWheelSpeed) * ratio * RPM_PER_RADIAN / spec.wheelRadius;
  const launchRpm = mix(spec.idle, spec.launchRpm, gas);
  state.rpm = approach(state.rpm, clamp(Math.max(launchRpm, coupledRpm), spec.idle, spec.redline), dt,
    state.shiftTimer > 0 ? .029 : .044);
  const limiter = 1 - smooth(unit((coupledRpm - spec.redline * .974) / (spec.redline * .027)));
  const motorTorque = torqueAt(spec, state.rpm) * gas * limiter;
  const clutch = mix(state.gear === 1 ? spec.launchClutch : .31, 1, unit(coupledRpm / spec.launchRpm));
  const gearTorque = spec.lowGearTorque[state.gear - 1] ?? 1;
  const requestedDrive = state.shiftTimer > 0 ? 0 : motorTorque * ratio * spec.efficiency * clutch * gearTorque / spec.wheelRadius;

  let frontBrake = spec.brakeForce * state.brake * spec.brakeBias;
  let rearBrake = spec.brakeForce * state.brake * (1 - spec.brakeBias);
  let drive = requestedDrive;
  state.absActive = false;
  state.tcActive = false;
  if (spec.abs || spec.tc) {
    const rearBudget = tractionBudget(rearTireLoad, rearGrip, rearSide, u, spec, true);
    if (spec.abs) {
      const frontLimit = tractionBudget(frontTireLoad, frontGrip, frontSide, frontForward, spec) * .97;
      const rearLimit = rearBudget * .97;
      state.absActive = speed > 1 && (frontBrake > frontLimit || rearBrake > rearLimit);
      frontBrake = Math.min(frontBrake, frontLimit);
      rearBrake = Math.min(rearBrake, rearLimit);
    }
    if (spec.tc) {
      const driveLimit = rearBudget * .98;
      state.tcActive = drive > driveLimit;
      drive = Math.min(drive, driveLimit);
    }
  }
  rearBrake += spec.engineBrake * (1 - gas) * unit(coupledRpm / spec.shiftRpm) *
    unit(Math.abs(u) / 8) * (state.shiftTimer > 0 ? 0 : 1);

  const front = axleForce(state.frontWheelSpeed, frontForward, frontSide, frontTireLoad, frontGrip,
    0, frontBrake, spec, dt);
  const rear = axleForce(state.rearWheelSpeed, u, rearSide, rearTireLoad, rearGrip, drive, rearBrake, spec, dt, true);
  const frontX = front.x * cos - front.y * sin;
  const frontY = front.x * sin + front.y * cos;
  const rolling = (spec.rolling + (offroad ? .112 : 0)) * totalLoad;
  const drag = air * (spec.dragArea + (offroad ? .74 : 0));
  const resistance = Math.min(rolling + drag, mass * speed / dt);
  const dirU = speed > .001 ? u / speed : 0;
  const dirV = speed > .001 ? v / speed : 0;
  const ax = (frontX + rear.x - resistance * dirU) / mass;
  const ay = (frontY + rear.y - resistance * dirV) / mass;
  const yawAcceleration = (frontArm * frontY - rearArm * rear.y) / (mass * spec.yawInertia);

  // Integrate momentum in world space and then project it back into the
  // rotated body frame. A slide retains its direction as the body yaws.
  const headingSin = Math.sin(state.heading);
  const headingCos = Math.cos(state.heading);
  const forwardMomentum = u + ax * dt;
  const lateralMomentum = v + ay * dt;
  let vx = forwardMomentum * headingSin + lateralMomentum * headingCos;
  let vz = -forwardMomentum * headingCos + lateralMomentum * headingSin;
  const nextSpeed = Math.hypot(vx, vz);
  if (nextSpeed < .09 && speed < .12 && gas < .02) {
    vx = 0;
    vz = 0;
  }
  state.yawRate = yaw + yawAcceleration * dt;
  if (nextSpeed < .12 && gas < .02) state.yawRate = approach(state.yawRate, 0, dt, .045);
  state.heading = Math.atan2(Math.sin(state.heading + state.yawRate * dt), Math.cos(state.heading + state.yawRate * dt));
  state.longitudinalSpeed = vx * Math.sin(state.heading) - vz * Math.cos(state.heading);
  state.lateralSpeed = vx * Math.cos(state.heading) + vz * Math.sin(state.heading);
  state.speed = Math.hypot(vx, vz);
  state.x += vx * dt;
  state.z += vz * dt;
  state.longitudinalAcceleration = approach(state.longitudinalAcceleration, ax, dt, .075);
  state.lateralAcceleration = approach(state.lateralAcceleration, ay, dt, .087);
  state.yawAcceleration = yawAcceleration;
  state.frontWheelSpeed = front.wheelSpeed;
  state.rearWheelSpeed = rear.wheelSpeed;
  state.frontSlip = front.slip;
  state.rearSlip = rear.slip;
  state.frontSlipAngle = front.slipAngle;
  state.rearSlipAngle = rear.slipAngle;
  state.downforce = downforce;

  const engineWatts = requestedDrive > 0 ? motorTorque * state.rpm / RPM_PER_RADIAN : 0;
  const fuelFlow = (gas > .01 || coupledRpm < spec.idle * 1.25 ? .00065 : 0) +
    engineWatts * spec.consumption / 3_600_000;
  state.fuel = Math.max(0, state.fuel - 100 * fuelFlow * dt / spec.fuelKg);
  const frontScrub = tireUse(front, frontForward);
  const rearScrub = tireUse(rear, u);
  const runningTemp = 60 + Math.min(24, speed * .35) - (wet * 13);
  state.frontTemp = approach(state.frontTemp, runningTemp + Math.min(56, frontScrub / 450), dt, 26);
  state.rearTemp = approach(state.rearTemp, runningTemp + Math.min(56, rearScrub / 450), dt, 26);
  const wear = spec.tireWear * unit(speed / 18) * (offroad ? 1.22 : 1);
  state.frontTire = Math.max(0, state.frontTire - wear * (1 + frontScrub / 10500) * dt);
  state.rearTire = Math.max(0, state.rearTire - wear * (1 + rearScrub / 10500) * dt);
  state.tire = (state.frontTire + state.rearTire) * .5;
  return state;
}
