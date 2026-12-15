import { $, all, icon } from './ui.js';

const schemes={
  Ember:['#ff3820','#14151a','#fff3e4'], Alpine:['#f5f6f8','#1d4fd2','#ff2922'],
  Acid:['#c8f636','#111e25','#03baa0'], Violet:['#5735be','#ff74d0','#ffef86'],
  Gulf:['#61cbec','#142f54','#ff7624'], Carbon:['#202328','#999fa9','#e2b158'],
};
const stripe=({base,secondary,accent})=>
  `linear-gradient(116deg,${base} 52%,${accent} 52% 65%,${secondary} 65%)`;
const paint=['base','secondary','accent','rims','helmet'];
const ink=['numberColor','textColor','tireColor'];
const marks={partner:'VECTOR',tyreBrand:'PULSE',badge:'A',numberStyle:'sport'};
const keys=[...paint,...ink,'pattern','finish','sponsor','number',...Object.keys(marks)];
const autoColor=base=>{
  const [r,g,b]=base.slice(1).match(/../g).map(x=>Number.parseInt(x,16)/255);
  return .213*r**2.2+.715*g**2.2+.072*b**2.2>.34 ? '#090b0e':'#ffffff';
};

export function garage({prefs,save,updateCar,fresh}) {
  const livery=()=>prefs.liveries[prefs.type];
  const edits=()=>updateCar();
  const designs=()=>prefs.designs[prefs.type]??=[];
  const grid=$('#logo-grid'),ctx=grid.getContext('2d');
  const history=[];
  let brush=1,previous,activeType,colors;
  const tabNames=all('[data-panel]');
  for(const tab of tabNames) tab.onclick=()=>{
    for(const btn of tabNames) {
      btn.setAttribute('aria-pressed',btn===tab);
      $('#'+btn.dataset.panel).hidden=btn!==tab;
    }
    if(tab.dataset.panel==='library') listDesigns();
  };
  $('#paints').innerHTML=['Body','Detail','Accent','Rims','Helmet'].map((name,i)=>
    `<label>${name}<input type="color" id="${paint[i]}"></label>`).join('');
  for(const option of all('#garage option')) option.value=option.text.toLowerCase();
  for(const key of keys) {
    const el=$('#'+key);
    el.oninput=()=>{
      if(key==='number') el.value=el.value.replace(/\D/g,'');
      livery()[key]=el.value;
      if(key==='sponsor') delete livery().logo;
      edits();
    };
  }
  $('#restore').onclick=()=>{
    const initial=fresh(prefs.type);
    for(const key of [...paint,'pattern','finish']) livery()[key]=initial[key];
    edits();
  };
  $('#auto-ink').onclick=()=>{for(const key of ink) delete livery()[key];edits();};
  for (const [name,[base,secondary,accent]] of Object.entries(schemes)) {
    const button=document.createElement('button');
    button.style.background=stripe({base,secondary,accent});
    button.title=name;button.setAttribute('aria-label',name+' paint scheme');
    button.onclick=()=>{Object.assign(livery(),{base,secondary,accent});edits();};
    $('#presets').append(button);
  }

  function listDesigns() {
    const rows=designs().map((saved,i)=>{
      const row=document.createElement('div'),load=document.createElement('button'),remove=document.createElement('button');
      const sample=document.createElement('i');
      sample.style.background=stripe(saved.livery);
      load.append(sample,saved.name);
      load.onclick=()=>{
        prefs.liveries[prefs.type]={...saved.livery};
        history.length=0;edits();
        $('#save-status').textContent='Applied '+saved.name;
      };
      remove.innerHTML=icon('close');
      remove.setAttribute('aria-label','Remove '+saved.name);
      remove.onclick=()=>{
        designs().splice(i,1);save();listDesigns();
        $('#save-status').textContent=saved.name+' removed. ';
        const undo=document.createElement('button');undo.textContent='Undo';
        undo.onclick=()=>{designs().splice(i,0,saved);save();listDesigns();};
        $('#save-status').append(undo);
      };
      row.append(load,remove);
      return row;
    });
    $('#designs').replaceChildren(...rows);
    $('#save-status').textContent=rows.length?'':'Save a design to reuse it on this car.';
  }
  $('#store').onclick=()=>{
    const name=$('#design-name').value.trim()||'Design '+(designs().length+1);
    designs().push({name,livery:{...livery()}});
    if(!save()) {
      designs().pop();$('#save-status').textContent='Browser storage is full or unavailable.';return;
    }
    $('#design-name').value='';
    listDesigns();$('#save-status').textContent='Saved '+name;
  };

  // Store palette indices so decals follow paint changes and fit a small room message.
  const palette=['Erase','Sponsor','Body','Detail','Accent','White','Black'].map((name,i)=>{
    const button=document.createElement('button');
    button.title=name;button.setAttribute('aria-label',name+' brush');
    button.onclick=()=>{brush=i;renderLogo();};
    $('#palette').append(button);
    return button;
  });
  function renderLogo() {
    const l=livery();
    colors=['transparent',l.textColor||autoColor(l.base),l.base,l.secondary,l.accent,'#ffffff','#14151a'];
    palette.forEach((button,i)=>{
      button.style.backgroundColor=colors[i];
      button.setAttribute('aria-pressed',i===brush);
    });
    ctx.clearRect(0,0,64,16);
    for(let i=0;i<l.logo?.length;i++) {
      ctx.fillStyle=colors[l.logo[i]];
      ctx.fillRect(i%64,Math.floor(i/64),1,1);
    }
    $('#undo').disabled=!history.length;
    $('#clear-logo').disabled=!l.logo;
  }
  function remember() {
    history.push(livery().logo);
    if (history.length>30) history.shift();
  }
  function draw(e) {
    const box=grid.getBoundingClientRect();
    const x=Math.floor(64*(e.clientX-box.left)/box.width), y=Math.floor(16*(e.clientY-box.top)/box.height);
    const [px,py]=previous||[x,y];
    const steps=Math.max(Math.abs(x-px),Math.abs(y-py),1);
    const cells=(livery().logo||'0'.repeat(1024)).split('');
    for(let i=0;i<=steps;i++) {
      const u=Math.round(px+(x-px)*i/steps),v=Math.round(py+(y-py)*i/steps);
      if(u>=0 && u<64 && v>=0 && v<16) cells[v*64+u]=brush;
    }
    previous=[x,y];livery().logo=cells.join('');renderLogo();
  }
  grid.onpointerdown=e=>{grid.setPointerCapture(e.pointerId);remember();draw(e);};
  grid.onpointermove=e=>{if(grid.hasPointerCapture(e.pointerId)) draw(e);};
  grid.onlostpointercapture=()=>{previous=null;edits();};
  $('#undo').onclick=()=>{livery().logo=history.pop();edits();};
  $('#clear-logo').onclick=()=>{remember();delete livery().logo;edits();};
  $('#upload').onclick=()=>$('#import-logo').click();
  $('#import-logo').onchange=async e=>{
    const file=e.target.files[0],target=livery();
    if(!file) return;
    e.target.value='';
    try {
      const image=await createImageBitmap(file);
      if (target!==livery()) {image.close();return;}
      const scratch=document.createElement('canvas');
      scratch.width=64;scratch.height=16;
      const dest=scratch.getContext('2d');
      const scale=Math.min(64/image.width,16/image.height);
      const w=image.width*scale,h=image.height*scale;
      dest.imageSmoothingQuality='high';
      dest.drawImage(image,(64-w)/2,(16-h)/2,w,h);
      image.close();
      const pixels=dest.getImageData(0,0,64,16).data;
      const paletteRGB=colors.slice(1).map(c=>c.slice(1).match(/../g).map(n=>parseInt(n,16)));
      let graphic='';
      for(let i=0;i<pixels.length;i+=4) {
        let nearest=Infinity,index=0;
        if(pixels[i+3]>=96) paletteRGB.forEach(([r,g,b],n)=>{
          const square=(r-pixels[i])**2+(g-pixels[i+1])**2+(b-pixels[i+2])**2;
          if(square<nearest){nearest=square;index=n+1;}
        });
        graphic+=index;
      }
      remember();target.logo=graphic;edits();
      $('#art-status').textContent='Image fitted to 64 × 16 in your paint colors.';
    } catch {$('#art-status').textContent='Choose a PNG, JPEG or WebP image.';}
  };
  return function refresh() {
    if(activeType!==prefs.type) {
      history.length=0;activeType=prefs.type;
      $('#art-status').textContent='';
      $('#helmet').parentElement.firstChild.textContent=prefs.type==='f1'?'Helmet':'Trim';
      listDesigns();
    }
    const l=livery();
    const values={...marks,textColor:autoColor(l.base),tireColor:'#f74135',numberColor:'#ffffff',...l};
    for(const key of keys) {
      const input=$('#'+key);
      if(input.value!==values[key]) input.value=values[key];
    }
    renderLogo();
  };
}
