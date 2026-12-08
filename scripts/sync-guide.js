#!/usr/bin/env node
"use strict";
// Syncs public/guide-updates.json from the latest git commits & package.json so Ezer's Guide
// automatically highlights the newest features on every push/deploy.
const { execSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const OUT = path.join(ROOT, "public", "guide-updates.json");
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));

function friendlyEntry(subject, date, hash) {
  const clean = String(subject || "").replace(/\s*\(#\d+\)\s*$/, "").trim();
  if (!clean || /^merge\b|^chore:|^ci:|^wip\b/i.test(clean)) return null;
  let area = "Platform";
  if (/ezer 44|app builder/i.test(clean)) area = "Ezer 44";
  else if (/brand|logo|theme|settings/i.test(clean)) area = "Design";
  else if (/clips/i.test(clean)) area = "Clips";
  else if (/zorple/i.test(clean)) area = "Zorple";
  else if (/arcade|game/i.test(clean)) area = "Arcade";
  else if (/canvas|flashcard|study|quiz/i.test(clean)) area = "Study";
  return { area, title: clean, date, hash };
}

let raw = "";
try {
  raw = execSync('git log -n 25 --pretty=format:"%h|%cs|%s"', { cwd: ROOT, encoding: "utf8" });
} catch {
  raw = "";
}

const seen = new Set();
const latest = [];
for (const line of raw.split("\n")) {
  const [hash, date, ...rest] = line.split("|");
  const subj = rest.join("|");
  const item = friendlyEntry(subj, date, hash);
  if (!item) continue;
  const key = item.title.toLowerCase().slice(0, 48);
  if (seen.has(key)) continue;
  seen.add(key);
  latest.push(item);
  if (latest.length >= 8) break;
}

const payload = {
  version: pkg.version,
  commit: latest[0]?.hash || null,
  generatedAt: new Date().toISOString(),
  latest
};

fs.writeFileSync(OUT, JSON.stringify(payload, null, 2) + "\n", "utf8");
console.log(`Synced Ezer Guide (${latest.length} latest updates) -> ${path.relative(ROOT, OUT)}`);
