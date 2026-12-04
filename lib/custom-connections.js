// Per-user Custom Connections (like ChatGPT's Custom Connectors / Webhooks / MCP / REST APIs).
// - Each member can add up to 25 custom apps/webhooks/APIs/MCP endpoints to their own account.
// - Auth tokens / API keys are stored encrypted (AES-256-GCM via connected.enc) and never returned to the browser.
// - Strict SSRF protection: requires HTTPS, blocks private/loopback/link-local/metadata hostnames & resolved IPs.
// - Actions only run after the user presses the button on Sam's card and confirms.
const dns = require("dns").promises;
const net = require("net");
const { db } = require("./db");
const connected = require("./connected");

const httpError = (status, message, code) => Object.assign(new Error(message), { status, code });
const MAX_PER_USER = 25;
const KINDS = new Set(["webhook", "api", "mcp"]);
const METHODS = new Set(["POST", "GET", "PUT", "PATCH"]);
const AUTH_TYPES = new Set(["none", "bearer", "header", "basic"]);

let fetchImpl = (...a) => fetch(...a);
let lookupImpl = (host, opts) => dns.lookup(host, opts);
const _setFetch = f => { fetchImpl = f; };
const _setLookup = f => { lookupImpl = f; };

const PRESETS = Object.freeze([
  { id: "zapier", name: "Zapier Webhook", icon: "⚡", kind: "webhook", method: "POST", authType: "none", placeholderUrl: "https://hooks.zapier.com/hooks/catch/...", description: "Trigger a Zapier workflow with JSON data from Sam." },
  { id: "make", name: "Make.com Webhook", icon: "🔄", kind: "webhook", method: "POST", authType: "none", placeholderUrl: "https://hook.eu2.make.com/...", description: "Send data from Sam into a Make scenario." },
  { id: "n8n", name: "n8n Workflow", icon: "🕸️", kind: "webhook", method: "POST", authType: "bearer", placeholderUrl: "https://your-n8n.example.com/webhook/...", description: "Trigger an n8n automation webhook." },
  { id: "ifttt", name: "IFTTT Webhook", icon: "🔀", kind: "webhook", method: "POST", authType: "none", placeholderUrl: "https://maker.ifttt.com/trigger/EVENT/json/with/key/...", description: "Trigger an IFTTT applet." },
  { id: "homeassistant", name: "Home Assistant", icon: "🏠", kind: "api", method: "POST", authType: "bearer", placeholderUrl: "https://your-ha.ui.nabu.casa/api/services/...", description: "Call a Home Assistant service or webhook." },
  { id: "mcp", name: "Custom MCP Server", icon: "🤖", kind: "mcp", method: "POST", authType: "bearer", placeholderUrl: "https://your-mcp.example.com/mcp", description: "Connect a remote Model Context Protocol (MCP) HTTP endpoint." },
  { id: "custom_api", name: "Custom REST API", icon: "🌐", kind: "api", method: "POST", authType: "header", placeholderUrl: "https://api.example.com/v1/action", description: "Connect any HTTPS REST API with your own auth header." }
]);

function isPrivateIpv4(ip) {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmark
  if (a >= 224) return true; // multicast / reserved
  return false;
}

function isPrivateIp(raw) {
  const ip = String(raw || "").trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!ip) return true;
  const v = net.isIP(ip);
  if (v === 4) return isPrivateIpv4(ip);
  if (v === 6) {
    if (ip === "::" || ip === "::1") return true;
    if (ip.startsWith("fc") || ip.startsWith("fd")) return true; // ULA
    if (/^fe[89ab]/i.test(ip)) return true; // link-local
    if (ip.startsWith("::ffff:")) {
      const mapped = ip.slice(7);
      if (net.isIP(mapped) === 4) return isPrivateIpv4(mapped);
    }
    return false;
  }
  return true;
}

