const assert=require("assert"),fs=require("fs"),gk=require("../lib/game-kit"),q=gk.quality;
let n=0;const t=(name,f)=>{try{f();n++;console.log("ok -",name)}catch(e){console.error("FAIL -",name,e.message);process.exitCode=1}};
const poor='<script src="ezer-kit.js"></script><script>const g=Ezer.game({title:"x"});g.init=()=>{};g.update=(g,dt)=>{};g.draw=(g,c)=>{g.rect(0,0,5,5)};g.run();</script>';
const rich=`<script src="ezer-kit.js"></script><script>
const g=Ezer.game({title:"Star Siege",tagline:"Arrows move, Space shoots",theme:"space",fullBleed:true,controls:"fourway"});
let level=1,speed=2,enemies=[],bullets=[];
g.init=()=>{level=1;speed=2;enemies=[];bullets=[];g.stats=[{label:"Level",value:1}]};
g.update=(g,dt)=>{speed+=dt*0.05;level=1+Math.floor(g.t/20);
 if(g.input.actionPressed){bullets.push({type:"bullet"});g.sound("shoot")}
 enemies.push({type:"drone"},{type:"tank"},{type:"boss"});
 for(const e of enemies){g.burst(e.x,e.y,{n:6});g.addScore(10,e.x,e.y);g.sound("explode");g.sound("coin");g.sound("powerup");g.callout("COMBO","x2");g.floatText("+10",1,1)}
 if(g.lives<1)g.gameOver("dead");g.shake(4);g.flashScreen("#f00");g.hitStop(0.04);g.stats=[{label:"x",value:1}];
 const o={type:"powerup"};const p={type:"shield"}};
g.drawMenu=(g,c)=>{};
g.draw=(g,ctx)=>{const a=ctx.createLinearGradient(0,0,0,9);const b=ctx.createRadialGradient(0,0,1,0,0,9);g.art.ship(1,1,1);g.art.coin(1,1,1,0)};
${"// filler\n".repeat(230)}
g.run();</script>`;
t("poor game scores low and needs the polish pass",()=>{const a=q.audit(poor);assert(a.score<40,a.score);assert(q.needsPolish(a));assert(a.missing.length>=8)});
t("rich game passes the gate",()=>{const a=q.audit(rich);assert(a.score>=90,a.score+" "+a.missing.map(m=>m.id));assert(!q.needsPolish(a))});
t("fix prompt lists the biggest gaps first and stays bounded",()=>{const p=q.fixPrompt(q.audit(poor));assert(/1\. /.test(p)&&/senior game director/.test(p));assert((p.match(/\n\d+\. /g)||[]).length<=8)});
t("3D checklist recognises a real three.js game",()=>{
  const thin="<script>const r=new THREE.WebGLRenderer();function loop(){requestAnimationFrame(loop)}</script>";
  assert(q.audit(thin,{is3D:true}).score<50);
  const full=`<script>const r=new THREE.WebGLRenderer();r.shadowMap.enabled=true;scene.fog=new THREE.Fog(1,2,3);new THREE.HemisphereLight();new THREE.DirectionalLight();m.castShadow=true;
  const dt=Math.min(clock.getDelta(),0.05);new (window.AudioContext)();let mute=false;addEventListener("keydown",f);addEventListener("pointerdown",f);let pause=1,gameOver=1;localStorage.setItem("a",1);
  ${"new THREE.Mesh();".repeat(8)}const s=new THREE.Points();let shake=0,fov=70,difficulty=1;function loop(){requestAnimationFrame(loop)}\n${"//x\n".repeat(300)}</script>`;
  const a=q.audit(full,{is3D:true});assert(a.score>=90,a.score+" "+a.missing.map(m=>m.id));
});
t("prompts carry the genre-independent design bar",()=>{for(const k of["GAME DESIGN CORE","Platformer/runner","Shooter/space","Puzzle/match","coyote time","First 10 seconds"])assert(gk.GAME_SYSTEM.includes(k),k);assert(gk.GAME_3D_SYSTEM.includes("Game Design Core"))});
t("server runs the gate only for new games, adopts only valid + better, never shrinks",()=>{const s=fs.readFileSync(__dirname+"/../server.js","utf8");
  assert(/gameKit\.quality\.needsPolish\(qa\)/.test(s)&&/!existing&&!controller\.signal\.aborted&&\(is3DGameApp/.test(s));
  assert(/cG\.ok&&gHtml\.length>=out\.html\.length\*0\.85&&qb\.score>qa\.score/.test(s));assert(/gameQuality/.test(s))});
console.log(n+" passed");
