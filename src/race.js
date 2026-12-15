import * as T from 'three';
import { $,all,clock,trackMap } from './ui.js';
import { createCar, updateCockpit } from './vehicles.js';
import { buildCircuit } from './circuit.js';
import { SPECS,TIME_STEP } from './physics.js';
import { advance,advanceDriver,createSession,ranking } from './session.js';
import { contactShadow } from './studio.js';
import { loadReference } from './telemetry.js';
import qualifying from './data/qualifying.json';
import './race.css';

export const cameras=['Chase','Cockpit','T-cam','Bumper','Aerial'];
const gridColors=['#208aff','#ffe531','#a452ff','#63ed95','#f93466','#ff981a','#94dfdf'];
function competitors(prefs) {
  const drivers=[{id:'local',name:'You',livery:prefs.liveries[prefs.type]}];
  if (prefs.mode==='cpu') {
    const names=['Lopez','Russo','Weber','Martin','Kato'];
    for (let i=0;i<names.length;i++) {
      drivers.push({id:'ai'+i,name:names[i],ai:Number(prefs.difficulty)*(1-i*.036),
        livery:{base:gridColors[i],number:String(24+i*9),pattern:i%2?'stripe':'sweep',sponsor:names[i]}});
    }
    drivers.splice(3,0,drivers.shift());
  }
  return drivers;
}

function engine(prefs,type) {
  if (!window.AudioContext) return {update(){},dispose(){}};
  const audio=new AudioContext(), master=audio.createGain(), tone=audio.createBiquadFilter();
  master.gain.value=0;
  master.connect(audio.destination);tone.connect(master);
  const voices=[1,.5,1.006,2].map((order,i)=>{
    const oscillator=audio.createOscillator(),level=audio.createGain();
    oscillator.type=i===1?'triangle':'sawtooth';
    level.gain.value=[.5,.55,.23,.11][i];
    oscillator.connect(level).connect(tone);
    oscillator.start();
    return {oscillator,order};
  });
  return {
    update(s,paused) {
      const t=audio.currentTime;
      const hz=s.rpm/60*(type==='f1'?3:type==='gt3'?3:4);
      for (const {oscillator,order} of voices) oscillator.frequency.setTargetAtTime(hz*order,t,.029);
      tone.frequency.setTargetAtTime(hz*(2+s.throttle*3),t,.06);
      const volume=prefs.muted||paused ? 0 : prefs.volume*.0011*(.38+s.throttle*.62);
      master.gain.setTargetAtTime(volume,t,.035);
    },
    dispose(){audio.close();},
  };
}

function follow(camera,car,mode,aspect,speed) {
  const [x,y,z]=car.userData.cockpit;
  const formula=car.name==='f1';
  // eye x/y/z, target x/y/z, vertical FOV. Local -Z points down the nose.
  const views={
    Chase:[0,formula?2.1:2.42,6.5,0,.67,-5.7,53+speed*.065],
    Cockpit:[x,y,z,x,y-.31,-10,65],
    'T-cam':[0,formula?1.31:1.68,.52,0,.54,-6.8,68],
    Bumper:[0,.48,-2.87,0,.49,-20,64],
    Aerial:[0,26,14,0,0,-5,56],
  };
  const [cx,cy,cz,tx,ty,tz,fov]=views[mode];
  camera.position.set(cx,cy,cz).applyQuaternion(car.quaternion).add(car.position);
  camera.lookAt(new T.Vector3(tx,ty,tz).applyQuaternion(car.quaternion).add(car.position));
  camera.fov=aspect<1 ? Math.min(fov/aspect,96) : fov;
  camera.aspect=aspect;
  camera.updateProjectionMatrix();
}

function disposeScene(scene) {
  const resources=new Set([scene.background]);
  scene.traverse(obj=>{
    if (obj.isInstancedMesh) resources.add(obj);
    if (!obj.isMesh) return;
    resources.add(obj.geometry);
    for(const m of [obj.material].flat()) {
      resources.add(m);
      for(const prop of Object.values(m)) if(prop?.isTexture) resources.add(prop);
    }
  });
  resources.forEach(resource=>resource?.dispose?.());
}

