"use strict";
const test = require("node:test");
const assert = require("node:assert");
const feed = require("../lib/zorple-feed");

const NOW = Date.parse("2026-12-06T16:00:00Z");
const hoursAgo = h => new Date(NOW - h * 3600000).toISOString();

test("more views, likes, remixes and play time push creations higher", () => {
  const base = { views: 10, likes: 1, remixes: 0, comments: 0, playSeconds: 60, publishedAt: hoursAgo(6), category: "game", tags: ["skiing"] };
  const popular = { views: 250, likes: 60, remixes: 8, comments: 12, playSeconds: 18000, publishedAt: hoursAgo(6), category: "game", tags: ["skiing"] };
  assert.ok(feed.computeScore(popular, { sort: "fyp", nowMs: NOW }) > feed.computeScore(base, { sort: "fyp", nowMs: NOW }));
  assert.ok(feed.computeScore(popular, { sort: "trending", nowMs: NOW }) > feed.computeScore(base, { sort: "trending", nowMs: NOW }));
  assert.ok(feed.computeScore(popular, { sort: "top", nowMs: NOW }) > feed.computeScore(base, { sort: "top", nowMs: NOW }));
});

test("TikTok-style viral ratio + freshness lifts rising new creations over stale low-engagement ones", () => {
  const risingGem = { views: 30, likes: 14, remixes: 3, comments: 2, playSeconds: 2400, publishedAt: hoursAgo(2), category: "game", tags: ["3d"] };
  const staleFlat = { views: 50, likes: 2, remixes: 0, comments: 0, playSeconds: 150, publishedAt: hoursAgo(120), category: "game", tags: ["3d"] };
  assert.ok(feed.computeScore(risingGem, { sort: "fyp", nowMs: NOW }) > feed.computeScore(staleFlat, { sort: "fyp", nowMs: NOW }));
  assert.strictEqual(feed.badgeFor(risingGem, NOW), "🔥 Viral");
});

test("personal For You affinity boosts matching categories and tags", () => {
  const ski = { views: 20, likes: 5, remixes: 1, comments: 0, playSeconds: 400, publishedAt: hoursAgo(8), category: "game", tags: ["skiing", "3d"] };
  const calc = { views: 20, likes: 5, remixes: 1, comments: 0, playSeconds: 400, publishedAt: hoursAgo(8), category: "tool", tags: ["math"] };
  const affinity = { categories: { game: 5 }, tags: { skiing: 3 } };
  assert.ok(feed.computeScore(ski, { sort: "fyp", nowMs: NOW, affinity }) > feed.computeScore(calc, { sort: "fyp", nowMs: NOW, affinity }));
});

test("category auto-detection and tag cleaning work safely", () => {
  assert.strictEqual(feed.cleanCategory("", "Glacier Peak Ski", "3d skiing game"), "game");
  assert.strictEqual(feed.cleanCategory("", "Gravity Sandbox", "particle physics simulation"), "sim");
  assert.strictEqual(feed.cleanCategory("", "Unit Converter", "fast calculator tool"), "tool");
  assert.strictEqual(feed.cleanTags("  #Skiing, 3D!!, arcade, skiing "), "skiing,3d,arcade");
});

test("topCreators only selects columns the users table really has (no u.name)", async () => {
  let sql = "";
  const db = { all: async s => { sql = s; return [{ username: "ada", creations: 2, views: 10, likes: 1, remixes: 0, followers: 3 }]; } };
  const out = await feed.topCreators(db, 5);
  assert.ok(!/\bu\.name\b/.test(sql), "users has no name column");
  assert.deepStrictEqual(out[0], { username: "ada", name: "ada", creations: 2, views: 10, likes: 1, remixes: 0, followers: 3 });
});
