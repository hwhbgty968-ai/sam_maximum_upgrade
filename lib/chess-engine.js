// Fast, self-contained chess engine (full legal rules, SAN replay, FEN parser, 4-ply alpha-beta + PST)
// Used by the ⌘⇧J shortcut agent to play accurate, fast chess on any board on screen.
"use strict";

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };
const PST = {
  p: [0,0,0,0,0,0,0,0, 50,50,50,50,50,50,50,50, 10,10,20,30,30,20,10,10, 5,5,10,27,27,10,5,5, 0,0,0,24,24,0,0,0, 5,-5,-10,0,0,-10,-5,5, 5,10,10,-22,-22,10,10,5, 0,0,0,0,0,0,0,0],
  n: [-50,-40,-30,-30,-30,-30,-40,-50, -40,-20,0,0,0,0,-20,-40, -30,0,10,15,15,10,0,-30, -30,5,15,20,20,15,5,-30, -30,0,15,20,20,15,0,-30, -30,5,10,15,15,10,5,-30, -40,-20,0,5,5,0,-20,-40, -50,-40,-30,-30,-30,-30,-40,-50],
  b: [-20,-10,-10,-10,-10,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,8,10,10,8,0,-10, -10,5,5,10,10,5,5,-10, -10,0,10,10,10,10,0,-10, -10,10,10,10,10,10,10,-10, -10,5,0,0,0,0,5,-10, -20,-10,-10,-10,-10,-10,-10,-20],
  r: [0,0,0,0,0,0,0,0, 5,10,10,10,10,10,10,5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, 0,0,0,5,5,0,0,0],
  q: [-20,-10,-10,-5,-5,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,5,5,5,0,-10, -5,0,5,5,5,5,0,-5, 0,0,5,5,5,5,0,-5, -10,5,5,5,5,5,0,-10, -10,0,5,0,0,0,0,-10, -20,-10,-10,-5,-5,-10,-10,-20],
  k: [-30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -20,-30,-30,-40,-40,-30,-30,-20, -10,-20,-20,-20,-20,-20,-20,-10, 20,20,0,0,0,0,20,20, 20,30,10,0,0,10,30,20]
};
const isW = p => p && p >= "A" && p <= "Z";
const sqName = i => "abcdefgh"[i & 7] + String(8 - (i >> 3));
const sqIdx = s => { const f = "abcdefgh".indexOf(s[0]), r = 8 - parseInt(s[1], 10); return f >= 0 && r >= 0 && r < 8 ? r * 8 + f : -1; };

function parseFen(fen) {
  const parts = String(fen || START_FEN).trim().split(/\s+/);
  const rows = parts[0].split("/");
  if (rows.length !== 8) return null;
  const b = new Array(64).fill("");
  for (let r = 0; r < 8; r++) {
    let f = 0;
    for (const ch of rows[r]) {
      if (ch >= "1" && ch <= "8") f += parseInt(ch, 10);
      else if (/[prnbqkPRNBQK]/.test(ch) && f < 8) b[r * 8 + f++] = ch;
      else return null;
    }
    if (f !== 8) return null;
  }
  return {
    b,
    w: (parts[1] || "w") === "w",
    c: parts[2] && parts[2] !== "-" ? parts[2] : "",
    ep: parts[3] && parts[3] !== "-" ? sqIdx(parts[3]) : -1
  };
}

