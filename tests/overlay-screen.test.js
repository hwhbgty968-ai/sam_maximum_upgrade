const assert=require("assert"),fs=require("fs"),R=require("../lib/ezer-research.js");
let n=0;const t=(a,f)=>{try{f();n++;console.log("ok -",a)}catch(e){console.error("FAIL -",a,e.message);process.exitCode=1}};
t("on-screen questions are recognised",()=>{for(const q of["what is the answer","give me the answer to my next question","solve this","explain this error","next question","summarise it","what am I looking at","fix this","answer"])assert(R.isScreenQuestion(q),q)});
t("ordinary questions are not",()=>{for(const q of["what is photosynthesis","who was the first president of the usa","what is the capital of france","how do I make x the subject of 2x = 5y","tell me about black holes"])assert(!R.isScreenQuestion(q),q)});
t("server skips Wikipedia/web lookups for on-screen questions and tells the model it cannot watch the screen on its own",()=>{const s=fs.readFileSync(__dirname+"/../server.js","utf8");
 assert(/const onScreenAsk = !!req\.body\.screenAware && ezerResearch\.isScreenQuestion\(asked\)/.test(s));assert(/searchOn && !onScreenAsk && ezerResearch\.wantsKnowledge/.test(s));assert(/cannot watch the screen on your own/.test(s))});
console.log(n+" passed");
