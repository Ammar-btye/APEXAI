import './style.css';
import { garage } from './garage.js';
import { $, all, icon, trackMap, tracks, clock } from './ui.js';
import { studio } from './studio.js';
import { createTrack } from './circuit.js';
import { SPECS } from './physics.js';
import { runRace, cameras } from './race.js';

const defaults = {
  f1: ['#ff3820','#13151a','#fff5e2','#202126','#ffcc12','16','APEX','sweep'],
  gt3: ['#0072ed','#101829','#d7ff3b','#2c3136','#ffffff','71','VECTOR','stripe'],
  nascar: ['#ffd230','#222329','#ff4224','#1d2028','#ff4624','42','SPARK','split'],
};
const fields = ['base','secondary','accent','rims','helmet','number','sponsor','pattern','finish'];
const classes=Object.keys(defaults);
const fresh = type => Object.fromEntries(fields.map((key,i)=>[key,defaults[type][i] ?? 'gloss']));
let saved={};
try {saved=JSON.parse(localStorage.getItem('apex.profile')) || {};} catch {}
const prefs={type:'f1',track:'interlagos',laps:3,mode:'trial',transmission:'auto',camera:'Chase',
  volume:45,muted:false,reference:true,difficulty:'0.83',name:'Driver',designs:{},records:{},liveries:{},...saved};
for (const type of classes) prefs.liveries[type] = {...fresh(type), ...prefs.liveries[type]};
function save() {
  try {localStorage.setItem('apex.profile', JSON.stringify(prefs));return true;} catch {return false;}
}
const canvas=$('#view');
const loading=$('#loading');
let preview;
try { preview=studio(canvas); }
catch(error) {
  loading.textContent='WebGL 2 is unavailable. Enable hardware acceleration to load the garage.';
  throw error;
}
for (const el of all('[data-icon]')) el.innerHTML=icon(el.dataset.icon);
let repaint;
function updateCar() {
  const {name,power,mass,top}=SPECS[prefs.type];
  $('#model').textContent=name;
  $('#specs').innerHTML=power+' HP <i></i> '+mass+' KG <i></i> '+top+' KM/H';
  const livery=prefs.liveries[prefs.type];
  refreshGarage();
  cancelAnimationFrame(repaint);
  repaint=requestAnimationFrame(()=>{
    preview.show(prefs.type,livery);
    loading.hidden=true;
  });
  save();
}
const changeCar = diff => {
  prefs.type=classes[(classes.indexOf(prefs.type)+diff+classes.length)%classes.length];
  preview.reset();
  updateCar();
};
$('#prev').onclick=()=>changeCar(-1);
$('#next').onclick=()=>changeCar(1);
$('#reset-view').onclick=preview.reset;
function showPage(page) {
  for (const tab of all('[data-page]')) {
    const active=tab.dataset.page===page;
    tab.setAttribute('aria-pressed',active);
    $('#'+tab.dataset.page).hidden=!active;
  }
}
for (const tab of all('[data-page]')) tab.onclick=()=>showPage(tab.dataset.page);
for (const el of all('#done,#apply,#logo')) el.onclick=()=>showPage('play');
function setMode(mode) {
  prefs.mode=mode;
  for (const btn of all('[data-mode]')) btn.setAttribute('aria-pressed',btn.dataset.mode===mode);
  $('#start span').textContent=mode==='online'?'Play online':'Start race';
  save();
}
for (const btn of all('[data-mode]')) btn.onclick=()=>setMode(btn.dataset.mode);
function updateTrack() {
  const {name,country,km}=tracks[prefs.track];
  $('#track-name').textContent=name;
  $('#track-info').textContent=country+'  ·  '+km+' km';
  $('#laps').textContent=prefs.laps+(prefs.laps===1?' lap':' laps');
  trackMap($('#outline'),createTrack(prefs.track));
  save();
}
const modal=$('#modal'),content=$('#content');
let onDismiss;
function dismiss() {
  modal.close();
  const callback=onDismiss; onDismiss=null;
  callback?.();
}
function dialog(title,html,close) {
  $('#title').textContent=title;
  content.innerHTML=html;
  onDismiss=close;
  if(!modal.open) modal.showModal();
}
modal.oncancel=e=>{e.preventDefault();dismiss();};
$('#close').onclick=dismiss;
modal.onclick=e=>{if(e.target===modal && !modal.matches(':hover')) dismiss();};
$('#venue').onclick=()=>{
  dialog('Circuit',Object.entries(tracks).map(([id,t])=>
    `<button class="track-option" data-track="${id}"><svg viewBox="0 0 100 70"></svg><span><b>${t.name}</b><small>${t.country} · ${t.km} km</small></span><i>${id===prefs.track?icon('check'):''}</i></button>`).join(''));
  for(const el of all('[data-track]')) {
    trackMap(el.firstElementChild,createTrack(el.dataset.track));
    el.onclick=()=>{prefs.track=el.dataset.track;updateTrack();dismiss();};
  }
};
$('#laps').onclick=()=>{
  dialog('Laps',[1,3,5,10,25].map(n=>`<button data-laps="${n}">${n} ${n===1?'lap':'laps'}${prefs.laps===n?icon('check'):''}</button>`).join(''));
  for(const el of all('[data-laps]')) el.onclick=()=>{prefs.laps=Number(el.dataset.laps);updateTrack();dismiss();};
};
$('#controls').onclick=()=>{
  const keys=[['Accelerate','W / ↑'],['Brake','S / ↓'],['Steer','A D / ← →'],['Shift down / up','Q / E'],['Camera','C'],['Recover car','R'],['Mute','M'],['Race menu','Esc']];
  dialog('Controls',keys.map(([act,key])=>`<div class="row">${act}<b>${key}</b></div>`).join(''));
};

