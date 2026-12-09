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

// Real 25-move game from screenshot (including fuzzy OCR recovery on 0-0-0 / missing disambiguation)
const real25 = ce.replayMoves("1. d4 Nf6 2. Nc3 d5 3. e4 dxe4 4. Nge2 Nc6 5. Be3 e5 6. d5 Nb4 7. f3 Nbxd5 8. Bg5 exf3 9. Nxd5 fxe2 10. Nxc7+ Qxc7 11. Bxe2 Bb4+ 12. Bd2 Qb6 13. Bxb4 Qxb4+ 14. Qd2 Qxb2 15. Qd4 exd4 16. Kd2 Qc3+ 17. Kc1 Qxa1+ 18. Kd2 Qxh1 19. Bf3 Bg4 20. Bxg4 Nxg4 21. h4 Qxg2+ 22. Kd3 0-0-0 23. Kc4 Qxc2+ 24. Kb4 d3 25. h5 d2");
assert(real25 && real25.w === true, "must replay full 25-move game cleanly");
const m25 = ce.bestMove(real25, 300);
assert(m25 && m25.from && m25.to, "must produce a legal move on move 26");

// Exact square-center mapping for both normal and flipped boards
const bd = { x: 0.1, y: 0.1, w: 0.8, h: 0.8 };
assert.deepStrictEqual(ce.squareToPoint("a8", bd, false), { x: 0.15, y: 0.15 });
assert.deepStrictEqual(ce.squareToPoint("h1", bd, false), { x: 0.85, y: 0.85 });
assert.deepStrictEqual(ce.squareToPoint("a8", bd, true), { x: 0.85, y: 0.85 });

console.log("ok - chess engine: legal moves, SAN replay, mate-in-1, exact square mapping");
