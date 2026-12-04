// Spaced-Repetition Flashcards & Exam Trainer (SM-2 algorithm + AI deck generation).
const { db } = require("./db");

const RATINGS = Object.freeze(["again", "hard", "good", "easy"]);
const nowIso = (d = new Date()) => d.toISOString();
const addMsIso = (ms, base = Date.now()) => new Date(base + ms).toISOString();
const DAY_MS = 24 * 60 * 60 * 1000;

// Pure SM-2 scheduling calculation: given current card state & rating, returns next { ease, interval_days, reps, lapses, due_at }.
function scheduleSM2(card, rating, now = Date.now()) {
  const r = String(rating || "").toLowerCase();
  if (!RATINGS.includes(r)) throw Object.assign(new Error("Rating must be again, hard, good, or easy."), { status: 400 });
  let ease = Number(card?.ease);
  if (!Number.isFinite(ease) || ease < 1.3) ease = 2.5;
  let interval = Math.max(0, Number(card?.interval_days) || 0);
  let reps = Math.max(0, Number(card?.reps) || 0);
  let lapses = Math.max(0, Number(card?.lapses) || 0);

  if (r === "again") {
    reps = 0;
    interval = 0;
    lapses += 1;
    ease = Math.max(1.3, Number((ease - 0.2).toFixed(2)));
    return { ease, interval_days: 0, reps, lapses, due_at: addMsIso(10 * 60 * 1000, now) };
  }

  if (r === "hard") {
    interval = reps === 0 ? 1 : Math.max(1, Math.round(interval * 1.2));
    reps += 1;
    ease = Math.max(1.3, Number((ease - 0.15).toFixed(2)));
  } else if (r === "good") {
    interval = reps === 0 ? 1 : reps === 1 ? 6 : Math.max(1, Math.round(interval * ease));
    reps += 1;
  } else if (r === "easy") {
    interval = reps === 0 ? 4 : Math.max(2, Math.round(interval * ease * 1.3));
    reps += 1;
    ease = Math.min(3.5, Number((ease + 0.15).toFixed(2)));
  }
  return { ease, interval_days: interval, reps, lapses, due_at: addMsIso(interval * DAY_MS, now) };
}

async function listDecks(userId) {
  const decks = await db.all("SELECT id, title, subject, created_at, updated_at FROM flashcard_decks WHERE user_id=? ORDER BY updated_at DESC, id DESC", userId);
  const now = nowIso();
  const out = [];
  for (const d of decks) {
    const cards = await db.all("SELECT id, reps, due_at FROM flashcards WHERE deck_id=? AND user_id=?", d.id, userId);
    const total = cards.length;
    const due = cards.filter(c => !c.due_at || c.due_at <= now).length;
    const mastered = cards.filter(c => Number(c.reps || 0) >= 2).length;
    out.push({ ...d, total, due, mastered, masteryPct: total ? Math.round((mastered / total) * 100) : 0 });
  }
  return out;
}

async function countDecks(userId) {
  const row = await db.get("SELECT COUNT(*) AS c FROM flashcard_decks WHERE user_id=?", userId);
  return Number(row?.c || 0);
}

async function createDeck(userId, { title, subject = "" }) {
  const t = String(title || "").trim().slice(0, 120);
  if (t.length < 2) throw Object.assign(new Error("Give your deck a title (at least 2 characters)."), { status: 400 });
  const sub = String(subject || "").trim().slice(0, 80);
  const ts = nowIso();
  const id = await db.insert("INSERT INTO flashcard_decks(user_id, title, subject, created_at, updated_at) VALUES(?,?,?,?,?)", userId, t, sub, ts, ts);
  return db.get("SELECT id, title, subject, created_at, updated_at FROM flashcard_decks WHERE id=? AND user_id=?", id, userId);
}

async function getDeck(userId, deckId) {
  const deck = await db.get("SELECT id, title, subject, created_at, updated_at FROM flashcard_decks WHERE id=? AND user_id=?", deckId, userId);
  if (!deck) return null;
  const cards = await db.all(
    "SELECT id, deck_id, front, back, hint, ease, interval_days, reps, lapses, due_at, last_reviewed_at, created_at FROM flashcards WHERE deck_id=? AND user_id=? ORDER BY id ASC",
    deckId, userId
  );
  const now = nowIso();
  const due = cards.filter(c => !c.due_at || c.due_at <= now).length;
  const mastered = cards.filter(c => Number(c.reps || 0) >= 2).length;
  return { ...deck, total: cards.length, due, mastered, masteryPct: cards.length ? Math.round((mastered / cards.length) * 100) : 0, cards };
}

