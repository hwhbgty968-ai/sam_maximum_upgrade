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
function sanitizeDetail(s){return String(s||"").replace(/sk-[A-Za-z0-9_-]{10,}/g,"sk-***").replace(/AIza[A-Za-z0-9_-]{10,}/g,"AIza***").replace(/key=[^&\s"]+/gi,"key=***").replace(/\s+/g," ").trim().slice(0,400)}
function extForMime(m){return m==="image/jpeg"||m==="image/jpg"?".jpg":m==="image/webp"?".webp":m==="image/gif"?".gif":".png"}
function cleanMime(m){return /^image\/(png|jpeg|webp)$/i.test(String(m||""))?String(m).toLowerCase():"image/png"}
function uploadName(file){const ext=extForMime(file?.mimetype);const base=String(file?.originalname||"upload").replace(/\.[^.]+$/,"").replace(/[^A-Za-z0-9_-]+/g,"_").slice(0,40)||"upload";return base+ext}
const wantsTransparentBg=p=>/\b(remove|erase|delete|strip|clear)\s+(the\s+|all\s+)?background\b|\btransparent\s+background\b|\bno\s+background\b/i.test(String(p||""));
const isSafetyBlock=e=>e&&((e.status===400||e.status===422)&&/safety|content_policy|moderation|policy|blocked by.*safety/i.test(String(e.message||"")));
async function persist(userId,prompt,size,data,mimeType="image/png"){const mime=cleanMime(mimeType),ext=extForMime(mime),dir=storageDir();await fs.promises.mkdir(dir,{recursive:true});const filename=crypto.randomBytes(18).toString("hex")+ext,file=path.join(dir,filename);await fs.promises.writeFile(file,data,{flag:"wx",mode:0o600});try{const aid=await db.insert("INSERT INTO media_assets(user_id,filename,prompt,size,mime_type) VALUES(?,?,?,?,?)",userId,filename,prompt,safeSize(size),mime);const kept=await store.save(userId,filename,data).catch(e=>{console.warn("[ezer] picture not saved to the database:",e.message);return false});return Object.assign({},await db.get("SELECT id,prompt,size,mime_type,created_at FROM media_assets WHERE id=? AND user_id=?",aid,userId),{kept})}catch(e){await fs.promises.unlink(file).catch(()=>{});throw e}}
async function bytesFromOpenai(result){const item=result&&result.data&&result.data[0];if(item&&item.b64_json)return Buffer.from(item.b64_json,"base64");if(item&&item.url){const r=await fetch(item.url,{signal:AbortSignal.timeout(30000)});if(r.ok)return Buffer.from(await r.arrayBuffer())}return null}
async function openaiGenerate({userId,prompt,size}){const api=getClient();if(!api)throw Object.assign(new Error("Image generation isn't connected yet or the API key is invalid. Check EZER_IMAGE_API_KEY or OPENAI_API_KEY on the server."),{status:503});const key=(process.env.EZER_IMAGE_API_KEY||process.env.OPENAI_API_KEY||"").trim();try{const result=await api.images.generate({model:model(),prompt,size:safeSize(size),n:1});const buf=await bytesFromOpenai(result);if(!buf)throw Object.assign(new Error("The image provider returned no image. No credits were charged."),{status:502});return persist(userId,prompt,safeSize(size),buf,"image/png")}catch(e){if(e.status===401||/invalid|incorrect.*api key|authentication/i.test(e.message)){if(key)knownBadKeys.add(key);throw Object.assign(new Error("Image generation failed because the API key is invalid. Check EZER_IMAGE_API_KEY or OPENAI_API_KEY."),{status:503,detail:sanitizeDetail(e.message)})}throw e}}
async function openaiEdit({userId,prompt,size,file}){const api=getClient();if(!api)throw Object.assign(new Error("Image editing isn't connected yet or the API key is invalid. Check EZER_IMAGE_API_KEY or OPENAI_API_KEY on the server."),{status:503});const key=(process.env.EZER_IMAGE_API_KEY||process.env.OPENAI_API_KEY||"").trim(),m=model(),sz=safeSize(size);try{const toFile=require("openai/uploads").toFile;const mime=/^image\/(png|jpeg|webp)$/i.test(String(file?.mimetype||""))?file.mimetype:"image/png";const makeInput=()=>toFile(file.buffer,uploadName({...file,mimetype:mime}),{type:mime});const baseReq={model:m,image:await makeInput(),prompt,size:sz,n:1};let result;if(/^gpt-image/i.test(m)&&wantsTransparentBg(prompt)){try{result=await api.images.edit({...baseReq,background:"transparent"})}catch(bgErr){if(bgErr.status===400&&/background|unknown parameter|unsupported/i.test(String(bgErr.message||""))){result=await api.images.edit({...baseReq,image:await makeInput()})}else throw bgErr}}else{result=await api.images.edit(baseReq)}const buf=await bytesFromOpenai(result);if(!buf)throw Object.assign(new Error("The image provider returned no edited image. No credits were charged."),{status:502});return persist(userId,prompt,sz,buf,"image/png")}catch(e){if(e.status===401||/invalid|incorrect.*api key|authentication/i.test(e.message)){if(key)knownBadKeys.add(key);throw Object.assign(new Error("Image editing failed because the API key is invalid. Check EZER_IMAGE_API_KEY or OPENAI_API_KEY."),{status:503,detail:sanitizeDetail(e.message)})}throw e}}

// ---- Which provider makes the picture. OpenAI first (if it has a key and credits), Gemini when OpenAI can't (no credits/key/org verification/edit error), or by EZER_IMAGE_PROVIDER=openai|gemini.
const gem=require("./image-gemini");
const cf=require("./image-cloudflare");
let cfDownUntil=0;
const cfChosen=()=>["","auto","cloudflare"].includes((process.env.EZER_IMAGE_PROVIDER||"").toLowerCase());
const cfUp=()=>cfChosen()&&cf.available()&&Date.now()>=cfDownUntil;
let openaiDownUntil=0;
const wantsGemini=()=>{const p=(process.env.EZER_IMAGE_PROVIDER||"auto").toLowerCase();return p==="gemini"};
const openaiOnly=()=>(process.env.EZER_IMAGE_PROVIDER||"").toLowerCase()==="openai";
const noCredits=e=>e&&(e.status===429||e.status===402||/credit|quota|billing|insufficient/i.test(String(e.message||"")));
const openaiLastingFail=e=>noCredits(e)||(e&&(e.status===401||e.status===403||e.status===404||e.status===503||/organization must be verified|model.*not found|does not have access/i.test(String(e.message||""))));
const listedGeminiModels=()=>{try{return require("./ai").keyModelIds("gemini")}catch{return null}};
const providers=()=>({cloudflare:cfUp(),openai:!!getClient()&&Date.now()>=openaiDownUntil,gemini:gem.available()});
function configured(){return !!getClient()||gem.available()||cf.available()}
function activeModel(){const p=providers();if(p.cloudflare)return cf.MODEL.split("/").pop();return (wantsGemini()||(!p.openai&&p.gemini))?gem.model(listedGeminiModels()):model()}
async function viaGemini(userId,prompt,size,file){const out=await gem.run({prompt,size:size?safeSize(size):null,image:file?{buffer:file.buffer,mime:file.mimetype}:null,listedIds:listedGeminiModels()});const a=await persist(userId,prompt,safeSize(size),out.data,out.mime||"image/png");return Object.assign({},a,{provider:"gemini",via_model:out.model})}
async function viaOpenai(fn,args){const a=await fn(args);return Object.assign({},a,{provider:"openai",via_model:model()})}
// New square pictures try Cloudflare's free allocation first; everything else, and any failure there except a safety
// block, goes to the paid providers.
async function make(kind,args){
  let cfError=null;
  if(kind==="generate"&&safeSize(args.size)==="1024x1024"&&cfUp()){
    try{const out=await cf.run({prompt:args.prompt});const a=await persist(args.userId,args.prompt,"1024x1024",out.data,out.mime);return Object.assign({},a,{provider:"cloudflare",via_model:out.model})}
    catch(e){
      if(e.final)throw e;
      cfError=e;if([429,503].includes(e.status))cfDownUntil=Date.now()+10*60*1000;
      console.warn(`[ezer] free picture failed (${sanitizeDetail(e.detail||e.message)})`);
      if(!getClient()&&!gem.available())throw e;
    }
  }
  try{return await makePaid(kind,args)}
  catch(e){if(cfError&&!e.final)e.detail=[cfError.detail||sanitizeDetail(cfError.message),e.detail||sanitizeDetail(e.message)].join(" | ").slice(0,900);throw e}
}
async function makePaid(kind,args){
  const p=providers(),o=kind==="edit"?openaiEdit:openaiGenerate;
  let openaiErrDetail=null;
  if(!wantsGemini()&&(p.openai||openaiOnly())){
    try{return await viaOpenai(o,args)}
    catch(e){
      openaiErrDetail=`openai(${model()}): ${e.status||"err"} ${sanitizeDetail(e.detail||e.message)}`;
      if(isSafetyBlock(e)){
        const se=Object.assign(new Error("That picture can't be made (it was blocked by the image safety filter). No credits were charged."),{status:422,detail:openaiErrDetail});
        throw se;
      }
      if(openaiOnly()||!gem.available()){
        e.detail=e.detail||openaiErrDetail;
        if(!e.status)e.status=502;
        throw e;
      }
      if(openaiLastingFail(e))openaiDownUntil=Date.now()+30*60*1000;
      console.warn(`[ezer] OpenAI image ${kind} failed (${openaiErrDetail}), falling back to Gemini`);
    }
  }
  if(!gem.available())throw Object.assign(new Error("Image generation isn't connected yet or the API key is invalid. Check EZER_IMAGE_API_KEY, OPENAI_API_KEY or GEMINI_API_KEY on the server."),{status:503});
  try{
    return await viaGemini(args.userId,args.prompt,args.size,kind==="edit"?args.file:null);
  }catch(ge){
    if(openaiErrDetail)ge.detail=[openaiErrDetail,ge.detail||`gemini: ${ge.status||"err"} ${sanitizeDetail(ge.message)}`].join(" | ").slice(0,900);
    throw ge;
  }
}
const generate=args=>make("generate",args), edit=args=>make("edit",args);
async function list(u){return db.all("SELECT id,prompt,size,mime_type,created_at FROM media_assets WHERE user_id=? ORDER BY id DESC LIMIT 60",u)}
async function get(u,a){return db.get("SELECT id,filename,prompt,size,mime_type,created_at FROM media_assets WHERE id=? AND user_id=?",a,u)}
async function remove(u,a){const row=await get(u,a);if(!row)return false;await db.run("DELETE FROM media_assets WHERE id=? AND user_id=?",a,u);await fs.promises.unlink(path.join(storageDir(),row.filename)).catch(()=>{});await store.remove(row.filename);return true}
async function read(row){try{return await fs.promises.readFile(path.join(storageDir(),row.filename))}catch(e){const data=await store.load(row.filename);if(!data)throw e;return data}}
module.exports={getClient,model,activeModel,configured,providers,generate,edit,list,get,remove,read,storageDir,_resetCooldown:()=>{openaiDownUntil=0;cfDownUntil=0},_setClient:c=>{client=c}};