const refreshGarage=garage({prefs,save,updateCar,fresh});
$('#camera').innerHTML=cameras.map(name=>'<option>'+name+'</option>').join('');
for (const el of all('#settings select,#settings input')) {
  const key=el.type==='checkbox'?'checked':'value';
  el[key]=prefs[el.id];
  el.oninput=()=>{prefs[el.id]=el[key];save();};
}
function audioIcon() {
  $('#sound').innerHTML=icon(prefs.muted?'mute':'sound');
  $('#sound').setAttribute('aria-label',prefs.muted?'Enable audio':'Mute audio');
}
function mute() {prefs.muted=!prefs.muted;audioIcon();save();}
$('#sound').onclick=mute;
$('#fullscreen').onclick=async()=>{
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {dialog('Fullscreen','<p>Fullscreen is unavailable in this browser.</p>');}
};
let race, socket;
function disconnect() {
  if (!socket) return;
  socket.onclose=socket.onmessage=socket.onopen=null;
  socket.close();socket=null;
}
function home() {
  race?.dispose();race=null;disconnect();
  modal.close();onDismiss=null;
  $('#race').hidden=true;
  $('#menu').hidden=false;
  $('#showroom').append(canvas);
  preview.setActive(true);
  loading.hidden=true;
}
function raceMenu() {
  race.pause(true);
  dialog(socket?'Race in progress':'Paused',`<button id="resume">Resume ${icon('go')}</button>
    <button id="recover">Recover car</button>
    ${socket?'':'<button id="restart">Restart race</button>'}
    <button id="exit">Leave race</button>`,()=>race?.pause(false));
  $('#resume').onclick=dismiss;
  $('#recover').onclick=()=>{dismiss();race.recover();};
  if (!socket) $('#restart').onclick=()=>{home();start();};
  $('#exit').onclick=home;
}
function results(drivers,me) {
  const position=drivers.indexOf(me)+1;
  dialog('Race complete',`<h3>${drivers.length===1 ? 'Time trial' : 'Position '+position+' / '+drivers.length}</h3>
    <p>Best lap · ${clock(me.best)}</p><div id="results"></div>
    ${socket?'':'<button id="again">Race again</button>'}
    <button id="exit" class="action">Main menu ${icon('go')}</button>`,home);
  drivers.forEach((d,i)=>{
    const row=document.createElement('div');
    row.className='row'+(d===me?' self':'');
    row.textContent=(i+1)+'   '+d.name;
    const time=document.createElement('b');
    time.textContent=d.finished?clock(d.finishTime):'Racing';
    row.append(time);$('#results').append(row);
  });
  if(!socket) $('#again').onclick=()=>{home();start();};
  $('#exit').onclick=home;
}
function start(config=null) {
  modal.close();onDismiss=null;
  loading.textContent='Preparing grid';loading.hidden=false;
  preview.setActive(false);
  $('#menu').hidden=true;$('#race').hidden=false;
  $('#world').append(canvas);
  try {
    race=runRace({preview,prefs,config,socket,raceMenu,results,mute,save});
    loading.hidden=true;
  } catch(error) {
    home();dialog('Unable to load race','<p>Reload the game and try again.</p>');console.error(error);
  }
}
function online(message='') {
  disconnect();
  dialog('Online',`<label>Driver name<input id="driver" maxlength="24"></label>
    <p id="server-status"></p>
    <button class="action" id="create">Create room ${icon('go')}</button>
    <label>Invite code<input id="code" placeholder="6 characters" maxlength="6" autocapitalize="characters"></label>
    <button id="join">Join room ${icon('go')}</button>`,disconnect);
  $('#driver').value=prefs.name;$('#server-status').textContent=message;
  $('#code').oninput=()=>{$('#code').value=$('#code').value.toUpperCase();};
  $('#code').onkeydown=e=>{if(e.key==='Enter') $('#join').click();};
  function connect(op) {
    const code=$('#code').value.trim();
    if (op==='join' && code.length!==6) {$('#server-status').textContent='Enter the six-character room code.';return;}
    prefs.name=$('#driver').value.trim()||'Driver';save();
    const {type,track,laps,name}=prefs;
    disconnect();
    const client=socket=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/race');
    const timer=setTimeout(()=>{if (socket===client && !client.driverId) online('Server timed out. Try again.');},7500);
    $('#server-status').textContent='Connecting…';
    client.onopen=()=>client.send(JSON.stringify({op,code,type,track,laps,name,livery:prefs.liveries[type]}));
    client.onclose=()=>{
      clearTimeout(timer);
      if (race) home();
      online('Connection lost. Check that the race server is running.');
    };
    client.onmessage=event=>{
      const msg=JSON.parse(event.data);
      if(msg.op==='error') {online(msg.message);return;}
      if(msg.op==='start') {start({...msg,id:client.driverId});return;}
      if(msg.op==='state') {race?.snapshot(msg);return;}
      if(msg.op!=='lobby') return;
      clearTimeout(timer);
      client.driverId=msg.id;
      const host=msg.host===msg.id;
      dialog('Room · '+msg.players.length+' / 8',`<h3 id="invite">${msg.code}</h3>
        <p>${tracks[msg.track].name} · ${SPECS[msg.type].name} · ${msg.laps} lap${msg.laps===1?'':'s'}</p>
        <div id="drivers"></div>
        ${host?'<button id="launch" class="action">Start race '+icon('go')+'</button>':'<p>Waiting for the host to start…</p>'}
        <button id="leave">Leave room</button>`,disconnect);
      for (const player of msg.players) {
        const row=document.createElement('div');row.className='row';
        row.textContent=player.name+(player.id===msg.id?' (you)':'')+(player.id===msg.host?' · Host':'');
        $('#drivers').append(row);
      }
      if(host) $('#launch').onclick=()=>client.send(JSON.stringify({op:'start'}));
      $('#leave').onclick=dismiss;
    };
  }
  $('#create').onclick=()=>connect('create');
  $('#join').onclick=()=>connect('join');
}
$('#start').onclick=()=>prefs.mode==='online'?online():start();
window.addEventListener('keydown',event=>{
  if (race || modal.open || event.target.matches('input,select') || event.repeat) return;
  if (event.key==='ArrowLeft' || event.key==='ArrowRight') changeCar(event.key==='ArrowLeft'?-1:1);
  if (event.key==='Escape') showPage('play');
  if (event.key.toLowerCase()==='m') mute();
});
audioIcon();setMode(prefs.mode);updateTrack();updateCar();
