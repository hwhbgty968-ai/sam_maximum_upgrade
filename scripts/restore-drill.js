// Restore drill: proves a backup can actually be restored. Takes a backup file (or makes a fresh one from the
// current database), restores it into a throw-away SQLite database in a temp folder, and checks that every table
// has the same number of rows. Never touches the real database. Usage:
//   node scripts/restore-drill.js [backup.json]
require("dotenv").config();
const fs = require("fs"), os = require("os"), path = require("path"), { execFileSync } = require("child_process");
const child = process.argv[2] === "--child";
if (child) {
  // Runs with DATA_DIR pointing at the temp folder and no DATABASE_URL, so db.js opens an empty SQLite file there.
  (async () => {
    const { db, init } = require("../lib/db"), { restoreAll } = require("../lib/backup");
    const dump = JSON.parse(fs.readFileSync(process.argv[3], "utf8"));
    await init(); await restoreAll(dump, { log: () => {} });
    const got = {}; for (const t of Object.keys(dump.counts)) got[t] = Number((await db.get(`SELECT COUNT(*) AS n FROM ${t}`)).n);
    console.log(JSON.stringify(got)); await db.close();
  })().catch(e => { console.error(e.message); process.exit(1); });
} else (async () => {
  let file = process.argv[2];
  if (!file) { const { dumpAll } = require("../lib/backup"), { init, db } = require("../lib/db"); await init(); file = path.join(os.tmpdir(), "drill-backup-" + Date.now() + ".json"); fs.writeFileSync(file, JSON.stringify(await dumpAll())); await db.close(); console.log("Made a fresh backup of the current database."); }
  const dump = JSON.parse(fs.readFileSync(file, "utf8")), dir = fs.mkdtempSync(path.join(os.tmpdir(), "restore-drill-"));
  const env = { ...process.env, DATA_DIR: dir }; delete env.DATABASE_URL;
  let got; try { got = JSON.parse(execFileSync(process.execPath, [__filename, "--child", file], { env, stdio: ["ignore", "pipe", "inherit"] }).toString().trim().split("\n").pop()); }
  catch (e) { console.error("DRILL FAILED: the backup could not be restored."); process.exit(1); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  const bad = Object.entries(dump.counts).filter(([t, n]) => got[t] !== n);
  console.log(`Backup from ${dump.createdAt} (${dump.engine}): ${Object.keys(dump.counts).length} tables, ${Object.values(dump.counts).reduce((a, b) => a + b, 0)} rows.`);
  if (bad.length) { console.error("DRILL FAILED: row counts differ for " + bad.map(([t, n]) => `${t} (backup ${n}, restored ${got[t]})`).join(", ")); process.exit(1); }
  console.log("DRILL PASSED: every table restored with the same number of rows (into a temporary database, now deleted).");
})().catch(e => { console.error("Drill error:", e.message); process.exit(1); });
