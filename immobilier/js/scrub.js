/* Moteur « vidéo au scroll » maison (équivalent du scrub-engine.js de scroll-world, MIT) :
   séquence d'images -> canvas, lissage temporel, préchargement progressif (1re image tout de suite,
   puis images espacées, puis le reste ; images proches du curseur en priorité). Fonctionne en file://. */
(function(){
function Scrub(o){
  this.cv=o.canvas; this.ctx=this.cv.getContext('2d',{alpha:false}); this.n=o.count; this.url=o.url;
  this.zone=o.zone; this.onProg=o.onProgress||function(){}; this.onLoad=o.onLoad||function(){};
  this.img=new Array(this.n); this.ok=new Uint8Array(this.n); this.nok=0; this.busy=new Uint8Array(this.n);
  this.cur=0; this.target=0; this.drawn=-1; this.raf=0; this.last=0; this.conc=0; this.maxConc=o.concurrency||6;
  this.near=[]; this.pass=[]; this.p=0; this.lissage=o.lissage||9;
  var seen=new Uint8Array(this.n), self=this;
  var strides=[64,32,16,8,4,2,1];
  strides.forEach(function(s){for(var i=0;i<self.n;i+=s){if(!seen[i]){seen[i]=1;self.pass.push(i)}}});
  if(this.n>0&&!seen[this.n-1]){this.pass.splice(1,0,this.n-1)}
  this.resize=this.resize.bind(this); this.scroll=this.scroll.bind(this); this.tick=this.tick.bind(this);
  addEventListener('resize',this.resize); addEventListener('scroll',this.scroll,{passive:true});
  this.paq=o.paquets||null; // mode paquets : quelques gros fichiers entrelacés au lieu d'une requête par image
  if(this.paq){this.pass=[];var B=this.paq.nombre,bits=Math.round(Math.log2(B));this.paqFile=[];
    for(var k=0;k<B;k++){var r=0;for(var b=0;b<bits;b++)if(k&(1<<b))r|=1<<(bits-1-b);this.paqFile.push(r)} // ordre bit-inversé : couverture de plus en plus fine
    this.maxConc=this.paq.simultanes||4;}
  this.resize(); this.scroll();
  if(this.paq&&this.paq.premiere)this.charge1(0,this.paq.premiere);
  this.pump();
}
Scrub.prototype.detruire=function(){ // libère le film quand on change de maison
  this.mort=true;removeEventListener('resize',this.resize);removeEventListener('scroll',this.scroll);cancelAnimationFrame(this.raf);
  if(this.paqFile)this.paqFile=[];if(this.arret)this.arret.abort();this.img=[];this.ok.fill(0);
};
Scrub.prototype.charge1=function(i,src){ // une image (depuis une URL ou un blob) ; ne compte pas dans les requêtes
  if(this.ok[i])return; var self=this, im=new Image(); im.decoding='async';
  im.onload=function(){var fin=function(){if(src.slice(0,5)==='blob:')URL.revokeObjectURL(src);if(self.mort||self.ok[i])return;self.img[i]=im;self.ok[i]=1;self.nok++;
    self.onProg(self.nok/self.n);if(self.nok===1)self.onLoad();self.dirty()};
    if(im.decode){im.decode().then(fin,fin)}else fin()};
  im.src=src;
};
Scrub.prototype.paquet=function(k){
  var self=this; this.conc++;
  fetch(this.paq.url(k),{signal:(this.arret=this.arret||new AbortController()).signal}).then(function(r){if(!r.ok)throw r.status;return r.arrayBuffer()}).then(function(buf){
    if(self.mort)return;var dv=new DataView(buf), nb=dv.getUint32(0,true), pos=4+nb*8;
    for(var j=0;j<nb;j++){var i=dv.getUint32(4+j*8,true), len=dv.getUint32(8+j*8,true);
      if(!self.ok[i]&&i<self.n)self.charge1(i,URL.createObjectURL(new Blob([new Uint8Array(buf,pos,len)],{type:'image/webp'})));
      pos+=len;}
  }).catch(function(){self.fail=(self.fail||0)+1}).then(function(){self.conc--;self.pump()});
};
Scrub.prototype.load=function(i,cb){
  if(this.ok[i]||this.busy[i])return; this.busy[i]=1; this.conc++;
  var self=this, im=new Image(); im.decoding='async';
  im.onload=function(){
    var fin=function(){self.img[i]=im;self.ok[i]=1;self.nok++;self.busy[i]=0;self.conc--;
      self.onProg(self.nok/self.n); if(self.nok===1)self.onLoad(); self.dirty(); self.pump()};
    if(im.decode){im.decode().then(fin,fin)}else fin();
  };
  im.onerror=function(){self.busy[i]=0;self.ok[i]=0;self.conc--;self.fail=(self.fail||0)+1;self.pass=self.pass.filter(function(x){return x!==i});self.pump()};
  im.src=this.url(i);
};
Scrub.prototype.pump=function(){
  if(this.paq){while(this.conc<this.maxConc&&this.paqFile.length)this.paquet(this.paqFile.shift());return}
  while(this.conc<this.maxConc){
    var i=-1;
    while(this.near.length){var c=this.near.shift();if(!this.ok[c]&&!this.busy[c]){i=c;break}}
    if(i<0){while(this.pass.length){var c2=this.pass.shift();if(!this.ok[c2]&&!this.busy[c2]){i=c2;break}}}
    if(i<0)return; this.load(i);
  }
};
Scrub.prototype.want=function(c){ // priorité autour de la position courante
  if(this.paq)return; var k=Math.round(c); this.near.length=0;
  for(var d=0;d<=24;d++){
    if(k+d<this.n&&!this.ok[k+d])this.near.push(k+d);
    if(d&&k-d>=0&&!this.ok[k-d])this.near.push(k-d);
  }
  this.pump();
};
Scrub.prototype.resize=function(){
  var dpr=Math.min(devicePixelRatio||1,(innerWidth<800)?1.5:2), w=this.cv.clientWidth, h=this.cv.clientHeight;
  var W=Math.max(2,Math.round(w*dpr)), H=Math.max(2,Math.round(h*dpr));
  if(this.cv.width!==W||this.cv.height!==H){this.cv.width=W;this.cv.height=H;this.drawn=-1;this.dirty()}
};
Scrub.prototype.scroll=function(){
  var r=this.zone.getBoundingClientRect(), tot=this.zone.offsetHeight-innerHeight;
  var p=tot>0?Math.min(1,Math.max(0,-r.top/tot)):0; this.p=p; this.target=p*(this.n-1); this.dirty();
};
Scrub.prototype.dirty=function(){if(!this.raf&&!this.mort){this.last=performance.now();this.raf=requestAnimationFrame(this.tick)}};
Scrub.prototype.tick=function(t){
  this.raf=0; var dt=Math.min(.05,(t-this.last)/1000); this.last=t;
  var diff=this.target-this.cur;
  if(Math.abs(diff)<.02){this.cur=this.target}else{this.cur+=diff*(1-Math.exp(-dt*this.lissage))}
  this.draw(this.cur);
  if(this.cur!==this.target)this.raf=requestAnimationFrame(this.tick);
  if(this.onFrame)this.onFrame(this.p,this.cur);
  this.want(this.cur);
};
Scrub.prototype.draw=function(c){
  var i=Math.round(c); if(i===this.drawn)return;
  var j=this.near_ok(i); if(j<0)return;
  this.blit(this.img[j],1);
  this.drawn=(j===i)?i:-1; // si approximation, on retentera quand l'image arrive
};
Scrub.prototype.near_ok=function(i){
  i=Math.max(0,Math.min(this.n-1,i)); if(this.ok[i])return i;
  for(var d=1;d<this.n;d++){if(i-d>=0&&this.ok[i-d])return i-d;if(i+d<this.n&&this.ok[i+d])return i+d}
  return -1;
};
Scrub.prototype.blit=function(im,alpha){
  var W=this.cv.width, H=this.cv.height, iw=im.naturalWidth, ih=im.naturalHeight;
  var s=Math.max(W/iw,H/ih), w=iw*s, h=ih*s;
  this.ctx.globalAlpha=alpha; this.ctx.drawImage(im,(W-w)/2,(H-h)/2,w,h); this.ctx.globalAlpha=1;
};
window.Scrub=Scrub;
})();
