// "Last active" counts Ezer, Zorple and games, and only reads the game records.
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("last-active");
const { db, init } = require(repo + "/lib/db.js");
const L = require(repo + "/lib/last-active.js");
const admin = require(repo + "/lib/admin.js");
(async () => {
  await init();
  const add = name => db.run("INSERT INTO users(username,password_hash,age,last_login_at) VALUES(?,'x',20,'2020-01-01 10:00:00')", name);
  for (const n of ["idle", "ezer", "zorp", "gamer"]) await add("la_" + n);
  const id = async n => Number((await db.get("SELECT id FROM users WHERE username=?", "la_" + n)).id);
  const find = async n => (await admin.listUsers({ q: "la_" + n })).users[0].last_active;
  const today = new Date().toISOString().slice(0, 10);
  await t("with nothing else, last active is the last login", async () => {
    const a = await find("idle"); assert.equal(a.at, "2020-01-01T10:00:00.000Z"); assert.equal(a.dayOnly, false); assert.deepEqual(a.places, []);
    assert.equal(await L.activeSince(7), 0);
  });
  await t("using Ezer or Zorple counts", async () => {
    assert.equal(await L.touch(await id("ezer"), "ezer"), true);
    assert.equal(await L.touch(await id("zorp"), "zorple"), true);
    assert.equal(await L.touch(await id("zorp"), "zorple"), false, "once a minute is enough");
    for (const [n, place] of [["ezer", "Ezer"], ["zorp", "Zorple"]]) { const a = await find(n); assert.equal(a.at.slice(0, 10), today); assert.deepEqual(a.places, [place]); }
  });
  await t("playing a game counts, from the records the games already keep", async () => {
    await admin.arcadeBeat(await id("gamer"), "chess");
    const a = await find("gamer"); assert.equal(a.at, today); assert.equal(a.dayOnly, true); assert.deepEqual(a.places, ["Games"]);
    assert.equal(await L.activeSince(7), 3);
    assert.equal((await admin.overview()).activeUsers7d, 3);
  });
  await t("an exact time on the same day is shown; an older day never wins", async () => {
    const a = L.latest([{ at: "2026-01-02", place: "Games", dayOnly: true }, { at: "2026-01-02 09:30:00", place: "Zorple" }, { at: "2026-01-01 23:00:00", place: "Ezer" }]);
    assert.equal(a.at, "2026-01-02T09:30:00.000Z"); assert.deepEqual(a.places.sort(), ["Games", "Zorple"]);
    assert.equal(L.latest([{ at: null }]), null);
  });
  done("last-active");
  process.exit(process.exitCode || 0);
})();
