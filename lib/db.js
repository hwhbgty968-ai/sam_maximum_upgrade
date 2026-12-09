// Database layer. Sam runs on either engine with the same code:
//   • Postgres (e.g. Neon) when DATABASE_URL is set: permanent, survives restarts and redeploys.
//   • SQLite (a file in DATA_DIR) otherwise: zero setup, ideal for running Sam on your own computer.
//
// Every call is async:  await db.get(sql, ...params)  → first row or undefined
//                       await db.all(sql, ...params)  → rows
//                       await db.run(sql, ...params)  → number of rows changed
//                       await db.insert(sql, ...params) → new row id
//                       await db.tx(async t => { …same methods on t… })  → all-or-nothing
// SQL is written once, in a dialect both engines understand: "?" placeholders, datetime('now'[, '-1 day']),
// lower(x) for case-insensitive matching, substr() instead of date(). Migrations only ever ADD things.
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "..");
const DB_PATH = path.join(DATA_DIR, "sam.sqlite");
const DATABASE_URL = (process.env.DATABASE_URL || "").trim();
const engine = DATABASE_URL ? "postgres" : "sqlite";

// Plain values only: booleans become 1/0 (both engines store flags as integers), undefined becomes NULL.
const norm = v => (v === undefined ? null : typeof v === "boolean" ? (v ? 1 : 0) : v);

// ---------------------------------------------------------------- SQLite
class SqliteDb {
  constructor(file) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const Database = require("better-sqlite3");
    this.raw = new Database(file);
    this.raw.pragma("journal_mode = WAL");
    this.raw.pragma("busy_timeout = 5000");
    this.engine = "sqlite";
    this.location = file;
    this.cache = new Map();
    this.txChain = Promise.resolve();
    this.txCount = 0; // transactions running or queued
    const self = this;
    // The transaction handle runs statements directly (no waiting), so it never deadlocks on itself.
    this.direct = {
      get: (sql, ...p) => self.stmt(sql).get(...p.map(norm)),
      all: (sql, ...p) => self.stmt(sql).all(...p.map(norm)),
      run: (sql, ...p) => Number(self.stmt(sql).run(...p.map(norm)).changes),
      insert: (sql, ...p) => Number(self.stmt(sql).run(...p.map(norm)).lastInsertRowid),
      exec: sql => { self.raw.exec(sql); }
    };
  }
  stmt(sql) {
    let s = this.cache.get(sql);
    if (!s) { s = this.raw.prepare(sql); if (this.cache.size > 500) this.cache.clear(); this.cache.set(sql, s); }
    return s;
  }
  // SQLite has one connection, so a statement from another request would silently join an open transaction
  // (and be rolled back with it). Outside a transaction, wait until no transaction is running or queued.
  async idle() { while (this.txCount > 0) await this.txChain; }
  async get(sql, ...p) { await this.idle(); return this.direct.get(sql, ...p); }
  async all(sql, ...p) { await this.idle(); return this.direct.all(sql, ...p); }
  async run(sql, ...p) { await this.idle(); return this.direct.run(sql, ...p); }
  async insert(sql, ...p) { await this.idle(); return this.direct.insert(sql, ...p); }
  async exec(sql) { await this.idle(); this.direct.exec(sql); }
  async tx(fn) {
    this.txCount++; // counted at once (before any await), so statements issued after this call wait for it
    const prev = this.txChain;
    let release;
    this.txChain = new Promise(r => { release = r; });
    await prev;
    let begun = false;
    try {
      this.raw.exec("BEGIN IMMEDIATE");
      begun = true;
      const t = {
        get: async (...a) => this.direct.get(...a), all: async (...a) => this.direct.all(...a),
        run: async (...a) => this.direct.run(...a), insert: async (...a) => this.direct.insert(...a),
        exec: async sql => this.direct.exec(sql)
      };
      const result = await fn(t);
      this.raw.exec("COMMIT");
      return result;
    } catch (e) {
      if (begun) try { this.raw.exec("ROLLBACK"); } catch {}
      throw e;
    } finally {
      this.txCount--;
      release();
    }
  }
  async columns(table) { return this.direct.all(`PRAGMA table_info(${table})`).map(c => c.name); }
  async addColumn(table, column, definition) {
    if (!(await this.columns(table)).includes(column)) this.direct.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
  async close() { this.raw.close(); }
}

// ---------------------------------------------------------------- Postgres
// "?" → "$1, $2…", skipping anything inside quotes.
function toPg(sql) {
  let out = "", n = 0, quote = null;
  for (const ch of sql) {
    if (quote) { if (ch === quote) quote = null; out += ch; continue; }
    if (ch === "'" || ch === '"') { quote = ch; out += ch; continue; }
    out += ch === "?" ? "$" + ++n : ch;
  }
  return out;
}

// Neon-style URLs carry sslmode/channel_binding. We turn TLS on explicitly (with certificate checks)
// and drop those parameters so every version of the pg driver reads the URL the same way.
function pgConfig(url) {
  const u = new URL(url);
  const mode = u.searchParams.get("sslmode");
  ["sslmode", "channel_binding", "sslrootcert", "sslcert", "sslkey"].forEach(k => u.searchParams.delete(k));
  const local = ["localhost", "127.0.0.1", "::1", ""].includes(u.hostname);
  const ssl = mode === "disable" || (local && !mode) ? false : { rejectUnauthorized: mode !== "no-verify" };
  return { connectionString: u.toString(), ssl };
}

const RETRYABLE = /Connection terminated|ECONNRESET|EPIPE|ETIMEDOUT|terminating connection|server closed the connection|Client has encountered a connection error/i;
const NET = /^(ECONNREFUSED|ECONNRESET|ETIMEDOUT|EAI_AGAIN|ENETUNREACH|EHOSTUNREACH|EPIPE)$/;
// A failed connect shows up as an AggregateError (one error per address tried) with an empty message.
const retryable = e => ["57P01", "57P02", "57P03", "08000", "08003", "08006"].includes(e?.code) || NET.test(e?.code || "") || (e?.name === "AggregateError" || Array.isArray(e?.errors)) && (e.errors || []).every(x => NET.test(x?.code || "")) || RETRYABLE.test(e?.message || "");
const pause = ms => new Promise(r => setTimeout(r, ms));