async function deleteDeck(userId, deckId) {
  const deck = await db.get("SELECT id FROM flashcard_decks WHERE id=? AND user_id=?", deckId, userId);
  if (!deck) return false;
  await db.run("DELETE FROM flashcards WHERE deck_id=? AND user_id=?", deckId, userId);
  await db.run("DELETE FROM flashcard_decks WHERE id=? AND user_id=?", deckId, userId);
  return true;
}

async function addCard(userId, deckId, { front, back, hint = "" }) {
  const deck = await db.get("SELECT id FROM flashcard_decks WHERE id=? AND user_id=?", deckId, userId);
  if (!deck) throw Object.assign(new Error("Deck not found."), { status: 404 });
  const f = String(front || "").trim().slice(0, 600);
  const b = String(back || "").trim().slice(0, 1200);
  const h = String(hint || "").trim().slice(0, 300);
  if (!f || !b) throw Object.assign(new Error("Each flashcard needs both a front (question) and a back (answer)."), { status: 400 });
  const ts = nowIso();
  const id = await db.insert(
    "INSERT INTO flashcards(deck_id, user_id, front, back, hint, ease, interval_days, reps, lapses, due_at, created_at) VALUES(?,?,?,?,?,2.5,0,0,0,?,?)",
    deckId, userId, f, b, h, ts, ts
  );
  await db.run("UPDATE flashcard_decks SET updated_at=? WHERE id=? AND user_id=?", ts, deckId, userId);
  return db.get("SELECT id, deck_id, front, back, hint, ease, interval_days, reps, lapses, due_at, last_reviewed_at, created_at FROM flashcards WHERE id=? AND user_id=?", id, userId);
}

async function deleteCard(userId, cardId) {
  const card = await db.get("SELECT id, deck_id FROM flashcards WHERE id=? AND user_id=?", cardId, userId);
  if (!card) return false;
  await db.run("DELETE FROM flashcards WHERE id=? AND user_id=?", cardId, userId);
  await db.run("UPDATE flashcard_decks SET updated_at=? WHERE id=? AND user_id=?", nowIso(), card.deck_id, userId);
  return true;
}

async function reviewCard(userId, cardId, rating, now = Date.now()) {
  const card = await db.get("SELECT * FROM flashcards WHERE id=? AND user_id=?", cardId, userId);
  if (!card) throw Object.assign(new Error("Flashcard not found."), { status: 404 });
  const next = scheduleSM2(card, rating, now);
  const reviewedAt = nowIso(new Date(now));
  await db.run(
    "UPDATE flashcards SET ease=?, interval_days=?, reps=?, lapses=?, due_at=?, last_reviewed_at=? WHERE id=? AND user_id=?",
    next.ease, next.interval_days, next.reps, next.lapses, next.due_at, reviewedAt, cardId, userId
  );
  await db.run("UPDATE flashcard_decks SET updated_at=? WHERE id=? AND user_id=?", reviewedAt, card.deck_id, userId);
  return db.get("SELECT id, deck_id, front, back, hint, ease, interval_days, reps, lapses, due_at, last_reviewed_at FROM flashcards WHERE id=? AND user_id=?", cardId, userId);
}

// Parses AI JSON flashcard output safely (handles markdown code fences and loose formatting).
function parseGeneratedCards(rawText, maxCount = 20) {
  const raw = String(rawText || "").trim();
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : raw;
  const arrMatch = candidate.match(/\[[\s\S]*\]/);
  if (!arrMatch) return [];
  try {
    const arr = JSON.parse(arrMatch[0]);
    if (!Array.isArray(arr)) return [];
    return arr
      .map(c => ({
        front: String(c?.front || c?.question || c?.q || "").trim().slice(0, 600),
        back: String(c?.back || c?.answer || c?.a || "").trim().slice(0, 1200),
        hint: String(c?.hint || "").trim().slice(0, 300)
      }))
      .filter(c => c.front && c.back)
      .slice(0, maxCount);
  } catch {
    return [];
  }
}

module.exports = {
  RATINGS,
  scheduleSM2,
  listDecks,
  countDecks,
  createDeck,
  getDeck,
  deleteDeck,
  addCard,
  deleteCard,
  reviewCard,
  parseGeneratedCards
};
