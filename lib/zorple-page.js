// Zorple tabs: links open inside Zorple. If a site allows being shown inside another page, the tab shows the real
// page; if not, it shows a reader view. Only links Zorple itself handed out (signed) can be fetched, only
// public https addresses are contacted, and nothing a page sends is ever run on Ezer's own address.
const crypto = require("crypto");
const https = require("https");
const dns = require("dns");
const zlib = require("zlib");
const cheerio = require("cheerio");
const { assertSafeUrl, isPrivateIp } = require("./custom-connections");
const { filterResults } = require("./zorple-filter");

// Zorple's own pages and the Favourites on the start page.
const FIXED = ["https://sites.google.com/view/zorple-hub/", "https://www.tiktok.com/@ezer.ai007", "https://en.wikipedia.org/wiki/Main_Page", "https://www.bbc.co.uk/news", "https://www.gov.uk/", "https://www.theguardian.com/uk", "https://www.nhs.uk/", "https://www.metoffice.gov.uk/"];
const MAX_BYTES = 1500000, MAX_TEXT = 14000, MAX_BLOCKS = 220, KEEP_MS = 10 * 60 * 1000, KEEP_MAX = 100;
const error = (status, message) => Object.assign(new Error(message), { status });
const secret = process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex");
const sign = link => crypto.createHmac("sha256", secret).update("zorple-page:" + link).digest("hex").slice(0, 32);
const allowed = (link, key) => FIXED.some(f => link === f || (f.endsWith("/zorple-hub/") && link.startsWith(f))) || (String(key || "").length === 32 && crypto.timingSafeEqual(Buffer.from(sign(link)), Buffer.from(String(key).padEnd(32).slice(0, 32))));

const blockedIp = ip => isPrivateIp(ip) || /^(::|64:ff9b:)/i.test(ip);
// Checks the address actually being connected to, so a name can't change its answer between check and use.
function publicLookup(host, opts, done) {
  dns.lookup(host, { all: true }, (e, list) => {
    if (e) return done(e);
    if (!list.length || list.some(a => blockedIp(a.address))) return done(new Error("Not a public address."));
    return opts.all ? done(null, list) : done(null, list[0].address, list[0].family);
  });
}

function get(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { lookup: publicLookup, signal: AbortSignal.timeout(9000), headers: { "User-Agent": "Mozilla/5.0 (compatible; Zorple/1.0; +https://ezer.uk/zorple)", Accept: "text/html,application/xhtml+xml", "Accept-Language": "en-GB,en;q=0.8", "Accept-Encoding": "gzip, br" } }, res => {
      const type = String(res.headers["content-type"] || "");
      const reply = body => resolve({ status: res.statusCode, headers: res.headers, body });
      if (res.statusCode !== 200 || !/text\/html|application\/xhtml/i.test(type)) { reply(""); return req.destroy(); }
      const enc = String(res.headers["content-encoding"] || "");
      const stream = enc === "gzip" ? res.pipe(zlib.createGunzip()) : enc === "br" ? res.pipe(zlib.createBrotliDecompress()) : res;
      const parts = []; let size = 0, over = false;
      const finish = () => reply(Buffer.concat(parts).toString(/charset=(iso-8859-1|windows-1252)/i.test(type) ? "latin1" : "utf8"));
      stream.on("data", c => { if (over) return; parts.push(c); size += c.length; if (size >= MAX_BYTES) { over = true; finish(); req.destroy(); } });
      stream.on("end", () => { if (!over) finish(); });
      stream.on("error", reject);
    });
    req.on("error", reject);
  });
}

// May this page be shown inside a Zorple tab? Sites say no with X-Frame-Options or frame-ancestors.
function framable(headers) {
  if (headers["x-frame-options"]) return false;
  return [].concat(headers["content-security-policy"] || []).join(",").split(",").every(policy => {
    const rule = policy.split(";").map(s => s.trim().split(/\s+/)).find(w => w[0].toLowerCase() === "frame-ancestors");
    return !rule || rule.slice(1).some(s => s === "*" || s === "https:" || s === "https://ezer.uk");
  });
}

