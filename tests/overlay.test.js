const assert=require("assert"),fs=require("fs");
const js=fs.readFileSync(__dirname+"/../public/overlay.js","utf8"),css=fs.readFileSync(__dirname+"/../public/overlay.css","utf8"),html=fs.readFileSync(__dirname+"/../public/overlay.html","utf8");
let n=0;const t=(a,f)=>{try{f();n++;console.log("ok -",a)}catch(e){console.error("FAIL -",a,e.message);process.exitCode=1}};
// run the real normaliser
const m=/async function clipText0\(v\) \{[\s\S]*?\n/.exec(js); t("normaliser exists",()=>assert(m));
const clipText0=eval("("+m[0].replace("async function clipText0","async function")+")");
(async()=>{
  assert.strictEqual(await clipText0("hello"),"hello"); assert.strictEqual(await clipText0(Promise.resolve("later")),"later");
  assert.strictEqual(await clipText0({text:"obj"}),"obj"); assert.strictEqual(await clipText0("[object Promise]"),""); assert.strictEqual(await clipText0(undefined),"");
  assert.strictEqual(await clipText0(Promise.reject(new Error("x"))),""); n++;console.log("ok - clipText0 handles strings, promises, objects, junk");
  t("share bar wraps so the label never gets squished (and stacks on narrow windows)",()=>{assert(/\.share\{[^}]*flex-wrap:wrap/.test(css));assert(/\.sharetxt\{[^}]*flex:1 1 100%/.test(css));assert(/@media \(max-width:420px\)/.test(css))});
  t("header: smaller input font, short placeholder, no overflow",()=>{assert(/textarea\{[^}]*font-size:17px/.test(css));assert(/placeholder="Ask Ezer anything…"/.test(html))});
  t("browser mode no longer throws on the removed .opts element",()=>assert(/const o = document\.querySelector\('\.opts'\); if \(o\)/.test(js)));
  console.log(n+" passed");
})();