function attacked(b, sq, byW) {
  const f = sq & 7, r = sq >> 3;
  const pr = byW ? r + 1 : r - 1, pCh = byW ? "P" : "p";
  if (pr >= 0 && pr < 8) {
    if (f > 0 && b[pr * 8 + f - 1] === pCh) return true;
    if (f < 7 && b[pr * 8 + f + 1] === pCh) return true;
  }
  const nCh = byW ? "N" : "n";
  for (const [df, dr] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]) {
    const nf = f + df, nr = r + dr;
    if (nf >= 0 && nf < 8 && nr >= 0 && nr < 8 && b[nr * 8 + nf] === nCh) return true;
  }
  const kCh = byW ? "K" : "k";
  for (let dr = -1; dr <= 1; dr++) for (let df = -1; df <= 1; df++) {
    if (!dr && !df) continue;
    const nf = f + df, nr = r + dr;
    if (nf >= 0 && nf < 8 && nr >= 0 && nr < 8 && b[nr * 8 + nf] === kCh) return true;
  }
  const bq = byW ? ["B", "Q"] : ["b", "q"], rq = byW ? ["R", "Q"] : ["r", "q"];
  for (const [df, dr, set] of [[-1,-1,bq],[1,-1,bq],[-1,1,bq],[1,1,bq],[-1,0,rq],[1,0,rq],[0,-1,rq],[0,1,rq]]) {
    let nf = f + df, nr = r + dr;
    while (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) {
      const p = b[nr * 8 + nf];
      if (p) { if (p === set[0] || p === set[1]) return true; break; }
      nf += df; nr += dr;
    }
  }
  return false;
}

function kingSq(b, w) { return b.indexOf(w ? "K" : "k"); }
function inCheck(st) { const k = kingSq(st.b, st.w); return k >= 0 && attacked(st.b, k, !st.w); }

function make(st, m) {
  const b = st.b.slice();
  const p = b[m.f];
  b[m.f] = "";
  b[m.t] = m.pr || p;
  if (m.ep) b[m.t + (st.w ? 8 : -8)] = "";
  if (m.cas) {
    if (m.t === 62) { b[63] = ""; b[61] = "R"; }
    else if (m.t === 58) { b[56] = ""; b[59] = "R"; }
    else if (m.t === 6) { b[7] = ""; b[5] = "r"; }
    else if (m.t === 2) { b[0] = ""; b[3] = "r"; }
  }
  let c = st.c;
  if (p === "K") c = c.replace(/[KQ]/g, "");
  if (p === "k") c = c.replace(/[kq]/g, "");
  if (m.f === 63 || m.t === 63) c = c.replace("K", "");
  if (m.f === 56 || m.t === 56) c = c.replace("Q", "");
  if (m.f === 7 || m.t === 7) c = c.replace("k", "");
  if (m.f === 0 || m.t === 0) c = c.replace("q", "");
  const ep = p.toLowerCase() === "p" && Math.abs(m.t - m.f) === 16 ? (m.f + m.t) >> 1 : -1;
  return { b, w: !st.w, c, ep };
}

