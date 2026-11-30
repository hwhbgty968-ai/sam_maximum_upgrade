// Public share links: snapshot only, owner-only create/revoke, dead when revoked/deleted, Private Mode can't be shared.
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("shares");
const { db, init } = require(repo + "/lib/db.js");
const S = require(repo + "/lib/shares.js"), L = require(repo + "/lib/library.js");
(async () => {
  await init();
  const u = await db.insert("INSERT INTO users(username,password_hash,plan,role) VALUES('sharer','h','free','user')");
  const o = await db.insert("INSERT INTO users(username,password_hash,plan,role) VALUES('other','h','free','user')");
  const c = await db.insert("INSERT INTO conversations(user_id,title,mode) VALUES(?,?,?)", u, "Volcano homework", "chat");
  const add = (role, content) => db.insert("INSERT INTO messages(conversation_id,user_id,role,content) VALUES(?,?,?,?)", c, u, role, content);
  await t("snapshot: messages sent after sharing aren't shown; views counted", async () => {
    await assert.rejects(S.create(u, c), /empty/);
    await add("user", "what is magma?"); await add("assistant", "**Magma** is molten rock.");
    const s = await S.create(u, c); assert.match(s.token, /^[\w-]{16}$/);
    await add("user", "secret follow-up");
    const v = await S.view(s.token, { count: true }); assert.equal(v.title, "Volcano homework"); assert.equal(v.by, "sharer"); assert.equal(v.messages.length, 2);
    assert.ok(!JSON.stringify(v).includes("secret follow-up")); assert.equal((await S.list(u, c))[0].views, 1);
  });
  await t("only the owner can share or turn off; revoked or deleted chats stop working", async () => {
    await assert.rejects(S.create(o, c), /not found/);
    const s = await S.create(u, c); await assert.rejects(S.revoke(o, s.token), /not found/);
    await S.revoke(u, s.token); assert.equal(await S.view(s.token), null);
    const s2 = await S.create(u, c); await db.run("DELETE FROM conversations WHERE id=?", c); assert.equal(await S.view(s2.token), null);
    assert.equal(await S.view("../../etc"), null);
  });
  await t("sidebar settings: only real keys, Settings can't be hidden", async () => {
    const st = await L.saveSettings(u, { sidebar: { hidden: ["tab:stocks", "tool:research", "tab:settings", "evil<script>"], order: ["tab:docs", "tab:messages", "x"] } });
    assert.deepEqual(st.sidebar, { hidden: ["tab:stocks", "tool:research"], order: ["tab:docs", "tab:messages"] });
  });
  done("shares");
  await db.close();
})();
