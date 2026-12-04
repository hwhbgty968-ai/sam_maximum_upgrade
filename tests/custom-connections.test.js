// Unit tests for Custom Connections (SSRF safety, encrypted secrets, webhooks/APIs/MCP)
// plus new ChatGPT-style connectors and encrypted in-app admin OAuth setup.
const assert = require("node:assert/strict");
const repo = process.argv[2] || require("path").join(__dirname, "..");
const { t, done } = require("./_env")("custom-connections");
const { db, init } = require(repo + "/lib/db.js");
const C = require(repo + "/lib/connected.js");
const CC = require(repo + "/lib/custom-connections.js");

(async () => {
  await init();
  C.setSecret("test-secret-custom-conns");

  const u1 = await db.insert("INSERT INTO users(username,password_hash,plan,role) VALUES('cc_u1','h','free','user')");
  const u2 = await db.insert("INSERT INTO users(username,password_hash,plan,role) VALUES('cc_u2','h','free','user')");

  const outbound = [];
  CC._setLookup(async host => {
    if (host === "private.evil.test") return [{ address: "169.254.169.254", family: 4 }];
    if (host === "loop.evil.test") return [{ address: "127.0.0.1", family: 4 }];
    return [{ address: "93.184.216.34", family: 4 }];
  });
  CC._setFetch(async (url, opts = {}) => {
    outbound.push({ url, method: opts.method, headers: opts.headers, body: opts.body });
    return { ok: true, status: 200, text: async () => JSON.stringify({ ok: true, received: true }) };
  });

  await t("SSRF protection blocks http://, localhost, private IPs, and DNS resolving to internal metadata IPs", async () => {
    for (const bad of [
      "http://hooks.zapier.com/test",
      "https://localhost/hook",
      "https://127.0.0.1/hook",
      "https://10.0.0.1/hook",
      "https://169.254.169.254/latest/meta-data",
      "https://192.168.1.5/api",
      "https://mybox.internal/hook",
      "https://private.evil.test/hook",
      "https://loop.evil.test/hook",
      "https://user:pass@hooks.zapier.com/hook"
    ]) {
      await assert.rejects(CC.assertSafeUrl(bad), /https:\/\/|not allowed|private|internal|Auth section/i, bad);
    }
    const ok = await CC.assertSafeUrl("https://hooks.zapier.com/hooks/catch/123/abc");
    assert.equal(ok, "https://hooks.zapier.com/hooks/catch/123/abc");
  });

  await t("creates, lists without leaking secrets, tests, triggers, isolates per user, and removes custom connections", async () => {
    const created = await CC.create(u1, {
      name: "My Zapier",
      icon: "⚡",
      kind: "webhook",
      url: "https://hooks.zapier.com/hooks/catch/1/xyz",
      method: "POST",
      authType: "bearer",
      secret: "super-secret-zapier-token",
      description: "Send leads"
    });
    assert.equal(created.name, "My Zapier");
    assert.equal(created.hasSecret, true);
    assert.ok(!JSON.stringify(created).includes("super-secret-zapier-token"), "secret must never be returned to browser");

    // Stored encrypted in DB
    const raw = await db.get("SELECT secret_enc FROM custom_connections WHERE id=?", created.id);
    assert.ok(raw.secret_enc && !raw.secret_enc.includes("super-secret-zapier-token"));

    // User 2 cannot see, test, trigger, or delete User 1's connection
    assert.deepEqual(await CC.list(u2), []);
    await assert.rejects(CC.test(u2, created.id), /not found/i);
    await assert.rejects(CC.act(u2, created.id, { payload: { a: 1 } }), /not found/i);
    await assert.rejects(CC.remove(u2, created.id), /not found/i);

    // Test & act send the decrypted bearer token
    outbound.length = 0;
    const tr = await CC.test(u1, created.id);
    assert.equal(tr.ok, true);
    assert.equal(outbound[0].headers.Authorization, "Bearer super-secret-zapier-token");

    const ar = await CC.act(u1, created.id, { payload: { lead: "Alex" } });
    assert.match(ar.done, /My Zapier/);
    assert.deepEqual(JSON.parse(outbound[1].body), { lead: "Alex" });

    // Prompt mentions the user's custom connection
    const p = await CC.prompt(u1);
    assert.match(p, /My Zapier/);

    await CC.remove(u1, created.id);
    assert.deepEqual(await CC.list(u1), []);
  });

  await t("custom MCP server sends JSON-RPC tools/list on test and tools/call on act", async () => {
    const mcp = await CC.create(u1, {
      name: "Company MCP",
      icon: "🤖",
      kind: "mcp",
      url: "https://mcp.example.com/rpc",
      authType: "header",
      authHeader: "X-API-Key",
      secret: "mcp-key-12345"
    });
    outbound.length = 0;
    await CC.test(u1, mcp.id);
    assert.equal(JSON.parse(outbound[0].body).method, "tools/list");
    assert.equal(outbound[0].headers["X-API-Key"], "mcp-key-12345");

    await CC.act(u1, mcp.id, { tool: "create_ticket", arguments: { title: "Hi" } });
    const req = JSON.parse(outbound[1].body);
    assert.equal(req.method, "tools/call");
    assert.equal(req.params.name, "create_ticket");
    assert.deepEqual(req.params.arguments, { title: "Hi" });
  });

  await t("in-app admin OAuth setup saves encrypted credentials, activates OAuth immediately, and survives reload", async () => {
    delete process.env.LINEAR_CLIENT_ID;
    delete process.env.LINEAR_CLIENT_SECRET;
    assert.equal(C.oauthConfigured("linear"), false);

    const saved = await C.saveOAuthConfig("linear", "lin_client_123456", "lin_secret_abcdef");
    assert.equal(saved.configured, true);
    assert.equal(saved.source, "db");
    assert.ok(!JSON.stringify(saved).includes("lin_secret_abcdef"));
    assert.equal(C.oauthConfigured("linear"), true);

    // Reload from DB and verify still active
    await C.loadOAuthConfig();
    assert.equal(C.oauthConfigured("linear"), true);
    const url = new URL(C.startLogin({}, "linear", "https://ezer.uk"));
    assert.equal(url.searchParams.get("client_id"), "lin_client_123456");

    // Raw DB value is encrypted
    const row = await db.get("SELECT value FROM app_settings WHERE key='oauth_creds:linear'");
    assert.ok(row && !row.value.includes("lin_secret_abcdef"));

    // Setup list never leaks secret
    const setup = C.setupList("https://ezer.uk");
    assert.ok(!JSON.stringify(setup).includes("lin_secret_abcdef"));

    await C.deleteOAuthConfig("linear");
    assert.equal(C.oauthConfigured("linear"), false);
  });

  await t("30 built-in connectors across ChatGPT-style categories including dual-mode personal tokens", async () => {
    const items = await C.list({ id: u1 });
    assert.ok(items.length >= 28, "expected expanded connector directory, got " + items.length);
    for (const id of ["github", "google", "gdrive", "microsoft", "onedrive", "notion", "canva", "figma", "spotify", "linear", "jira", "asana", "trello", "airtable", "hubspot", "clickup", "monday", "vercel", "gitlab", "box", "stripe_acc", "slack", "discord", "zoom", "todoist", "dropbox"]) {
      assert.ok(items.some(a => a.id === id), "missing provider " + id);
    }
    const gh = items.find(a => a.id === "github");
    assert.equal(gh.keyAvailable, true, "GitHub supports personal access token fallback");
    assert.equal(gh.available, true, "GitHub is immediately connectable per user");
  });

  done("custom-connections");
  await db.close();
})();
