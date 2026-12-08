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
// the overlay must never be served stale: versioned asset URLs
const h2=fs.readFileSync(__dirname+"/../public/overlay.html","utf8"),sw=fs.readFileSync(__dirname+"/../public/sw.js","utf8");
if(!/overlay\.css\?v=\d+/.test(h2)||!/overlay\.js\?v=\d+/.test(h2)){console.error("FAIL - overlay assets are versioned");process.exitCode=1}else console.log("ok - overlay assets are versioned");
if(!/ezer-shell-v(4[2-9]|[5-9]\d)/.test(sw)){console.error("FAIL - SW cache bumped");process.exitCode=1}else console.log("ok - SW cache bumped");
// on-screen questions must trigger the screen prompt in the overlay itself (not depend on the model saying so)
{ const re=eval(/const NEEDS_SCREEN = (\/.*\/i);/.exec(js)[1]);
  const yes=["solve","what is the answer","give me the answer to my next questions","next question","answer it","explain this error","what does this say","fix"],no=["what is the answer to life","how do I solve 2x=5y","what is photosynthesis","write me a poem"];
  const bad=[...yes.filter(q=>!re.test(q)),...no.filter(q=>re.test(q))];
  if(bad.length){console.error("FAIL - NEEDS_SCREEN:",bad.join(" | "));process.exitCode=1}else console.log("ok - NEEDS_SCREEN catches on-screen questions, ignores normal ones"); }
// overlay is plain text: LaTeX must be converted, prices left alone
{ const a=js.indexOf("const SUP"),b=js.indexOf("function md(src)"); const f=new Function(js.slice(a,b)+";return texPlain")();
  const ok=f("x $$\\frac{5y}{2}$$ y")&&/x\s+5y\/2\s+y/.test(f("x $$\\frac{5y}{2}$$ y"))&&f("$x = \\frac{5y}{2}$")==="x = 5y/2"&&f("costs $5 and $6")==="costs $5 and $6"&&!/\$|\\frac/.test(f("$2x = 5y$"));
  if(!ok){console.error("FAIL - texPlain");process.exitCode=1}else console.log("ok - texPlain converts LaTeX, keeps prices"); }
