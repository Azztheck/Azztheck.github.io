/* Moteur Liquid Glass repris de salaire-remplacements/propositions/1-glass.html (style validé par Noé le 29/11/2026). */
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
/* =================== ressorts (SwiftUI-like : response / dampingFraction) =================== */
const springs=new Set();let last=0;
class Spring{constructor(v,{response=.42,damping=.68}={},onUpdate){this.v=v;this.t=v;this.vel=0;this.k=Math.pow(2*Math.PI/response,2);this.c=4*Math.PI*damping/response;this.on=onUpdate;}
 to(t){this.t=t;springs.add(this);tick0();return this;}
 step(dt){const f=-this.k*(this.v-this.t)-this.c*this.vel;this.vel+=f*dt;this.v+=this.vel*dt;
  if(Math.abs(this.vel)<.0005&&Math.abs(this.v-this.t)<.0005){this.v=this.t;this.vel=0;springs.delete(this);}this.on&&this.on(this.v,this.vel);}}
function tick0(){if(!last){last=performance.now();requestAnimationFrame(loop);}}
function loop(t){const dt=Math.min(.032,Math.max(0,(t-last)/1000));last=t;for(let i=0;i<4;i++)springs.forEach(s=>s.step(dt/4));if(springs.size)requestAnimationFrame(loop);else last=0;}

/* =================== lentille : profil squircle + loi de Snell (n = 1.5) =================== */
const N=1.5,PROFILE=(()=>{ // déplacement latéral normalisé selon la position dans le biseau (0 = bord, 1 = fin du biseau)
 const h=x=>Math.pow(1-Math.pow(1-x,4),.25),out=[];let mx=0;
 for(let i=0;i<=127;i++){const x=Math.max(.002,i/127),e=.001,d=(h(Math.min(1,x+e))-h(Math.max(0,x-e)))/(2*e);
  const a=Math.atan(d*.6),b=Math.asin(Math.sin(a)/N),disp=Math.tan(a-b)*(h(x)+.15);out.push(disp);mx=Math.max(mx,disp);}
 return out.map(v=>v/mx);})();
const prof=t=>t>=1?0:PROFILE[Math.round(t*127)];
const mapCache={};
function lensMap(w,h,r,bez){
 const key=[w,h,r,bez].join('x');if(mapCache[key])return mapCache[key];
 const c=document.createElement('canvas');c.width=w;c.height=h;const ctx=c.getContext('2d'),img=ctx.createImageData(w,h),D=img.data;r=Math.min(r,w/2,h/2);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const dx=x+.5-w/2,dy=y+.5-h/2,px=Math.abs(dx)-(w/2-r),py=Math.abs(dy)-(h/2-r);let d,nx=0,ny=0;
  if(px>0&&py>0){const L=Math.hypot(px,py)||1;d=r-L;nx=Math.sign(dx)*px/L;ny=Math.sign(dy)*py/L;}
  else{const ex=w/2-Math.abs(dx),ey=h/2-Math.abs(dy);if(ex<ey){d=ex;nx=Math.sign(dx);}else{d=ey;ny=Math.sign(dy);}}
  const m=d<0?0:prof(d/bez),i=(y*w+x)*4;D[i]=128+127*nx*m;D[i+1]=128+127*ny*m;D[i+2]=128;D[i+3]=255;}
 ctx.putImageData(img,0,0);return mapCache[key]=c.toDataURL();}
let fid=0;const ABER=new URLSearchParams(location.search).has('hq'); // ?hq = irisation des bords (plus lourd)
function glass(el){
 if(el.classList.contains('light'))return;
 const w=el.offsetWidth,h=el.offsetHeight;if(!w||!h)return;
 const sz=w+'x'+h;if(el._sz===sz)return;el._sz=sz;
 const big=el.classList.contains('big-glass'),r=parseFloat(getComputedStyle(el).borderTopLeftRadius)||20;
 const bez=Math.min(big?34:16,h/2,w/2);el._S=Math.min(big?95:48,bez*2.8);   // grand verre = plus épais : lentille plus marquée
 const id=el._fid||(el._fid='lg'+(fid++));let f=document.getElementById(id);
 if(!f){f=document.createElementNS('http://www.w3.org/2000/svg','filter');f.id=id;$('#defs').appendChild(f);}
 for(const [k,v] of Object.entries({filterUnits:'userSpaceOnUse',primitiveUnits:'userSpaceOnUse','color-interpolation-filters':'sRGB',x:0,y:0,width:w,height:h}))f.setAttribute(k,v);
 f.innerHTML=`
  <feImage href="${lensMap(w,h,r,bez)}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="m"/>
  ${ABER&&big?`<feDisplacementMap in="SourceGraphic" in2="m" scale="0" xChannelSelector="R" yChannelSelector="G" result="dR"/>
  <feDisplacementMap in="SourceGraphic" in2="m" scale="0" xChannelSelector="R" yChannelSelector="G" result="dG"/>
  <feDisplacementMap in="SourceGraphic" in2="m" scale="0" xChannelSelector="R" yChannelSelector="G" result="dB"/>
  <feColorMatrix in="dR" type="matrix" values="1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0" result="r"/>
  <feColorMatrix in="dG" type="matrix" values="0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 1 0" result="g"/>
  <feColorMatrix in="dB" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 1 0" result="bl"/>
  <feBlend in="r" in2="g" mode="screen" result="rg"/><feBlend in="rg" in2="bl" mode="screen" result="rgb"/>
  <feColorMatrix in="rgb" type="saturate" values="1.45"/>`:`<feDisplacementMap in="SourceGraphic" in2="m" scale="0" xChannelSelector="R" yChannelSelector="G" result="d"/>
  <feColorMatrix in="d" type="saturate" values="1.45"/>`}`;
 el._dm=[...f.querySelectorAll('feDisplacementMap')];
 el.style.backdropFilter=`url(#${id})`;
 setLens(el,el._mat?el._mat.v:0);}