function pseudo(st) {
  const b = st.b, w = st.w, out = [];
  for (let i = 0; i < 64; i++) {
    const p = b[i]; if (!p || isW(p) !== w) continue;
    const t = p.toLowerCase(), f = i & 7, r = i >> 3;
    if (t === "p") {
      const dir = w ? -1 : 1, startR = w ? 6 : 1, proR = w ? 0 : 7;
      const nr = r + dir;
      if (nr >= 0 && nr < 8) {
        const fwd = nr * 8 + f;
        if (!b[fwd]) {
          if (nr === proR) for (const pr of (w ? ["Q","R","B","N"] : ["q","r","b","n"])) out.push({ f: i, t: fwd, pr });
          else {
            out.push({ f: i, t: fwd });
            if (r === startR && !b[(r + dir * 2) * 8 + f]) out.push({ f: i, t: (r + dir * 2) * 8 + f });
          }
        }
        for (const df of [-1, 1]) {
          const nf = f + df; if (nf < 0 || nf > 7) continue;
          const capSq = nr * 8 + nf;
          if (b[capSq] && isW(b[capSq]) !== w) {
            if (nr === proR) for (const pr of (w ? ["Q","R","B","N"] : ["q","r","b","n"])) out.push({ f: i, t: capSq, cap: b[capSq], pr });
            else out.push({ f: i, t: capSq, cap: b[capSq] });
          } else if (capSq === st.ep) out.push({ f: i, t: capSq, cap: w ? "p" : "P", ep: 1 });
        }
      }
    } else if (t === "n") {
      for (const [df, dr] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]) {
        const nf = f + df, nr = r + dr; if (nf < 0 || nf > 7 || nr < 0 || nr > 7) continue;
        const to = nr * 8 + nf;
        if (!b[to] || isW(b[to]) !== w) out.push({ f: i, t: to, cap: b[to] || "" });
      }
    } else if (t === "k") {
      for (let dr = -1; dr <= 1; dr++) for (let df = -1; df <= 1; df++) {
        if (!dr && !df) continue;
        const nf = f + df, nr = r + dr; if (nf < 0 || nf > 7 || nr < 0 || nr > 7) continue;
        const to = nr * 8 + nf;
        if (!b[to] || isW(b[to]) !== w) out.push({ f: i, t: to, cap: b[to] || "" });
      }
      if (w && i === 60 && !attacked(b, 60, false)) {
        if (st.c.includes("K") && !b[61] && !b[62] && b[63] === "R" && !attacked(b, 61, false) && !attacked(b, 62, false)) out.push({ f: 60, t: 62, cas: 1 });
        if (st.c.includes("Q") && !b[59] && !b[58] && !b[57] && b[56] === "R" && !attacked(b, 59, false) && !attacked(b, 58, false)) out.push({ f: 60, t: 58, cas: 1 });
      } else if (!w && i === 4 && !attacked(b, 4, true)) {
        if (st.c.includes("k") && !b[5] && !b[6] && b[7] === "r" && !attacked(b, 5, true) && !attacked(b, 6, true)) out.push({ f: 4, t: 6, cas: 1 });
        if (st.c.includes("q") && !b[3] && !b[2] && !b[1] && b[0] === "r" && !attacked(b, 3, true) && !attacked(b, 2, true)) out.push({ f: 4, t: 2, cas: 1 });
      }
    } else {
      const dirs = t === "b" ? [[-1,-1],[1,-1],[-1,1],[1,1]] : t === "r" ? [[-1,0],[1,0],[0,-1],[0,1]] : [[-1,-1],[1,-1],[-1,1],[1,1],[-1,0],[1,0],[0,-1],[0,1]];
      for (const [df, dr] of dirs) {
        let nf = f + df, nr = r + dr;
        while (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) {
          const to = nr * 8 + nf;
          if (!b[to]) out.push({ f: i, t: to });
          else { if (isW(b[to]) !== w) out.push({ f: i, t: to, cap: b[to] }); break; }
          nf += df; nr += dr;
        }
      }
    }
  }
  return out;
}

function legal(st) {
  return pseudo(st).filter(m => {
    const nx = make(st, m);
    const k = kingSq(nx.b, st.w);
    return k >= 0 && !attacked(nx.b, k, !st.w);
  });
}

