/* Ezer Arcade — universal character. Loaded into every game; shows the Shop character you have equipped. */
(function(){
try{if(!window.__ezI18n){var _cs=document.currentScript;var _s=document.createElement('script');_s.src=(_cs&&_cs.src?_cs.src.replace(/avatar-hud\.js.*$/,''):'/games/')+'i18n.js';document.head.appendChild(_s)}if(!window.EzerSettings){var _t=document.createElement('script');_t.src=(_cs&&_cs.src?_cs.src.replace(/avatar-hud\.js.*$/,''):'/games/')+'settings.js';document.head.appendChild(_t)}}catch(e){}
try{if(!window.EzerPets){var _cs2=document.currentScript;var _p=document.createElement('script');_p.src=(_cs2&&_cs2.src?_cs2.src.replace(/avatar-hud\.js.*$/,''):'/games/')+'pets3d.js';document.head.appendChild(_p)}}catch(e){}
const TAU=Math.PI*2;
// ---- tiny hand-rolled WebGL layer: one lit + fogged shader, a sky shader, column-major matrices
const M4={
 persp(f,a,n,far){const t=1/Math.tan(f/2),m=new Float32Array(16);m[0]=t/a;m[5]=t;m[10]=(far+n)/(n-far);m[11]=-1;m[14]=2*far*n/(n-far);return m},
 look(e,c,u=[0,1,0]){let zx=e[0]-c[0],zy=e[1]-c[1],zz=e[2]-c[2],l=Math.hypot(zx,zy,zz)||1;zx/=l;zy/=l;zz/=l;
  let xx=u[1]*zz-u[2]*zy,xy=u[2]*zx-u[0]*zz,xz=u[0]*zy-u[1]*zx;l=Math.hypot(xx,xy,xz)||1;xx/=l;xy/=l;xz/=l;
  const yx=zy*xz-zz*xy,yy=zz*xx-zx*xz,yz=zx*xy-zy*xx;
  return new Float32Array([xx,yx,zx,0,xy,yy,zy,0,xz,yz,zz,0,-(xx*e[0]+xy*e[1]+xz*e[2]),-(yx*e[0]+yy*e[1]+yz*e[2]),-(zx*e[0]+zy*e[1]+zz*e[2]),1])},
 mul(a,b){const r=new Float32Array(16);for(let c=0;c<4;c++)for(let i=0;i<4;i++)r[c*4+i]=a[i]*b[c*4]+a[4+i]*b[c*4+1]+a[8+i]*b[c*4+2]+a[12+i]*b[c*4+3];return r},
 id(){const m=new Float32Array(16);m[0]=m[5]=m[10]=m[15]=1;return m},
 T(x,y,z){const m=M4.id();m[12]=x;m[13]=y;m[14]=z;return m},
 S(x,y=x,z=x){const m=M4.id();m[0]=x;m[5]=y;m[10]=z;return m},
 RY(a){const c=Math.cos(a),s=Math.sin(a),m=M4.id();m[0]=c;m[2]=-s;m[8]=s;m[10]=c;return m},
 RX(a){const c=Math.cos(a),s=Math.sin(a),m=M4.id();m[5]=c;m[6]=s;m[9]=-s;m[10]=c;return m},
 RZ(a){const c=Math.cos(a),s=Math.sin(a),m=M4.id();m[0]=c;m[1]=s;m[4]=-s;m[5]=c;return m},
 basis(R,U,B,p){return new Float32Array([R[0],R[1],R[2],0,U[0],U[1],U[2],0,B[0],B[1],B[2],0,p[0],p[1],p[2],1])},
 xf(m,v){const x=v[0],y=v[1],z=v[2];return[m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14],m[3]*x+m[7]*y+m[11]*z+m[15]]},
 chain(...ms){return ms.reduce((a,b)=>M4.mul(a,b))}};
class GB{constructor(){this.a=[]}
 tri(A,B,C,col){const ux=B[0]-A[0],uy=B[1]-A[1],uz=B[2]-A[2],vx=C[0]-A[0],vy=C[1]-A[1],vz=C[2]-A[2];let nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;const l=Math.hypot(nx,ny,nz)||1;nx/=l;ny/=l;nz/=l;if(ny<0){nx=-nx;ny=-ny;nz=-nz}
  const a=this.a;for(const P of[A,B,C])a.push(P[0],P[1],P[2],nx,ny,nz,col[0],col[1],col[2]);return ny}
 quad(A,B,C,D,col){this.tri(A,B,C,col);this.tri(A,C,D,col)}
 box(cx,cy,cz,w,h,d,col,top){const x0=cx-w/2,x1=cx+w/2,y0=cy-h/2,y1=cy+h/2,z0=cz-d/2,z1=cz+d/2;
  this.quad([x0,y1,z0],[x1,y1,z0],[x1,y1,z1],[x0,y1,z1],top||col);this.quad([x0,y0,z0],[x0,y0,z1],[x1,y0,z1],[x1,y0,z0],col);
  this.quad([x0,y0,z1],[x0,y1,z1],[x1,y1,z1],[x1,y0,z1],col);this.quad([x0,y0,z0],[x1,y0,z0],[x1,y1,z0],[x0,y1,z0],col);
  this.quad([x0,y0,z0],[x0,y1,z0],[x0,y1,z1],[x0,y0,z1],col);this.quad([x1,y0,z0],[x1,y0,z1],[x1,y1,z1],[x1,y1,z0],col)}
 cone(x,y,z,r,h,col,seg=6){for(let i=0;i<seg;i++){const a=i/seg*TAU,b=(i+1)/seg*TAU;this.tri([x+Math.cos(a)*r,y,z+Math.sin(a)*r],[x+Math.cos(b)*r,y,z+Math.sin(b)*r],[x,y+h,z],col)}}
 // a limb: a tapered box from a to b
 seg(a,b,w,col,w2){const dd=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],L=Math.hypot(...dd)||1,n=dd.map(v=>v/L),up=Math.abs(n[1])>.9?[1,0,0]:[0,1,0];
  let u=[up[1]*n[2]-up[2]*n[1],up[2]*n[0]-up[0]*n[2],up[0]*n[1]-up[1]*n[0]];const ul=Math.hypot(...u);u=u.map(v=>v/ul);const v=[n[1]*u[2]-n[2]*u[1],n[2]*u[0]-n[0]*u[2],n[0]*u[1]-n[1]*u[0]];
  const h1=w/2,h2=(w2==null?w:w2)/2,P=(c,h,s,t)=>[c[0]+(u[0]*s+v[0]*t)*h,c[1]+(u[1]*s+v[1]*t)*h,c[2]+(u[2]*s+v[2]*t)*h],
   A=[P(a,h1,-1,-1),P(a,h1,1,-1),P(a,h1,1,1),P(a,h1,-1,1)],B=[P(b,h2,-1,-1),P(b,h2,1,-1),P(b,h2,1,1),P(b,h2,-1,1)];
  for(let i=0;i<4;i++){const j=(i+1)%4;this.quad(A[i],A[j],B[j],B[i],col)}this.quad(A[0],A[1],A[2],A[3],col);this.quad(B[0],B[1],B[2],B[3],col)}
 sph(c,r,col,sy=1){const N=8,M=6,p=(i,j)=>{const th=i/M*Math.PI,ph=j/N*TAU;return[c[0]+r*Math.sin(th)*Math.cos(ph),c[1]+r*Math.cos(th)*sy,c[2]+r*Math.sin(th)*Math.sin(ph)]};
  for(let i=0;i<M;i++)for(let j=0;j<N;j++){const a=p(i,j),b=p(i+1,j),cc=p(i+1,j+1),dd=p(i,j+1);if(i>0)this.tri(a,b,dd,col);if(i<M-1)this.tri(b,cc,dd,col)}}
 // a cylinder along x, y or z: wheels, props, trunks, posts
 cyl(c,ax,r,len,col,seg=12,cap){const P=(a,t)=>{const u=Math.cos(a)*r,v=Math.sin(a)*r;return ax==='x'?[c[0]+t,c[1]+u,c[2]+v]:ax==='y'?[c[0]+u,c[1]+t,c[2]+v]:[c[0]+u,c[1]+v,c[2]+t]};
  for(let i=0;i<seg;i++){const a0=i/seg*TAU,a1=(i+1)/seg*TAU;this.quad(P(a0,-len/2),P(a1,-len/2),P(a1,len/2),P(a0,len/2),col);
   const C0=ax==='x'?[c[0]-len/2,c[1],c[2]]:ax==='y'?[c[0],c[1]-len/2,c[2]]:[c[0],c[1],c[2]-len/2],C1=ax==='x'?[c[0]+len/2,c[1],c[2]]:ax==='y'?[c[0],c[1]+len/2,c[2]]:[c[0],c[1],c[2]+len/2];
   this.tri(C0,P(a0,-len/2),P(a1,-len/2),cap||col);this.tri(C1,P(a1,len/2),P(a0,len/2),cap||col)}}
 f32(){return new Float32Array(this.a)}}
function glInit(canvas){
 const gl=canvas.getContext('webgl',{antialias:true,alpha:!!canvas.__ezAlpha,powerPreference:'high-performance'})||canvas.getContext('experimental-webgl');if(!gl)return null;
 const sh=(t,s)=>{const o=gl.createShader(t);gl.shaderSource(o,s);gl.compileShader(o);if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(o));return o};
 const prog=(v,f)=>{const p=gl.createProgram();gl.attachShader(p,sh(gl.VERTEX_SHADER,v));gl.attachShader(p,sh(gl.FRAGMENT_SHADER,f));gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(p));return p};
 const P=prog(`attribute vec3 p,n,c;uniform mat4 V,M;varying vec3 vc,vn,vw;
void main(){vec4 w=M*vec4(p,1.);vw=w.xyz;vn=mat3(M[0].xyz,M[1].xyz,M[2].xyz)*n;vc=c;gl_Position=V*w;}`,
`precision mediump float;uniform vec3 eye,sun,fogc,lc,skyT,skyB;uniform vec2 fogr;uniform float amb,em,al,sp,wat,tm;varying vec3 vc,vn,vw;
void main(){vec3 N=normalize(vn),E=normalize(eye-vw);if(dot(N,E)<0.)N=-N;
if(wat>0.){vec2 q=vw.xz;float rd=1.-smoothstep(20.,140.,distance(vw,eye));N=normalize(N+wat*rd*vec3(.09*cos(q.x*1.9+tm*2.1)+.05*cos((q.x+q.y)*4.3+tm*3.3),0.,.09*cos(q.y*2.4-tm*1.7+q.x*.5)+.05*sin((q.x-q.y)*5.1-tm*2.6)));}
float d=max(dot(N,sun),0.),hemi=.7+.3*N.y;
vec3 col=vc*(amb*hemi+d*(1.-amb))*lc;
if(wat>0.){float F=.03+.97*pow(1.-max(dot(N,E),0.),5.);vec3 Rf=reflect(-E,N);vec3 sk=mix(skyB,skyT,clamp(Rf.y*1.4,0.,1.))*lc;
 float thin=pow(max(dot(-E,sun),0.),3.)*.4;col=mix(col+vc*thin,sk,clamp(F*wat,0.,.85));}
col+=sp*pow(max(dot(reflect(-sun,N),E),0.),wat>0.?90.:40.)*lc*(wat>0.?2.2:1.);col=mix(col,vc,em);
float f=smoothstep(fogr.x,fogr.y,distance(vw,eye));gl_FragColor=vec4(mix(col,fogc,f),al);}`);
 const S=prog(`attribute vec2 q;varying vec2 v;void main(){v=q;gl_Position=vec4(q,.9999,1.);}`,
`precision mediump float;uniform vec3 top,bot,sunc;uniform vec2 sunp;uniform float asp,stars;varying vec2 v;
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
void main(){float t=clamp(v.y*.5+.5,0.,1.);vec3 c=mix(bot,top,pow(t,.7));vec2 d=v-sunp;d.x*=asp;float s=length(d);
c+=sunc*(exp(-s*s*160.)*.9+exp(-s*5.)*.22);vec2 g=floor(vec2(v.x*asp,v.y)*180.);c+=stars*step(.996,h(g))*t;gl_FragColor=vec4(c,1.);}`);
 const u=(p,n)=>gl.getUniformLocation(p,n);
 const U={V:u(P,'V'),M:u(P,'M'),eye:u(P,'eye'),sun:u(P,'sun'),fog:u(P,'fogc'),lc:u(P,'lc'),fr:u(P,'fogr'),amb:u(P,'amb'),em:u(P,'em'),al:u(P,'al'),sp:u(P,'sp'),skyT:u(P,'skyT'),skyB:u(P,'skyB'),wat:u(P,'wat'),tm:u(P,'tm')};
 const A={p:gl.getAttribLocation(P,'p'),n:gl.getAttribLocation(P,'n'),c:gl.getAttribLocation(P,'c')};
 const SU={top:u(S,'top'),bot:u(S,'bot'),sp:u(S,'sunp'),sc:u(S,'sunc'),asp:u(S,'asp'),st:u(S,'stars')},SA=gl.getAttribLocation(S,'q');
 const tri=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,tri);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
 const I=M4.id();gl.enable(gl.DEPTH_TEST);
 // ---- post-processing: each frame is drawn into a texture, then glow (bloom), film-style colour and a soft vignette go on top.
 // Graphics setting (shared by every game, in localStorage 'arcade.gfx'): high = everything, medium = colour and vignette only, low = straight to screen.
 const QV='attribute vec2 q;varying vec2 v;void main(){v=q*.5+.5;gl_Position=vec4(q,0.,1.);}';
 const PB=prog(QV,`precision mediump float;uniform sampler2D t;uniform vec2 px;varying vec2 v;
void main(){vec3 c=vec3(0.);for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)c+=texture2D(t,v+vec2(float(i),float(j))*px).rgb;c/=9.;
float l=dot(c,vec3(.299,.587,.114));gl_FragColor=vec4(c*smoothstep(.62,.95,l),1.);}`);
 const PL=prog(QV,`precision mediump float;uniform sampler2D t;uniform vec2 dir;varying vec2 v;
void main(){vec3 c=texture2D(t,v).rgb*.227;c+=(texture2D(t,v+dir*1.385).rgb+texture2D(t,v-dir*1.385).rgb)*.316;c+=(texture2D(t,v+dir*3.231).rgb+texture2D(t,v-dir*3.231).rgb)*.07;gl_FragColor=vec4(c,1.);}`);
 const PC=prog(QV,`precision mediump float;uniform sampler2D t,b;uniform float bloom;varying vec2 v;
void main(){vec3 c=texture2D(t,v).rgb+texture2D(b,v).rgb*bloom;float l=dot(c,vec3(.299,.587,.114));
c=mix(vec3(l),c,1.1);c=clamp(c,0.,1.);c=c*c*(3.-2.*c)*.3+c*.7;
c*=mix(vec3(.97,.99,1.05),vec3(1.05,1.01,.95),smoothstep(.25,.8,l));vec2 d=v-.5;c*=1.-dot(d,d)*.7;gl_FragColor=vec4(c,1.);}`);
 const pu=(p,n)=>gl.getUniformLocation(p,n),PU={pbt:pu(PB,'t'),pbpx:pu(PB,'px'),plt:pu(PL,'t'),pld:pu(PL,'dir'),pct:pu(PC,'t'),pcb:pu(PC,'b'),pcbl:pu(PC,'bloom')};
 const PQ=[gl.getAttribLocation(PB,'q'),gl.getAttribLocation(PL,'q'),gl.getAttribLocation(PC,'q')];
 const mkT=(w,h)=>{const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
  for(const[k,v]of[[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,k,v);return t};
 const mkF=t=>{const f=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,f);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,t,0);return f};
 let PP=null,ppBad=false,ppOn=false,ppQ='high';
 function ppSize(w,h){if(PP&&PP.w===w&&PP.h===h)return PP;
  if(PP){for(const t of[PP.sT,PP.aT,PP.bT])gl.deleteTexture(t);for(const f of[PP.sF,PP.aF,PP.bF])gl.deleteFramebuffer(f);gl.deleteRenderbuffer(PP.rb)}
  const sT=mkT(w,h),sF=mkF(sT),rb=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,rb);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,w,h);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,rb);
  const ok=gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE,bw=Math.max(1,w>>2),bh=Math.max(1,h>>2),aT=mkT(bw,bh),aF=mkF(aT),bT=mkT(bw,bh),bF=mkF(bT);
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);if(!ok){ppBad=true;return null}PP={w,h,sT,sF,rb,bw,bh,aT,aF,bT,bF};return PP}
 const quad=(pr,qa,fb,w,h)=>{gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.viewport(0,0,w,h);gl.useProgram(pr);gl.bindBuffer(gl.ARRAY_BUFFER,tri);gl.enableVertexAttribArray(qa);gl.vertexAttribPointer(qa,2,gl.FLOAT,false,0,0);gl.drawArrays(gl.TRIANGLES,0,3);gl.disableVertexAttribArray(qa)};
 const API={gl,
  mesh(d,dyn){const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,d,dyn?gl.DYNAMIC_DRAW:gl.STATIC_DRAW);return{b,n:d.length/9}},
  update(m,d,n){gl.bindBuffer(gl.ARRAY_BUFFER,m.b);gl.bufferData(gl.ARRAY_BUFFER,d,gl.DYNAMIC_DRAW);m.n=(n==null?d.length:n)/9},
  free(m){gl.deleteBuffer(m.b)},
  frame(o){try{ppQ=localStorage.getItem('arcade.gfx')||'high'}catch(e){ppQ='high'}ppOn=ppQ!=='low'&&!ppBad&&!o.noPP&&!!ppSize(o.w,o.h);gl.bindFramebuffer(gl.FRAMEBUFFER,ppOn?PP.sF:null);gl.viewport(0,0,o.w,o.h);gl.clearColor(o.fog[0],o.fog[1],o.fog[2],o.alpha0?0:1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
   const k=o.sky;if(k){gl.disable(gl.DEPTH_TEST);gl.useProgram(S);gl.bindBuffer(gl.ARRAY_BUFFER,tri);gl.enableVertexAttribArray(SA);gl.vertexAttribPointer(SA,2,gl.FLOAT,false,0,0);
    gl.uniform3fv(SU.top,k.top);gl.uniform3fv(SU.bot,k.bot);gl.uniform3fv(SU.sc,k.sunc);gl.uniform2fv(SU.sp,k.sunp);gl.uniform1f(SU.asp,o.w/o.h);gl.uniform1f(SU.st,k.stars||0);
    gl.drawArrays(gl.TRIANGLES,0,3);gl.disableVertexAttribArray(SA);gl.enable(gl.DEPTH_TEST)}
   gl.useProgram(P);gl.uniformMatrix4fv(U.V,false,o.V);gl.uniform3fv(U.eye,o.eye);gl.uniform3fv(U.sun,o.sun);gl.uniform3fv(U.fog,o.fog);gl.uniform3fv(U.lc,o.lc||[1,1,1]);gl.uniform2fv(U.fr,o.fogr);gl.uniform1f(U.amb,o.amb);gl.uniform3fv(U.skyT,k?k.top:o.fog);gl.uniform3fv(U.skyB,k?k.bot:o.fog);gl.uniform1f(U.tm,performance.now()/1000);
   gl.enableVertexAttribArray(A.p);gl.enableVertexAttribArray(A.n);gl.enableVertexAttribArray(A.c)},
  draw(m,M,em=0,al=1,sp=0,wat=0){if(!m||!m.n)return;gl.bindBuffer(gl.ARRAY_BUFFER,m.b);gl.vertexAttribPointer(A.p,3,gl.FLOAT,false,36,0);gl.vertexAttribPointer(A.n,3,gl.FLOAT,false,36,12);gl.vertexAttribPointer(A.c,3,gl.FLOAT,false,36,24);
   gl.uniformMatrix4fv(U.M,false,M||I);gl.uniform1f(U.em,em);gl.uniform1f(U.al,al);gl.uniform1f(U.sp,sp);gl.uniform1f(U.wat,wat);
   if(al<1){gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false)}gl.drawArrays(gl.TRIANGLES,0,m.n);if(al<1){gl.disable(gl.BLEND);gl.depthMask(true)}},
  sunScreen(V,eye,dir){const c=M4.xf(V,[eye[0]+dir[0]*900,eye[1]+dir[1]*900,eye[2]+dir[2]*900]);return c[3]<=0?[9,9]:[c[0]/c[3],c[1]/c[3]]},
  // called once a frame by the Kit loop, after the game has drawn: glow, colour and vignette onto the screen
  end(){if(!ppOn)return;ppOn=false;const p=PP;gl.disable(gl.DEPTH_TEST);for(const a of[A.p,A.n,A.c])gl.disableVertexAttribArray(a);gl.activeTexture(gl.TEXTURE0);
   if(ppQ==='high'){gl.bindTexture(gl.TEXTURE_2D,p.sT);gl.useProgram(PB);gl.uniform1i(PU.pbt,0);gl.uniform2f(PU.pbpx,1/p.w,1/p.h);quad(PB,PQ[0],p.aF,p.bw,p.bh);
    gl.bindTexture(gl.TEXTURE_2D,p.aT);gl.useProgram(PL);gl.uniform1i(PU.plt,0);gl.uniform2f(PU.pld,1/p.bw,0);quad(PL,PQ[1],p.bF,p.bw,p.bh);
    gl.bindTexture(gl.TEXTURE_2D,p.bT);gl.uniform2f(PU.pld,0,1/p.bh);quad(PL,PQ[1],p.aF,p.bw,p.bh)}
   gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,p.aT);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,p.sT);
   gl.useProgram(PC);gl.uniform1i(PU.pct,0);gl.uniform1i(PU.pcb,1);gl.uniform1f(PU.pcbl,ppQ==='high'?.9:0);quad(PC,PQ[2],null,p.w,p.h);gl.enable(gl.DEPTH_TEST);gl.useProgram(P)}};
 window.__GLR=API;return API}


