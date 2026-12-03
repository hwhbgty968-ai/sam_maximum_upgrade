// The restore drill really restores a backup into a throw-away database and notices when counts don't match.
const assert = require("node:assert/strict");
const fs = require("fs"), os = require("os"), path = require("path"), { execFileSync, spawnSync } = require("child_process");
const repo = process.argv[2] || path.join(__dirname, ".."), { t, done } = require("./_env")("drill");
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "drill-src-")), env = { ...process.env, DATA_DIR: dir }; delete env.DATABASE_URL;
  const run = args => spawnSync(process.execPath, [path.join(repo, "scripts/restore-drill.js"), ...args], { env, encoding: "utf8" });
  execFileSync(process.execPath, ["-e", `(async()=>{const {db,init}=require(${JSON.stringify(repo + "/lib/db")});await init();await db.run("INSERT INTO users(username,password_hash) VALUES('drill_a','h'),('drill_b','h')");await db.run("INSERT INTO memories(user_id,content) VALUES(1,'note one')");await db.close()})()`], { env });
  await t("a good backup passes the drill (restored into a temporary database)", () => {
    const r = run([]); assert.equal(r.status, 0, r.stderr + r.stdout); assert.match(r.stdout, /DRILL PASSED/); assert.match(r.stdout, /Made a fresh backup/);
  });
  await t("a backup whose counts don't match what restores is reported as FAILED", () => {
    const f = path.join(dir, "bad.json"); const dump = JSON.parse(execFileSync(process.execPath, ["-e", `(async()=>{const {db,init}=require(${JSON.stringify(repo + "/lib/db")});const {dumpAll}=require(${JSON.stringify(repo + "/lib/backup")});await init();process.stdout.write(JSON.stringify(await dumpAll()));await db.close()})()`], { env, maxBuffer: 1 << 28 }).toString());
    dump.counts.users += 5; fs.writeFileSync(f, JSON.stringify(dump));
    const r = run([f]); assert.equal(r.status, 1); assert.match(r.stderr, /DRILL FAILED: row counts differ for users/);
  });
  await t("a missing or broken backup file fails cleanly, never crashes the real database", () => {
    const f = path.join(dir, "junk.json"); fs.writeFileSync(f, "not json"); const r = run([f]); assert.equal(r.status, 1);
    assert.ok(fs.existsSync(path.join(dir, "sam.sqlite")), "source database untouched");
  });
  fs.rmSync(dir, { recursive: true, force: true }); done("restore-drill");
})();
