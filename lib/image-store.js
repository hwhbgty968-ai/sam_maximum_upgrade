// A lasting copy of every Image Studio picture in the database. The server's own disk is wiped on each restart
// or deploy (Render's free plan), so the file there is only a cache.
const { db } = require("./db");

const MB = 1024 * 1024;
// Caps keep pictures from filling the database, which everything else in Ezer shares.
const limits = () => ({
  total: (Number(process.env.EZER_IMAGE_DB_MAX_MB) || 2000) * MB,
  perUser: (Number(process.env.EZER_IMAGE_DB_USER_MAX_MB) || 250) * MB
});
let ready = null;
const ensure = () => ready || (ready = db.run("CREATE TABLE IF NOT EXISTS media_blobs (filename TEXT PRIMARY KEY, user_id INTEGER NOT NULL, bytes INTEGER NOT NULL, data TEXT NOT NULL)")
  .catch(e => { ready = null; throw e; }));
const used = async userId => Number((await db.get(`SELECT COALESCE(SUM(bytes),0) AS b FROM media_blobs${userId ? " WHERE user_id=?" : ""}`, ...(userId ? [userId] : [])))?.b || 0);

// -> true when the picture is stored for good; false when there is no room (nothing older is ever deleted to make some).
async function save(userId, filename, buffer) {
  await ensure();
  const max = limits();
  if ((await used()) + buffer.length > max.total || (await used(userId)) + buffer.length > max.perUser) return false;
  await db.run("INSERT INTO media_blobs(filename, user_id, bytes, data) VALUES(?,?,?,?)", filename, userId, buffer.length, buffer.toString("base64"));
  return true;
}
async function load(filename) {
  await ensure();
  const row = await db.get("SELECT data FROM media_blobs WHERE filename=?", filename);
  return row ? Buffer.from(row.data, "base64") : null;
}
async function remove(filename) { await ensure(); await db.run("DELETE FROM media_blobs WHERE filename=?", filename); }
async function removeUser(userId) { await ensure(); await db.run("DELETE FROM media_blobs WHERE user_id=?", userId); }

module.exports = { save, load, remove, removeUser, used, limits };
