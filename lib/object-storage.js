// Tiny S3-compatible client (AWS Signature V4, path-style) with no dependencies. Built for Neon Object Storage,
// works with any S3 endpoint. Configure with NEON_STORAGE_ENDPOINT / _BUCKET / _KEY / _SECRET (_REGION optional).
const crypto = require("crypto");
const https = require("https");
const http = require("http");

const sha = d => crypto.createHash("sha256").update(d).digest("hex");
const hmac = (k, d) => crypto.createHmac("sha256", k).update(d).digest();
const enc = s => encodeURIComponent(s).replace(/[!'()*]/g, c => "%" + c.charCodeAt(0).toString(16).toUpperCase());

function config(env = process.env) {
  const c = { endpoint: (env.NEON_STORAGE_ENDPOINT || "").replace(/\/+$/, ""), bucket: env.NEON_STORAGE_BUCKET || "", key: env.NEON_STORAGE_KEY || "", secret: env.NEON_STORAGE_SECRET || "", region: env.NEON_STORAGE_REGION || "us-east-1" };
  c.enabled = !!(c.endpoint && c.bucket && c.key && c.secret);
  return c;
}

// Returns the headers to send. `now` is injectable so the signature can be checked against AWS's published example.
function sign({ method, host, path, query = "", headers = {}, body = "", key, secret, region, service = "s3", now = new Date(), payloadHash }) {
  const amz = now.toISOString().replace(/[:-]|\.\d{3}/g, ""), day = amz.slice(0, 8);
  const ph = payloadHash || sha(body);
  const h = { ...Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v).trim()])), host, "x-amz-content-sha256": ph, "x-amz-date": amz };
  const names = Object.keys(h).sort();
  const canon = [method, path, query, names.map(n => n + ":" + h[n] + "\n").join(""), names.join(";"), ph].join("\n");
  const scope = `${day}/${region}/${service}/aws4_request`;
  const sts = ["AWS4-HMAC-SHA256", amz, scope, sha(canon)].join("\n");
  const k = hmac(hmac(hmac(hmac("AWS4" + secret, day), region), service), "aws4_request");
  const signature = crypto.createHmac("sha256", k).update(sts).digest("hex");
  h.authorization = `AWS4-HMAC-SHA256 Credential=${key}/${scope}, SignedHeaders=${names.join(";")}, Signature=${signature}`;
  return { headers: h, signature };
}

function client(cfg = config()) {
  if (!cfg.enabled) throw new Error("Object storage isn't configured (NEON_STORAGE_* variables).");
  const u = new URL(cfg.endpoint), lib = u.protocol === "http:" ? http : https;
  const request = (method, objKey, { query = "", body = "", headers = {} } = {}) => new Promise((resolve, reject) => {
    const path = "/" + enc(cfg.bucket) + (objKey ? "/" + objKey.split("/").map(enc).join("/") : "");
    const buf = Buffer.isBuffer(body) ? body : Buffer.from(body);
    const s = sign({ method, host: u.host, path, query, headers: { ...headers, "content-length": buf.length }, body: buf, key: cfg.key, secret: cfg.secret, region: cfg.region });
    const req = lib.request({ method, hostname: u.hostname, port: u.port || undefined, path: path + (query ? "?" + query : ""), headers: s.headers, timeout: 60000 }, res => {
      const chunks = []; res.on("data", c => chunks.push(c));
      res.on("end", () => { const out = Buffer.concat(chunks); if (res.statusCode >= 300) return reject(new Error(`Storage ${method} ${res.statusCode}: ${out.toString().slice(0, 200)}`)); resolve({ status: res.statusCode, body: out, headers: res.headers }); });
    });
    req.on("timeout", () => req.destroy(new Error("Storage request timed out"))); req.on("error", reject); req.end(buf);
  });
  return {
    put: (key, body, type = "application/octet-stream") => request("PUT", key, { body, headers: { "content-type": type } }),
    get: async key => (await request("GET", key)).body,
    del: key => request("DELETE", key),
    async list(prefix = "") {
      const q = "list-type=2&prefix=" + enc(prefix), r = (await request("GET", "", { query: q })).body.toString(), out = [];
      for (const m of r.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) { const g = t => (m[1].match(new RegExp(`<${t}>([^<]*)</${t}>`)) || [])[1]; out.push({ key: g("Key"), size: Number(g("Size")), modified: g("LastModified") }); }
      return out.sort((a, b) => (a.key < b.key ? 1 : -1));
    }
  };
}

module.exports = { config, client, sign };