// Ezer Arcade avatar system — low-poly characters on a spinning platform.
// Self-contained: needs GB, M4, glInit (from gl.js) already on the page.
// buildAvatar(cfg) -> a GB mesh for {type, skin, outfit, accessory}. Turntable(canvas) renders one slowly spinning.
(function(){
const TAU=Math.PI*2;
// palettes
const SKINS={light:[.95,.78,.62],tan:[.82,.62,.46],brown:[.55,.38,.26],dark:[.36,.24,.18],pale:[.98,.88,.8],white:[1,1,1],whiteface:[1,1,1]};
const OUTFITS={blue:[.2,.45,.9],red:[.85,.2,.25],green:[.2,.7,.4],purple:[.6,.3,.85],black:[.12,.12,.16],white:[.92,.94,1],cyan:[.18,.85,.8],orange:[.95,.5,.15],pink:[1,.4,.7],gold:[.95,.78,.25],santa:[.8,.08,.12],elf:[.08,.55,.18],frost:[.55,.82,1],berry:[.5,.1,.35]};
const col=(m,d)=>Array.isArray(m)?m:(m||d);

// ---- character builders. Each returns nothing; it adds to the GB g. Centered at origin, standing on y=0, ~2 tall. ----
function human(g,skin,out,anim){
 const s=col(SKINS[skin]||SKINS.light),o=out;
 g.seg([-.18,.1,0],[-.16,.95,0],.22,o,.26);g.seg([.18,.1,0],[.16,.95,0],.22,o,.26); // legs
 g.box(-.17,.06,.03,.26,.12,.34,[.15,.15,.18]);g.box(.17,.06,.03,.26,.12,.34,[.15,.15,.18]); // shoes
 g.seg([0,.9,0],[0,1.5,0],.5,o,.44); // torso
 g.seg([-.26,1.42,0],[-.42,1.0,0],.17,o,.14); // left arm (relaxed)
 const R=armPose([.26,1.42,0],[.42,1.0,0],anim);g.seg(R.sh,R.hand,.17,o,.14); // right arm (waves)
 g.sph([-.44,.96,0],.1,s);g.sph(R.hand,.1,s); // hands
 g.sph([0,1.78,0],.26,s); // head
 return{headY:1.78,headR:.26};
}
function jetblack(g,skin,out,anim){
 // ????: the human, every part pure black, with a square head. Ignores skin and outfit colours on purpose.
 const k=[.02,.02,.025];
 g.seg([-.18,.1,0],[-.16,.95,0],.22,k,.26);g.seg([.18,.1,0],[.16,.95,0],.22,k,.26); // legs
 g.box(-.17,.06,.03,.26,.12,.34,k);g.box(.17,.06,.03,.26,.12,.34,k); // shoes
 g.seg([0,.9,0],[0,1.5,0],.5,k,.44); // torso
 g.seg([-.26,1.42,0],[-.42,1.0,0],.17,k,.14); // left arm
 const R=armPose([.26,1.42,0],[.42,1.0,0],anim);g.seg(R.sh,R.hand,.17,k,.14); // right arm (waves)
 g.box(-.44,.96,0,.2,.2,.2,k);g.box(R.hand[0],R.hand[1],R.hand[2],.2,.2,.2,k); // square hands
 g.box(0,1.78,0,.5,.5,.5,k); // square head
 g.box(-.11,1.83,.255,.1,.08,.02,[1.6,1.6,1.6]);g.box(.11,1.83,.255,.1,.08,.02,[1.6,1.6,1.6]); // white eyes
 g.box(0,1.68,.255,.2,.025,.02,[1.6,1.6,1.6]); // thin white mouth line
 return{headY:1.78,headR:.26};
}
function robot(g,skin,out){
 const m=col(out),j=[.3,.32,.38];
 g.box(-.16,.5,0,.2,.9,.24,j);g.box(.16,.5,0,.2,.9,.24,j); // legs
 g.box(-.16,.04,.02,.26,.1,.34,[.1,.1,.12]);g.box(.16,.04,.02,.26,.1,.34,[.1,.1,.12]);
 g.box(0,1.2,0,.7,.7,.4,m); // boxy torso
 g.box(0,1.28,.21,.4,.3,.04,[.1,.3,.4]); // chest panel
 g.box(-.43,1.2,0,.14,.6,.18,j);g.box(.43,1.2,0,.14,.6,.18,j); // arms
 g.box(0,1.75,0,.44,.4,.4,j); // head
 g.box(0,1.78,.21,.34,.16,.03,[.1,.95,.8]); // visor
 g.sph([-.1,1.8,.22],.05,[.2,1,.85]);g.sph([.1,1.8,.22],.05,[.2,1,.85]); // eyes glow
 g.cyl([0,2.02,0],'y',.03,.16,[.8,.3,.3]);g.sph([0,2.12,0],.05,[1,.3,.2]); // antenna
 return{headY:1.75,headR:.3};
}
function alien(g,skin,out){
 const s=[.45,.82,.45],o=col(out);
 g.seg([-.13,.1,0],[-.12,.8,0],.16,s,.2);g.seg([.13,.1,0],[.12,.8,0],.16,s,.2);
 g.seg([0,.75,0],[0,1.35,0],.4,o,.34); // slim torso
 g.seg([-.22,1.28,0],[-.4,.85,0],.12,s,.1);g.seg([.22,1.28,0],[.4,.85,0],.12,s,.1);
 g.sph([0,1.72,0],.3,s,1.15); // big head
 g.sph([-.12,1.74,.24],.09,[.05,.05,.1],1.4);g.sph([.12,1.74,.24],.09,[.05,.05,.1],1.4); // big black eyes
 return{headY:1.72,headR:.3};
}
function skeleton(g,skin,out){
 const b=[.92,.9,.82];
 g.seg([-.15,.1,0],[-.13,.85,0],.12,b,.14);g.seg([.15,.1,0],[.13,.85,0],.12,b,.14);
 for(let i=0;i<4;i++)g.box(0,1.0+i*.12,0,.4-i*.03,.06,.22,b); // ribs
 g.seg([0,.8,0],[0,1.45,0],.14,b,.14); // spine
 g.seg([-.2,1.4,0],[-.4,.95,0],.09,b,.08);g.seg([.2,1.4,0],[.4,.95,0],.09,b,.08);
 g.sph([0,1.72,0],.24,b);
 g.sph([-.1,1.7,.2],.06,[.05,.05,.05]);g.sph([.1,1.7,.2],.06,[.05,.05,.05]); // eye sockets
 return{headY:1.72,headR:.24};
}
function ninja(g,skin,out){
 const o=col(out),s=col(SKINS[skin]||SKINS.tan);
 g.seg([-.18,.1,0],[-.16,.95,0],.22,o,.26);g.seg([.18,.1,0],[.16,.95,0],.22,o,.26);
 g.box(-.17,.06,.03,.26,.12,.34,[.1,.1,.12]);g.box(.17,.06,.03,.26,.12,.34,[.1,.1,.12]);
 g.seg([0,.9,0],[0,1.5,0],.5,o,.44);
 g.box(0,1.15,0,.56,.12,.46,[.8,.1,.15]); // belt/sash
 g.seg([-.26,1.42,0],[-.42,1.0,0],.17,o,.14);g.seg([.26,1.42,0],[.42,1.0,0],.17,o,.14);
 g.sph([0,1.78,0],.26,o); // masked head
 g.box(0,1.8,.18,.42,.12,.08,s); // eye slit (skin showing)
 g.box(0,1.78,.2,.4,.06,.03,[.1,.1,.12]);
 return{headY:1.78,headR:.26};
}
function astronaut(g,skin,out){
 const suit=[.9,.92,.96],o=col(out);
 g.seg([-.2,.1,0],[-.18,.95,0],.26,suit,.3);g.seg([.2,.1,0],[.18,.95,0],.26,suit,.3);
 g.box(-.18,.05,.03,.3,.12,.38,[.2,.2,.24]);g.box(.18,.05,.03,.3,.12,.38,[.2,.2,.24]);
 g.seg([0,.9,0],[0,1.5,0],.58,suit,.5); // bulky torso
 g.box(0,1.3,.26,.26,.3,.06,o); // chest unit
 g.box(0,1.15,-.3,.3,.4,.18,[.7,.72,.78]); // backpack
 g.seg([-.3,1.45,0],[-.46,1.0,0],.2,suit,.16);g.seg([.3,1.45,0],[.46,1.0,0],.2,suit,.16);
 g.sph([0,1.8,0],.3,suit); // helmet shell
 g.sph([0,1.8,.08],.26,[.1,.14,.22]); // visor
 g.sph([0,1.82,.2],.12,[.5,.7,.95]); // visor glint
 return{headY:1.8,headR:.32};
}
function zombie(g,skin,out){
 const z=[.45,.62,.4],o=col(out);
 g.seg([-.18,.1,0],[-.2,.95,0],.22,o,.26);g.seg([.18,.1,0],[.14,.95,0],.22,o,.26);
 g.box(-.17,.06,.03,.26,.12,.34,[.1,.1,.1]);g.box(.17,.06,.03,.26,.12,.34,[.1,.1,.1]);
 g.seg([0,.9,0],[0,1.5,0],.5,o,.44);
 g.seg([-.26,1.42,0],[-.5,1.3,.3],.16,z,.12);g.seg([.26,1.42,0],[.5,1.3,.3],.16,z,.12); // arms out front
 g.sph([-.52,1.26,.32],.09,z);g.sph([.52,1.26,.32],.09,z);
 g.sph([0,1.78,0],.26,z);
 g.sph([-.1,1.78,.2],.055,[.9,.2,.1]);g.sph([.1,1.78,.2],.055,[.1,.1,.1]);
 return{headY:1.78,headR:.26};}
function knight(g,skin,out){
 const m=[.72,.75,.82],o=col(out);
 g.seg([-.19,.1,0],[-.17,.95,0],.24,m,.28);g.seg([.19,.1,0],[.17,.95,0],.24,m,.28);
 g.box(-.17,.05,.03,.28,.12,.36,[.3,.3,.34]);g.box(.17,.05,.03,.28,.12,.36,[.3,.3,.34]);
 g.seg([0,.9,0],[0,1.5,0],.56,m,.48);g.box(0,1.3,.24,.3,.5,.05,o); // tabard
 g.seg([-.28,1.44,0],[-.44,1.0,0],.18,m,.15);g.seg([.28,1.44,0],[.44,1.0,0],.18,m,.15);
 g.sph([0,1.78,0],.26,m);g.box(0,1.76,.2,.3,.22,.08,[.1,.1,.12]); // visor
 g.box(0,2.08,0,.06,.22,.06,[.85,.15,.2]); // plume
 return{headY:1.78,headR:.27};}
function wizard(g,skin,out){
 const o=col(out),s=col(SKINS[skin]||SKINS.light);
 g.seg([0,.08,0],[0,1.1,0],.6,o,.5); // robe (wide bottom)
 g.seg([0,1.0,0],[0,1.5,0],.46,o,.4);
 g.seg([-.24,1.42,0],[-.44,1.05,0],.16,o,.13);g.seg([.24,1.42,0],[.44,1.05,0],.16,o,.13);
 g.sph([0,1.76,0],.24,s);
 g.seg([0,1.55,.16],[0,1.35,.2],.14,[.9,.9,.95]); // beard
 g.cone(0,2.4,0,.28,.55,o,8); // hat cone
 g.cyl([0,1.98,0],'y',.34,.06,o); // brim
 g.sph([.16,2.2,.1],.04,[1,.9,.3]); // star
 return{headY:1.76,headR:.24};}
function pirate(g,skin,out){
 const o=col(out),s=col(SKINS[skin]||SKINS.tan);
 g.seg([-.18,.1,0],[-.16,.95,0],.22,[.3,.2,.15],.26);g.seg([.18,.1,0],[.16,.95,0],.22,[.3,.2,.15],.26);
 g.box(-.17,.06,.03,.26,.12,.34,[.12,.1,.08]);g.box(.17,.06,.03,.26,.12,.34,[.12,.1,.08]);
 g.seg([0,.9,0],[0,1.5,0],.5,o,.44);g.box(0,1.14,0,.54,.1,.46,[.5,.3,.1]); // belt
 g.seg([-.26,1.42,0],[-.42,1.0,0],.17,o,.14);g.seg([.26,1.42,0],[.42,1.0,0],.17,s,.14);
 g.sph([0,1.78,0],.26,s);
 g.box(0,1.98,0,.5,.12,.44,[.1,.1,.1]); // hat base
 g.tri([-.25,1.98,0],[.25,1.98,0],[0,2.2,0],[.1,.1,.1]); // hat peak
 g.box(-.1,1.78,.2,.18,.14,.05,[.05,.05,.05]); // eyepatch
 return{headY:1.78,headR:.26};}
function mummy(g,skin,out){
 const w=[.85,.82,.72];
 g.seg([-.18,.1,0],[-.16,.95,0],.22,w,.26);g.seg([.18,.1,0],[.16,.95,0],.22,w,.26);
 g.seg([0,.9,0],[0,1.5,0],.5,w,.44);
 for(let i=0;i<5;i++)g.box(0,1.0+i*.11,.02,.5-i*.02+(i%2)*.04,.05,.42,[.78,.75,.66]); // wrap bands
 g.seg([-.26,1.42,0],[-.48,1.2,.2],.16,w,.13);g.seg([.26,1.42,0],[.48,1.2,.2],.16,w,.13);
 g.sph([0,1.78,0],.26,w);
 g.box(0,1.78,.21,.34,.08,.03,[.05,.05,.05]); // eye gap
 return{headY:1.78,headR:.26};}
function devil(g,skin,out){
 const d=[.8,.18,.15];
 g.seg([-.18,.1,0],[-.16,.95,0],.22,d,.26);g.seg([.18,.1,0],[.16,.95,0],.22,d,.26);
 g.seg([0,.9,0],[0,1.5,0],.5,d,.44);
 g.seg([-.26,1.42,0],[-.42,1.0,0],.17,d,.14);g.seg([.26,1.42,0],[.42,1.0,0],.17,d,.14);
 g.sph([0,1.78,0],.26,d);
 g.cone(-.16,1.95,0,.07,.22,[.5,.08,.06],5);g.cone(.16,1.95,0,.07,.22,[.5,.08,.06],5); // horns
 g.sph([-.1,1.78,.2],.05,[1,.9,.1]);g.sph([.1,1.78,.2],.05,[1,.9,.1]); // glowing eyes
 g.cyl([0,.5,-.3],'y',.04,.7,d); // tail stub up the back
 return{headY:1.78,headR:.26};}
function cyborg(g,skin,out){
 const s=col(SKINS[skin]||SKINS.tan),m=[.55,.57,.63],o=col(out);
 g.seg([-.18,.1,0],[-.16,.95,0],.22,o,.26);g.box(.18,.5,0,.2,.8,.22,m); // one metal leg
 g.box(-.17,.06,.03,.26,.12,.34,[.12,.12,.14]);g.box(.17,.04,.02,.26,.1,.34,m);
 g.seg([0,.9,0],[0,1.5,0],.52,o,.46);g.box(.14,1.25,.22,.2,.3,.05,[.1,.4,.5]); // chest panel one side
 g.seg([-.26,1.42,0],[-.42,1.0,0],.17,s,.14);g.box(.42,1.2,0,.14,.5,.16,m); // metal arm
 g.sph([0,1.78,0],.26,s);
 g.box(.13,1.78,.1,.2,.3,.22,m); // metal half-head
 g.sph([.13,1.8,.22],.05,[1,.3,.2]); // red eye
 return{headY:1.78,headR:.26};}
function ghost(g,skin,out){
 const gc=[.85,.9,1];
 g.sph([0,1.4,0],.42,gc,1.1); // body blob
 g.seg([0,1.4,0],[0,.7,0],.7,gc,.8); // flowing down
 for(let i=0;i<4;i++){const x=-.3+i*.2;g.cone(x,.55,0,.12,.25,gc,5);} // wavy bottom
 g.sph([-.13,1.5,.3],.06,[.1,.1,.2]);g.sph([.13,1.5,.3],.06,[.1,.1,.2]); // eyes
 return{headY:1.55,headR:.3};}
function cat(g,skin,out){
 const f=col(out),bk=[.15,.13,.12];
 g.seg([-.15,.1,0],[-.14,.7,0],.18,f,.2);g.seg([.15,.1,0],[.14,.7,0],.18,f,.2);
 g.seg([0,.65,0],[0,1.25,0],.42,f,.36);
 g.seg([-.2,1.2,0],[-.34,.8,0],.13,f,.1);g.seg([.2,1.2,0],[.34,.8,0],.13,f,.1);
 g.sph([0,1.55,0],.28,f);
 g.tri([-.22,1.7,0],[-.08,1.7,0],[-.15,1.95,0],f);g.tri([.08,1.7,0],[.22,1.7,0],[.15,1.95,0],f); // ears
 g.sph([-.1,1.52,.24],.045,[.2,.8,.4]);g.sph([.1,1.52,.24],.045,[.2,.8,.4]); // eyes
 g.sph([0,1.45,.27],.04,[1,.5,.6]); // nose
 g.cyl([0,.7,-.35],'z',.04,.6,f); // tail
 return{headY:1.55,headR:.28};}
function clown(g,skin,out){
 const o=col(out),s=[.98,.92,.85];
 g.seg([-.18,.1,0],[-.16,.95,0],.24,o,.3);g.seg([.18,.1,0],[.16,.95,0],.24,[.9,.2,.3],.3); // mismatched legs
 g.box(-.2,.05,.1,.34,.12,.5,[.9,.1,.1]);g.box(.2,.05,.1,.34,.12,.5,[.9,.1,.1]); // big shoes
 g.seg([0,.9,0],[0,1.5,0],.52,o,.46);
 for(const yy of[1.1,1.3])g.sph([0,yy,.26],.07,[.9,.2,.5]); // pom-poms
 g.seg([-.26,1.42,0],[-.42,1.0,0],.17,[.9,.2,.3],.14);g.seg([.26,1.42,0],[.42,1.0,0],.17,o,.14);
 g.sph([0,1.78,0],.26,s);
 g.sph([0,1.72,.26],.07,[1,.15,.15]); // red nose
 g.sph([-.26,1.82,0],.1,[.95,.3,.2]);g.sph([.26,1.82,0],.1,[.3,.5,.95]); // hair tufts
 return{headY:1.78,headR:.26};}
function king(g,skin,out){
 const robe=[.6,.1,.5],s=col(SKINS[skin]||SKINS.light);
 g.seg([0,.08,0],[0,1.0,0],.58,robe,.5);
 g.seg([0,.9,0],[0,1.5,0],.5,robe,.44);g.box(0,.7,.26,.18,1.2,.04,[.95,.9,.3]); // gold trim stripe
 g.seg([-.26,1.42,0],[-.42,1.0,0],.17,robe,.14);g.seg([.26,1.42,0],[.42,1.0,0],.17,robe,.14);
 g.sph([0,1.78,0],.26,s);
 const r=.28;for(let i=0;i<6;i++){const a=i/6*TAU;g.box(Math.cos(a)*r,2.08,Math.sin(a)*r,.08,.2,.08,[1,.85,.2]);}g.cyl([0,1.95,0],'y',r,.14,[1,.85,.2]); // crown
 return{headY:1.78,headR:.26};}
function diver(g,skin,out){
 const suit=[.1,.12,.18],o=col(out);
 g.seg([-.18,.1,0],[-.16,.95,0],.24,suit,.28);g.seg([.18,.1,0],[.16,.95,0],.24,suit,.28);
 g.box(-.2,.05,.15,.3,.1,.6,[.1,.3,.5]);g.box(.2,.05,.15,.3,.1,.6,[.1,.3,.5]); // flippers
 g.seg([0,.9,0],[0,1.5,0],.52,suit,.46);
 g.box(0,1.15,-.3,.26,.5,.18,[.9,.9,.2]); // tank
 g.seg([-.26,1.42,0],[-.42,1.0,0],.17,suit,.14);g.seg([.26,1.42,0],[.42,1.0,0],.17,suit,.14);
 g.sph([0,1.78,0],.26,suit);
 g.box(0,1.8,.18,.34,.24,.08,[.4,.7,.9]); // mask glass
 return{headY:1.78,headR:.26};}
// ---- Galaxy: the default human, with a real galaxy photo wrapped right round the body and the real GX20 photo on the chest and back.
// This builds the human's shape (same body, same wave); the photos are put on by galaxyPainter() below. BODY marks what gets the galaxy.
const GALAXY_BODY=[.05,.2,.42];
function galaxy(g,skin,out,anim){
 const b=GALAXY_BODY;
 g.seg([-.18,.1,0],[-.16,.95,0],.22,b,.26);g.seg([.18,.1,0],[.16,.95,0],.22,b,.26); // legs
 g.box(-.17,.06,.03,.26,.12,.34,b);g.box(.17,.06,.03,.26,.12,.34,b); // shoes
 g.seg([0,.9,0],[0,1.5,0],.5,b,.44); // torso
 g.seg([-.26,1.42,0],[-.42,1.0,0],.17,b,.14); // left arm (relaxed)
 const R=armPose([.26,1.42,0],[.42,1.0,0],anim);g.seg(R.sh,R.hand,.17,b,.14); // right arm (waves)
 g.sph([-.44,.96,0],.1,b);g.sph(R.hand,.1,b); // hands
 g.sph([0,1.78,0],.26,b); // head
 return{headY:1.78,headR:.26};}
function gx20char(g,skin,out){
 const chrome=[.78,.82,.9],dark=[.1,.13,.2],blue=[.3,1.1,1.9],glow=[.5,1.6,2.0],white=[1.6,1.7,1.9];
 // sleek metallic body
 g.seg([-.19,.08,0],[-.16,.95,0],.24,chrome,.28);g.seg([.19,.08,0],[.16,.95,0],.24,chrome,.28); // legs
 g.box(-.17,.05,.03,.26,.1,.34,dark);g.box(.17,.05,.03,.26,.1,.34,dark);
 g.seg([0,.88,0],[0,1.55,0],.56,chrome,.46); // torso
 // electric-blue energy seams down the body
 g.box(0,1.2,.285,.03,.6,.02,blue);g.box(-.2,1.15,0,.02,.5,.25,blue);g.box(.2,1.15,0,.02,.5,.25,blue);
 g.seg([-.3,1.46,0],[-.5,.98,0],.19,chrome,.15);g.seg([.3,1.46,0],[.5,.98,0],.19,chrome,.15); // arms
 g.sph([-.52,.93,0],.1,dark);g.sph([.52,.93,0],.1,dark);
 g.sph([0,1.82,0],.27,chrome); // head
 g.box(0,1.82,.24,.42,.1,.04,blue); // glowing visor band
 g.sph([-.1,1.82,.25],.045,glow);g.sph([.1,1.82,.25],.045,glow); // eyes
 // the BIG clean GX20 across the chest (dark inset + chrome frame + glowing letters)
 g.box(0,1.22,.285,.56,.3,.03,dark);
 g.box(0,1.38,.3,.58,.02,.02,blue);g.box(0,1.06,.3,.58,.02,.02,blue); // frame top/bottom
 const Y=1.2,Z=.305,bar=(x,y,w,h,c)=>g.box(x,Y+y,Z,w,h,.02,c||white);
 bar(-.2,.06,.028,.14);bar(-.15,.12,.07,.028);bar(-.15,-.06,.07,.028);bar(-.115,-.02,.028,.07);bar(-.15,-.02,.04,.028,blue); // G
 bar(-.04,0,.026,.15,glow);bar(-.075,0,.026,.06,glow);bar(-.005,0,.026,.06,glow);                                           // X
 bar(.07,.07,.07,.028);bar(.105,.035,.028,.05);bar(.07,0,.07,.028);bar(.035,-.035,.028,.05);bar(.07,-.07,.07,.028);         // 2
 bar(.17,0,.028,.15);bar(.235,0,.028,.15);bar(.2025,.075,.06,.028);bar(.2025,-.075,.06,.028);                               // 0
 // a slim glow ring at the feet
 const rr=.6;for(let i=0;i<24;i++){const a=i/24*TAU;g.sph([Math.cos(a)*rr,.05,Math.sin(a)*rr],.035,i%2?blue:white);}
 return{headY:1.82,headR:.27};}
/*V9*/
// ---- v9 characters ----
function base(g,o,s,leg,shoe){leg=leg||o;shoe=shoe||[.15,.15,.18];
 g.seg([-.18,.1,0],[-.16,.95,0],.22,leg,.26);g.seg([.18,.1,0],[.16,.95,0],.22,leg,.26);g.box(-.17,.06,.03,.26,.12,.34,shoe);g.box(.17,.06,.03,.26,.12,.34,shoe);
 g.seg([0,.9,0],[0,1.5,0],.5,o,.44);g.seg([-.26,1.42,0],[-.42,1.0,0],.17,o,.14);g.seg([.26,1.42,0],[.42,1.0,0],.17,o,.14);g.sph([-.44,.96,0],.1,s);g.sph([.44,.96,0],.1,s)}
function viking(g,skin,out){const s=col(SKINS[skin]||SKINS.light),o=col(out),fur=[.45,.32,.2];base(g,o,s,[.35,.25,.15],[.2,.14,.08]);g.box(0,1.12,.01,.54,.1,.46,[.3,.2,.1]);g.box(0,1.46,0,.62,.14,.5,fur);
 g.sph([0,1.78,0],.26,s);g.box(0,1.58,.2,.3,.3,.1,[.85,.55,.2]);g.box(0,1.45,.2,.2,.22,.08,[.85,.55,.2]);
 g.sph([0,1.9,0],.285,[.62,.64,.7],.8);g.box(0,1.99,0,.1,.1,.62,[.5,.52,.58]);
 for(const sx of[-1,1]){g.seg([sx*.27,1.95,0],[sx*.48,2.15,0],.09,[.95,.92,.8],.03);g.seg([sx*.48,2.15,0],[sx*.55,2.32,0],.05,[.95,.92,.8],.02)}
 g.cyl([.5,1.0,.2],'z',.3,.06,[.5,.3,.12],14);g.sph([.5,1.0,.24],.07,[.8,.8,.85]);return{headY:1.78,headR:.27}}
function samurai(g,skin,out){const s=col(SKINS[skin]||SKINS.light),o=col(out),k=[.1,.1,.12];base(g,o,s,[.12,.12,.16]);
 for(let i=0;i<4;i++)g.box(0,1.0+i*.13,.02,.62-i*.02,.1,.5,i%2?[.7,.1,.1]:k);for(const sx of[-1,1]){g.box(sx*.34,1.45,0,.3,.14,.3,[.7,.1,.1]);g.box(sx*.34,1.36,0,.28,.1,.28,k)}
 g.box(0,.88,.26,.7,.3,.04,k);g.sph([0,1.78,0],.26,s);g.sph([0,1.9,0],.29,[.15,.15,.2],.8);g.box(0,1.82,.18,.4,.2,.12,[.12,.12,.15]);g.box(0,1.72,.2,.36,.12,.08,[.7,.1,.1]);
 g.cone(0,2.2,0,.08,.4,[.95,.8,.2],4);for(const sx of[-1,1]){g.seg([sx*.22,2.0,0],[sx*.5,2.18,.0],.06,[.95,.8,.2],.02)}
 g.seg([-.22,1.2,-.22],[.3,.2,-.34],.05,[.1,.1,.12]);g.seg([.3,.2,-.34],[.32,.02,-.36],.07,[.7,.1,.1]);return{headY:1.78,headR:.28}}
function cowboy(g,skin,out){const s=col(SKINS[skin]||SKINS.tan),o=col(out);base(g,o,s,[.2,.28,.5],[.35,.2,.1]);g.box(0,1.2,.02,.56,.5,.46,[.5,.3,.15]);g.box(0,1.46,.2,.3,.08,.08,[.85,.1,.1]);
 g.box(0,1.12,.01,.55,.08,.47,[.25,.15,.08]);g.box(0,1.12,.25,.14,.1,.04,[.95,.8,.3]);g.sph([0,1.78,0],.26,s);g.box(0,1.58,.17,.34,.2,.1,[.85,.1,.1]);
 g.cyl([0,1.97,0],'y',.45,.06,[.45,.28,.12],16);g.cyl([0,2.08,0],'y',.24,.24,[.45,.28,.12],14);g.cyl([0,2.0,0],'y',.25,.05,[.2,.12,.06],14);
 g.cyl([0,.1,0],'y',.0,0,s,3);for(const sx of[-1,1]){g.box(sx*.17,.18,.1,.34,.14,.4,[.35,.2,.1]);g.sph([sx*.17,.08,-.12],.05,[.9,.9,.9])}return{headY:1.78,headR:.28}}
function superhero(g,skin,out){const s=col(SKINS[skin]||SKINS.light),o=col(out),cp=[.85,.12,.15];base(g,o,s,o,[.85,.12,.15]);g.box(0,1.12,.01,.54,.1,.46,[.95,.8,.15]);
 g.tri([-.25,1.5,-.26],[.25,1.5,-.26],[0,.5,-.34],cp);g.box(0,1.0,-.27,.5,1.0,.04,cp);g.sph([0,1.78,0],.26,s);g.box(0,1.8,.2,.46,.14,.08,[.1,.1,.14]);
 g.sph([-.09,1.8,.25],.05,[1,1,1]);g.sph([.09,1.8,.25],.05,[1,1,1]);
 g.tri([-.16,1.38,.26],[.16,1.38,.26],[0,1.14,.26],[.95,.8,.15]);g.tri([-.1,1.34,.27],[.1,1.34,.27],[0,1.2,.27],[.85,.12,.15]);return{headY:1.78,headR:.26}}
function vampire(g,skin,out){const s=[.88,.85,.9],o=[.1,.08,.14];base(g,o,s,[.1,.08,.12]);g.box(0,1.2,.22,.2,.5,.05,[.9,.9,.95]);g.box(0,1.46,.24,.16,.08,.06,[.7,.08,.12]);
 g.sph([0,1.78,0],.26,s);g.cone(0,1.95,.06,.3,.18,[.06,.05,.08],6);g.sph([-.1,1.8,.22],.05,[.9,.1,.1]);g.sph([.1,1.8,.22],.05,[.9,.1,.1]);g.cone(-.06,1.64,.24,.028,.1,[1,1,1],4);g.cone(.06,1.64,.24,.028,.1,[1,1,1],4);
 g.tri([-.45,1.6,-.2],[.45,1.6,-.2],[0,.3,-.3],[.5,.05,.12]);g.box(0,1.0,-.26,.6,1.2,.05,[.5,.05,.12]);for(const sx of[-1,1])g.tri([sx*.3,1.62,-.1],[sx*.5,1.7,-.2],[sx*.34,1.4,-.15],[.5,.05,.12]);return{headY:1.78,headR:.26}}
function panda(g,skin,out){const w=[.96,.96,.96],k=[.08,.08,.1];g.seg([-.2,.1,0],[-.18,.75,0],.3,k,.3);g.seg([.2,.1,0],[.18,.75,0],.3,k,.3);g.sph([0,1.05,0],.5,w,.95);g.sph([0,1.05,.02],.46,w,1);
 g.seg([-.28,1.3,0],[-.5,.85,.05],.2,k,.18);g.seg([.28,1.3,0],[.5,.85,.05],.2,k,.18);g.sph([0,1.62,0],.4,w);for(const sx of[-1,1]){g.sph([sx*.28,1.9,0],.14,k);g.sph([sx*.15,1.64,.33],.1,k,1.3)}
 g.sph([-.15,1.66,.38],.035,[1,1,1]);g.sph([.15,1.66,.38],.035,[1,1,1]);g.sph([0,1.56,.4],.07,k);g.sph([0,1.5,.36],.14,[.9,.9,.9],.6);return{headY:1.62,headR:.38,bz:.4,ny:1.28}}
function frog(g,skin,out){const f=col(out),d=[f[0]*.7,f[1]*.7,f[2]*.7];g.seg([-.2,.1,0],[-.18,.55,.1],.2,f,.22);g.seg([.2,.1,0],[.18,.55,.1],.2,f,.22);g.box(-.2,.05,.14,.26,.08,.4,d);g.box(.2,.05,.14,.26,.08,.4,d);
 g.sph([0,.95,0],.5,f,.95);g.sph([0,.9,.2],.3,[.9,.95,.7],.85);g.seg([-.28,1.15,.05],[-.46,.7,.2],.14,f,.12);g.seg([.28,1.15,.05],[.46,.7,.2],.14,f,.12);
 g.sph([0,1.45,.02],.42,f,.85);for(const sx of[-1,1]){g.sph([sx*.22,1.82,.08],.17,f);g.sph([sx*.22,1.84,.2],.11,[1,1,1]);g.sph([sx*.22,1.84,.28],.06,[.05,.05,.05])}
 g.box(0,1.38,.36,.5,.04,.06,d);g.sph([-.07,1.48,.38],.025,d);g.sph([.07,1.48,.38],.025,d);return{headY:1.5,headR:.4,bz:.4,ny:1.12}}
function dinosaur(g,skin,out){const f=col(out),d=[f[0]*.65,f[1]*.65,f[2]*.65],y=[.95,.9,.6];g.seg([-.2,.1,0],[-.17,.8,0],.26,f,.24);g.seg([.2,.1,0],[.17,.8,0],.26,f,.24);g.box(-.2,.05,.12,.28,.1,.4,d);g.box(.2,.05,.12,.28,.1,.4,d);
 g.seg([0,.8,0],[0,1.4,.05],.52,f,.4);g.seg([0,.9,.22],[0,1.3,.22],.3,y,.26);g.seg([0,.8,-.1],[0,.45,-.8],.34,f,.1);g.seg([-.28,1.3,.1],[-.34,1.0,.3],.1,f,.08);g.seg([.28,1.3,.1],[.34,1.0,.3],.1,f,.08);
 for(let i=0;i<5;i++){const t=i/4;g.cone(0,1.5-t*.45,-.22-t*.3,.09,.2,d,4)}g.sph([0,1.72,.06],.28,f);g.seg([0,1.7,.2],[0,1.66,.52],.3,f,.2);g.sph([0,1.66,.52],.12,f);
 for(const sx of[-1,1]){g.sph([sx*.14,1.84,.14],.07,[1,1,.8]);g.sph([sx*.14,1.84,.19],.035,[.05,.05,.05])}for(const sx of[-1,1])g.cone(sx*.07,1.72,.58,.02,.07,[1,1,1],4);return{headY:1.72,headR:.28,bz:.3,ny:1.38}}
function penguin(g,skin,out){const k=col(out),w=[.96,.96,.98],or=[.98,.62,.12];g.box(-.14,.04,.12,.22,.08,.34,or);g.box(.14,.04,.12,.22,.08,.34,or);g.seg([-.14,.1,0],[-.14,.4,0],.14,or,.14);g.seg([.14,.1,0],[.14,.4,0],.14,or,.14);
 g.sph([0,.95,0],.5,k,1.15);g.sph([0,.9,.18],.36,w,1.1);for(const sx of[-1,1]){g.seg([sx*.4,1.2,0],[sx*.62,.8,.04],.12,k,.08)}g.sph([0,1.62,0],.34,k);g.sph([0,1.58,.18],.22,w,.9);
 for(const sx of[-1,1]){g.sph([sx*.12,1.68,.28],.055,[1,1,1]);g.sph([sx*.12,1.68,.32],.03,[.05,.05,.05])}g.cone(0,1.56,.4,.07,.2,or,4);return{headY:1.62,headR:.34,bz:.45,ny:1.3}}
function chef(g,skin,out){const s=col(SKINS[skin]||SKINS.tan),w=[.97,.97,.98];base(g,w,s,[.25,.25,.3],[.1,.1,.12]);g.box(0,1.28,.24,.5,.3,.04,w);for(const y of[1.34,1.2,1.06])g.sph([-.1,y,.27],.035,[.2,.2,.25]),g.sph([.1,y,.27],.035,[.2,.2,.25]);
 g.box(0,1.2,.02,.54,.05,.46,col(out));g.sph([0,1.78,0],.26,s);g.cyl([0,1.98,0],'y',.27,.12,w,12);g.sph([0,2.18,0],.32,w,1.15);g.sph([-.17,2.12,0],.2,w);g.sph([.17,2.12,0],.2,w);
 g.box(0,1.7,.24,.3,.06,.08,[.2,.12,.08]);g.sph([-.1,1.8,.23],.03,[.1,.1,.1]);g.sph([.1,1.8,.23],.03,[.1,.1,.1]);g.sph([.4,.92,.1],.09,s);g.cyl([.5,1.0,.1],'y',.12,.06,[.7,.7,.75],10);return{headY:1.78,headR:.28}}
const BUILDERS={jetblack,gx20:gx20char,galaxy,viking,samurai,cowboy,superhero,vampire,panda,frog,dinosaur,penguin,chef,human,robot,alien,skeleton,ninja,astronaut,zombie,knight,wizard,pirate,mummy,devil,cyborg,ghost,cat,clown,king,diver};

// ---- accessories, placed using the head info the builder returns ----
function accessory(g,acc,head){
 const hy=head.headY,hr=head.headR;
 if(acc==='cap'){g.box(0,hy+hr*.7,0,hr*2.1,hr*.5,hr*2.1,[.85,.15,.2]);g.box(0,hy+hr*.5,hr*1.3,hr*1.8,hr*.3,hr*.9,[.85,.15,.2]);}
 else if(acc==='crown'){const r=hr*1.05;for(let i=0;i<6;i++){const a=i/6*TAU;g.box(Math.cos(a)*r,hy+hr*.95,Math.sin(a)*r,.07,.18,.07,[1,.82,.2]);}g.cyl([0,hy+hr*.82,0],'y',r,.12,[1,.82,.2]);}
 else if(acc==='headphones'){g.cyl([0,hy+hr*.95,0],'x',hr*.12,hr*2.2,[.1,.1,.12]);g.sph([-hr*1.05,hy,0],hr*.4,[.15,.15,.18]);g.sph([hr*1.05,hy,0],hr*.4,[.15,.15,.18]);}
 else if(acc==='glasses'){g.box(-hr*.45,hy+hr*.1,hr*.95,hr*.5,hr*.4,.04,[.05,.05,.08]);g.box(hr*.45,hy+hr*.1,hr*.95,hr*.5,hr*.4,.04,[.05,.05,.08]);g.box(0,hy+hr*.1,hr*.95,hr*.4,.05,.04,[.05,.05,.08]);}
 // ---- the GX20 glowing skin: a neon badge on the chest + a floating glowing GX20 plate above the head ----
 else if(acc==='gx20'){const C=[.25,1.4,1.7],W=[1.6,1.7,1.9];
   // a clean chrome plate with a crisp glowing GX20 — no scattered clutter
   g.box(0,1.26,.22,.52,.24,.05,[.7,.74,.82]);         // chrome plate
   g.box(0,1.26,.252,.46,.18,.02,[.03,.05,.12]);        // dark inset
   const Y=1.26,Z=.272,bar=(x,y,w,h,c)=>g.box(x,Y+y,Z,w,h,.015,c||W);
   bar(-.17,.04,.022,.1);bar(-.135,.08,.055,.022);bar(-.135,-.04,.055,.022);bar(-.11,-.013,.022,.05); // G
   bar(-.04,0,.02,.1,C);bar(-.065,0,.02,.045,C);bar(-.015,0,.02,.045,C);                               // X
   bar(.055,.045,.05,.02);bar(.08,.02,.02,.035);bar(.055,0,.05,.02);bar(.03,-.025,.02,.035);bar(.055,-.045,.05,.02); // 2
   bar(.14,0,.02,.1);bar(.185,0,.02,.1);bar(.1625,.045,.04,.02);bar(.1625,-.045,.04,.02);              // 0
   // one slim glowing ring at the feet, nothing else
   const rr=.6;for(let i=0;i<22;i++){const a=i/22*TAU;g.sph([Math.cos(a)*rr,.05,Math.sin(a)*rr],.035,i%2?C:W);}}
 else if(acc==='halo'){const rr=hr*1.15;for(let i=0;i<16;i++){const a=i/16*TAU;g.sph([Math.cos(a)*rr,hy+hr*1.35,Math.sin(a)*rr],.05,[1,.92,.4]);}}
 else if(acc==='glowcrown'){const r=hr*1.05,gc=[.3,1,.9];for(let i=0;i<8;i++){const a=i/8*TAU;g.box(Math.cos(a)*r,hy+hr*1.0,Math.sin(a)*r,.08,.24,.08,gc);g.sph([Math.cos(a)*r,hy+hr*1.18,Math.sin(a)*r],.05,[1,1,.6]);}g.cyl([0,hy+hr*.82,0],'y',r,.14,gc);}
 else if(acc==='wings'){const wc=[.75,.85,1];for(const sx of[-1,1]){for(let i=0;i<4;i++){const len=.5-i*.08,yy=1.35-i*.18;g.tri([sx*.35,yy,-.1],[sx*(.35+len*2),yy+.15,-.1],[sx*(.35+len*1.6),yy-.25,-.1],wc);}}}
 else if(acc==='cape'){const cc=[.7,.1,.15];g.box(0,1.1,-.26,.56,.9,.06,cc);g.tri([-.28,.65,-.26],[.28,.65,-.26],[0,.3,-.22],cc);g.box(0,1.5,-.2,.6,.12,.14,[.9,.78,.3]);}
 // ---- v9 accessories (positions follow the head, and head.bz / head.ny for characters with a different build)
 else if(acc==='tophat'){g.cyl([0,hy+hr*.95,0],'y',hr*1.35,.05,[.08,.08,.1],18);g.cyl([0,hy+hr*1.55,0],'y',hr*.85,hr*1.2,[.08,.08,.1],16);g.cyl([0,hy+hr*1.15,0],'y',hr*.87,hr*.22,[.7,.1,.15],16)}
 else if(acc==='partyhat'){g.cone(0,hy+hr*1.9,0,hr*.62,hr*1.7,[.95,.35,.8],10);for(let k=0;k<4;k++)g.sph([Math.cos(k*1.6)*hr*.3,hy+hr*(1.2+k*.28),Math.sin(k*1.6)*hr*.3],.035,k%2?[.3,.9,1]:[1,.9,.2]);g.sph([0,hy+hr*2.8,0],.07,[1,.9,.2])}
 else if(acc==='bowtie'){const y=head.ny||hy-hr*1.15,z=(head.bz||.25)+.02;g.tri([0,y,z],[-.17,y+.09,z],[-.17,y-.09,z],[.85,.1,.15]);g.tri([0,y,z],[.17,y+.09,z],[.17,y-.09,z],[.85,.1,.15]);g.sph([0,y,z+.01],.045,[.6,.05,.1])}
 else if(acc==='scarf'){const y=head.ny||hy-hr*1.15,r=hr*1.05;for(let k=0;k<14;k++){const a=k/14*TAU;g.sph([Math.cos(a)*r,y,Math.sin(a)*r*.9],.1,k%2?[.9,.2,.2]:[.95,.95,.95])}g.box(.2,y-.28,(head.bz||.25)+.02,.16,.55,.05,[.9,.2,.2]);for(let k=0;k<3;k++)g.box(.2,y-.1-k*.18,(head.bz||.25)+.05,.16,.06,.02,[.95,.95,.95])}
 else if(acc==='backpack'){const z=-(head.bz||.25)-.12,y=hy-hr*2.1;g.box(0,y,z,.46,.62,.26,[.2,.45,.8]);g.box(0,y-.14,z-.1,.34,.26,.1,[.15,.35,.65]);for(const sx of[-1,1]){g.box(sx*.17,y+.05,(head.bz||.25)-.0,.06,.6,.05,[.12,.28,.55])}g.box(0,y+.3,z,.2,.06,.1,[.9,.8,.2])}
 else if(acc==='jetpack'){const z=-(head.bz||.25)-.14,y=hy-hr*2.0;for(const sx of[-1,1]){g.cyl([sx*.14,y,z],'y',.1,.6,[.7,.72,.78],10);g.cone(sx*.14,y+.34,z,.1,.14,[.85,.2,.2],8);g.cone(sx*.14,y-.45,z,.09,.3,[1,.7,.1],8);g.cone(sx*.14,y-.58,z,.05,.26,[1,.95,.5],6)}g.box(0,y,z,.2,.12,.08,[.4,.42,.48])}
 else if(acc==='antlers'){for(const sx of[-1,1]){g.seg([sx*hr*.45,hy+hr*.9,0],[sx*hr*.9,hy+hr*2.0,0],.07,[.55,.38,.2],.05);g.seg([sx*hr*.7,hy+hr*1.45,0],[sx*hr*1.4,hy+hr*1.9,0],.05,[.55,.38,.2],.03);g.seg([sx*hr*.85,hy+hr*1.75,0],[sx*hr*.55,hy+hr*2.5,0],.05,[.55,.38,.2],.03);g.seg([sx*hr*.9,hy+hr*2.0,0],[sx*hr*1.25,hy+hr*2.55,0],.05,[.55,.38,.2],.03)}}
 else if(acc==='flower'){const x=hr*.75,y=hy+hr*.85;for(let k=0;k<6;k++){const a=k/6*TAU;g.sph([x+Math.cos(a)*.1,y+Math.sin(a)*.1,hr*.55],.075,[1,.4,.7])}g.sph([x,y,hr*.62],.07,[1,.85,.2]);g.seg([x,y,hr*.5],[x-.04,y-.12,hr*.4],.025,[.2,.6,.25],.02)}
 else if(acc==='bandana'){const y=hy+hr*.55,r=hr*1.04;for(let k=0;k<16;k++){const a=k/16*TAU;g.box(Math.cos(a)*r,y,Math.sin(a)*r,.11,.2,.11,[.85,.12,.18])}g.box(0,hy+hr*.95,0,hr*1.9,.04,hr*1.9,[.85,.12,.18]);g.tri([-.05,y-.1,-hr*1.1],[.12,y-.1,-hr*1.1],[.03,y-.4,-hr*1.2],[.85,.12,.18]);for(let k=0;k<5;k++)g.sph([Math.cos(k*1.3)*r*.99,y,Math.sin(k*1.3)*r*.99],.03,[1,1,1])}
 else if(acc==='shades'){const z=hr*.98,y=hy+hr*.08;g.box(-hr*.46,y,z,hr*.62,hr*.4,.05,[.04,.04,.06]);g.box(hr*.46,y,z,hr*.62,hr*.4,.05,[.04,.04,.06]);g.box(0,y+hr*.1,z,hr*.5,.05,.05,[.04,.04,.06]);g.box(-hr*.46,y+hr*.1,z+.03,hr*.32,.025,.01,[.4,.7,1]);g.box(hr*.46,y+hr*.1,z+.03,hr*.32,.025,.01,[.4,.7,1]);for(const sx of[-1,1])g.box(sx*hr*.98,y,0,.04,.04,hr*1.9,[.04,.04,.06])}

}

// animate the right arm: during the wave beat it raises up and sways side to side
function armPose(sh,hand,anim){if(!anim||!anim.wave)return{sh:sh,hand:hand};
 const w=anim.wave; // 0..1 ramp in/out
 const upy=hand[1]+(sh[1]-hand[1]+.55)*w, upx=hand[0]+.2*w, upz=hand[2]+.15*w;
 const wav=Math.sin((anim.t||0)*11)*.22*w;
 return{sh:sh,hand:[upx+wav,upy,upz]};}
function buildAvatar(cfg){
 cfg=cfg||{};const g=new GB();
 const type=BUILDERS[cfg.type]?cfg.type:'human';
 const out=OUTFITS[cfg.outfit]||OUTFITS.blue;
 const head=BUILDERS[type](g,cfg.skin||'light',out,cfg.anim||null);
 if(cfg.skin==='white'||cfg.skin==='whiteface'){for(let i=6;i+2<g.a.length;i+=9){g.a[i]=1;g.a[i+1]=1;g.a[i+2]=1}}
 if(cfg.skin==='whiteface'&&head&&head.headR&&String(BUILDERS[type]).indexOf('SKINS[skin]')>=0){const r=head.headR,k=r/.26,bk=[.02,.02,.03];
  for(const sx of[-1,1])g.sph([sx*.095*k,head.headY+.03*k,r*.94],.052*k,bk,1);
  g.box(0,head.headY-.095*k,r*.95,.18*k,.05*k,.045*k,bk)}
 if(cfg.accessory&&cfg.accessory!=='none')accessory(g,cfg.accessory,head);
 return g;
}

// ---- the galaxy painter: one small extra shader for the Galaxy character only.
// It wraps the galaxy photo around the whole body (three flat projections, blended by which way each surface faces, so it meets round every corner),
// lets the stars drift and twinkle, lights the edges, and lays the GX20 photo on the chest and the back. Accessories keep their normal look.
// Both photos are inlined (nothing is downloaded), and they are Ryder's own: the blue starfield and the GX20 logo.
const GAL_IMG='data:image/jpeg;base64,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';
const GX_IMG='data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCACAAQADASIAAhEBAxEB/8QAHQAAAQQDAQEAAAAAAAAAAAAAAwIFBwgBBAYJAP/EAFIQAAECBAMFAgkFCgsIAwAAAAECAwAEBREGByEIEjFBURNhFCIycYGRocHRCRVCUrEWIyQzYnKCkqLhJUNTVGRzdIOEk9IXGDU2Y2WUo8Lw8f/EABsBAAIDAQEBAAAAAAAAAAAAAAEEAAMFAgYH/8QAOhEAAQMCAwQIAwcDBQAAAAAAAQACAwQREiExBUFRYRNxgZGxwdHwIjKhFEJSYoKy4SRy0iMzNEOS/9oADAMBAAIRAxEAPwCgQ9sKB5AnSBpMLBJ531hsJZGSq37oIDp0MCSQBeFg3OntjpcIqTrblBRrpxgSB6fPCxxgoI1+A9sKHGAjjrBEkiCgiBRB698KBJgd7kXhQXaIoiI8XzQsWI4DzQLe5woHxRxt1gqIhPO0Y3u6E71+OsYKrmIgl30jIPngV7d0ZB0110iIolxz4d0fFXSEFfKE72ndEUSydTGOnWMX114Rg6xFFlR89oQdDwj7etcQkm94CiSTwhCjblePiqxhBOvGIivr3NuUIUvjHyjx1GkDJ1JMBGy+JsPNAyq5hSjca2vA1aaDjARWFGEE3EZOlx9sIURceaAulhQBgfMxkqJ4iEE98BFLRe46QVKieV+UDSOAgiBe1tIIQKIm5+yCpSYw0i/I27o3WZfePUmLWsLlQXWQEi/D1dYIE2F43W5BSuA9EbApqjwB9UXiBxVJna3VNoBvb7Yzuk+aHP5tUOKfZA1ShQeBvBMBCAmadFppFv3QtKb8tIL4OSbWOsHRLqB8lYPeg6eyORESujKFrpbPS0fbpB4a9I3m5YqOiVfqmCrpqrXKVDv3TFnQlV9OOKaiD0hIVa/ONt5goNuBjTWkgnWxihzMKua8FKF7a6c4+N+UJRr3xsNt7xt1gBpK6LrJG6VdY+3Cka6Q4tSKiLhJNuiTBfACoeSf1T8IvEJS5nF9U0KF/NCeXOHF6UUi90qH6J+EaLrZSdQRrz0ipzC1WskDtEFRv74QVWtzjKrlXC0JIB1IvFSuSeMDWbQtRI7oGTc9I5RCQRp7owfJ74zaw74TeAukNUJtBCLXhHLQcOQiKBDWL3vA1X6wVUDvpwjldIS9Od4QrncwRVuUIULxEURIta8HbTf1xrNG+oh6w7SjWKzT5DtC14U+hntLXKd4gXtF8TC8gBLyyCNpe7QLusjsma9nXjaUoFGlnClax4TNBN0MI5k99uAj0ClfkrcMIbQVYonQrdF075Njzifdm7JHDmR+AZGQpLKVzrzIdmJwp8dZKb8YhbHO09mlgmtTDe/SZqkKeUmXmfANUgHyF+Noe/nDmMtd0cNrjUnf1e81hiF1S3p6lzmg6NaSLDi4g5k9w04kpl/kvcKNWviWdV6TD1KfJqYJZSA5WZ1w/nxzEjtpY3WR2hpCutpS3/yh9l9sPFjg1RSr/wBm/fDjHVo+UtHYPRKPpaI/MZD+t3+S2Zz5NPBTySG63OtH86GZ35LvCLqiTiWoJ8yjDwNrfFaybfNY/wAN++M/71uLVfSpv/jfvjmR9YR8ZB7B6LqOjor/AAmQfrd/koQ2hPk81Za4GcruEahNVl+VVvvy7huoo/J6K6Ry+Rm01MzFMbpU7h2j4lxBT0HekKiwG11NhI17NwC6ZhAHk8FW7oss5tNYnn2ltTCqc404kpWgywsoHiDrFOdoHKxaqk5jzCo8BqLLgmZmWk/FsoG4eaA4EcxzEW0sjnXa4Z8Blccrbx755+0aJgwkm7Qbtc74sLuDr3ux2hvoewi92TWcOQmcKWpZuk0/D1cVoaVWGksr3uiF+SrXkDfuia6jlBgl2VcYOG5BAdQU7yWhcAjiI8hadX5PNqnOVqVaaYxLKoC6rJNDdD44eFMga6/SA4HXnFsdkHaJncOzzGEsU1J6aocwQmSm5pwrMm4eCd469mrv4RZLQTFvS08hI1tc/T0XNPU7Pv0NXTMa4ZH4RkeeWh3Ebs1Xva22XJ3JbFcxPyDCncMziytlxI0YJPk/mnl04RWmalSk2trfhHu1mRgmmZj4UnaFVWW3mX2ylKli4SSPsMeRGfWRdUybxk/S5pta5FaiZWYUOKfqE9R7R5oXjAq2YgPiGo81otkdQSinkddp+U8fynmPqM9QVC7TN1Dp1ju8rsrazmpiqToNFl1OTL6hvuhN0sovqo+4c41cLYJqGL67KUimS5mJ2ZUEoSBoPyj3CPWHZU2cqfkVhJlb7aXsQTSQ5MTCk+MCR7O4chEdG2mZ0knYOJ96ruSpkqJBTU/zHU7mjiefAbzyBT9klsu4PywwPI0WbpMtUptI33piZSFKLh43POHPMeXycymphnsUy1FpSLXQytAU+7+Y2PGV6BHIbUW0UnKSgrpVFdS7iycb+9niJJB/jFD631R6Y873HHsVT8/iLFlXmVU2U++T9Vm3C46ong23fi4rgAOHHlFlNR1NSOmkeWtPZl5BIVU2zKJpibC17hqSASTzNrucT9VYvHW1XhF+QnqnQcDU+i4Rk1Fr50qMulc3Pu20Zl2uCSeJUdUiKJ5hY4nsxsUTNZnw20t3xWpdhIS2w2OCEgdOvM6w5Y0xDV81KmHKdSplqh08dhIyEo2paJVH5Vhq4riSfdDSxgWvi16LUN3r4Mv4R3M0vHRxAlvHM3KFDHBTSGpnwtkItYYRhHDLfxPYMteZUwb8ISWSQYkGTyqxHOAbtEn7HrLq+EbMxk1ieXRvKoU/Yj+bq+ELjZ0pFw1a52vSA2Mre8KMVMm4Fr2gKmyOUdzOZdV9lRT8yVC/9mX8I5OclVSy1IWlSFpJSUqFiCOII6wpJTOj+YJ+Grjm/wBtwPUU3lIuIx2fPUQXszx4CHKlUCfrBc8CkZmd7O2+WGVL3L8L2GkLtiLjYJh8zYxicbBM5QT3eiElg24R2jOW2I31gJodRJP9FX8Id28l8UqZ3/mGoH/Dq+EOsoJXi4aVnP2rSRmzpW94UYLYI5WjXWi2kSDPZZYjlbhVBqN/7Kv4Ry9Yw/O0h1Lc9Jvybik74RMNlBI6gHlFElK+P5gmoa6GY2jeD1EJgI0PdCFHkOUbDre7e+karhsDp6YRcLLSa66WydRbWOyy8Rv4woRPKdaP7QjjGTciJCyplu3xpRBa/wCFtG36QjV2ezHMwcwsbab8FNIeR8F7h0id7OmSCAeMugf+uKc4/qoXQMRp0KkpeUN4X1BNjFpWah2C5Fm9vvaAB/dxSXG1WtJYmbKv5yP2lRxTMtVD+4eK5qXY9nuA/Af2ql0rn3jpm27WU3118Hb6+aN5vaFx+jhWx/4zf+mIzbTvJ0I56nzxaHZ/2ccvs5cPMzUziqboNQv2TzL4CkB0cRflfS14chqaqXFaUiwvmSlKmkoYMOKAHEbZNGuvJReraIzAIsa3w/ozf+mBq2gMwHONcV/kI+EXLR8mNhxVj92M0QeFm4On5MjDKU2OL50q/qxaOjVTH/v+p9FUKWmGlIf/AC31VKf9u+Pif+OL9DKfhBU5648WN1VdWR07JNvsi5x+TLw8Dpi6aP8AdRCG1LsqUnZ6w7SJ+Sq8xVJiffLYCwAlCQNdOvCCJZzcsmuRnqdynRUgIbJTWBNs2ttn2qCaHiepUPELNcknwxUm3S8lxCQlJJ8oFPDdPMcIshQsQ0/FtIRiGkNJlVJUE1GnJNzKOn6Sf+mriDy4RVlC7x0+CMWzuDa21UJIhenZvy6/xcw0eKFd32Q9sytMD7Pzafd0jtnZgqWdJDk8DLmOB8uB5XXrPsx51pxbSJfDNXmf4Tl0bsnMOq1eQP4snqOUcvtpsU+ot4ap1TlkuyM4iYbmFhP3xspKdxaT1Tr6LxVbD2LGZZiSrtDmnEyLyroO9ZyVcHFtXQjkecTJX8yV59TGBaNN2VWmpsy0wtI0fbUUntPPupN49FJspkdW2th+Q3LhwyOfUfoV4aLakj6R2z6gHECMJ3ixGR4Fu48PrKOyPs3U/LilpxFUkJnKnNjflnVosez+iu3IW4DzxMub+a8plbhtyYUpD1YdQfBZdRvY/XV3D2wDG+YlJywoSHXlIU8hsNSkqDqoJG6FHu0ij+YeP6pmZiGZemHwCbuOOuqs2y2OJPQARk0Ozn7Un+1VAtENBx5DlxKdrtsDZkRoKJ15Tm9/DmfzfhH3R2X5HElRmsb12pVar1Ds2gTMz9RmDcNp5nz8gmK+ZnZhHGM2zJ05pcjhyRJEnJk6rPN5zqtXsEPOa2YaMRbtFo6lNUCVXvFR0VOuj+NX3fVHKIteXY//AHWDtasaSYotPeXUtrYWzHANqagZ/dB3cz+Y/TTW6ur8nTWmKIMXTT7bL6UPIKkTABRa2twfti66do3LIK3DLkKTooIkUqSD3G+o748f8CZzVXLWm1SQp8rLzDFQWlb3bKUCbcB4p4Q+N7UtcQdaBSz08dz4xglsMwaXSWIFt/ot9sc0D5LQB2J17/DwHE33L1zlto3LQWsS2O+RA98EmNpbLRI1dKvNJD4x5Jt7U1aWLKoFL9Djvxj5zacq6h/y9S/8x34xcKSkIv0h+volzJWX/wCOO5nqvVKY2oMru2DIl5h95w7qEtUwKKieQ1irW2Pshs1qUdzEwPKqZLrYmJ2mlO6SCL3tyV/+d8MuyRjFrH9LrdfnqZLSlQk3PB2exKlBAI1UN7gT1i22MK0DlhVGiqx+aVercih0bYZmxMN2ute/PhwIV9ukp31GEMey9rAbtQbZEG3mLFeS+UuVNbzkxnK4eoTG+84QXnVDRhF7FRHXuj1MwPhXLjY2wDTpGek35xyduZqdZlRMEuC1ys30Fzx+yKS/JwVDss/qokK0Mm76dTF2c/pxL7uH0KSlxtxLyFoULhQunQiKCLFsY+9r3kW+iawiVz5Zc8Fg0HTMA3I3nOw4DTVdTTtqjKd+24h1v8+nAe+HZW05lclu4fFugkh8Y8rsyc5X8A47q1Fk6DIuy8o7ZCnnHAog68Ae+OcO1DU7W+5mlkf1zvxh91JSMcWvkNxzPostk9VM0SRwDCcxkzTvXqzUNrDKeVBLnbrHMppoPvjgM6cn8HbZWAlVPD0u/SqrJEpk5qYlewUs20G70PtilGQOZozRzDl6XU6DIy8u20Zglpbit4g6Agm1o9EMnaoGaDUSk2BnALDuhWojbStEkJJvx04WsnqYCsLoZ2BhHAAEG1wQRf3kcl425iYIquXmKJ6g1mWMtUJRRStPJQvoodxjj3rg2A0izO3ckr2ha8+oeW2gxWSYUAVXhSsiEbyAtSgmM0LXO19hLYVZYiUMk3Ut4+oil6IE0j7YillXjCO5y7n/AALElMcvbdmEG/phvZTg2oYTxCX2tGZKWVg3tPgvYSbriRXpMJUN27Y/YikWM6vvuYlG9cdrND9tUWFGLQ7UZR3fuB2Z/wDXFSMQVPwmaroB/GPTJ9ajF7I/6wW/EPFLgn7CWn8PkqrtCzXr+2OyyhzBfwPikNuOEUyeIbeTfRKvoq93pjlG5clNtLAnnCHpI2vYRlwudFIHgafUbwteZrJoyx3s7j2FX0oO03izBEh4BTX5WdlRqgVBkPdn3JJ4Dugx2y8yZyYSxKS1GW6s2ShFOBKjFEFYsxA0lKE1eaSlIAACxoBEl7P+KqnMYtmFT087NJbYukOEHdJNiRGj0dLK4hl75nMDcL8fJI46mNoL7Wy0J35cF6TZJZlYnxTQqu9it6QXPMOtBtEjLhpLQUm5BI8o98V++UbqnheEMI63HhLnujsMmMTJRQMR3VZRmZcjXluxDe3FWvnTDeFWybhL7vuhSnbaR/8Aa7wVtR8TI7/ib4qpjSisiHanSzsy820w2XXXFBKEJFyo9Ia2GyD4ov3DWLebLOSbMiljFmI5cKWR+BSbg4/lEdPt4Q5RxYyXOyaNffEpWumMbcLBdx0HryG9SxsvbP8AKYWw4KliaWROTdRSlYkHxvNAclKT9nriwlansK5Q0AVpyj02VniCJJpmXShxarcb8QOpjnJ3GVNwTRV16tuAtaiXlgbKmVjkB9UczFWMyc4ZzMGtTVRqcwGJNlO8o38RhscEj3DnHrKWlfWuDpDaMbr/AE9T7HzXaFSYMUNOLvObnW3+u5o9mdsGYea2hxV6pWK7ON1Fh4jwWXSmxatxRfkL2tDHmzs4ysxl/UJHDs7NpnAe2e7dVy+E6hJty7ojfKPMZzDbSKjTJwKb8I7eXfQfKTYaEesERaiWxpIY7oArtMIZdasJ2VSdWV/WA+qesX1ss8EhwH/T0tuA4ZbjuKooaSAMayRtnnMO331zvvB1B1XlFXaXMUycelphtTLzSilaFcQY5yYNjx0i6m09k4ziWUfxNQWEonGE703LNjyh9YDp9kUvnGy2pQUCLHgeUeRrowLPZm0+7HmF9K2dMXDBJk4a+o5H+ECnUebr1Sl5CRl1TU0+oIbabFyTF78jdjDDFGwt22PJNFTrEyA4WyrdRLJ6X5REexEmRYxBiKemJZl6Zl2QWHlpups87RLmf+Pqj85y1Al5otUx2VRNOpbJCnVk8FHjYdIVY0xBrY/mcL34C9rD17E1JadzjL8jTa3HLU+Q7TutJ7OyplIdG8OSaz1Eyj4wVWyXlYE3OGZVKeomEfGKQN53UWRfcZWqdKm1lCt0K4j9KHSX2iqE0m38I+o/6ofayo0Mo72rNeyn1bF9HK7dFylwfllITqaGyKdKzBCnW0PBQJ6gDnDZmtmlScP5dVeYqE4iRlvAVSjIWq6lq3bAAc4qCztRUOTULtVBaRytx9sQdmhmdWMzq8qbnHFtyLZtLye94jaeWnWKHt6J4nlfiItYXG7q0HsJmNvSxGniZhBvckHfrrqSp7+TwnOyzxnl3ACpB1V/WYulnJVA+5hhd73eeT7UxQ3YVnvAM5ZhV7XpzvHzGLfZoV4LZwud4aTb2vddMc07OkfCTwP7nIVJMTZrcR+0KiO05LlrOrEoAA++oP7AiKAPG1iVNoya8PzgxC8CClTibH9ERGKZdRUCBpFVcwipeOZVmyT/AEEOLXCPBT5scsBOZ8w5zRT3D7Y9C8o6kEYWmlFXlT6h7I87Nk6d8AzEmyrQKpzifbF2cucQhvCriAbHw9R9kackIfRs7fFZbZXR18p6v2qqe35KpZzsnnE/TZbPsiqE0BvHlFntuOsirZwTigQQhhofsiKvzKrkxnbVGGS3IeAWjsLEaRpfrn4lDaOtofKDPCVqkk4pQSlLySSeQvHPJXYixgnam1wYyaeUxPDxuW/NGJGlp3r0MlcUMzMtJzEtMIeYcQkocQq4NkWMNWVmRy8SuTNXxM061Tn3HDLSaVBK3gVHx1dE9Bzip+VGa72EH1U+oLXMUh82I3tWjyUnzRPkjikVBSSziJO4rVN5spNvNfSPQsifUO6Wnvn3g+9DvWE+RtO3o5v4KntrZfwEoWThgkdy4KrZUwIoXOFXP1oi+kNVSd3dzFQb6D50UPfHXowTiRUoHhjBBQRe3zyf9UagpKy2bnLzk+16CF1nuYO1PDmyvl2jy8LqB71wA7N2Aqch9VPpblKnFIKUTLTuqDyNuY7o4qqSVWklEPYpSq3/AHQq98c1PVN1q4cxC2rzzxPviiWjrGg3Lu4p+n2jRy2LC09qeKPJ1XLqerNPqQF1qbW1MNm7T6BwUk+7lETbT2IGanTKDKl9Jm23FuKZv4yUm1iRB8a5nS2EZFSzPCqTq7iXYS8VpSfrGIdwg21iXFC63imoFMkFF1f0nHbfQQmEGU7muLSPiIOXAbyfIanx2DKJGh/3QR2ngPNSps+ZVtVebRiGvsq+bGFfeGFaF9fwi0lVx1TsJ09dTqqwzLNJCWZNogOPn6LbaeQ6nlFWcSZ51iYlW5PC1Kao0k0ns23nVpW8E9yfJT57XiPPnStVCo+E1CYdm31+Kp6Yf3jY+fgI0IKeQua1zCGjQW15nmf4SNQWuDiHDEd/DqUzYyzVquYVbcmp6YShCUkIaBszKsjkOgHXnEO42xyK2pMjT1LTSWlbwv5Uwv8AlFe4Qz4pxSl9pVMp7l5e/wCEPg/j1DkPyR7Y5ttw2GusWbQ2pgb9niPWR4Dlx4nlqvRbJZiEz29Q8zz4cOtd5gHMR3Cs4qXmHFGlvq8cfySvrj3iJ+wZnBUMG1VqeknkqTay2ibtzDZ4pPUEeqKhvObwMdHhPFipVCadOPEMX+8OKP4s/VPcfZC9DtLGOgk7CfA8uHDq0vrdlscelaOseY58V6G0/HFPxNT0Vakr7SUduFyyiFLYV9JtxPEjv5iKu7RGV7UpMOYjoLFqe6r8Il06llfwiLzW65Tql4XTpt+SeRYJcl39wkd9uI7jEjYXzwq3ZmXxRTGqrKLT2bj0utLbqkn6yfJV6BeLH08gLgGEtOotpzHMfwpGWgNcXAOG/wB8UDZdriaVVa832qUreY8RsmxWe6JLxdLTmOswWJeno7RSZJsOOL0baHVRit2N2WMOYiFXwvOnwJau0RpuuMn6qhE0ZbZxzNWp6QipMU6dRbt23UoAWeSt4jWFehcHtY35mjvF7gjzGo77MPkaGFzvlJ7srEHyKdJTYz8LfcdmMSMNl1ZcISL2J5Q+t7E9HDV3MYbq+gavHRUnHuIJpQTL4ipYv9fsfeI6xqdxo/K9q3iKilA18pi/qtGm2CfUxDuK8xVV1NGbGoLf1D0UN1DYql1A+D4obc6bybRw+Mtl5GCaeqana+yreuGWUardPcPfE7VjGWJaYVF7EdL8yVM+4RFON64utzS56brErOPhG5uB5PijokDQRw6mldIMcQt1FaFPVxmM4JiT1g+S4DZYmTSc1Hnr2Ak3U+wxY/F9bfrkzh+Tk0LmJntXShpGpJJTrFFZXEM9h+rpn6bMKl5htwqCknjrwPdFlMvs9W6pJompebl6ZVkJ3H0vbovfiUk8L8xGTTOxFvRZubfLtJuOOua3KlnwkyaG2fYuyxFsmqxdXpmqzdfalXZkgrZR4wQbcLwRnYiowZuvGBS5bQBqHilZpVub3ewxBSwo8l9l7xHYtYpxm5KdoK9QSki9yqXv9kbPRVEhL3RC5/KV5SepggAjE5aBp8Q9FwOGNmN3L6pPVOnVtqpP9ipoMnxSocdO+OiwbiBcpTJuWdC2nkTZCm1iyknpaNCtZqVum7yZjEFIKue4Wj9giIs0c+fmeRWqVnJeers0mwcYSN1ocN4kcVQvUNmwYJG4WjkQAtWjMTzjY7E48wb+C4DaarBn81arvK3glKBx7hEMvqve3OD1CqzFTmXJmaeU/MOqKluKNyY0Vr3jHl62oE8heNF6qkg6FgZwSUnXuhYOkCCr8YyFC8ZgyWkRdGBBMHZfU0bhR9cagPfaCAkCL2SluiodGDqnmXrL7RBDih+kYcPunm923buW6b5jmUuH90L7Ykd8OtrZW6OSbqONxzCena2+9xcUf0jGo7OrVrvG/njQ7Uk3t6jH2+VaCK3Vb36ldtpmN0CIt0rvc3Mab6Lm+pgxNucfHxgPbCrpC5NNYAtNLaj19cLS2Tx+2D7vA8oWlA1jnEV1hCWwSmNnftaNYaHzcoUFxMSgajFd+MAeG8DC94QhSr3EDFZTCtJ1onkTaBhpV/3mN3dHWMlMTGjhCzKndGpt6Y3W3im2saAOl+ULDhHEG8dtkLVW6MFOzNQW1wUR6Y2vujmUpsHlgfnmGHt7cr98JLpMOtrJGjIpR1LG7UJymqo8/wCUtR86jDctxRPP1wntCfPCCCrWKH1Dn6lWsga3QIi3LpteNQgoXvA6wW1o+UkdTeKMZBumMGS2ZWfW1YhRB88bprswBYOK/WMMxunhGN490Ntq3tFgUs6mY43IW2/OuPA7yifOTGio63vCirvhHOwhd8zn6q5kQboF8VHhCVK9MYJsLxgnj74XJTIFljejIMCBjKTAXSOFFPOFh20Avp1jIOkRCyOF8OkKDltD7IBvRkqMFc2Ry5zvaPt/vgKVWhVxbrEUsi7w56RnfMCSonujJNu6ApZFKtCLiPivhc2gW9Cr3gqWS9+/nMZCt3hCAR6YTvaAQFLIu/bnGN64gYJ7rR8SYiiXv62jG96oTfvjA4aREUTeN+Mfb3frA76aRj03gKIu/e9tbRnf4QK9hHxPogoIm/bnxhIWbwgKsYwpVv3REbIhcFuMILljpCL2jF4iNksq539UJ3oGVRgmIpZL3+OsYvCOAjClW7oiKUVWhJIJvGL994SDYQCVNF//2Q==';
function galaxyPainter(R){
 const gl=R.gl;let prog=null,ok=false;const U={},tex=[null,null];
 try{
  const sh=(t,s)=>{const o=gl.createShader(t);gl.shaderSource(o,s);gl.compileShader(o);if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(o));return o};
  prog=gl.createProgram();
  gl.attachShader(prog,sh(gl.VERTEX_SHADER,`attribute vec3 p,n,c;uniform mat4 V,M;varying vec3 vc,vn,vw,vo,vq;
void main(){vec4 w=M*vec4(p,1.);vw=w.xyz;vo=p;vq=n;vn=mat3(M[0].xyz,M[1].xyz,M[2].xyz)*n;vc=c;gl_Position=V*w;}`));
  gl.attachShader(prog,sh(gl.FRAGMENT_SHADER,`precision mediump float;uniform sampler2D tg,tl;uniform vec3 eye,sun,body,ph;uniform float amb;varying vec3 vc,vn,vw,vo,vq;
void main(){vec3 N=normalize(vn),E=normalize(eye-vw);if(dot(N,E)<0.)N=-N;
float d=max(dot(N,sun),0.),hemi=.7+.3*N.y;
vec3 lit=vc*(amb*hemi+d*(1.-amb));
float isb=1.-step(.03,distance(vc,body));
vec3 q=normalize(vq),w=abs(q);w=w*w*w*w;w/=(w.x+w.y+w.z);
vec3 g=texture2D(tg,vo.zy*.62+ph.yz).rgb*w.x+texture2D(tg,vo.xz*.62+ph.yz).rgb*w.y+texture2D(tg,vo.xy*.62+ph.yz).rgb*w.z;
float l=max(g.r,max(g.g,g.b)),tw=.75+.5*sin(ph.x+vo.x*37.+vo.y*29.+vo.z*31.);
g=g*(.85+.45*d)+g*smoothstep(.5,.95,l)*tw*1.5;
g+=vec3(.15,.55,1.)*pow(1.-max(dot(N,E),0.),2.8)*.45;
vec2 uv=vec2((vo.x+.21)/.42,(1.39-vo.y)/.21);if(vo.z<0.)uv.x=1.-uv.x;
float k=step(0.,uv.x)*step(uv.x,1.)*step(0.,uv.y)*step(uv.y,1.)*step(.6,abs(q.z))*step(.15,abs(vo.z))*step(abs(vo.x),.24);
vec3 L=texture2D(tl,uv).rgb;
g=mix(g,L*1.25,k*smoothstep(.2,.5,max(L.r,max(L.g,L.b))));
gl_FragColor=vec4(mix(lit,g,isb),1.);}`));
  gl.bindAttribLocation(prog,0,'p');gl.bindAttribLocation(prog,1,'n');gl.bindAttribLocation(prog,2,'c');
  gl.linkProgram(prog);if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(prog));
  for(const k of['V','M','eye','sun','body','ph','amb','tg','tl'])U[k]=gl.getUniformLocation(prog,k);
  const params=(wrap)=>{gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,wrap);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,wrap)};
  // each photo starts as one plain pixel (deep blue / nothing) and is swapped in as soon as it has decoded
  const load=(i,src,wrap,px)=>{const t=tex[i]=gl.createTexture();gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(px));params(gl.CLAMP_TO_EDGE);
   const im=new Image();im.onload=()=>{try{gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,im);params(wrap)}catch(e){}};im.src=src};
  load(0,GAL_IMG,gl.REPEAT,[8,52,104,255]);load(1,GX_IMG,gl.CLAMP_TO_EDGE,[0,0,0,255]);
  ok=true;
 }catch(e){ok=false}
 return{
  // draws mesh m in place of R.draw(); returns false if the painter could not start, so the caller can fall back to the plain look
  draw(m,M,o){if(!ok||!m||!m.n)return false;const was=gl.getParameter(gl.CURRENT_PROGRAM);
   gl.useProgram(prog);gl.bindBuffer(gl.ARRAY_BUFFER,m.b);for(let i=0;i<3;i++){gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,3,gl.FLOAT,false,36,i*12)}
   gl.uniformMatrix4fv(U.V,false,o.V);gl.uniformMatrix4fv(U.M,false,M);gl.uniform3fv(U.eye,o.eye);gl.uniform3fv(U.sun,o.sun);gl.uniform3fv(U.body,GALAXY_BODY);gl.uniform1f(U.amb,o.amb);
   gl.uniform3f(U.ph,(o.t*2.6)%TAU,(o.t*.011)%1,(o.t*.004)%1); // twinkle phase, and a slow drift so the stars move through the body
   gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,tex[1]);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,tex[0]);gl.uniform1i(U.tg,0);gl.uniform1i(U.tl,1);
   gl.drawArrays(gl.TRIANGLES,0,m.n);gl.useProgram(was);return true}};
}

