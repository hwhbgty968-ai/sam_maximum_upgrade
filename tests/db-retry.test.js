// A database connection blip (AggregateError, empty message) is retried instead of failing the request.
const assert = require("assert"), path = require("path");
const root = process.argv[2] || process.cwd();
(async () => {
  let pass = 0, fail = 0;
  const t = async (n, f) => { try { await f(); pass++; } catch (e) { fail++; console.error("❌", n, e.message); } };
  process.env.DATABASE_URL = "postgres://u:p@127.0.0.1:1/x";
  const { PgDb } = require(path.join(root, "lib/db.js"));
  const mk = () => { const d = Object.create(PgDb.prototype); d.cache = new Map(); d.engine = "postgres"; return d; };
  const agg = () => Object.assign(new AggregateError([Object.assign(new Error(""), { code: "ECONNREFUSED" }), Object.assign(new Error(""), { code: "ECONNREFUSED" })]), {});
  await t("a connect blip is retried and then succeeds", async () => {
    const d = mk(); let n = 0; d.pool = { query: async () => { if (n++ < 2) throw agg(); return { rows: [{ a: 1 }], rowCount: 1 }; } };
    assert.deepEqual(await d.all("SELECT 1"), [{ a: 1 }]); assert.equal(n, 3);
  });
  await t("a real SQL error is NOT retried", async () => {
    const d = mk(); let n = 0; d.pool = { query: async () => { n++; throw Object.assign(new Error("syntax"), { code: "42601" }); } };
    await assert.rejects(() => d.all("SELECT"), /syntax/); assert.equal(n, 1);
  });
  await t("gives up after 2 retries", async () => {
    const d = mk(); let n = 0; d.pool = { query: async () => { n++; throw agg(); } };
    await assert.rejects(() => d.all("SELECT 1")); assert.equal(n, 3);
  });
  await t("tx() connect is retried too", async () => {
    const d = mk(); let n = 0; const c = { query: async () => ({ rows: [], rowCount: 0 }), release() {} };
    d.pool = { connect: async () => { if (n++ < 1) throw agg(); return c; } };
    assert.equal(await d.tx(async () => "ok"), "ok");
  });
  console.log(`db-retry.js: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
