// Server-side OpenAI Image API integration and per-user image metadata.
const fs=require("fs"),path=require("path"),crypto=require("crypto"),OpenAI=require("openai");
const {db,DATA_DIR}=require("./db");
const store=require("./image-store");
let client=null;
const knownBadKeys=new Set();
const model=()=>process.env.EZER_IMAGE_MODEL||"gpt-image-1";
function isKeyValid(key){
  if(!key)return false;
  const k=key.trim();
  if(!k||/replace_with/i.test(k))return false;
  if(/^(Sam_AI_GPT|YOUR_.*KEY|API_KEY_HERE|sk-replace.*)$/i.test(k))return false;
  if(k.length<10||/\s/.test(k))return false;
  if(knownBadKeys.has(k))return false;
  try{
    const ai=require("./ai");
    const openaiKey=(process.env.OPENAI_API_KEY||"").trim();
    if(k===openaiKey){
      const status=ai.providerStatus()?.openai;
      if(status&&status.key==="invalid")return false;
    }
  }catch(e){}
  return true;
}
function getClient(){const key=(process.env.EZER_IMAGE_API_KEY||process.env.OPENAI_API_KEY||"").trim();if(!isKeyValid(key))return null;if(client&&client.__fake)return client;if(!client||client.apiKey!==key)client=new OpenAI({apiKey:key});return client}
function storageDir(){return path.resolve(process.env.EZER_IMAGE_STORAGE_DIR||path.join(DATA_DIR,"generated-images"))}
function safeSize(s){return ["1024x1024","1536x1024","1024x1536"].includes(s)?s:"1024x1024"}
const STYLES=Object.freeze({
  auto:{label:"Auto",suffix:""},
  photo:{label:"Photorealistic",suffix:"photorealistic photography, crisp focus, natural lighting, rich fine detail"},
  logo:{label:"Logo & Vector",suffix:"clean modern vector logo design, crisp sharp edges, balanced centered composition, professional graphic design"},
  illustration:{label:"Illustration",suffix:"detailed digital illustration, expressive brushwork, rich cohesive color palette"},
  "3d":{label:"3D Render",suffix:"high-detail 3D render, studio global illumination, smooth realistic materials, sharp depth"},
  anime:{label:"Anime",suffix:"vibrant anime key visual style, clean lineart, dramatic expressive lighting"},
  cinematic:{label:"Cinematic",suffix:"cinematic film still, dramatic lighting, shallow depth of field, rich color grading"},
  minimal:{label:"Minimalist",suffix:"clean minimalist aesthetic, generous negative space, crisp modern composition"}
});
function safeStyle(s){const k=String(s||"auto").trim().toLowerCase();return Object.prototype.hasOwnProperty.call(STYLES,k)?k:"auto"}
function safeQuality(q){return String(q||"").trim().toLowerCase()==="hd"?"hd":"fast"}
function applyStyle(prompt,style){const clean=String(prompt||"").trim();const spec=STYLES[safeStyle(style)];if(!spec||!spec.suffix)return clean;return `${clean}, ${spec.suffix}`.slice(0,2000)}
function sanitizeDetail(s){return String(s||"").replace(/sk-[A-Za-z0-9_-]{10,}/g,"sk-***").replace(/AIza[A-Za-z0-9_-]{10,}/g,"AIza***").replace(/key=[^&\s"]+/gi,"key=***").replace(/\s+/g," ").trim().slice(0,400)}
function extForMime(m){return m==="image/jpeg"||m==="image/jpg"?".jpg":m==="image/webp"?".webp":m==="image/gif"?".gif":".png"}
function cleanMime(m){return /^image\/(png|jpeg|webp)$/i.test(String(m||""))?String(m).toLowerCase():"image/png"}
function uploadName(file){const ext=extForMime(file?.mimetype);const base=String(file?.originalname||"upload").replace(/\.[^.]+$/,"").replace(/[^A-Za-z0-9_-]+/g,"_").slice(0,40)||"upload";return base+ext}
const wantsTransparentBg=p=>/\b(remove|erase|delete|strip|clear)\s+(the\s+|all\s+)?background\b|\btransparent\s+background\b|\bno\s+background\b/i.test(String(p||""));
const isSafetyBlock=e=>e&&((e.status===400||e.status===422)&&/safety|content_policy|moderation|policy|blocked by.*safety/i.test(String(e.message||"")));
async function persist(userId,prompt,size,data,mimeType="image/png"){const mime=cleanMime(mimeType),ext=extForMime(mime),dir=storageDir();await fs.promises.mkdir(dir,{recursive:true});const filename=crypto.randomBytes(18).toString("hex")+ext,file=path.join(dir,filename);await fs.promises.writeFile(file,data,{flag:"wx",mode:0o600});try{const aid=await db.insert("INSERT INTO media_assets(user_id,filename,prompt,size,mime_type) VALUES(?,?,?,?,?)",userId,filename,prompt,safeSize(size),mime);const kept=await store.save(userId,filename,data).catch(e=>{console.warn("[ezer] picture not saved to the database:",e.message);return false});return Object.assign({},await db.get("SELECT id,prompt,size,mime_type,created_at FROM media_assets WHERE id=? AND user_id=?",aid,userId),{kept})}catch(e){await fs.promises.unlink(file).catch(()=>{});throw e}}
async function bytesFromOpenai(result){const item=result&&result.data&&result.data[0];if(item&&item.b64_json)return Buffer.from(item.b64_json,"base64");if(item&&item.url){const r=await fetch(item.url,{signal:AbortSignal.timeout(30000)});if(r.ok)return Buffer.from(await r.arrayBuffer())}return null}
async function openaiGenerate({userId,prompt,modelPrompt,size,quality}){const api=getClient();if(!api)throw Object.assign(new Error("Image generation isn't connected yet or the API key is invalid. Check EZER_IMAGE_API_KEY or OPENAI_API_KEY on the server."),{status:503});const key=(process.env.EZER_IMAGE_API_KEY||process.env.OPENAI_API_KEY||"").trim(),m=model(),sz=safeSize(size),q=safeQuality(quality),p=modelPrompt||prompt;try{const baseReq={model:m,prompt:p,size:sz,n:1};let result;if(/^gpt-image/i.test(m)&&q==="hd"){try{result=await api.images.generate({...baseReq,quality:"high"})}catch(qe){if(qe.status===400&&/quality|unknown parameter|unsupported/i.test(String(qe.message||""))){result=await api.images.generate(baseReq)}else throw qe}}else{result=await api.images.generate(baseReq)}const buf=await bytesFromOpenai(result);if(!buf)throw Object.assign(new Error("The image provider returned no image. No credits were charged."),{status:502});return persist(userId,prompt,sz,buf,"image/png")}catch(e){if(e.status===401||/invalid|incorrect.*api key|authentication/i.test(e.message)){if(key)knownBadKeys.add(key);throw Object.assign(new Error("Image generation failed because the API key is invalid. Check EZER_IMAGE_API_KEY or OPENAI_API_KEY."),{status:503,detail:sanitizeDetail(e.message)})}throw e}}
async function openaiEdit({userId,prompt,size,file,quality}){const api=getClient();if(!api)throw Object.assign(new Error("Image editing isn't connected yet or the API key is invalid. Check EZER_IMAGE_API_KEY or OPENAI_API_KEY on the server."),{status:503});const key=(process.env.EZER_IMAGE_API_KEY||process.env.OPENAI_API_KEY||"").trim(),m=model(),sz=safeSize(size),q=safeQuality(quality);try{const toFile=require("openai/uploads").toFile;const mime=/^image\/(png|jpeg|webp)$/i.test(String(file?.mimetype||""))?file.mimetype:"image/png";const makeInput=()=>toFile(file.buffer,uploadName({...file,mimetype:mime}),{type:mime});const baseReq={model:m,image:await makeInput(),prompt,size:sz,n:1};const extra={};if(/^gpt-image/i.test(m)&&wantsTransparentBg(prompt))extra.background="transparent";if(/^gpt-image/i.test(m)&&q==="hd")extra.quality="high";let result;if(Object.keys(extra).length){try{result=await api.images.edit({...baseReq,...extra})}catch(optErr){if(optErr.status===400&&/background|quality|unknown parameter|unsupported/i.test(String(optErr.message||""))){result=await api.images.edit({...baseReq,image:await makeInput()})}else throw optErr}}else{result=await api.images.edit(baseReq)}const buf=await bytesFromOpenai(result);if(!buf)throw Object.assign(new Error("The image provider returned no edited image. No credits were charged."),{status:502});return persist(userId,prompt,sz,buf,"image/png")}catch(e){if(e.status===401||/invalid|incorrect.*api key|authentication/i.test(e.message)){if(key)knownBadKeys.add(key);throw Object.assign(new Error("Image editing failed because the API key is invalid. Check EZER_IMAGE_API_KEY or OPENAI_API_KEY."),{status:503,detail:sanitizeDetail(e.message)})}throw e}}

// ---- Which provider makes the picture.
// New square pictures try Cloudflare first (free daily allocation). Otherwise, in auto mode: OpenAI (if key/credits) -> Gemini (if GEMINI_API_KEY) -> Cloudflare Workers AI (if CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID).
// Or pin one directly via EZER_IMAGE_PROVIDER=openai|gemini|cloudflare.
const gem=require("./image-gemini");
const cf=require("./image-cloudflare");
let openaiDownUntil=0;
let geminiDownUntil=0;
const pinnedProvider=()=>{const v=(process.env.EZER_IMAGE_PROVIDER||"auto").trim().toLowerCase();return v==="google"||v==="google-ai-studio"?"gemini":v};
const wantsGemini=()=>pinnedProvider()==="gemini";
const wantsCloudflare=()=>pinnedProvider()==="cloudflare";
const openaiOnly=()=>pinnedProvider()==="openai";
const noCredits=e=>e&&(e.status===429||e.status===402||/credit|quota|billing|insufficient/i.test(String(e.message||"")));
const openaiLastingFail=e=>noCredits(e)||(e&&(e.status===401||e.status===403||e.status===404||e.status===503||/organization must be verified|model.*not found|does not have access/i.test(String(e.message||""))));
const geminiLastingFail=e=>e&&(e.quota===true||e.status===503||e.rawStatus===401||e.rawStatus===403||e.upstream===401||e.upstream===403||/quota|limit: 0|billing|free.?tier|api key not valid/i.test(String(e.detail||e.message||"")));
const listedGeminiModels=()=>{try{return require("./ai").keyModelIds("gemini")}catch{return null}};
const providers=()=>({openai:!!getClient()&&Date.now()>=openaiDownUntil,gemini:gem.available()&&Date.now()>=geminiDownUntil,cloudflare:cf.available()});
function configured(){return !!getClient()||gem.available()||cf.available()}
function activeModel(){
  const p=providers();
  if(wantsCloudflare())return cf.model(false);
  if(wantsGemini())return gem.model(listedGeminiModels());
  if(openaiOnly()||p.openai)return model();
  if(p.gemini)return gem.model(listedGeminiModels());
  if(p.cloudflare)return cf.model(false);
  return model();
}
async function viaGemini(userId,prompt,modelPrompt,size,file,quality){
  const q=safeQuality(quality);
  const out=await gem.run({
    prompt:modelPrompt||prompt,
    size:size?safeSize(size):null,
    image:file?{buffer:file.buffer,mime:file.mimetype}:null,
    quality:q,
    transparent:wantsTransparentBg(prompt),
    listedIds:listedGeminiModels()
  });
  const a=await persist(userId,prompt,safeSize(size),out.data||out.buffer,out.mime||"image/png");
  return Object.assign({},a,{provider:"gemini",via_model:out.model});
}
async function viaCloudflare(userId,prompt,modelPrompt,size,file,quality){const out=await cf.run({prompt:modelPrompt||prompt,size:size?safeSize(size):null,image:file?{buffer:file.buffer,mime:file.mimetype}:null,quality:safeQuality(quality)});const a=await persist(userId,prompt,safeSize(size),out.data,out.mime||"image/png");return Object.assign({},a,{provider:"cloudflare",via_model:out.model})}
async function viaOpenai(fn,args){const a=await fn(args);return Object.assign({},a,{provider:"openai",via_model:model()})}
async function make(kind,args){
  const t0=Date.now();
  const q=safeQuality(args.quality);
  const st=kind==="generate"?safeStyle(args.style):"auto";
  const modelPrompt=kind==="generate"?applyStyle(args.prompt,st):args.prompt;
  const finish=res=>Object.assign({},res,{elapsed_ms:Date.now()-t0,quality:q,style:st});
  const p=providers(),o=kind==="edit"?openaiEdit:openaiGenerate;
  const reqProv=String(args.provider||"").trim().toLowerCase();
  const pin=(reqProv==="gemini"||reqProv==="google"||reqProv==="google-ai-studio")?"gemini":(reqProv==="openai"||reqProv==="cloudflare")?reqProv:pinnedProvider();
  const details=[];
  let lastErr=null;

  if(pin==="cloudflare"){
    return finish(await viaCloudflare(args.userId,args.prompt,modelPrompt,args.size,kind==="edit"?args.file:null,q));
  }
  if(pin==="gemini"){
    return finish(await viaGemini(args.userId,args.prompt,modelPrompt,args.size,kind==="edit"?args.file:null,q));
  }

  // New square pictures: the free option first. A safety block stops here; any other failure moves on to the paid ones.
  let triedCloudflare=false;
  if(kind==="generate"&&pin==="auto"&&safeSize(args.size)==="1024x1024"&&cf.available()){
    triedCloudflare=true;
    try{return finish(await viaCloudflare(args.userId,args.prompt,modelPrompt,args.size,null,q))}
    catch(e){
      const d=e.detail||`cloudflare: ${e.status||"err"} ${sanitizeDetail(e.message)}`;
      if(e.status===422||(!p.openai&&!p.gemini)){e.detail=d;throw e}
      details.push(d);lastErr=e;
      console.warn(`[ezer] free picture failed (${d}), trying the paid providers`);
    }
  }
  const cfLeft=cf.available()&&!triedCloudflare;

  // 1. OpenAI (auto or pinned to openai)
  if(p.openai||pin==="openai"){
    try{return finish(await viaOpenai(o,{...args,modelPrompt,quality:q}))}
    catch(e){
      const d=`openai(${model()}): ${e.status||"err"} ${sanitizeDetail(e.detail||e.message)}`;
      details.push(d);
      lastErr=e;
      if(isSafetyBlock(e)){
        throw Object.assign(new Error("That picture can't be made (it was blocked by the image safety filter). No credits were charged."),{status:422,detail:d});
      }
      if(pin==="openai"||(!p.gemini&&!cfLeft)){
        e.detail=details.join(" | ").slice(0,900);
        if(!e.status)e.status=502;
        throw e;
      }
      if(openaiLastingFail(e))openaiDownUntil=Date.now()+30*60*1000;
      console.warn(`[ezer] OpenAI image ${kind} failed (${d}), trying next provider`);
    }
  }

  // 2. Gemini fallback (skipped while in 30-min cooldown after quota/auth failure)
  if(p.gemini){
    try{
      return finish(await viaGemini(args.userId,args.prompt,modelPrompt,args.size,kind==="edit"?args.file:null,q));
    }catch(ge){
      const d=String(ge.detail||`gemini: ${ge.status||"err"} ${sanitizeDetail(ge.message)}`).slice(0,220);
      details.push(d);
      lastErr=ge;
      if(geminiLastingFail(ge))geminiDownUntil=Date.now()+30*60*1000;
      if(ge.status===422||!cfLeft){
        ge.detail=details.join(" | ").slice(0,900);
        throw ge;
      }
      console.warn(`[ezer] Gemini image ${kind} failed (${d}), falling back to Cloudflare Workers AI`);
    }
  }

  // 3. Cloudflare Workers AI fallback
  if(cfLeft){
    try{
      return finish(await viaCloudflare(args.userId,args.prompt,modelPrompt,args.size,kind==="edit"?args.file:null,q));
    }catch(ce){
      const d=String(ce.detail||`cloudflare: ${ce.status||"err"} ${sanitizeDetail(ce.message)}`).slice(0,360);
      details.push(d);
      ce.detail=details.join(" | ").slice(0,900);
      throw ce;
    }
  }

  if(lastErr){
    lastErr.detail=details.join(" | ").slice(0,900);
    throw lastErr;
  }
  throw Object.assign(new Error("Image generation isn't connected yet or the API key is invalid. Check EZER_IMAGE_API_KEY, OPENAI_API_KEY, GEMINI_API_KEY, or CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID on the server."),{status:503});
}
const generate=args=>make("generate",args), edit=args=>make("edit",args);
async function list(u){return db.all("SELECT id,prompt,size,mime_type,created_at FROM media_assets WHERE user_id=? ORDER BY id DESC LIMIT 60",u)}
async function get(u,a){return db.get("SELECT id,filename,prompt,size,mime_type,created_at FROM media_assets WHERE id=? AND user_id=?",a,u)}
async function remove(u,a){const row=await get(u,a);if(!row)return false;await db.run("DELETE FROM media_assets WHERE id=? AND user_id=?",a,u);await fs.promises.unlink(path.join(storageDir(),row.filename)).catch(()=>{});await store.remove(row.filename);return true}
// After a restart the disk copy is gone: fetch it from the database once, then put it back on disk.
async function read(row){const file=path.join(storageDir(),row.filename);try{return await fs.promises.readFile(file)}catch(e){const data=await store.load(row.filename);if(!data)throw e;await fs.promises.mkdir(storageDir(),{recursive:true}).then(()=>fs.promises.writeFile(file,data)).catch(()=>{});return data}}
module.exports={getClient,model,activeModel,configured,providers,generate,edit,list,get,remove,read,storageDir,STYLES,safeStyle,safeQuality,applyStyle,_resetCooldown:()=>{openaiDownUntil=0;geminiDownUntil=0;cf._resetCooldown()},_setClient:c=>{client=c}};