// ---- the spinning turntable (blue platform) ----
function platKey(){try{return localStorage.getItem('arcade.platform.v1')||''}catch(e){return''}}
function platCols(hex){var m=/^#([0-9a-f]{6})$/i.exec(hex||'');if(!m)return[[.15,.45,.95],[.3,.65,1],[.5,.8,1]];var n=parseInt(m[1],16),c=[(n>>16&255)/255,(n>>8&255)/255,(n&255)/255],mx=function(k){return c.map(function(v){return v+(1-v)*k})};return[c,mx(.28),mx(.55)]}
function Turntable(canvas,cfg){
 const R=glInit(canvas);if(!R)return{set(){},stop(){}};
 let avatarMesh=null,plat=null,cur=JSON.stringify(cfg||{}),spin=0,raf=0,cfgNow=cfg||{type:'human',outfit:'blue',skin:'light',accessory:'none'};
 let platCur=platKey();
 function buildPlat(){const C=platCols(platCur),pg=new GB();pg.cyl([0,-.08,0],'y',1.05,.16,C[0]);pg.cyl([0,-.02,0],'y',1.12,.06,C[1]);
   for(let i=0;i<16;i++){const a=i/16*TAU;pg.box(Math.cos(a)*1.05,0,Math.sin(a)*1.05,.08,.1,.08,C[2]);}plat=R.mesh(pg.f32())}
 function rebuild(){if(avatarMesh)R.free&&R.free(avatarMesh);avatarMesh=R.mesh(buildAvatar(cfgNow).f32());
  if(!plat)buildPlat();}
 rebuild();
 let tAnim=0,lastWave=0,GP=null; // GP: the galaxy painter, made the first time the Galaxy character is shown
  function frame(){spin+=.009;if(platKey()!==platCur){platCur=platKey();if(plat&&R.free)R.free(plat);plat=null;buildPlat()}tAnim+=1/60;const W=canvas.width,H=canvas.height;
  const V=M4.mul(M4.persp(.8,W/H,.1,50),M4.look([0,1.4,4.4],[0,1.0,0]));
  R.frame({w:W,h:H,V,eye:[0,1.4,4.4],sun:[.4,.9,.5],fog:[.04,.04,.09],fogr:[20,60],amb:.62,lc:[1,.98,.95],sky:{top:[.08,.09,.18],bot:[.16,.1,.26],sunc:[.4,.6,1],sunp:[9,9]}});
  // living idle: breathing bob, gentle sway, and every few seconds a little hop+lean (a Fortnite-ish emote beat)
  const breathe=Math.sin(tAnim*2.2)*.02;             // chest rise/fall
  const sway=Math.sin(tAnim*1.1)*.03;                // slow side lean (radians)
  const cyc=tAnim%5;                                  // a 5s loop
  const hop=cyc<.6?Math.sin(cyc/.6*Math.PI)*.12:0;    // a quick bounce near the start of each loop
  const leanZ=cyc<.6?Math.sin(cyc/.6*Math.PI)*.12:0;  // a cheeky tilt during the bounce
  const bob=breathe+hop;
  // wave beat: for ~1.4s each loop the character raises and waves its arm
  const waveActive=cyc>1.2&&cyc<2.8; let wave=0;
  if(waveActive){const u=(cyc-1.2)/1.6;wave=Math.sin(u*Math.PI);} // ramp up then down
  // rebuild the mesh with the live wave so the arm moves (cheap for low-poly)
  if(wave>0.01||lastWave>0.01){if(avatarMesh)R.free&&R.free(avatarMesh);avatarMesh=R.mesh(buildAvatar(Object.assign({},cfgNow,{anim:{wave:wave,t:tAnim}})).f32());}
  lastWave=wave;
  R.draw(plat,M4.RY(spin*.5));
  const M=M4.chain(M4.RY(spin),M4.T(0,bob,0),M4.RZ(sway+leanZ),M4.RX(Math.sin(tAnim*1.7)*.015));
  if(cfgNow.type==='galaxy'){if(!GP)GP=galaxyPainter(R);if(!GP.draw(avatarMesh,M,{V,eye:[0,1.4,4.4],sun:[.4,.9,.5],amb:.62,t:tAnim}))R.draw(avatarMesh,M)}
  else R.draw(avatarMesh,M);
  if(R.end)R.end();raf=requestAnimationFrame(frame)}
 frame();
 return{set(c){cfgNow=Object.assign(cfgNow,c);const k=JSON.stringify(cfgNow);if(k!==cur){cur=k;rebuild()}},stop(){cancelAnimationFrame(raf)},cfg(){return cfgNow}};
}
// ---- poses: the character's own limbs are bent by moving the vertices near each hip and shoulder, so one body gives every look a run, jump, slide, hang and fall ----
// swing(p,piv,a): rotate the point (y,z) about a pivot; a positive angle swings the lower end forward (+z), the way a leg does when it steps
function poseMesh(a,P){const n=a.length/9,K=.5,HY=.95,SY=1.42,EY=1.2;
 const sm=t=>{t=t<0?0:t>1?1:t;return t*t*(3-2*t)}; // smooth blend so joints bend instead of snapping
 const rot=(o,py,pz,ang)=>{if(!ang)return;const c=Math.cos(ang),sn=Math.sin(ang);
  let dy=a[o+1]-py,dz=a[o+2]-pz;a[o+1]=py+dy*c+dz*sn;a[o+2]=pz+dz*c-dy*sn;
  dy=a[o+4];dz=a[o+5];a[o+4]=dy*c+dz*sn;a[o+5]=dz*c-dy*sn};
 for(let i=0;i<n;i++){const o=i*9,x=a[o],y=a[o+1],z=a[o+2];if(Math.abs(z)>.3)continue;const left=x<0,ax=Math.abs(x);
  const wl=sm((.98-y)/.16); // legs: everything below the hips, fading in towards the belt
  if(wl>0&&ax<.3){const th=left?P.lt:P.rt,kn=left?P.lk:P.rk;
   const wk=sm((K+.07-y)/.14);if(wk>0)rot(o,K,0,-kn*wk); // knee: the shin folds back
   rot(o,HY,0,th*wl)}
  else if(ax>.2&&y>.7&&y<1.62){const wa=sm((ax-.2)/.1),al=left?P.la:P.ra,el=left?P.le:P.re;
   const we=sm((EY+.07-y)/.14);if(we>0&&el)rot(o,EY,0,el*we*wa); // elbow: the forearm folds forward
   rot(o,SY,0,al*wa)} // arms swing about the shoulders
 }
 // lean the whole body about the feet, then stand it on the lowest point so every pose touches the ground the same way
 if(P.lean)for(let i=0;i<n;i++)rot(i*9,0,0,-P.lean);
 let lo=1e9;for(let i=0;i<n;i++)lo=Math.min(lo,a[i*9+1]);for(let i=0;i<n;i++)a[i*9+1]-=lo;return a}
function poseOf(name,f){const T=Math.PI*2,ph=(f||0)/16*T,B={lt:0,lk:0,rt:0,rk:0,la:0,ra:0,le:0,re:0,lean:0};
 const set=o=>Object.assign(B,o);
 // a running leg: the thigh swings, and the knee folds up hard in the middle of the forward swing, then straightens to land
 const fold=p=>.28+1.25*Math.pow(Math.max(0,Math.sin(p+1.0)),1.4);
 switch(name){
  case'run':return set({lt:Math.sin(ph)*.92,lk:fold(ph),rt:Math.sin(ph+Math.PI)*.92,rk:fold(ph+Math.PI),la:-Math.sin(ph)*.85,ra:Math.sin(ph)*.85,le:1.25-Math.sin(ph)*.35,re:1.25+Math.sin(ph)*.35,lean:.17});
  case'air':return set({lt:.95,lk:1.5,rt:-.3,rk:1.0,la:2.3,ra:-1.5,le:.5,re:.9,lean:.06});
  case'slide':return set({lt:1.38,lk:.12,rt:1.28,rk:.3,la:-1.1,ra:-.8,le:.4,re:.5,lean:-.1});
  case'hang':return set({lt:.22,lk:.4,rt:.04,rk:.25,la:3.05,ra:3.0,le:.1,re:.1});
  case'swing':return set({lt:.55,lk:.9,rt:.2,rk:.55,la:2.6,ra:2.9,le:.25,re:.15,lean:.08});
  case'skate':return set({lt:.62,lk:1.0,rt:.5,rk:.85,la:.55,ra:-.45,le:.7,re:.55,lean:.2});
  case'ollie':return set({lt:.95,lk:1.35,rt:.72,rk:1.15,la:1.1,ra:-.65,le:.55,re:.45,lean:.1});
  case'dead':return set({lt:1.0,lk:.25,rt:-.6,rk:.35,la:2.5,ra:-2.0,le:.5,re:.7});
  case'cheer':return set({lt:.1,lk:.35,rt:-.1,rk:.25,la:2.9,ra:2.8,le:.45,re:.35});
  case'slump':return set({la:.25,ra:.2,le:.35,re:.3,lean:.24,lt:.05,rt:.05});
 }return B}
// ---- a picture of the equipped character with a see-through background, for 2D games to draw as their player ----
let SNAP=null;
function snapshot(cfg,o){o=o||{};const S=o.size||384;
 try{if(!SNAP){const cv=document.createElement('canvas');cv.width=cv.height=S;cv.__ezAlpha=true;const R=glInit(cv);if(!R)return null;SNAP={cv,R}}
  const R=SNAP.R,cv=SNAP.cv,raw=buildAvatar(cfg).f32(),m=R.mesh(o.pose?poseMesh(raw,poseOf(o.pose,o.frame)):raw);
  const ang={side:Math.PI/2,left:-Math.PI/2,front:0,back:Math.PI,three:Math.PI/3}[o.view||'side'];
  const V=M4.mul(M4.persp(.5,1,.1,50),M4.look([0,1,6.2],[0,.95,0]));
  R.frame({w:S,h:S,V,eye:[0,1,6.2],sun:[.5,.8,.6],fog:[0,0,0],fogr:[200,400],amb:.6,lc:[1,.98,.95],alpha0:true,noPP:true});
  R.draw(m,M4.RY(ang));if(R.end)R.end();
  const out=document.createElement('canvas');out.width=out.height=S;out.getContext('2d').drawImage(cv,0,0);
  if(R.free)R.free(m);return out}catch(e){return null}}
window.Avatar={build:buildAvatar,poseMesh,poseOf,snapshot,Turntable,SKINS,OUTFITS,TYPES:Object.keys(BUILDERS),ACCESSORIES:['none','cap','headphones','glasses','crown','gx20','halo','glowcrown','wings','cape','tophat','partyhat','bowtie','scarf','backpack','jetpack','antlers','flower','bandana','shades']};
})();

})();

