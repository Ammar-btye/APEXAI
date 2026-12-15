import * as T from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createCar,disposeCar } from './vehicles.js';

export function contactShadow(car,studio=false) {
  const canvas = document.createElement('canvas');
  canvas.width=256; canvas.height=384;
  const c=canvas.getContext('2d');
  function shade(x,z,w,l,weight) {
    c.save();
    c.translate(128+x*48,192+z*48);
    c.scale(w*48,l*48);
    const g=c.createRadialGradient(0,0,0,0,0,1);
    g.addColorStop(0,'rgba(12,13,18,'+weight+')');
    g.addColorStop(.5,'rgba(12,13,18,'+weight*.67+')');
    g.addColorStop(1,'rgba(12,13,18,0)');
    c.fillStyle=g; c.fillRect(-1,-1,2,2); c.restore();
  }
  shade(0,0,2.55,3.95,.39);
  for (const z of [-1.7,-1,-.35,.45,1,1.7]) shade(0,z,1.48,1.4,.73);
  if (car.name==='f1') shade(0,-2.42,1.37,.55,.72);
  for (const {position:p} of car.userData.wheels) {
    shade(p.x,p.z,.6,.8,.81);
    shade(p.x,p.z,.28,.37,1);
  }
  const texture=new T.CanvasTexture(canvas);
  texture.anisotropy=8;
  const material=new T.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,opacity:studio ? 1 : .83});
  const floor=new T.Mesh(new T.PlaneGeometry(256/48,8),material);
  floor.rotation.x=-Math.PI/2;
  floor.position.y=studio ? -.002 : .03;
  return floor;
}

export function studio(canvas) {
  const renderer = new T.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'high-performance'});
  const scene=new T.Scene();
  const pmrem=new T.PMREMGenerator(renderer);
  const room=new RoomEnvironment();
  const env=pmrem.fromScene(room,.035).texture;
  scene.environment=env;
  scene.environmentIntensity=.8;
  pmrem.dispose(); room.dispose();
  const key=new T.DirectionalLight(0xfffaf2,2);
  key.position.set(-3,6,-2);
  const rim=new T.DirectionalLight(0xe5edff,2.4);
  rim.position.set(3,3,4);
  scene.add(key,rim);
  const camera=new T.PerspectiveCamera(26,1,.05,55);
  let azimuth,elevation,zoom,car,active=true,drag=null;
  function draw() {
    if (!active || !car) return;
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(2,devicePixelRatio));
    renderer.setSize(w,h,false);
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = .96;
    camera.aspect=w/h;
    const radius=9.1;
    const depth=radius*Math.cos(elevation);
    const focus=car.name==='f1' ? -.32 : -.12;
    camera.position.set(-depth*Math.sin(azimuth),.55+radius*Math.sin(elevation),focus-depth*Math.cos(azimuth));
    camera.lookAt(0,car.name==='f1'?.46:.63,focus);
    const scale=car.name==='f1' ? 6.42 : 5.97;
    camera.fov=T.MathUtils.radToDeg(2*Math.atan(Math.max(2.95,scale/camera.aspect)/(2*radius*zoom)));
    camera.updateProjectionMatrix();
    renderer.render(scene,camera);
  }
  function reset() {
    azimuth=.89; elevation=.215; zoom=1;
    draw();
  }
  function show(type,livery) {
    if (car) {scene.remove(car);disposeCar(car);}
    car=createCar(type,livery);
    car.add(contactShadow(car,true));
    scene.add(car);
    draw();
  }
  canvas.addEventListener('pointerdown',e=>{
    if (!active) return;
    canvas.setPointerCapture(e.pointerId);
    drag={x:e.clientX,y:e.clientY};
  });
  canvas.addEventListener('pointermove',e=>{
    if (!drag || !active) return;
    azimuth-=(e.clientX-drag.x)*.009;
    elevation=T.MathUtils.clamp(elevation+(e.clientY-drag.y)*.006,.02,1.43);
    drag={x:e.clientX,y:e.clientY}; draw();
  });
  canvas.addEventListener('lostpointercapture',()=>{drag=null;});
  canvas.addEventListener('wheel',e=>{
    if (!active) return;
    e.preventDefault();
    zoom=T.MathUtils.clamp(zoom*Math.exp(-.001*e.deltaY),.72,2.6); draw();
  },{passive:false});
  canvas.addEventListener('dblclick',()=>{if(active)reset();});
  new ResizeObserver(draw).observe(canvas);
  reset();
  return {renderer,env,show,reset,setActive(value){active=value; if(active) draw();}};
}
