import { createTrack } from './circuit.js';
import { createState, SPECS, setSpeed, setVelocity, step, TIME_STEP as dt } from './physics.js';

const clamp = (v,min,max) => Math.min(max, Math.max(min,v));
const wrap = (v,n) => (v%n+n)%n;
const angle = a => Math.atan2(Math.sin(a),Math.cos(a));

// Keep unwrapped distance along the circuit. Project onto nearby segments only:
// the opposite side of a hairpin must never move the car a sector forward.
function course(track) {
  const count = Math.ceil(track.length / 2);
  const spacing = track.length / count;
  const points = track.path.getSpacedPoints(count);
  const samples = points.slice(0,-1).map((p,i) => {
    const q = points[i+1];
    const dx = q.x-p.x, dz = q.z-p.z;
    const len = Math.hypot(dx,dz);
    return {x:p.x,z:p.z, dx:dx/len,dz:dz/len,len, heading:Math.atan2(dx,-dz)};
  });
  const at = i => samples[wrap(i,count)];
  const point = (distance, offset) => {
    const i = Math.floor(distance / spacing);
    const p = at(i), d = (distance/spacing-i)*p.len;
    return {x:p.x+p.dx*d-p.dz*offset, z:p.z+p.dz*d+p.dx*offset, heading:p.heading};
  };
  function locate(driver) {
    const index = Math.floor(driver.distance/spacing);
    let minSq = Infinity, best;
    const {x,z} = driver.state;
    for (let i=index-4;i<=index+4;i++) {
      const p = at(i);
      const d = clamp((x-p.x)*p.dx+(z-p.z)*p.dz,0,p.len);
      const dx = x-p.x-p.dx*d, dz = z-p.z-p.dz*d;
      const sq = dx*dx+dz*dz;
      if (sq >= minSq) continue;
      minSq = sq;
      best = p;
      driver.offset = dz*p.dx-dx*p.dz;
      driver.distance = (i+d/p.len)*spacing;
    }
    return best;
  }
  // Preview corner radii and solve backwards for a braking envelope.
  function pace(type) {
    const [lateral,braking] = {f1:[23,22],gt3:[14,14],nascar:[11,11]}[type];
    const max = SPECS[type].top/3.6;
    const speeds = samples.map((_,i) => {
      const curve = Math.abs(angle(at(i+5).heading-at(i-5).heading))/(spacing*10);
      return Math.min(max, Math.sqrt(lateral/Math.max(.0001,curve)));
    });
    for (let i=count*2-1;i>=0;i--) {
      speeds[i%count] = Math.min(speeds[i%count], Math.sqrt(speeds[(i+1)%count]**2+2*braking*spacing));
    }
    return distance => speeds[wrap(Math.floor(distance/spacing),count)];
  }
  return {point,locate,pace};
}

export function createSession({track:id,type,laps}, players) {
  const track = createTrack(id);
  const road = course(track);
  const drivers = players.map(({id,name,livery,ai},i) => {
    const distance = -25.6-i*7.5;
    const offset = players.length===1 ? 0 : (i%2 ? 1 : -1)*track.halfWidth*.44;
    const {x,z,heading} = road.point(distance,offset);
    return {id,name,livery,ai, distance,offset,state:createState(type,x,z,heading),
      completed:0,started:false,lapStart:0,best:null,finished:false,finishTime:null};
  });
  return {track,road,drivers, laps,type,time:-4,pace:players.some(p=>p.ai) && road.pace(type)};
}

function driveAI(session,d,i) {
  const {state:s,ai} = d;
  let target = session.pace(d.distance)*ai;
  const preferred = i%2 ? 1.85 : -1.85;
  const length=session.track.length;
  const traffic=[];
  for (const other of session.drivers) {
    if (other === d || other.finished) continue;
    const gap=wrap(other.distance-d.distance+length/2,length)-length/2;
    const closing=Math.max(0,s.speed-other.state.speed);
    if (gap < -7 || gap > 16+closing*1.4) continue;
    traffic.push({gap,other});
  }
  // Prefer a clear route on the same side. Hold the passing lane until the
  // rear wing clears the slower car, including cars a lap behind.
  let lane=preferred, best=Infinity;
  for(const option of [preferred,-preferred,4.55,-4.55,0]) {
    let cost=Math.abs(option-d.offset)*.6+Math.abs(option-preferred);
    for(const {gap,other} of traffic) {
      if(Math.abs(option-other.offset)<2.4) cost+=50-Math.min(25,Math.abs(gap));
      if(Math.abs(gap)<6 && (other.offset-option)*(other.offset-d.offset)<0) cost+=100;
    }
    if(cost<best) {best=cost;lane=option;}
  }
  for(const {gap,other} of traffic) {
    if (gap<=0 || Math.abs(other.offset-d.offset)>2.25) continue;
    const safe=Math.sqrt(other.state.speed**2+2*13*Math.max(0,gap-6));
    target=Math.min(target,safe);
  }
  const delta = clamp(target-s.speed, -16*dt, (s.type==='f1'?12:8)*dt / (1+s.speed**2/2100));
  setSpeed(s,s.speed+delta);
  d.distance += s.speed*dt;
  const movement=Math.min(3.9,s.speed*.24)*dt;
  d.offset += clamp(lane-d.offset,-movement,movement);
  const p = session.road.point(d.distance,d.offset);
  s.x=p.x; s.z=p.z;
  s.heading += angle(p.heading+Math.atan2(clamp(lane-d.offset,-movement,movement),s.speed*dt)-s.heading)*.08;
  const spec = SPECS[s.type];
  const ratio = s.speed*60*spec.finalDrive/(2*Math.PI*.35);
  s.gear=1;
  while (s.gear<spec.gears && ratio*spec.ratios[s.gear-1]>spec.redline*.86) s.gear++;
  s.rpm = Math.max(1200, ratio*spec.ratios[s.gear-1]);
}