// ---- universal HUD: the player's equipped Shop character, live, in every game ----
(function(){
 if(window.__ezerAvatarHud)return;window.__ezerAvatarHud=1;
 var AK='arcade.avatar.v1',HK='arcade.avatarhud';
 function rd(){try{var a=JSON.parse(localStorage.getItem(AK));return a&&typeof a==='object'&&!Array.isArray(a)?a:{}}catch(e){return{}}}
 function cfg(){var a=rd();if(typeof a.type!=='string'||!window.Avatar||Avatar.TYPES.indexOf(a.type)<0)a.type='human';
  [['skin','light'],['outfit','blue'],['accessory','none']].forEach(function(p){if(typeof a[p[0]]!=='string')a[p[0]]=p[1]});return a}
 // games can read the equipped character: EzerAvatar.get() -> {type,skin,outfit,accessory}; EzerAvatar.build(cfg) -> mesh builder (GB)
 var SPR={};
 var VC={};
 // verts({pose,frame,h,ry,rx,ox,oy,oz}) -> flat array (pos3,normal3,colour3 per vertex) of YOUR character for 3D games' own renderers: h = height, ry = turn about Y (0 faces +z), rx = tilt forward, offset after scaling
 function verts(o){o=o||{};if(window.__ezNoChar)return null;var c=cfg(),f=o.pose==='run'?(((o.frame||0)%16)+16)%16:0,k=[c.type,c.skin,c.outfit,c.accessory,typeof o.pose==='string'?o.pose:'',f].join('|');
  var a;
  if(o.pose&&typeof o.pose==='object'){try{var rk=[c.type,c.skin,c.outfit,c.accessory,'raw'].join('|');if(!VC[rk])VC[rk]=Avatar.build(c).f32();a=Avatar.poseMesh(VC[rk].slice(),Object.assign(Avatar.poseOf(''),o.pose))}catch(e){return null}}
  else{if(!VC[k]){try{var raw=Avatar.build(c).f32();VC[k]=o.pose?Avatar.poseMesh(raw,Avatar.poseOf(o.pose,f)):raw}catch(e){return null}}a=VC[k]}
  var n=a.length/9,out=new Array(a.length),s=(o.h||1.8)/1.85,cy=Math.cos(o.ry||0),sy=Math.sin(o.ry||0),cx=Math.cos(o.rx||0),sx=Math.sin(o.rx||0),ox=o.ox||0,oy=o.oy||0,oz=o.oz||0;
  for(var i=0;i<n;i++){var j=i*9;
   var x=a[j],y=a[j+1],z=a[j+2],nx=a[j+3],ny=a[j+4],nz=a[j+5],t;
   t=y*cx-z*sx;z=y*sx+z*cx;y=t;t=ny*cx-nz*sx;nz=ny*sx+nz*cx;ny=t;
   t=x*cy+z*sy;z=-x*sy+z*cy;x=t;t=nx*cy+nz*sy;nz=-nx*sy+nz*cy;nx=t;
   out[j]=x*s+ox;out[j+1]=y*s+oy;out[j+2]=z*s+oz;out[j+3]=nx;out[j+4]=ny;out[j+5]=nz;out[j+6]=a[j+6];out[j+7]=a[j+7];out[j+8]=a[j+8]}
  return out}
 window.EzerAvatar={verts:verts,get:cfg,build:function(c){return Avatar.build(c||cfg())},on:function(f){window.addEventListener('ezer-avatar',function(){f(cfg())})},
  // sprite(view): a canvas picture of your character, view 'side' (faces right), 'left', 'front' or 'back'; null if this device cannot draw it
  sprite:function(view,pose,frame){view=view||'side';pose=pose||'';frame=pose==='run'?(((frame||0)%16)+16)%16:0;var c=cfg(),k=[c.type,c.skin,c.outfit,c.accessory,view,pose,frame].join('|');if(!(k in SPR)){var s=null;try{s=window.Avatar&&Avatar.snapshot(c,{view:view,size:384,pose:pose,frame:frame})}catch(e){}SPR[k]=s}return SPR[k]},
  // draw(g,x,y,h,opts): draws it on a 2D context with its lowest point at x,y and about h pixels tall when standing; opts {view, pose, t, rot, flip, alpha}
  // pose: 'run' (t is the run phase in radians), 'air', 'slide', 'hang', 'swing', 'skate', 'ollie', 'dead', 'cheer', 'slump', or nothing for standing; false means draw your own player instead
  draw:function(g,x,y,h,o){o=o||{};if(window.__ezNoChar)return false;var f=Math.round((((o.t||0)%6.2832)+6.2832)%6.2832/6.2832*16)%16,s=window.EzerAvatar.sprite(o.view||'side',o.pose,f);if(!s)return false;if(!o.hud)window.__ezUsed=1;var z=h/1.9*3.16,bn=o.pose==='run'?-Math.abs(Math.sin(o.t||0))*h*.045:0;
   if(o.shadow){g.save();g.globalAlpha=o.shadow*(o.alpha==null?1:o.alpha);g.fillStyle='#000';g.beginPath();g.ellipse(x,y+1,h*.2*(1+bn/h*2),h*.045,0,0,6.3);g.fill();g.restore()}
   g.save();g.translate(x,y+bn);if(o.rot)g.rotate(o.rot);if(o.flip)g.scale(-1,1);if(o.sx||o.sy)g.scale(o.sx||1,o.sy||1);if(o.alpha!=null)g.globalAlpha=o.alpha;g.drawImage(s,-z/2,-.8165*z,z,z);g.restore();return true}};
 // swap button: play with your Shop character, or with the game's own built-in skins
 (function(){var sb=null,pending=0;
  function lab(){return window.__ezNoChar?'Skin: Game':'Skin: Shop'}
  function pausebtn(){var P=document.getElementById('pause')||document.getElementById('paused');if(!P)return;var card=P.querySelector('.card')||P,pb=document.getElementById('ezSkinBig');
   if(!pb||pb.parentNode!==card){if(pb)pb.remove();pb=document.createElement('button');pb.type='button';pb.id='ezSkinBig';pb.style.cssText='display:block;width:100%;box-sizing:border-box;margin:12px 0;padding:16px 14px;font:800 17px system-ui,sans-serif;color:#fff;background:linear-gradient(135deg,#4f8cff,#8a5cff);border:0;border-radius:14px;cursor:pointer;box-shadow:0 4px 18px rgba(79,140,255,.45);letter-spacing:.2px';pb.onclick=function(e){e.stopPropagation();if(sb)sb.onclick(e);pausebtn()};var h=card.querySelector('h1,h2,h3');if(h&&h.parentNode===card)h.insertAdjacentElement('afterend',pb);else card.insertBefore(pb,card.firstChild)}
   var t=window.__ezNoChar?'🎮 Skin: this game\'s own  ·  tap for your Shop skin':'🧍 Skin: your Shop character  ·  tap for the game\'s own';if(pb.textContent!==t)pb.textContent=t}
  function place(){if(!sb)return;pausebtn();sb.style.display='none';var bx=null;try{bx=box}catch(e){}var vis=bx&&bx.style.display!=='none'&&bx.parentNode&&bx.offsetHeight>0;sb.style.bottom=(vis?bx.offsetHeight+18:10)+'px';if(sb.textContent!==lab())sb.textContent=lab()}
  function make(){if(sb||!document.body)return;
   sb=document.createElement('button');sb.type='button';sb.id='ezSkinSwap';sb.title='Switch between your Shop character and this game\'s own skins';
   sb.style.cssText='position:fixed;left:10px;z-index:9001;font:700 11px system-ui,sans-serif;color:#e8edf5;background:rgba(14,18,34,.88);border:1px solid rgba(120,160,255,.4);border-radius:999px;padding:6px 11px;cursor:pointer;backdrop-filter:blur(6px)';
   sb.onclick=function(e){e.stopPropagation();var E=window.EzerSettings;if(!E)return;E.set('char',window.__ezNoChar?1:0);try{window.dispatchEvent(new Event('ezer-avatar'))}catch(x){}place();
    try{var K=typeof Kit!=='undefined'?Kit:null;if(K&&K.toast)K.toast(window.__ezNoChar?'Using this game\'s own skin':'Using your Shop character')}catch(x){}};
   document.body.appendChild(sb);place();setInterval(place,600)}
  if(document.body)make();else document.addEventListener('DOMContentLoaded',make)})();
// pet, emotes, pointer trail and Endless Mix bar (all optional, chosen in Arcade Settings)
 (function(){var EM=['👏','🔥','😂','😎','💀','🎉'],PETS={dog:'🐶',cat:'🐱',dragon:'🐉',robot:'🤖',duck:'🦆',fox:'🦊',penguin:'🐧',turtle:'🐢',frog:'🐸',rabbit:'🐰',monkey:'🐵',owl:'🦉',octopus:'🐙',panda:'🐼',dino:'🦖',unicorn:'🦄'},EMO={clap:'👏',fire:'🔥',laugh:'😂',cool:'😎',skull:'💀',party:'🎉',heart:'❤️',mind:'🤯',rocket:'🚀',crown:'👑',ghost:'👻',gg:'🤝'};var EKEYS=Object.keys(EMO);function ownedEmotes(){var o={};try{o=(JSON.parse(localStorage.getItem('arcade.shop.v1'))||{}).owned||{}}catch(e){}var l=['clap'];EKEYS.forEach(function(k){if(k!=='clap'&&o['emote_'+k])l.push(k)});return l}
  function ls(k){try{return localStorage.getItem(k)||''}catch(e){return''}}
  var css=document.createElement('style');css.textContent='@keyframes ezb{0%,100%{transform:scaleX(var(--fl,1)) translateY(0)}50%{transform:scaleX(var(--fl,1)) translateY(-7px)}}@keyframes ezr{0%,100%{transform:scaleX(var(--fl,1)) translateY(0) rotate(-6deg)}50%{transform:scaleX(var(--fl,1)) translateY(-12px) rotate(6deg)}}@keyframes ezh{0%{transform:translate(0,0) scale(.6);opacity:1}100%{transform:translate(var(--dx,0),-90px) scale(1.6);opacity:0}}#ezPet{position:fixed;z-index:9002;font-size:34px;line-height:1;cursor:pointer;user-select:none;animation:ezb 1.1s ease-in-out infinite;filter:drop-shadow(0 3px 3px rgba(0,0,0,.45))}#ezEmo{position:fixed;z-index:9002;width:30px;height:30px;border-radius:50%;border:1px solid rgba(255,255,255,.3);background:rgba(14,18,34,.85);font-size:16px;line-height:1;cursor:pointer;padding:0}@media(pointer:coarse){#ezEmo{width:48px;height:48px;font-size:26px}#ezEmoP button{font-size:30px;padding:4px 6px}}#ezEmoP{position:fixed;z-index:9003;display:none;gap:4px;padding:6px;border-radius:999px;background:rgba(14,18,34,.95);border:1px solid rgba(255,255,255,.25)}#ezEmoP button{font-size:22px;background:none;border:0;cursor:pointer;padding:2px 4px}.ezfl{position:fixed;z-index:9004;font-size:34px;pointer-events:none;animation:ezh 1.3s ease-out forwards}';document.head.appendChild(css);
  var pet=null,emo=null,pp=null,px0=null,py0=null,lastX=0,fl=1;
  try{var _d=window.EzerAvatar&&window.EzerAvatar.draw;if(_d&&!window.EzerAvatar.__pw){window.EzerAvatar.__pw=1;window.EzerAvatar.draw=function(g,x,y,h,o){var r=_d.apply(this,arguments);try{if(r&&!(o&&o.hud)){var m=g.getTransform(),c=g.canvas,b=c.getBoundingClientRect(),k=b.width/c.width;window.__ezPlayer={sx:b.left+(m.a*x+m.c*y+m.e)*k,sy:b.top+(m.b*x+m.d*y+m.f)*k,sh:h*(m.a>0?m.a:1)*k,dir:o&&o.flip?-1:1,t:performance.now()}}}catch(e){}return r}}}catch(e){}
  function petView(fs,run,now){var k=pet.__k;if(!k||!window.EzerPets)return;var s=EzerPets.sprite(k,{size:96,yaw:-.55,run:run,phase:now/80%8/8*6.2832});if(!s)return;
   if(!pet._cv){pet.textContent='';pet._cv=document.createElement('canvas');pet._cv.width=pet._cv.height=96;pet._cv.style.cssText='display:block';pet.appendChild(pet._cv);pet.__3d=1;pet.style.lineHeight='0'}
   var d=Math.round(fs*2);if(pet._cv.style.width!==d+'px'){pet._cv.style.width=pet._cv.style.height=d+'px'}var g=pet._cv.getContext('2d');g.clearRect(0,0,96,96);g.drawImage(s,0,0)}
  function follow(){requestAnimationFrame(follow);if(!pet||pet.style.display==='none')return;var P=window.__ezPlayer,now=performance.now(),play=false;try{var K=typeof Kit!=='undefined'?Kit:null;play=!!K&&K.state==='play'}catch(e){}
   var fs=34,run=false;
   if(P&&now-P.t<350&&play){fs=Math.max(26,Math.min(46,P.sh*.5));var sz=pet.__3d?fs*2:fs,tx=P.sx-P.dir*Math.max(38,P.sh*1.1)-sz/2,ty=P.sy-sz*(pet.__3d?.92:1);if(px0==null){px0=tx;py0=ty}
    px0+=(tx-px0)*.18;py0+=(ty-py0)*.22;var vx=tx-px0;if(Math.abs(vx)>1.5)fl=vx>0?1:-1;else fl=P.dir;
    pet.style.left=px0+'px';pet.style.top=py0+'px';pet.style.bottom='auto';pet.style.fontSize=fs+'px';pet.style.setProperty('--fl',fl);pet.style.animation=pet.__3d?'none':'ezr .28s ease-in-out infinite';pet.__f=1;run=true}
   else{if(pet.__f){pet.__f=0;px0=null;pet.style.top='auto';pet.style.fontSize='';pet.style.setProperty('--fl',1)}pet.style.animation=pet.__3d?(play?'none':'ezb 2.4s ease-in-out infinite'):(play?'ezr .32s ease-in-out infinite':'');run=play}petView(fs,run,now)}
  follow();
  function fly(ch,x,y){var f=document.createElement('div');f.className='ezfl';f.textContent=ch;f.style.left=x+'px';f.style.top=y+'px';f.style.setProperty('--dx',(Math.random()*60-30)+'px');document.body.appendChild(f);setTimeout(function(){f.remove()},1400)}
  function spot(){var bx=null;try{bx=box}catch(e){}var vis=bx&&bx.style.display!=='none'&&bx.parentNode&&bx.offsetHeight>0;return vis?156:12}
  function tick(){var E=window.EzerSettings,S=E?E.get():{},pk=ls('arcade.pet.v1'),em=!!S.emotes,x=spot();
   if(pk&&PETS[pk]&&document.body){if(!pet){pet=document.createElement('div');pet.id='ezPet';pet.title='Tap me';pet.onclick=function(e){var r=pet.getBoundingClientRect();for(var i=0;i<4;i++)setTimeout(function(){fly('❤️',r.left+Math.random()*20,r.top-10)},i*90)};document.body.appendChild(pet)}
    if(pet.__k!==pk){pet.__k=pk;pet.__3d=0;pet._cv=null;pet.textContent=PETS[pk]}if(!pet.__f){pet.style.left=x+'px';pet.style.bottom='12px'}pet.style.display=''}else if(pet)pet.style.display='none';
   if(em&&document.body){if(!emo){emo=document.createElement('button');emo.id='ezEmo';emo.type='button';emo.textContent='😀';emo.title='Emotes';pp=document.createElement('div');pp.id='ezEmoP';emo.onclick=function(e){e.stopPropagation();pp.style.display=pp.style.display==='flex'?'none':'flex'};document.body.appendChild(pp);document.body.appendChild(emo)}
    var oe=ownedEmotes(),sig=oe.join('');if(pp.__sig!==sig){pp.__sig=sig;pp.innerHTML='';oe.forEach(function(k,i){var b=document.createElement('button');b.type='button';b.innerHTML=EMO[k]+'<small style="font:700 10px system-ui;opacity:.6;margin-left:2px">'+(i+1)+'</small>';b.onclick=function(e){e.stopPropagation();pp.style.display='none';doEmote(k)};pp.appendChild(b)})}var px=x+(pk&&PETS[pk]?46:0);var co=window.matchMedia&&matchMedia('(pointer:coarse)').matches;emo.style.left=px+'px';emo.style.bottom=co?'12px':'16px';emo.style.display='';pp.style.left=px+'px';pp.style.bottom=co?'66px':'52px'}else if(emo){emo.style.display='none';pp.style.display='none'}}
  var emoCnt=0,emoState=null,seenEm={},lastGame=0,liveLoaded=false,lastScore=null,partyUrl=/[?&]party=1/.test(location.search);
  function bump(k){try{var K='arcade.dpc.v1',o=JSON.parse(localStorage.getItem(K))||{},d=new Date().toISOString().slice(0,10);if(o.d!==d)o={d:d};o[k]=(o[k]||0)+1;localStorage.setItem(K,JSON.stringify(o))}catch(e){}}
  function petTrick(){try{var c=pet&&pet._cv;if(c&&c.animate)c.animate([{transform:'translateY(0) rotate(0deg)'},{transform:'translateY(-34px) rotate(180deg)',offset:.45},{transform:'translateY(0) rotate(360deg)'}],{duration:760,easing:'ease-out'})}catch(e){}}
  addEventListener('ezer-win',function(){petTrick();setTimeout(petTrick,900)});
  function wantEm(){var E=window.EzerSettings;return !!(E&&E.get().emotes)}
  function ensureLive(){if(window.EzerLive){var L=window.EzerLive;if(!L.__w){L.__w=1;var o=L.send;L.send=function(st){lastGame=performance.now();if(emoState&&performance.now()<emoState.until)st.extra=Object.assign({},st.extra,{em:emoState.em,en:emoState.en});if(lastScore!=null&&!window.__ezLobby&&(!st.extra||Object.keys(st.extra).length<8))st.extra=Object.assign({},st.extra,{sc:lastScore});return o.call(L,st)}}return L}
   if(!liveLoaded&&location.protocol!=='file:'){liveLoaded=true;var sc=document.createElement('script');var cs=document.currentScript;sc.src='/games/live.js';document.head.appendChild(sc)}return null}
  function doEmote(k){var i=EKEYS.indexOf(k);if(i<0)return;petTrick();try{if(window.EzerLive&&EzerLive.active)bump('emotes')}catch(e){}var r=(emo||pet||document.body).getBoundingClientRect?(emo||pet||document.body).getBoundingClientRect():{left:20,top:300};fly(EMO[k],r.left,r.top-30);window.__ezEmoteAt=performance.now();
   try{window.dispatchEvent(new CustomEvent('ezer-emote',{detail:{key:k,emoji:EMO[k],idx:i+1,mine:true}}))}catch(e){}
   emoState={em:i+1,en:++emoCnt+Math.floor(Date.now()/1000)%1000*1000,until:performance.now()+3500};var L=ensureLive();if(L&&L.active&&L.send)L.send({mode:'emote',x:0,y:0,extra:{em:emoState.em,en:emoState.en}})}
  window.EzerEmote={send:doEmote,keys:function(){return ownedEmotes()},emoji:EMO,list:EKEYS};
  var feed=0;
  function shown(name,k){var f=document.createElement('div');f.className='ezfl';f.style.cssText='left:'+(18+(feed++%5)*70)+'px;top:140px;font-size:30px;text-align:center';f.innerHTML=EMO[k]+'<div style="font:800 11px system-ui;color:#fff;text-shadow:0 1px 3px #000;white-space:nowrap">@'+name+'</div>';document.body.appendChild(f);setTimeout(function(){f.remove()},1400)}
  setInterval(function(){if(!wantEm())return;var L=ensureLive();if(!L||!L.active)return;var now=performance.now();
   if(emoState&&now<emoState.until&&now-lastGame>350&&L.send)L.send({mode:'emote',x:0,y:0,extra:{em:emoState.em,en:emoState.en}});
   (L.peers||[]).forEach(function(p){var x=p.extra;if(!x||!x.en)return;if(seenEm[p.n]===undefined){seenEm[p.n]=x.en;if((p.age||0)>1500)return}else if(seenEm[p.n]===x.en)return;seenEm[p.n]=x.en;var k=EKEYS[x.em-1];if(!k)return;
    try{window.dispatchEvent(new CustomEvent('ezer-emote',{detail:{key:k,emoji:EMO[k],idx:x.em,mine:false,name:p.n}}))}catch(e){}
    if(!window.__ezLobby)shown(p.n,k)})},250);
    // party scoreboard: in a party game everybody sees everybody's live score
  (function(){var tries=0,t=setInterval(function(){tries++;if(typeof Kit!=='undefined'&&Kit.hud&&!Kit.hud.__pb){var o=Kit.hud;Kit.hud=function(s){try{var t=String(s).trim();if(/^[\d,.]+$/.test(t)){var n=parseFloat(t.replace(/,/g,''));if(isFinite(n))lastScore=Math.round(n)}}catch(e){}return o.apply(this,arguments)};Kit.hud.__pb=1;clearInterval(t)}else if(tries>60)clearInterval(t)},500)})();
  var pbEl=null;
  setInterval(function(){var L=window.EzerLive||(partyUrl?ensureLive():null);if(!L||!L.active||window.__ezLobby){if(pbEl)pbEl.style.display='none';return}
   var now=performance.now(),st=typeof Kit!=='undefined'?Kit.state:0;
   if(lastScore!=null&&st==='play'&&now-lastGame>1500&&L.send)L.send({mode:'score',x:0,y:0,extra:{sc:lastScore}});
   var rows=[];if(lastScore!=null)rows.push({n:'You',s:lastScore,me:1});(L.peers||[]).forEach(function(p){if(p.extra&&p.extra.sc!=null)rows.push({n:'@'+p.n,s:p.extra.sc})});
   if(rows.length<2){if(pbEl)pbEl.style.display='none';return}
   rows.sort(function(a,b){return b.s-a.s});
   if(!pbEl){pbEl=document.createElement('div');pbEl.style.cssText='position:fixed;left:max(10px,env(safe-area-inset-left));top:calc(max(10px,env(safe-area-inset-top)) + 120px);z-index:9001;pointer-events:none;background:rgba(8,10,20,.72);border:1px solid rgba(255,255,255,.18);border-radius:10px;padding:6px 9px;font:700 12px system-ui,sans-serif;color:#fff;min-width:110px;max-width:170px';document.body.appendChild(pbEl)}
   pbEl.style.display='block';pbEl.innerHTML='<div style="opacity:.6;font-size:10px;letter-spacing:.06em;margin-bottom:2px">PARTY</div>'+rows.slice(0,6).map(function(r,i){return '<div style="display:flex;justify-content:space-between;gap:10px;'+(r.me?'color:#ffe27d':'')+'"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">'+['🥇','🥈','🥉'][i]+(['🥇','🥈','🥉'][i]?' ':(i+1)+'. ')+String(r.n).replace(/[&<>]/g,'')+'</span><span>'+r.s.toLocaleString('en-GB')+'</span></div>'}).join('')},1000);
  // E opens the emote picker, then press 1-9 (or E again to close)
  addEventListener('keydown',function(e){if(window.__ezLobby||!wantEm()||e.ctrlKey||e.metaKey||e.altKey||e.repeat)return;var t=e.target&&e.target.tagName;if(t==='INPUT'||t==='TEXTAREA'||t==='SELECT'||(e.target&&e.target.isContentEditable))return;
   if(e.code==='KeyE'){if(!pp)return;e.preventDefault();pp.style.display=pp.style.display==='flex'?'none':'flex';return}
   if(pp&&pp.style.display==='flex'&&/^Digit[1-9]$/.test(e.code)){var oe=ownedEmotes(),k=oe[+e.code.slice(5)-1];if(k){e.preventDefault();e.stopPropagation();pp.style.display='none';doEmote(k)}}},true);
  setInterval(tick,600);
  // pointer trail
  var cv=null,g=null,ps=[],raf=0,kind='';
  var COL={sparkles:function(){return'hsl('+(40+Math.random()*30)+',100%,'+(65+Math.random()*25)+'%)'},fire:function(){return'hsl('+(5+Math.random()*40)+',100%,55%)'},rainbow:function(){return'hsl('+(performance.now()/4%360)+',100%,60%)'},snow:function(){return'#fff'},hearts:function(){return'#ff5fa8'}};
  function frame(){raf=requestAnimationFrame(frame);if(!g)return;g.clearRect(0,0,cv.width,cv.height);for(var i=ps.length-1;i>=0;i--){var p=ps[i];p.l-=.035;if(p.l<=0){ps.splice(i,1);continue}p.x+=p.vx;p.y+=p.vy;if(kind==='snow')p.vy+=.02;if(kind==='fire')p.vy-=.03;g.globalAlpha=Math.max(0,p.l);g.fillStyle=p.c;if(kind==='hearts'){g.font=(10+p.l*12)+'px system-ui';g.fillText('♥',p.x,p.y)}else{g.beginPath();g.arc(p.x,p.y,2+p.l*4,0,6.3);g.fill()}}g.globalAlpha=1}
  function move(e){if(!kind||!COL[kind])return;for(var i=0;i<2;i++)ps.push({x:e.clientX+Math.random()*6-3,y:e.clientY+Math.random()*6-3,vx:Math.random()*1.2-.6,vy:Math.random()*1.2-.6,l:1,c:COL[kind]()});if(ps.length>160)ps.splice(0,ps.length-160)}
  function trailInit(){kind=ls('arcade.trail.v1');if(!kind||!COL[kind]){if(cv)cv.style.display='none';return}
   if(!cv&&document.body){cv=document.createElement('canvas');cv.id='ezTrail';cv.style.cssText='position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:8998';g=cv.getContext('2d');function rs(){cv.width=innerWidth;cv.height=innerHeight}rs();addEventListener('resize',rs);document.body.appendChild(cv);addEventListener('pointermove',move,{passive:true});addEventListener('pointerdown',move,{passive:true});frame()}
   if(cv)cv.style.display=''}
  setInterval(trailInit,1000);
  // Endless Mix: a run of random games, a few minutes each
  var mixBar=null,M=null;try{M=JSON.parse(sessionStorage.getItem('arcade.mix'))}catch(e){}
  function mixGo(next){var gl=[];fetch('arcade.json',{cache:'no-store'}).then(function(r){return r.json()}).then(function(j){gl=(j.games||[]).map(function(x){return x.file}).filter(function(f){return f&&f!==location.pathname.replace(/.*\//,'')&&!/splitscreen/.test(f)});
    if(next&&gl.length){M.n++;sessionStorage.setItem('arcade.mix',JSON.stringify(M));location.href=gl[Math.floor(Math.random()*gl.length)]}else{sessionStorage.removeItem('arcade.mix');location.href='./'}}).catch(function(){sessionStorage.removeItem('arcade.mix');location.href='./'})}
  if(M&&M.end){mixBar=document.createElement('div');mixBar.id='ezMix';mixBar.style.cssText='position:fixed;top:8px;left:50%;transform:translateX(-50%);z-index:9005;display:flex;gap:8px;align-items:center;padding:6px 10px;border-radius:999px;background:rgba(14,18,34,.92);border:1px solid rgba(255,210,63,.6);color:#ffe9a8;font:700 12px system-ui,sans-serif';
   var t=document.createElement('span'),sk=document.createElement('button'),st=document.createElement('button');[sk,st].forEach(function(b){b.type='button';b.style.cssText='border:0;border-radius:999px;padding:4px 10px;font:800 11px system-ui;cursor:pointer;background:#ffd23f;color:#1a1300'});sk.textContent='Skip ▶';st.textContent='Stop';st.style.background='#3a3f5a';st.style.color='#fff';
   sk.onclick=function(){mixGo(M.n<M.total)};st.onclick=function(){sessionStorage.removeItem('arcade.mix');mixBar.remove();M=null};mixBar.appendChild(t);mixBar.appendChild(sk);mixBar.appendChild(st);
   function mt(){if(!M)return;var left=Math.max(0,Math.round((M.end-Date.now())/1000));t.textContent='🔀 Endless Mix '+M.n+'/'+M.total+' · next in '+Math.floor(left/60)+':'+('0'+left%60).slice(-2);if(left<=0){M.end=Date.now()+M.secs*1000;mixGo(M.n<M.total)}}
   function add(){if(document.body){document.body.appendChild(mixBar);mt();setInterval(mt,1000)}else setTimeout(add,100)}add()}
 })();
// cheat access: admins only, and only when the same can-play check that unlocks premium games says yes
 (function(){if(location.protocol==='file:')return;var raw=!!window.__ARCADE_ADMIN,play=null,id=location.pathname.replace(/.*\//,'').replace('.html','');
  function cached(){var pc=null;try{pc=JSON.parse(localStorage.getItem('arcade.paid.v1'))}catch(e){}return !!(pc&&pc.t&&Date.now()-pc.t<432e5)}
  try{Object.defineProperty(window,'__ARCADE_ADMIN',{configurable:true,get:function(){return raw&&play!==false},set:function(v){raw=!!v}})}catch(e){return}
  try{fetch('/api/arcade/can-play?game='+encodeURIComponent(id),{credentials:'same-origin',cache:'no-store'}).then(function(r){if(!r.ok)throw 0;return r.json()}).then(function(j){if(j&&typeof j.allowed==='boolean')play=j.allowed}).catch(function(){})}catch(e){}})();
// admin score picker: admins can set what their score is during a run
 (function(){var off=0,forced=null,raw=null,hasNum=false,wrapped=false,pop=null,btn=null,KK=function(){try{return typeof Kit!=='undefined'?Kit:null}catch(e){return null}};
  var RX=/^(\D*?)(-?\d[\d,]*(?:\.\d+)?)(\D*)$/;
  function fmtLike(n,orig){var d=(orig.split('.')[1]||'').length,t=d?n.toFixed(d):String(Math.round(n));return orig.indexOf(',')>=0||Math.abs(n)>=10000&&!d?Number(t).toLocaleString('en-GB',{maximumFractionDigits:d}):t}
  function adj(v){if(v==null||(typeof v!=='string'&&typeof v!=='number'))return v;var m=RX.exec(String(v));if(!m)return v;var n=parseFloat(m[2].replace(/,/g,''));raw=n;hasNum=true;return off?m[1]+fmtLike(n+off,m[2])+m[3]:v}
  function wrap(){var K=KK();if(wrapped||!K||!K.hud||!K.gameOver||!K.start)return;wrapped=true;
   var h=K.hud,g=K.gameOver,st=K.start;
   K.hud=function(sc){var a=[].slice.call(arguments);a[0]=adj(a[0]);return h.apply(K,a)};
   K.start=function(){off=0;forced=null;raw=null;hasNum=false;return st.apply(K,arguments)};
   K.gameOver=function(o){if(o&&forced!=null&&K.state==='play'){var fn=forced;o.score=fn;if(typeof o.scoreText==='string')o.scoreText=o.scoreText.replace(/\d[\d,]*(?:\.\d+)?/,function(x){return fmtLike(fn,x)});forced=null;off=0}if(o&&off&&K.state==='play'){var n=Number(o.score)||0,nn=n+off;o.score=nn;if(typeof o.scoreText==='string')o.scoreText=o.scoreText.replace(/\d[\d,]*(?:\.\d+)?/,function(x){return fmtLike(nn,x)})}off=0;return g.call(K,o)}}
  function setScore(t){var K=KK();
   if(typeof window.__ezSetScore==='function'){return window.__ezSetScore(t)!==false}
   wrap();if(!K||K.state!=='play'&&K.state!=='pause')return false;
   if(!hasNum){forced=t;return true}forced=null;off=t-raw;return true}
  function close(){if(pop){pop.remove();pop=null}}
  function open(){if(pop){close();return}var K=KK();
   pop=document.createElement('div');pop.style.cssText='position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:9500;background:#0e1222;border:1px solid rgba(120,160,255,.5);border-radius:14px;padding:16px;font:600 17px system-ui,sans-serif;color:#e8edf5;box-shadow:0 8px 40px rgba(0,0,0,.6);display:flex;flex-direction:column;gap:10px;min-width:340px';
   pop.innerHTML='<div style="font-weight:800;font-size:22px">Set my score</div><input type="number" step="any" placeholder="Score" style="font:800 28px system-ui;padding:14px;border-radius:8px;border:1px solid #456;background:#070a14;color:#fff"><div style="display:flex;gap:8px"><button data-a="ok" style="flex:1;padding:14px;font-size:18px;border-radius:10px;border:0;background:#4f8cff;color:#fff;font-weight:800;cursor:pointer">Set</button><button data-a="x" style="padding:14px 18px;font-size:16px;border-radius:10px;border:1px solid #456;background:none;color:#cfe0ff;cursor:pointer">Close</button></div><div style="font-size:11px;opacity:.7">Admin only. A run with a picked score does not count as a best or go on the leaderboard.</div>';
   document.body.appendChild(pop);var inp=pop.querySelector('input');inp.focus();
   function go(){var v=parseFloat(inp.value);if(!isFinite(v))return;var ok=setScore(v);try{if(K&&K.toast)K.toast(ok?'Score set to '+v:'Start a run first')}catch(e){}if(ok)close()}
   pop.querySelector('[data-a=ok]').onclick=go;pop.querySelector('[data-a=x]').onclick=close;inp.onkeydown=function(e){e.stopPropagation();if(e.key==='Enter')go();if(e.key==='Escape')close()}}
  function closeBtn(cx){return cx.querySelector('#chX,#cheatClose,[data-back]')||[].slice.call(cx.querySelectorAll('button')).reverse().find(function(b){return /close|back/i.test(b.textContent)})}
  function tick(){wrap();var cx=document.getElementById('cheats'),admin=true,cb=cx&&closeBtn(cx),shown=!!(cx&&admin&&cx.getBoundingClientRect().width>0&&getComputedStyle(cx).visibility!=='hidden'&&!cx.hidden&&(cx.classList.contains('on')||getComputedStyle(cx).display!=='none'&&parseFloat(getComputedStyle(cx).opacity)>0.5));
   if(cb&&shown){var par=cb.parentElement;if(getComputedStyle(par).position==='static')par.style.position='relative';
    if(!btn||btn.parentElement!==par){if(btn)btn.remove();wrap();btn=document.createElement('i');btn.id='ezScoreSet';btn.setAttribute('aria-hidden','true');btn.style.cssText='position:absolute;width:22px;height:22px;border-radius:50%;background:currentColor;opacity:.6;cursor:pointer;z-index:5;padding:8px;margin:-8px;box-sizing:content-box;background-clip:content-box';btn.onclick=function(e){e.stopPropagation();open()};par.appendChild(btn)}
    var narrow=cb.offsetWidth<220;btn.style.left=(narrow?cb.offsetLeft-32:cb.offsetLeft+cb.offsetWidth-34)+'px';btn.style.top=(cb.offsetTop+cb.offsetHeight/2-11)+'px'}
   if(btn)btn.style.display=shown?'':'none';if(!shown&&pop)close()}
  setInterval(tick,500)})();
 var gfx='high';try{gfx=localStorage.getItem('arcade.gfx')||'high'}catch(e){}
 if(!window.Avatar||gfx==='low')return;
 var box,cv,tt,hg,hidden=false,phase=0,cheerUntil=0,lastCoins=null,lastT=0;
 // the corner character lives in the game: it runs while you play, cheers when your coins go up, slumps when the run is over, and steps aside in games where it is already the player
 function loop(ts){requestAnimationFrame(loop);if(!box||!hg)return;
  if(window.__ezUsed||window.__ezNoChar){box.style.display='none';return}box.style.display='';if(hidden||document.hidden)return;
  var K=null;try{K=typeof Kit!=='undefined'?Kit:null}catch(e){}var st=K&&K.state,co=K&&K.save&&typeof K.save.coins==='number'?K.save.coins:null;
  if(co!=null&&lastCoins!=null&&co>lastCoins)cheerUntil=ts+1400;if(co!=null)lastCoins=co;
  if(window.__ezEmoteAt&&performance.now()-window.__ezEmoteAt<1400)cheerUntil=ts+200;var pose=st==='over'?'slump':ts<cheerUntil?'cheer':st==='play'?'run':'';
  var dt=Math.min(.05,(ts-(lastT||ts))/1000);lastT=ts;phase+=dt*(pose==='run'?11:3);
  var bob=pose==='cheer'?-Math.abs(Math.sin(ts/130))*10:Math.sin(ts/420)*2;
  hg.clearRect(0,0,216,244);hg.fillStyle='rgba(0,0,0,.28)';hg.beginPath();hg.ellipse(108,214,46,8,0,0,6.3);hg.fill();
  window.EzerAvatar.draw(hg,108,214+bob*.4+(pose==='cheer'?bob:0),150,{view:'three',pose:pose,t:phase,hud:true})}try{hidden=localStorage.getItem(HK)==='off'}catch(e){}
 function mount(){
  if(box||!document.body)return;
  box=document.createElement('div');
  box.setAttribute('aria-label','Your character');
  box.style.cssText='position:fixed;left:10px;bottom:10px;z-index:9000;width:140px;border-radius:14px;overflow:hidden;background:#0b0f1d;border:1px solid rgba(120,160,255,.35);box-shadow:0 4px 18px rgba(0,0,0,.45);cursor:pointer;user-select:none;-webkit-user-select:none;touch-action:manipulation;opacity:.96';
  cv=document.createElement('canvas');cv.width=216;cv.height=244;cv.style.cssText='display:block;width:140px;height:158px';
  var lb=document.createElement('div');lb.style.cssText='font:700 10px system-ui,sans-serif;color:#cfe0ff;text-align:center;padding:2px 0 3px;letter-spacing:.3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
  var nm='';try{nm=localStorage.getItem('arcade.name')||''}catch(e){}lb.textContent=nm||'You';
  box.appendChild(cv);box.appendChild(lb);document.body.appendChild(box);
  if(window.EzerAvatar.sprite('three','')){hg=cv.getContext('2d');loop(performance.now())}
  else{try{tt=Avatar.Turntable(cv,cfg())}catch(e){box.remove();box=null;return}}
  box.addEventListener('click',function(){hidden=!hidden;try{localStorage.setItem(HK,hidden?'off':'on')}catch(e){}paint()});
  paint();
 }
 function paint(){if(!box)return;cv.style.display=hidden?'none':'block';box.style.width=hidden?'auto':'140px';box.firstChild.nextSibling.textContent=hidden?'👤 show':(function(){try{return localStorage.getItem('arcade.name')||'You'}catch(e){return'You'}})();box.firstChild.nextSibling.style.padding=hidden?'4px 8px':'2px 0 3px'}
 function refresh(){if(tt)tt.set(cfg());try{window.dispatchEvent(new Event('ezer-avatar'))}catch(e){}}
 window.addEventListener('storage',function(e){if(e.key===AK)refresh()});
 // the account save can land a moment after load, so re-check the equipped character for a few seconds
 var n=0,iv=setInterval(function(){refresh();if(++n>10)clearInterval(iv)},1000);
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount);else mount();
})();
