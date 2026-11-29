// Server-side OpenAI Image API integration and per-user image metadata.
const fs=require("fs"),path=require("path"),crypto=require("crypto"),OpenAI=require("openai");
const {db,DATA_DIR}=require("./db");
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
function getClient(){const key=(process.env.EZER_IMAGE_API_KEY||process.env.OPENAI_API_KEY||"").trim();if(!isKeyValid(key))return null;if(!client||client.apiKey!==key)client=new OpenAI({apiKey:key});return client}
function storageDir(){return path.resolve(process.env.EZER_IMAGE_STORAGE_DIR||path.join(DATA_DIR,"generated-images"))}
function safeSize(s){return ["1024x1024","1536x1024","1024x1536"].includes(s)?s:"1024x1024"}
async function persist(userId,prompt,size,data){const dir=storageDir();await fs.promises.mkdir(dir,{recursive:true});const filename=crypto.randomBytes(18).toString("hex")+".png",file=path.join(dir,filename);await fs.promises.writeFile(file,data,{flag:"wx",mode:0o600});try{const aid=await db.insert("INSERT INTO media_assets(user_id,filename,prompt,size,mime_type) VALUES(?,?,?,?,?)",userId,filename,prompt,size,"image/png");return db.get("SELECT id,prompt,size,mime_type,created_at FROM media_assets WHERE id=? AND user_id=?",aid,userId)}catch(e){await fs.promises.unlink(file).catch(()=>{});throw e}}
async function generate({userId,prompt,size}){const api=getClient();if(!api)throw Object.assign(new Error("Image generation isn't connected yet or the API key is invalid. Check EZER_IMAGE_API_KEY or OPENAI_API_KEY on the server."),{status:503});const key=(process.env.EZER_IMAGE_API_KEY||process.env.OPENAI_API_KEY||"").trim();try{const result=await api.images.generate({model:model(),prompt,size:safeSize(size),n:1});const b64=result.data&&result.data[0]&&result.data[0].b64_json;if(!b64)throw new Error("The image provider returned no image. No credits were charged.");return persist(userId,prompt,safeSize(size),Buffer.from(b64,"base64"))}catch(e){if(e.status===401||/invalid|incorrect.*api key|authentication/i.test(e.message)){if(key)knownBadKeys.add(key);throw Object.assign(new Error("Image generation failed because the API key is invalid. Check EZER_IMAGE_API_KEY or OPENAI_API_KEY."),{status:503})}throw e}}
async function edit({userId,prompt,size,file}){const api=getClient();if(!api)throw Object.assign(new Error("Image editing isn't connected yet or the API key is invalid. Check EZER_IMAGE_API_KEY or OPENAI_API_KEY on the server."),{status:503});const key=(process.env.EZER_IMAGE_API_KEY||process.env.OPENAI_API_KEY||"").trim();try{const toFile=require("openai/uploads").toFile,input=await toFile(file.buffer,file.originalname||"upload.png",{type:file.mimetype}),result=await api.images.edit({model:model(),image:input,prompt,size:safeSize(size),n:1}),b64=result.data&&result.data[0]&&result.data[0].b64_json;if(!b64)throw new Error("The image provider returned no edited image. No credits were charged.");return persist(userId,prompt,safeSize(size),Buffer.from(b64,"base64"))}catch(e){if(e.status===401||/invalid|incorrect.*api key|authentication/i.test(e.message)){if(key)knownBadKeys.add(key);throw Object.assign(new Error("Image editing failed because the API key is invalid. Check EZER_IMAGE_API_KEY or OPENAI_API_KEY."),{status:503})}throw e}}
async function list(u){return db.all("SELECT id,prompt,size,mime_type,created_at FROM media_assets WHERE user_id=? ORDER BY id DESC LIMIT 60",u)}
async function get(u,a){return db.get("SELECT id,filename,prompt,size,mime_type,created_at FROM media_assets WHERE id=? AND user_id=?",a,u)}
async function remove(u,a){const row=await get(u,a);if(!row)return false;await db.run("DELETE FROM media_assets WHERE id=? AND user_id=?",a,u);await fs.promises.unlink(path.join(storageDir(),row.filename)).catch(()=>{});return true}
async function read(row){return fs.promises.readFile(path.join(storageDir(),row.filename))}
module.exports={getClient,model,generate,edit,list,get,remove,read,storageDir};
