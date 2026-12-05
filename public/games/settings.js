/* Ezer Arcade settings: one saved set of choices that every game and the Arcade obey. */
(function(){
if(window.EzerSettings)return;
var KEY='arcade.set.v1',DEF={vol:100,mute:0,char:1,portrait:1,reduce:0,big:0,contrast:0,left:0,bigTouch:0,fps:0,emotes:0};
function load(){var o={};try{o=JSON.parse(localStorage.getItem(KEY))||{}}catch(e){}var s={};for(var k in DEF)s[k]=(typeof o[k]===typeof DEF[k])?o[k]:DEF[k];return s}
var S=load(),masters=[];
function save(){try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){}}
// ---- master volume: every sound a game plays passes through one gain per audio context
try{var oc=AudioNode.prototype.connect;
 AudioNode.prototype.connect=function(t){
  if(t&&typeof AudioDestinationNode!=='undefined'&&t instanceof AudioDestinationNode&&!this.__ezM){
   var c=t.context,m=c.__ezMaster;
   if(!m){m=c.createGain();m.__ezM=1;oc.call(m,t);c.__ezMaster=m;masters.push(m);m.gain.value=gain()}
   return oc.call(this,m)}
  return oc.apply(this,arguments)}}catch(e){}
function gain(){return S.mute?0:Math.max(0,Math.min(1,S.vol/100))}
function applyVol(){masters.forEach(function(m){try{m.gain.value=gain()}catch(e){}})}
// ---- look and feel
var st=document.createElement('style');st.id='ezset';(document.head||document.documentElement).appendChild(st);
function css(){var c='';
 if(S.reduce)c+='*,*::before,*::after{animation-duration:.001s!important;animation-iteration-count:1!important;transition-duration:.001s!important;scroll-behavior:auto!important}';
 if(S.big){c+='html{font-size:118%}';if(document.getElementById('grid'))c+='body{zoom:1.12}'}
 if(S.contrast)c+='html{filter:contrast(1.25) saturate(1.1)}';
 if(S.left)c+='#pad{flex-direction:row-reverse!important}';
 if(S.bigTouch)c+='#pad button{transform:scale(1.35);transform-origin:bottom center;margin:0 10px}#pad{padding-bottom:max(26px,env(safe-area-inset-bottom))!important}';
 st.textContent=c}
// ---- frames per second
var fpsEl=null,fpsRaf=0,fn=0,ft=0;
function fpsLoop(t){fn++;if(!ft)ft=t;if(t-ft>=500){if(fpsEl)fpsEl.textContent=Math.round(fn*1000/(t-ft))+' FPS';fn=0;ft=t}fpsRaf=requestAnimationFrame(fpsLoop)}
function fps(){if(S.fps){if(!fpsEl){fpsEl=document.createElement('div');fpsEl.id='ezFps';fpsEl.setAttribute('data-noi18n','');fpsEl.style.cssText='position:fixed;left:8px;bottom:8px;z-index:99999;font:700 12px/1 ui-monospace,monospace;color:#9fffa8;background:rgba(0,0,0,.6);padding:5px 8px;border-radius:8px;pointer-events:none';(document.body||document.documentElement).appendChild(fpsEl)}fpsEl.style.display='block';if(!fpsRaf){ft=0;fn=0;fpsRaf=requestAnimationFrame(fpsLoop)}}
 else{if(fpsEl)fpsEl.style.display='none';if(fpsRaf){cancelAnimationFrame(fpsRaf);fpsRaf=0}}}
function chr(){window.__ezNoChar=!S.char;try{if(S.portrait)localStorage.removeItem('arcade.avatarhud');else localStorage.setItem('arcade.avatarhud','off')}catch(e){}}
function all(){applyVol();css();chr();if(document.body)fps();else document.addEventListener('DOMContentLoaded',function(){css();fps()})}
all();
addEventListener('storage',function(e){if(e.key===KEY){S=load();all()}});
// ---- backup and reset
function okKey(k){return /^arcade\./.test(k)||/\.v\d+$/.test(k)}
function backup(){var d={};for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);if(okKey(k)&&k!=='arcade.paid.v1')d[k]=localStorage.getItem(k)}
 return JSON.stringify({format:'ezer-arcade-backup',version:1,date:new Date().toISOString(),data:d})}
function restore(txt){var o;try{o=JSON.parse(txt)}catch(e){return 'That file is not a backup.'}
 if(!o||o.format!=='ezer-arcade-backup'||!o.data||typeof o.data!=='object')return 'That file is not an Arcade backup.';
 var n=0;for(var k in o.data){if(okKey(k)&&typeof o.data[k]==='string'){try{localStorage.setItem(k,o.data[k]);n++}catch(e){}}}
 return n+' items restored.'}
function gameKeys(){var out={};for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i),m=/^([a-z0-9-]+)\.v\d+$/.exec(k);if(m&&m[1]!=='arcade')out[m[1]]=1}return Object.keys(out).sort()}
function eraseGame(id){var del=[];for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);if(k.indexOf(id+'.')===0)del.push(k)}del.forEach(function(k){localStorage.removeItem(k)});return del.length}
function eraseAll(){var del=[];for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);if(okKey(k)&&k!=='arcade.lang.v1'&&k!=='arcade.paid.v1'&&k!=='arcade.set.v1'&&k!=='arcade.bg.v1')del.push(k)}del.forEach(function(k){localStorage.removeItem(k)});return del.length}
window.EzerSettings={get:function(){return Object.assign({},S)},set:function(k,v){S[k]=v;save();all()},reset:function(){S=Object.assign({},DEF);try{localStorage.removeItem(KEY);localStorage.removeItem('arcade.gfx');localStorage.removeItem('arcade.avatarhud')}catch(e){}all()},def:DEF,backup:backup,restore:restore,gameKeys:gameKeys,eraseGame:eraseGame,eraseAll:eraseAll};
})();
