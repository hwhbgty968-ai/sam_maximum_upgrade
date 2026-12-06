// Daily off-site copy of the whole database (gzipped JSON, same format as "Download full backup") in object storage.
// Private Creator tables are never included. Keeps the newest KEEP files. Does nothing until storage is configured.
const zlib = require("zlib");
const storage = require("./object-storage");
const backup = require("./backup");
const KEEP = Number(process.env.OFFSITE_BACKUP_KEEP) || 14, PREFIX = "backups/sam-";

async function run({ cfg = storage.config(), s3 } = {}) {
  if (!cfg.enabled) return { skipped: "storage not configured" };
  s3 = s3 || storage.client(cfg);
  const dump = await backup.dumpAll({ includePrivate: false });
  const gz = zlib.gzipSync(Buffer.from(JSON.stringify(dump)));
  const key = PREFIX + new Date().toISOString().slice(0, 19).replace(/:/g, "-") + ".json.gz";
  await s3.put(key, gz, "application/gzip");
  const old = (await s3.list(PREFIX)).slice(KEEP);
  for (const o of old) await s3.del(o.key);
  return { key, bytes: gz.length, removed: old.length };
}
const list = async ({ cfg = storage.config(), s3 } = {}) => cfg.enabled ? (s3 || storage.client(cfg)).list(PREFIX) : [];
// The server restarts often (every deploy), so a plain 24h timer might never fire: instead, check every few hours
// and back up whenever the newest copy is missing or older than maxAgeHours.
async function runIfStale({ cfg = storage.config(), s3, maxAgeHours = 20, now = Date.now() } = {}) {
  if (!cfg.enabled) return { skipped: "storage not configured" };
  s3 = s3 || storage.client(cfg);
  const newest = (await s3.list(PREFIX))[0];
  const t = newest ? Date.parse(newest.modified) : 0;
  if (t && now - t < maxAgeHours * 3600 * 1000) return { skipped: "recent backup exists", newest: newest.key };
  return run({ cfg, s3 });
}
module.exports = { run, runIfStale, list, KEEP };
