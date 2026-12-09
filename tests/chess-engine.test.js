const assert = require("assert");
const ce = require("../lib/chess-engine");

// Starting position has 20 legal moves and plays a strong opening quickly
const s0 = ce.replayMoves("");
assert.strictEqual(ce.legal(s0).length, 20);
const t0 = Date.now();
const m0 = ce.bestMove(s0, 120);
assert(m0 && m0.from && m0.to && Date.now() - t0 < 400, "opening move must be fast and legal");

// Replay SAN move list from screenshot: 1. e4 Nc6 2. Nf3 e5
const s1 = ce.replayMoves("1. e4 Nc6 2. Nf3 e5");
assert(s1 && s1.w === true, "White to move after 2...e5");
const m1 = ce.bestMove(s1, 120);
assert(m1 && m1.from && m1.to, "returns legal move for White");

// Finds mate in 1 (Scholar's mate position)
const matePos = ce.parseFen("r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4");
const mate = ce.bestMove(matePos, 200);
assert.strictEqual(mate.uci, "h5f7", "must find Qxf7# mate in 1");

// Quiescence search avoids blundering Queen for a defended pawn (Qxe5?? Nxd5/Nxe5)
const trapPos = ce.parseFen("r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5Q2/PPPP1PPP/RNB1KBNR w KQkq - 2 3");
const safe = ce.bestMove(trapPos, 250);
assert.notStrictEqual(safe.uci, "f3e5", "quiescence search must not blunder Queen on defended pawn");

// Exact square-center mapping for both normal and flipped boards
const bd = { x: 0.1, y: 0.1, w: 0.8, h: 0.8 };
assert.deepStrictEqual(ce.squareToPoint("a8", bd, false), { x: 0.15, y: 0.15 });
assert.deepStrictEqual(ce.squareToPoint("h1", bd, false), { x: 0.85, y: 0.85 });
assert.deepStrictEqual(ce.squareToPoint("a8", bd, true), { x: 0.85, y: 0.85 });

console.log("ok - chess engine: legal moves, SAN replay, mate-in-1, exact square mapping");