function replayMoves(movesText) {
  let st = parseFen(START_FEN);
  const tokens = String(movesText || "")
    .replace(/\d+\.+/g, " ")
    .replace(/[+#?!,;]+/g, " ")
    .replace(/0-0-0/g, "O-O-O").replace(/0-0/g, "O-O")
    .trim().split(/\s+/).filter(Boolean);
  for (const rawTok of tokens) {
    const tok = rawTok.trim();
    if (/^(1-0|0-1|1\/2-1\/2|½-½|\*)$/.test(tok)) break;
    const ms = legal(st);
    let m = null;
    if (/^[O0]-[O0](-[O0])?$/i.test(tok)) {
      const qs = tok.length > 3;
      m = ms.find(x => x.cas && (qs ? (x.t === 58 || x.t === 2) : (x.t === 62 || x.t === 6)));
    } else if (/^[a-h][1-8][a-h][1-8][qrbn]?$/i.test(tok)) {
      const f = sqIdx(tok.slice(0, 2)), t = sqIdx(tok.slice(2, 4)), pr = tok[4] ? tok[4].toLowerCase() : "";
      m = ms.find(x => x.f === f && x.t === t && (!pr || (x.pr && x.pr.toLowerCase() === pr)));
    } else {
      const clean = tok.replace(/x/gi, "");
      const pm = /^([NBRQK])?([a-h])?([1-8])?([a-h][1-8])(?:=?([QRBN]))?$/.exec(clean);
      if (pm) {
        const piece = (pm[1] || "P").toLowerCase(), ff = pm[2], fr = pm[3], to = sqIdx(pm[4]), pr = pm[5] ? pm[5].toLowerCase() : "";
        m = ms.find(x => {
          if (x.t !== to) return false;
          if (st.b[x.f].toLowerCase() !== piece) return false;
          if (ff && "abcdefgh"[x.f & 7] !== ff) return false;
          if (fr && String(8 - (x.f >> 3)) !== fr) return false;
          if (pr && (!x.pr || x.pr.toLowerCase() !== pr)) return false;
          return true;
        });
        // Fuzzy OCR recovery: if disambiguation/piece letter was misread, match unique legal move to that destination square
        if (!m && to >= 0) {
          const byPiece = ms.filter(x => x.t === to && st.b[x.f].toLowerCase() === piece);
          if (byPiece.length === 1) m = byPiece[0];
          else {
            const byTo = ms.filter(x => x.t === to);
            if (byTo.length === 1) m = byTo[0];
          }
        }
      }
    }
    if (!m) return null;
    st = make(st, m);
  }
  return st;
}

function evaluate(st) {
  let score = 0, wB = 0, bB = 0;
  for (let i = 0; i < 64; i++) {
    const p = st.b[i]; if (!p) continue;
    const t = p.toLowerCase(), w = isW(p);
    if (t === "b") { if (w) wB++; else bB++; }
    const idx = w ? i : ((7 - (i >> 3)) * 8 + (i & 7));
    const v = VAL[t] + PST[t][idx];
    score += w ? v : -v;
  }
  if (wB >= 2) score += 35;
  if (bB >= 2) score -= 35;
  return st.w ? score : -score;
}

// Fast MVV-LVA move scoring for strong alpha-beta pruning
function mvvLva(st, m, ttBest) {
  if (ttBest && m.f === ttBest.f && m.t === ttBest.t) return 100000;
  let s = 0;
  if (m.cap) s += 10000 + VAL[m.cap.toLowerCase()] * 10 - VAL[st.b[m.f].toLowerCase()];
  if (m.pr) s += 8000 + VAL[m.pr.toLowerCase()];
  if (m.cas) s += 500;
  return s;
}

const BOOK = {
  "": ["e2e4", "d2d4"],
  "e2e4": ["c7c5", "e7e5"],
  "d2d4": ["d7d5", "g8f6"],
  "e2e4 e7e5": ["g1f3"],
  "e2e4 e7e5 g1f3": ["b8c6"],
  "e2e4 e7e5 g1f3 b8c6": ["f1c4", "f1b5"],
  "e2e4 c7c5": ["g1f3"],
  "e2e4 c7c5 g1f3": ["d7d6", "b8c6"],
  "d2d4 d7d5": ["c2c4"],
  "d2d4 g8f6": ["c2c4"]
};

const START_KEY = parseFen(START_FEN).b.join(".");
function bestMove(st, maxMs = 350, moveLine = null) {
  const ms = legal(st);
  if (!ms.length) return null;
  if (ms.length === 1) return { move: ms[0], from: sqName(ms[0].f), to: sqName(ms[0].t), uci: sqName(ms[0].f) + sqName(ms[0].t) };
  // Instant 0ms opening book lookup ONLY when moveLine is explicitly supplied or board is literally the starting position
  const bk = moveLine != null ? BOOK[moveLine] : (st.b.join(".") === START_KEY && st.w ? BOOK[""] : null);
  if (bk) {
    const pick = bk[Math.floor(Math.random() * bk.length)];
    const bm = ms.find(m => sqName(m.f) + sqName(m.t) === pick);
    if (bm) return { move: bm, from: sqName(bm.f), to: sqName(bm.t), uci: pick };
  }
  const deadline = Date.now() + maxMs;
  let stop = false, nodes = 0;
  const tt = new Map();
  const keyOf = s => s.b.join(".") + (s.w ? "w" : "b") + s.c;

  // Quiescence search: keep resolving captures so we never blunder pieces at the horizon!
  function qsearch(s, alpha, beta, qd) {
    if ((++nodes & 511) === 0 && Date.now() > deadline) { stop = true; return alpha; }
    const stand = evaluate(s);
    if (stand >= beta) return beta;
    if (stand > alpha) alpha = stand;
    if (qd <= 0) return alpha;
    const caps = legal(s).filter(m => m.cap || m.pr);
    caps.sort((a, b) => mvvLva(s, b, null) - mvvLva(s, a, null));
    for (const m of caps) {
      const sc = -qsearch(make(s, m), -beta, -alpha, qd - 1);
      if (stop) return alpha;
      if (sc >= beta) return beta;
      if (sc > alpha) alpha = sc;
    }
    return alpha;
  }

  function ab(s, depth, alpha, beta) {
    if ((++nodes & 511) === 0 && Date.now() > deadline) { stop = true; return alpha; }
    const k = keyOf(s);
    const hit = tt.get(k);
    if (hit && hit.d >= depth) {
      if (hit.flag === 0) return hit.sc;
      if (hit.flag === 1 && hit.sc >= beta) return hit.sc;
      if (hit.flag === 2 && hit.sc <= alpha) return hit.sc;
    }
    const list = legal(s);
    if (!list.length) return inCheck(s) ? -29000 - depth : 0;
    if (depth <= 0) return qsearch(s, alpha, beta, 5);
    const ttBest = hit ? hit.bm : null;
    list.sort((a, b) => mvvLva(s, b, ttBest) - mvvLva(s, a, ttBest));
    let bestM = list[0], origAlpha = alpha;
    for (const m of list) {
      const sc = -ab(make(s, m), depth - 1, -beta, -alpha);
      if (stop) return alpha;
      if (sc > alpha) {
        alpha = sc; bestM = m;
        if (alpha >= beta) break;
      }
    }
    if (tt.size < 40000) {
      const flag = alpha <= origAlpha ? 2 : alpha >= beta ? 1 : 0;
      tt.set(k, { d: depth, sc: alpha, flag, bm: bestM });
    }
    return alpha;
  }

  let best = ms[0];
  for (let d = 1; d <= 6; d++) {
    let curBest = best, alpha = -30000;
    ms.sort((a, b) => mvvLva(st, b, best) - mvvLva(st, a, best));
    for (const m of ms) {
      const sc = -ab(make(st, m), d - 1, -30000, -alpha);
      if (stop) break;
      if (sc > alpha) { alpha = sc; curBest = m; }
    }
    if (!stop) {
      best = curBest;
      if (alpha > 28000) break; // forced mate found!
    } else break;
  }
  return { move: best, from: sqName(best.f), to: sqName(best.t), uci: sqName(best.f) + sqName(best.t) };
}

function squareToPoint(sq, board, flip) {
  const idx = typeof sq === "number" ? sq : sqIdx(sq);
  if (idx < 0 || !board) return null;
  const f = idx & 7, r = idx >> 3;
  const col = flip ? 7 - f : f;
  const row = flip ? 7 - r : r;
  return {
    x: Number((board.x + (col + 0.5) * (board.w / 8)).toFixed(4)),
    y: Number((board.y + (row + 0.5) * (board.h / 8)).toFixed(4))
  };
}

module.exports = { START_FEN, parseFen, replayMoves, legal, bestMove, squareToPoint, sqName, sqIdx };