// The reader view: headings, text, pictures and headline links from the main part of the page. Plain data only;
// the page's own code and styling never come across. Links are signed so they can open in a Zorple tab too.
const web = (href, base) => { try { const u = new URL(href, base); return u.protocol === "https:" && u.href.length <= 2000 ? u.href : ""; } catch { return ""; } };
function picture($, el, base) {
  const a = n => String($(el).attr(n) || "").trim();
  if (Number(a("width")) && Number(a("width")) < 200) return "";
  const set = (a("srcset") || a("data-srcset")).split(/,\s+/).map(x => x.trim().split(/\s+/)).filter(x => x[0]);
  // From a list of sizes take the first that is about as wide as the reader, otherwise the largest.
  const sized = set.find(x => parseInt(x[1], 10) >= 640) || set[set.length - 1];
  const src = [sized && sized[0], a("data-src"), a("src")].find(x => x && !x.startsWith("data:") && !/\.svg(\?|$)|placeholder|spacer|pixel/i.test(x));
  return src ? web(src, base) : "";
}
function readable(html, base = "https://invalid.invalid/") {
  const $ = cheerio.load(html);
  const meta = n => String($(`meta[property="${n}"]`).attr("content") || "").trim();
  const title = (meta("og:title") || $("title").first().text() || "").replace(/\s+/g, " ").trim().slice(0, 200);
  $("script,style,noscript,template,nav,footer,aside,form,iframe,svg,button,[hidden],[aria-hidden=true]").remove();
  $("body > header").remove();
  // One long <article> is the story. A front page has many short ones, so take the whole main area there.
  const articles = $("article");
  const root = articles.length === 1 && articles.text().trim().length > 500 ? articles
    : ["main", "[role=main]"].map(s => $(s).first()).find(el => el.text().trim().length > 500) || $("body");
  const blocks = [], seen = new Set(); let size = 0, pictures = 0;
  const addPicture = (src, alt) => { if (!src || seen.has(src) || pictures >= 16) return; seen.add(src); pictures++; blocks.push({ t: "img", src, x: String(alt || "").slice(0, 200) }); };
  root.find("h1,h2,h3,h4,p,li,pre,blockquote,img").each((i, el) => {
    if (blocks.length >= MAX_BLOCKS || size >= MAX_TEXT) return false;
    const tag = el.tagName.toLowerCase();
    if (tag === "img") return addPicture(picture($, el, base), $(el).attr("alt"));
    if (tag === "li" && $(el).find("p,li,h1,h2,h3,h4").length) return;
    if (tag === "blockquote" && $(el).find("p").length) return;
    const raw = $(el).text(), text = (tag === "pre" ? raw.trim() : raw.replace(/\s+/g, " ").trim()).slice(0, 2000);
    if (text.length < 2) return;
    const block = { t: /^h/.test(tag) ? "h" : tag === "li" ? "li" : tag === "pre" ? "pre" : "p", x: text };
    // A headline is a link when it sits in one, or when one link is all it says.
    let link = /^h/.test(tag) ? $(el).closest("a[href]") : $();
    const inner = $(el).find("a[href]");
    if (!link.length && inner.length === 1 && inner.text().replace(/\s+/g, " ").trim().length >= text.length - 2) link = inner;
    const href = link.length ? web(link.attr("href"), base) : "";
    if (href) { block.href = href; block.k = sign(href); }
    blocks.push(block); size += text.length;
  });
  if (size < 200) return { title, blocks: [] };
  const lead = web(meta("og:image") || " ", base);
  if (!pictures && meta("og:image") && lead) blocks.unshift({ t: "img", src: lead, x: "" });
  return { title, blocks };
}

function createPages({ fetchPage = get, check = assertSafeUrl, now = () => Date.now() } = {}) {
  const kept = new Map();
  return async function open(link, key) {
    link = String(link || "").slice(0, 2000);
    if (!allowed(link, key)) throw error(403, "Zorple can't open that link in a tab.");
    const old = kept.get(link);
    if (old && now() - old.at <= KEEP_MS) return old.page;
    let url = link, r;
    try {
      for (let hop = 0; ; hop++) {
        url = await check(url);
        if (!filterResults([{ title: "x", link: url }]).length) throw error(403, "That site is blocked on Zorple.");
        r = await fetchPage(url);
        if (r.status < 300 || r.status >= 400 || !r.headers.location) break;
        if (hop >= 5) throw error(502, "That page redirects too many times.");
        url = new URL(r.headers.location, url).toString();
      }
    } catch (e) {
      if (e.status === 403) throw e;
      return { url: link, title: "", framable: false, blocks: [] };
    }
    const ok = r.status === 200 && !!r.body;
    const page = { url, framable: ok && framable(r.headers), ...(ok ? readable(r.body, url) : { title: "", blocks: [] }) };
    for (const [k, v] of kept) if (now() - v.at > KEEP_MS || kept.size >= KEEP_MAX) kept.delete(k);
    kept.set(link, { page, at: now() });
    return page;
  };
}

module.exports = { createPages, sign, allowed, framable, readable, publicLookup };