function setLens(el,k){if(el.classList.contains('light')){el.style.opacity=1;return;}if(!el._dm)return;const S=el._S*k,ab=.04;el._dm.forEach((d,i)=>d.setAttribute('scale',(-S*(1+ab*i)).toFixed(2)));}
/* matérialisation : la réfraction monte de 0 à sa valeur (pas de fondu) */
function materialize(el,delay=0){
 el._mat=el._mat||new Spring(0,{response:.55,damping:.8},v=>{setLens(el,v);el.style.opacity=Math.min(1,v*2.2);});
 el.style.opacity=0;setTimeout(()=>el._mat.to(1),delay);}
const ro=new ResizeObserver(es=>es.forEach(e=>{e.target._sz=null;glass(e.target);}));
function initGlass(root=document){root.querySelectorAll('.lg').forEach((el,i)=>{if(el._init)return;el._init=1;ro.observe(el);glass(el);materialize(el,Math.min(i,12)*35);if(el.classList.contains('int'))interactive(el);});}

/* =================== interaction : gel élastique + illumination depuis le point de contact =================== */
function illum(el,x,y,strength){
 const b=el.getBoundingClientRect();el.style.setProperty('--ix',(x-b.left)+'px');el.style.setProperty('--iy',(y-b.top)+'px');el._ib=Math.max(b.width,b.height);
 el._il=el._il||new Spring(0,{response:.5,damping:.9},v=>{el.style.setProperty('--io',(v*.24).toFixed(3));el.style.setProperty('--ir',(40+v*el._ib*1.1)+'px');});
 el._il.to(strength);}
function press(x,y){ // la lumière part du point de clic et se propage aux verres voisins
 $$('.lg').forEach(o=>{if(o.classList.contains('drop'))return;const b=o.getBoundingClientRect();
  const dx=Math.max(b.left-x,0,x-b.right),dy=Math.max(b.top-y,0,y-b.bottom),d=Math.hypot(dx,dy);
  if(d<140){const nx=Math.min(Math.max(x,b.left),b.right),ny=Math.min(Math.max(y,b.top),b.bottom);illum(o,nx,ny,d?(1-d/140)*.45:1);}});}
function release(){$$('.lg').forEach(o=>o._il&&o._il.to(0));}
document.addEventListener('pointerdown',e=>press(e.clientX,e.clientY));
document.addEventListener('pointerup',release);document.addEventListener('pointercancel',release);
function interactive(el){
 let down=false;
 const apply=()=>el.style.transform=`translate(${el._tx.v}px,${el._ty.v}px) scale(${el._sx.v},${el._sy.v})`;
 const o={response:.38,damping:.55};
 el._sx=new Spring(1,o,apply);el._sy=new Spring(1,o,apply);el._tx=new Spring(0,o,apply);el._ty=new Spring(0,o,apply);
 el.addEventListener('pointerdown',e=>{if(e.target.tagName==='INPUT')return;down=true;const swell=el.offsetHeight<60?1.12:1.03;el._sw=swell;
  el._sx.to(swell);el._sy.to(swell);el.style.setProperty('--sh',.42);});
 document.addEventListener('pointermove',e=>{if(!down)return;const b=el.getBoundingClientRect(),cx=b.left+b.width/2,cy=b.top+b.height/2;
  const mx=e.clientX-cx,my=e.clientY-cy,dist=Math.hypot(mx,my)||1,nx=mx/dist,ny=my/dist,st=Math.min(dist/220,1)*.5,sw=el._sw;
  el._sx.to(sw*Math.max(.8,1+Math.abs(nx)*st*.3-Math.abs(ny)*st*.15));el._sy.to(sw*Math.max(.8,1+Math.abs(ny)*st*.3-Math.abs(nx)*st*.15));
  el._tx.to(mx*.12);el._ty.to(my*.12);illum(el,e.clientX,e.clientY,1);});
 const up=()=>{if(!down)return;down=false;el._sx.to(1);el._sy.to(1);el._tx.to(0);el._ty.to(0);el.style.setProperty('--sh',.30);};
 document.addEventListener('pointerup',up);document.addEventListener('pointercancel',up);}

