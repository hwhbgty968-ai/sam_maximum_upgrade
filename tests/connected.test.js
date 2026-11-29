// Connected accounts: login (state + PKCE), encrypted tokens, refresh, the real API calls each button makes,
// Render API keys, disconnect, and reading for Sam. The network is faked with each service's answer shapes.
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("connected");
process.env.SESSION_SECRET = "x".repeat(40);
Object.assign(process.env, { GITHUB_OAUTH_CLIENT_ID: "gh-id", GITHUB_OAUTH_CLIENT_SECRET: "gh-secret", GOOGLE_CLIENT_ID: "g-id", GOOGLE_CLIENT_SECRET: "g-secret", MICROSOFT_CLIENT_ID: "m-id", MICROSOFT_CLIENT_SECRET: "m-sec", NOTION_CLIENT_ID: "n-id", NOTION_CLIENT_SECRET: "n-sec", CANVA_CLIENT_ID: "c-id", CANVA_CLIENT_SECRET: "c-sec", SPOTIFY_CLIENT_ID: "s-id", SPOTIFY_CLIENT_SECRET: "s-sec" , SLACK_CLIENT_ID: "s", SLACK_CLIENT_SECRET: "s", LINKEDIN_CLIENT_ID: "l", LINKEDIN_CLIENT_SECRET: "l", DROPBOX_CLIENT_ID: "d", DROPBOX_CLIENT_SECRET: "d", TODOIST_CLIENT_ID: "t", TODOIST_CLIENT_SECRET: "t", ZOOM_CLIENT_ID: "z", ZOOM_CLIENT_SECRET: "z" });
const { db, init } = require(repo + "/lib/db.js");
const C = require(repo + "/lib/connected.js");
const calls = [];
let refreshNow = 0;
C._setFetch(async (url, o = {}) => {
  const body = o.body ? String(o.body) : "";
  calls.push({ url, method: o.method || "GET", auth: o.headers?.Authorization, body });
  const json = (d, status = 200) => ({ ok: status < 400, status, json: async () => d, text: async () => JSON.stringify(d) });
  if (url === "https://github.com/login/oauth/access_token") return json({ access_token: "gho_ACCESS", scope: "read:user,repo" });
  if (url === "https://oauth2.googleapis.com/token") return /refresh_token/.test(body) ? (refreshNow++, json({ access_token: "ya29.NEW", expires_in: 3600 })) : json({ access_token: "ya29.OLD", refresh_token: "1//REFRESH", expires_in: 3600, scope: "email" });
  if (url.startsWith("https://login.microsoftonline.com")) return json({ access_token: "ms-at", refresh_token: "ms-rt", expires_in: 3600 });
  if (url === "https://api.notion.com/v1/oauth/token") return json({ access_token: "secret_notion", workspace_name: "Ryder's Notion" });
  if (url === "https://api.canva.com/rest/v1/oauth/token") return json({ access_token: "canva-at", refresh_token: "canva-rt", expires_in: 14400 });
  if (url === "https://accounts.spotify.com/api/token") return json({ access_token: "sp-at", refresh_token: "sp-rt", expires_in: 3600 });
  if (url === "https://api.github.com/user") return json({ login: "ryder" });
  if (url.startsWith("https://api.github.com/user/repos")) return json([{ full_name: "ryder/ezer", private: true, open_issues_count: 3 }]);
  if (url === "https://api.github.com/repos/ryder/ezer/issues") return json({ number: 42, html_url: "https://github.com/ryder/ezer/issues/42" });
  if (url === "https://openidconnect.googleapis.com/v1/userinfo") return json({ email: "ryder@gmail.com" });
  if (url.includes("gmail/v1/users/me/messages/send")) return json({ id: "msg1" });
  if (url.includes("calendar/v3/calendars/primary/events") && o.method === "POST") return json({ htmlLink: "https://calendar.google.com/e/1" });
  if (url.includes("calendar/v3/calendars/primary/events")) return json({ items: [{ summary: "Maths", start: { dateTime: "2026-12-01T09:00:00Z" } }] });
  if (url === "https://graph.microsoft.com/v1.0/me") return json({ mail: "ryder@outlook.com" });
  if (url.endsWith("/me/sendMail")) return { ok: true, status: 202, text: async () => "" };
  if (url.endsWith("/me/events")) return json({ webLink: "https://outlook.live.com/e/1" });
  if (url === "https://api.notion.com/v1/search") return json({ results: [{ id: "page-1" }] });
  if (url === "https://api.notion.com/v1/pages") return json({ url: "https://notion.so/new-page" });
  if (url === "https://api.canva.com/rest/v1/users/me/profile") return json({ profile: { display_name: "Ryder" } });
  if (url === "https://api.canva.com/rest/v1/designs") return json({ design: { urls: { edit_url: "https://www.canva.com/design/X/edit" } } });
  if (url === "https://api.spotify.com/v1/me") return json({ display_name: "Ryder" });
  if (url.startsWith("https://api.spotify.com/v1/search")) return json({ tracks: { items: [{ uri: "spotify:track:1" }, { uri: "spotify:track:2" }] } });
  if (url === "https://api.spotify.com/v1/me/playlists") return json({ id: "pl1", external_urls: { spotify: "https://open.spotify.com/playlist/pl1" } });
  if (url.includes("/v1/playlists/pl1/tracks")) return json({ snapshot_id: "s" });
  if (url.startsWith("https://api.render.com/v1/owners")) return o.headers?.Authorization === "Bearer rnd_GOODKEY_1234567890" ? json([{ owner: { name: "Ryder" } }]) : json({ message: "unauthorized" }, 401);
  if (url.startsWith("https://api.render.com/v1/services?")) return json([{ service: { id: "srv-abc", name: "ezer", type: "web_service" } }]);
  if (url === "https://api.render.com/v1/services/srv-abc/deploys") return json({ id: "dep-1" });
  if (url.startsWith("https://graph.facebook.com/v21.0/1234567890?")) return o.headers?.Authorization === "Bearer EAAGOODTOKEN_abcdefghijkl" ? json({ verified_name: "Ezer", display_phone_number: "+44 7700 900000" }) : json({ error: { message: "Invalid OAuth access token" } }, 401);
  if (url === "https://graph.facebook.com/v21.0/1234567890/messages") return json({ messages: [{ id: "wamid.1" }] });
  if (url.startsWith("https://api.telegram.org/bot12345:")) return url.endsWith("/getMe") ? json({ ok: true, result: { username: "ezer_bot" } }) : json({ ok: true, result: { message_id: 1 } });
  if (url.startsWith("https://discord.com/api/webhooks/1/abc")) return o.method === "POST" ? json({ id: "m1" }) : json({ name: "general" });
  if (url === "https://slack.com/api/oauth.v2.access") return json({ ok: true, authed_user: { access_token: "xoxp-user", scope: "chat:write" } });
  if (url === "https://slack.com/api/auth.test") return json({ ok: true, user: "ryder", team: "Ezer" });
  if (url.startsWith("https://slack.com/api/conversations.list")) return json({ ok: true, channels: [{ id: "C0123456", name: "general" }] });
  if (url === "https://slack.com/api/chat.postMessage") return json({ ok: true });
  if (url === "https://www.linkedin.com/oauth/v2/accessToken") return json({ access_token: "li-at", expires_in: 5000000 });
  if (url === "https://api.linkedin.com/v2/userinfo") return json({ name: "Ryder", sub: "abc" });
  if (url === "https://api.linkedin.com/v2/ugcPosts") return json({ id: "urn:li:share:1" });
  if (url === "https://api.dropboxapi.com/oauth2/token") return json({ access_token: "dbx-at", refresh_token: "dbx-rt", expires_in: 14400 });
  if (url === "https://api.dropboxapi.com/2/users/get_current_account") return json({ email: "ryder@dropbox.com" });
  if (url === "https://content.dropboxapi.com/2/files/upload") return json({ path_display: "/Ezer/Report.md" });
  if (url === "https://todoist.com/oauth/access_token") return json({ access_token: "td-at" });
  if (url === "https://api.todoist.com/api/v1/tasks") return json({ id: "t1", url: "https://app.todoist.com/t/1" });
  if (url === "https://zoom.us/oauth/token") return json({ access_token: "zm-at", refresh_token: "zm-rt", expires_in: 3600 });
  if (url === "https://api.zoom.us/v2/users/me") return json({ email: "ryder@zoom.us" });
  if (url === "https://api.zoom.us/v2/users/me/meetings") return json({ join_url: "https://zoom.us/j/1" });
  return json({ message: "not found " + url }, 404);
});
(async () => {
  await init(); C.setSecret("test-secret");
  const uid = await db.insert("INSERT INTO users(username,password_hash,plan,role) VALUES('conn','h','free','user')");
  const other = await db.insert("INSERT INTO users(username,password_hash,plan,role) VALUES('conn2','h','free','user')");
  const user = { id: uid }, base = "https://ezer.uk";
  const login = async (p, sess = {}) => { const url = new URL(C.startLogin(sess, p, base)); return { url, sess, state: url.searchParams.get("state") }; };

  await t("tokens are encrypted (AES-GCM) and tamper-proof", () => {
    const e = C.enc("secret-token"); assert.notEqual(e, "secret-token"); assert.doesNotMatch(e, /secret-token/); assert.equal(C.dec(e), "secret-token");
    const parts = e.split("."); parts[3] = Buffer.from("tampered").toString("base64"); assert.throws(() => C.dec(parts.join(".")));
  });
  await t("login link: right URL, redirect, scopes, one-time state, PKCE where supported", async () => {
    const g = await login("google");
    assert.equal(g.url.origin + g.url.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
    assert.equal(g.url.searchParams.get("redirect_uri"), "https://ezer.uk/oauth/google/callback");
    assert.match(g.url.searchParams.get("scope"), /gmail\.send/); assert.equal(g.url.searchParams.get("code_challenge_method"), "S256");
    assert.equal(g.url.searchParams.get("access_type"), "offline"); assert.ok(g.sess.oauth.google.verifier);
    const gh = await login("github"); assert.equal(gh.url.searchParams.get("code_challenge"), null);
  });
  await t("not set up yet → a clear message, never a broken login", () => {
    const save = process.env.SPOTIFY_CLIENT_ID; delete process.env.SPOTIFY_CLIENT_ID;
    assert.throws(() => C.startLogin({}, "spotify", base), /isn't set up on Ezer yet/); assert.equal(C.configured("spotify"), false);
    process.env.SPOTIFY_CLIENT_ID = save;
  });
  await t("callback: wrong or reused state is refused; right one stores the account encrypted", async () => {
    const g = await login("github");
    await assert.rejects(C.finishLogin(user, g.sess, "github", { code: "c", state: "WRONG" }, base), /expired or didn't start here/);
    await assert.rejects(C.finishLogin(user, g.sess, "github", { code: "c", state: g.state }, base), /expired or didn't start here/, "state was used up by the failed try");
    const g2 = await login("github");
    const r = await C.finishLogin(user, g2.sess, "github", { code: "c", state: g2.state }, base);
    assert.deepEqual(r, { provider: "github", label: "ryder" });
    const row = await db.get("SELECT * FROM connected_accounts WHERE user_id=? AND provider='github'", uid);
    assert.doesNotMatch(JSON.stringify(row), /gho_ACCESS/); assert.equal(await C.token(uid, "github"), "gho_ACCESS");
    await assert.rejects(C.finishLogin(user, g2.sess, "github", { code: "c", state: g2.state }, base), /expired/, "can't replay");
    await assert.rejects(C.finishLogin(user, (await login("github")).sess, "github", { error: "access_denied", state: "x" }, base), /cancelled/);
  });
  await t("every service logs in (token exchange format per service)", async () => {
    for (const p of ["google", "microsoft", "notion", "canva", "spotify"]) { const l = await login(p); const r = await C.finishLogin(user, l.sess, p, { code: "code-" + p, state: l.state }, base); assert.ok(r.label, p); }
    const ex = calls.filter(c => /token$/.test(c.url) && c.method === "POST");
    assert.ok(ex.find(c => c.url.includes("notion")).auth.startsWith("Basic "), "Notion uses Basic auth");
    assert.match(ex.find(c => c.url.includes("oauth2.googleapis")).body, /code_verifier=/, "Google sends the PKCE verifier");
    const list = await C.list(user); assert.equal(list.filter(a => a.connected).length, 6);
    assert.ok(!JSON.stringify(list).match(/ya29|secret_notion|gho_/), "no tokens in what the browser gets");
  });
  await t("expired login is refreshed automatically", async () => {
    await db.run("UPDATE connected_accounts SET expires_at='2000-01-01T00:00:00.000Z' WHERE user_id=? AND provider='google'", uid);
    assert.equal(await C.token(uid, "google"), "ya29.NEW"); assert.equal(refreshNow, 1);
    assert.equal(await C.token(uid, "google"), "ya29.NEW"); assert.equal(refreshNow, 1, "only refreshed when expired");
  });
  await t("buttons do the real thing", async () => {
    calls.length = 0;
    assert.match((await C.act(user, { provider: "google", action: "send-email", data: { to: "mum@example.com", subject: "Dinner — Friday?", body: "Hi" } })).done, /Sent from your Gmail/);
    const raw = Buffer.from(JSON.parse(calls.at(-1).body).raw.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
    assert.match(raw, /To: mum@example.com/); assert.match(raw, /Subject: =\?UTF-8\?B\?/);
    await assert.rejects(C.act(user, { provider: "google", action: "send-email", data: { subject: "x" } }), /who the email is to/);
    assert.match((await C.act(user, { provider: "microsoft", action: "send-email", data: { to: "a@b.com", subject: "s", body: "b" } })).done, /Outlook/);
    const ev = await C.act(user, { provider: "google", action: "add-event", data: { title: "Maths", start: "2026-12-03T16:00", end: "2026-12-03T17:00" }, tz: "Europe/London" });
    assert.equal(ev.url, "https://calendar.google.com/e/1");
    assert.deepEqual(JSON.parse(calls.at(-1).body).start, { dateTime: "2026-12-03T16:00:00", timeZone: "Europe/London" });
    assert.match((await C.act(user, { provider: "microsoft", action: "add-event", data: { title: "x", start: "2026-12-03", allDay: true } })).done, /Outlook calendar/);
    const n = await C.act(user, { provider: "notion", action: "save-doc", data: { title: "Report", content: "## Aim\n- light\nText" } });
    assert.equal(n.url, "https://notion.so/new-page"); const nb = JSON.parse(calls.at(-1).body);
    assert.deepEqual(nb.children.map(b => b.type), ["heading_2", "bulleted_list_item", "paragraph"]); assert.deepEqual(nb.parent, { page_id: "page-1" });
    assert.match((await C.act(user, { provider: "canva", action: "create-design", data: { format: "poster", title: "Bake sale" } })).url, /canva.com\/design/);
    assert.deepEqual(JSON.parse(calls.at(-1).body).design_type, { type: "custom", width: 1191, height: 1684 });
    assert.match((await C.act(user, { provider: "spotify", action: "make-playlist", data: { query: "lofi" } })).done, /2 songs/);
    assert.match((await C.act(user, { provider: "github", action: "create-issue", data: { repo: "ryder/ezer", title: "Bug", body: "x" } })).done, /#42/);
    for (const bad of ["../etc", "a/..", ".x/y", "a/b/c"]) await assert.rejects(C.act(user, { provider: "github", action: "create-issue", data: { repo: bad, title: "x" } }), /Which repository/, bad);
  });
  await t("Render: own API key, checked before saving; deploy button", async () => {
    await assert.rejects(C.saveApiKey(user, "render", "rnd_BADKEY_12345678901"), /didn't accept that key/);
    assert.deepEqual(await C.saveApiKey(user, "render", "rnd_GOODKEY_1234567890"), { provider: "render", label: "Ryder" });
    assert.match((await C.act(user, { provider: "render", action: "deploy", data: { serviceId: "srv-abc" } })).done, /Deploy dep-1/);
  });
  await t("v6.0 accounts: WhatsApp, Telegram, Discord (keys) and Slack, LinkedIn, Dropbox, Todoist, Zoom (logins)", async () => {
    await assert.rejects(C.saveApiKey(user, "whatsapp", { phoneId: "abc", key: "EAAGOODTOKEN_abcdefghijkl" }), /Phone number ID/);
    await assert.rejects(C.saveApiKey(user, "whatsapp", { phoneId: "1234567890", key: "EAABADTOKEN_abcdefghijklm" }), /didn't accept/);
    assert.equal((await C.saveApiKey(user, "whatsapp", { phoneId: "1234567890", key: "EAAGOODTOKEN_abcdefghijkl" })).label, "Ezer +44 7700 900000");
    const row = await db.get("SELECT access_enc FROM connected_accounts WHERE user_id=? AND provider='whatsapp'", uid); assert.doesNotMatch(row.access_enc, /EAAGOOD/);
    await assert.rejects(C.act(user, { provider: "whatsapp", action: "send-message", data: { text: "hi" } }), /Which number/);
    assert.match((await C.act(user, { provider: "whatsapp", action: "send-message", data: { text: "hi", to: "+44 7700 900123" } })).done, /\+447700900123/);
    assert.deepEqual(JSON.parse(calls.at(-1).body), { messaging_product: "whatsapp", to: "447700900123", type: "text", text: { body: "hi" } });
    await assert.rejects(C.saveApiKey(user, "telegram", { key: "nope", chatId: "123" }), /Bot token/);
    assert.equal((await C.saveApiKey(user, "telegram", { key: "12345:" + "a".repeat(35), chatId: "987654" })).label, "@ezer_bot");
    assert.match((await C.act(user, { provider: "telegram", action: "send-message", data: { text: "yo" } })).done, /Telegram/);
    assert.deepEqual(JSON.parse(calls.at(-1).body), { chat_id: "987654", text: "yo" });
    await assert.rejects(C.saveApiKey(user, "discord", { key: "https://evil.example/api/webhooks/1/abc" }), /Webhook URL/);
    assert.equal((await C.saveApiKey(user, "discord", { key: "https://discord.com/api/webhooks/1/abc" })).label, "#general");
    assert.match((await C.act(user, { provider: "discord", action: "send-message", data: { text: "@everyone hi" } })).done, /Discord/);
    assert.deepEqual(JSON.parse(calls.at(-1).body).allowed_mentions, { parse: [] });
    for (const p of ["slack", "linkedin", "dropbox", "todoist", "zoom"]) { const l = await login(p); assert.equal(l.url.searchParams.get("redirect_uri"), `https://ezer.uk/oauth/${p}/callback`, p); await C.finishLogin(user, l.sess, p, { code: "c", state: l.state }, base); }
    assert.equal((await C.list(user)).find(a => a.id === "slack").account, "ryder (Ezer)");
    assert.match((await C.act(user, { provider: "slack", action: "send-message", data: { text: "hey", channel: "#general" } })).done, /#general/);
    assert.equal(JSON.parse(calls.at(-1).body).channel, "C0123456");
    assert.match((await C.act(user, { provider: "linkedin", action: "post", data: { text: "Launched Ezer 44" } })).done, /LinkedIn/);
    assert.equal(JSON.parse(calls.at(-1).body).author, "urn:li:person:abc");
    assert.match((await C.act(user, { provider: "dropbox", action: "save-doc", data: { title: "Report", content: "x" } })).done, /\/Ezer\/Report.md/);
    assert.match((await C.act(user, { provider: "todoist", action: "add-task", data: { title: "Homework", due: "2026-12-02" } })).url, /todoist/);
    assert.equal(JSON.parse(calls.at(-1).body).due_date, "2026-12-02");
    const z = await C.act(user, { provider: "zoom", action: "create-meeting", data: { title: "Standup", start: "2026-12-03T09:00", end: "2026-12-03T09:30" }, tz: "Europe/London" });
    assert.equal(z.url, "https://zoom.us/j/1"); assert.equal(JSON.parse(calls.at(-1).body).duration, 30);
    const pr = await C.prompt(user); assert.match(pr, /WhatsApp/); assert.match(pr, /Zoom/);
  });
  await t("another member can't use your accounts", async () => {
    await assert.rejects(C.act({ id: other }, { provider: "google", action: "send-email", data: { to: "a@b.com" } }), /Connect your Google/);
  });
  await t("Sam reads your accounts only when the message is about them", async () => {
    assert.deepEqual(await C.forMessage(user, "what's 2+2"), []);
    const r = await C.forMessage(user, "what issues are open in my github repos?"); assert.match(r[0].text, /ryder\/ezer \(private\), 3 open issues/);
    assert.match((await C.forMessage(user, "what's on my google calendar"))[0].text, /Maths/);
    assert.match((await C.forMessage(user, "list my render services"))[0].text, /ezer \(srv-abc/);
    const pr = await C.prompt(user); assert.match(pr, /send emails from their Gmail/); assert.match(pr, /"type":"issue"/); assert.match(pr, /never say you already sent/);
  });
  await t("disconnect deletes the login straight away", async () => {
    await C.disconnect(user, "google");
    assert.equal(await db.get("SELECT 1 AS x FROM connected_accounts WHERE user_id=? AND provider='google'", uid), undefined);
    await assert.rejects(C.token(uid, "google"), /Connect your Google/);
  });
  done("connected");
  await db.close();
})();
