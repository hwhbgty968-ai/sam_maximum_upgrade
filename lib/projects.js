// Project Workspaces: group custom instructions & context per project (SQLite + Postgres via lib/db.js)
"use strict";

const crypto = require("crypto");

function createProjects(db) {
  let ready = false;
  async function ensure() {
    if (ready) return;
    await db.exec(`CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      instructions TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    )`);
    ready = true;
  }

  async function list(userId) {
    await ensure();
    return db.all("SELECT id, name, instructions, created_at FROM projects WHERE user_id=? ORDER BY created_at DESC LIMIT 40", String(userId));
  }

  async function get(userId, id) {
    await ensure();
    if (!id) return null;
    return db.get("SELECT id, name, instructions, created_at FROM projects WHERE user_id=? AND id=?", String(userId), String(id));
  }

  async function create(userId, { name, instructions }) {
    await ensure();
    const cleanName = String(name || "").trim().slice(0, 80);
    if (!cleanName) throw Object.assign(new Error("Project name is required."), { status: 400 });
    const existing = await list(userId);
    if (existing.length >= 25) throw Object.assign(new Error("You can have up to 25 projects."), { status: 400 });
    const id = "prj_" + crypto.randomBytes(6).toString("hex");
    const cleanInst = String(instructions || "").trim().slice(0, 4000);
    const now = new Date().toISOString();
    await db.run("INSERT INTO projects(id, user_id, name, instructions, created_at) VALUES(?,?,?,?,?)", id, String(userId), cleanName, cleanInst, now);
    return { id, name: cleanName, instructions: cleanInst, created_at: now };
  }

  async function update(userId, id, { name, instructions }) {
    await ensure();
    const cur = await get(userId, id);
    if (!cur) throw Object.assign(new Error("Project not found."), { status: 404 });
    const nextName = name != null ? String(name).trim().slice(0, 80) : cur.name;
    if (!nextName) throw Object.assign(new Error("Project name is required."), { status: 400 });
    const nextInst = instructions != null ? String(instructions).trim().slice(0, 4000) : cur.instructions;
    await db.run("UPDATE projects SET name=?, instructions=? WHERE user_id=? AND id=?", nextName, nextInst, String(userId), String(id));
    return { ...cur, name: nextName, instructions: nextInst };
  }

  async function remove(userId, id) {
    await ensure();
    const cur = await get(userId, id);
    if (!cur) throw Object.assign(new Error("Project not found."), { status: 404 });
    await db.run("DELETE FROM projects WHERE user_id=? AND id=?", String(userId), String(id));
    return { deleted: true, id };
  }

  return { list, get, create, update, remove };
}

module.exports = { createProjects };
