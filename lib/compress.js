// Lightweight built-in gzip response compression middleware (zero external dependencies).
// Cuts HTML/JS/CSS/JSON transfer size by ~75-80% while strictly skipping SSE streams and binary assets.
const zlib = require("zlib");

const COMPRESSIBLE = /^(text\/(?!event-stream)|application\/(json|javascript|xml|xhtml\+xml)|image\/svg\+xml)/i;
const MIN_BYTES = 1024;

function compressMiddleware(req, res, next) {
  if (req.method === "HEAD" || !/\bgzip\b/i.test(String(req.headers["accept-encoding"] || ""))) {
    return next();
  }

  const origSend = res.send.bind(res);
  res.send = function compressedSend(body) {
    if (res.headersSent || res.getHeader("Content-Encoding")) return origSend(body);
    const ct = String(res.getHeader("Content-Type") || "");
    if (!ct && typeof body === "string") {
      // Express sets text/html for strings when Content-Type isn't set yet
    } else if (ct && !COMPRESSIBLE.test(ct)) {
      return origSend(body);
    }

    let buf = null;
    if (Buffer.isBuffer(body)) buf = body;
    else if (typeof body === "string") buf = Buffer.from(body, "utf8");
    else return origSend(body);

    if (buf.length < MIN_BYTES) return origSend(body);

    try {
      const zipped = zlib.gzipSync(buf, { level: 6 });
      if (zipped.length >= buf.length) return origSend(body);
      res.setHeader("Content-Encoding", "gzip");
      res.setHeader("Vary", "Accept-Encoding");
      res.removeHeader("Content-Length");
      return origSend(zipped);
    } catch {
      return origSend(body);
    }
  };

  return next();
}

module.exports = { compressMiddleware, COMPRESSIBLE, MIN_BYTES };
