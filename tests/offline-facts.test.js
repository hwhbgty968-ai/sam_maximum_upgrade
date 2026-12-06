const assert=require("assert"),fs=require("fs"),vm=require("vm");
const src=fs.readFileSync(__dirname+"/../public/ollama-local.js","utf8");
const ctx={window:{},self:{},navigator:{userAgent:"x"},localStorage:{getItem(){return null},setItem(){}},console,document:{},location:{},setTimeout,clearTimeout,Worker:function(){}};ctx.window=ctx;vm.createContext(ctx);vm.runInContext(src,ctx);
const api=ctx.EzerOfflineAI||ctx.OfflineEzer||Object.values(ctx).find(v=>v&&typeof v.tryInstantOfflineTool==="function");
let n=0;const t=(a,f)=>{try{f();n++;console.log("ok -",a)}catch(e){console.error("FAIL -",a,e.message);process.exitCode=1}};
const q=x=>{const r=api.tryInstantOfflineTool(x);return r&&r.text};
t("1966 winner",()=>assert(/England/.test(q("who won the 1966 World Cup?"))));
t("2018 winner",()=>assert(/France/.test(q("Who won the 2018 world cup"))));
t("1950 winner",()=>assert(/Uruguay/.test(q("who won the 1950 world cup"))&&/hosted by Brazil/.test(q("who won the 1950 world cup"))));
t("no cup 1942",()=>assert(/no men's/.test(q("who won the 1942 world cup"))));
t("2026 not claimed",()=>assert.strictEqual(q("who won the 2026 world cup"),null));
t("rugby ignored",()=>assert.strictEqual(q("who won the 1995 rugby world cup"),null));
t("capital",()=>assert(/Paris/.test(q("what is the capital of France?"))));
t("maths still works",()=>assert(/3,125/.test(q("5^5"))));
{const h=require("fs").readFileSync(__dirname+"/../public/index.html","utf8");
if(!/Double-check with Ezer v1/.test(h)||!/__ezerSkipLocal/.test(h)){console.error("FAIL - double-check button wired");process.exit(1)}console.log("ok - double-check button wired")}
console.log(n+" passed");process.exit(process.exitCode||0);
