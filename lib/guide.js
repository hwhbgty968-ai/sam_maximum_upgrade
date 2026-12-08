"use strict";
// Dynamic, self-updating Ezer Guide engine.
// Automatically reads public/guide-updates.json (synced from git history & releases) + updates.json
// so Ezer's in-app Guide & "What's New" tour stays up to date on every single deployment.
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const GUIDE_UPDATES_PATH = path.join(ROOT, "public", "guide-updates.json");
const ARCADE_UPDATES_PATH = path.join(ROOT, "updates.json");
const PKG_PATH = path.join(ROOT, "package.json");

function safeJson(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return fallback;
  }
}

function getGuideData() {
  const pkg = safeJson(PKG_PATH, { version: "6.23.0" });
  const guideUpdates = safeJson(GUIDE_UPDATES_PATH, { generatedAt: null, latest: [] });
  const arcade = safeJson(ARCADE_UPDATES_PATH, { posts: [] });

  const latestItems = Array.isArray(guideUpdates.latest) ? guideUpdates.latest.slice(0, 6) : [];
  const arcadeTop = Array.isArray(arcade.posts) && arcade.posts[0]
    ? { title: arcade.posts[0].title, date: arcade.posts[0].date, tag: arcade.posts[0].tag || "Arcade" }
    : null;

  return {
    version: guideUpdates.version || pkg.version || "6.23.0",
    commit: guideUpdates.commit || null,
    updatedAt: guideUpdates.generatedAt || new Date().toISOString(),
    whatsNew: latestItems,
    arcadeLatest: arcadeTop
  };
}

module.exports = { getGuideData };
