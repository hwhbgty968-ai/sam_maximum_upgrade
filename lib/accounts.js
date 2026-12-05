// Account data operations: password reset tokens, data export, account deletion.
const crypto = require("crypto");
const { db } = require("./db");
const fs = require("fs");
const path = require("path");
const imageStudio = require("./image-studio");

const sha256 = s => crypto.createHash("sha256").update(s).digest("hex");
const RESET_TTL_MINUTES = 60;

// One-time reset token. Only its hash is stored, so a leaked database can't be used to reset passwords.
async function createResetToken(userId, createdBy = null) {
  const token = crypto.randomBytes(32).toString("hex");
  await db.tx(async t => {
    await t.run("UPDATE password_resets SET used_at=datetime('now') WHERE user_id=? AND used_at IS NULL", userId); // old links stop working
    await t.run("INSERT INTO password_resets(user_id, token_hash, expires_at, created_by) VALUES(?,?,datetime('now', ?),?)",
      userId, sha256(token), `+${RESET_TTL_MINUTES} minutes`, createdBy);
  });
  return { token, expiresInMinutes: RESET_TTL_MINUTES };
}

// Returns the user id if the token is valid, and marks it used. Returns null otherwise.
async function consumeResetToken(token) {
  if (!/^[a-f0-9]{64}$/.test(String(token || ""))) return null;
  return db.tx(async t => {
    const row = await t.get("SELECT id, user_id FROM password_resets WHERE token_hash=? AND used_at IS NULL AND expires_at > datetime('now')", sha256(token));
    if (!row) return null;
    // Only one request can claim a token, even if two arrive at the same moment.
    const claimed = await t.run("UPDATE password_resets SET used_at=datetime('now') WHERE id=? AND used_at IS NULL", row.id);
    return claimed ? row.user_id : null;
  });
}

// Changing the password stamps password_changed_at; requireAuth compares it with the session,
// so every other logged-in device is signed out automatically.
async function setPasswordHash(userId, hash) {
  const stamp = new Date().toISOString();
  await db.run("UPDATE users SET password_hash=?, password_changed_at=? WHERE id=?", hash, stamp, userId);
  return stamp;
}

async function exportUserData(userId) {
  const account = await db.get("SELECT username, age, plan, created_at, last_login_at, last_ezer_at, last_zorple_at FROM users WHERE id=?", userId);
  const conversations = await db.all("SELECT id, title, mode, created_at, updated_at FROM conversations WHERE user_id=? ORDER BY id", userId);
  const messages = await db.all("SELECT conversation_id, role, content, model, pinned, meta, created_at FROM messages WHERE user_id=? ORDER BY id", userId);
  const byConv = new Map(conversations.map(c => [c.id, (c.messages = [])]));
  for (const { conversation_id, ...m } of messages) byConv.get(conversation_id)?.push(m);
  let settings = {};
  try { settings = JSON.parse((await db.get("SELECT settings FROM users WHERE id=?", userId))?.settings || "{}"); } catch {}
  return {
    exportedAt: new Date().toISOString(),
    format: "sam-export-v1",
    account,
    memories: await db.all("SELECT content, created_at FROM memories WHERE user_id=? ORDER BY id", userId),
    settings,
    assistants: await db.all("SELECT name, icon, instructions, created_at FROM assistants WHERE user_id=? ORDER BY id", userId),
    prompts: await db.all("SELECT title, body, created_at FROM prompts WHERE user_id=? ORDER BY id", userId),
    conversations,
    usage: await db.all("SELECT provider, model, mode, input_tokens, output_tokens, created_at FROM usage_log WHERE user_id=? ORDER BY id", userId),
    credits: await db.all("SELECT month, delta, kind, feature, model, description, created_at FROM credit_ledger WHERE user_id=? ORDER BY id", userId),
    projects: await db.all("SELECT name, description, created_at, updated_at FROM workspace_projects WHERE user_id=? ORDER BY id", userId),
    tasks: await db.all("SELECT title, description, due_at, priority, status, created_at, updated_at FROM workspace_tasks WHERE user_id=? ORDER BY id", userId),
    notes: await db.all("SELECT title, body, created_at, updated_at FROM workspace_notes WHERE user_id=? ORDER BY id", userId),
    apps: await db.all("SELECT title, description, html, created_at, updated_at FROM workspace_apps WHERE user_id=? ORDER BY id", userId),
    appVersions: await db.all("SELECT app_id, html, prompt, created_at FROM workspace_app_versions WHERE user_id=? ORDER BY id", userId),
    generatedImages: await db.all("SELECT prompt, size, mime_type, created_at FROM media_assets WHERE user_id=? ORDER BY id", userId),
    plugins: await db.all("SELECT plugin_id, status, permissions, created_at, updated_at FROM plugin_connections WHERE user_id=? ORDER BY id", userId),
    pluginActivity: await db.all("SELECT plugin_id, action, detail, created_at FROM plugin_activity WHERE user_id=? ORDER BY id", userId),
    scheduledTasks: await db.all("SELECT title, prompt, mode, schedule_text, timezone, status, last_run_at, last_status, next_run_at, created_at FROM scheduled_tasks WHERE user_id=? ORDER BY id", userId),
    referrals: await db.all("SELECT code, status, referrer_credits, referred_credits, created_at, rewarded_at FROM referrals WHERE referrer_id=? OR referred_id=? ORDER BY id", userId, userId),
    customConnections: await db.all("SELECT name, icon, kind, url, method, auth_type, description, created_at, updated_at FROM custom_connections WHERE user_id=? ORDER BY id", userId),
    privateMode: {
      conversations: await db.all("SELECT id, title, created_at, updated_at FROM private_conversations WHERE user_id=? ORDER BY id", userId),
      messages: await db.all("SELECT conversation_id, role, content, model, created_at FROM private_messages WHERE user_id=? ORDER BY id", userId),
      memories: await db.all("SELECT content, created_at FROM private_memories WHERE user_id=? ORDER BY id", userId)
    }
  };
}

