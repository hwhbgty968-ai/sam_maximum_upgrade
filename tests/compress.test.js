// Unit tests for built-in gzip compression middleware (lib/compress.js).
const assert = require("node:assert/strict");
const path = require("path");
const zlib = require("zlib");
const repo = process.argv[2] || path.join(__dirname, "..");
const { compressMiddleware } = require(repo + "/lib/compress.js");

let pass = 0, fail = 0;
const t = async (name, fn) => {
  try { await fn(); pass++; console.log("  ✅", name); }
  catch (e) { fail++; console.error("  ❌", name, "\n    ", e.message); }
};

function runMiddleware({ method = "GET", accept = "gzip, deflate, br", contentType = "text/html; charset=utf-8", body }) {
  const headers = {};
  if (contentType) headers["content-type"] = contentType;
  let sent = null;
  const req = { method, headers: { "accept-encoding": accept } };
  const res = {
    headersSent: false,
    getHeader: k => headers[String(k).toLowerCase()],
    setHeader: (k, v) => { headers[String(k).toLowerCase()] = v; },
    removeHeader: k => { delete headers[String(k).toLowerCase()]; },
    send: b => { sent = b; return res; }
  };
  compressMiddleware(req, res, () => res.send(body));
  return { headers, sent };
}

(async () => {
  await t("compresses large HTML and JSON payloads with gzip and decodes losslessly", () => {
    const html = "<html><body>" + "<p>Hello Ezer!</p>".repeat(200) + "</body></html>";
    const r = runMiddleware({ contentType: "text/html; charset=utf-8", body: html });
    assert.equal(r.headers["content-encoding"], "gzip");
    assert.equal(r.headers["vary"], "Accept-Encoding");
    assert.ok(Buffer.isBuffer(r.sent) && r.sent.length < Buffer.byteLength(html) * 0.3, "significant size reduction");
    assert.equal(zlib.gunzipSync(r.sent).toString("utf8"), html);

    const json = JSON.stringify({ items: Array.from({ length: 100 }, (_, i) => ({ id: i, title: "Item " + i })) });
    const rj = runMiddleware({ contentType: "application/json", body: json });
    assert.equal(rj.headers["content-encoding"], "gzip");
    assert.equal(zlib.gunzipSync(rj.sent).toString("utf8"), json);
  });

  await t("skips SSE streams, small payloads, binary images, HEAD requests, and clients without gzip", () => {
    const big = "data: hello\n\n".repeat(200);
    assert.equal(runMiddleware({ contentType: "text/event-stream", body: big }).headers["content-encoding"], undefined);
    assert.equal(runMiddleware({ contentType: "text/html", body: "short" }).headers["content-encoding"], undefined);
    assert.equal(runMiddleware({ contentType: "image/png", body: Buffer.alloc(4096, 1) }).headers["content-encoding"], undefined);
    assert.equal(runMiddleware({ method: "HEAD", contentType: "text/html", body: big }).headers["content-encoding"], undefined);
    assert.equal(runMiddleware({ accept: "identity", contentType: "text/html", body: big }).headers["content-encoding"], undefined);
  });

  console.log(`compress.js: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