async function assertSafeUrl(rawUrl) {
  let u;
  try { u = new URL(String(rawUrl || "").trim()); } catch { throw httpError(400, "Enter a valid HTTPS URL."); }
  if (u.protocol !== "https:") throw httpError(400, "Custom connections must use https://.");
  if (u.username || u.password) throw httpError(400, "Put credentials in the Auth section instead of the URL.");
  const host = u.hostname.toLowerCase();
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal") || host.endsWith(".home.arpa")) {
    throw httpError(400, "Local or private network addresses are not allowed.");
  }
  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw httpError(400, "Private IP addresses are not allowed.");
    return u.toString();
  }
  let addrs;
  try { addrs = await lookupImpl(host, { all: true }); } catch { throw httpError(400, "Couldn't resolve that hostname. Check the URL."); }
  if (!Array.isArray(addrs) || !addrs.length) throw httpError(400, "Couldn't resolve that hostname.");
  for (const a of addrs) {
    if (isPrivateIp(a.address)) throw httpError(400, "That hostname resolves to a private or internal network address.");
  }
  return u.toString();
}

function cleanHeaderName(raw) {
  const h = String(raw || "").trim();
  if (!/^[A-Za-z0-9-]{2,64}$/.test(h)) throw httpError(400, "Header name must use letters, numbers, and hyphens only (e.g. X-API-Key).");
  const lower = h.toLowerCase();
  if (["host", "content-length", "connection", "transfer-encoding", "cookie", "origin"].includes(lower)) {
    throw httpError(400, `Header "${h}" is reserved.`);
  }
  return h;
}

