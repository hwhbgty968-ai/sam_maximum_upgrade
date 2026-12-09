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
  const ok=f("x $$\\frac{5y}{2}$$ y")&&/x\s+5y\/2\s+y/.test(f("x $$\\frac{5y}{2}$$ y"))&&f("$x = \\frac{5y}{2}$")==="x = 5y/2"&&f("costs $5 and $6")==="costs $5 and $6"&&!/\$|\\frac/.test(f("$2x = 5y$"))
    &&f("x = \\pm\\sqrt[4]{y}")==="x = ±⁴√y"&&f("x = \\sqrt[3]{y}")==="x = ∛y"&&f("x = \\pm\\sqrt{5y}")==="x = ±√(5y)";
  if(!ok){console.error("FAIL - texPlain");process.exitCode=1}else console.log("ok - texPlain converts LaTeX, keeps prices"); }
// tables and italics render (they used to show as raw | and * characters)
{ const a=js.indexOf("const esc"),a2=js.indexOf("\n",a),b=js.indexOf("const SUP"),c=js.indexOf("function add(cls"); const f=new Function(js.slice(a,a2)+";"+js.slice(b,c)+";return md")();
  const tbl="| Evidence | What was discovered? | Why? |\n| :--- | :--- | :--- |\n| **Fossils** | Same fossils (such as *Mesosaurus* and *Glossopteris*) on two continents | Once joined |\n| Coastlines | Fit like a puzzle | Pangaea |";
  const h=f(tbl),h2=f("a\n\n"+tbl+"\n\nafter *it*\n* bullet");
  const ok=/<table>/.test(h)&&(h.match(/<tr>/g)||[]).length===3&&/<th[^>]*>Evidence<\/th>/.test(h)&&/<b>Fossils<\/b>/.test(h)&&/<i>Mesosaurus<\/i>/.test(h)&&/<i>Glossopteris<\/i>/.test(h)&&!/\|/.test(h)&&!/\*/.test(h)
    &&/<i>it<\/i>/.test(h2)&&/• bullet/.test(h2)&&f("| a | b |").includes("| a | b |")&&!/<table>/.test(f("| a | b |"))&&/text-align:center/.test(f("| a |\n|:---:|\n| x |"))&&!/<script/.test(f("| <script>x</script> |\n|---|\n| y |"))&&f("2 * 3 * 4")==="2 * 3 * 4";
  if(!ok){console.error("FAIL - overlay tables/italics:",h.slice(0,300));process.exitCode=1}else console.log("ok - overlay renders tables and italics, stays safe"); }
// live view keeps a short rolling memory of the last seconds and shows Sam the motion (scrolling, clicking) with the sharp current frame
{ const a=js.indexOf("const RING_MAX"),b=js.indexOf("async function tickRing"); const f=new Function(js.slice(a,b)+";return {RING_MAX,RING_MS,STRIP_FRAMES,stripLayout}")();
  const L=f.stripLayout(8,1600,0.625);
  const ok=f.RING_MAX>=f.STRIP_FRAMES&&f.RING_MS<=500&&f.STRIP_FRAMES===8&&L.n===8&&L.tw===200&&L.th===125&&f.stripLayout(0,1600).n===1
    &&/ringTimer = setInterval\(tickRing/.test(js)&&/clearInterval\(ringTimer\)/.test(js)&&/liveShot\(sendText\)/.test(js)&&/oldest on the left/.test(js)&&!/live\.frame \|\| await liveFrame\(true\)/.test(js);
  if(!ok){console.error("FAIL - live motion strip");process.exitCode=1}else console.log("ok - live view sends a fresh frame plus the last seconds of motion"); }

// captures take turns: the half-second ticks wait for a running capture, and the desktop app serialises + retries once
{ const m=fs.readFileSync(__dirname+"/../desktop/main.js","utf8");
  const ok=/capBusy\+\+/.test(js)&&/finally \{ capBusy--; \}/.test(js)&&/capBusy\) return; const l = live/.test(js)&&/const capLock = fn =>/.test(m)&&/capLock\(async \(\) => \(await grab\(\)\) \|\| \(await sleep\(180\), await grab\(\)\)\)/.test(m);
  if(!ok){console.error("FAIL - capture serialisation");process.exitCode=1}else console.log("ok - screen captures take turns and retry once"); }

// no blind answers: if the live frame can't be taken, the question is kept and Sam is not asked to guess
{ const ok=/if \(!ls && \(forcedLive \|\| liveMode === 'live' \|\| NEEDS_SCREEN\.test\(text\)\)\) \{ add\('s err', 'I couldn[^\n]*so I won[^\n]*guess/.test(js);
  if(!ok){console.error("FAIL - no blind screen answers");process.exitCode=1}else console.log("ok - a failed capture never turns into a guessed answer"); }
// the overlay must come up over other apps and desktops every time (macOS forgets it when Ezer isn't the active app)
{ const m = require("fs").readFileSync(require("path").join(__dirname, "..", "desktop", "main.js"), "utf8");
  const ok = /function overlayEverywhere/.test(m) && /visibleOnFullScreen: true/.test(m) && (m.match(/overlayEverywhere\(\)/g) || []).length >= 4 && /app\.dock\.show\(\)/.test(m);
  if (!ok) { console.error("FAIL - overlay not re-asserted on every show"); process.exitCode = 1; } else console.log("ok - overlay re-asserts all-desktops/on-top each time it shows"); }