export function advanceDriver(session,driver,input) {
  const {track,road} = session;
  const {state:s} = driver;
  if (input.reset) {
    const p = road.point(driver.distance,0);
    Object.assign(s,createState(s.type,p.x,p.z,p.heading),{
      fuel:s.fuel,tire:s.tire,frontTire:s.frontTire,rearTire:s.rearTire,
    });
    driver.offset=0;
  }
  step(s,{...input,offroad:Math.abs(driver.offset)>track.halfWidth},dt);
  const p = road.locate(driver);
  const side = Math.sign(driver.offset);
  const wall = track.limits(driver.distance)[side>0 ? 1 : 0];
  const a = angle(s.heading-p.heading);
  const extent = Math.abs(Math.cos(a)) + 2.25*Math.abs(Math.sin(a));
  const intrusion = Math.abs(driver.offset)+extent-wall;
  if (intrusion <= 0) return;
  s.x += side*p.dz*intrusion;
  s.z -= side*p.dx*intrusion;
  driver.offset -= side*intrusion;
  const normal = s.longitudinalSpeed*Math.sin(a)+s.lateralSpeed*Math.cos(a);
  if (normal*side <= 0) return;
  const forward = (s.longitudinalSpeed*Math.cos(a)-s.lateralSpeed*Math.sin(a))*.94;
  s.heading = p.heading+clamp(a,-.14,.14)*.55;
  s.yawRate = 0;
  setVelocity(s,p.dx*forward+p.dz*normal*.12,p.dz*forward-p.dx*normal*.12);
}

function contact(a,b) {
  const p=a.state, q=b.state;
  if ((p.x-q.x)**2+(p.z-q.z)**2>33) return;
  // Three overlapping circles per chassis approximate the nose, cabin and tail.
  let d=1.92,nx,nz;
  const ax=Math.sin(p.heading), az=-Math.cos(p.heading);
  const bx=Math.sin(q.heading), bz=-Math.cos(q.heading);
  for (const i of [-1.45,0,1.45]) for (const j of [-1.45,0,1.45]) {
    const x=q.x+j*bx-p.x-i*ax, z=q.z+j*bz-p.z-i*az;
    const len=Math.hypot(x,z);
    if (len<d) { d=len; nx=len?x/d:1; nz=len?z/d:0; }
  }
  if (d>=1.92) return;
  const push = (1.92-d)/2;
  p.x-=push*nx; p.z-=push*nz;
  q.x+=push*nx; q.z+=push*nz;
  const px=p.longitudinalSpeed*ax-p.lateralSpeed*az, pz=p.longitudinalSpeed*az+p.lateralSpeed*ax;
  const qx=q.longitudinalSpeed*bx-q.lateralSpeed*bz, qz=q.longitudinalSpeed*bz+q.lateralSpeed*bx;
  const impulse = Math.max(0,(px-qx)*nx+(pz-qz)*nz)*.55;
  if (impulse>0) {
    setVelocity(p,px-impulse*nx,pz-impulse*nz);
    setVelocity(q,qx+impulse*nx,qz+impulse*nz);
  }
}

export function advance(session,inputs) {
  session.time += dt;
  if (session.time<0) return;
  const {drivers,track,laps,time} = session;
  for (const [i,d] of drivers.entries()) {
    if (d.finished) continue;
    if (d.ai) driveAI(session,d,i);
    else advanceDriver(session,d,inputs[d.id] || {});
    if (!d.started && d.distance>=0) {
      d.started=true; d.lapStart=time;
    }
    if (d.distance>=(d.completed+1)*track.length) {
      const duration = time-d.lapStart;
      d.best = Math.min(d.best ?? Infinity,duration);
      d.lapStart=time;
      if (++d.completed===laps) { d.finished=true; d.finishTime=time; }
    }
    for (let j=0;j<i;j++) if (!drivers[j].finished) contact(drivers[j],d);
  }
}
export function ranking(drivers) {
  return [...drivers].sort((a,b)=>a.finished && b.finished ? a.finishTime-b.finishTime : b.distance-a.distance);
}