// Permanently removes everything belonging to the user.
async function deleteUserData(userId) {
  // Remove private image files as well as their database rows when an account is deleted.
  const assets = await db.all("SELECT filename FROM media_assets WHERE user_id=?", userId);
  await Promise.all(assets.map(a => fs.promises.unlink(path.join(imageStudio.storageDir(), a.filename)).catch(() => {})));
  await require("./image-store").removeUser(userId);
  // Arcade activity (tables made by the Arcade, which may not exist yet): live status goes, plays stay only as anonymous counts.
  await db.run("DELETE FROM arcade_live WHERE user_id=?", userId).catch(() => {});
  await db.run("UPDATE arcade_plays SET user_id=NULL WHERE user_id=?", userId).catch(() => {});
  await require("./search-history").clear(userId);
  await require("./zorple-library").clear(userId);
  await require("./job-tracker").clear(userId);
  await db.tx(async t => {
    for (const table of ["scheduled_task_runs", "scheduled_tasks", "shop_owned", "prompt_likes", "prompt_reports", "push_subs", "lesson_chunks", "lessons", "daily_usage", "workspace_app_versions", "workspace_tasks", "workspace_notes", "workspace_apps", "workspace_projects", "media_assets", "messages", "conversations", "memories", "usage_log", "password_resets", "assistants", "prompts", "credit_ledger", "plugin_connections", "plugin_activity", "private_messages", "private_conversations", "private_memories", "self_upgrades", "email_tokens", "notifications", "advice", "connected_accounts", "creation_versions", "creations", "app_data", "dm_reactions", "dm_blocks", "dm_messages", "dm_members", "telemetry", "extension_keys", "chat_shares", "funnel_events", "custom_connections"]) {
      await t.run(`DELETE FROM ${table} WHERE user_id=?`, userId);
    }
    await t.run("UPDATE error_log SET user_id=NULL WHERE user_id=?", userId);
    await t.run("DELETE FROM dm_blocks WHERE blocked_id=?", userId);
    await t.run("DELETE FROM dm_friends WHERE user_a=? OR user_b=?", userId, userId);
    await t.run("DELETE FROM dm_reports WHERE reporter_id=? OR reported_id=?", userId, userId);
    await t.run("DELETE FROM referrals WHERE referrer_id=? OR referred_id=?", userId, userId);
    await t.run("DELETE FROM users WHERE id=?", userId);
  });
}

module.exports = { createResetToken, consumeResetToken, setPasswordHash, exportUserData, deleteUserData, sha256 };