export function runRace({preview,prefs,config,socket,raceMenu,results,mute,save}) {
  const {renderer,env}=preview;
  const session=createSession(config||prefs,config?.players||competitors(prefs));
  const {track,type}=session;
  const recordKey=track.id+'-'+type;
  const id=config?.id||'local';
  const local=()=>session.drivers.find(d=>d.id===id);
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(55,1,.065,4400);
  scene.environment=env;scene.environmentIntensity=.56;
  buildCircuit(scene,track);
  const vehicles=new Map();
  for (const driver of session.drivers) {
    const car=createCar(type,driver.livery,{lowDetail:driver.id!==id});
    car.add(contactShadow(car));
    scene.add(car);
    vehicles.set(driver.id,car);
  }
  const engineSound=engine(prefs,type);
  renderer.setPixelRatio(Math.min(1.75,devicePixelRatio));
  renderer.toneMapping=T.NoToneMapping;
  function resize() {renderer.setSize(innerWidth,innerHeight,false);}
  resize();
  const map=trackMap($('#map svg'),track,true);
  const compare=!socket && type==='f1' && prefs.mode==='trial' && prefs.reference;
  let reference=qualifying[track.id];
  if (compare) loadReference(track.id).then(result=>{reference=result;}).catch(()=>{});
  const keys=new Set(), controller=new AbortController();
  const {signal}=controller;
  let paused=false,finished=false,shift=0,reset=false,seq=0,frame,accumulator=0,last;
  let pending=[],lastInput=0;
  const inputs={};
  function setCamera() {
    prefs.camera=cameras[(cameras.indexOf(prefs.camera)+1)%cameras.length];
    $('#camera').value=prefs.camera;
    $('#camera-btn span').textContent=prefs.camera;save();
  }
  $('#camera-btn span').textContent=prefs.camera;
  $('#camera-btn').addEventListener('click',setCamera,{signal});
  $('#pause').addEventListener('click',raceMenu,{signal});
  window.addEventListener('resize',resize,{signal});
  window.addEventListener('keydown',event=>{
    if (paused || finished) return;
    const key=event.key.toLowerCase();
    if (['arrowup','arrowdown','arrowleft','arrowright','escape'].includes(key)) event.preventDefault();
    if (event.repeat) return;
    if (key==='escape') {raceMenu();return;}
    if (key==='c') setCamera();
    if (key==='m') mute();
    if (key==='r') reset=true;
    if (key==='q'||key==='e') shift=key==='q'?-1:1;
    keys.add(key);
  },{signal});
  window.addEventListener('keyup',event=>keys.delete(event.key.toLowerCase()),{signal});
  window.addEventListener('blur',()=>{keys.clear();if(!paused&&!socket&&!finished) raceMenu();},{signal});
  for(const el of all('[data-key]')) {
    el.addEventListener('pointerdown',e=>{el.setPointerCapture(e.pointerId);keys.add(el.dataset.key);},{signal});
    el.addEventListener('lostpointercapture',()=>keys.delete(el.dataset.key),{signal});
  }
  function keyboard() {
    return {throttle:Number(keys.has('w')||keys.has('arrowup')),
      brake:Number(keys.has('s')||keys.has('arrowdown')),
      steer:Number(keys.has('d')||keys.has('arrowright'))-Number(keys.has('a')||keys.has('arrowleft')),
      auto:prefs.transmission==='auto',shift,reset};
  }

  // Predict only the local car. Snapshots replace the simulation state, then
  // locally buffered control samples newer than the server's ack are replayed.
  function snapshot(msg) {
    if(finished) return;
    session.drivers=msg.drivers;session.time=msg.time;
    pending=pending.filter(p=>p.seq>msg.ack);
    const me=local();
    for(const entry of pending) {
      if(session.time>=0 && !me.finished) advanceDriver(session,me,entry.input);
    }
  }
  function simulate() {
    const input=keyboard();
    if (socket) {
      // At most one message per 3 simulation ticks, except for one-shot actions.
      if ((seq%3===0 || shift || reset) && socket.readyState===1 && socket.bufferedAmount<65536) {
        socket.send(JSON.stringify({op:'input',seq,...input}));
        lastInput=seq;
      }
      if(session.time>=0 && !local().finished) {
        pending.push({seq:lastInput,input});
        if(pending.length>36) pending.shift();
        advanceDriver(session,local(),input);
      }
      seq++;
    } else {
      inputs[id]=input;
      advance(session,inputs);
    }
    shift=0;reset=false;
  }
  const hud={};
  for(const field of ['speed','gear','rpm','wear','time','lap','position','best','notice','signal','f1']) hud[field]=$('#'+field);
  const revBar=$('#rev-bar div');
  function updateHUD(me,order) {
    const {state:s}=me, {time,laps}=session;
    hud.speed.textContent=Math.round(s.speed*3.6);
    hud.gear.textContent=s.gear;
    hud.rpm.textContent=Math.round(s.rpm)+' RPM';
    hud.wear.textContent='Fuel '+Math.round(s.fuel)+'%   ·   Tires '+Math.round(s.tire)+'%';
    revBar.style.transform='scaleX('+Math.min(1,s.rpm/SPECS[type].redline)+')';
    hud.time.textContent=clock(me.started?time-me.lapStart:0);
    hud.lap.textContent='Lap '+Math.min(laps,me.completed+1)+' / '+laps;
    hud.position.textContent=socket || order.length>1?'P'+(order.indexOf(me)+1)+' / '+order.length:'Time trial';
    if (me.best && me.best < (prefs.records[recordKey]??Infinity)) {
      prefs.records[recordKey]=me.best;
      save();
    }
    hud.best.textContent='Best  '+clock(prefs.records[recordKey]);
    hud.signal.textContent=time<0?(time<-3?'Ready':Math.ceil(-time)):time<.78?'Go':'';
    const tangent=session.road.point(me.distance,0).heading;
    hud.notice.textContent=Math.cos(s.heading-tangent)<-.35?'Wrong way  ·  R to recover':
      Math.abs(me.offset)>track.halfWidth?'Off track  ·  R to recover':'';
    hud.f1.hidden=!compare;
    if (compare) {
      const progress=Math.max(0,me.distance%track.length)/track.length*10000;
      const [,kmh,gear,rpm]=reference.trace.find(p=>p[0]>=progress)||reference.trace.at(-1);
      hud.f1.textContent='OpenF1   /   #16   ·   Q 2024    '+clock(reference.duration)+'\n'+kmh+' km/h    ·    G'+gear+'    ·    '+rpm+' rpm';
    }
    map(session.drivers,id);
  }
  function draw(now) {
    const delta=last===undefined ? 0 : Math.min(.2,(now-last)/1000);
    last=now;
    if (!paused || socket) {
      accumulator+=delta;
      while(accumulator>=TIME_STEP) {
        simulate();
        accumulator-=TIME_STEP;
      }
      const me=local();
      const order=ranking(session.drivers);
      for (const [key,car] of vehicles) {
        const d=session.drivers.find(r=>r.id===key);
        car.visible=!!d && (!d.finished||key===id);
        if (!car.visible) continue;
        const s=d.state;
        const blend=socket && car.userData.placed ? 1-Math.exp(-delta*(id===key?38:18)):1;
        car.position.x+=(s.x-car.position.x)*blend;
        car.position.z+=(s.z-car.position.z)*blend;
        const difference=-s.heading-car.rotation.y;
        car.rotation.y+=Math.atan2(Math.sin(difference),Math.cos(difference))*blend;
        car.userData.placed=true;
        updateCockpit(car,s.steerAngle,s.rpm/SPECS[type].redline);
        for(const wheel of car.userData.wheels) {
          const roll=wheel.userData.front ? s.frontWheelSpeed : s.rearWheelSpeed;
          wheel.rotation.x-=roll*delta/wheel.userData.radius;
          if (wheel.userData.front) wheel.rotation.y=-s.steerAngle;
        }
      }
      follow(camera,vehicles.get(id),prefs.camera,innerWidth/innerHeight,me.state.speed);
      renderer.render(scene,camera);
      updateHUD(me,order);
      engineSound.update(me.state,paused||me.finished);
      if (me.finished) {finished=true;results(order,me);return;}
    }
    frame=requestAnimationFrame(draw);
  }
  frame=requestAnimationFrame(draw);
  return {
    snapshot,
    pause(value) {paused=value;keys.clear();engineSound.update(local().state,paused);last=undefined;},
    recover(){reset=true;},
    dispose(){controller.abort();cancelAnimationFrame(frame);engineSound.dispose();disposeScene(scene);},
  };
}
