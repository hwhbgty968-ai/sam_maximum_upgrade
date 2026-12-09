"use strict";
// Zorple Creations Feed & TikTok-style FYP Ranking Algorithm.
// Combines views, likes, Scratch-style remixes, comments, play/watch-time engagement,
// viral engagement ratio, freshness gravity, new-drop cold-start boost, and per-user category/tag affinity.

const CATEGORIES = ["game", "app", "tool", "sim"];

function cleanCategory(cat, title, prompt, html) {
  const c = String(cat || "").toLowerCase().trim();
  if (CATEGORIES.includes(c)) return c;
  const text = `${title || ""} ${prompt || ""}`;
  if (/Ezer\.game\(|<canvas/i.test(String(html || "")) || /\b(game|ski|snowboard|arcade|shooter|runner|platformer|racer|puzzle|snake|pong|flappy|dungeon|tower)\b/i.test(text)) return "game";
  if (/\b(sim|simulation|physics|sandbox|fractal|synth|music|draw|paint|art|visualizer|3d)\b/i.test(text)) return "sim";
  if (/\b(calc|converter|timer|pomodoro|editor|formatter|generator|tool|utility|scanner)\b/i.test(text)) return "tool";
  return "app";
}

function cleanTags(raw) {
  const list = Array.isArray(raw) ? raw : String(raw || "").split(/[,\s#]+/);
  const seen = new Set(), out = [];
  for (const item of list) {
    const t = String(item || "").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 22);
    if (t.length >= 2 && !seen.has(t)) { seen.add(t); out.push(t); if (out.length >= 6) break; }
  }
  return out.join(",");
}

function cleanThumb(raw) {
  const s = String(raw || "").trim();
  if (!s || s.length > 90000) return null;
  return /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(s) ? s : null;
}

function parseTags(raw) {
  return String(raw || "").split(",").map(s => s.trim()).filter(Boolean);
}

// Parse SQLite/Postgres UTC timestamp ('YYYY-MM-DD HH:MM:SS' or ISO) into epoch ms.
function parseUtcMs(ts) {
  if (!ts) return Date.now();
  const s = String(ts).trim();
  const iso = s.includes("T") ? s : s.replace(" ", "T") + (s.endsWith("Z") ? "" : "Z");
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : Date.now();
}

/**
 * TikTok × Scratch hybrid FYP ranking score.
 * Higher score = pushed higher in the For You & Trending feeds.
 */
function computeScore(item, opts = {}) {
  const nowMs = opts.nowMs || Date.now();
  const sort = opts.sort || "fyp";
  const views = Math.max(0, Number(item.views) || 0);
  const likes = Math.max(0, Number(item.likes) || 0);
  const remixes = Math.max(0, Number(item.remixes) || 0);
  const comments = Math.max(0, Number(item.comments) || 0);
  const playSec = Math.max(0, Number(item.playSeconds) || 0);

  const createdMs = parseUtcMs(item.publishedAt || item.updatedAt);
  const ageHours = Math.max(0, (nowMs - createdMs) / 3600000);

  if (sort === "fresh") {
    return createdMs / 1000;
  }

  // Average play/watch time per view (capped at 180s so idle tabs don't game the algo)
  const avgPlay = views > 0 ? Math.min(180, playSec / views) : Math.min(60, playSec);

  // Raw engagement value: likes & remixes weigh heavily, views scale smoothly with log
  const rawEngagement =
    Math.log1p(views) * 6.5 +
    likes * 4.8 +
    remixes * 8.5 +
    comments * 3.0 +
    avgPlay * 0.35;

  if (sort === "top") {
    return Number((rawEngagement + views * 0.08).toFixed(4));
  }

  // TikTok viral ratio: high like/remix rate per view catapults rising gems up the feed!
  const engagementRate = (likes + remixes * 2.2 + comments * 0.8) / (views + 8);
  const viralBoost = 1 + Math.min(2.6, engagementRate * 5.5);

  // Gravity decay: trending decays faster than FYP
  const gravity = sort === "trending" ? Math.pow(ageHours + 2.0, 1.45) : Math.pow(ageHours + 3.0, 1.22);

  // TikTok "test pool" boost: fresh drops (<24h) get initial discovery lift so new creators get views
  const freshPoolBoost = ageHours < 24 ? (24 - ageHours) * 0.65 : 0;

  // Per-user For You affinity (boosts categories & tags the user has liked before)
  let affinityMult = 1;
  if (sort === "fyp" && opts.affinity) {
    const catWeight = opts.affinity.categories?.[item.category] || 0;
    let tagMatches = 0;
    for (const t of item.tags || []) {
      if (opts.affinity.tags?.[t]) tagMatches += opts.affinity.tags[t];
    }
    affinityMult = 1 + Math.min(0.45, catWeight * 0.12 + tagMatches * 0.08);
  }

  const score = ((rawEngagement * viralBoost) / gravity + freshPoolBoost) * affinityMult;
  return Number(score.toFixed(4));
}

function badgeFor(item, nowMs = Date.now()) {
  const views = Number(item.views) || 0;
  const likes = Number(item.likes) || 0;
  const remixes = Number(item.remixes) || 0;
  const ageHours = Math.max(0, (nowMs - parseUtcMs(item.publishedAt || item.updatedAt)) / 3600000);
  const rate = (likes + remixes * 2) / (views + 6);
  if (likes >= 10 || (views >= 40 && rate >= 0.25)) return "🔥 Viral";
  if ((likes >= 3 || remixes >= 1) && ageHours <= 72) return "⚡ Rising";
  if (ageHours <= 24) return "✨ Fresh";
  if (remixes >= 2) return "🔀 Remixed";
  return "";
}

// Per-viewer in-memory view dedupe window (10 minutes) so refreshes don't spam views.
const recentViews = new Map();
function pruneViews() {
  if (recentViews.size < 4000) return;
  const cutoff = Date.now() - 10 * 60 * 1000;
  for (const [k, t] of recentViews) if (t < cutoff) recentViews.delete(k);
}

async function recordView(db, appId, viewerKey, playSeconds = 0) {
  pruneViews();
  const sec = Math.max(0, Math.min(300, Math.round(Number(playSeconds) || 0)));
  const key = `${appId}:${viewerKey || "anon"}`;
  const last = recentViews.get(key) || 0;
  const isNewView = Date.now() - last > 10 * 60 * 1000;
  if (isNewView) {
    recentViews.set(key, Date.now());
    await db.run("UPDATE workspace_apps SET views = COALESCE(views, 0) + 1, play_seconds = COALESCE(play_seconds, 0) + ? WHERE id=?", sec, appId);
  } else if (sec > 0) {
    await db.run("UPDATE workspace_apps SET play_seconds = COALESCE(play_seconds, 0) + ? WHERE id=?", sec, appId);
  }
  const row = await db.get("SELECT COALESCE(views,0) AS views, COALESCE(likes_count,0) AS likes, COALESCE(remixes_count,0) AS remixes FROM workspace_apps WHERE id=?", appId);
  return { views: Number(row?.views || 0), likes: Number(row?.likes || 0), remixes: Number(row?.remixes || 0), counted: isNewView };
}

async function toggleLike(db, appId, userId) {
  const existing = await db.get("SELECT 1 AS ok FROM app_likes WHERE app_id=? AND user_id=?", appId, userId);
  let liked;
  if (existing) {
    await db.run("DELETE FROM app_likes WHERE app_id=? AND user_id=?", appId, userId);
    liked = false;
  } else {
    await db.run("INSERT INTO app_likes(app_id, user_id) VALUES(?, ?) ON CONFLICT(app_id, user_id) DO NOTHING", appId, userId);
    liked = true;
  }
  const cnt = await db.get("SELECT COUNT(*) AS c FROM app_likes WHERE app_id=?", appId);
  const likes = Number(cnt?.c || 0);
  await db.run("UPDATE workspace_apps SET likes_count=? WHERE id=?", likes, appId);
  return { liked, likes };
}

async function listComments(db, appId, limit = 40) {
  const rows = await db.all(
    "SELECT c.id, c.body, c.created_at, u.username FROM app_comments c LEFT JOIN users u ON u.id=c.user_id WHERE c.app_id=? ORDER BY c.id DESC LIMIT ?",
    appId, Math.min(100, Math.max(1, Number(limit) || 40))
  );
  return rows.map(r => ({ id: r.id, body: r.body, username: r.username || "member", createdAt: r.created_at }));
}

async function addComment(db, appId, userId, body) {
  const clean = String(body || "").trim().slice(0, 400);
  if (!clean) throw Object.assign(new Error("Write a comment first."), { status: 400 });
  const id = await db.insert("INSERT INTO app_comments(app_id, user_id, body) VALUES(?,?,?)", appId, userId, clean);
  const row = await db.get("SELECT c.id, c.body, c.created_at, u.username FROM app_comments c LEFT JOIN users u ON u.id=c.user_id WHERE c.id=?", id);
  return { id: row.id, body: row.body, username: row.username || "member", createdAt: row.created_at };
}

async function userAffinity(db, userId) {
  if (!userId) return null;
  const rows = await db.all(
    "SELECT a.category, a.tags FROM app_likes l JOIN workspace_apps a ON a.id=l.app_id WHERE l.user_id=? ORDER BY l.created_at DESC LIMIT 40",
    userId
  );
  if (!rows.length) return null;
  const categories = {}, tags = {};
  for (const r of rows) {
    const c = String(r.category || "app");
    categories[c] = (categories[c] || 0) + 1;
    for (const t of parseTags(r.tags)) tags[t] = (tags[t] || 0) + 1;
  }
  return { categories, tags };
}

async function toggleFollow(db, followerId, creatorUsername) {
  const u = await db.get("SELECT id, username FROM users WHERE lower(username)=lower(?) AND COALESCE(disabled,0)=0", String(creatorUsername || "").trim());
  if (!u) throw Object.assign(new Error("Creator not found."), { status: 404 });
  if (Number(u.id) === Number(followerId)) throw Object.assign(new Error("You can't follow yourself."), { status: 400 });
  const existing = await db.get("SELECT 1 AS ok FROM creator_follows WHERE follower_id=? AND creator_id=?", followerId, u.id);
  let following;
  if (existing) {
    await db.run("DELETE FROM creator_follows WHERE follower_id=? AND creator_id=?", followerId, u.id);
    following = false;
  } else {
    await db.run("INSERT INTO creator_follows(follower_id, creator_id) VALUES(?, ?) ON CONFLICT(follower_id, creator_id) DO NOTHING", followerId, u.id);
    following = true;
  }
  const cnt = await db.get("SELECT COUNT(*) AS c FROM creator_follows WHERE creator_id=?", u.id);
  return { following, followers: Number(cnt?.c || 0), username: u.username };
}

async function creatorProfile(db, username, viewerId = null) {
  const u = await db.get("SELECT id, username FROM users WHERE lower(username)=lower(?) AND COALESCE(disabled,0)=0", String(username || "").trim());
  if (!u) return null;
  const [fRow, fingRow, isF, statsRow] = await Promise.all([
    db.get("SELECT COUNT(*) AS c FROM creator_follows WHERE creator_id=?", u.id),
    db.get("SELECT COUNT(*) AS c FROM creator_follows WHERE follower_id=?", u.id),
    viewerId ? db.get("SELECT 1 AS ok FROM creator_follows WHERE follower_id=? AND creator_id=?", viewerId, u.id) : Promise.resolve(null),
    db.get("SELECT COUNT(*) AS cnt, COALESCE(SUM(views),0) AS views, COALESCE(SUM(likes_count),0) AS likes, COALESCE(SUM(remixes_count),0) AS remixes FROM workspace_apps WHERE user_id=? AND published=1", u.id)
  ]);
  return {
    id: u.id,
    username: u.username,
    name: u.username,
    followers: Number(fRow?.c || 0),
    following: Number(fingRow?.c || 0),
    isFollowing: !!isF,
    isSelf: !!viewerId && Number(viewerId) === Number(u.id),
    creationsCount: Number(statsRow?.cnt || 0),
    totalViews: Number(statsRow?.views || 0),
    totalLikes: Number(statsRow?.likes || 0),
    totalRemixes: Number(statsRow?.remixes || 0)
  };
}

async function topCreators(db, limit = 8) {
  const rows = await db.all(
    `SELECT u.id, u.username,
            COUNT(a.id) AS creations,
            COALESCE(SUM(a.views), 0) AS views,
            COALESCE(SUM(a.likes_count), 0) AS likes,
            COALESCE(SUM(a.remixes_count), 0) AS remixes,
            (SELECT COUNT(*) FROM creator_follows f WHERE f.creator_id = u.id) AS followers
       FROM users u
       JOIN workspace_apps a ON a.user_id = u.id AND a.published = 1
      WHERE COALESCE(u.disabled, 0) = 0
      GROUP BY u.id, u.username
      ORDER BY (COALESCE(SUM(a.likes_count), 0) * 5 + COALESCE(SUM(a.remixes_count), 0) * 8 + COALESCE(SUM(a.views), 0) * 0.5 + (SELECT COUNT(*) FROM creator_follows f WHERE f.creator_id = u.id) * 6) DESC
      LIMIT ?`,
    Math.min(20, Math.max(1, Number(limit) || 8))
  );
  return rows.map(r => ({
    username: r.username,
    name: r.username,
    creations: Number(r.creations || 0),
    views: Number(r.views || 0),
    likes: Number(r.likes || 0),
    remixes: Number(r.remixes || 0),
    followers: Number(r.followers || 0)
  }));
}

async function listFeed(db, { query = "", sort = "fyp", category = "all", creator = "", userId = null, limit = 48, referrals = null } = {}) {
  const q = String(query || "").trim().toLowerCase();
  const creatorFilter = String(creator || "").trim().toLowerCase();
  const cat = CATEGORIES.includes(String(category || "").toLowerCase()) ? String(category).toLowerCase() : "all";
  const mode = ["fyp", "trending", "fresh", "top", "following"].includes(String(sort || "").toLowerCase()) ? String(sort).toLowerCase() : "fyp";
  const rows = await db.all(
    `SELECT a.id, a.user_id, a.title, a.slug, a.description AS prompt, a.published_at, a.updated_at,
            COALESCE(a.views, 0) AS views, COALESCE(a.likes_count, 0) AS likes,
            COALESCE(a.remixes_count, 0) AS remixes, COALESCE(a.play_seconds, 0) AS play_seconds,
            a.category, a.tags, a.remixed_from, a.thumb, u.username,
            p.title AS parent_title, p.slug AS parent_slug, pu.username AS parent_username,
            (SELECT COUNT(*) FROM app_comments c WHERE c.app_id = a.id) AS comments_count
       FROM workspace_apps a
       LEFT JOIN users u ON u.id = a.user_id
       LEFT JOIN workspace_apps p ON p.id = a.remixed_from AND p.published = 1
       LEFT JOIN users pu ON pu.id = p.user_id
      WHERE a.published = 1 AND COALESCE(u.disabled, 0) = 0
        AND COALESCE(a.mod_status, '') <> 'removed'
        AND (COALESCE(a.mod_status, '') = 'cleared' OR (SELECT COUNT(*) FROM app_reports rp WHERE rp.app_id = a.id) < 3)
      ORDER BY a.updated_at DESC, a.id DESC
      LIMIT 200`
  );

  let likedSet = new Set();
  let followingSet = new Set();
  let affinity = null;
  if (userId) {
    const [myLikes, myFollows, aff] = await Promise.all([
      db.all("SELECT app_id FROM app_likes WHERE user_id=?", userId),
      db.all("SELECT creator_id FROM creator_follows WHERE follower_id=?", userId),
      mode === "fyp" ? userAffinity(db, userId) : Promise.resolve(null)
    ]);
    likedSet = new Set(myLikes.map(r => Number(r.app_id)));
    followingSet = new Set(myFollows.map(r => Number(r.creator_id)));
    affinity = aff;
  }

  const nowMs = Date.now();
  const items = [];
  for (const r of rows) {
    if (mode === "following" && !followingSet.has(Number(r.user_id))) continue;
    if (creatorFilter && String(r.username || "").toLowerCase() !== creatorFilter) continue;
    const itemCat = cleanCategory(r.category, r.title, r.prompt);
    if (cat !== "all" && itemCat !== cat) continue;
    const tagArr = parseTags(r.tags);
    if (q) {
      const hay = `${r.title || ""} ${r.prompt || ""} ${r.username || ""} ${itemCat} ${tagArr.join(" ")}`.toLowerCase();
      if (!hay.includes(q)) continue;
    }
    const item = {
      id: r.id,
      title: r.title,
      slug: r.slug,
      prompt: r.prompt || "",
      category: itemCat,
      tags: tagArr,
      thumb: r.thumb || null,
      username: r.username || null,
      views: Number(r.views || 0),
      likes: Number(r.likes || 0),
      remixes: Number(r.remixes || 0),
      comments: Number(r.comments_count || 0),
      playSeconds: Number(r.play_seconds || 0),
      liked: likedSet.has(Number(r.id)),
      following: followingSet.has(Number(r.user_id)),
      remixedFrom: r.remixed_from || null,
      parent: r.parent_slug ? { title: r.parent_title, slug: r.parent_slug, username: r.parent_username || null } : null,
      publishedAt: r.published_at || r.updated_at,
      updatedAt: r.updated_at
    };
    item.score = computeScore(item, { sort: mode === "following" ? "fyp" : mode, nowMs, affinity });
    item.badge = badgeFor(item, nowMs);
    items.push(item);
  }

  items.sort((a, b) => b.score - a.score || b.id - a.id);
  const sliced = items.slice(0, Math.min(100, Math.max(1, Number(limit) || 48)));
  if (referrals) {
    for (const it of sliced) {
      const src = rows.find(r => r.id === it.id);
      it.refCode = src?.user_id ? await referrals.getOrCreateCode(src.user_id).catch(() => null) : null;
    }
  }
  return sliced;
}

module.exports = {
  CATEGORIES,
  cleanCategory,
  cleanTags,
  cleanThumb,
  parseTags,
  computeScore,
  badgeFor,
  recordView,
  toggleLike,
  listComments,
  addComment,
  toggleFollow,
  creatorProfile,
  topCreators,
  listFeed
};
