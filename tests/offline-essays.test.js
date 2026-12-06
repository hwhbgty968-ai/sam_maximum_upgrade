const assert=require("assert"),fs=require("fs"),vm=require("vm");
const src=fs.readFileSync(__dirname+"/../public/ollama-local.js","utf8"),facts=fs.readFileSync(__dirname+"/../public/offline-facts.js","utf8");
const posted=[];
class FakeWorker{constructor(){this.onmessage=null}addEventListener(t,f){if(t==="message")this.onmessage=f}removeEventListener(){}terminate(){}postMessage(m){if(m.type!=="chat")return;posted.push(m);setTimeout(()=>{const txt="Paragraph "+posted.length+" text.";const h=this.onmessage;h&&h({data:{type:"delta",id:m.id,delta:txt}});h&&h({data:{type:"done",id:m.id,text:txt,device:"wasm"}})},1)}}
const store={};const ctx={navigator:{userAgent:"x",gpu:{}},localStorage:{getItem:k=>store[k]||null,setItem:(k,v)=>{store[k]=v},removeItem(k){delete store[k]}},console,document:{},location:{href:"http://x/"},setTimeout,clearTimeout,Worker:FakeWorker,URL,Blob:function(){}};ctx.window=ctx;ctx.self=ctx;vm.createContext(ctx);vm.runInContext(facts,ctx);for(const f of fs.readdirSync(__dirname+"/../public").filter(x=>/^offline-facts-.+\.js$/.test(x)))vm.runInContext(fs.readFileSync(__dirname+"/../public/"+f,"utf8"),ctx);vm.runInContext(src,ctx);
const api=Object.values(ctx).find(v=>v&&typeof v.planEssay==="function");
let n=0;const t=async(a,f)=>{try{await f();n++;console.log("ok -",a)}catch(e){console.error("FAIL -",a,e.message);process.exitCode=1}};
(async()=>{
await t("plans an essay with topic and length",()=>{const p=api.planEssay("write a 600 word essay on the causes of the French Revolution");assert(p&&/French Revolution/.test(p.topic)&&p.words===600&&p.body>=4)});
await t("argumentative topics get for/against angles",()=>{const p=api.planEssay("write me an essay about whether school uniforms should be banned");assert(p.arguing&&/against/.test(p.angles.join(" ")))});
await t("non-essay requests untouched",()=>{assert.strictEqual(api.planEssay("what is an essay"),null);assert.strictEqual(api.planEssay("who won the 1966 world cup"),null)});
await t("facts: broad lookups",()=>{const q=x=>(api.tryInstantOfflineTool(x)||{}).text||"";assert(/Au/.test(q("symbol for gold")));assert(/Lincoln/.test(q("who was the 16th president")));assert(/Thatcher/.test(q("who was prime minister in 1985")));assert(/London/.test(q("where were the 2012 olympics")));assert(/Shakespeare/.test(q("who wrote hamlet")));assert(q("biggest country in Africa")==="")});
await t("essay streams section by section",async()=>{
  const deltas=[];const r=await api.streamBest({engine:"webgpu",messages:[{role:"user",content:"write a 400 word essay on climate change"}],onDelta:(d,f)=>deltas.push(f)});
  assert(/^## Climate change/.test(r.text),r.text.slice(0,60));assert(posted.length>=4,"sections "+posted.length);assert(/Offline Essay Builder/.test(r.model));assert(posted.every(m=>m.maxTokens>0&&m.messages[0].role==="system"&&m.messages.length===2));assert(/Drafted offline/.test(r.text))});
await t("geo pack",()=>{const q=x=>(api.tryInstantOfflineTool(x)||{}).text||"";assert(/Canberra/.test(q("what is the capital of Australia?")));assert(/Austin/.test(q("capital of texas")));assert(/yen/.test(q("currency of japan")));assert(/Africa/.test(q("which continent is Egypt in")));assert(/Tbilisi.*Atlanta/.test(q("capital of georgia")));assert(q("capital of narnia")==="")});
console.log(n+" passed");process.exit(process.exitCode||0)})();