class PgDb {
  constructor(url) {
    const pg = require("pg");
    // COUNT(*) and SUM() come back as int8/numeric; Sam's numbers are small, so read them as JS numbers.
    pg.types.setTypeParser(20, v => parseInt(v, 10));
    pg.types.setTypeParser(1700, v => parseFloat(v));
    this.engine = "postgres";
    const cfg = pgConfig(url);
    this.location = (() => { const u = new URL(cfg.connectionString); return `${u.hostname}/${u.pathname.slice(1)}`; })();
    this.pool = new pg.Pool({
      ...cfg,
      max: Number(process.env.PG_POOL_MAX) || 5,
      // Close idle connections well before Neon's compute sleeps, so we don't reuse dead ones.
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 20000
    });
    this.pool.on("error", e => console.warn("[sam] database connection dropped (will reconnect):", e.message));
    this.cache = new Map();
  }
  sql(s) {
    let c = this.cache.get(s);
    if (!c) { c = toPg(s); if (this.cache.size > 500) this.cache.clear(); this.cache.set(s, c); }
    return c;
  }
  async q(sql, params) {
    const text = this.sql(sql), values = params.map(norm);
    for (let i = 0; ; i++) {
      try { return await this.pool.query(text, values); }
      catch (e) {
        if (!retryable(e) || i >= 2) throw e; // up to 2 retries: Neon may have just woken up, or the network blipped
        await pause(250 * (i + 1));
      }
    }
  }
  static withReturning(sql) { return /\breturning\b/i.test(sql) ? sql : sql.replace(/;?\s*$/, " RETURNING id"); }
  async get(sql, ...p) { return (await this.q(sql, p)).rows[0]; }
  async all(sql, ...p) { return (await this.q(sql, p)).rows; }
  async run(sql, ...p) { return (await this.q(sql, p)).rowCount; }
  async insert(sql, ...p) { return Number((await this.q(PgDb.withReturning(sql), p)).rows[0].id); }
  async exec(sql) { await this.pool.query(sql); }
  async tx(fn) {
    let client;
    for (let i = 0; ; i++) {
      try { client = await this.pool.connect(); break; }
      catch (e) { if (!retryable(e) || i >= 2) throw e; await pause(250 * (i + 1)); }
    }
    const run = async (sql, p) => client.query(this.sql(sql), p.map(norm));
    try {
      await client.query("BEGIN");
      const t = {
        get: async (s, ...p) => (await run(s, p)).rows[0],
        all: async (s, ...p) => (await run(s, p)).rows,
        run: async (s, ...p) => (await run(s, p)).rowCount,
        insert: async (s, ...p) => Number((await run(PgDb.withReturning(s), p)).rows[0].id),
        exec: async s => { await client.query(s); }
      };
      const result = await fn(t);
      await client.query("COMMIT");
      return result;
    } catch (e) {
      try { await client.query("ROLLBACK"); } catch {}
      throw e;
    } finally {
      client.release();
    }
  }
  async columns(table) {
    return (await this.all("SELECT column_name AS name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name=?", table)).map(c => c.name);
  }
  async addColumn(table, column, definition) { await this.exec(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS ${column} ${definition}`); }
  async close() { await this.pool.end(); }
}

const db = engine === "postgres" ? new PgDb(DATABASE_URL) : new SqliteDb(DB_PATH);

// ---------------------------------------------------------------- Schema
// Tables in the order a backup must restore them (parents before children).
const TABLES = ["users", "conversations", "messages", "memories", "usage_log", "error_log", "password_resets", "assistants", "prompts", "app_settings", "credit_ledger", "admin_invites", "investor_invites", "audit_log", "plugin_connections", "plugin_activity", "workspace_projects", "workspace_tasks", "workspace_notes", "workspace_apps", "workspace_app_versions", "media_assets", "private_conversations", "private_messages", "private_memories", "self_upgrades", "email_tokens", "notifications", "advice", "creations", "creation_versions", "app_data", "dm_threads", "dm_members", "dm_messages", "dm_reactions", "dm_blocks", "dm_friends", "dm_reports", "chat_shares", "telemetry", "daily_usage", "lessons", "lesson_chunks", "push_subs", "prompt_likes", "prompt_reports", "shop_owned", "scheduled_tasks", "scheduled_task_runs", "funnel_visits", "funnel_events", "referrals", "custom_connections", "flashcard_decks", "flashcards", "canvas_docs", "canvas_versions", "app_likes", "app_comments", "creator_follows", "clips", "clip_likes", "clip_saves", "clip_comments", "clip_history"];

async function migrateSqlite() {
  const x = sql => db.exec(sql), add = (t, c, d) => db.addColumn(t, c, d);
  // ---- Original tables (unchanged) ----
  await x(`
CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS memories (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, content TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY(user_id) REFERENCES users(id));
CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, role TEXT NOT NULL, content TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY(user_id) REFERENCES users(id));
CREATE TABLE IF NOT EXISTS conversations (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, title TEXT NOT NULL DEFAULT 'New chat', mode TEXT NOT NULL DEFAULT 'chat', created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY(user_id) REFERENCES users(id));`);
  // ---- Earlier migrations (kept exactly as before) ----
  await add("messages", "conversation_id", "INTEGER");
  await add("messages", "mode", "TEXT DEFAULT 'chat'");
  await add("users", "age", "INTEGER");
  await x(`CREATE INDEX IF NOT EXISTS idx_conversations_user ON conversations(user_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id, id);`);
  // Move pre-conversation messages into a "Previous chat" conversation (runs once per old user).
  for (const { user_id } of await db.all("SELECT DISTINCT user_id FROM messages WHERE conversation_id IS NULL")) {
    await db.tx(async t => {
      const cid = await t.insert("INSERT INTO conversations (user_id, title, mode) VALUES (?, 'Previous chat', 'chat')", user_id);
      await t.run("UPDATE messages SET conversation_id=?, mode='chat' WHERE user_id=? AND conversation_id IS NULL", cid, user_id);
    });
  }
  // ---- Stage 1 ----
  await add("users", "role", "TEXT DEFAULT 'user'");
  await add("users", "last_login_at", "TEXT");
  await add("users", "last_ezer_at", "TEXT");
  await add("users", "last_zorple_at", "TEXT");
  await add("messages", "model", "TEXT");
  await x(`CREATE INDEX IF NOT EXISTS idx_users_username_nocase ON users(username COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS idx_memories_user ON memories(user_id, id);
CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS usage_log (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, provider TEXT, model TEXT, mode TEXT, input_tokens INTEGER DEFAULT 0, output_tokens INTEGER DEFAULT 0, estimated INTEGER DEFAULT 0, ok INTEGER DEFAULT 1, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS idx_usage_user ON usage_log(user_id, created_at);`);
  // ---- Stage 1b: admin + account security ----
  await add("users", "disabled", "INTEGER DEFAULT 0");
  await add("users", "password_changed_at", "TEXT");
  await x(`CREATE TABLE IF NOT EXISTS error_log (id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, request_id TEXT, user_id INTEGER, route TEXT, message TEXT, stack TEXT);
CREATE INDEX IF NOT EXISTS idx_error_log_time ON error_log(created_at);
CREATE TABLE IF NOT EXISTS password_resets (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, token_hash TEXT NOT NULL UNIQUE, expires_at TEXT NOT NULL, used_at TEXT, created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP);`);
  // ---- v3.2: chat management ----
  await add("conversations", "pinned", "INTEGER DEFAULT 0");
  await add("conversations", "archived", "INTEGER DEFAULT 0");
  await add("messages", "pinned", "INTEGER DEFAULT 0");
  await add("messages", "meta", "TEXT");
  await x(`CREATE INDEX IF NOT EXISTS idx_conversations_user_list ON conversations(user_id, archived, pinned, updated_at);
CREATE INDEX IF NOT EXISTS idx_messages_user_pinned ON messages(user_id, pinned);`);
  // ---- v3.3: personalisation ----
  await add("users", "settings", "TEXT");
  await add("conversations", "assistant", "TEXT");
  await x(`CREATE TABLE IF NOT EXISTS assistants (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, name TEXT NOT NULL, icon TEXT, instructions TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS idx_assistants_user ON assistants(user_id);
CREATE TABLE IF NOT EXISTS prompts (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS idx_prompts_user ON prompts(user_id);`);
  // ---- v4.0: engine-neutral sessions + case-insensitive username lookups ----
  await x(`CREATE TABLE IF NOT EXISTS user_sessions (sid TEXT PRIMARY KEY, sess TEXT NOT NULL, expire INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_user_sessions_expire ON user_sessions(expire);
CREATE INDEX IF NOT EXISTS idx_users_username_lower ON users(lower(username));`);
  // ---- v4.2: guest mode — daily message counts only (no chat text, no IP addresses) ----
  await x(`CREATE TABLE IF NOT EXISTS guest_usage (bucket TEXT NOT NULL, day TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (bucket, day));`);
  // ---- v4.3: plans and Sam Credits (no real money yet) ----
  await add("users", "plan", "TEXT DEFAULT 'free'");
  await x(`CREATE TABLE IF NOT EXISTS credit_ledger (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, month TEXT NOT NULL, delta INTEGER NOT NULL, kind TEXT NOT NULL,
  feature TEXT, model TEXT, tier TEXT, description TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS idx_credit_user_month ON credit_ledger(user_id, month);
CREATE UNIQUE INDEX IF NOT EXISTS idx_credit_allowance ON credit_ledger(user_id, month) WHERE kind='allowance';`);
  // ---- v4.5: Creator (owner) role, Creator usernames, admin invitations, audit log ----
  await add("users", "email", "TEXT");
  await add("users", "creator_handle", "TEXT");
  await db.exec("CREATE TABLE IF NOT EXISTS chat_requests (user_id INTEGER NOT NULL, client_id TEXT NOT NULL, conversation_id INTEGER, state TEXT NOT NULL, created_at TEXT DEFAULT (datetime('now')), PRIMARY KEY (user_id, client_id))");
  await add("users", "display_name", "TEXT"); await add("users", "username_changed_at", "TEXT");
  await x(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower ON users(lower(email)) WHERE email IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_handle_lower ON users(lower(creator_handle)) WHERE creator_handle IS NOT NULL;
CREATE TABLE IF NOT EXISTS admin_invites (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, invited_by INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', expires_at TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP, accepted_by INTEGER, accepted_at TEXT, revoked_at TEXT);
CREATE UNIQUE INDEX IF NOT EXISTS idx_invites_one_pending ON admin_invites(lower(email)) WHERE status='pending';
CREATE TABLE IF NOT EXISTS audit_log (id INTEGER PRIMARY KEY AUTOINCREMENT, actor_id INTEGER, action TEXT NOT NULL, target_id INTEGER, detail TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);`);
  // Investors (v6.24): their invitations live in their own table, so an Investor invitation can never be read as an admin one.
  await x(`CREATE TABLE IF NOT EXISTS investor_invites (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, invited_by INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', expires_at TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP, accepted_by INTEGER, accepted_at TEXT, revoked_at TEXT);
CREATE UNIQUE INDEX IF NOT EXISTS idx_investor_invites_one_pending ON investor_invites(lower(email)) WHERE status='pending';`);
  // ---- v4.6: plugins (per-user consent + activity log) ----
  await x(`
CREATE TABLE IF NOT EXISTS plugin_connections (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, plugin_id TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'connected',
  permissions TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE(user_id, plugin_id));
CREATE TABLE IF NOT EXISTS plugin_activity (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, plugin_id TEXT NOT NULL, action TEXT NOT NULL, detail TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS idx_plugin_activity_user ON plugin_activity(user_id, id);`);
  // v4.8: private productivity workspaces, browser-only App Builder and image gallery metadata.
  await x(`
CREATE TABLE IF NOT EXISTS workspace_projects (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, name TEXT NOT NULL, description TEXT DEFAULT '', created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS idx_workspace_projects_user ON workspace_projects(user_id, updated_at);
CREATE TABLE IF NOT EXISTS workspace_tasks (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, project_id INTEGER, title TEXT NOT NULL, description TEXT DEFAULT '', due_at TEXT, priority TEXT DEFAULT 'normal', status TEXT DEFAULT 'todo', created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS idx_workspace_tasks_user ON workspace_tasks(user_id, status, due_at);
CREATE TABLE IF NOT EXISTS workspace_notes (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, project_id INTEGER, title TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS idx_workspace_notes_user ON workspace_notes(user_id, updated_at);
CREATE TABLE IF NOT EXISTS workspace_apps (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, title TEXT NOT NULL, description TEXT DEFAULT '', html TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS idx_workspace_apps_user ON workspace_apps(user_id, updated_at);
CREATE TABLE IF NOT EXISTS workspace_app_versions (id INTEGER PRIMARY KEY AUTOINCREMENT, app_id INTEGER NOT NULL, user_id INTEGER NOT NULL, html TEXT NOT NULL, prompt TEXT DEFAULT '', created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS idx_workspace_app_versions_user ON workspace_app_versions(app_id, user_id, id);
CREATE TABLE IF NOT EXISTS media_assets (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, filename TEXT NOT NULL, prompt TEXT NOT NULL, size TEXT NOT NULL, mime_type TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS idx_media_assets_user ON media_assets(user_id, id);`);
  // ---- Creator Private Mode: its own tables, never read by normal chat, search, pins or memory ----
  await x(`
CREATE TABLE IF NOT EXISTS private_conversations (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, title TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS private_messages (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, conversation_id INTEGER NOT NULL, role TEXT NOT NULL, content TEXT NOT NULL, model TEXT, meta TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS private_memories (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, content TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS idx_private_conv_user ON private_conversations(user_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_private_msg_conv ON private_messages(conversation_id, user_id, id);`);
  // v4.9: private tables get the same columns as normal chats, so Private Mode has every normal feature.
  for (const [t, c, d] of [["private_conversations", "mode", "TEXT DEFAULT 'chat'"], ["private_conversations", "pinned", "INTEGER DEFAULT 0"], ["private_conversations", "archived", "INTEGER DEFAULT 0"],
    ["private_conversations", "assistant", "TEXT"], ["private_messages", "mode", "TEXT DEFAULT 'chat'"], ["private_messages", "pinned", "INTEGER DEFAULT 0"]]) await db.addColumn(t, c, d);
  await x(`CREATE TABLE IF NOT EXISTS self_upgrades (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, kind TEXT NOT NULL DEFAULT 'upgrade', request TEXT NOT NULL, instructions TEXT, status TEXT NOT NULL,
  title TEXT, payload TEXT, parent_id INTEGER, pr_number INTEGER, pr_url TEXT, branch TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);`);
  // v5.7: member email (confirm, log in with email, forgot password)
  await add("users", "email_verified_at", "TEXT");
  await x(`CREATE TABLE IF NOT EXISTS email_tokens (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, email TEXT NOT NULL, kind TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL, used_at TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);`);
  // Admins' emails were confirmed through their invitation link.
  await x(`UPDATE users SET email_verified_at=CURRENT_TIMESTAMP WHERE email IS NOT NULL AND email_verified_at IS NULL AND role IN ('admin','owner');`);
  // v5.9: 6-digit email codes count wrong guesses
  await add("email_tokens", "attempts", "INTEGER DEFAULT 0");
  // v5.10: in-app notifications (bell)
  await x(`CREATE TABLE IF NOT EXISTS notifications (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL, body TEXT, data TEXT, from_id INTEGER, read_at TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
  CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, id);`);
  // v5.11: member advice for upgrades
  // v6.9: public share links
  await x(`CREATE TABLE IF NOT EXISTS chat_shares (id INTEGER PRIMARY KEY AUTOINCREMENT, token TEXT NOT NULL UNIQUE, conversation_id INTEGER NOT NULL, user_id INTEGER NOT NULL, upto_id INTEGER NOT NULL, title TEXT, views INTEGER DEFAULT 0, created_at TEXT DEFAULT CURRENT_TIMESTAMP, revoked_at TEXT);
  CREATE INDEX IF NOT EXISTS idx_chat_shares_conv ON chat_shares(user_id, conversation_id);`);
  // v6.5: friends, reports, profile pictures
  await x(`CREATE TABLE IF NOT EXISTS dm_friends (user_a INTEGER NOT NULL, user_b INTEGER NOT NULL, requested_by INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at TEXT DEFAULT CURRENT_TIMESTAMP, responded_at TEXT, PRIMARY KEY(user_a, user_b));
  CREATE INDEX IF NOT EXISTS idx_dm_friends_b ON dm_friends(user_b);
  CREATE TABLE IF NOT EXISTS dm_reports (id INTEGER PRIMARY KEY AUTOINCREMENT, reporter_id INTEGER NOT NULL, reported_id INTEGER NOT NULL, message_id INTEGER, thread_id INTEGER, reason TEXT NOT NULL, details TEXT, snapshot TEXT, status TEXT NOT NULL DEFAULT 'open', reviewed_by INTEGER, reviewed_at TEXT, admin_note TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);`);
  await add("users", "avatar", "TEXT"); await add("users", "avatar_at", "TEXT");
  for (const [c, d] of [["ai_status", "TEXT"], ["ai_severity", "TEXT"], ["ai_summary", "TEXT"], ["evidence", "TEXT"]]) await add("dm_reports", c, d);
  // v6.3: Ezer Tab Guide connect keys
  await x(`CREATE TABLE IF NOT EXISTS extension_keys (user_id INTEGER PRIMARY KEY, key_hash TEXT NOT NULL UNIQUE, created_at TEXT DEFAULT CURRENT_TIMESTAMP, last_used_at TEXT);`);
  // v6.1: Messages (texting between members)
  await x(`CREATE TABLE IF NOT EXISTS dm_threads (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, title TEXT, created_by INTEGER NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE IF NOT EXISTS dm_members (thread_id INTEGER NOT NULL, user_id INTEGER NOT NULL, role TEXT DEFAULT 'member', last_read_id INTEGER DEFAULT 0, muted INTEGER DEFAULT 0, pinned INTEGER DEFAULT 0, joined_at TEXT DEFAULT CURRENT_TIMESTAMP, left_at TEXT, PRIMARY KEY(thread_id, user_id));
  CREATE INDEX IF NOT EXISTS idx_dm_members_user ON dm_members(user_id);
  CREATE TABLE IF NOT EXISTS dm_messages (id INTEGER PRIMARY KEY AUTOINCREMENT, thread_id INTEGER NOT NULL, user_id INTEGER, kind TEXT NOT NULL DEFAULT 'text', body TEXT DEFAULT '', reply_to INTEGER, meta TEXT DEFAULT '{}', created_at TEXT DEFAULT CURRENT_TIMESTAMP, edited_at TEXT, deleted_at TEXT, changed_at TEXT);
  CREATE INDEX IF NOT EXISTS idx_dm_messages_thread ON dm_messages(thread_id, id);
  CREATE TABLE IF NOT EXISTS dm_reactions (message_id INTEGER NOT NULL, user_id INTEGER NOT NULL, emoji TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(message_id, user_id, emoji));
  CREATE TABLE IF NOT EXISTS dm_blocks (user_id INTEGER NOT NULL, blocked_id INTEGER NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(user_id, blocked_id));`);
  await add("dm_threads", "avatar", "TEXT"); await add("dm_threads", "avatar_at", "TEXT"); // v6.18 group pictures
  await add("dm_threads", "sam_mode", "INTEGER DEFAULT 0"); // v6.19 Ezer Spaces
  await add("dm_blocks", "reason", "TEXT");
  await add("dm_members", "locked", "INTEGER DEFAULT 0"); await add("dm_threads", "system", "TEXT"); await add("users", "chat_pin_hash", "TEXT");
  // v6.0: Ezer 44 (apps with their own data + public links)
  for (const [c, d] of [["slug", "TEXT"], ["published", "INTEGER DEFAULT 0"], ["published_at", "TEXT"], ["public_write", "INTEGER DEFAULT 1"]]) await add("workspace_apps", c, d);
  await x(`CREATE TABLE IF NOT EXISTS app_data (id INTEGER PRIMARY KEY AUTOINCREMENT, app_id INTEGER NOT NULL, user_id INTEGER NOT NULL, collection TEXT NOT NULL, data TEXT NOT NULL, visitor TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
  CREATE INDEX IF NOT EXISTS idx_app_data ON app_data(app_id, collection, id);
  CREATE UNIQUE INDEX IF NOT EXISTS idx_apps_slug ON workspace_apps(slug) WHERE slug IS NOT NULL;`);
  // v5.17: Design Studio + Quiz Maker
  await x(`CREATE TABLE IF NOT EXISTS creations (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, kind TEXT NOT NULL, format TEXT, title TEXT, content TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE IF NOT EXISTS creation_versions (id INTEGER PRIMARY KEY AUTOINCREMENT, creation_id INTEGER NOT NULL, user_id INTEGER NOT NULL, content TEXT NOT NULL, prompt TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);`);
  // v5.16: members' own connected accounts (tokens encrypted; deliberately NOT in backups)
  await x(`CREATE TABLE IF NOT EXISTS connected_accounts (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, provider TEXT NOT NULL, label TEXT, access_enc TEXT, refresh_enc TEXT, expires_at TEXT, scopes TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE(user_id, provider));`);
  await x(`CREATE TABLE IF NOT EXISTS advice (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, text TEXT NOT NULL, title TEXT, sam_note TEXT, status TEXT NOT NULL DEFAULT 'new', upgrade_id INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP, reviewed_at TEXT);`);
  await x(`CREATE TABLE IF NOT EXISTS telemetry (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, event TEXT NOT NULL, detail TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
  CREATE INDEX IF NOT EXISTS idx_telemetry_event ON telemetry(event, created_at);`);
  // v6.11: daily limits per plan (App Builder, Image Studio, research, studios, council)
  await x(`CREATE TABLE IF NOT EXISTS daily_usage (user_id INTEGER NOT NULL, day TEXT NOT NULL, tool TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(user_id, day, tool));`);
  // v6.22: shop (themes, Sam looks)
  await x(`CREATE TABLE IF NOT EXISTS shop_owned (user_id INTEGER NOT NULL, item TEXT NOT NULL, created_at TEXT, PRIMARY KEY(user_id, item));`);
  // v6.21: prompt library: community picks (shared prompts, likes, reports)
  for (const [c, d] of [["shared", "INTEGER DEFAULT 0"], ["shared_at", "TEXT"], ["uses", "INTEGER DEFAULT 0"], ["hidden", "INTEGER DEFAULT 0"]]) await add("prompts", c, d);
  await x(`CREATE TABLE IF NOT EXISTS prompt_likes (prompt_id INTEGER NOT NULL, user_id INTEGER NOT NULL, PRIMARY KEY(prompt_id, user_id));
  CREATE TABLE IF NOT EXISTS prompt_reports (prompt_id INTEGER NOT NULL, user_id INTEGER NOT NULL, reason TEXT, PRIMARY KEY(prompt_id, user_id));`);
  // v6.15: push notifications (one row per device)
  await x(`CREATE TABLE IF NOT EXISTS push_subs (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, endpoint TEXT NOT NULL UNIQUE, p256dh TEXT NOT NULL, auth TEXT NOT NULL, prefs TEXT, name TEXT, created_at TEXT, last_ok_at TEXT, fails INTEGER NOT NULL DEFAULT 0);
  CREATE INDEX IF NOT EXISTS idx_push_subs_user ON push_subs(user_id);`);
  await add("push_subs", "last_error", "TEXT");
  // v6.14: lesson recorder (text only; audio is never stored)
  await x(`CREATE TABLE IF NOT EXISTS lessons (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, title TEXT NOT NULL, subject TEXT, status TEXT NOT NULL DEFAULT 'recording', seconds INTEGER NOT NULL DEFAULT 0, notes TEXT, created_at TEXT, updated_at TEXT);
  CREATE INDEX IF NOT EXISTS idx_lessons_user ON lessons(user_id, id);
  CREATE TABLE IF NOT EXISTS lesson_chunks (lesson_id INTEGER NOT NULL, user_id INTEGER NOT NULL, seq INTEGER NOT NULL, seconds INTEGER NOT NULL DEFAULT 0, text TEXT, PRIMARY KEY(lesson_id, seq));`);
  // v5.12: community member chat
  await x(`CREATE TABLE IF NOT EXISTS community_messages (id INTEGER PRIMARY KEY AUTOINCREMENT, sender_id INTEGER NOT NULL, recipient_id INTEGER, content TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY(sender_id) REFERENCES users(id));`);
  // v6.24: Stripe subscriptions (customer and subscription ids; a log of handled webhook events so a retry is never applied twice)
  for (const [c, d] of [["stripe_customer_id", "TEXT"], ["stripe_subscription_id", "TEXT"], ["stripe_status", "TEXT"]]) await add("users", c, d);
  await x(`CREATE TABLE IF NOT EXISTS stripe_events (id TEXT PRIMARY KEY, type TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);`);
  // v6.25: scheduled tasks and their run history (Command Centre)
  await x(`CREATE TABLE IF NOT EXISTS scheduled_tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    prompt TEXT NOT NULL,
    mode TEXT NOT NULL DEFAULT 'web',
    schedule_kind TEXT NOT NULL,
    schedule_spec TEXT NOT NULL,
    schedule_text TEXT NOT NULL,
    timezone TEXT NOT NULL DEFAULT 'UTC',
    status TEXT NOT NULL DEFAULT 'active',
    pause_reason TEXT,
    next_run_at TEXT,
    last_run_at TEXT,
    last_status TEXT,
    last_error TEXT,
    last_summary TEXT,
    last_conversation_id INTEGER,
    consecutive_failures INTEGER NOT NULL DEFAULT 0,
    locked_at TEXT,
    lock_owner TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX IF NOT EXISTS idx_scheduled_tasks_user ON scheduled_tasks(user_id, id);
  CREATE INDEX IF NOT EXISTS idx_scheduled_tasks_due ON scheduled_tasks(status, next_run_at);
  CREATE TABLE IF NOT EXISTS scheduled_task_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    trigger_kind TEXT NOT NULL DEFAULT 'schedule',
    status TEXT NOT NULL,
    conversation_id INTEGER,
    model TEXT,
    credits_charged INTEGER DEFAULT 0,
    summary TEXT,
    error TEXT,
    started_at TEXT DEFAULT CURRENT_TIMESTAMP,
    finished_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_scheduled_task_runs_task ON scheduled_task_runs(task_id, id);
  CREATE INDEX IF NOT EXISTS idx_scheduled_task_runs_user ON scheduled_task_runs(user_id, id);`);
  // v6.26: privacy-friendly signup-to-paid funnel + server-side referral rewards
  await add("users", "referral_code", "TEXT");
  await x(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_referral_code ON users(referral_code) WHERE referral_code IS NOT NULL;
  CREATE TABLE IF NOT EXISTS funnel_visits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    day TEXT NOT NULL,
    visitor_hash TEXT NOT NULL,
    page TEXT NOT NULL DEFAULT '/',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(day, visitor_hash)
  );
  CREATE INDEX IF NOT EXISTS idx_funnel_visits_day ON funnel_visits(day);
  CREATE TABLE IF NOT EXISTS funnel_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    stage TEXT NOT NULL,
    detail TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, stage)
  );
  CREATE INDEX IF NOT EXISTS idx_funnel_events_stage ON funnel_events(stage, created_at);
  CREATE TABLE IF NOT EXISTS referrals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    referrer_id INTEGER NOT NULL,
    referred_id INTEGER NOT NULL UNIQUE,
    code TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    referrer_credits INTEGER NOT NULL DEFAULT 0,
    referred_credits INTEGER NOT NULL DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    rewarded_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_referrals_referrer ON referrals(referrer_id, status);
  CREATE TABLE IF NOT EXISTS custom_connections (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    icon TEXT NOT NULL DEFAULT '🔌',
    kind TEXT NOT NULL DEFAULT 'webhook',
    url TEXT NOT NULL,
    method TEXT NOT NULL DEFAULT 'POST',
    auth_type TEXT NOT NULL DEFAULT 'none',
    auth_header TEXT,
    secret_enc TEXT,
    description TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX IF NOT EXISTS idx_custom_connections_user ON custom_connections(user_id, id);
  CREATE TABLE IF NOT EXISTS flashcard_decks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    subject TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX IF NOT EXISTS idx_flashcard_decks_user ON flashcard_decks(user_id, id);
  CREATE TABLE IF NOT EXISTS flashcards (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    deck_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    front TEXT NOT NULL,
    back TEXT NOT NULL,
    hint TEXT,
    ease REAL NOT NULL DEFAULT 2.5,
    interval_days INTEGER NOT NULL DEFAULT 0,
    reps INTEGER NOT NULL DEFAULT 0,
    lapses INTEGER NOT NULL DEFAULT 0,
    due_at TEXT DEFAULT CURRENT_TIMESTAMP,
    last_reviewed_at TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX IF NOT EXISTS idx_flashcards_deck ON flashcards(deck_id, due_at);
  CREATE TABLE IF NOT EXISTS canvas_docs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'doc',
    language TEXT,
    content TEXT NOT NULL DEFAULT '',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX IF NOT EXISTS idx_canvas_docs_user ON canvas_docs(user_id, updated_at);
  CREATE TABLE IF NOT EXISTS canvas_versions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    doc_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    content TEXT NOT NULL,
    note TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX IF NOT EXISTS idx_canvas_versions_doc ON canvas_versions(doc_id, id);
  CREATE TABLE IF NOT EXISTS clips (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    kind TEXT NOT NULL DEFAULT 'kinetic',
    title TEXT NOT NULL,
    caption TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL DEFAULT 'study',
    scenes_json TEXT NOT NULL DEFAULT '[]',
    bg_style TEXT NOT NULL DEFAULT 'aurora',
    app_slug TEXT,
    duration_sec INTEGER NOT NULL DEFAULT 20,
    likes_count INTEGER NOT NULL DEFAULT 0,
    views_count INTEGER NOT NULL DEFAULT 0,
    comments_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX IF NOT EXISTS idx_clips_created ON clips(created_at);
  CREATE TABLE IF NOT EXISTS clip_likes (
    clip_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY(clip_id, user_id)
  );
  CREATE TABLE IF NOT EXISTS clip_saves (
    clip_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY(clip_id, user_id)
  );
  CREATE TABLE IF NOT EXISTS clip_comments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    clip_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    body TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX IF NOT EXISTS idx_clip_comments_clip ON clip_comments(clip_id, id);
  CREATE TABLE IF NOT EXISTS clip_history (
    user_id INTEGER NOT NULL,
    clip_id INTEGER NOT NULL,
    watched_at TEXT DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY(user_id, clip_id)
  );
  CREATE INDEX IF NOT EXISTS idx_clip_history_user ON clip_history(user_id, watched_at);`);
  for (const [c, d] of [["source", "TEXT DEFAULT 'ezer'"], ["external_id", "TEXT"], ["external_url", "TEXT"], ["embed_url", "TEXT"], ["thumb_url", "TEXT"], ["creator_handle", "TEXT"]]) {
    await add("clips", c, d);
  }
  // Zorple Creations FYP engagement (views, likes, remixes, play time, category, tags, comments)
  for (const [c, d] of [["views", "INTEGER DEFAULT 0"], ["likes_count", "INTEGER DEFAULT 0"], ["remixes_count", "INTEGER DEFAULT 0"], ["play_seconds", "INTEGER DEFAULT 0"], ["mod_status", "TEXT DEFAULT ''"], ["category", "TEXT DEFAULT 'app'"], ["tags", "TEXT DEFAULT ''"], ["remixed_from", "INTEGER"], ["thumb", "TEXT"]]) {
    await add("workspace_apps", c, d);
  }
  await x(`
  CREATE TABLE IF NOT EXISTS app_likes (
    app_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (app_id, user_id)
  );
  CREATE INDEX IF NOT EXISTS idx_app_likes_user ON app_likes(user_id, created_at);
  CREATE TABLE IF NOT EXISTS app_comments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    app_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    body TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX IF NOT EXISTS idx_app_comments_app ON app_comments(app_id, id);
  CREATE TABLE IF NOT EXISTS app_reports (app_id INTEGER NOT NULL, user_id INTEGER NOT NULL, reason TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (app_id, user_id));
  CREATE TABLE IF NOT EXISTS creator_follows (
    follower_id INTEGER NOT NULL,
    creator_id INTEGER NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (follower_id, creator_id)
  );
  CREATE INDEX IF NOT EXISTS idx_creator_follows_creator ON creator_follows(creator_id);`);
}

// A fresh Postgres database gets the whole current schema at once; later changes are added below it.
async function migratePostgres() {
  await db.exec(`
-- SQLite-compatible datetime('now'[, modifier]) → 'YYYY-MM-DD HH:MM:SS' in UTC, so timestamps look the same on both engines.
CREATE OR REPLACE FUNCTION datetime(t text, modifier text DEFAULT NULL) RETURNS text LANGUAGE sql STABLE AS $fn$
  SELECT to_char((CASE WHEN t = 'now' THEN timezone('UTC', now()) ELSE t::timestamp END) + COALESCE(modifier::interval, interval '0'), 'YYYY-MM-DD HH24:MI:SS')
$fn$;
CREATE TABLE IF NOT EXISTS users (id SERIAL PRIMARY KEY, username TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL, created_at TEXT DEFAULT datetime('now'),
  age INTEGER, role TEXT DEFAULT 'user', last_login_at TEXT, disabled INTEGER DEFAULT 0, password_changed_at TEXT, settings TEXT);
CREATE TABLE IF NOT EXISTS conversations (id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), title TEXT NOT NULL DEFAULT 'New chat', mode TEXT NOT NULL DEFAULT 'chat',
  created_at TEXT DEFAULT datetime('now'), updated_at TEXT DEFAULT datetime('now'), pinned INTEGER DEFAULT 0, archived INTEGER DEFAULT 0, assistant TEXT);
CREATE TABLE IF NOT EXISTS messages (id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), role TEXT NOT NULL, content TEXT NOT NULL, created_at TEXT DEFAULT datetime('now'),
  conversation_id INTEGER, mode TEXT DEFAULT 'chat', model TEXT, pinned INTEGER DEFAULT 0, meta TEXT);
CREATE TABLE IF NOT EXISTS memories (id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), content TEXT NOT NULL, created_at TEXT DEFAULT datetime('now'));
CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS usage_log (id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, provider TEXT, model TEXT, mode TEXT, input_tokens INTEGER DEFAULT 0, output_tokens INTEGER DEFAULT 0,
  estimated INTEGER DEFAULT 0, ok INTEGER DEFAULT 1, created_at TEXT DEFAULT datetime('now'));
CREATE TABLE IF NOT EXISTS error_log (id SERIAL PRIMARY KEY, created_at TEXT DEFAULT datetime('now'), request_id TEXT, user_id INTEGER, route TEXT, message TEXT, stack TEXT);
CREATE TABLE IF NOT EXISTS password_resets (id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, token_hash TEXT NOT NULL UNIQUE, expires_at TEXT NOT NULL, used_at TEXT, created_by INTEGER,
  created_at TEXT DEFAULT datetime('now'));
CREATE TABLE IF NOT EXISTS assistants (id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, name TEXT NOT NULL, icon TEXT, instructions TEXT NOT NULL, created_at TEXT DEFAULT datetime('now'));
CREATE TABLE IF NOT EXISTS prompts (id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT DEFAULT datetime('now'));
CREATE TABLE IF NOT EXISTS user_sessions (sid TEXT PRIMARY KEY, sess TEXT NOT NULL, expire BIGINT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_users_username_lower ON users(lower(username));
CREATE INDEX IF NOT EXISTS idx_conversations_user_list ON conversations(user_id, archived, pinned, updated_at);
CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id, id);
CREATE INDEX IF NOT EXISTS idx_messages_user_pinned ON messages(user_id, pinned);
CREATE INDEX IF NOT EXISTS idx_memories_user ON memories(user_id, id);
CREATE INDEX IF NOT EXISTS idx_usage_user ON usage_log(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_error_log_time ON error_log(created_at);
CREATE INDEX IF NOT EXISTS idx_assistants_user ON assistants(user_id);
CREATE INDEX IF NOT EXISTS idx_prompts_user ON prompts(user_id);
CREATE INDEX IF NOT EXISTS idx_user_sessions_expire ON user_sessions(expire);`);
  // v4.2: guest mode — daily message counts only (no chat text, no IP addresses)
  await db.exec("CREATE TABLE IF NOT EXISTS guest_usage (bucket TEXT NOT NULL, day TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (bucket, day));");
  // v4.3: plans and Sam Credits (no real money yet)
  await db.addColumn("users", "plan", "TEXT DEFAULT 'free'");
  await db.exec(`CREATE TABLE IF NOT EXISTS credit_ledger (id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, month TEXT NOT NULL, delta INTEGER NOT NULL, kind TEXT NOT NULL,
  feature TEXT, model TEXT, tier TEXT, description TEXT, created_at TEXT DEFAULT datetime('now'));
CREATE INDEX IF NOT EXISTS idx_credit_user_month ON credit_ledger(user_id, month);
CREATE UNIQUE INDEX IF NOT EXISTS idx_credit_allowance ON credit_ledger(user_id, month) WHERE kind='allowance';`);
  // v4.5: Creator (owner) role, Creator usernames, admin invitations, audit log
  await db.addColumn("users", "email", "TEXT");
  await db.addColumn("users", "creator_handle", "TEXT");
  await db.exec("CREATE TABLE IF NOT EXISTS chat_requests (user_id INTEGER NOT NULL, client_id TEXT NOT NULL, conversation_id INTEGER, state TEXT NOT NULL, created_at TEXT DEFAULT datetime('now'), PRIMARY KEY (user_id, client_id))");
  await db.addColumn("users", "display_name", "TEXT"); await db.addColumn("users", "username_changed_at", "TEXT");
  await db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower ON users(lower(email)) WHERE email IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_handle_lower ON users(lower(creator_handle)) WHERE creator_handle IS NOT NULL;
CREATE TABLE IF NOT EXISTS admin_invites (id SERIAL PRIMARY KEY, email TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, invited_by INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', expires_at TEXT NOT NULL, created_at TEXT DEFAULT datetime('now'), accepted_by INTEGER, accepted_at TEXT, revoked_at TEXT);
CREATE UNIQUE INDEX IF NOT EXISTS idx_invites_one_pending ON admin_invites(lower(email)) WHERE status='pending';
CREATE TABLE IF NOT EXISTS audit_log (id SERIAL PRIMARY KEY, actor_id INTEGER, action TEXT NOT NULL, target_id INTEGER, detail TEXT, created_at TEXT DEFAULT datetime('now'));`);
  // Investors (v6.24): their invitations live in their own table, so an Investor invitation can never be read as an admin one.
  await db.exec(`CREATE TABLE IF NOT EXISTS investor_invites (id SERIAL PRIMARY KEY, email TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, invited_by INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', expires_at TEXT NOT NULL, created_at TEXT DEFAULT datetime('now'), accepted_by INTEGER, accepted_at TEXT, revoked_at TEXT);
CREATE UNIQUE INDEX IF NOT EXISTS idx_investor_invites_one_pending ON investor_invites(lower(email)) WHERE status='pending';`);
  await db.exec(`
CREATE TABLE IF NOT EXISTS plugin_connections (id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, plugin_id TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'connected',
  permissions TEXT, created_at TEXT DEFAULT datetime('now'), updated_at TEXT DEFAULT datetime('now'), UNIQUE(user_id, plugin_id));
CREATE TABLE IF NOT EXISTS plugin_activity (id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, plugin_id TEXT NOT NULL, action TEXT NOT NULL, detail TEXT, created_at TEXT DEFAULT datetime('now'));
CREATE INDEX IF NOT EXISTS idx_plugin_activity_user ON plugin_activity(user_id, id);`);
  for (const c of ["last_ezer_at", "last_zorple_at"]) await db.addColumn("users", c, "TEXT"); // "last active" on the admin dashboard
  // v4.8: private productivity workspaces, browser-only App Builder and image gallery metadata.
  await db.exec(`
CREATE TABLE IF NOT EXISTS workspace_projects (id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, name TEXT NOT NULL, description TEXT DEFAULT '', created_at TEXT DEFAULT datetime('now'), updated_at TEXT DEFAULT datetime('now'));
CREATE INDEX IF NOT EXISTS idx_workspace_projects_user ON workspace_projects(user_id, updated_at);
CREATE TABLE IF NOT EXISTS workspace_tasks (id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, project_id INTEGER, title TEXT NOT NULL, description TEXT DEFAULT '', due_at TEXT, priority TEXT DEFAULT 'normal', status TEXT DEFAULT 'todo', created_at TEXT DEFAULT datetime('now'), updated_at TEXT DEFAULT datetime('now'));
CREATE INDEX IF NOT EXISTS idx_workspace_tasks_user ON workspace_tasks(user_id, status, due_at);
CREATE TABLE IF NOT EXISTS workspace_notes (id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, project_id INTEGER, title TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT DEFAULT datetime('now'), updated_at TEXT DEFAULT datetime('now'));
CREATE INDEX IF NOT EXISTS idx_workspace_notes_user ON workspace_notes(user_id, updated_at);
CREATE TABLE IF NOT EXISTS workspace_apps (id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, title TEXT NOT NULL, description TEXT DEFAULT '', html TEXT NOT NULL, created_at TEXT DEFAULT datetime('now'), updated_at TEXT DEFAULT datetime('now'));
CREATE INDEX IF NOT EXISTS idx_workspace_apps_user ON workspace_apps(user_id, updated_at);
CREATE TABLE IF NOT EXISTS workspace_app_versions (id SERIAL PRIMARY KEY, app_id INTEGER NOT NULL, user_id INTEGER NOT NULL, html TEXT NOT NULL, prompt TEXT DEFAULT '', created_at TEXT DEFAULT datetime('now'));
CREATE INDEX IF NOT EXISTS idx_workspace_app_versions_user ON workspace_app_versions(app_id, user_id, id);
CREATE TABLE IF NOT EXISTS media_assets (id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, filename TEXT NOT NULL, prompt TEXT NOT NULL, size TEXT NOT NULL, mime_type TEXT NOT NULL, created_at TEXT DEFAULT datetime('now'));
CREATE INDEX IF NOT EXISTS idx_media_assets_user ON media_assets(user_id, id);`);
  await db.exec(`
CREATE TABLE IF NOT EXISTS private_conversations (id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, title TEXT NOT NULL, created_at TEXT DEFAULT datetime('now'), updated_at TEXT DEFAULT datetime('now'));
CREATE TABLE IF NOT EXISTS private_messages (id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, conversation_id INTEGER NOT NULL, role TEXT NOT NULL, content TEXT NOT NULL, model TEXT, meta TEXT, created_at TEXT DEFAULT datetime('now'));
CREATE TABLE IF NOT EXISTS private_memories (id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, content TEXT NOT NULL, created_at TEXT DEFAULT datetime('now'));
CREATE INDEX IF NOT EXISTS idx_private_conv_user ON private_conversations(user_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_private_msg_conv ON private_messages(conversation_id, user_id, id);`);
  // v4.9: private tables get the same columns as normal chats, so Private Mode has every normal feature.
  for (const [t, c, d] of [["private_conversations", "mode", "TEXT DEFAULT 'chat'"], ["private_conversations", "pinned", "INTEGER DEFAULT 0"], ["private_conversations", "archived", "INTEGER DEFAULT 0"],
    ["private_conversations", "assistant", "TEXT"], ["private_messages", "mode", "TEXT DEFAULT 'chat'"], ["private_messages", "pinned", "INTEGER DEFAULT 0"]]) await db.addColumn(t, c, d);
  await db.exec(`CREATE TABLE IF NOT EXISTS self_upgrades (id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, kind TEXT NOT NULL DEFAULT 'upgrade', request TEXT NOT NULL, instructions TEXT, status TEXT NOT NULL,
  title TEXT, payload TEXT, parent_id INTEGER, pr_number INTEGER, pr_url TEXT, branch TEXT, created_at TEXT DEFAULT datetime('now'), updated_at TEXT DEFAULT datetime('now'));`);
  await db.addColumn("users", "email_verified_at", "TEXT");
  await db.exec(`CREATE TABLE IF NOT EXISTS email_tokens (id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, email TEXT NOT NULL, kind TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL, used_at TEXT, created_at TEXT DEFAULT datetime('now'));`);
  await db.exec(`UPDATE users SET email_verified_at=datetime('now') WHERE email IS NOT NULL AND email_verified_at IS NULL AND role IN ('admin','owner');`);
  await db.addColumn("email_tokens", "attempts", "INTEGER DEFAULT 0");
  await db.exec(`CREATE TABLE IF NOT EXISTS notifications (id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL, body TEXT, data TEXT, from_id INTEGER, read_at TEXT, created_at TEXT DEFAULT datetime('now'));
  CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, id);`);
  await db.exec(`CREATE TABLE IF NOT EXISTS dm_friends (user_a INTEGER NOT NULL, user_b INTEGER NOT NULL, requested_by INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at TEXT DEFAULT datetime('now'), responded_at TEXT, PRIMARY KEY(user_a, user_b));
  CREATE INDEX IF NOT EXISTS idx_dm_friends_b ON dm_friends(user_b);
  CREATE TABLE IF NOT EXISTS dm_reports (id SERIAL PRIMARY KEY, reporter_id INTEGER NOT NULL, reported_id INTEGER NOT NULL, message_id INTEGER, thread_id INTEGER, reason TEXT NOT NULL, details TEXT, snapshot TEXT, status TEXT NOT NULL DEFAULT 'open', reviewed_by INTEGER, reviewed_at TEXT, admin_note TEXT, created_at TEXT DEFAULT datetime('now'));`);
  await db.addColumn("users", "avatar", "TEXT"); await db.addColumn("users", "avatar_at", "TEXT");
  for (const [c, d] of [["ai_status", "TEXT"], ["ai_severity", "TEXT"], ["ai_summary", "TEXT"], ["evidence", "TEXT"]]) await db.addColumn("dm_reports", c, d);
  await db.exec(`CREATE TABLE IF NOT EXISTS chat_shares (id SERIAL PRIMARY KEY, token TEXT NOT NULL UNIQUE, conversation_id INTEGER NOT NULL, user_id INTEGER NOT NULL, upto_id INTEGER NOT NULL, title TEXT, views INTEGER DEFAULT 0, created_at TEXT DEFAULT datetime('now'), revoked_at TEXT);
  CREATE INDEX IF NOT EXISTS idx_chat_shares_conv ON chat_shares(user_id, conversation_id);`);
  await db.exec(`CREATE TABLE IF NOT EXISTS extension_keys (user_id INTEGER PRIMARY KEY, key_hash TEXT NOT NULL UNIQUE, created_at TEXT DEFAULT datetime('now'), last_used_at TEXT);`);
  await db.exec(`CREATE TABLE IF NOT EXISTS dm_threads (id SERIAL PRIMARY KEY, kind TEXT NOT NULL, title TEXT, created_by INTEGER NOT NULL, created_at TEXT DEFAULT datetime('now'), updated_at TEXT DEFAULT datetime('now'));
  CREATE TABLE IF NOT EXISTS dm_members (thread_id INTEGER NOT NULL, user_id INTEGER NOT NULL, role TEXT DEFAULT 'member', last_read_id INTEGER DEFAULT 0, muted INTEGER DEFAULT 0, pinned INTEGER DEFAULT 0, joined_at TEXT DEFAULT datetime('now'), left_at TEXT, PRIMARY KEY(thread_id, user_id));
  CREATE INDEX IF NOT EXISTS idx_dm_members_user ON dm_members(user_id);
  CREATE TABLE IF NOT EXISTS dm_messages (id SERIAL PRIMARY KEY, thread_id INTEGER NOT NULL, user_id INTEGER, kind TEXT NOT NULL DEFAULT 'text', body TEXT DEFAULT '', reply_to INTEGER, meta TEXT DEFAULT '{}', created_at TEXT DEFAULT datetime('now'), edited_at TEXT, deleted_at TEXT, changed_at TEXT);
  CREATE INDEX IF NOT EXISTS idx_dm_messages_thread ON dm_messages(thread_id, id);
  CREATE TABLE IF NOT EXISTS dm_reactions (message_id INTEGER NOT NULL, user_id INTEGER NOT NULL, emoji TEXT NOT NULL, created_at TEXT DEFAULT datetime('now'), PRIMARY KEY(message_id, user_id, emoji));
  CREATE TABLE IF NOT EXISTS dm_blocks (user_id INTEGER NOT NULL, blocked_id INTEGER NOT NULL, created_at TEXT DEFAULT datetime('now'), PRIMARY KEY(user_id, blocked_id));`);
  await db.addColumn("dm_threads", "avatar", "TEXT"); await db.addColumn("dm_threads", "avatar_at", "TEXT");
  await db.addColumn("dm_threads", "sam_mode", "INTEGER DEFAULT 0");
  await db.addColumn("dm_blocks", "reason", "TEXT");
  await db.addColumn("dm_members", "locked", "INTEGER DEFAULT 0"); await db.addColumn("dm_threads", "system", "TEXT"); await db.addColumn("users", "chat_pin_hash", "TEXT");
  for (const [c, d] of [["slug", "TEXT"], ["published", "INTEGER DEFAULT 0"], ["published_at", "TEXT"], ["public_write", "INTEGER DEFAULT 1"]]) await db.addColumn("workspace_apps", c, d);
  await db.exec(`CREATE TABLE IF NOT EXISTS app_data (id SERIAL PRIMARY KEY, app_id INTEGER NOT NULL, user_id INTEGER NOT NULL, collection TEXT NOT NULL, data TEXT NOT NULL, visitor TEXT, created_at TEXT DEFAULT datetime('now'), updated_at TEXT DEFAULT datetime('now'));
  CREATE INDEX IF NOT EXISTS idx_app_data ON app_data(app_id, collection, id);
  CREATE UNIQUE INDEX IF NOT EXISTS idx_apps_slug ON workspace_apps(slug) WHERE slug IS NOT NULL;`);
  await db.exec(`CREATE TABLE IF NOT EXISTS creations (id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, kind TEXT NOT NULL, format TEXT, title TEXT, content TEXT NOT NULL, created_at TEXT DEFAULT datetime('now'), updated_at TEXT DEFAULT datetime('now'));
  CREATE TABLE IF NOT EXISTS creation_versions (id SERIAL PRIMARY KEY, creation_id INTEGER NOT NULL, user_id INTEGER NOT NULL, content TEXT NOT NULL, prompt TEXT, created_at TEXT DEFAULT datetime('now'));`);
  await db.exec(`CREATE TABLE IF NOT EXISTS connected_accounts (id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, provider TEXT NOT NULL, label TEXT, access_enc TEXT, refresh_enc TEXT, expires_at TEXT, scopes TEXT, created_at TEXT DEFAULT datetime('now'), updated_at TEXT DEFAULT datetime('now'), UNIQUE(user_id, provider));`);
  await db.exec(`CREATE TABLE IF NOT EXISTS advice (id SERIAL PRIMARY KEY, user_id INTEGER, text TEXT NOT NULL, title TEXT, sam_note TEXT, status TEXT NOT NULL DEFAULT 'new', upgrade_id INTEGER, created_at TEXT DEFAULT datetime('now'), reviewed_at TEXT);`);
  await db.exec(`CREATE TABLE IF NOT EXISTS telemetry (id SERIAL PRIMARY KEY, user_id INTEGER, event TEXT NOT NULL, detail TEXT, created_at TEXT DEFAULT datetime('now'));
  CREATE INDEX IF NOT EXISTS idx_telemetry_event ON telemetry(event, created_at);`);
  await db.exec(`CREATE TABLE IF NOT EXISTS daily_usage (user_id INTEGER NOT NULL, day TEXT NOT NULL, tool TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(user_id, day, tool));`);
  await db.exec(`CREATE TABLE IF NOT EXISTS shop_owned (user_id INTEGER NOT NULL, item TEXT NOT NULL, created_at TEXT, PRIMARY KEY(user_id, item));`);
  for (const [c, d] of [["shared", "INTEGER DEFAULT 0"], ["shared_at", "TEXT"], ["uses", "INTEGER DEFAULT 0"], ["hidden", "INTEGER DEFAULT 0"]]) await db.addColumn("prompts", c, d);
  await db.exec(`CREATE TABLE IF NOT EXISTS prompt_likes (prompt_id INTEGER NOT NULL, user_id INTEGER NOT NULL, PRIMARY KEY(prompt_id, user_id));
  CREATE TABLE IF NOT EXISTS prompt_reports (prompt_id INTEGER NOT NULL, user_id INTEGER NOT NULL, reason TEXT, PRIMARY KEY(prompt_id, user_id));`);
  await db.exec(`CREATE TABLE IF NOT EXISTS push_subs (id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, endpoint TEXT NOT NULL UNIQUE, p256dh TEXT NOT NULL, auth TEXT NOT NULL, prefs TEXT, name TEXT, created_at TEXT, last_ok_at TEXT, fails INTEGER NOT NULL DEFAULT 0);
  CREATE INDEX IF NOT EXISTS idx_push_subs_user ON push_subs(user_id);`);
  await db.addColumn("push_subs", "last_error", "TEXT");
  await db.exec(`CREATE TABLE IF NOT EXISTS lessons (id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, title TEXT NOT NULL, subject TEXT, status TEXT NOT NULL DEFAULT 'recording', seconds INTEGER NOT NULL DEFAULT 0, notes TEXT, created_at TEXT, updated_at TEXT);
  CREATE INDEX IF NOT EXISTS idx_lessons_user ON lessons(user_id, id);
  CREATE TABLE IF NOT EXISTS lesson_chunks (lesson_id INTEGER NOT NULL, user_id INTEGER NOT NULL, seq INTEGER NOT NULL, seconds INTEGER NOT NULL DEFAULT 0, text TEXT, PRIMARY KEY(lesson_id, seq));`);
  await db.exec(`CREATE TABLE IF NOT EXISTS community_messages (id SERIAL PRIMARY KEY, sender_id INTEGER NOT NULL REFERENCES users(id), recipient_id INTEGER, content TEXT NOT NULL, created_at TEXT DEFAULT datetime('now'));`);
  // v6.24: Stripe subscriptions (customer and subscription ids; a log of handled webhook events so a retry is never applied twice)
  for (const [c, d] of [["stripe_customer_id", "TEXT"], ["stripe_subscription_id", "TEXT"], ["stripe_status", "TEXT"]]) await db.addColumn("users", c, d);
  await db.exec(`CREATE TABLE IF NOT EXISTS stripe_events (id TEXT PRIMARY KEY, type TEXT, created_at TEXT DEFAULT datetime('now'));`);
  // v6.25: scheduled tasks and their run history (Command Centre)
  await db.exec(`CREATE TABLE IF NOT EXISTS scheduled_tasks (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    prompt TEXT NOT NULL,
    mode TEXT NOT NULL DEFAULT 'web',
    schedule_kind TEXT NOT NULL,
    schedule_spec TEXT NOT NULL,
    schedule_text TEXT NOT NULL,
    timezone TEXT NOT NULL DEFAULT 'UTC',
    status TEXT NOT NULL DEFAULT 'active',
    pause_reason TEXT,
    next_run_at TEXT,
    last_run_at TEXT,
    last_status TEXT,
    last_error TEXT,
    last_summary TEXT,
    last_conversation_id INTEGER,
    consecutive_failures INTEGER NOT NULL DEFAULT 0,
    locked_at TEXT,
    lock_owner TEXT,
    created_at TEXT DEFAULT datetime('now'),
    updated_at TEXT DEFAULT datetime('now')
  );
  CREATE INDEX IF NOT EXISTS idx_scheduled_tasks_user ON scheduled_tasks(user_id, id);
  CREATE INDEX IF NOT EXISTS idx_scheduled_tasks_due ON scheduled_tasks(status, next_run_at);
  CREATE TABLE IF NOT EXISTS scheduled_task_runs (
    id SERIAL PRIMARY KEY,
    task_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    trigger_kind TEXT NOT NULL DEFAULT 'schedule',
    status TEXT NOT NULL,
    conversation_id INTEGER,
    model TEXT,
    credits_charged INTEGER DEFAULT 0,
    summary TEXT,
    error TEXT,
    started_at TEXT DEFAULT datetime('now'),
    finished_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_scheduled_task_runs_task ON scheduled_task_runs(task_id, id);
  CREATE INDEX IF NOT EXISTS idx_scheduled_task_runs_user ON scheduled_task_runs(user_id, id);`);
  // v6.26: privacy-friendly signup-to-paid funnel + server-side referral rewards
  await db.addColumn("users", "referral_code", "TEXT");
  await db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_referral_code ON users(referral_code) WHERE referral_code IS NOT NULL;
  CREATE TABLE IF NOT EXISTS funnel_visits (
    id SERIAL PRIMARY KEY,
    day TEXT NOT NULL,
    visitor_hash TEXT NOT NULL,
    page TEXT NOT NULL DEFAULT '/',
    created_at TEXT DEFAULT datetime('now'),
    UNIQUE(day, visitor_hash)
  );
  CREATE INDEX IF NOT EXISTS idx_funnel_visits_day ON funnel_visits(day);
  CREATE TABLE IF NOT EXISTS funnel_events (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL,
    stage TEXT NOT NULL,
    detail TEXT,
    created_at TEXT DEFAULT datetime('now'),
    UNIQUE(user_id, stage)
  );
  CREATE INDEX IF NOT EXISTS idx_funnel_events_stage ON funnel_events(stage, created_at);
  CREATE TABLE IF NOT EXISTS referrals (
    id SERIAL PRIMARY KEY,
    referrer_id INTEGER NOT NULL,
    referred_id INTEGER NOT NULL UNIQUE,
    code TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    referrer_credits INTEGER NOT NULL DEFAULT 0,
    referred_credits INTEGER NOT NULL DEFAULT 0,
    created_at TEXT DEFAULT datetime('now'),
    rewarded_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_referrals_referrer ON referrals(referrer_id, status);
  CREATE TABLE IF NOT EXISTS custom_connections (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    icon TEXT NOT NULL DEFAULT '🔌',
    kind TEXT NOT NULL DEFAULT 'webhook',
    url TEXT NOT NULL,
    method TEXT NOT NULL DEFAULT 'POST',
    auth_type TEXT NOT NULL DEFAULT 'none',
    auth_header TEXT,
    secret_enc TEXT,
    description TEXT,
    created_at TEXT DEFAULT datetime('now'),
    updated_at TEXT DEFAULT datetime('now')
  );
  CREATE INDEX IF NOT EXISTS idx_custom_connections_user ON custom_connections(user_id, id);
  CREATE TABLE IF NOT EXISTS flashcard_decks (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    subject TEXT,
    created_at TEXT DEFAULT datetime('now'),
    updated_at TEXT DEFAULT datetime('now')
  );
  CREATE INDEX IF NOT EXISTS idx_flashcard_decks_user ON flashcard_decks(user_id, id);
  CREATE TABLE IF NOT EXISTS flashcards (
    id SERIAL PRIMARY KEY,
    deck_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    front TEXT NOT NULL,
    back TEXT NOT NULL,
    hint TEXT,
    ease DOUBLE PRECISION NOT NULL DEFAULT 2.5,
    interval_days INTEGER NOT NULL DEFAULT 0,
    reps INTEGER NOT NULL DEFAULT 0,
    lapses INTEGER NOT NULL DEFAULT 0,
    due_at TEXT DEFAULT datetime('now'),
    last_reviewed_at TEXT,
    created_at TEXT DEFAULT datetime('now')
  );
  CREATE INDEX IF NOT EXISTS idx_flashcards_deck ON flashcards(deck_id, due_at);
  CREATE TABLE IF NOT EXISTS canvas_docs (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'doc',
    language TEXT,
    content TEXT NOT NULL DEFAULT '',
    created_at TEXT DEFAULT datetime('now'),
    updated_at TEXT DEFAULT datetime('now')
  );
  CREATE INDEX IF NOT EXISTS idx_canvas_docs_user ON canvas_docs(user_id, updated_at);
  CREATE TABLE IF NOT EXISTS canvas_versions (
    id SERIAL PRIMARY KEY,
    doc_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    content TEXT NOT NULL,
    note TEXT,
    created_at TEXT DEFAULT datetime('now')
  );
  CREATE INDEX IF NOT EXISTS idx_canvas_versions_doc ON canvas_versions(doc_id, id);
  CREATE TABLE IF NOT EXISTS clips (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL,
    kind TEXT NOT NULL DEFAULT 'kinetic',
    title TEXT NOT NULL,
    caption TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL DEFAULT 'study',
    scenes_json TEXT NOT NULL DEFAULT '[]',
    bg_style TEXT NOT NULL DEFAULT 'aurora',
    app_slug TEXT,
    duration_sec INTEGER NOT NULL DEFAULT 20,
    likes_count INTEGER NOT NULL DEFAULT 0,
    views_count INTEGER NOT NULL DEFAULT 0,
    comments_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT DEFAULT datetime('now')
  );
  CREATE INDEX IF NOT EXISTS idx_clips_created ON clips(created_at);
  CREATE TABLE IF NOT EXISTS clip_likes (
    clip_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    created_at TEXT DEFAULT datetime('now'),
    PRIMARY KEY(clip_id, user_id)
  );
  CREATE TABLE IF NOT EXISTS clip_saves (
    clip_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    created_at TEXT DEFAULT datetime('now'),
    PRIMARY KEY(clip_id, user_id)
  );
  CREATE TABLE IF NOT EXISTS clip_comments (
    id SERIAL PRIMARY KEY,
    clip_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    body TEXT NOT NULL,
    created_at TEXT DEFAULT datetime('now')
  );
  CREATE INDEX IF NOT EXISTS idx_clip_comments_clip ON clip_comments(clip_id, id);
  CREATE TABLE IF NOT EXISTS clip_history (
    user_id INTEGER NOT NULL,
    clip_id INTEGER NOT NULL,
    watched_at TEXT DEFAULT datetime('now'),
    PRIMARY KEY(user_id, clip_id)
  );
  CREATE INDEX IF NOT EXISTS idx_clip_history_user ON clip_history(user_id, watched_at);`);
  // Zorple Creations FYP engagement (views, likes, remixes, play time, category, tags, comments)
  for (const [c, d] of [["views", "INTEGER DEFAULT 0"], ["likes_count", "INTEGER DEFAULT 0"], ["remixes_count", "INTEGER DEFAULT 0"], ["play_seconds", "INTEGER DEFAULT 0"], ["mod_status", "TEXT DEFAULT ''"], ["category", "TEXT DEFAULT 'app'"], ["tags", "TEXT DEFAULT ''"], ["remixed_from", "INTEGER"], ["thumb", "TEXT"]]) {
    await db.addColumn("workspace_apps", c, d);
  }
  await db.exec(`
  CREATE TABLE IF NOT EXISTS app_likes (
    app_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    created_at TEXT DEFAULT datetime('now'),
    PRIMARY KEY (app_id, user_id)
  );
  CREATE INDEX IF NOT EXISTS idx_app_likes_user ON app_likes(user_id, created_at);
  CREATE TABLE IF NOT EXISTS app_comments (
    id SERIAL PRIMARY KEY,
    app_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    body TEXT NOT NULL,
    created_at TEXT DEFAULT datetime('now')
  );
  CREATE INDEX IF NOT EXISTS idx_app_comments_app ON app_comments(app_id, id);
  CREATE TABLE IF NOT EXISTS app_reports (app_id INTEGER NOT NULL, user_id INTEGER NOT NULL, reason TEXT, created_at TEXT DEFAULT datetime('now'), PRIMARY KEY (app_id, user_id));
  CREATE TABLE IF NOT EXISTS creator_follows (
    follower_id INTEGER NOT NULL,
    creator_id INTEGER NOT NULL,
    created_at TEXT DEFAULT datetime('now'),
    PRIMARY KEY (follower_id, creator_id)
  );
  CREATE INDEX IF NOT EXISTS idx_creator_follows_creator ON creator_follows(creator_id);`);
  for (const [c, d] of [["source", "TEXT DEFAULT 'ezer'"], ["external_id", "TEXT"], ["external_url", "TEXT"], ["embed_url", "TEXT"], ["thumb_url", "TEXT"], ["creator_handle", "TEXT"]]) await db.addColumn("clips", c, d);
  // Future additive changes go here, e.g.: await db.addColumn("users", "email", "TEXT");
}

let ready = null;
function init() {
  if (!ready) ready = (engine === "postgres" ? migratePostgres() : migrateSqlite()).catch(e => { ready = null; throw e; });
  return ready;
}

// ---------------------------------------------------------------- Shared helpers
// A stable session secret: SESSION_SECRET if set, otherwise generated ONCE and stored in the database,
// so sessions survive restarts and nobody can forge cookies with a known default secret.
async function getSessionSecret() {
  if (process.env.SESSION_SECRET && !/replace_with/.test(process.env.SESSION_SECRET)) return process.env.SESSION_SECRET;
  const row = await db.get("SELECT value FROM app_settings WHERE key='session_secret'");
  if (row) return row.value;
  const secret = crypto.randomBytes(48).toString("hex");
  await db.run("INSERT INTO app_settings(key,value) VALUES('session_secret',?) ON CONFLICT(key) DO NOTHING", secret);
  console.warn("[sam] SESSION_SECRET not set — generated one and stored it in the database.");
  return (await db.get("SELECT value FROM app_settings WHERE key='session_secret'")).value;
}

// Exact match first (old accounts), then case-insensitive — "Ryder" can log in as "ryder", but only if unambiguous.
async function findUserByUsername(username) {
  const exact = await db.get("SELECT * FROM users WHERE username=?", username);
  if (exact) return exact;
  const loose = await db.all("SELECT * FROM users WHERE lower(username)=lower(?)", username);
  return loose.length === 1 ? loose[0] : null;
}

async function usernameTaken(username) {
  return !!(await db.get("SELECT 1 AS x FROM users WHERE lower(username)=lower(?)", username));
}

// Never throws: a failed usage record must not break a chat.
function logUsage({ userId, provider, model, mode, inputTokens = 0, outputTokens = 0, estimated = false, ok = true }) {
  return db.run(
    "INSERT INTO usage_log(user_id,provider,model,mode,input_tokens,output_tokens,estimated,ok) VALUES(?,?,?,?,?,?,?,?)",
    userId, provider || null, model || null, mode || null, inputTokens | 0, outputTokens | 0, estimated ? 1 : 0, ok ? 1 : 0
  ).catch(e => console.error("[sam] usage log failed:", e.message));
}

module.exports = { db, engine, init, TABLES, DB_PATH, DATA_DIR, getSessionSecret, findUserByUsername, usernameTaken, logUsage, toPg, pgConfig, PgDb };
