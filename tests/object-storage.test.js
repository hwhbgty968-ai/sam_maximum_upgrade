// Object storage client + off-site backups. The signer is checked against AWS's published SigV4 example,
// then a real upload/list/prune round-trip runs against a tiny local S3-like server.
const assert = require("node:assert/strict");
const http = require("http");
const zlib = require("zlib");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("object-storage");
process.env.SESSION_SECRET = "x".repeat(40);
const S3 = require(repo + "/lib/object-storage.js");
const offsite = require(repo + "/lib/offsite-backup.js");
(async () => {
  await require(repo + "/lib/db.js").init();
  await t("SigV4 matches AWS's documented example signature", () => {
    const empty = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
    const r = S3.sign({ method: "GET", host: "examplebucket.s3.amazonaws.com", path: "/test.txt", headers: { range: "bytes=0-9" }, payloadHash: empty, key: "AKIAIOSFODNN7EXAMPLE", secret: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", region: "us-east-1", now: new Date("2013-05-24T00:00:00Z") });
    assert.equal(r.signature, "f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41");
  });
  await t("not configured → disabled, and the backup job does nothing", async () => {
    assert.equal(S3.config({}).enabled, false);
    assert.deepEqual(await offsite.run({ cfg: S3.config({}) }), { skipped: "storage not configured" });
    assert.deepEqual(await offsite.list({ cfg: S3.config({}) }), []);
  });
  await t("put, list, delete round-trip against a local S3-like server; old backups are pruned", async () => {
    const store = new Map(), seen = [];
    const srv = http.createServer((req, res) => {
      const chunks = []; req.on("data", c => chunks.push(c)); req.on("end", () => {
        seen.push(req.headers.authorization); const u = new URL(req.url, "http://x"), key = decodeURIComponent(u.pathname.replace(/^\/bkt\/?/, ""));
        if (req.method === "PUT") { store.set(key, Buffer.concat(chunks)); return res.end(); }
        if (req.method === "DELETE") { store.delete(key); res.statusCode = 204; return res.end(); }
        const pre = u.searchParams.get("prefix") || "";
        res.end("<ListBucketResult>" + [...store].filter(([k]) => k.startsWith(pre)).map(([k, v]) => `<Contents><Key>${k}</Key><Size>${v.length}</Size><LastModified>2026-12-05T00:00:00Z</LastModified></Contents>`).join("") + "</ListBucketResult>");
      });
    });
    await new Promise(r => srv.listen(0, r));
    const cfg = S3.config({ NEON_STORAGE_ENDPOINT: "http://127.0.0.1:" + srv.address().port, NEON_STORAGE_BUCKET: "bkt", NEON_STORAGE_KEY: "k", NEON_STORAGE_SECRET: "s" });
    assert.equal(cfg.enabled, true);
    for (let i = 0; i < 16; i++) store.set("backups/sam-2026-01-" + String(i + 1).padStart(2, "0") + ".json.gz", Buffer.from("x"));
    const r = await offsite.run({ cfg });
    assert.match(r.key, /^backups\/sam-.*\.json\.gz$/); assert.ok(r.bytes > 20);
    assert.equal(r.removed, 3); // 17 files, keep 14
    assert.equal((await offsite.list({ cfg })).length, 14);
    const dump = JSON.parse(zlib.gunzipSync(store.get(r.key)).toString());
    assert.equal(dump.format, "sam-backup-v1"); assert.ok(!("private_messages" in dump.tables), "private Creator tables must never be uploaded");
    assert.ok(seen.every(a => /^AWS4-HMAC-SHA256 Credential=k\//.test(a)));
    srv.close();
  });
  await t("runIfStale: skips when a recent copy exists, backs up when missing or old", async () => {
    const cfg = S3.config({ NEON_STORAGE_ENDPOINT: "http://x", NEON_STORAGE_BUCKET: "b", NEON_STORAGE_KEY: "k", NEON_STORAGE_SECRET: "s" }), put = [];
    const mk = files => ({ list: async () => files, put: async k => put.push(k), del: async () => {} });
    const now = Date.parse("2026-12-06T12:00:00Z");
    assert.match((await offsite.runIfStale({ cfg, now, s3: mk([{ key: "backups/sam-a", modified: "2026-12-06T08:00:00Z" }]) })).skipped, /recent/);
    assert.equal(put.length, 0);
    assert.ok((await offsite.runIfStale({ cfg, now, s3: mk([{ key: "backups/sam-a", modified: "2026-12-05T08:00:00Z" }]) })).key); assert.equal(put.length, 1);
    assert.ok((await offsite.runIfStale({ cfg, now, s3: mk([]) })).key); assert.equal(put.length, 2);
  });
  await t("the daily job also starts on Postgres when storage is configured", () => {
    assert.match(require("fs").readFileSync(repo + "/server.js", "utf8"), /if \(\(engine === "sqlite" \|\| require\("\.\/lib\/object-storage"\)\.config\(\)\.enabled\) && process\.env\.AUTO_BACKUP !== "0"\)/);
  });
  await t("wiring: daily job prefers off-site when configured; admin routes exist and are admin-only", () => {
    const src = require("fs").readFileSync(repo + "/server.js", "utf8");
    assert.match(src, /offsiteOn\(\) \? require\("\.\/lib\/offsite-backup"\)\.runIfStale\(\) : admin\.runBackup\(\)/);
    assert.match(src, /app\.get\("\/api\/admin\/offsite-backups", adminOnly/); assert.match(src, /app\.post\("\/api\/admin\/offsite-backups", adminOnly/);
  });
  await t("admin page has the off-site backup button and list", () => {
    const h = require("fs").readFileSync(repo + "/public/admin.html", "utf8");
    assert.match(h, /id="offsiteNow"/); assert.match(h, /api\("\/api\/admin\/offsite-backups", \{ method: "POST" \}\)/);
  });
  done("object-storage");
  process.exit(process.exitCode || 0);
})();