function formatPublic(row) {
  let host = "";
  try { host = new URL(row.url).hostname; } catch {}
  return {
    id: Number(row.id),
    name: row.name,
    icon: row.icon || "🔌",
    kind: row.kind || "webhook",
    url: row.url,
    host,
    method: row.method || "POST",
    authType: row.auth_type || "none",
    authHeader: row.auth_header || null,
    hasSecret: !!row.secret_enc,
    description: row.description || "",
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

async function list(userId) {
  const rows = await db.all(
    "SELECT id, name, icon, kind, url, method, auth_type, auth_header, secret_enc, description, created_at, updated_at FROM custom_connections WHERE user_id=? ORDER BY id DESC",
    userId
  );
  return rows.map(formatPublic);
}

async function create(userId, input = {}) {
  const countRow = await db.get("SELECT COUNT(*) AS c FROM custom_connections WHERE user_id=?", userId);
  if (Number(countRow?.c || 0) >= MAX_PER_USER) {
    throw httpError(400, `You can have up to ${MAX_PER_USER} custom connections. Remove one before adding another.`);
  }
  const name = String(input.name || "").trim().slice(0, 60);
  if (name.length < 2) throw httpError(400, "Give your connection a name (at least 2 characters).");
  const icon = String(input.icon || "🔌").trim().slice(0, 8) || "🔌";
  const kind = KINDS.has(input.kind) ? input.kind : "webhook";
  const method = kind === "mcp" ? "POST" : (METHODS.has(String(input.method || "POST").toUpperCase()) ? String(input.method || "POST").toUpperCase() : "POST");
  const url = await assertSafeUrl(input.url);
  const authType = AUTH_TYPES.has(input.authType) ? input.authType : "none";
  const authHeader = authType === "header" ? cleanHeaderName(input.authHeader || "X-API-Key") : null;
  const secretRaw = String(input.secret || "").trim();
  if (authType !== "none" && !secretRaw) throw httpError(400, "Enter your token or API key (or choose No auth).");
  if (secretRaw.length > 2000) throw httpError(400, "Token / API key is too long.");
  const secretEnc = authType !== "none" ? connected.enc(secretRaw) : null;
  const description = String(input.description || "").trim().slice(0, 300);

  const id = await db.insert(
    "INSERT INTO custom_connections(user_id, name, icon, kind, url, method, auth_type, auth_header, secret_enc, description) VALUES(?,?,?,?,?,?,?,?,?,?)",
    userId, name, icon, kind, url, method, authType, authHeader, secretEnc, description
  );
  await db.run("INSERT INTO plugin_activity(user_id, plugin_id, action, detail) VALUES(?,?,?,?)", userId, "custom:" + id, "connected", name).catch(() => {});
  const row = await db.get("SELECT * FROM custom_connections WHERE id=? AND user_id=?", id, userId);
  return formatPublic(row);
}

async function remove(userId, id) {
  const cid = Number(id);
  if (!Number.isInteger(cid) || cid <= 0) throw httpError(400, "Invalid connection id.");
  const deleted = await db.run("DELETE FROM custom_connections WHERE id=? AND user_id=?", cid, userId);
  if (!deleted) throw httpError(404, "Custom connection not found.");
  await db.run("INSERT INTO plugin_activity(user_id, plugin_id, action, detail) VALUES(?,?,?,?)", userId, "custom:" + cid, "disconnected", "removed").catch(() => {});
  return { ok: true };
}

function buildAuthHeaders(row) {
  const headers = { "User-Agent": "Ezer (https://ezer.uk)", Accept: "application/json, text/plain;q=0.9, */*;q=0.8" };
  if (row.auth_type && row.auth_type !== "none" && row.secret_enc) {
    const secret = connected.dec(row.secret_enc);
    if (row.auth_type === "bearer") headers.Authorization = `Bearer ${secret}`;
    else if (row.auth_type === "basic") headers.Authorization = "Basic " + Buffer.from(secret, "utf8").toString("base64");
    else if (row.auth_type === "header") headers[row.auth_header || "X-API-Key"] = secret;
  }
  return headers;
}

async function callEndpoint(row, bodyObj, methodOverride = null) {
  await assertSafeUrl(row.url); // re-verify DNS before every outbound request
  const method = methodOverride || row.method || "POST";
  const headers = buildAuthHeaders(row);
  let body;
  if (method !== "GET" && bodyObj != null) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(bodyObj);
  }
  const r = await fetchImpl(row.url, { method, headers, body, redirect: "error", signal: AbortSignal.timeout(15000) });
  const text = await r.text().catch(() => "");
  const preview = text.slice(0, 400);
  if (!r.ok) throw httpError(502, `${row.name} returned HTTP ${r.status}${preview ? ": " + preview.slice(0, 140) : ""}`);
  return { status: r.status, preview };
}

async function test(userId, id) {
  const cid = Number(id);
  const row = await db.get("SELECT * FROM custom_connections WHERE id=? AND user_id=?", cid, userId);
  if (!row) throw httpError(404, "Custom connection not found.");
  const payload = row.kind === "mcp"
    ? { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }
    : { event: "ezer.test", source: "Ezer", timestamp: new Date().toISOString() };
  const res = await callEndpoint(row, row.method === "GET" ? null : payload);
  return { ok: true, status: res.status, preview: res.preview };
}

async function act(userId, id, data = {}) {
  const cid = Number(id);
  const row = await db.get("SELECT * FROM custom_connections WHERE id=? AND user_id=?", cid, userId);
  if (!row) throw httpError(404, "Custom connection not found.");
  let body;
  if (row.kind === "mcp") {
    const toolName = String(data.tool || data.action || "").trim();
    if (!toolName) throw httpError(400, "Specify which MCP tool to call.");
    body = { jsonrpc: "2.0", id: Date.now(), method: "tools/call", params: { name: toolName, arguments: data.arguments || data.payload || {} } };
  } else {
    body = data.payload && typeof data.payload === "object" ? data.payload : { title: data.title || "", text: data.text || data.body || "", source: "Ezer" };
  }
  const res = await callEndpoint(row, row.method === "GET" ? null : body);
  await db.run("INSERT INTO plugin_activity(user_id, plugin_id, action, detail) VALUES(?,?,?,?)", userId, "custom:" + row.id, "triggered", `${row.name} (HTTP ${res.status})`).catch(() => {});
  return { done: `Sent to ${row.name} (HTTP ${res.status}).`, status: res.status, preview: res.preview };
}

async function prompt(userId) {
  const items = await list(userId);
  if (!items.length) return "";
  const lines = items.map(c => `#${c.id} "${c.name}" (${c.kind}${c.description ? ": " + c.description : ""})`);
  return `\n\nCUSTOM CONNECTIONS: the user also added their own custom connections: ${lines.join("; ")}. To trigger one (only when they ask, and only after they press Run & confirm on the card), output an \`\`\`ezer-action\`\`\` block: {"type":"custom","connectionId":ID,"name":"Connection name","title":"Short summary","payload":{"message":"..."}} (for MCP connections include "tool":"tool_name","arguments":{...}).`;
}

module.exports = {
  PRESETS, MAX_PER_USER, isPrivateIp, assertSafeUrl, list, create, remove, test, act, prompt, _setFetch, _setLookup
};
