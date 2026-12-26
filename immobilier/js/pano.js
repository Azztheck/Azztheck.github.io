/* Visionneuse équirectangulaire WebGL maison (aucune dépendance).
   Glisser = tourner (inertie), molette / pincement = zoom. Repli CSS si WebGL refuse l'image (file:// : texture « cross-origin »). */
(function(){
var VS='attribute vec2 p;varying vec2 v;void main(){v=p;gl_Position=vec4(p,0.,1.);}';
var FS='precision highp float;varying vec2 v;uniform sampler2D t;uniform float yaw,pitch,tf,asp;'+
'void main(){vec3 d=normalize(vec3(v.x*asp*tf,v.y*tf,-1.));'+
'float cp=cos(pitch),sp=sin(pitch);d=vec3(d.x,d.y*cp+d.z*sp,-d.y*sp+d.z*cp);'+
'float cy=cos(yaw),sy=sin(yaw);d=vec3(d.x*cy+d.z*sy,d.y,-d.x*sy+d.z*cy);'+
'float u=atan(d.x,-d.z)/6.2831853+.5;float w=asin(clamp(d.y,-1.,1.))/3.1415927+.5;'+
'gl_FragColor=texture2D(t,vec2(u,1.-w));}';
function Pano(cv,repli,box){
  this.cv=cv;this.repli=repli;this.box=box;this.yaw=0;this.pitch=0;this.fov=75;this.vy=0;this.vp=0;this.loaded=false;this.mode='gl';
  var gl=cv.getContext('webgl',{antialias:false,alpha:false});this.gl=gl;
  if(!gl){this.mode='css'}else{
    var s=function(t,src){var o=gl.createShader(t);gl.shaderSource(o,src);gl.compileShader(o);return o};
    var pr=gl.createProgram();gl.attachShader(pr,s(gl.VERTEX_SHADER,VS));gl.attachShader(pr,s(gl.FRAGMENT_SHADER,FS));gl.linkProgram(pr);gl.useProgram(pr);this.pr=pr;
    var b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
    var l=gl.getAttribLocation(pr,'p');gl.enableVertexAttribArray(l);gl.vertexAttribPointer(l,2,gl.FLOAT,false,0,0);
    this.u={yaw:gl.getUniformLocation(pr,'yaw'),pitch:gl.getUniformLocation(pr,'pitch'),tf:gl.getUniformLocation(pr,'tf'),asp:gl.getUniformLocation(pr,'asp')};
    this.tex=gl.createTexture();
  }
  this.bind();this.raf=0;this.tick=this.tick.bind(this);
}
Pano.prototype.set=function(src){
  var self=this,im=new Image();this.loaded=false;
  im.onload=function(){
    self.im=im;self.ratio=im.naturalWidth/im.naturalHeight;
    if(self.mode==='gl'){
      try{var gl=self.gl,max=gl.getParameter(gl.MAX_TEXTURE_SIZE),src2=im;
        if(im.naturalWidth>max){var c=document.createElement('canvas');c.width=max;c.height=Math.round(max/2);c.getContext('2d').drawImage(im,0,0,c.width,c.height);src2=c}
        gl.bindTexture(gl.TEXTURE_2D,self.tex);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,src2);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
        self.cv.style.display='block';self.repli.style.display='none';
      }catch(e){self.mode='css'}
    }
    if(self.mode==='css'){self.cv.style.display='none';self.repli.style.display='block';self.repli.style.backgroundImage='url("'+src+'")'}
    self.loaded=true;self.dirty();
  };
  im.src=src;
};
Pano.prototype.bind=function(){
  var self=this,b=this.box,pts={},last=0;
  b.addEventListener('pointerdown',function(e){b.setPointerCapture(e.pointerId);pts[e.pointerId]=[e.clientX,e.clientY];self.vy=self.vp=0;last=0;self.drag=true});
  b.addEventListener('pointermove',function(e){
    if(!pts[e.pointerId])return;var ids=Object.keys(pts),p=pts[e.pointerId];
    if(ids.length===2){var o=pts[ids[0]==e.pointerId?ids[1]:ids[0]],d0=Math.hypot(p[0]-o[0],p[1]-o[1]);pts[e.pointerId]=[e.clientX,e.clientY];
      var d1=Math.hypot(e.clientX-o[0],e.clientY-o[1]);if(d0>0)self.zoom(d0/d1);return}
    var dx=e.clientX-p[0],dy=e.clientY-p[1];pts[e.pointerId]=[e.clientX,e.clientY];
    var k=self.fov*Math.PI/180/ b.clientHeight; self.yaw+=dx*k;self.pitch=Math.max(-1.45,Math.min(1.45,self.pitch-dy*k));self.vy=dx*k;self.vp=-dy*k;self.dirty()});
  var up=function(e){delete pts[e.pointerId];if(!Object.keys(pts).length){self.drag=false;self.dirty()}};
  b.addEventListener('pointerup',up);b.addEventListener('pointercancel',up);
  b.addEventListener('wheel',function(e){e.preventDefault();self.zoom(Math.exp(e.deltaY*.0012))},{passive:false});
  addEventListener('resize',function(){self.dirty()});
};
Pano.prototype.zoom=function(f){this.fov=Math.max(30,Math.min(110,this.fov*f));this.dirty()};
Pano.prototype.dirty=function(){if(!this.raf)this.raf=requestAnimationFrame(this.tick)};
Pano.prototype.tick=function(){
  this.raf=0;
  if(!this.drag&&(Math.abs(this.vy)>1e-5||Math.abs(this.vp)>1e-5)){this.yaw+=this.vy;this.pitch=Math.max(-1.45,Math.min(1.45,this.pitch+this.vp));this.vy*=.93;this.vp*=.93;this.raf=requestAnimationFrame(this.tick)}
  this.render();
};
Pano.prototype.render=function(){
  if(!this.loaded)return;var w=this.box.clientWidth,h=this.box.clientHeight;
  if(this.mode==='gl'){
    var dpr=Math.min(devicePixelRatio||1,2),W=Math.round(w*dpr),H=Math.round(h*dpr),gl=this.gl;
    if(this.cv.width!==W||this.cv.height!==H){this.cv.width=W;this.cv.height=H}
    gl.viewport(0,0,W,H);gl.uniform1f(this.u.yaw,this.yaw);gl.uniform1f(this.u.pitch,this.pitch);
    gl.uniform1f(this.u.tf,Math.tan(this.fov*Math.PI/360));gl.uniform1f(this.u.asp,w/h);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
  }else{ // repli : défilement horizontal simple
    var ih=h,iw=h*this.ratio,x=((-this.yaw/(2*Math.PI))*iw)%iw;
    this.repli.style.backgroundSize=iw+'px '+ih+'px';this.repli.style.backgroundPosition=(x-iw/2+w/2)+'px 0';
  }
};
window.Pano=Pano;
})();
